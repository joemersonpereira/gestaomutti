// lib/pilares.js — framework dos 4 pilares / indicadores do Gerente
// Os pilares/indicadores agora vivem no banco (tabelas pilares + indicadores_def).
// A constante abaixo é a SEMENTE (carregada no setup) e o fallback se o banco estiver vazio.
const db = require('../db/connection');

const { DEFAULT_PILARES } = require('./pilaresSeed');
const PILARES = DEFAULT_PILARES;

// Premiação do gerente (% do salário) conforme nota geral
const FAIXAS_PREMIO_GERENTE = [
  { min: 95, pct: 10 }, { min: 90, pct: 8 }, { min: 80, pct: 5 }, { min: 70, pct: 3 }, { min: 0, pct: 0 },
];

// faixas (opcional) = [{min,pct}] de premiacaoConfig.getGerente(empresa). Sem isso, usa a semente.
function premioGerente(notaGeral, faixas) {
  const lista = Array.isArray(faixas) && faixas.length ? faixas : FAIXAS_PREMIO_GERENTE;
  return (lista.find(f => notaGeral >= f.min) || { pct: 0 }).pct;
}

function notaPilar(indicadores) {
  if (!indicadores.length) return 0;
  return Math.round(indicadores.reduce((a, i) => a + (i.nota || 0), 0) / indicadores.length);
}

function notaGeral(pilares) {
  return Math.round(pilares.reduce((a, p) => a + notaPilar(p.indicadores) * (p.peso / 100), 0));
}

// Lê os pilares + indicadores do banco (com fallback para a semente)
function getPilares(empresaId) {
  let ps = [];
  try {
    ps = db.prepare(`SELECT * FROM pilares WHERE empresa_id=? AND ativo=1 ORDER BY ordem, nome`).all(empresaId);
  } catch (e) { ps = []; }
  if (!ps.length) return PILARES;
  return ps.map(p => ({
    id: p.id, nome: p.nome, cor: p.cor, peso: p.peso,
    indicadores: db.prepare(`SELECT * FROM indicadores_def WHERE empresa_id=? AND pilar_id=? AND ativo=1 ORDER BY ordem, nome`).all(empresaId, p.id)
      .map(i => ({ id: i.id, nome: i.nome, min: i.min, fonte: i.fonte, acao: i.acao })),
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Indicadores de ACOMPANHAMENTO com "valor aceitável" PRÓPRIO (sem meta em outra tela).
// Os de transferência (transf_dias) e vencidos (vencido_perda_max) REUSAM a meta de Compras —
// não entram aqui. Cancelamentos/Estornos/Erros de cartão virão aqui depois. (Joe 2026-12-11)
const TOLERANCIAS_INDICADORES = [
  { id: 'filipeta', nome: 'Filipeta — conversão mínima', un: '%', direcao: 'maior', padrao: 3,
    desc: 'Conversão mínima aceitável das filipetas (Trivio). Atingiu → nota 100. (Conversão real costuma ser baixa, ~2–3%.)' },
  // Próximos (quando ligarmos o card "Indicadores do dia"):
  // { id: 'cancelamentos', nome: 'Cancelamentos (máx %)', un: '%', direcao: 'menor', padrao: 2 },
  // { id: 'estornos',      nome: 'Estornos (máx %)',      un: '%', direcao: 'menor', padrao: 1 },
  // { id: 'erros_cartao',  nome: 'Erros de cartão (máx)', un: 'qtd', direcao: 'menor', padrao: 3 },
];
const TOL_POR_ID = Object.fromEntries(TOLERANCIAS_INDICADORES.map(t => [t.id, t]));

// Nota 0–100 a partir do realizado × valor aceitável (sem constante fixa; tudo vem do cadastro).
//  direcao 'maior' = quanto maior melhor (atingiu o aceitável → 100).
//  direcao 'menor' = quanto menor melhor (até o aceitável → 100; acima, cai proporcional).
function notaTol(realizado, aceitavel, direcao) {
  if (realizado == null || Number.isNaN(Number(realizado))) return null;
  const r = Number(realizado); const a = Number(aceitavel);
  if (!Number.isFinite(a)) return null;
  if (direcao === 'maior') {
    if (a <= 0) return r > 0 ? 100 : 0;
    return Math.max(0, Math.min(100, Math.round(100 * r / a)));
  }
  if (r <= a) return 100;         // dentro do aceitável
  if (a <= 0) return 0;           // aceitável 0 e passou → zera
  return Math.max(0, Math.round(100 * a / r));
}

// Tolerâncias da empresa: padrão da lista + override do banco (tabela indicador_tolerancia).
function getTolerancias(empresaId) {
  const over = {};
  try {
    for (const r of db.prepare('SELECT indicador_id, valor_aceitavel, direcao FROM indicador_tolerancia WHERE empresa_id=?').all(empresaId))
      over[r.indicador_id] = { valor_aceitavel: r.valor_aceitavel, direcao: r.direcao };
  } catch (e) { /* tabela pode não existir ainda */ }
  return TOLERANCIAS_INDICADORES.map(t => ({
    ...t,
    valor_aceitavel: over[t.id]?.valor_aceitavel != null ? over[t.id].valor_aceitavel : t.padrao,
    direcao: over[t.id]?.direcao || t.direcao,
  }));
}
// Uma tolerância resolvida (valor + direção) por id, pronta p/ notaTol.
function tolDe(empresaId, indicadorId) {
  const t = getTolerancias(empresaId).find(x => x.id === indicadorId) || TOL_POR_ID[indicadorId];
  if (!t) return { valor_aceitavel: null, direcao: 'maior' };
  return { valor_aceitavel: t.valor_aceitavel != null ? t.valor_aceitavel : t.padrao, direcao: t.direcao };
}
function setTolerancia(empresaId, indicadorId, valor, direcao) {
  if (!TOL_POR_ID[indicadorId]) return false;
  const dir = direcao || TOL_POR_ID[indicadorId].direcao;
  db.prepare(`INSERT INTO indicador_tolerancia (empresa_id,indicador_id,valor_aceitavel,direcao,atualizado_em)
    VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(empresa_id,indicador_id) DO UPDATE SET valor_aceitavel=excluded.valor_aceitavel, direcao=excluded.direcao, atualizado_em=excluded.atualizado_em`)
    .run(empresaId, indicadorId, Number(valor), dir);
  return true;
}

module.exports = { PILARES, getPilares, FAIXAS_PREMIO_GERENTE, premioGerente, notaPilar, notaGeral,
  TOLERANCIAS_INDICADORES, notaTol, getTolerancias, tolDe, setTolerancia };

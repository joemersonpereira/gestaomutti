// lib/supervisaoValidacao.js — Validadores do SUPERVISÃO (Joe 2026-12-08).
// O supervisor valida por loja: checklist (diário), campanhas (por evento do calendário de
// Marketing, 1 marca/mês por evento) e ações de loja (arrumação + engajamento, mensal).
// Cada tipo vira NOTA 0–100 por loja/mês → alimenta os INDICADORES dos PILARES do gerente
// (painel.calcularGerente injeta no mapa `live`). Ver [[mutti-supervisao-menu]].
const db = require('../db/connection');

// 'tarefas' = validação DIÁRIA de tarefas/avisos atrasados pela equipe (Joe 2026-12-08):
//   valor 100 = sem atraso (ok) · 0 = tem tarefa/aviso atrasado. Alimenta 'tarefas_prazo'.
const TIPOS = ['checklist', 'campanha', 'arrumacao', 'engajamento', 'tarefas'];
const pad = n => String(n).padStart(2, '0');
const primeiroDia = (mes, ano) => `${ano}-${pad(mes)}-01`;
const ultimoDia = (mes, ano) => `${ano}-${pad(mes)}-${pad(new Date(ano, mes, 0).getDate())}`;
// tipo de validação → indicador do pilar que ele alimenta
const TIPO_INDICADOR = { checklist: 'checklist', campanha: 'campanhas_cumpridas', arrumacao: 'acoes_arrumacao', engajamento: 'engajamento_acoes', tarefas: 'tarefas_prazo' };

// Lojas ativas da empresa (p/ montar as grades do calendário).
function lojasAtivas(empresaId) {
  return db.prepare(`SELECT id, nome, cidade FROM lojas WHERE empresa_id=? AND ativa=1 AND erp_unidadenegocio_id IS NOT NULL ORDER BY cidade, nome`).all(empresaId);
}

// Eventos do calendário de Marketing relevantes no mês (recorrentes sempre; únicos se o
// período cai no mês). Base do validador de CAMPANHAS (reusa tmkt_calendario — Joe 2026-12-08).
function eventosDoMes(empresaId, mes, ano) {
  const ini = primeiroDia(mes, ano), fim = ultimoDia(mes, ano);
  const rows = db.prepare(`SELECT id, nome, tipo, recorrencia, data, data_ini, data_fim
    FROM tmkt_calendario WHERE empresa_id=? AND (status IS NULL OR status='ativo') ORDER BY ordem, nome`).all(empresaId);
  return rows.filter(e => {
    if (e.recorrencia && e.recorrencia !== 'unico' && e.recorrencia !== 'nenhuma') return true; // semanal/mensal
    const d = e.data || e.data_ini, d2 = e.data_fim || e.data || e.data_ini;
    return d && d <= fim && d2 >= ini; // único: sobrepõe o mês
  }).map(e => ({ id: e.id, nome: e.nome, tipo: e.tipo, recorrencia: e.recorrencia, data: e.data || e.data_ini || null, data_fim: e.data_fim || null }));
}

// Upsert de uma validação. ref_id='' quando não há evento (NULL quebraria o UNIQUE no SQLite).
function marcar(empresaId, usuarioId, { loja_id, tipo, data, ref_id, ref_nome, valor, obs } = {}) {
  if (!TIPOS.includes(tipo)) throw new Error('tipo de validação inválido');
  if (!loja_id || !data) throw new Error('loja e data são obrigatórias');
  const v = Math.max(0, Math.min(100, Math.round(Number(valor != null ? valor : 100))));
  db.prepare(`INSERT INTO sup_validacao (empresa_id, loja_id, tipo, data, ref_id, ref_nome, valor, obs, criado_por)
    VALUES (@e,@l,@t,@d,@r,@rn,@v,@o,@u)
    ON CONFLICT (empresa_id, loja_id, tipo, data, ref_id)
    DO UPDATE SET valor=@v, obs=@o, ref_nome=@rn, criado_por=@u, criado_em=datetime('now')`)
    .run({ e: empresaId, l: loja_id, t: tipo, d: data, r: ref_id || '', rn: ref_nome || null, v, o: obs || null, u: usuarioId || null });
}

function desmarcar(empresaId, { loja_id, tipo, data, ref_id } = {}) {
  db.prepare(`DELETE FROM sup_validacao WHERE empresa_id=? AND loja_id=? AND tipo=? AND data=? AND ref_id=?`)
    .run(empresaId, loja_id, tipo, data, ref_id || '');
}

// Todas as marcas de um tipo no mês (p/ pintar o calendário/grade no front).
function marcasDoMes(empresaId, { mes, ano, tipo }) {
  return db.prepare(`SELECT loja_id, tipo, data, ref_id, ref_nome, valor, obs FROM sup_validacao
    WHERE empresa_id=? AND tipo=? AND data>=? AND data<=?`).all(empresaId, tipo, primeiroDia(mes, ano), ultimoDia(mes, ano));
}

// Nota por indicador (0–100) de UMA loja no mês, a partir das validações. {} se não houver marca.
function notaLojaMes(empresaId, lojaId, mes, ano) {
  const ini = primeiroDia(mes, ano), fim = ultimoDia(mes, ano);
  const out = {};
  for (const tipo of TIPOS) {
    const r = db.prepare(`SELECT AVG(valor) m, COUNT(*) n FROM sup_validacao WHERE empresa_id=? AND loja_id=? AND tipo=? AND data>=? AND data<=?`).get(empresaId, lojaId, tipo, ini, fim);
    if (r && r.n) out[TIPO_INDICADOR[tipo]] = Math.round(r.m);
  }
  return out;
}

module.exports = { TIPOS, TIPO_INDICADOR, lojasAtivas, eventosDoMes, marcar, desmarcar, marcasDoMes, notaLojaMes };

// lib/supervisaoValidacao.js — Validadores do SUPERVISÃO (Joe 2026-12-08).
// O supervisor valida por loja: checklist (diário), campanhas (por evento do calendário de
// Marketing, 1 marca/mês por evento) e ações de loja (arrumação + engajamento, mensal).
// Cada tipo vira NOTA 0–100 por loja/mês → alimenta os INDICADORES dos PILARES do gerente
// (painel.calcularGerente injeta no mapa `live`). Ver [[mutti-supervisao-menu]].
const db = require('../db/connection');

// 'tarefas' = validação DIÁRIA de tarefas/avisos atrasados pela equipe (Joe 2026-12-08):
//   valor 100 = sem atraso (ok) · 0 = tem tarefa/aviso atrasado. Alimenta 'tarefas_prazo'.
// 'acao' = ações de loja CADASTRÁVEIS (ref_id = sup_acao.id); a média de todas as ações da loja no
// mês vira o indicador 'acoes_loja' do pilar Organização. Substituiu os 2 fixos arrumacao/engajamento
// (migr 460). 'arrumacao'/'engajamento' ficam só por compat de leitura de rows antigas não migradas.
const TIPOS = ['checklist', 'campanha', 'acao', 'tarefas'];
const pad = n => String(n).padStart(2, '0');
const primeiroDia = (mes, ano) => `${ano}-${pad(mes)}-01`;
const ultimoDia = (mes, ano) => `${ano}-${pad(mes)}-${pad(new Date(ano, mes, 0).getDate())}`;
// tipo de validação → indicador do pilar que ele alimenta
const TIPO_INDICADOR = { checklist: 'checklist', campanha: 'campanhas_cumpridas', acao: 'acoes_sup', tarefas: 'tarefas_prazo' };

// ── Ações de loja cadastráveis (lista editável pela gestão) ──
function listarAcoes(empresaId, { incluirInativas = false } = {}) {
  const w = incluirInativas ? '' : 'AND ativo=1';
  return db.prepare(`SELECT id, nome, ordem, ativo FROM sup_acao WHERE empresa_id=? ${w} ORDER BY ordem, id`).all(empresaId);
}
function salvarAcao(empresaId, { id, nome, ordem } = {}) {
  const n = String(nome || '').trim();
  if (!n) throw new Error('Informe o nome da ação.');
  if (id) {
    db.prepare(`UPDATE sup_acao SET nome=?, ordem=COALESCE(?,ordem) WHERE id=? AND empresa_id=?`).run(n, ordem != null ? Number(ordem) : null, id, empresaId);
    return { id: Number(id) };
  }
  const ord = ordem != null ? Number(ordem) : (db.prepare(`SELECT COALESCE(MAX(ordem),-1)+1 o FROM sup_acao WHERE empresa_id=?`).get(empresaId).o);
  const r = db.prepare(`INSERT INTO sup_acao (empresa_id, nome, ordem) VALUES (?,?,?)`).run(empresaId, n, ord);
  return { id: r.lastInsertRowid };
}
// desativa (soft delete) — preserva o histórico de notas já dadas naquela ação.
function removerAcao(empresaId, id) {
  db.prepare(`UPDATE sup_acao SET ativo=0 WHERE id=? AND empresa_id=?`).run(id, empresaId);
}

// Lojas ativas da empresa (p/ montar as grades do calendário).
function lojasAtivas(empresaId) {
  return db.prepare(`SELECT id, nome, cidade FROM lojas WHERE empresa_id=? AND ativa=1 AND erp_unidadenegocio_id IS NOT NULL ORDER BY cidade, nome`).all(empresaId);
}

// Eventos do calendário de Marketing relevantes no mês (recorrentes sempre; únicos se o
// período cai no mês). Base do validador de CAMPANHAS (reusa tmkt_calendario — Joe 2026-12-08).
// Devolve OCORRÊNCIAS do mês, não eventos: um evento 'semanal' vira uma ocorrência por data da
// semana (dia_semana 0=dom..6=sáb); 'mensal' vira 1 no dia_mes; 'unico' a data dele. Cada
// ocorrência traz `data` (YYYY-MM-DD) p/ o supervisor marcar a execução DAQUELA semana/dia
// (sup_validacao: tipo='campanha', ref_id=evento, data=data da ocorrência → 1 marca por semana).
function eventosDoMes(empresaId, mes, ano) {
  const ini = primeiroDia(mes, ano), fim = ultimoDia(mes, ano);
  const ndias = new Date(ano, mes, 0).getDate();
  const rows = db.prepare(`SELECT id, nome, tipo, recorrencia, dia_semana, dia_mes, data, data_ini, data_fim, lojas
    FROM tmkt_calendario WHERE empresa_id=? AND (status IS NULL OR status='ativo') ORDER BY ordem, nome`).all(empresaId);
  const dia = d => `${ano}-${pad(mes)}-${pad(d)}`;
  // lojas participantes: array de loja_id; [] (vazio/null) = TODAS participam.
  const mk = (e, data) => ({ id: e.id, nome: e.nome, tipo: e.tipo, recorrencia: e.recorrencia, data, lojas: (() => { try { const a = JSON.parse(e.lojas || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } })() });
  const out = [];
  for (const e of rows) {
    const rec = e.recorrencia;
    if (rec === 'semanal' && e.dia_semana != null) {
      for (let d = 1; d <= ndias; d++) if (new Date(ano, mes - 1, d).getDay() === e.dia_semana) out.push(mk(e, dia(d)));
    } else if (rec === 'mensal' && e.dia_mes != null) {
      out.push(mk(e, dia(Math.min(e.dia_mes, ndias))));
    } else {
      const d = e.data || e.data_ini, d2 = e.data_fim || e.data || e.data_ini;
      if (d && d <= fim && d2 >= ini) out.push(mk(e, d));                        // único: cai no mês
      else if (rec && rec !== 'unico' && rec !== 'nenhuma') out.push(mk(e, ini)); // recorrente sem dia definido: 1x/mês
    }
  }
  return out;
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

// Validadores DIÁRIOS: dia não marcado vale como NÃO FEITO (Joe 2026-12-30, item 2). Entra no
// denominador → "100%" só quando todos os dias esperados foram efetivamente feitos.
const DIARIOS = new Set(['checklist', 'tarefas']);
// Dias esperados da loja no mês: dias decorridos (mês atual: até hoje; passado: mês inteiro; futuro: 0)
// menos os dias não úteis cadastrados (feriados/fechados).
function diasEsperados(empresaId, lojaId, mes, ano) {
  const h = new Date();
  const ultimo = new Date(ano, mes, 0).getDate();
  let ate;
  if (h.getFullYear() === ano && (h.getMonth() + 1) === mes) ate = h.getDate();       // mês atual → até hoje
  else if (ano < h.getFullYear() || (ano === h.getFullYear() && mes < h.getMonth() + 1)) ate = ultimo; // passado → mês todo
  else return 0;                                                                        // futuro
  const naoUteis = db.prepare(`SELECT COUNT(*) n FROM dias_nao_uteis WHERE empresa_id=? AND loja_id=? AND data>=? AND data<=?`)
    .get(empresaId, lojaId, primeiroDia(mes, ano), `${ano}-${pad(mes)}-${pad(ate)}`).n;
  return Math.max(0, ate - naoUteis);
}
// Nota por indicador (0–100) de UMA loja no mês, a partir das validações. {} se não houver marca.
function notaLojaMes(empresaId, lojaId, mes, ano) {
  const ini = primeiroDia(mes, ano), fim = ultimoDia(mes, ano);
  const out = {};
  for (const tipo of TIPOS) {
    if (DIARIOS.has(tipo)) {
      const esperados = diasEsperados(empresaId, lojaId, mes, ano);
      if (!esperados) continue;
      // soma dos dias feitos ÷ dias esperados (dias sem marca contam como 0 = não feito).
      const s = db.prepare(`SELECT COALESCE(SUM(valor),0) s, COUNT(*) n FROM sup_validacao WHERE empresa_id=? AND loja_id=? AND tipo=? AND data>=? AND data<=?`).get(empresaId, lojaId, tipo, ini, fim);
      if (s && s.n) out[TIPO_INDICADOR[tipo]] = Math.max(0, Math.min(100, Math.round(s.s / esperados)));
    } else {
      const r = db.prepare(`SELECT AVG(valor) m, COUNT(*) n FROM sup_validacao WHERE empresa_id=? AND loja_id=? AND tipo=? AND data>=? AND data<=?`).get(empresaId, lojaId, tipo, ini, fim);
      if (r && r.n) out[TIPO_INDICADOR[tipo]] = Math.round(r.m);
    }
  }
  return out;
}

module.exports = { TIPOS, TIPO_INDICADOR, lojasAtivas, eventosDoMes, marcar, desmarcar, marcasDoMes, notaLojaMes, listarAcoes, salvarAcao, removerAcao };

// lib/conduta.js — Indicador CONDUTA do colaborador (Joe 2026-12-08)
// Fluxo SIMPLES: o próprio supervisor lança; já conta na hora; sem ciência; sem RH.
// Conduta começa em 100 no mês; cada lançamento baixa pela `deducao` do motivo.
// Só deixa de contar se o lançamento for EXCLUÍDO (delete de verdade).
const db = require('../db/connection');

function pad2(n) { return String(n).padStart(2, '0'); }
function ym(mes, ano) { return `${ano}-${pad2(mes)}`; }

// Motivos cadastrados (ativos) da empresa, p/ o seletor do lançamento e o cadastro.
function motivos(empresaId, incluirInativos = false) {
  const extra = incluirInativos ? '' : 'AND ativo=1';
  return db.prepare(`SELECT id, motivo, deducao, ordem, ativo FROM conduta_motivos
                     WHERE empresa_id=? ${extra} ORDER BY ordem, motivo`).all(empresaId);
}

// Cria/edita um motivo (cadastrável pelo supervisor).
function salvarMotivo(empresaId, m) {
  const motivo = String(m.motivo || '').trim();
  if (!motivo) throw new Error('Informe o motivo.');
  const deducao = Math.max(0, Math.min(100, Number(m.deducao) || 0));
  const ordem = Number(m.ordem) || 0;
  if (m.id) {
    db.prepare('UPDATE conduta_motivos SET motivo=?, deducao=?, ordem=?, ativo=? WHERE id=? AND empresa_id=?')
      .run(motivo, deducao, ordem, m.ativo === 0 ? 0 : 1, m.id, empresaId);
    return m.id;
  }
  return db.prepare('INSERT INTO conduta_motivos (empresa_id, motivo, deducao, ordem) VALUES (?,?,?,?)')
    .run(empresaId, motivo, deducao, ordem).lastInsertRowid;
}

// Desativa um motivo (não apaga, para preservar o histórico dos lançamentos).
function excluirMotivo(empresaId, id) {
  db.prepare('UPDATE conduta_motivos SET ativo=0 WHERE id=? AND empresa_id=?').run(id, empresaId);
}

// Colaboradores ativos de uma loja (qualquer função) — o supervisor pode lançar p/ todos.
function colaboradoresLoja(empresaId, lojaId) {
  return db.prepare(`SELECT id, nome, funcao_id FROM colaboradores
                     WHERE empresa_id=? AND loja_id=? AND ativo=1 ORDER BY nome`).all(empresaId, lojaId);
}

// Lança uma ocorrência de conduta. Já conta na hora (sem validação). Faz snapshot do
// motivo e da dedução para o lançamento não mudar se o cadastro for editado depois.
function lancar(empresaId, body, criadoPor) {
  const colaborador_id = String(body.colaborador_id || '').trim();
  if (!colaborador_id) throw new Error('Selecione o colaborador.');
  const mot = db.prepare('SELECT id, motivo, deducao FROM conduta_motivos WHERE id=? AND empresa_id=?')
    .get(body.motivo_id, empresaId);
  if (!mot) throw new Error('Motivo inválido.');
  const data = /^\d{4}-\d{2}-\d{2}$/.test(String(body.data || '')) ? body.data : new Date().toISOString().slice(0, 10);
  return db.prepare(`INSERT INTO conduta_lancamentos
      (empresa_id, loja_id, colaborador_id, motivo_id, motivo_txt, deducao, data, obs, criado_por)
      VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(empresaId, body.loja_id || null, colaborador_id, mot.id, mot.motivo, mot.deducao,
         data, String(body.obs || '').trim() || null, criadoPor || null).lastInsertRowid;
}

// Lançamentos do mês (p/ a grade do supervisor). Filtra por loja se informada.
function lancamentosMes(empresaId, { mes, ano, lojaId } = {}) {
  const cond = lojaId ? 'AND l.loja_id=?' : '';
  const args = lojaId ? [empresaId, ym(mes, ano), lojaId] : [empresaId, ym(mes, ano)];
  return db.prepare(`SELECT l.*, c.nome AS colaborador_nome
    FROM conduta_lancamentos l
    LEFT JOIN colaboradores c ON c.id = l.colaborador_id
    WHERE l.empresa_id=? AND substr(l.data,1,7)=? ${cond}
    ORDER BY l.data DESC, l.id DESC`).all(...args);
}

// Exclui um lançamento — a partir daí ele NÃO conta mais (Joe: "excluída → desconsidera").
function excluir(empresaId, id) {
  db.prepare('DELETE FROM conduta_lancamentos WHERE id=? AND empresa_id=?').run(id, empresaId);
}

// Nota de conduta do colaborador no mês: 100 − Σ deduções (piso 0).
function nota(empresaId, colaboradorId, mes, ano) {
  const r = db.prepare(`SELECT COALESCE(SUM(deducao),0) s FROM conduta_lancamentos
     WHERE empresa_id=? AND colaborador_id=? AND substr(data,1,7)=?`)
    .get(empresaId, colaboradorId, ym(mes, ano));
  return Math.max(0, 100 - (r.s || 0));
}

// Lançamentos de um colaborador no mês (p/ ele ver suas ocorrências de conduta — só info).
function lancamentosColaborador(empresaId, colaboradorId, mes, ano) {
  return db.prepare(`SELECT id, motivo_txt AS motivo, deducao, data, obs
     FROM conduta_lancamentos WHERE empresa_id=? AND colaborador_id=? AND substr(data,1,7)=?
     ORDER BY data DESC, id DESC`).all(empresaId, colaboradorId, ym(mes, ano));
}

module.exports = {
  motivos, salvarMotivo, excluirMotivo, colaboradoresLoja,
  lancar, lancamentosMes, excluir, nota, lancamentosColaborador,
};

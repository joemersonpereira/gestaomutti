// 460_sup_acao.js — Ações da loja viram LISTA cadastrável (Joe 2026-12-10).
// Antes o Supervisão tinha 2 ações FIXAS no código (arrumação + engajamento). Agora a gestão
// cadastra quantas ações quiser (vitrine, reposição, limpeza, fardamento, abordagem...) e avalia
// CADA uma por loja/mês (Ótimo/Bom/Regular/Fraco). Tudo cai no MESMO pilar Organização, agora num
// único indicador dinâmico "Ações da loja" = média das ações daquela loja no mês.
// Ratings reaproveitam sup_validacao com tipo='acao' + ref_id=sup_acao.id (igual às campanhas).
// v2.0 (Postgres): CREATE TABLE sup_acao (id serial pk, empresa_id text, nome text, ordem int,
//   ativo bool default true, criado_em timestamptz default now()); ratings em sup_validacao
//   (tipo='acao', ref_id=sup_acao.id); indicador 'acoes_loja' em indicadores_def (pilar organizacao).
const db = require('../connection');
console.log('▶ Migração 460 — Ações da loja (lista cadastrável)');

db.prepare(`CREATE TABLE IF NOT EXISTS sup_acao (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  nome       TEXT NOT NULL,
  ordem      INTEGER DEFAULT 0,
  ativo      INTEGER DEFAULT 1,
  criado_em  TEXT DEFAULT (datetime('now'))
)`).run();
db.prepare(`CREATE INDEX IF NOT EXISTS idx_supacao ON sup_acao (empresa_id, ativo, ordem)`).run();

// Lista inicial (a gestão edita na tela). As 2 primeiras SÃO as antigas (p/ migrar as notas já dadas).
const SEED = ['Arrumação da loja', 'Engajamento da equipe', 'Vitrine e exposição', 'Reposição / ruptura', 'Limpeza', 'Fardamento'];

const orgs = db.prepare(`SELECT DISTINCT empresa_id FROM pilares WHERE id='organizacao'`).all();
const insAcao = db.prepare(`INSERT INTO sup_acao (empresa_id, nome, ordem) VALUES (?,?,?)`);
// id 'acoes_sup' (ações do supervisor) — NÃO reutilizar 'acoes_loja', que já é um indicador do
// pilar qualidade ('Ações de loja cumpridas', alimentado por campanhasPct/comprovante de Trade).
const insInd = db.prepare(`INSERT OR IGNORE INTO indicadores_def (id,empresa_id,pilar_id,nome,min,fonte,acao,ordem,ativo)
  VALUES ('acoes_sup',?,'organizacao','Ações da loja',?, 'live', 'Notas das ações da loja abaixo do esperado — alinhar arrumação, exposição e engajamento com o gerente.', 10, 1)`);
const desativaOld = db.prepare(`UPDATE indicadores_def SET ativo=0 WHERE empresa_id=? AND id IN ('acoes_arrumacao','engajamento_acoes')`);

for (const { empresa_id } of orgs) {
  // indicador dinâmico novo + desativa os 2 fixos antigos
  insInd.run(empresa_id, 85);
  desativaOld.run(empresa_id);

  // semeia a lista só se a empresa ainda não tem ações (idempotente)
  const jaTem = db.prepare(`SELECT COUNT(*) n FROM sup_acao WHERE empresa_id=?`).get(empresa_id).n;
  if (!jaTem) {
    const ids = SEED.map((nome, i) => insAcao.run(empresa_id, nome, i).lastInsertRowid);
    // migra as notas já dadas (arrumacao→1ª ação, engajamento→2ª) p/ não perder histórico
    const idArrum = ids[0], idEngaj = ids[1];
    const migra = db.prepare(`UPDATE OR IGNORE sup_validacao SET tipo='acao', ref_id=? WHERE empresa_id=? AND tipo=?`);
    const nA = migra.run(String(idArrum), empresa_id, 'arrumacao').changes;
    const nE = migra.run(String(idEngaj), empresa_id, 'engajamento').changes;
    console.log(`  • ${empresa_id}: ${SEED.length} ações semeadas; migradas ${nA} arrumação + ${nE} engajamento`);
  }
}
console.log('✓ Migração 460 concluída (sup_acao + indicador acoes_loja)');

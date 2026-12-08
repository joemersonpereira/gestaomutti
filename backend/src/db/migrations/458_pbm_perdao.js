// 458_pbm_perdao.js — Joe 2026-12-08 ("perdão PBM"):
// o SUPERVISOR revisa a justificativa de um item que o colaborador deixou de passar no
// PBM e, aceitando-a, PERDOA o item — ele deixa de impactar negativamente (volta a contar
// como se tivesse passado na aderência e na trava dos 5%).
//
// Adiciona 3 colunas à pbm_justificativa já existente (migr 436). Idempotente: só adiciona
// a coluna se ainda não existir (ALTER protegido).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE pbm_justificativa
//   ADD COLUMN IF NOT EXISTS perdoado     boolean     DEFAULT false,
//   ADD COLUMN IF NOT EXISTS perdoado_por text,
//   ADD COLUMN IF NOT EXISTS perdoado_em  timestamptz;
// -- aderência ajustada = (via + perdoados) / eleg, limitada a 1.0. perdoados = itens
// --   com perdoado=true no (empresa_id, colaborador_id, mes, ano).
const db = require('../connection');
console.log('▶ Migração 458 — perdão PBM (supervisor aceita a justificativa)');

const cols = db.prepare(`PRAGMA table_info(pbm_justificativa)`).all().map(c => c.name);
function addCol(nome, ddl) {
  if (!cols.includes(nome)) {
    db.exec(`ALTER TABLE pbm_justificativa ADD COLUMN ${ddl}`);
    console.log(`  + coluna ${nome}`);
  }
}
addCol('perdoado', 'perdoado INTEGER DEFAULT 0');
addCol('perdoado_por', 'perdoado_por TEXT');
addCol('perdoado_em', 'perdoado_em TEXT');

console.log('✓ Migração 458 concluída (pbm_justificativa.perdoado/perdoado_por/perdoado_em)');

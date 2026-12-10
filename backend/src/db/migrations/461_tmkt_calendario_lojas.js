// 461_tmkt_calendario_lojas.js — lojas participantes da ação/campanha (Joe 2026-12-10).
// Às vezes uma loja NÃO participa de uma ação — não dá pra cobrar/avaliar essa loja. Agora o
// evento do calendário guarda a lista de lojas que participam (JSON de loja_ids). VAZIO/NULL =
// todas participam (comportamento antigo). No validador do Supervisão, só as lojas participantes
// aparecem pra marcar execução.
// v2.0 (Postgres): ALTER TABLE tmkt_calendario ADD COLUMN lojas jsonb;  -- array de loja_id; NULL=todas
const db = require('../connection');
const cols = db.prepare(`PRAGMA table_info(tmkt_calendario)`).all().map(c => c.name);
if (!cols.includes('lojas')) {
  db.prepare(`ALTER TABLE tmkt_calendario ADD COLUMN lojas TEXT`).run(); // JSON array de loja_id; NULL = todas
  console.log('✓ Migração 461 — tmkt_calendario.lojas (lojas participantes da ação)');
} else {
  console.log('• Migração 461 — coluna lojas já existe, nada a fazer');
}

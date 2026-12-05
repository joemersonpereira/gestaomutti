// 439 — Competição: piso "pra valer" (Joe 2026-12-05).
// "Pra a campanha valer, a pessoa precisa vender ACIMA de X (un ou R$) pra receber o prêmio."
// É um gate de qualificação que vale pra QUALQUER modelo de prêmio (pódio, por unidade etc.):
// quem não atingir `min_para_valer` (na unidade de `medida` da competição) fica com prêmio 0,
// mas continua aparecendo no ranking/pódio. 0/NULL = sem piso.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE competicao ADD COLUMN IF NOT EXISTS min_para_valer numeric;
const db = require('../connection');
console.log('▶ Migração 439 — competicao.min_para_valer');
const has = db.prepare("PRAGMA table_info(competicao)").all().some(c => c.name === 'min_para_valer');
if (!has) db.exec('ALTER TABLE competicao ADD COLUMN min_para_valer REAL');
console.log('✓ Migração 439 concluída');

// 430_anexo_conferido.js — Joe 2026-12-03.
// Validação da CONFERÊNCIA do anexo de tesouraria (depósito/recarga/despesa) pela gestão.
// Diferente da validação FISCAL (fiscal_conf = é nota fiscal ou não): aqui a gestão/financeiro
// CONFERE que o anexo bate com o fechamento do caixa (ex.: o depósito de R$8.205 confere com o
// que o caixa fechou). conferido: NULL = não conferido, 1 = conferido (ok). Idempotente.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE tesouraria_anexo ADD COLUMN IF NOT EXISTS conferido smallint;      -- 1 = conferido ok
// ALTER TABLE tesouraria_anexo ADD COLUMN IF NOT EXISTS conferido_por text;
// ALTER TABLE tesouraria_anexo ADD COLUMN IF NOT EXISTS conferido_em timestamptz;
// Fluxo: a gestão (Financeiro/Tesouraria/…) marca conferido=1 no anexo (POST /anexos/:id/conferir);
//   ↺ limpa (conferido=NULL) p/ refazer. Escopado por empresa_id. Sem semear nada.
const db = require('../connection');
console.log('▶ Migração 430 — tesouraria_anexo.conferido (validação da conferência)');
const cols = db.prepare("PRAGMA table_info(tesouraria_anexo)").all().map(c => c.name);
if (!cols.includes('conferido')) db.exec('ALTER TABLE tesouraria_anexo ADD COLUMN conferido INTEGER');
if (!cols.includes('conferido_por')) db.exec('ALTER TABLE tesouraria_anexo ADD COLUMN conferido_por TEXT');
if (!cols.includes('conferido_em')) db.exec('ALTER TABLE tesouraria_anexo ADD COLUMN conferido_em TEXT');
console.log('✓ Migração 430 concluída (tesouraria_anexo.conferido)');

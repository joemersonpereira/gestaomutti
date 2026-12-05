// 435_mercado_crescimento.js — Joe 2026-12-05: crescimento do MERCADO farmacêutico (setor),
// usado como referência/benchmark ao lançar metas de venda (aba Metas › Loja). É um CADASTRO
// (não valor fixo no código): a gestão atualiza quando sai um dado novo do setor. Semeado com o
// dado público mais recente (IQVIA/Abafarma, varejo farmacêutico, 12 meses até set/2026: +10,7%).
// Idempotente — INSERT OR IGNORE não sobrescreve atualização posterior da gestão.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS mercado_crescimento (
//   empresa_id   text PRIMARY KEY,
//   pct          numeric,            -- crescimento do mercado no período (%)
//   fonte        text,               -- de onde veio (ex.: 'IQVIA/Abafarma — varejo farmacêutico, 12 meses')
//   referencia   text,               -- período de referência (ex.: 'set/2026')
//   atualizado_por text, atualizado_em timestamptz DEFAULT now());
const db = require('../connection');
console.log('▶ Migração 435 — mercado_crescimento (benchmark do setor p/ metas)');

db.exec(`CREATE TABLE IF NOT EXISTS mercado_crescimento (
  empresa_id     TEXT PRIMARY KEY,
  pct            REAL,
  fonte          TEXT,
  referencia     TEXT,
  atualizado_por TEXT,
  atualizado_em  TEXT
)`);

db.prepare(`INSERT OR IGNORE INTO mercado_crescimento (empresa_id, pct, fonte, referencia, atualizado_por, atualizado_em)
  VALUES (?,?,?,?,?, datetime('now'))`)
  .run('empresa-mutti-001', 10.7, 'IQVIA/Abafarma — varejo farmacêutico, 12 meses', 'set/2026', 'seed');

console.log('✓ Migração 435 concluída (mercado_crescimento)');

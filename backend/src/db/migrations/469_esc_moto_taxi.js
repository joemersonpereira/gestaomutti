// 469_esc_moto_taxi.js — Joe 2026-12-12 (Escala, cadastro de moto-táxi):
// O entregador quando folga é coberto por MOTO-TÁXI (serviço externo, não é funcionário do ERP, por
// isso não aparece em Pessoas). Aba própria pra cadastrar o moto-táxi por cidade (e loja, opcional).
// Na escala, a folga do entregador passa a mostrar "🏍️ coberto por Moto-táxi Fulano" pra equipe saber
// quem cobre a rota naquele dia (rodízio entre os ativos daquela loja/cidade).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS esc_moto_taxi (
//   id          uuid PRIMARY KEY,
//   empresa_id  text NOT NULL,
//   cidade      text NOT NULL,
//   nome        text NOT NULL,
//   loja_id     text,                 -- opcional: moto-táxi de uma loja específica (NULL = toda a cidade)
//   telefone    text,
//   ativo       boolean DEFAULT true,
//   criado_em   timestamptz DEFAULT now()
// );
// CREATE INDEX IF NOT EXISTS idx_esc_moto_taxi_emp_cid ON esc_moto_taxi (empresa_id, cidade);
const db = require('../connection');
console.log('▶ Migração 469 — esc_moto_taxi');

db.exec(`CREATE TABLE IF NOT EXISTS esc_moto_taxi (
  id         TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  cidade     TEXT NOT NULL,
  nome       TEXT NOT NULL,
  loja_id    TEXT,
  telefone   TEXT,
  ativo      INTEGER DEFAULT 1,
  criado_em  TEXT DEFAULT (datetime('now'))
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_esc_moto_taxi_emp_cid ON esc_moto_taxi (empresa_id, cidade)');

console.log('✓ Migração 469 concluída');

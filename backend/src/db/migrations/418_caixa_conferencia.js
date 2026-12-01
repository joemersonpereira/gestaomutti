// 418_caixa_conferencia.js — Joe 2026-12-01: substitui a planilha "DATA CONFERENCIA DOS CAIXAS".
// Por conta/loja, guarda até que data o caixa está FINALIZADO (conferido) + uma observação. Sem saldo.
// Uma linha por loja (caixa). Idempotente, auto no boot.
const db = require('../connection');
db.exec(`
CREATE TABLE IF NOT EXISTS caixa_conferencia (
  loja_id        TEXT PRIMARY KEY,         -- = lojas.id (um caixa por loja)
  empresa_id     TEXT NOT NULL,
  finalizado_ate TEXT,                     -- YYYY-MM-DD — até que data o caixa está conferido
  observacao     TEXT,
  por            TEXT,
  atualizado_em  TEXT DEFAULT (datetime('now'))
);`);
console.log('✅ migration 418: caixa_conferencia (data de conferência dos caixas por loja)');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS caixa_conferencia (
  loja_id uuid PRIMARY KEY REFERENCES lojas(id) ON DELETE CASCADE, empresa_id text NOT NULL,
  finalizado_ate date, observacao text, por text, atualizado_em timestamptz DEFAULT now());
-- 1 linha por loja; a tela lista todas as lojas ativas, mesmo sem linha (finalizado_ate/observacao vazios).
*/

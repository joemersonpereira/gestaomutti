// 414_tmkt_espaco_loja_unidade.js — Trade: cada espaço-loja tem N vagas (quantidade). O Joe quer
// IDENTIFICAR cada unidade (ex.: Monitor 3 → C1, C2, C3) com um rótulo e uma FOTO própria, pra saber
// qual gôndola/monitor é qual na hora de vender/comprovar. Joe 2026-11-27. Auto no boot.
const db = require('../connection');
db.exec(`
CREATE TABLE IF NOT EXISTS tmkt_espaco_loja_unidade (
  id             TEXT PRIMARY KEY,
  empresa_id     TEXT NOT NULL,
  espaco_loja_id TEXT NOT NULL,
  numero         INTEGER NOT NULL,     -- 1..quantidade (casa com a vaga/slot)
  rotulo         TEXT,                 -- ex.: C1, C2, C3 (identificação da unidade)
  foto           TEXT,                 -- base64 (data URL) da foto daquela unidade
  criado_em      TEXT DEFAULT (datetime('now'))
);`);
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tmkt_elu ON tmkt_espaco_loja_unidade (espaco_loja_id, numero)`);
console.log('✅ migration 414: tmkt_espaco_loja_unidade');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS tmkt_espaco_loja_unidade (
  id uuid PRIMARY KEY, empresa_id text NOT NULL,
  espaco_loja_id uuid NOT NULL REFERENCES tmkt_espaco_loja(id) ON DELETE CASCADE,
  numero integer NOT NULL, rotulo text, foto bytea, criado_em timestamptz DEFAULT now(),
  UNIQUE (espaco_loja_id, numero)
);
-- cada unidade = uma vaga do espaço-loja (numero 1..quantidade). rotulo (C1..) + foto própria.
-- Em Postgres a foto vai em bytea/object storage; no SQLite vai base64 na coluna foto.
*/

// 425_escala_cobertura.js — Joe 2026-12-02: na grade da escala, poder COLOCAR O NOME de quem cobriu a
// entrega naquele dia (ex.: moto-taxi, quando um dos entregadores folga). Não é recurso do solver — é só
// uma anotação de cobertura por dia (texto livre). Uma por (empresa, cidade, data). Idempotente.
const db = require('../connection');
db.prepare(`CREATE TABLE IF NOT EXISTS esc_cobertura (
  empresa_id  TEXT NOT NULL,
  cidade      TEXT NOT NULL,
  data        TEXT NOT NULL,            -- 'yyyy-MM-dd'
  texto       TEXT,                     -- nome de quem cobriu (moto-taxi etc.)
  criado_por  TEXT,
  atualizado_em TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, cidade, data)
)`).run();
console.log('✅ migration 425: esc_cobertura');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS esc_cobertura (
  empresa_id text NOT NULL, cidade text NOT NULL, data date NOT NULL, texto text,
  criado_por text, atualizado_em timestamp DEFAULT now(), PRIMARY KEY (empresa_id, cidade, data));
-- Anotação livre de cobertura por dia (ex.: moto-taxi na folga do entregador). Mostra na grade; não entra no solver.
*/

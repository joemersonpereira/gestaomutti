// 413_evento_captacao.js — LINK de captação PÚBLICO (sem login) por evento. A gestão gera um link
// (token) pra um evento; no balcão a equipe abre o link e capta nome/CPF/telefone/email sem ter conta.
// Cada captação vira um evento_lead (status 'novo') daquela empresa/evento. Joe 2026-11-23. Auto no boot.
const db = require('../connection');
db.exec(`
CREATE TABLE IF NOT EXISTS evento_captacao (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  evento     TEXT NOT NULL,
  token      TEXT NOT NULL,
  ativo      INTEGER NOT NULL DEFAULT 1,
  total      INTEGER NOT NULL DEFAULT 0,   -- quantos leads já entraram por esse link
  criado_por TEXT,
  criado_em  TEXT DEFAULT (datetime('now'))
);`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_evento_captacao_token ON evento_captacao (token)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_evento_captacao_emp ON evento_captacao (empresa_id, ativo)`);
console.log('✅ migration 413: evento_captacao');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS evento_captacao (
  id bigserial PRIMARY KEY, empresa_id text NOT NULL, evento text NOT NULL, token text NOT NULL,
  ativo boolean NOT NULL DEFAULT true, total integer NOT NULL DEFAULT 0,
  criado_por text, criado_em timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_evento_captacao_token ON evento_captacao (token);
-- Link público: POST /api/credi/captar/:token cria um evento_lead (status 'novo') da empresa/evento
-- do token (sem auth). Token unguessable; só cria lead (baixo risco). Desativar com ativo=false.
*/

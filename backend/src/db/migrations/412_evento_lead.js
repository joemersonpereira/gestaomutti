// 412_evento_lead.js — Captação de leads em EVENTOS (Joe 2026-11-23). Num evento a equipe oferece o
// serviço de CREDIÁRIO e capta nome/CPF/telefone/email na hora; depois a gestão entra em contato pra
// fazer o cadastro. Fila simples de leads com status (novo → contato → fechado/descartado). SQLite do app.
const db = require('../connection');
db.exec(`
CREATE TABLE IF NOT EXISTS evento_lead (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id    TEXT NOT NULL,
  evento        TEXT,                      -- nome do evento (ex.: "Feira da Cidade - Nov/26")
  nome          TEXT NOT NULL,
  cpf           TEXT,                       -- só dígitos
  telefone      TEXT,                       -- só dígitos
  email         TEXT,
  servico       TEXT DEFAULT 'crediario',   -- serviço oferecido (default crediário; extensível)
  obs           TEXT,
  status        TEXT NOT NULL DEFAULT 'novo',  -- novo | contato | ficha | fechado | descartado
  token         TEXT,                       -- link do portal público (preencher ficha + anexar docs)
  ficha_json    TEXT,                       -- ficha que a pessoa preencheu no portal (JSON)
  ficha_em      TEXT,                       -- quando enviou a ficha
  criado_por    TEXT,
  criado_em     TEXT DEFAULT (datetime('now')),
  contatado_por TEXT,
  contatado_em  TEXT
);`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_evento_lead ON evento_lead (empresa_id, evento, status)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_evento_lead_token ON evento_lead (token)`);
db.exec(`
CREATE TABLE IF NOT EXISTS evento_lead_doc (
  id         TEXT PRIMARY KEY,
  lead_id    INTEGER NOT NULL,
  empresa_id TEXT NOT NULL,
  tipo       TEXT,                          -- RG/CNH, CPF, Comp. Residência, Comp. Renda, Outro
  nome       TEXT,
  mime       TEXT,
  dados      TEXT,                          -- base64 (data URL); portal limita o tamanho
  criado_em  TEXT DEFAULT (datetime('now'))
);`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_evento_lead_doc ON evento_lead_doc (lead_id)`);
console.log('✅ migration 412: evento_lead (+ token/ficha + evento_lead_doc)');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS evento_lead (
  id            bigserial PRIMARY KEY,
  empresa_id    text NOT NULL,
  evento        text,
  nome          text NOT NULL,
  cpf           text,
  telefone      text,
  email         text,
  servico       text DEFAULT 'crediario',
  obs           text,
  status        text NOT NULL DEFAULT 'novo',  -- novo | contato | ficha | fechado | descartado
  token         text,
  ficha_json    jsonb,
  ficha_em      timestamptz,
  criado_por    text,
  criado_em     timestamptz DEFAULT now(),
  contatado_por text,
  contatado_em  timestamptz
);
CREATE INDEX IF NOT EXISTS idx_evento_lead ON evento_lead (empresa_id, evento, status);
CREATE INDEX IF NOT EXISTS idx_evento_lead_token ON evento_lead (token);
CREATE TABLE IF NOT EXISTS evento_lead_doc (
  id uuid PRIMARY KEY, lead_id bigint NOT NULL REFERENCES evento_lead(id), empresa_id text NOT NULL,
  tipo text, nome text, mime text, dados bytea, criado_em timestamptz DEFAULT now()
);
-- CPF/telefone guardados só com dígitos; a formatação é na tela. Portal público preenche a ficha_json
-- e anexa docs (em Postgres os docs vão em bytea / object storage). Dado pessoal: LGPD (consentimento
-- no portal) e restringir acesso a quem faz o contato.
*/

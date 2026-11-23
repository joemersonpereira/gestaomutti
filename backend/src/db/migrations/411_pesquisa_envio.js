// 411_pesquisa_envio.js — CONTROLE de envios da Pesquisa de Preço. O Joe envia a planilha de produtos
// pra empresa de pesquisa (Pricemet) e precisa acompanhar o que foi enviado e o status (Pesquisando →
// Devolvido). Guarda a planilha ENVIADA e a DEVOLUTIVA (base64) + o resumo do cruzamento ao devolver.
// Joe 2026-11-23. AUTO-EXECUTÁVEL no require (padrão da prod).
const db = require('../connection');
db.exec(`
CREATE TABLE IF NOT EXISTS pesquisa_envio (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id    TEXT NOT NULL,
  titulo        TEXT NOT NULL,
  cidades       TEXT,                       -- csv opcional (ex.: "Esplanada, Rio Real")
  qtd_produtos  INTEGER DEFAULT 0,
  enviado_em    TEXT NOT NULL,              -- YYYY-MM-DD
  prazo         TEXT,                       -- YYYY-MM-DD opcional (previsão de retorno)
  status        TEXT NOT NULL DEFAULT 'pesquisando',  -- pesquisando | devolvido | cancelado
  devolvido_em  TEXT,
  obs           TEXT,
  arquivo_nome  TEXT,                        -- nome da planilha enviada
  arquivo_b64   TEXT,                        -- bytes da planilha enviada (p/ re-baixar)
  devolutiva_nome TEXT,
  devolutiva_b64  TEXT,                      -- bytes da devolutiva
  resumo_json   TEXT,                        -- resumo do cruzamento ao devolver (maisCaro etc.)
  criado_por    TEXT,
  criado_em     TEXT DEFAULT (datetime('now'))
);`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_pesquisa_envio_emp ON pesquisa_envio (empresa_id, status, enviado_em)`);
console.log('✅ migration 411: pesquisa_envio');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS pesquisa_envio (
  id            bigserial PRIMARY KEY,
  empresa_id    text NOT NULL,
  titulo        text NOT NULL,
  cidades       text,
  qtd_produtos  integer DEFAULT 0,
  enviado_em    date NOT NULL,
  prazo         date,
  status        text NOT NULL DEFAULT 'pesquisando',   -- pesquisando | devolvido | cancelado
  devolvido_em  date,
  obs           text,
  arquivo_nome  text,
  arquivo_bytes bytea,                      -- em Postgres guarde os bytes crus (bytea), não base64
  devolutiva_nome text,
  devolutiva_bytes bytea,
  resumo_json   jsonb,
  criado_por    text,
  criado_em     timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pesquisa_envio_emp ON pesquisa_envio (empresa_id, status, enviado_em);
-- Fluxo: INSERT ao enviar (status 'pesquisando'); ao subir a devolutiva, roda o cruzamento, grava
-- devolutiva_bytes + resumo_json e UPDATE status='devolvido', devolvido_em=current_date.
*/

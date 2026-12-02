// 424_pesquisa_correcao.js — Joe 2026-12-02: ao subir o retorno da pesquisa de preço, acompanhar as
// CORREÇÕES — cada item "mais caro" vira uma tarefa (pendente/corrigido) p/ ver se o responsável está
// ajustando o preço. Ligado ao envio (pesquisa_envio). Idempotente.
const db = require('../connection');
db.prepare(`CREATE TABLE IF NOT EXISTS pesquisa_correcao (
  id            TEXT PRIMARY KEY,
  empresa_id    TEXT NOT NULL,
  envio_id      INTEGER NOT NULL,            -- pesquisa_envio.id
  ean           TEXT,
  produto       TEXT,
  cidade        TEXT,
  nosso_preco   REAL,
  menor_conc    REAL,
  concorrente   TEXT,                        -- nome do menor concorrente (coluna da devolutiva)
  sugerido      REAL,                        -- preço psicológico ≤ menor conc (,90/,99)
  gap           REAL,
  status        TEXT NOT NULL DEFAULT 'pendente',  -- pendente | corrigido
  confirmado_erp INTEGER NOT NULL DEFAULT 0, -- 1 = recruzamento confirmou que não está mais "mais caro"
  corrigido_por TEXT,
  corrigido_em  TEXT,
  criado_em     TEXT DEFAULT (datetime('now'))
)`).run();
try { db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS ux_pesq_correcao ON pesquisa_correcao(empresa_id, envio_id, ean, cidade)').run(); } catch (e) { /* ok */ }
console.log('✅ migration 424: pesquisa_correcao');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS pesquisa_correcao (
  id uuid PRIMARY KEY, empresa_id text NOT NULL, envio_id bigint NOT NULL,
  ean text, produto text, cidade text, nosso_preco numeric, menor_conc numeric, concorrente text,
  sugerido numeric, gap numeric, status text NOT NULL DEFAULT 'pendente',
  confirmado_erp boolean NOT NULL DEFAULT false, corrigido_por text, corrigido_em timestamp,
  criado_em timestamp DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS ux_pesq_correcao ON pesquisa_correcao(empresa_id, envio_id, ean, cidade);
-- Ao subir o retorno, grava 1 linha por item "mais caro" (sugerido = maior preço psicológico ≤ menor conc).
-- Responsável marca corrigido; "conferir no ERP" recruza e marca confirmado_erp quando não está mais caro.
*/

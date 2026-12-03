// 428_justificativa_caixa.js — Joe 2026-12-03 (CORREÇÕES NOVAS, demanda 10):
// No Portal (link CPF), o colaborador pode JUSTIFICAR uma diferença/pontuação dele. A justificativa
// volta pra aba "Diferença de Caixa" da gestão, mostrando um aviso ao lado do nome de que alguém
// justificou algo. A justificativa é amarrada ao operador + a diferença (data/valor/tipo/loja).
const db = require('../connection');
console.log('▶ Migração 428 — tesouraria_justificativa (justificativa do caixa no portal)');

db.exec(`CREATE TABLE IF NOT EXISTS tesouraria_justificativa (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  cpf TEXT,
  operador TEXT NOT NULL,
  loja_id TEXT,
  ref_data TEXT,           -- data da diferença/ponto justificado
  ref_valor REAL,          -- valor da diferença (ajuda a casar com a linha)
  ref_tipo TEXT,           -- falta | sobra | correcao_cartao | ponto
  texto TEXT NOT NULL,
  visto INTEGER NOT NULL DEFAULT 0,  -- a gestão já leu?
  criado_em TEXT DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS ix_tes_just ON tesouraria_justificativa(empresa_id, operador, ref_data)`);

console.log('✓ Migração 428 concluída');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS tesouraria_justificativa (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  empresa_id text NOT NULL,
  cpf text,
  operador text NOT NULL,
  loja_id text,
  ref_data date,
  ref_valor numeric(12,2),
  ref_tipo text,
  texto text NOT NULL,
  visto boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_tes_just ON tesouraria_justificativa(empresa_id, operador, ref_data);
-- Fluxo: Portal (público por CPF) grava a justificativa (operador = nome do colaborador da sessão,
--   cpf = o da sessão). A aba Diferença de Caixa (gestão) lê por operador no período e mostra o aviso
--   ao lado do nome; a gestão pode marcar visto=true ao ler.
*/

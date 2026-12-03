// 426_caixa_pagamento.js — Joe 2026-12-03 (CORREÇÕES NOVAS): "Débitos por caixa" com quitação PARCIAL.
// O débito do caixa é o ACUMULADO EM MÓDULO das diferenças fora de ±limiar (calculado do ERP, dinâmico).
// A gestão registra PAGAMENTOS (quitações) contra esse acumulado — pode quitar uma parte (ex.: pagar
// 30,00 de 41,90 → fica devendo 11,90) e o restante continua em aberto. Cada pagamento é um lançamento;
// "em aberto" = acumulado − soma dos pagamentos. Substitui o fluxo antigo de "a pagar" com contato/SLA.
const db = require('../connection');
console.log('▶ Migração 426 — tesouraria_caixa_pagamento (quitação parcial do débito do caixa)');

db.exec(`CREATE TABLE IF NOT EXISTS tesouraria_caixa_pagamento (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  operador TEXT NOT NULL,
  loja_id TEXT,
  valor REAL NOT NULL DEFAULT 0,
  data TEXT,
  obs TEXT,
  por TEXT,
  criado_em TEXT DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS ix_tes_cx_pgto ON tesouraria_caixa_pagamento(empresa_id, operador)`);

console.log('✓ Migração 426 concluída');

/* === Caminho técnico v2.0 (Postgres) ===
CREATE TABLE IF NOT EXISTS tesouraria_caixa_pagamento (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  empresa_id text NOT NULL,
  operador text NOT NULL,
  loja_id text,
  valor numeric(12,2) NOT NULL DEFAULT 0,
  data date,
  obs text,
  por text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_tes_cx_pgto ON tesouraria_caixa_pagamento(empresa_id, operador);
-- "em aberto" por caixa = acumulado_em_modulo(diferencas fora de ±limiar, excl. correção de cartão)
--   MENOS COALESCE(SUM(pagamento.valor),0). Pagamento parcial reduz o saldo; novas diferenças aumentam.
*/

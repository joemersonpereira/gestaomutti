// 431_precificacao_motor.js — Joe 2026-12-04: Motor de Precificação (aba nova em Precificação).
// Simulador item a item vindo do ERP (venda 3m bruto/desconto/líquido/CMV, grupo, curva, PMC, custo,
// markup/desconto/margem) com NÍVEL de preço 1–10 configurável, SUBGRUPO estratégico (Tráfego/Renda/
// Combate, cadastro) e AJUSTE por preço/desconto/markup (salvo), + comparativo de Lucro Bruto.
// Baseado na planilha "MOTOR DE PRECIFICAÇÃO - LOJA ESPLANADA". Idempotente.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS precificacao_motor_config (
//   empresa_id text PRIMARY KEY, config_json jsonb NOT NULL, atualizado_em timestamptz DEFAULT now());
// CREATE TABLE IF NOT EXISTS precificacao_motor_subgrupo (
//   empresa_id text NOT NULL, produto_id bigint NOT NULL, subgrupo text NOT NULL,
//   por text, atualizado_em timestamptz DEFAULT now(), PRIMARY KEY (empresa_id, produto_id));
// CREATE TABLE IF NOT EXISTS precificacao_motor_ajuste (
//   empresa_id text NOT NULL, produto_id bigint NOT NULL,
//   modo text NOT NULL,          -- 'preco' | 'desconto' | 'markup'
//   valor numeric NOT NULL,      -- preço unit (preco) OU fração 0..1 (desconto/markup)
//   por text, atualizado_em timestamptz DEFAULT now(), PRIMARY KEY (empresa_id, produto_id));
// config_json: { niveis:[{nivel,ate}], subgrupoPorCurva:{A,B,C,D}, grupoMap:{...} }.
// Resolução do subgrupo por item: override[produto] || subgrupoPorCurva[curva] || '—'.
// AL (preço final): modo preco→valor; desconto→PMC-(PMC*valor); markup→custo+(custo*valor); nenhum→preço atual.
const db = require('../connection');
console.log('▶ Migração 431 — Motor de Precificação (config + subgrupo + ajuste)');

db.exec(`CREATE TABLE IF NOT EXISTS precificacao_motor_config (
  empresa_id    TEXT PRIMARY KEY,
  config_json   TEXT NOT NULL,
  atualizado_em TEXT DEFAULT (datetime('now'))
)`);
db.exec(`CREATE TABLE IF NOT EXISTS precificacao_motor_subgrupo (
  empresa_id    TEXT NOT NULL,
  produto_id    INTEGER NOT NULL,
  subgrupo      TEXT NOT NULL,
  por           TEXT,
  atualizado_em TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, produto_id)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS precificacao_motor_ajuste (
  empresa_id    TEXT NOT NULL,
  produto_id    INTEGER NOT NULL,
  modo          TEXT NOT NULL,       -- 'preco' | 'desconto' | 'markup'
  valor         REAL NOT NULL,       -- preço unit (preco) OU fração 0..1 (desconto/markup)
  por           TEXT,
  atualizado_em TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, produto_id)
)`);
console.log('✓ Migração 431 concluída (precificacao_motor_*)');

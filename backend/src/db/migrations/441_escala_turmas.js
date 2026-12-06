// 441_escala_turmas.js — Joe 2026-12-06 (Escala v3, motor de turmas):
// A loja abre de X a X; TURMAS cobrem faixas desse horário; VOLANTES cobrem quem falta.
// Quantas pessoas por turma = HÍBRIDO: o ERP sugere pela curva de movimento (vendas/hora ÷
// produtividade) e a gestão ajusta/trava. Mínimo POR FUNÇÃO dentro da turma.
//   - esc_turma: turmas fixas por loja, cada uma marca os dias que vale e o mín. por função.
//   - esc_regra.vendas_hora_pessoa: produtividade cadastrável (nada fixo no código) p/ a sugestão.
//   - esc_pessoa.cobre_efetivo: "estagiário volante" — estagiário experiente que PODE assumir vaga
//     de efetivo (conta na necessidade, ao contrário do estagiário comum, que é mão extra).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS esc_turma (
//   id          bigserial PRIMARY KEY,
//   empresa_id  text NOT NULL,
//   loja_id     text NOT NULL,
//   nome        text NOT NULL,                 -- "Manhã", "Tarde", "Fechamento"
//   inicio      text NOT NULL,                 -- 'HH:MM'
//   fim         text NOT NULL,                 -- 'HH:MM'
//   dias_json   text NOT NULL DEFAULT '[1,1,1,1,1,1,0]',  -- int[7], dom=idx6
//   min_func_json text NOT NULL DEFAULT '{}',  -- JSON {funcao: n}  (p/ ex.: {"Caixa":1,"Balcão":3})
//   ordem       int DEFAULT 0,
//   ativo       boolean DEFAULT true,
//   atualizado_em timestamptz DEFAULT now());
// CREATE INDEX IF NOT EXISTS idx_esc_turma_loja ON esc_turma (empresa_id, loja_id);
// ALTER TABLE esc_regra  ADD COLUMN IF NOT EXISTS vendas_hora_pessoa numeric;   -- produtividade
// ALTER TABLE esc_pessoa ADD COLUMN IF NOT EXISTS cobre_efetivo boolean DEFAULT false; -- estag. volante
const db = require('../connection');
console.log('▶ Migração 441 — esc_turma + vendas_hora_pessoa + cobre_efetivo (motor de turmas)');

db.exec(`CREATE TABLE IF NOT EXISTS esc_turma (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id    TEXT NOT NULL,
  loja_id       TEXT NOT NULL,
  nome          TEXT NOT NULL,
  inicio        TEXT NOT NULL,
  fim           TEXT NOT NULL,
  dias_json     TEXT NOT NULL DEFAULT '[1,1,1,1,1,1,0]',
  min_func_json TEXT NOT NULL DEFAULT '{}',
  ordem         INTEGER DEFAULT 0,
  ativo         INTEGER DEFAULT 1,
  atualizado_em TEXT DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_esc_turma_loja ON esc_turma (empresa_id, loja_id)`);

const temRegra = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_regra'").get();
if (temRegra) {
  const has = db.prepare("PRAGMA table_info(esc_regra)").all().some(c => c.name === 'vendas_hora_pessoa');
  if (!has) db.exec('ALTER TABLE esc_regra ADD COLUMN vendas_hora_pessoa REAL');
}
const temPessoa = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_pessoa'").get();
if (temPessoa) {
  const has = db.prepare("PRAGMA table_info(esc_pessoa)").all().some(c => c.name === 'cobre_efetivo');
  if (!has) db.exec('ALTER TABLE esc_pessoa ADD COLUMN cobre_efetivo INTEGER DEFAULT 0');
}

console.log('✓ Migração 441 concluída');

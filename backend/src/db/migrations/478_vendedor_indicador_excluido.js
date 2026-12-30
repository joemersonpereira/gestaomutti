// 478_vendedor_indicador_excluido.js — Joe 2026-12-30 (correção supervisão, itens 7 e 8):
// POR PADRÃO todo vendedor conta TODOS os indicadores. A gestão de pessoas (dono + allowlist,
// ex. Weleson) pode DESLIGAR um indicador para uma pessoa específica (ex.: tirar Vitamina da
// Luselete) — e isso vale tanto no Acompanhamento/premiação quanto no Portal do colaborador.
// Guardamos só as EXCLUSÕES (ausência = indicador ativo), então ninguém precisa ser semeado.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE vendedor_indicador_excluido (
//   empresa_id text NOT NULL, colaborador_id text NOT NULL, indicador text NOT NULL,
//   excluido_por text, excluido_em timestamptz DEFAULT now(),
//   PRIMARY KEY (empresa_id, colaborador_id, indicador));
const db = require('../connection');
console.log('▶ Migração 478 — vendedor_indicador_excluido (liga/desliga indicador por colaborador)');
db.exec(`CREATE TABLE IF NOT EXISTS vendedor_indicador_excluido (
  empresa_id TEXT NOT NULL,
  colaborador_id TEXT NOT NULL,
  indicador TEXT NOT NULL,
  excluido_por TEXT,
  excluido_em TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, colaborador_id, indicador)
);`);
console.log('✓ Migração 478 concluída.');

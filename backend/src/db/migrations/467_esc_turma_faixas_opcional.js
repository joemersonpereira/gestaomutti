// 467_esc_turma_faixas_opcional.js — Joe 2026-12-12 (Escala, refino das turmas):
// (1) FAIXAS: uma turma pode ter até 4 faixas de horário (ex.: manhã + tarde com intervalo de
//     almoço, tudo na mesma turma "Abertura"). Guardado em faixas_json = [{inicio,fim}, ...].
//     Compat: inicio/fim seguem valendo = faixas[0] (código antigo continua lendo).
// (2) OPCIONAL: turma não obrigatória — NÃO entra no mínimo e NÃO gera alerta de "turno
//     descoberto"; serve de turno EXTRA pra quando sobra gente. Default 0 (obrigatória).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE esc_turma ADD COLUMN IF NOT EXISTS faixas_json text;  -- JSON [{inicio,fim}] até 4; NULL = usa inicio/fim
// ALTER TABLE esc_turma ADD COLUMN IF NOT EXISTS opcional boolean DEFAULT false;
const db = require('../connection');
console.log('▶ Migração 467 — esc_turma.faixas_json + opcional');

const temTurma = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_turma'").get();
if (temTurma) {
  const cols = db.prepare('PRAGMA table_info(esc_turma)').all().map(c => c.name);
  if (!cols.includes('faixas_json')) db.exec('ALTER TABLE esc_turma ADD COLUMN faixas_json TEXT');
  if (!cols.includes('opcional')) db.exec('ALTER TABLE esc_turma ADD COLUMN opcional INTEGER DEFAULT 0');
}

console.log('✓ Migração 467 concluída');

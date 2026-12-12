// 468_esc_turma_oficial.js — Joe 2026-12-12 (Escala, nível da turma):
// Terceiro nível da turma, além de normal/opcional: OFICIAL = horário CRUCIAL da loja, não pode
// ficar sem alguém. Diferente da normal (que só gera alerta depois), a turma OFICIAL é GARANTIDA
// pelo gerador — penalidade forte (95) por deixar a faixa sem o mínimo por função.
//   - oficial=1  → gerador garante + alerta (crucial)
//   - opcional=1 → extra (bônus leve do gerador; não obriga, não alerta)
//   - ambos 0    → normal (só alerta)
// oficial e opcional são mutuamente exclusivos (o salvarTurma zera o outro).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE esc_turma ADD COLUMN IF NOT EXISTS oficial boolean DEFAULT false;
const db = require('../connection');
console.log('▶ Migração 468 — esc_turma.oficial');

const temTurma = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_turma'").get();
if (temTurma) {
  const cols = db.prepare('PRAGMA table_info(esc_turma)').all().map(c => c.name);
  if (!cols.includes('oficial')) db.exec('ALTER TABLE esc_turma ADD COLUMN oficial INTEGER DEFAULT 0');
}

console.log('✓ Migração 468 concluída');

// 448_esc_pessoa_turma.js — Joe 2026-12-08 (Escala de Trabalho):
// Vincula a pessoa a uma TURMA (faixa de horário da loja) no cadastro da escala.
// O Joe pediu poder "selecionar a turma que cadastrei" direto no card da pessoa.
// Coluna nova em esc_pessoa: turma_id → esc_turma.id (NULL = sem turma fixa).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
//   ALTER TABLE esc_pessoa ADD COLUMN turma_id INTEGER REFERENCES esc_turma(id);
const db = require('../connection');
console.log('▶ Migração 448 — esc_pessoa.turma_id');

const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_pessoa'").get();
if (temTab) {
  const cols = db.prepare('PRAGMA table_info(esc_pessoa)').all().map(c => c.name);
  if (!cols.includes('turma_id')) {
    db.prepare('ALTER TABLE esc_pessoa ADD COLUMN turma_id INTEGER').run();
    console.log('  • coluna turma_id adicionada');
  } else {
    console.log('  • turma_id já existe — nada a fazer');
  }
}
console.log('✓ Migração 448 concluída');

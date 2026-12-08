// 449_esc_pessoa_tambem_online.js — Joe 2026-12-08 (Escala de Trabalho):
// Marcador "também Online" na pessoa da escala — espelha o "Faz caixa" (tambem_caixa).
// Caso de uso: a perfumista, nos dias sem demanda de perfumaria (ex.: domingo, com
// "Mín. perfumista"=0), cobre o ONLINE. Sem este marcador ela só contava no balcão/piso
// (necessidade geral), nunca no mínimo de Online. Com ele, conta no mínimo de Online do dia.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
//   ALTER TABLE esc_pessoa ADD COLUMN tambem_online BOOLEAN NOT NULL DEFAULT false;
const db = require('../connection');
console.log('▶ Migração 449 — esc_pessoa.tambem_online');

const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_pessoa'").get();
if (temTab) {
  const cols = db.prepare('PRAGMA table_info(esc_pessoa)').all().map(c => c.name);
  if (!cols.includes('tambem_online')) {
    db.prepare('ALTER TABLE esc_pessoa ADD COLUMN tambem_online INTEGER NOT NULL DEFAULT 0').run();
    console.log('  • coluna tambem_online adicionada');
  } else {
    console.log('  • tambem_online já existe — nada a fazer');
  }
}
console.log('✓ Migração 449 concluída');

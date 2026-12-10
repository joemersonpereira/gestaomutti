// 459_captacao_assunto.js — Joe 2026-12-10: a captação de lead NÃO é só crediário (convênio, vagas,
// eventos, etc.). O link público mostrava o título FIXO "Quero saber do crediário". Agora cada LINK
// carrega seu próprio ASSUNTO/título (o que a pessoa vê na página pública); vazio = texto genérico.
// Idempotente (ALTER protegido).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE evento_captacao ADD COLUMN IF NOT EXISTS assunto text;
// -- usado na página pública (/captar): h1 = assunto, senão "Quero saber mais".
const db = require('../connection');
console.log('▶ Migração 459 — assunto do link de captação');

// Blindagem: só mexe se a tabela existir (evita derrubar a cadeia num banco baseline antigo sem a 413).
const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='evento_captacao'").get();
if (!temTab) {
  console.log('  • evento_captacao ainda não existe (baseline antigo) — nada a fazer');
} else {
  const cols = db.prepare(`PRAGMA table_info(evento_captacao)`).all().map(c => c.name);
  if (!cols.includes('assunto')) {
    db.exec(`ALTER TABLE evento_captacao ADD COLUMN assunto TEXT`);
    console.log('  + coluna assunto');
  }
}

console.log('✓ Migração 459 concluída (evento_captacao.assunto)');

// 476_gestao_pessoas.js — Joe 2026-12-30 (arquivo "Correção supervisão", itens 5 e 7):
// "gestão de pessoas" = quem, ALÉM do dono, pode EDITAR colaborador (item 5) e DECIDIR quais
// indicadores valem por colaborador no Acompanhamento (item 7). Começa com o Weleson.
// Allowlist editável (e-mail e/ou CPF) na tabela genérica `configuracoes`, chave 'gestao_pessoas'.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// INSERT INTO configuracoes (empresa_id, chave, valor)
//   VALUES ('empresa-mutti-001','gestao_pessoas','["weleson@grupomutti.com.br"]')
//   ON CONFLICT (empresa_id, chave) DO NOTHING;   -- não sobrescreve ajuste manual
const db = require('../connection');
console.log('▶ Migração 476 — gestão de pessoas (allowlist: edita colaborador + decide indicadores)');

db.exec(`CREATE TABLE IF NOT EXISTS configuracoes (
  empresa_id TEXT NOT NULL, chave TEXT NOT NULL, valor TEXT, PRIMARY KEY (empresa_id, chave)
);`);

const EMP = 'empresa-mutti-001';
const ja = db.prepare(`SELECT valor FROM configuracoes WHERE empresa_id=? AND chave='gestao_pessoas'`).get(EMP);
if (!ja) {
  db.prepare(`INSERT INTO configuracoes (empresa_id, chave, valor) VALUES (?, 'gestao_pessoas', ?)`)
    .run(EMP, JSON.stringify(['weleson@grupomutti.com.br']));
  console.log('  + semeado gestao_pessoas = [weleson@grupomutti.com.br]');
} else {
  console.log('  = gestao_pessoas já configurado (preservado)');
}
console.log('✓ Migração 476 concluída');

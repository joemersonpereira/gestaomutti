// 442_premiacao_gestao_valor.js — Joe 2026-12-07 (Fechamento de Premiação):
// O prêmio de GESTÃO (gerente de loja / liderança) é um valor FIXO por bater a meta da loja.
// Antes era digitado na mão todo mês no Fechamento. Agora cada gerente/liderança tem um
// "valor cheio" cadastrado; ao marcar "bateu" no Fechamento ele preenche sozinho (editável).
//   - colaboradores.premiacao_gestao_valor: valor R$ do prêmio de gestão da pessoa.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS premiacao_gestao_valor numeric DEFAULT 0;
//   -- usado em premiacaoFechamento.listar(): quando premiacao_gestao<>'' e a meta bateu,
//   -- o valor do prêmio de gestão = premiacao_item.gestao_valor (se já lançado) OU, em branco,
//   -- este premiacao_gestao_valor. Ao fechar o mês o valor é congelado em premiacao_item.
const db = require('../connection');
console.log('▶ Migração 442 — colaboradores.premiacao_gestao_valor (valor fixo do prêmio de gestão)');

const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='colaboradores'").get();
if (temTab) {
  const has = db.prepare("PRAGMA table_info(colaboradores)").all().some(c => c.name === 'premiacao_gestao_valor');
  if (!has) db.exec('ALTER TABLE colaboradores ADD COLUMN premiacao_gestao_valor REAL DEFAULT 0');
}

console.log('✓ Migração 442 concluída');

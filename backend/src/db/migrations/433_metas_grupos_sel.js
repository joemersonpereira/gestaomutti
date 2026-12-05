// 433_metas_grupos_sel.js — Joe 2026-12-05: meta de PERFUMISTA.
// Uma meta de perfumista é UMA meta (valor + super) medida só sobre os GRUPOS de venda que
// a compõem (ex.: perfumaria+varejo+conveniência). Esta coluna guarda, na própria linha de
// `metas`, a lista dos grupos selecionados (CSV das chaves de gruposVenda, ex. "perfumaria,varejo").
// Usada quando metas.modo='perfumista': a apuração soma só as vendas da pessoa nesses grupos.
// Idempotente (só adiciona a coluna se ainda não existir).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE metas ADD COLUMN IF NOT EXISTS grupos_sel text;   -- CSV das chaves de grupo
// Apuração perfumista (por vendedor): soma itemvenda.valortotal onde a classificação PRINCIPAL
// do produto (split_part(classificacao.caminho,' > ',2)) mapeia para um dos grupos em grupos_sel,
// no período, pelo vendedor (mesmo SELLER_JOIN da premiação). Compara com valor_meta/valor_super.
const db = require('../connection');
console.log('▶ Migração 433 — metas.grupos_sel (meta de perfumista)');

const cols = db.prepare("PRAGMA table_info(metas)").all().map(c => c.name);
if (!cols.includes('grupos_sel')) {
  db.exec('ALTER TABLE metas ADD COLUMN grupos_sel TEXT');
  console.log('✓ coluna metas.grupos_sel criada');
} else {
  console.log('• metas.grupos_sel já existe — nada a fazer');
}
console.log('✓ Migração 433 concluída');

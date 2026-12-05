// 437 — Grupos de foco da perfumista no CADASTRO (Joe 2026-12-05).
// Decisão do Joe: os grupos da perfumista são definidos UMA VEZ no cadastro dela (ao marcar
// "💄 É perfumista"), não enterrados no lançamento de meta. Coluna CSV com as chaves dos 7
// grupos de venda (lib/gruposVenda.js: generico,similar,perfumaria,varejo,conveniencia,
// propagado,vitaminas). A meta em R$ dela continua mensal (fluxo de metas); os GRUPOS ficam
// estáveis aqui. fotoVendedor/metas usam estes grupos (fallback: grupos_sel da meta antiga).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS perfumista_grupos text; -- CSV de chaves de grupo
const db = require('../connection');
console.log('▶ Migração 437 — colaborador.perfumista_grupos');
const col = db.prepare("PRAGMA table_info(colaboradores)").all().some(c => c.name === 'perfumista_grupos');
if (!col) db.exec(`ALTER TABLE colaboradores ADD COLUMN perfumista_grupos TEXT`);
console.log('✓ Migração 437 concluída (colaborador.perfumista_grupos)');

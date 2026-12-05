// Grupos de venda da farmácia (lista fixa)
const GRUPOS_VENDA = [
  { key: 'generico', label: 'Genérico' },
  { key: 'similar', label: 'Similar' },
  { key: 'perfumaria', label: 'Perfumaria' },
  { key: 'varejo', label: 'Varejo' },
  { key: 'conveniencia', label: 'Conveniência' },
  { key: 'propagado', label: 'Propagado' },
  { key: 'vitaminas', label: 'Vitaminas e Suplementos' },
];
const GRUPO_KEYS = GRUPOS_VENDA.map(g => g.key);

function normGrupos(v) {
  if (!v) return [];
  const arr = Array.isArray(v) ? v : String(v).split(',');
  return [...new Set(arr.map(x => String(x || '').trim().toLowerCase()).filter(k => GRUPO_KEYS.includes(k)))];
}

// Resolve os grupos de foco de uma PERFUMISTA numa ordem única p/ todo o sistema (Joe 2026-12-05):
//   1) grupos próprios da pessoa no cadastro (colaboradores.perfumista_grupos) — override;
//   2) seletor PADRÃO da empresa (premiacaoConfig.getPerfumista.grupos) — "serve pra todos que tiver marcado";
//   3) grupos_sel de uma meta antiga (compatibilidade);
//   4) fallback histórico [perfumaria, vitaminas].
// require preguiçoso de db/premiacaoConfig p/ evitar ciclo (premiacaoConfig já requer este módulo).
function resolverGruposPerfumista(empresaId, colaboradorId, metaGruposSel) {
  const db = require('../db/connection');
  const col = colaboradorId
    ? db.prepare('SELECT perfumista_grupos FROM colaboradores WHERE id=?').get(colaboradorId) : null;
  let g = col ? normGrupos(col.perfumista_grupos) : [];
  if (g.length) return g;
  try {
    const cfg = require('./premiacaoConfig').getPerfumista(empresaId);
    g = normGrupos(cfg && cfg.grupos);
    if (g.length) return g;
  } catch { /* usa fallback abaixo */ }
  g = normGrupos(metaGruposSel);
  if (g.length) return g;
  return ['perfumaria', 'vitaminas'];
}

module.exports = { GRUPOS_VENDA, GRUPO_KEYS, normGrupos, resolverGruposPerfumista };

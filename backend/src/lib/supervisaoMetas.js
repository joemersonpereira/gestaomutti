// supervisaoMetas.js — Acompanhamento de metas da REDE para o menu Supervisão.
// Agrega, por LOJA: meta da loja × vendido × status (abaixo/meta/super) e os VENDEDORES,
// destacando quem está ABAIXO. Reaproveita vendasErp e a lógica de modo (geral/perfumista/
// cadernos) usada no /metas/equipe. Joe 2026-12-08 — ver [[mutti-supervisao-menu]].
const db = require('../db/connection');
const vendasErp = require('./vendasErp');
const { resolverGruposPerfumista } = require('./gruposVenda');

const cadernosDaMeta = metaId => db.prepare('SELECT caderno_id FROM meta_cadernos WHERE meta_id = ?').all(metaId).map(r => r.caderno_id);
const cadernoIdsEfetivos = meta => { let ids = cadernosDaMeta(meta.id); if (!ids.length && meta.campanha_id) ids = cadernosDaMeta(meta.campanha_id); return ids; };

// Vendido de UM vendedor conforme o modo da meta dele (mesma regra do /metas/equipe).
async function vendidoVendedor(eid, m, mes, ano) {
  try {
    if (m.modo === 'perfumista') {
      const gk = resolverGruposPerfumista(eid, m.colaborador_id, m.grupos_sel);
      const g = await vendasErp.vendasGruposVendedor(m.colaborador_id, mes, ano);
      return gk.reduce((a, k) => a + (Number(g[k]) || 0), 0);
    }
    if (m.modo === 'cadernos') return await vendasErp.unidadesCadernosVendedor(m.colaborador_id, cadernoIdsEfetivos(m), mes, ano);
    return await vendasErp.totalVendedorMes(m.colaborador_id, mes, ano);
  } catch { return 0; }
}

const statusDe = (vendido, meta, sup) =>
  meta <= 0 ? 'sem' : (sup > 0 && vendido >= sup ? 'super' : vendido >= meta ? 'meta' : 'abaixo');

async function acompanhamento(empresaId, mes, ano) {
  const lojas = db.prepare("SELECT id, nome, cidade FROM lojas WHERE empresa_id=? AND ativa=1 ORDER BY cidade, nome").all(empresaId);
  const out = [];
  for (const loja of lojas) {
    try { await vendasErp.prewarmLoja(loja.id, mes, ano); } catch { /* segue mesmo sem ERP */ }
    const lm = db.prepare(`SELECT valor_meta, valor_super_meta FROM metas
      WHERE empresa_id=? AND loja_id=? AND colaborador_id IS NULL AND mes=? AND ano=?
        AND status_aprovacao IN ('aprovado','auto') ORDER BY criado_em DESC LIMIT 1`).get(empresaId, loja.id, mes, ano);
    const metaLoja = (lm && Number(lm.valor_meta)) || 0;
    const superLoja = (lm && Number(lm.valor_super_meta)) || 0;
    const vendidoLoja = await vendasErp.totalLojaMes(loja.id, mes, ano).catch(() => 0);
    const metasVend = db.prepare(`SELECT m.*, c.nome FROM metas m JOIN colaboradores c ON c.id=m.colaborador_id
      WHERE m.empresa_id=? AND m.loja_id=? AND m.colaborador_id IS NOT NULL AND m.mes=? AND m.ano=?`).all(empresaId, loja.id, mes, ano);
    const vendedores = [];
    for (const m of metasVend) {
      const vendido = await vendidoVendedor(empresaId, m, mes, ano);
      const meta = Number(m.valor_meta) || 0, sup = Number(m.valor_super_meta) || 0;
      vendedores.push({
        colaborador_id: m.colaborador_id, nome: m.nome, modo: m.modo || 'geral',
        unidade: m.modo === 'cadernos', meta, super: sup, vendido,
        status: statusDe(vendido, meta, sup), pct: meta > 0 ? Math.round((vendido / meta) * 100) : null,
      });
    }
    vendedores.sort((a, b) => (a.pct ?? 1e9) - (b.pct ?? 1e9));
    out.push({
      loja_id: loja.id, loja_nome: loja.nome, cidade: loja.cidade,
      meta: metaLoja, super: superLoja, vendido: vendidoLoja,
      pct: metaLoja > 0 ? Math.round((vendidoLoja / metaLoja) * 100) : null,
      status: statusDe(vendidoLoja, metaLoja, superLoja),
      vendedores, abaixo: vendedores.filter(v => v.status === 'abaixo').length,
      com_meta: vendedores.length,
    });
  }
  const resumo = {
    lojas_abaixo: out.filter(l => l.status === 'abaixo').length,
    vendedores_abaixo: out.reduce((s, l) => s + l.abaixo, 0),
    lojas_com_meta: out.filter(l => l.meta > 0).length,
    lojas_total: out.length,
  };
  return { mes, ano, lojas: out, resumo };
}

module.exports = { acompanhamento };

// identificacaoErp.js — Análise de IDENTIFICAÇÃO de clientes nas vendas (ERP Alpha, só leitura).
// Foco do Joe (2026-11-27): achar VENDEDORES que usam demais o MESMO cliente (CPF) pra "furar" a
// identificação — inclusive quando usam o PRÓPRIO CPF. venda.usuarioid = quem registrou; venda.pessoaid
// = cliente identificado. Conta os pares (vendedor × cliente) mais repetidos no período.
const { erpQuery, habilitado } = require('../db/erp');
const { lojasEmpresa, unisEmpresa } = require('./escopoCompras');
const trivioIdent = require('./trivioIdent'); // índice OFICIAL de identificação = Trivio POR LOJA (Joe 2026-12-17)

// unis da empresa (todas) OU só de uma loja (escopo do gerente — ele vê só a dele). (Joe 2026-12-14)
function unisDe(empresaId, lojaId) {
  if (lojaId) return [...new Set(unisEmpresa(empresaId, lojaId))];
  const u = [];
  for (const l of lojasEmpresa(empresaId)) for (const x of unisEmpresa(empresaId, l.id)) u.push(x);
  return [...new Set(u)];
}

async function vendedorClienteRepetido(empresaId, { ini, fim, minVezes = 10, limite = 100, lojaId = '' } = {}) {
  if (!habilitado()) return { erp: false };
  const unis = unisDe(empresaId, lojaId);
  if (!unis.length) return { erp: true, itens: [], resumo: { pares: 0, proprioCpf: 0, vendedores: 0 } };
  const i = (ini || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).slice(0, 10);
  const f = (fim || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const mv = Math.max(2, Number(minVezes) || 10);
  const rows = await erpQuery(`
    WITH v AS (
      SELECT vv.usuarioid, vv.pessoaid, count(*) n
      FROM venda vv
      WHERE vv.status='F' AND vv.unidadenegocioid = ANY($1::bigint[])
        AND vv.datahorafechamento >= $2::date AND vv.datahorafechamento < ($3::date + 1)
        AND vv.pessoaid IS NOT NULL AND vv.usuarioid IS NOT NULL
      GROUP BY vv.usuarioid, vv.pessoaid),
    tot AS (SELECT usuarioid, sum(n) total FROM v GROUP BY usuarioid)
    SELECT uv.nome vendedor, pc.nome cliente,
      regexp_replace(COALESCE(pc.cpf,''),'[^0-9]','','g') cpf, v.n::int vezes,
      tot.total::int total_vend, round(v.n*100.0/tot.total,1)::float8 pct,
      (u.pessoaid = v.pessoaid) proprio
    FROM v
    JOIN tot ON tot.usuarioid=v.usuarioid
    JOIN usuario u ON u.id=v.usuarioid
    JOIN pessoa uv ON uv.id=u.pessoaid
    JOIN pessoa pc ON pc.id=v.pessoaid
    WHERE v.n >= $4
    ORDER BY v.n DESC
    LIMIT $5`, [unis, i, f, mv, Number(limite) || 100]);
  const itens = rows.map(r => ({
    vendedor: (r.vendedor || '').trim(), cliente: (r.cliente || '').trim(), cpf: r.cpf || '',
    vezes: Number(r.vezes) || 0, totalVend: Number(r.total_vend) || 0, pct: Number(r.pct) || 0,
    proprio: (r.proprio === true || r.proprio === 't'),
  }));
  return {
    erp: true, ini: i, fim: f, minVezes: mv, itens,
    resumo: { pares: itens.length, proprioCpf: itens.filter(x => x.proprio).length, vendedores: new Set(itens.map(x => x.vendedor)).size },
  };
}

// % de vendas identificadas (cliente vinculado) POR VENDEDOR + total da loja — direto do ERP, escopado
// pela loja do gerente. "abaixo" = quem está abaixo da média do escopo (o gerente cobra esses). (Joe 2026-12-14)
async function identificacaoVendedoresErp(empresaId, { ini, fim, lojaId = '' } = {}) {
  if (!habilitado()) return { erp: false };
  const unis = unisDe(empresaId, lojaId);
  if (!unis.length) return { erp: true, vendedores: [], total: 0, ident: 0, pct: 0 };
  const i = (ini || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).slice(0, 10);
  const f = (fim || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const rows = await erpQuery(`
    WITH v AS (
      SELECT vv.usuarioid,
        count(*) total,
        count(*) FILTER (WHERE vv.pessoaid IS NOT NULL) ident
      FROM venda vv
      WHERE vv.status='F' AND vv.unidadenegocioid = ANY($1::bigint[])
        AND vv.datahorafechamento >= $2::date AND vv.datahorafechamento < ($3::date + 1)
        AND vv.usuarioid IS NOT NULL
      GROUP BY vv.usuarioid)
    SELECT uv.nome vendedor, v.usuarioid::text cod, u.pessoaid::text pessoaid,
      v.total::int total, v.ident::int ident,
      round(v.ident*100.0/NULLIF(v.total,0),1)::float8 pct
    FROM v JOIN usuario u ON u.id=v.usuarioid JOIN pessoa uv ON uv.id=u.pessoaid
    ORDER BY v.total DESC`, [unis, i, f]);
  const vendedores = rows.map(r => ({ vendedor: (r.vendedor || '').trim(), cod: r.cod, pessoaid: r.pessoaid ? Number(r.pessoaid) : null, total: Number(r.total) || 0, ident: Number(r.ident) || 0, pct: Number(r.pct) || 0, fonte: 'erp' }));
  // ÍNDICE OFICIAL = Trivio POR LOJA (merchant casado por CNPJ): número idêntico ao painel do Trivio,
  // total e por vendedor. Só quando há UMA loja (gerente, ou gestão com loja escolhida). Trivio off →
  // mantém o cálculo do ERP (pessoaid no cupom). (Joe 2026-12-17)
  let fonte = 'erp', snap = null;
  if (lojaId && trivioIdent.habilitado()) {
    try { await trivioIdent.prewarmLojaIdent(lojaId, i, f); } catch (_) {}
    snap = trivioIdent.lojaIdentSync(lojaId, i, f);
    if (snap) {
      fonte = 'trivio';
      for (const x of vendedores) {
        const tv = x.pessoaid != null ? snap.byPessoa[x.pessoaid] : null;
        if (tv && tv.pct != null) { x.total = tv.sold; x.ident = tv.ident; x.pct = tv.pct; x.fonte = 'trivio'; }
      }
    }
  }
  const total = snap ? snap.sold : vendedores.reduce((a, x) => a + x.total, 0);
  const ident = snap ? snap.ident : vendedores.reduce((a, x) => a + x.ident, 0);
  const pct = snap && snap.pct != null ? snap.pct : (total ? Math.round(ident * 1000 / total) / 10 : 0);
  // marca quem está ABAIXO da média do escopo (só quem tem volume relevante não é tratado aqui — a UI decide)
  const media = pct;
  for (const x of vendedores) x.abaixo = x.pct < media;
  return { erp: true, fonte, ini: i, fim: f, vendedores, total, ident, pct, media };
}

// Panorama completo da aba Identificação (gerente): total/% da loja + por vendedor + alerta de CPF repetido.
async function panoramaIdentificacao(empresaId, { ini, fim, lojaId = '', minVezes = 10 } = {}) {
  if (!habilitado()) return { erp: false };
  const [vend, rep] = await Promise.all([
    identificacaoVendedoresErp(empresaId, { ini, fim, lojaId }),
    vendedorClienteRepetido(empresaId, { ini, fim, lojaId, minVezes }),
  ]);
  return {
    erp: true, fonte: vend.fonte || 'erp', ini: vend.ini, fim: vend.fim, lojaId: lojaId || '',
    total: vend.total, ident: vend.ident, naoIdent: Math.max(0, vend.total - vend.ident), pct: vend.pct, media: vend.media,
    vendedores: vend.vendedores,
    minVezes: rep.minVezes || Number(minVezes) || 10,
    repetidos: rep.itens || [],
    resumo: rep.resumo || { pares: 0, proprioCpf: 0, vendedores: 0 },
  };
}

module.exports = { vendedorClienteRepetido, identificacaoVendedoresErp, panoramaIdentificacao };

/* === Caminho técnico v2.0 (Postgres — é o próprio ERP, só leitura) ===
   venda.usuarioid (vendedor) × venda.pessoaid (cliente) agrupado, status='F', por unidade e período.
   proprio = usuario.pessoaid == venda.pessoaid (vendedor usando o próprio CPF). Sem gravação. */

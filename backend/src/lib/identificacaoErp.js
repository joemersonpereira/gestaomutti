// identificacaoErp.js — Análise de IDENTIFICAÇÃO de clientes nas vendas (ERP Alpha, só leitura).
// Foco do Joe (2026-11-27): achar VENDEDORES que usam demais o MESMO cliente (CPF) pra "furar" a
// identificação — inclusive quando usam o PRÓPRIO CPF. venda.usuarioid = quem registrou; venda.pessoaid
// = cliente identificado. Conta os pares (vendedor × cliente) mais repetidos no período.
const { erpQuery, habilitado } = require('../db/erp');
const { lojasEmpresa, unisEmpresa } = require('./escopoCompras');

function unisDe(empresaId) {
  const u = [];
  for (const l of lojasEmpresa(empresaId)) for (const x of unisEmpresa(empresaId, l.id)) u.push(x);
  return [...new Set(u)];
}

async function vendedorClienteRepetido(empresaId, { ini, fim, minVezes = 10, limite = 100 } = {}) {
  if (!habilitado()) return { erp: false };
  const unis = unisDe(empresaId);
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

module.exports = { vendedorClienteRepetido };

/* === Caminho técnico v2.0 (Postgres — é o próprio ERP, só leitura) ===
   venda.usuarioid (vendedor) × venda.pessoaid (cliente) agrupado, status='F', por unidade e período.
   proprio = usuario.pessoaid == venda.pessoaid (vendedor usando o próprio CPF). Sem gravação. */

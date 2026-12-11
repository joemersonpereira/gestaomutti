// Análise do Tabloide (cadernos de oferta) — ao vivo do ERP, SOMENTE LEITURA.
// Para um ou vários cadernos de oferta escolhidos + período, traz o desempenho das ofertas em
// vários cortes, pra Supervisão analisar e comparar (Joe 2026-12-11):
//   • por PRODUTO (item)        — unidades, venda R$, cupons, margem
//   • por LOJA                  — qual loja mais vendeu as ofertas
//   • por VENDEDOR              — quem mais vendeu as ofertas (vendedor real do orçamento)
//   • por SEMANA                — qual semana do período foi melhor (campanha que repete)
//   • por LABORATÓRIO           — fabricante (COALESCE: oferta, senão produto)
//   • por GRUPO DE REMARCAÇÃO   — (COALESCE: oferta, senão embalagem)
//   • comparar CADERNOS         — quando escolhe vários, qual caderno/edição vendeu mais
//
// A venda do item = Σ itemvenda.valortotal das embalagens ofertadas, no período e nas lojas.
// v2.0 (Postgres): mesma base; vendedor real = COALESCE(itemorcamento.usuarioid, orcamento.usuarioid,
// venda.usuarioid); semana = date_trunc('week', datahorafechamento); loja = unidadenegocioid.
const { erpQuery, habilitado } = require('../db/erp');
const { unisEmpresa } = require('./escopoCompras');
const db = require('../db/connection');

const SELLER_JOINS = 'LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid';
const SELLER_ID = 'COALESCE(io.usuarioid, o.usuarioid, v.usuarioid)';
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const lista = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => String(s).trim()).filter(Boolean);
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const eData = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

// Seletor de cadernos de oferta. Por padrão traz os do MÊS ATUAL (vigentes e os que já venceram no
// mês); com busca (q) amplia pra 12 meses atrás; `desde` força um recorte explícito. Inclui NÃO
// vigentes (flag `vigente`). (Joe 2026-12-11)
async function cadernos({ q = '', desde = '' } = {}) {
  if (!habilitado()) return [];
  const hoje = new Date();
  const padrao = q ? ymd(new Date(hoje.getFullYear(), hoje.getMonth() - 24, 1))
    : `${hoje.getFullYear()}-${pad2(hoje.getMonth() + 1)}-01`;
  const d = eData(desde) ? desde : padrao;
  const params = [d]; let whereQ = '';
  if (q) { params.push('%' + String(q).trim() + '%'); whereQ = ' AND co.nome ILIKE $2'; }
  const rows = await erpQuery(`
    SELECT co.id::text id, co.nome, to_char(co.datahorainicial,'YYYY-MM-DD') ini,
           to_char(co.datahorafinal,'YYYY-MM-DD') fim, count(ic.id) itens,
           (CURRENT_DATE BETWEEN co.datahorainicial::date AND co.datahorafinal::date) vigente
      FROM cadernooferta co JOIN itemcadernooferta ic ON ic.cadernoofertaid = co.id
     WHERE co.status='A' AND co.datahorafinal >= $1${whereQ}
     GROUP BY co.id, co.nome, co.datahorainicial, co.datahorafinal
     HAVING count(ic.id) > 0
     ORDER BY co.datahorainicial DESC, co.nome`, params);
  return rows.map(r => ({ id: r.id, nome: r.nome, ini: r.ini, fim: r.fim, itens: Number(r.itens) || 0, vigente: !!r.vigente }));
}

// Agrega itens (já com venda) por uma chave textual (laboratório ou grupo).
function agrupar(itens, chave) {
  const m = new Map();
  for (const it of itens) {
    const k = it[chave] || '—';
    const a = m.get(k) || { nome: k, venda: 0, custo_v: 0, unidades: 0, cupons: 0, itens: 0, com_venda: 0 };
    a.venda += it.venda; a.unidades += it.unidades; a.cupons += it.cupons; a.itens += 1;
    if (it.venda > 0) { a.com_venda += 1; a.custo_v += it._custo; }
    m.set(k, a);
  }
  return [...m.values()].map(a => ({
    nome: a.nome, venda: r2(a.venda), unidades: a.unidades, cupons: a.cupons,
    itens: a.itens, com_venda: a.com_venda,
    margem: a.venda > 0 ? Math.round((1 - a.custo_v / a.venda) * 1000) / 10 : null,
  })).sort((x, y) => y.venda - x.venda);
}

// Mapa unidade(ERP) → nome da loja (do app), p/ rotular os cortes por loja.
function mapaUniNome(empresaId) {
  const out = {};
  try {
    const lojas = db.prepare('SELECT id, nome FROM lojas WHERE empresa_id=? AND ativa=1').all(empresaId);
    lojas.forEach(l => unisEmpresa(empresaId, l.id).forEach(u => { out[String(u)] = l.nome; }));
  } catch (_) { /* fallback: mostra o número da unidade */ }
  return out;
}

// cadernos: CSV/array de ids (>=1). lab/grupo/q = filtros de drill da tabela de produtos.
async function analise(empresaId, { cadernos, caderno, loja, lojaId, ini = '', fim = '', dias, vigencia, lab = '', grupo = '', q = '', limite = 400 } = {}) {
  if (!habilitado()) return { erp: false };
  const cads = lista(cadernos != null ? cadernos : caderno);
  if (!cads.length) return { erp: true, itens: [] };
  const unis = unisEmpresa(empresaId, loja != null ? loja : (lojaId || ''));
  if (!unis.length) return { erp: true, itens: [], erro: 'Nenhuma loja vinculada ao ERP.' };

  // Modo VIGÊNCIA: período = da 1ª data inicial à última data final dos cadernos escolhidos,
  // travado em no máximo 366 dias e até hoje (cadernos "permanentes" vão de 2000 a 2100). (Joe 2026-12-11)
  const vigOn = vigencia === true || vigencia === 1 || vigencia === '1' || vigencia === 'true';
  let vigPeriodo = null;
  if (vigOn) {
    const w = await erpQuery("SELECT to_char(min(datahorainicial),'YYYY-MM-DD') mi, to_char(max(datahorafinal),'YYYY-MM-DD') mf FROM cadernooferta WHERE id = ANY($1::bigint[])", [cads.map(Number)]);
    const hojeStr = ymd(new Date());
    const piso = ymd(new Date(Date.now() - 366 * 864e5));
    const mi = (w[0] && w[0].mi) || piso, mf = (w[0] && w[0].mf) || hojeStr;
    ini = mi > piso ? mi : piso;           // não antes de 366 dias atrás
    fim = mf < hojeStr ? mf : hojeStr;      // não depois de hoje
    vigPeriodo = { ini, fim };
  }

  const usarDatas = /^\d{4}-\d{2}-\d{2}$/.test(ini) && /^\d{4}-\d{2}-\d{2}$/.test(fim);
  const dd = Math.max(1, Math.min(366, Number(dias) || 30));
  // $1=cadernos[]  $2=unis[]  $3[,$4]=período
  const per = usarDatas
    ? 'v.datahorafechamento >= $3::date AND v.datahorafechamento < ($4::date + 1)'
    : "v.datahorafechamento >= now() - ($3 || ' days')::interval";
  const perP = usarDatas ? [ini, fim] : [String(dd)];
  const base = [cads.map(Number), unis.map(Number), ...perP];
  // filtro de embalagens ofertadas nos cadernos escolhidos (reusado nos cortes)
  const embFiltro = 'iv.embalagemid IN (SELECT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($1::bigint[]))';
  const vendaWhere = `v.status IN ('F','D') AND iv.status='F' AND v.unidadenegocioid = ANY($2::bigint[]) AND ${embFiltro} AND ${per}`;

  // 1) ITENS (por produto, 1 linha por embalagem) com venda/custo/margem + laboratório + grupo
  const qItens = erpQuery(`
    SELECT DISTINCT ON (ic.embalagemid) ic.embalagemid::text embalagemid, p.descricao produto, e.codigobarras ean,
           COALESCE(pf.nome, pf2.nome) laboratorio, COALESCE(gr.nome, gr2.nome) grupo_remarc,
           ic.tipooferta, ic.precooferta::float preco_oferta, ic.descontooferta::float desconto, ic.leve, ic.pague,
           COALESCE(s.venda,0)::float venda, COALESCE(s.custo,0)::float custo,
           COALESCE(s.unidades,0)::float unidades, COALESCE(s.cupons,0) cupons
      FROM itemcadernooferta ic
      JOIN embalagem e ON e.id = ic.embalagemid
      JOIN produto p ON p.id = e.produtoid
      LEFT JOIN fabricante fb ON fb.id = ic.fabricanteid   LEFT JOIN pessoa pf ON pf.id = fb.pessoaid
      LEFT JOIN fabricante fb2 ON fb2.id = p.fabricanteid   LEFT JOIN pessoa pf2 ON pf2.id = fb2.pessoaid
      LEFT JOIN gruporemarcacao gr ON gr.id = ic.gruporemarcacaoid
      LEFT JOIN gruporemarcacao gr2 ON gr2.id = e.gruporemarcacaoid
      LEFT JOIN (
        SELECT iv.embalagemid, sum(iv.valortotal) venda, sum(me.custo*abs(me.quantidade)) custo,
               sum(iv.quantidade) unidades, count(DISTINCT v.id) cupons
          FROM venda v JOIN itemvenda iv ON iv.vendaid=v.id JOIN movimentacaoestoque me ON me.id=iv.movimentacaoestoqueid
         WHERE ${vendaWhere} GROUP BY iv.embalagemid
      ) s ON s.embalagemid = ic.embalagemid
     WHERE ic.cadernoofertaid = ANY($1::bigint[])
     ORDER BY ic.embalagemid, COALESCE(s.venda,0) DESC`, base);

  // 2) por LOJA
  const qLoja = erpQuery(`
    SELECT v.unidadenegocioid::text uni, sum(iv.valortotal)::float venda, sum(iv.quantidade)::float unidades, count(DISTINCT v.id) cupons
      FROM venda v JOIN itemvenda iv ON iv.vendaid=v.id
     WHERE ${vendaWhere} GROUP BY v.unidadenegocioid ORDER BY 2 DESC`, base);

  // 3) por VENDEDOR real (top 60)
  const qVend = erpQuery(`
    SELECT ${SELLER_ID} usuarioid, COALESCE(up.nome, u.apelido, u.login, 'sem vendedor') nome,
           sum(iv.valortotal)::float venda, sum(iv.quantidade)::float unidades, count(DISTINCT v.id) cupons
      FROM venda v JOIN itemvenda iv ON iv.vendaid=v.id ${SELLER_JOINS}
      LEFT JOIN usuario u ON u.id=${SELLER_ID} LEFT JOIN pessoa up ON up.id=u.pessoaid
     WHERE ${vendaWhere} GROUP BY ${SELLER_ID}, COALESCE(up.nome, u.apelido, u.login, 'sem vendedor')
     ORDER BY 3 DESC LIMIT 60`, base);

  // 4) por SEMANA (segunda a domingo)
  const qSem = erpQuery(`
    SELECT to_char(date_trunc('week', v.datahorafechamento),'YYYY-MM-DD') semana_ini,
           sum(iv.valortotal)::float venda, sum(iv.quantidade)::float unidades, count(DISTINCT v.id) cupons
      FROM venda v JOIN itemvenda iv ON iv.vendaid=v.id
     WHERE ${vendaWhere} GROUP BY 1 ORDER BY 1`, base);

  // 5) comparar CADERNOS (quando >1): venda dos itens de cada caderno no período
  const qCad = erpQuery(`
    SELECT co.id::text id, co.nome,
           COALESCE(sum(iv.valortotal) FILTER (WHERE v.id IS NOT NULL),0)::float venda,
           COALESCE(sum(iv.quantidade) FILTER (WHERE v.id IS NOT NULL),0)::float unidades,
           count(DISTINCT v.id) cupons
      FROM cadernooferta co
      JOIN itemcadernooferta ic ON ic.cadernoofertaid = co.id
      LEFT JOIN itemvenda iv ON iv.embalagemid = ic.embalagemid AND iv.status='F'
      LEFT JOIN venda v ON v.id = iv.vendaid AND v.status IN ('F','D')
           AND v.unidadenegocioid = ANY($2::bigint[]) AND ${per}
     WHERE co.id = ANY($1::bigint[])
     GROUP BY co.id, co.nome ORDER BY 3 DESC`, base);

  const [rItens, rLoja, rVend, rSem, rCad] = await Promise.all([qItens, qLoja, qVend, qSem, qCad]);

  const itensAll = rItens.map(x => {
    const venda = r2(x.venda), custo = r2(x.custo);
    return {
      embalagemid: x.embalagemid, produto: x.produto, ean: x.ean || '',
      laboratorio: x.laboratorio || '— sem laboratório —', grupo_remarc: x.grupo_remarc || '— sem grupo —',
      tipo: x.tipooferta || '', preco_oferta: x.preco_oferta != null ? r2(x.preco_oferta) : null,
      desconto: x.desconto != null ? r2(x.desconto) : null, leve: x.leve || null, pague: x.pague || null,
      venda, unidades: Math.round(x.unidades || 0), cupons: Number(x.cupons) || 0, _custo: custo,
      margem: venda > 0 ? Math.round((1 - custo / venda) * 1000) / 10 : null,
    };
  });

  const labs = agrupar(itensAll, 'laboratorio');
  const grupos = agrupar(itensAll, 'grupo_remarc');

  // filtros de drill da tabela de produtos
  const qn = String(q || '').trim().toLowerCase();
  let itensF = itensAll;
  if (lab) itensF = itensF.filter(i => i.laboratorio === lab);
  if (grupo) itensF = itensF.filter(i => i.grupo_remarc === grupo);
  if (qn) itensF = itensF.filter(i => i.produto.toLowerCase().includes(qn) || String(i.ean).includes(qn));
  const itens = itensF.slice(0, Math.max(50, Number(limite) || 400)).map(({ _custo, ...rest }) => rest);

  const uniNome = mapaUniNome(empresaId);
  const por_loja = rLoja.map(x => ({ uni: x.uni, loja: uniNome[x.uni] || ('Unidade ' + x.uni), venda: r2(x.venda), unidades: Math.round(x.unidades || 0), cupons: Number(x.cupons) || 0 }));
  const por_vendedor = rVend.map(x => ({ nome: x.nome, venda: r2(x.venda), unidades: Math.round(x.unidades || 0), cupons: Number(x.cupons) || 0 }));
  const por_semana = rSem.map(x => ({ semana_ini: x.semana_ini, venda: r2(x.venda), unidades: Math.round(x.unidades || 0), cupons: Number(x.cupons) || 0 }));
  const por_caderno = rCad.map(x => ({ id: x.id, nome: x.nome, venda: r2(x.venda), unidades: Math.round(x.unidades || 0), cupons: Number(x.cupons) || 0 }));

  const totais = itensAll.reduce((a, i) => { a.venda += i.venda; a.unidades += i.unidades; a.cupons += i.cupons; if (i.venda > 0) a.com_venda += 1; return a; },
    { venda: 0, unidades: 0, cupons: 0, com_venda: 0 });
  totais.venda = r2(totais.venda);
  totais.itens = itensAll.length;

  return {
    erp: true, vigencia: vigOn, periodo: vigPeriodo || (usarDatas ? { ini, fim } : { dias: dd }),
    totais, itens, itens_filtrados: itensF.length,
    por_loja, por_vendedor, por_semana, por_caderno, labs, grupos,
  };
}

// Ações recorrentes do calendário de marketing (tmkt_calendario) — p/ analisar "por ação" no Tabloide.
// Uma ação recorrente ("Segunda do Suplemento") é 1 linha; cada recorrência vira um caderno no ERP.
function acoes(empresaId) {
  const rows = db.prepare(`SELECT id, nome, tipo, categoria, recorrencia, escopo_tipo
    FROM tmkt_calendario WHERE empresa_id=? AND status='ativo' ORDER BY nome`).all(empresaId);
  return rows.map(r => ({ id: r.id, nome: r.nome, tipo: r.tipo, categoria: r.categoria, recorrencia: r.recorrencia }));
}

// Resolve os cadernos de uma ação: os vinculados explicitamente (escopo caderno) + os do ERP cujo nome
// casa com o nome da ação (captura as recorrências semanais: "SEGUNDA DO SUPLEMENTO 21.12", "…14.12"…).
async function cadernosDaAcao(empresaId, acaoId, { meses = 12 } = {}) {
  const a = db.prepare(`SELECT nome, escopo_tipo, escopo_ref FROM tmkt_calendario WHERE id=? AND empresa_id=?`).get(acaoId, empresaId);
  if (!a) return { nome: '', cadernos: [] };
  const ids = new Set();
  if (a.escopo_tipo === 'caderno' && a.escopo_ref) {
    try {
      const ref = JSON.parse(a.escopo_ref);
      (Array.isArray(ref) ? ref : [ref]).forEach(x => { const id = x && typeof x === 'object' ? (x.id ?? x.ref ?? x.valor) : x; if (id != null) ids.add(String(id)); });
    } catch (_) { /* escopo inválido, segue pelo nome */ }
  }
  const stem = String(a.nome || '').trim();
  const lista = [];
  if (stem && habilitado()) {
    const desde = ymd(new Date(new Date().getFullYear(), new Date().getMonth() - meses, 1));
    const rows = await erpQuery(`SELECT id::text id, nome, to_char(datahorainicial,'YYYY-MM-DD') ini, to_char(datahorafinal,'YYYY-MM-DD') fim
      FROM cadernooferta WHERE status='A' AND datahorafinal >= $1 AND nome ILIKE $2 ORDER BY datahorainicial DESC`, [desde, '%' + stem + '%']);
    rows.forEach(r => { ids.add(String(r.id)); lista.push({ id: r.id, nome: r.nome, ini: r.ini, fim: r.fim }); });
  }
  return { nome: a.nome, cadernos: [...ids], detalhe: lista };
}

// Comparação MÊS A MÊS de uma ação recorrente: agrupa os cadernos da ação por mês (pela vigência) e
// roda a análise de cada mês (sempre pela VIGÊNCIA do caderno), devolvendo venda, melhor loja, melhor
// vendedor e o crescimento vs. o mês anterior. (Joe 2026-12-11)
async function analiseAcaoMeses(empresaId, acaoId, { lojaId = '' } = {}) {
  const da = await cadernosDaAcao(empresaId, acaoId);
  const det = da.detalhe || [];
  if (!det.length) return { acao: { nome: da.nome, cadernos: [] }, meses: [] };
  const buckets = new Map();
  for (const c of det) {
    const mes = String(c.ini || '').slice(0, 7); if (!/^\d{4}-\d{2}$/.test(mes)) continue;
    if (!buckets.has(mes)) buckets.set(mes, []);
    buckets.get(mes).push(c.id);
  }
  const chaves = [...buckets.keys()].sort();
  const out = [];
  for (const mes of chaves) {
    const ids = buckets.get(mes);
    const r = await analise(empresaId, { cadernos: ids.join(','), loja: lojaId, vigencia: '1' });
    const tl = (r.por_loja || [])[0], tv = (r.por_vendedor || [])[0];
    const t = r.totais || {};
    out.push({
      mes, cadernos: ids.length, venda: t.venda || 0, unidades: t.unidades || 0, cupons: t.cupons || 0,
      top_loja: tl ? { nome: tl.loja, venda: tl.venda } : null,
      top_vendedor: tv ? { nome: tv.nome, venda: tv.venda } : null,
    });
  }
  for (let i = 0; i < out.length; i++) {
    const prev = out[i - 1];
    out[i].delta_pct = prev && prev.venda > 0 ? Math.round(((out[i].venda - prev.venda) / prev.venda) * 1000) / 10 : null;
  }
  return { acao: { nome: da.nome }, meses: out };
}

module.exports = { analise, cadernos, acoes, cadernosDaAcao, analiseAcaoMeses };

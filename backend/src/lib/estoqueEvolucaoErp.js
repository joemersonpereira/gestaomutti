// estoqueEvolucaoErp.js — evolução do ESTOQUE no tempo (cresceu/diminuiu) e a LINHA que impacta.
// Variação a custo = soma(quantidade × custo) das movimentações do mês (entrada + / saída −).
// O nível de estoque é reconstruído do valor atual descontando as variações futuras.
const { erpQuery, habilitado } = require('../db/erp');
const { unisEmpresa } = require('./escopoCompras');
const { filtroProdutosComprador, clausulaProdutos } = require('./comprasErp');

const MESNOMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Resolve o ESCOPO de produtos: por COMPRADOR e/ou por CLASSIFICAÇÃO (nível 2 do ERP — CONVENIENCIA,
// GENERICO, PERFUMARIA…). Quando os dois vêm juntos, faz a INTERSEÇÃO. Retorna { prodIds }:
// null = rede inteira (sem filtro); [] = escopo vazio (vazio:true). (Joe 2026-12-30: grupo = classificação, não grupocompra)
async function resolverEscopo(empresaId, { compradorId, classifId }) {
  let compIds = null, classIds = null;
  if (compradorId) {
    const filtro = await filtroProdutosComprador(empresaId, compradorId);
    if (!filtro) return { erro: 'Comprador sem grupos/classificações vinculados.' };
    const c = clausulaProdutos(filtro, 'p');
    const rows = await erpQuery(`SELECT p.id FROM produto p WHERE p.status='A' AND ${c.expr}`, c.params);
    compIds = rows.map(r => Number(r.id));
  }
  if (classifId) {
    const rows = await erpQuery(`SELECT p.id FROM produto p WHERE p.status='A' AND EXISTS (
        SELECT 1 FROM classificacaoproduto cp JOIN classificacao cl ON cl.id=cp.classificacaoid
        WHERE cp.produtoid=p.id AND cl.caminho LIKE (SELECT caminho FROM classificacao WHERE id=$1) || '%')`,
      [Number(classifId)]);
    classIds = rows.map(r => Number(r.id));
  }
  let prodIds = null;
  if (compIds && classIds) { const s = new Set(classIds); prodIds = compIds.filter(id => s.has(id)); }
  else prodIds = compIds || classIds;
  if (prodIds && !prodIds.length) return { prodIds: [], vazio: true };
  return { prodIds };
}

async function evolucaoEstoque(empresaId, { lojaId, compradorId, classifId, meses } = {}) {
  if (!habilitado()) return { erp: false };
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length) return { erp: true, erro: 'Nenhuma loja vinculada ao ERP.' };
  meses = Math.min(24, Math.max(3, Number(meses) || 6));

  // Escopo opcional por COMPRADOR e/ou CLASSIFICAÇÃO (interseção). Resolve a lista de produtoids UMA vez
  // (padrão dos outros libs) e filtra por em.produtoid — assim NÃO colide o $1 do filtro com o $1 de `unis`.
  const esc = await resolverEscopo(empresaId, { compradorId, classifId });
  if (esc.erro) return { erp: true, semComprador: true, erro: esc.erro };
  if (esc.vazio) return { erp: true, semProdutos: true, erro: 'Nenhum produto no escopo selecionado.' };
  const prodIds = esc.prodIds; // null = rede inteira
  const fEstoque = prodIds ? ' AND em.produtoid = ANY($2::bigint[])' : '';
  const joinMov = prodIds ? 'JOIN embalagem em ON em.id=me.embalagemid' : '';
  const fMov = prodIds ? ' AND em.produtoid = ANY($3::bigint[])' : '';

  // 1) Valor de estoque ATUAL (a custo médio) — base p/ reconstruir o nível.
  const at = (await erpQuery(`
    SELECT COALESCE(sum(es.estoque * cp.customedio),0)::float8 valor
    FROM estoque es JOIN embalagem em ON em.id=es.embalagemid
      JOIN custoproduto cp ON cp.produtoid=em.produtoid AND cp.unidadenegocioid=es.unidadenegocioid
    WHERE es.unidadenegocioid = ANY($1::bigint[]) AND es.estoque>0${fEstoque}`,
    prodIds ? [unis, prodIds] : [unis]))[0] || {};
  const valorAtual = Math.round(Number(at.valor) || 0);

  // 2) Variação mensal (entrada − saída a custo) nos últimos `meses`.
  const serieRaw = await erpQuery(`
    SELECT to_char(date_trunc('month', me.datahora),'YYYY-MM') mes,
      sum(me.quantidade * COALESCE(me.custo, me.customedio, 0))::float8 net,
      sum(CASE WHEN me.quantidade>0 THEN me.quantidade*COALESCE(me.custo,me.customedio,0) ELSE 0 END)::float8 entrada,
      sum(CASE WHEN me.quantidade<0 THEN -me.quantidade*COALESCE(me.custo,me.customedio,0) ELSE 0 END)::float8 saida
    FROM movimentacaoestoque me ${joinMov}
    WHERE me.unidadenegocioid = ANY($1::bigint[])
      AND me.datahora >= date_trunc('month', now()) - ($2 || ' months')::interval${fMov}
    GROUP BY 1 ORDER BY 1`, prodIds ? [unis, meses - 1, prodIds] : [unis, meses - 1]);

  // Reconstrói o NÍVEL de estoque ao fim de cada mês: nível(atual)=valorAtual; anteriores = subtrai as variações posteriores.
  const serie = serieRaw.map(r => ({
    mes: r.mes, mesLabel: MESNOMES[Number(r.mes.slice(5, 7)) - 1] + '/' + r.mes.slice(2, 4),
    net: Math.round(Number(r.net) || 0), entrada: Math.round(Number(r.entrada) || 0), saida: Math.round(Number(r.saida) || 0),
  }));
  let acc = valorAtual;
  for (let i = serie.length - 1; i >= 0; i--) { serie[i].nivelFim = Math.round(acc); acc -= serie[i].net; }

  // 3) Quais LINHAS (classificação principal) puxaram no período.
  const linhasRaw = await erpQuery(`
    SELECT COALESCE(cl.nome,'(sem classificação)') linha,
      sum(me.quantidade * COALESCE(me.custo, me.customedio, 0))::float8 net,
      sum(CASE WHEN me.quantidade>0 THEN me.quantidade*COALESCE(me.custo,me.customedio,0) ELSE 0 END)::float8 entrada,
      sum(CASE WHEN me.quantidade<0 THEN -me.quantidade*COALESCE(me.custo,me.customedio,0) ELSE 0 END)::float8 saida
    FROM movimentacaoestoque me
    JOIN embalagem em ON em.id=me.embalagemid
    JOIN produto pr ON pr.id=em.produtoid
    LEFT JOIN LATERAL (SELECT cl.nome FROM classificacaoproduto cp JOIN classificacao cl ON cl.id=cp.classificacaoid
       WHERE cp.produtoid=pr.id AND cl.principal=true ORDER BY cl.profundidade ASC LIMIT 1) cl ON true
    WHERE me.unidadenegocioid = ANY($1::bigint[])
      AND me.datahora >= date_trunc('month', now()) - ($2 || ' months')::interval${fMov}
    GROUP BY 1 HAVING abs(sum(me.quantidade * COALESCE(me.custo, me.customedio, 0))) > 100
    ORDER BY net DESC`, prodIds ? [unis, meses - 1, prodIds] : [unis, meses - 1]);
  const porLinha = linhasRaw.map(r => ({
    linha: (r.linha || '').trim(), net: Math.round(Number(r.net) || 0),
    entrada: Math.round(Number(r.entrada) || 0), saida: Math.round(Number(r.saida) || 0),
  }));

  const netPeriodo = serie.reduce((s, x) => s + x.net, 0);
  const nivelIni = serie.length ? serie[0].nivelFim - serie[0].net : valorAtual;
  return {
    erp: true, meses, valorAtual, netPeriodo,
    variacaoPct: nivelIni > 0 ? Math.round((netPeriodo / nivelIni) * 1000) / 10 : null,
    cresceu: netPeriodo > 0,
    serie,
    subindo: porLinha.filter(l => l.net > 0).slice(0, 8),
    caindo: porLinha.filter(l => l.net < 0).slice(-8).reverse(),
  };
}

// DRILL de uma LINHA (classificação que aparece na lista "puxando pra cima/baixo"): quebra a variação
// a custo do período por PRODUTO, por FORNECEDOR/FABRICANTE ou por CLASSIFICAÇÃO NÍVEL 3. (Joe 2026-12-29)
// linha = nome da classificação principal MAIS RASA atribuída ao produto (= o que a lista mostra).
async function evolucaoEstoqueDrill(empresaId, { linha, por = 'produto', lojaId, compradorId, classifId, meses } = {}) {
  if (!habilitado()) return { erp: false };
  if (!linha) return { erp: true, erro: 'Linha não informada.' };
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length) return { erp: true, erro: 'Nenhuma loja vinculada ao ERP.' };
  meses = Math.min(24, Math.max(3, Number(meses) || 6));

  // escopo opcional por comprador/classificação (mesma regra da evolução)
  const esc = await resolverEscopo(empresaId, { compradorId, classifId });
  if (esc.erro || esc.vazio) return { erp: true, linha, por, meses, subindo: [], caindo: [] };
  const escopoIds = esc.prodIds;

  // 1) produtos cuja LINHA (principal mais rasa atribuída) = $linha (resolve a lista de ids UMA vez)
  const semClass = linha === '(sem classificação)';
  const condLinha = semClass
    ? `NOT EXISTS (SELECT 1 FROM classificacaoproduto cp JOIN classificacao cl ON cl.id=cp.classificacaoid WHERE cp.produtoid=pr.id AND cl.principal=true)`
    : `(SELECT cl.nome FROM classificacaoproduto cp JOIN classificacao cl ON cl.id=cp.classificacaoid WHERE cp.produtoid=pr.id AND cl.principal=true ORDER BY cl.profundidade ASC LIMIT 1) = $1`;
  const pLinha = semClass ? [] : [linha];
  const escParam = escopoIds ? ` AND pr.id = ANY($${pLinha.length + 1}::bigint[])` : '';
  const prows = await erpQuery(
    `SELECT pr.id FROM produto pr WHERE pr.status='A' AND ${condLinha}${escParam}`,
    escopoIds ? [...pLinha, escopoIds] : pLinha);
  const lineIds = prows.map(r => Number(r.id));
  if (!lineIds.length) return { erp: true, linha, por, meses, subindo: [], caindo: [] };

  // 2) label por dimensão: produto = pr.descricao; fornecedor = fabricante→pessoa.nome; nível 3 = principal mais PROFUNDA.
  let selLabel = 'pr.descricao', joinExtra = '';
  if (por === 'classificacao3') {
    selLabel = `COALESCE((SELECT cl.nome FROM classificacaoproduto cp JOIN classificacao cl ON cl.id=cp.classificacaoid WHERE cp.produtoid=pr.id AND cl.principal=true ORDER BY cl.profundidade DESC LIMIT 1),'(sem nível 3)')`;
  } else if (por === 'fornecedor' || por === 'fabricante') {
    selLabel = `COALESCE(pf.nome,'(sem fabricante)')`;
    joinExtra = 'LEFT JOIN fabricante fb ON fb.id=pr.fabricanteid LEFT JOIN pessoa pf ON pf.id=fb.pessoaid';
  }
  const rows = await erpQuery(`
    SELECT ${selLabel} label,
      sum(me.quantidade*COALESCE(me.custo,me.customedio,0))::float8 net,
      sum(CASE WHEN me.quantidade>0 THEN me.quantidade*COALESCE(me.custo,me.customedio,0) ELSE 0 END)::float8 entrada,
      sum(CASE WHEN me.quantidade<0 THEN -me.quantidade*COALESCE(me.custo,me.customedio,0) ELSE 0 END)::float8 saida
    FROM movimentacaoestoque me
    JOIN embalagem em ON em.id=me.embalagemid
    JOIN produto pr ON pr.id=em.produtoid
    ${joinExtra}
    WHERE me.unidadenegocioid = ANY($1::bigint[])
      AND me.datahora >= date_trunc('month', now()) - ($2 || ' months')::interval
      AND em.produtoid = ANY($3::bigint[])
    GROUP BY 1 HAVING abs(sum(me.quantidade*COALESCE(me.custo,me.customedio,0))) > 1
    ORDER BY net DESC`, [unis, meses - 1, lineIds]);
  const itens = rows.map(r => ({
    label: (r.label || '').trim() || '(sem nome)',
    net: Math.round(+r.net || 0), entrada: Math.round(+r.entrada || 0), saida: Math.round(+r.saida || 0),
  }));
  return {
    erp: true, linha, por, meses,
    subindo: itens.filter(i => i.net > 0).slice(0, 20),
    caindo: itens.filter(i => i.net < 0).slice(-20).reverse(),
  };
}

// EVOLUÇÃO POR CURVA ABCD (Joe 2026-12-30): nível de estoque a custo de cada curva mês a mês.
// Curva = mesma régua da tela (90 dias de venda: A≤80% / B≤95% / C; D = em estoque sem giro em 90 dias).
// Classificação RELATIVA ao escopo (comprador/classificação) selecionado.
async function evolucaoPorCurva(empresaId, { lojaId, compradorId, classifId, meses } = {}) {
  if (!habilitado()) return { erp: false };
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length) return { erp: true, erro: 'Nenhuma loja vinculada ao ERP.' };
  meses = Math.min(24, Math.max(3, Number(meses) || 6));
  const esc = await resolverEscopo(empresaId, { compradorId, classifId });
  if (esc.erro) return { erp: true, erro: esc.erro };
  if (esc.vazio) return { erp: true, curvas: [], meses: [] };
  const prodIds = esc.prodIds;
  const fProd = prodIds ? ' AND em.produtoid = ANY($3::bigint[])' : '';
  const params = prodIds ? [unis, meses - 1, prodIds] : [unis, meses - 1];

  // Uma query: atribui a curva a cada produto (ranking de venda 90d no escopo) e devolve, por curva,
  // o estoque ATUAL a custo e a variação mensal (entrada−saída). D = tudo que tem estoque/movimento mas
  // não girou em 90 dias (COALESCE p/ 'D').
  const rows = await erpQuery(`
    WITH v90 AS (
      SELECT em.produtoid, sum(iv.valortotal) venda
      FROM itemvenda iv JOIN venda vv ON vv.id=iv.vendaid JOIN embalagem em ON em.id=iv.embalagemid
      WHERE vv.status='F' AND vv.unidadenegocioid = ANY($1::bigint[]) AND vv.datahorafechamento >= now()-interval '90 days'${fProd}
      GROUP BY em.produtoid HAVING sum(iv.valortotal) > 0),
    rk AS (SELECT produtoid, sum(venda) OVER (ORDER BY venda DESC ROWS UNBOUNDED PRECEDING)/NULLIF(sum(venda) OVER (),0) acum FROM v90),
    cv AS (SELECT produtoid, CASE WHEN acum<=0.8 THEN 'A' WHEN acum<=0.95 THEN 'B' ELSE 'C' END curva FROM rk),
    stk AS (
      SELECT COALESCE(cv.curva,'D') curva, sum(es.estoque*cpc.customedio)::float8 valor
      FROM estoque es JOIN embalagem em ON em.id=es.embalagemid
        JOIN custoproduto cpc ON cpc.produtoid=em.produtoid AND cpc.unidadenegocioid=es.unidadenegocioid
        LEFT JOIN cv ON cv.produtoid=em.produtoid
      WHERE es.unidadenegocioid = ANY($1::bigint[]) AND es.estoque>0${fProd}
      GROUP BY 1),
    mov AS (
      SELECT COALESCE(cv.curva,'D') curva, to_char(date_trunc('month', me.datahora),'YYYY-MM') mes,
             sum(me.quantidade*COALESCE(me.custo,me.customedio,0))::float8 net
      FROM movimentacaoestoque me JOIN embalagem em ON em.id=me.embalagemid
        LEFT JOIN cv ON cv.produtoid=em.produtoid
      WHERE me.unidadenegocioid = ANY($1::bigint[]) AND me.datahora >= date_trunc('month', now()) - ($2 || ' months')::interval${fProd}
      GROUP BY 1,2)
    SELECT 'stk' tipo, curva, NULL::text mes, valor FROM stk
    UNION ALL
    SELECT 'mov' tipo, curva, mes, net FROM mov`, params);

  const MN = MESNOMES;
  const h = new Date(); const y = h.getFullYear(), m = h.getMonth();
  const mesesArr = [];
  for (let k = -(meses - 1); k <= 0; k++) { const dt = new Date(y, m + k, 1); mesesArr.push({ ym: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`, label: MN[dt.getMonth()] + '/' + String(dt.getFullYear()).slice(2) }); }
  const vazio = () => ({ valorAtual: 0, netPorMes: {} });
  const porCurva = { A: vazio(), B: vazio(), C: vazio(), D: vazio() };
  for (const r of rows) {
    const c = porCurva[r.curva]; if (!c) continue;
    // No UNION ALL a 4ª coluna herda o nome do 1º SELECT ('valor') tanto p/ estoque quanto p/ variação.
    if (r.tipo === 'stk') c.valorAtual = Math.round(Number(r.valor) || 0);
    else if (r.mes) c.netPorMes[r.mes] = Math.round(Number(r.valor) || 0);
  }
  // reconstrói o nível de cada curva mês a mês (igual ao gráfico total): nível(atual)=valorAtual; anteriores = subtrai as variações posteriores.
  const CORCURVA = { A: '#1E874B', B: '#B8860B', C: '#C0392B', D: '#8A8F98' };
  const curvas = ['A', 'B', 'C', 'D'].map(cv => {
    const c = porCurva[cv];
    const serie = mesesArr.map(me => ({ mes: me.ym, mesLabel: me.label, net: c.netPorMes[me.ym] || 0 }));
    let acc = c.valorAtual;
    for (let i = serie.length - 1; i >= 0; i--) { serie[i].nivelFim = Math.round(acc); acc -= serie[i].net; }
    const net = serie.reduce((a, x) => a + x.net, 0);
    return { curva: cv, cor: CORCURVA[cv], valorAtual: c.valorAtual, net, serie };
  });
  return { erp: true, meses, mesesLabels: mesesArr, curvas };
}

module.exports = { evolucaoEstoque, evolucaoEstoqueDrill, evolucaoPorCurva };

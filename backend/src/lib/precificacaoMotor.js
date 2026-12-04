// precificacaoMotor.js — Motor de Precificação (Joe 2026-12-04).
// Simulador item a item alimentado AO VIVO do ERP (somente leitura), espelhando a planilha
// "MOTOR DE PRECIFICAÇÃO": por produto no período (bruto/desconto/líquido/CMV), grupo (classificação
// do A7), curva ABC, NÍVEL de preço 1–10 (faixas configuráveis), SUBGRUPO estratégico (Tráfego/Renda/
// Combate, cadastro) e 3 modos de AJUSTE (preço / desconto / markup) com preço/margem FINAL e alertas.
// Fecha com o comparativo de Lucro Bruto ATUAL × AJUSTADO por recorte.
const { erpQuery, habilitado } = require('../db/erp');
const { unisEmpresa } = require('./escopoCompras');
const { produtosDoComprador } = require('./indicadoresCompraErp');
const erpCache = require('./erpCache');
const db = require('../db/connection');

const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const ri = v => Math.round(Number(v) || 0);
const pct1 = v => (v == null || !isFinite(v)) ? null : Math.round(v * 1000) / 10; // fração → % com 1 casa

// Faixas de NÍVEL de PMC (default = planilha). ate = teto do nível (nível 10 = acima do teto do 9).
const DEFAULT_NIVEIS = [
  { nivel: 1, ate: 4.99 }, { nivel: 2, ate: 9.99 }, { nivel: 3, ate: 14.99 }, { nivel: 4, ate: 24.99 },
  { nivel: 5, ate: 34.99 }, { nivel: 6, ate: 49.99 }, { nivel: 7, ate: 69.99 }, { nivel: 8, ate: 99.99 },
  { nivel: 9, ate: 149.99 }, { nivel: 10, ate: null },
];
// Palpite inicial de subgrupo por curva (Joe ajusta por produto no cadastro).
const DEFAULT_SUBGRUPO_CURVA = { A: 'TRÁFEGO', B: 'RENDA', C: 'COMBATE', D: 'COMBATE' };
// Grupo: nome da classificação (profundidade 2) do A7 → rótulo comercial. O resto mantém o nome do A7.
const GRUPO_MAP = { PROPAGADO: 'PRESCRIÇÃO', GENERICO: 'GENÉRICO', SIMILAR: 'SIMILAR', PERFUMARIA: 'PERFUMARIA' };
const SUBGRUPOS = ['TRÁFEGO', 'RENDA', 'COMBATE'];

// ───────────────────────── CONFIG (níveis + subgrupo por curva) ─────────────────────────
function getConfig(empresaId) {
  const row = db.prepare('SELECT config_json FROM precificacao_motor_config WHERE empresa_id=?').get(empresaId);
  let cfg = {};
  try { cfg = row ? JSON.parse(row.config_json) : {}; } catch (e) { cfg = {}; }
  return {
    niveis: Array.isArray(cfg.niveis) && cfg.niveis.length ? cfg.niveis : DEFAULT_NIVEIS,
    subgrupoPorCurva: cfg.subgrupoPorCurva && typeof cfg.subgrupoPorCurva === 'object' ? { ...DEFAULT_SUBGRUPO_CURVA, ...cfg.subgrupoPorCurva } : DEFAULT_SUBGRUPO_CURVA,
  };
}
function setConfig(empresaId, { niveis, subgrupoPorCurva } = {}) {
  const atual = getConfig(empresaId);
  const cfg = {
    niveis: Array.isArray(niveis) && niveis.length ? niveis.map(n => ({ nivel: Number(n.nivel), ate: n.ate == null || n.ate === '' ? null : Number(n.ate) })) : atual.niveis,
    subgrupoPorCurva: subgrupoPorCurva && typeof subgrupoPorCurva === 'object' ? { ...atual.subgrupoPorCurva, ...subgrupoPorCurva } : atual.subgrupoPorCurva,
  };
  db.prepare(`INSERT INTO precificacao_motor_config (empresa_id, config_json, atualizado_em) VALUES (?,?,datetime('now'))
    ON CONFLICT(empresa_id) DO UPDATE SET config_json=excluded.config_json, atualizado_em=excluded.atualizado_em`)
    .run(empresaId, JSON.stringify(cfg));
  return cfg;
}
function nivelDe(pmc, niveis) {
  const v = Number(pmc);
  if (!isFinite(v) || v <= 0) return v === 0 ? 0 : null;
  for (const n of niveis) { if (n.ate == null) return n.nivel; if (v <= Number(n.ate)) return n.nivel; }
  return niveis.length ? niveis[niveis.length - 1].nivel : null;
}

// ───────────────────────── SUBGRUPO (cadastro por produto) ─────────────────────────
function subgruposOverride(empresaId) {
  const m = {};
  db.prepare('SELECT produto_id, subgrupo FROM precificacao_motor_subgrupo WHERE empresa_id=?').all(empresaId)
    .forEach(r => { m[Number(r.produto_id)] = r.subgrupo; });
  return m;
}
function setSubgrupo(empresaId, { produto_id, subgrupo, usuario } = {}) {
  const pid = Number(produto_id); if (!pid) throw new Error('Produto não informado.');
  if (!subgrupo) { db.prepare('DELETE FROM precificacao_motor_subgrupo WHERE empresa_id=? AND produto_id=?').run(empresaId, pid); return { ok: true, limpo: true }; }
  const sg = String(subgrupo).toUpperCase();
  if (!SUBGRUPOS.includes(sg)) throw new Error('Subgrupo inválido.');
  db.prepare(`INSERT INTO precificacao_motor_subgrupo (empresa_id, produto_id, subgrupo, por, atualizado_em) VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(empresa_id, produto_id) DO UPDATE SET subgrupo=excluded.subgrupo, por=excluded.por, atualizado_em=excluded.atualizado_em`)
    .run(empresaId, pid, sg, (usuario && (usuario.nome || usuario.id)) || null);
  return { ok: true, subgrupo: sg };
}

// ───────────────────────── AJUSTES (por produto: preço/desconto/markup) ─────────────────────────
function ajustesMap(empresaId) {
  const m = {};
  db.prepare('SELECT produto_id, modo, valor FROM precificacao_motor_ajuste WHERE empresa_id=?').all(empresaId)
    .forEach(r => { m[Number(r.produto_id)] = { modo: r.modo, valor: Number(r.valor) }; });
  return m;
}
function setAjuste(empresaId, { produto_id, modo, valor, usuario } = {}) {
  const pid = Number(produto_id); if (!pid) throw new Error('Produto não informado.');
  if (modo == null || modo === '' || valor == null || valor === '') { // limpa
    db.prepare('DELETE FROM precificacao_motor_ajuste WHERE empresa_id=? AND produto_id=?').run(empresaId, pid);
    return { ok: true, limpo: true };
  }
  if (!['preco', 'desconto', 'markup'].includes(modo)) throw new Error('Modo inválido.');
  db.prepare(`INSERT INTO precificacao_motor_ajuste (empresa_id, produto_id, modo, valor, por, atualizado_em) VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(empresa_id, produto_id) DO UPDATE SET modo=excluded.modo, valor=excluded.valor, por=excluded.por, atualizado_em=excluded.atualizado_em`)
    .run(empresaId, pid, modo, Number(valor), (usuario && (usuario.nome || usuario.id)) || null);
  return { ok: true };
}

// ───────────────────────── ESCOPO (loja + comprador + classificação) ─────────────────────────
async function produtosDaClassificacao(classificacaoId) {
  const rows = await erpQuery(`SELECT DISTINCT cp.produtoid FROM classificacaoproduto cp
    JOIN classificacao cc ON cc.id=cp.classificacaoid
    WHERE cc.caminho LIKE (SELECT caminho FROM classificacao WHERE id=$1) || '%'`, [Number(classificacaoId)]);
  return rows.map(r => Number(r.produtoid));
}
async function escopo(empresaId, { lojaId, compradorId, classificacaoId }) {
  const unis = unisEmpresa(empresaId, lojaId);
  let prodIds = compradorId ? await produtosDoComprador(empresaId, compradorId) : null;
  const semComprador = compradorId && (!prodIds || !prodIds.length);
  if (classificacaoId && !semComprador) {
    const cp = await produtosDaClassificacao(classificacaoId);
    const set = new Set(cp);
    prodIds = prodIds ? prodIds.filter(id => set.has(Number(id))) : cp;
  }
  return { unis, prodIds, semComprador };
}
function janela(campo, { dias = 90, ini = '', fim = '' } = {}, idx) {
  if (ini && fim) return { clause: `${campo} >= $${idx}::timestamp AND ${campo} < ($${idx + 1}::date + interval '1 day')`, extra: [ini, fim] };
  return { clause: `${campo} >= now() - ($${idx} || ' days')::interval`, extra: [String(dias)] };
}
function nMesesDe({ dias = 90, ini = '', fim = '' } = {}) {
  if (ini && fim) { const a = new Date(ini), b = new Date(fim); const m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + 1; return Math.max(1, m); }
  return Math.max(1, Math.round((Number(dias) || 90) / 30));
}

// Query BRUTA do ERP (uma linha por produto, no período): venda bruto/desconto/líquido, CMV, qtd,
// laboratório, grupo (classificação profundidade 2) e curva ABC. CTE evita inflar venda nos joins de dim.
async function consultarErp(unis, prodIds, { dias = 90, ini = '', fim = '' } = {}) {
  const params = [unis];
  const w = janela('v.datahorafechamento', { dias, ini, fim }, params.length + 1); params.push(...w.extra);
  const pf = prodIds ? ` AND em.produtoid = ANY($${params.length + 1}::bigint[])` : ''; if (prodIds) params.push(prodIds);
  return erpQuery(`
    WITH vendas AS (
      SELECT em.produtoid,
        max(pr.descricao) descricao, max(em.codigobarras) ean, max(pr.fabricanteid) fabricanteid,
        sum(iv.valorunitario*iv.quantidade) bruto, sum(iv.valordesconto) desconto,
        sum(iv.valortotal) liquido, sum(me.custo*abs(me.quantidade)) cmv, sum(iv.quantidade) qtd,
        count(*) FILTER (WHERE iv.pbmid IS NOT NULL) pbm_itens, count(*) itens
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        JOIN movimentacaoestoque me ON me.id=iv.movimentacaoestoqueid
        JOIN embalagem em ON em.id=iv.embalagemid JOIN produto pr ON pr.id=em.produtoid
      WHERE v.status IN ('F','D') AND iv.status='F' AND v.unidadenegocioid = ANY($1::bigint[])
        AND ${w.clause}${pf}
      GROUP BY em.produtoid
    )
    SELECT ve.produtoid, ve.descricao, ve.ean, ve.bruto, ve.desconto, ve.liquido, ve.cmv, ve.qtd, ve.pbm_itens, ve.itens,
      (SELECT ps.nome FROM fabricante fb JOIN pessoa ps ON ps.id=fb.pessoaid WHERE fb.id=ve.fabricanteid) laboratorio,
      (SELECT split_part(cl.caminho,' > ',2) FROM classificacaoproduto cp JOIN classificacao cl ON cl.id=cp.classificacaoid
         WHERE cp.produtoid=ve.produtoid AND cl.caminho LIKE 'PRINCIPAL > %' ORDER BY cl.profundidade DESC LIMIT 1) grupo_raw,
      (SELECT cv.nome FROM curvaabcproduto cab JOIN curvaabc cv ON cv.id=cab.curvaabcquantidadeid WHERE cab.produtoid=ve.produtoid LIMIT 1) curva
    FROM vendas ve
    ORDER BY ve.liquido DESC
    LIMIT 3000`, params);
}

// ───────────────────────── MOTOR: itens + lucro bruto ─────────────────────────
async function itens(empresaId, { lojaId = '', compradorId = null, classificacaoId = null, dias = 90, ini = '', fim = '', grupo = '', curva = '', subgrupo = '', soAlerta = '', limite = 1500, forcar = '' } = {}) {
  if (!habilitado()) return { erp: false };
  const { unis, prodIds, semComprador } = await escopo(empresaId, { lojaId, compradorId, classificacaoId });
  if (!unis.length) return { erp: true, erro: 'Nenhuma loja vinculada.' };
  if (semComprador) return { erp: true, semComprador: true, itens: [], lucroBruto: null };

  // Cache da QUERY BRUTA do ERP (pesada) por escopo+janela; o enriquecimento (nível/subgrupo/ajuste)
  // é sempre refeito fresco — assim ajustar preço/subgrupo é instantâneo e não re-consulta o ERP.
  const ckey = { k: 'motor', lojaId, compradorId: compradorId || '', classificacaoId: classificacaoId || '', dias, ini, fim, forcar };
  const cached = erpCache.ler('precMotor', empresaId, ckey);
  let rows = cached ? cached.payload : null;
  if (!rows) { rows = await consultarErp(unis, prodIds, { dias, ini, fim }); erpCache.gravar('precMotor', empresaId, ckey, rows); }

  const cfg = getConfig(empresaId);
  const ovSub = subgruposOverride(empresaId);
  const ajs = ajustesMap(empresaId);

  const lista = rows.map(r => {
    const bruto = r2(r.bruto), desconto = r2(r.desconto), liquido = r2(r.liquido), cmv = r2(r.cmv), qtd = Number(r.qtd) || 0;
    const grupoRaw = (r.grupo_raw || '').trim().toUpperCase();
    const grp = GRUPO_MAP[grupoRaw] || grupoRaw || '—';
    const cv = (r.curva || '').trim().toUpperCase() || null;
    const pmc = qtd ? r2(bruto / qtd) : null;             // preço "cheio" unitário (bruto/qtd)
    const custoU = qtd ? r2(cmv / qtd) : null;            // custo unitário (CMV/qtd)
    const precoAtual = qtd ? r2(liquido / qtd) : null;    // preço de venda unitário atual (líquido/qtd)
    const nivel = nivelDe(pmc, cfg.niveis);
    const subgrupo = ovSub[Number(r.produtoid)] || cfg.subgrupoPorCurva[cv] || '—';
    const subgrupoAuto = !ovSub[Number(r.produtoid)];
    // métricas atuais (unitárias)
    const descAtual = pmc ? (pmc - precoAtual) / pmc : null;
    const mkAtual = custoU ? (precoAtual - custoU) / custoU : null;
    const mgAtual = precoAtual ? (precoAtual - custoU) / precoAtual : null;
    // AJUSTE → preço final unitário
    const aj = ajs[Number(r.produtoid)] || null;
    let precoFinal = precoAtual;
    if (aj) {
      if (aj.modo === 'preco') precoFinal = r2(aj.valor);
      else if (aj.modo === 'desconto' && pmc != null) precoFinal = r2(pmc - pmc * aj.valor);
      else if (aj.modo === 'markup' && custoU != null) precoFinal = r2(custoU + custoU * aj.valor);
    }
    const descFinal = pmc ? (pmc - precoFinal) / pmc : null;
    const mkFinal = custoU ? (precoFinal - custoU) / custoU : null;
    const mgFinal = precoFinal ? (precoFinal - custoU) / precoFinal : null;
    const variacao = precoAtual ? (precoFinal - precoAtual) / precoAtual : null;
    const abaixoCusto = custoU != null && precoFinal < custoU;
    const acimaPmc = pmc != null && precoFinal > pmc;
    // novo líquido estimado (preço final × qtd do período) — p/ o lucro bruto ajustado.
    // Sem ajuste, usa o líquido REAL (evita diferença de centavos por arredondamento do preço unit).
    const liquidoNovo = aj ? r2(precoFinal * qtd) : liquido;
    return {
      produtoId: Number(r.produtoid), produto: (r.descricao || '').trim(), ean: r.ean || null,
      laboratorio: r.laboratorio || null, grupo: grp, grupoRaw, subgrupo, subgrupoAuto, curva: cv, nivel,
      qtd: ri(qtd), bruto, desconto, liquido, cmv,
      pmc, custoUnit: custoU, precoAtual,
      descAtualPct: pct1(descAtual), markupAtualPct: pct1(mkAtual), margemAtualPct: pct1(mgAtual),
      ajuste: aj, precoFinal,
      descFinalPct: pct1(descFinal), markupFinalPct: pct1(mkFinal), margemFinalPct: pct1(mgFinal),
      variacaoPct: pct1(variacao), liquidoNovo, abaixoCusto, acimaPmc,
    };
  });

  // filtros em memória (sobre o enriquecido)
  const g = (grupo || '').toUpperCase(), s = (subgrupo || '').toUpperCase(), c = (curva || '').toUpperCase();
  let fil = lista.filter(i =>
    (!g || i.grupo === g) && (!s || i.subgrupo === s) && (!c || i.curva === c) &&
    (soAlerta !== 'abaixo' || i.abaixoCusto) && (soAlerta !== 'acima' || i.acimaPmc) && (soAlerta !== 'ajustados' || i.ajuste));

  const nm = nMesesDe({ dias, ini, fim });
  const lb = lucroBruto(fil, nm); // sobre TODO o conjunto filtrado (não só os exibidos)
  const lim = Number(limite) || 1500;
  return { erp: true, dias, nMeses: nm, config: cfg, subgrupos: SUBGRUPOS,
    total: fil.length, mostrando: Math.min(fil.length, lim), itens: fil.slice(0, lim), lucroBruto: lb };
}

// Lucro Bruto ATUAL × AJUSTADO por recorte (Total, Medicamentos, Prescrição, Genérico, Similar, Perfumaria).
function lucroBruto(lista, nMeses) {
  const m = Math.max(1, Number(nMeses) || 1);
  const MED = ['PRESCRIÇÃO', 'GENÉRICO', 'SIMILAR'];
  const blocos = [
    { chave: 'total', titulo: 'TOTAL', filtro: () => true },
    { chave: 'medicamentos', titulo: 'MEDICAMENTOS', filtro: i => MED.includes(i.grupo) },
    { chave: 'prescricao', titulo: 'PRESCRIÇÃO', filtro: i => i.grupo === 'PRESCRIÇÃO' },
    { chave: 'genericos', titulo: 'GENÉRICOS', filtro: i => i.grupo === 'GENÉRICO' },
    { chave: 'similares', titulo: 'SIMILARES', filtro: i => i.grupo === 'SIMILAR' },
    { chave: 'perfumaria', titulo: 'PERFUMARIA', filtro: i => i.grupo === 'PERFUMARIA' },
  ];
  return blocos.map(b => {
    const it = lista.filter(b.filtro);
    const bruto = it.reduce((a, i) => a + i.bruto, 0);
    const liqAtual = it.reduce((a, i) => a + i.liquido, 0);
    const liqNovo = it.reduce((a, i) => a + i.liquidoNovo, 0);
    const cmv = it.reduce((a, i) => a + i.cmv, 0);
    const lbAtual = liqAtual - cmv, lbNovo = liqNovo - cmv;
    return {
      chave: b.chave, titulo: b.titulo, itens: it.length,
      // média mensal (soma do período ÷ nº de meses)
      brutoMes: r2(bruto / m), cmvMes: r2(cmv / m),
      atual: { liquidoMes: r2(liqAtual / m), lucroBrutoMes: r2(lbAtual / m), margem: pct1(liqAtual ? lbAtual / liqAtual : null) },
      ajustado: { liquidoMes: r2(liqNovo / m), lucroBrutoMes: r2(lbNovo / m), margem: pct1(liqNovo ? lbNovo / liqNovo : null) },
      ganhoLucroMes: r2((lbNovo - lbAtual) / m),
    };
  }).filter(b => b.itens > 0 || b.chave === 'total');
}

module.exports = { getConfig, setConfig, setSubgrupo, setAjuste, itens, SUBGRUPOS, DEFAULT_NIVEIS };

// lib/indicadoresErp.js — Indicadores comerciais da LOJA, AO VIVO do ERP.
// Regras idênticas às validadas no relatório mensal (Planilha Artur):
//   - vitaminas/kits: unidades de itemvenda em planoremuneracaoitem (tipo A = embalagem c/ bonificacao)
//   - rep gen/sim e ético: participação por classificação (2º nível do caminho)
//   - nº clientes: count de vendas status 'F'
//   - ticket: faturamento status F / nº clientes
//   - CMV: custo (movimentacaoestoque) sobre venda
// Tudo por unidadenegocio e por mês (datahorafechamento). Cache + fallback null.
const db = require('../db/connection');
const { erpQuery, habilitado } = require('../db/erp');
const { faixaMes } = require('./vendasErp');
const trivioIdent = require('./trivioIdent'); // índice de identificação vem da Trivio (Joe 2026-12-05)
const erpCache = require('./erpCache'); // snapshot em disco p/ servir o último bom quando o ERP cai (Joe 2026-12-17)

const PLANO_VIT = 7473609, PLANO_KIT = 7474159;
const PLANO_PREMIACAO = 7471756, PLANO_UV = 7471976; // Premiação (comissão) e Unidades Vendidas (bonificação)
const PBM_FIDELIDADE = [3575250, 200000001015]; // PEC MULTIMAIS / PEC ULTRAPOPULAR — fidelidade, NÃO são PBM
// Aderência de PBM conta só MEDICAMENTO (Joe 2026-12-05): 2º nível da classificação PRINCIPAL do ERP.
// Exclui higiene/perfumaria/conveniência/suplemento que inflavam o "deixou de passar".
const MEDICAMENTO_CATS = ['PROPAGADO', 'GENERICO', 'SIMILAR']; // ético=propagado
const TTL = parseInt(process.env.ERP_CACHE_TTL || '120', 10) * 1000;
const cache = new Map();
function getC(k){ const e=cache.get(k); if(e&&e.exp>Date.now()) return e.val; if(e) cache.delete(k); return undefined; }
function setC(k,v){ if(TTL>0) cache.set(k,{exp:Date.now()+TTL,val:v}); return v; }

// Indicadores de uma loja no mês. Retorna null se ERP indisponível/sem vínculo.
async function indicadoresLojaMes(lojaId, mes, ano) {
  const k = `ind:${lojaId}:${mes}:${ano}`;
  const c = getC(k); if (c !== undefined) return c;

  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!habilitado() || !uni) return setC(k, null);

  try {
    const [ini, fim] = faixaMes(mes, ano);
    // índice de identificação pela TRIVIO POR LOJA (merchant casado por CNPJ) — idêntico ao painel do
    // Trivio; não o CPF do cupom. (Joe 2026-12-17: antes era agregado do grupo, que inflava a loja.)
    const fimMes = `${ini.slice(0, 8)}${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;
    await trivioIdent.prewarmLojaIdent(lojaId, ini, fimMes);
    // 1) Nº clientes (status F) + faturamento F (para ticket) + CMV
    const base = (await erpQuery(`
      WITH b AS (
        SELECT v.status st, iv.valortotal vt, me.custo cu, abs(me.quantidade) q
        FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
          JOIN movimentacaoestoque me ON me.id=iv.movimentacaoestoqueid
        WHERE v.status IN ('F','D') AND iv.status='F'
          AND v.datahorafechamento>=$1 AND v.datahorafechamento<$2 AND v.unidadenegocioid=$3)
      SELECT (SELECT count(*) FROM venda WHERE status='F' AND datahorafechamento>=$1 AND datahorafechamento<$2 AND unidadenegocioid=$3) clientes,
             (SELECT count(*) FROM venda WHERE status='F' AND datahorafechamento>=$1 AND datahorafechamento<$2 AND unidadenegocioid=$3 AND (pessoaid IS NOT NULL OR (cpfcnpj IS NOT NULL AND cpfcnpj<>''))) identificadas,
             100*sum(cu*q)/nullif(sum(vt),0) cmv,
             sum(vt) FILTER (WHERE st='F') fat_f
      FROM b`, [ini, fim, uni]))[0] || {};
    const clientes = Number(base.clientes) || 0;
    const identErp = clientes ? Math.round((Number(base.identificadas) || 0) / clientes * 1000) / 10 : null;
    const lojaTrivio = trivioIdent.lojaIdentSync(lojaId, ini, fimMes); // Trivio POR LOJA manda; ERP é fallback
    const identificacao = lojaTrivio && lojaTrivio.pct != null ? lojaTrivio.pct : identErp;
    const cmv = base.cmv != null ? Number(base.cmv) : null;
    const ticket = clientes ? (Number(base.fat_f) || 0) / clientes : 0;

    // 2) Representatividade por classificação (gen/sim e ético)
    const rep = { PROPAGADO:0, GENERICO:0, SIMILAR:0, 'SUPLEMENTO ALIMENTAR':0 };
    const repRows = await erpQuery(`
      SELECT split_part(cl.caminho,' > ',2) cat, sum(iv.valortotal) val
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        JOIN embalagem e ON e.id=iv.embalagemid
        JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
        JOIN classificacao cl ON cl.id=cp.classificacaoid AND cl.caminho LIKE 'PRINCIPAL >%'
      WHERE v.status='F' AND iv.status='F' AND v.datahorafechamento>=$1 AND v.datahorafechamento<$2
        AND v.unidadenegocioid=$3 GROUP BY 1`, [ini, fim, uni]);
    for (const r of repRows) if (r.cat in rep) rep[r.cat] = Number(r.val) || 0;
    const baseRep = rep.PROPAGADO + rep.GENERICO + rep.SIMILAR + rep['SUPLEMENTO ALIMENTAR'];
    const repGenSim = baseRep > 0 ? Math.round(100*(rep.GENERICO+rep.SIMILAR)/baseRep) : null;
    const repEtico  = baseRep > 0 ? Math.round(100*rep.PROPAGADO/baseRep) : null;

    // 3) Vitaminas / Kits (unidades)
    const vk = (await erpQuery(`
      WITH be AS (SELECT planoremuneracaoid, embalagemid FROM planoremuneracaoitem WHERE planoremuneracaoid IN ($1,$2) AND embalagemid IS NOT NULL)
      SELECT coalesce(sum(iv.quantidade) FILTER (WHERE be.planoremuneracaoid=$1),0) vit,
             coalesce(sum(iv.quantidade) FILTER (WHERE be.planoremuneracaoid=$2),0) kit
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid JOIN be ON be.embalagemid=iv.embalagemid
      WHERE v.status='F' AND iv.status='F' AND v.datahorafechamento>=$3 AND v.datahorafechamento<$4 AND v.unidadenegocioid=$5`,
      [PLANO_VIT, PLANO_KIT, ini, fim, uni]))[0] || {};

    // Filipeta (Trivio) — conversão e total vendido da loja no mês (se disponível).
    let filipeta = null;
    try { filipeta = require('./trivioPdv').filipetaLojaSync(lojaId, mes, ano); } catch { /* trivio off */ }

    return setC(k, {
      clientes,
      identificacao,
      cmv: cmv != null ? Math.round(cmv*100)/100 : null,
      ticket: Math.round(ticket*100)/100,
      rep_gensim: repGenSim,
      rep_etico: repEtico,
      vitaminas: Number(vk.vit) || 0,
      kits: Number(vk.kit) || 0,
      filipeta, // { conversao, totalVendido, convertidas } ou null
      fonte: 'erp',
    });
  } catch (e) {
    console.error(`[ERP] falha em indicadoresLojaMes(${lojaId}):`, e.message);
    return setC(k, null);
  }
}

// ── Indicadores POR VENDEDOR que o ERP consegue medir ───────────────────────
// Hoje: `identificacao` (% de vendas com cliente identificado) e `vitaminas`
// (unidades do plano de vitaminas). Os demais (cadastro, PBM, campanhas) são
// internos do Mutti e continuam manuais.
// Retorna { colaboradorId: { identificacao: pct, vitaminas: unidades } }.
async function indicadoresVendedoresLojaMes(lojaId, mes, ano) {
  const k = `indvend:${lojaId}:${mes}:${ano}`;
  const c = getC(k); if (c !== undefined) return c;

  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  const colabs = db.prepare('SELECT id, erp_pessoa_id FROM colaboradores WHERE loja_id=? AND erp_pessoa_id IS NOT NULL AND ativo=1').all(lojaId);
  const porPessoa = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.id]));
  const out = {};
  const qCache = { mes, ano };
  // ERP desligado/sem vínculo: em vez de devolver vazio (zera PBM/vitaminas/campanhas na tela),
  // serve o ÚLTIMO snapshot salvo deste loja/mês (defasado, mas não mente que vendeu 0). (Joe 2026-12-17)
  if (!habilitado() || !uni || !colabs.length) {
    const st = erpCache.lerStale('indvend', lojaId, qCache);
    return setC(k, st ? st.payload : out);
  }

  try {
    const [ini, fim] = faixaMes(mes, ano);
    const fimMes = `${ini.slice(0, 8)}${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;
    await trivioIdent.prewarmLojaIdent(lojaId, ini, fimMes); // identificação Trivio POR LOJA (fallback = ERP)
    const pessoas = colabs.map(c => Number(c.erp_pessoa_id));
    const rows = await erpQuery(`
      WITH vs AS (
        SELECT u.pessoaid, v.pessoaid AS cliente
        FROM venda v LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(o.usuarioid,v.usuarioid)
        WHERE v.unidadenegocioid=$1 AND v.status IN ('F','D')
          AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3 AND u.pessoaid = ANY($4::bigint[])
      ),
      ident AS (
        SELECT pessoaid, count(*) vendas, count(*) FILTER (WHERE cliente IS NOT NULL) com_cliente
        FROM vs GROUP BY pessoaid
      ),
      vit AS (
        SELECT u.pessoaid, COALESCE(SUM(iv.quantidade),0) un
        FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
          JOIN planoremuneracaoitem b ON b.embalagemid=iv.embalagemid AND b.planoremuneracaoid=$5 AND b.embalagemid IS NOT NULL
        WHERE v.unidadenegocioid=$1 AND v.status='F' AND iv.status='F'
          AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3 AND u.pessoaid = ANY($4::bigint[])
        GROUP BY u.pessoaid
      )
      SELECT i.pessoaid, i.vendas, i.com_cliente, COALESCE(vt.un,0) vitaminas
      FROM ident i LEFT JOIN vit vt ON vt.pessoaid=i.pessoaid
    `, [uni, ini, fim, pessoas, PLANO_VIT]);
    for (const r of rows) {
      const id = porPessoa.get(Number(r.pessoaid));
      if (!id) continue;
      const vendas = Number(r.vendas) || 0;
      // identificação do ERP é só FALLBACK; a oficial (Trivio) é aplicada no READ (indicadorVendedorSync),
      // keyada pelo pessoaid guardado — assim não congela um valor velho no cache de 120s do indvend.
      out[id] = {
        identificacao: vendas ? Math.round((Number(r.com_cliente) / vendas) * 1000) / 10 : 0,
        _pessoaid: Number(r.pessoaid),
        vitaminas: Number(r.vitaminas) || 0,
      };
    }

    // Campanhas = unidades vendidas dos itens dos cadernos de oferta selecionados.
    const cadernos = cadernosSelecionados();
    if (cadernos.length) {
      colabs.forEach(c => { out[c.id] = out[c.id] || {}; out[c.id].campanha = 0; }); // ERP é autoridade
      const camp = await erpQuery(`
        SELECT u.pessoaid, COALESCE(SUM(iv.quantidade),0) un
        FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        WHERE iv.embalagemid IN (SELECT DISTINCT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($1::bigint[]))
          AND v.status='F' AND iv.status='F' AND v.unidadenegocioid=$2
          AND v.datahorafechamento >= $3 AND v.datahorafechamento < $4 AND u.pessoaid = ANY($5::bigint[])
        GROUP BY u.pessoaid`, [cadernos.map(Number), uni, ini, fim, pessoas]);
      for (const r of camp) { const id = porPessoa.get(Number(r.pessoaid)); if (id) out[id].campanha = Number(r.un) || 0; }
    }

    // PBM = aderência: itens que passaram por PBM ÷ itens elegíveis (embalagem em programa PBM).
    // Exclui PEC (fidelidade, não é PBM). Farmácia Popular (349) NUNCA conta — Joe 2026-12-08:
    // tem loja sem FP e o cliente pode não se enquadrar (renda) → FP não pode penalizar o vendedor.
    const semFpElig = 'AND pp.pbmid <> 349';
    const semFpVia = 'AND iv.pbmid <> 349';
    colabs.forEach(c => { out[c.id] = out[c.id] || {}; }); // garante objeto
    const medCats = MEDICAMENTO_CATS.map(c => `'${c}'`).join(',');
    const pbmRows = await erpQuery(`
      WITH med AS (
        SELECT DISTINCT e.id embalagemid FROM embalagem e
          JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
          JOIN classificacao cl ON cl.id=cp.classificacaoid
        WHERE cl.caminho LIKE 'PRINCIPAL >%' AND split_part(cl.caminho,' > ',2) IN (${medCats})
      ),
      elig AS (
        SELECT DISTINCT ip.embalagemid FROM itemprogramapbm ip JOIN programapbm pp ON pp.id=ip.programapbmid
        WHERE ip.status='A' AND pp.status='A' AND pp.pbmid NOT IN (${PBM_FIDELIDADE.join(',')}) ${semFpElig}
          AND ip.embalagemid IN (SELECT embalagemid FROM med)
      )
      SELECT u.pessoaid,
        count(*) FILTER (WHERE iv.pbmid IS NOT NULL AND iv.pbmid NOT IN (${PBM_FIDELIDADE.join(',')}) ${semFpVia} AND iv.embalagemid IN (SELECT embalagemid FROM med)) via,
        count(*) FILTER (WHERE iv.embalagemid IN (SELECT embalagemid FROM elig)
                           OR (iv.pbmid IS NOT NULL AND iv.pbmid NOT IN (${PBM_FIDELIDADE.join(',')}) ${semFpVia} AND iv.embalagemid IN (SELECT embalagemid FROM med))) eleg
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
      WHERE v.unidadenegocioid=$1 AND v.status='F' AND iv.status='F'
        AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3 AND u.pessoaid = ANY($4::bigint[])
      GROUP BY u.pessoaid`, [uni, ini, fim, pessoas]);
    for (const r of pbmRows) {
      const id = porPessoa.get(Number(r.pessoaid)); if (!id) continue;
      const eleg = Number(r.eleg) || 0;
      const via = Number(r.via) || 0;
      out[id].pbm = eleg ? Math.round((via / eleg) * 100) : 100; // sem elegíveis → nada a converter
      out[id].pbm_via = via;
      out[id].pbm_eleg = eleg;
      out[id].pbm_deixou = Math.max(0, eleg - via); // elegíveis que NÃO passaram por PBM
    }

    // tudo OK → guarda o snapshot em disco (serve de "último bom" quando o ERP cair depois)
    try { erpCache.gravar('indvend', lojaId, qCache, out); } catch (_) {}
    return setC(k, out);
  } catch (e) {
    console.error(`[ERP] falha em indicadoresVendedoresLojaMes(${lojaId}):`, e.message);
    // ERP caiu no meio: serve o último snapshot salvo em vez de zerar a tela. (Joe 2026-12-17)
    const st = erpCache.lerStale('indvend', lojaId, qCache);
    return setC(k, st ? st.payload : out);
  }
}

// CMV (%) por VENDEDOR no mês — custo (movimentacaoestoque) sobre venda, por vendedor.
// Retorna { colaboradorId: cmvPct }. Usado pela loja de pontos (CMV abaixo do limite).
async function cmvVendedoresLojaMes(lojaId, mes, ano) {
  const k = `cmvvend:${lojaId}:${mes}:${ano}`;
  const c = getC(k); if (c !== undefined) return c;
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  const colabs = db.prepare('SELECT id, erp_pessoa_id FROM colaboradores WHERE loja_id=? AND erp_pessoa_id IS NOT NULL AND ativo=1').all(lojaId);
  const porPessoa = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.id]));
  const out = {};
  if (!habilitado() || !uni || !colabs.length) return setC(k, out);
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const pessoas = colabs.map(c => Number(c.erp_pessoa_id));
    const rows = await erpQuery(`
      WITH b AS (
        SELECT u.pessoaid, iv.valortotal vt, me.custo cu, abs(me.quantidade) q
        FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
          JOIN movimentacaoestoque me ON me.id=iv.movimentacaoestoqueid
          LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid
          JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        WHERE v.status IN ('F','D') AND iv.status='F'
          AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3 AND v.unidadenegocioid=$1
          AND u.pessoaid = ANY($4::bigint[]))
      SELECT pessoaid, 100*sum(cu*q)/nullif(sum(vt),0) cmv FROM b GROUP BY pessoaid`, [uni, ini, fim, pessoas]);
    for (const r of rows) { const id = porPessoa.get(Number(r.pessoaid)); if (id && r.cmv != null) out[id] = Math.round(Number(r.cmv) * 100) / 100; }
    return setC(k, out);
  } catch (e) { console.error(`[ERP] falha em cmvVendedoresLojaMes(${lojaId}):`, e.message); return setC(k, out); }
}

// Prewarm + acessor síncrono (mesmo padrão do vendasErp).
async function prewarmIndicadoresVendedores(lojaId, mes, ano) {
  const [ini] = faixaMes(mes, ano);
  const fimMes = `${ini.slice(0, 8)}${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;
  await trivioIdent.prewarmLojaIdent(lojaId, ini, fimMes); // identificação Trivio POR LOJA, antes do cache
  await indicadoresVendedoresLojaMes(lojaId, mes, ano);
}
function indicadorVendedorSync(lojaId, mes, ano, colabId, indicador) {
  const mapa = getC(`indvend:${lojaId}:${mes}:${ano}`);
  const d = mapa && mapa[colabId];
  if (!d) return undefined; // sem valor do ERP → quem chama usa o manual
  // identificação OFICIAL vem da Trivio (lida ao vivo do cache da Trivio, por pessoaid) — o valor
  // do ERP no mapa é só fallback quando a Trivio está indisponível. Evita congelar valor velho.
  if (indicador === 'identificacao') {
    const ini = `${ano}-${String(mes).padStart(2, '0')}-01`;
    const fimMes = `${ini.slice(0, 8)}${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;
    const t = trivioIdent.identLojaPessoaSync(lojaId, d._pessoaid, ini, fimMes);
    if (t != null) return t;
  }
  return d[indicador] != null ? d[indicador] : undefined;
}
// Detalhe do PBM do vendedor no mês (do cache pré-aquecido): quantos itens elegíveis
// passaram (via), quantos eram elegíveis (eleg) e quantos NÃO passaram (deixou).
function pbmDeixouSync(lojaId, mes, ano, colabId) {
  const mapa = getC(`indvend:${lojaId}:${mes}:${ano}`);
  const d = mapa && mapa[colabId];
  if (!d || d.pbm_eleg == null) return null;
  return { via: d.pbm_via || 0, eleg: d.pbm_eleg || 0, deixou: d.pbm_deixou || 0, aderencia: d.pbm ?? null };
}

// Perdão PBM (Joe 2026-12-08): quantos itens o supervisor já PERDOOU no período.
function pbmPerdoadosSync(empresaId, colabId, mes, ano) {
  const r = db.prepare(`SELECT COUNT(*) n FROM pbm_justificativa
     WHERE empresa_id=? AND colaborador_id=? AND mes=? AND ano=? AND perdoado=1`).get(empresaId, colabId, mes, ano);
  return r ? r.n : 0;
}

// Aderência de PBM JÁ com o perdão aplicado: itens perdoados contam como se tivessem
// passado (via += perdoados, limitado a eleg). Devolve o detalhe ajustado, ou null sem base.
function pbmAderenciaAjustadaSync(empresaId, lojaId, mes, ano, colabId) {
  const d = pbmDeixouSync(lojaId, mes, ano, colabId);
  if (!d) return null;
  const perd = d.eleg === 0 ? 0 : Math.min(pbmPerdoadosSync(empresaId, colabId, mes, ano), d.deixou);
  const via_ajustada = Math.min(d.eleg, d.via + perd);
  const aderencia_ajustada = d.eleg === 0 ? (d.aderencia ?? 100) : Math.round((via_ajustada / d.eleg) * 100);
  return { ...d, perdoados: perd, via_ajustada, deixou_ajustado: Math.max(0, d.eleg - via_ajustada), aderencia_ajustada };
}

// Itens elegíveis a PBM que o vendedor NÃO passou pelo PBM no mês (eleg − via, item a item).
// Mesma regra de elegibilidade de indicadoresVendedoresLojaMes: exclui PEC (fidelidade) e,
// se a loja não tem Farmácia Popular, exclui o 349. Usado p/ o vendedor se justificar no app.
async function pbmItensNaoPassados(colabId, mes, ano) {
  const col = db.prepare('SELECT erp_pessoa_id, loja_id FROM colaboradores WHERE id=?').get(colabId);
  if (!habilitado() || !col || !col.erp_pessoa_id) return [];
  const loja = db.prepare('SELECT erp_unidadenegocio_id, tem_farmacia_popular FROM lojas WHERE id=?').get(col.loja_id);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!uni) return [];
  // Farmácia Popular (349) NUNCA entra na lista de "deixou de passar" — Joe 2026-12-08
  // (loja pode não ter FP e o cliente pode não se enquadrar; só os demais PBM contam).
  const semFpElig = 'AND pp.pbmid <> 349';
  const naoViaFp = 'OR iv.pbmid = 349';
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const medCats = MEDICAMENTO_CATS.map(c => `'${c}'`).join(',');
    const rows = await erpQuery(`
      WITH med AS (
        SELECT DISTINCT e.id embalagemid FROM embalagem e
          JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
          JOIN classificacao cl ON cl.id=cp.classificacaoid
        WHERE cl.caminho LIKE 'PRINCIPAL >%' AND split_part(cl.caminho,' > ',2) IN (${medCats})
      ),
      elig AS (
        SELECT DISTINCT ip.embalagemid FROM itemprogramapbm ip JOIN programapbm pp ON pp.id=ip.programapbmid
        WHERE ip.status='A' AND pp.status='A' AND pp.pbmid NOT IN (${PBM_FIDELIDADE.join(',')}) ${semFpElig}
          AND ip.embalagemid IN (SELECT embalagemid FROM med)
      )
      SELECT iv.id itemid, iv.vendaid, iv.embalagemid,
             pr.descricao produto, to_char(v.datahorafechamento,'YYYY-MM-DD') data,
             iv.quantidade, iv.valortotal
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid
        JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        JOIN embalagem e ON e.id=iv.embalagemid JOIN produto pr ON pr.id=e.produtoid
      WHERE v.unidadenegocioid=$1 AND v.status='F' AND iv.status='F'
        AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3 AND u.pessoaid=$4
        AND iv.embalagemid IN (SELECT embalagemid FROM elig)
        AND (iv.pbmid IS NULL OR iv.pbmid IN (${PBM_FIDELIDADE.join(',')}) ${naoViaFp})
      ORDER BY v.datahorafechamento DESC, pr.descricao`, [uni, ini, fim, Number(col.erp_pessoa_id)]);
    return rows.map(r => ({
      itemid: String(r.itemid), vendaid: String(r.vendaid), embalagemid: String(r.embalagemid),
      produto: r.produto, data: r.data,
      quantidade: Number(r.quantidade) || 0, valor: Number(r.valortotal) || 0,
    }));
  } catch (e) {
    console.error(`[ERP] falha em pbmItensNaoPassados(${colabId}):`, e.message);
    return [];
  }
}
// Detalhe (itens/produtos) de um indicador vendido por UM colaborador no mês — p/ o drill do
// Acompanhamento (visão única: clicar no indicador mostra os produtos que entraram na conta).
// 'pbm' = os que NÃO passaram (pbmItensNaoPassados); 'vitaminas'/'campanha' = os que contaram.
async function itensIndicador(colabId, indicador, mes, ano) {
  if (indicador === 'pbm') return pbmItensNaoPassados(colabId, mes, ano);
  const col = db.prepare('SELECT erp_pessoa_id, loja_id FROM colaboradores WHERE id=?').get(colabId);
  if (!habilitado() || !col || !col.erp_pessoa_id) return [];
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(col.loja_id);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!uni) return [];
  const [ini, fim] = faixaMes(mes, ano);
  // Identificação: as VENDAS (cupons) que saíram SEM cliente identificado (v.pessoaid IS NULL).
  if (indicador === 'identificacao') {
    try {
      const rows = await erpQuery(`
        SELECT v.id vendaid, to_char(v.datahorafechamento,'YYYY-MM-DD') data,
               COALESCE(sum(iv.valortotal),0) valor, count(iv.id) itens
        FROM venda v JOIN itemvenda iv ON iv.vendaid=v.id
          LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid
          JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        WHERE v.unidadenegocioid=$1 AND v.status IN ('F','D') AND iv.status='F'
          AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3 AND u.pessoaid=$4
          AND v.pessoaid IS NULL
        GROUP BY v.id, v.datahorafechamento
        ORDER BY v.datahorafechamento DESC`, [uni, ini, fim, Number(col.erp_pessoa_id)]);
      return rows.map(r => ({ itemid: String(r.vendaid), vendaid: String(r.vendaid),
        produto: 'Cupom sem cliente', data: r.data, quantidade: Number(r.itens) || 0, valor: Number(r.valor) || 0 }));
    } catch (e) { console.error(`[ERP] falha em itensIndicador(identificacao):`, e.message); return []; }
  }
  let filtroEmb, params;
  if (indicador === 'vitaminas') {
    filtroEmb = `iv.embalagemid IN (SELECT embalagemid FROM planoremuneracaoitem WHERE planoremuneracaoid=$5 AND embalagemid IS NOT NULL)`;
    params = [uni, ini, fim, Number(col.erp_pessoa_id), PLANO_VIT];
  } else if (indicador === 'campanha') {
    const cadernos = cadernosSelecionados();
    if (!cadernos.length) return [];
    filtroEmb = `iv.embalagemid IN (SELECT DISTINCT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($5::bigint[]))`;
    params = [uni, ini, fim, Number(col.erp_pessoa_id), cadernos.map(Number)];
  } else return [];
  try {
    const rows = await erpQuery(`
      SELECT iv.id itemid, iv.vendaid, pr.descricao produto, to_char(v.datahorafechamento,'YYYY-MM-DD') data,
             iv.quantidade, iv.valortotal
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid
        JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        JOIN embalagem e ON e.id=iv.embalagemid JOIN produto pr ON pr.id=e.produtoid
      WHERE v.unidadenegocioid=$1 AND v.status='F' AND iv.status='F'
        AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3 AND u.pessoaid=$4
        AND ${filtroEmb}
      ORDER BY v.datahorafechamento DESC, pr.descricao`, params);
    return rows.map(r => ({ itemid: String(r.itemid), vendaid: String(r.vendaid), produto: r.produto, data: r.data, quantidade: Number(r.quantidade) || 0, valor: Number(r.valortotal) || 0 }));
  } catch (e) {
    console.error(`[ERP] falha em itensIndicador(${colabId},${indicador}):`, e.message);
    return [];
  }
}
// Indicadores que vêm do ERP. 'campanha' só é automático quando há cadernos
// selecionados (senão indicadorVendedorSync devolve undefined → cai no manual).
const INDICADORES_ERP = new Set(['identificacao', 'vitaminas', 'campanha', 'pbm']);

// Cadernos de oferta selecionados para o indicador Campanhas (ids do ERP).
function cadernosSelecionados() {
  try { return db.prepare('SELECT caderno_id FROM campanha_cadernos').all().map(r => r.caderno_id); }
  catch { return []; }
}

// Lista os cadernos de oferta do ERP (ativos, vigentes desde `desdeISO`).
async function listarCadernosOferta(desdeISO) {
  if (!habilitado()) return [];
  const desde = desdeISO || `${new Date().getUTCFullYear()}-01-01`;
  // Propaga o erro (não engole mais): assim quem chama sabe que foi o ERP e pode servir o último
  // salvo (snapshot) em vez de mostrar lista vazia como se não houvesse caderno. (Joe 2026-12-10)
  const rows = await erpQuery(`
      SELECT co.id::text id, co.nome, to_char(co.datahorainicial,'YYYY-MM-DD') ini,
             to_char(co.datahorafinal,'YYYY-MM-DD') fim, count(ic.id) itens
      FROM cadernooferta co LEFT JOIN itemcadernooferta ic ON ic.cadernoofertaid=co.id
      WHERE co.status='A' AND co.datahorafinal >= $1
      GROUP BY co.id, co.nome, co.datahorainicial, co.datahorafinal
      HAVING count(ic.id) > 0
      ORDER BY co.datahorainicial DESC, co.nome`, [desde]);
  return rows.map(r => ({ id: r.id, nome: r.nome, ini: r.ini, fim: r.fim, itens: Number(r.itens) || 0 }));
}

// Cadernos de oferta CRIADOS no mês (vigência INICIA no mês), com itens — p/ auto-incluir no indicador
// "Campanhas". Usa a data inicial da vigência (não o overlap) pra NÃO pegar tabelas permanentes/uso
// contínuo que começaram em meses anteriores. (Joe 2026-12-11)
async function cadernosVigentesMes(mes, ano) {
  if (!habilitado()) return [];
  const m = String(mes).padStart(2, '0');
  const ini = `${ano}-${m}-01`;
  const fim = `${ano}-${m}-${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;
  const rows = await erpQuery(`
      SELECT co.id::text id, co.nome
      FROM cadernooferta co JOIN itemcadernooferta ic ON ic.cadernoofertaid=co.id
      WHERE co.status='A' AND co.datahorainicial::date >= $1 AND co.datahorainicial::date <= $2
      GROUP BY co.id, co.nome
      ORDER BY co.datahorainicial DESC, co.nome`, [ini, fim]);
  return rows.map(r => ({ id: r.id, nome: r.nome }));
}

// Base de premiação de UM vendedor no mês (ao vivo do ERP):
//  - premiacao_liquido = Σ itemvenda.valortotal dos itens no plano "Premiação"
//    (comissão, definido por classificações) — é sobre isso que incide o 3/4/5%.
//  - uv_remuneracao = Σ (quantidade × bonificação) do plano "Unidades Vendidas".
async function premiacaoBaseVendedor(colabId, mes, ano) {
  const zero = { premiacao_liquido: 0, uv_remuneracao: 0 };
  const col = db.prepare('SELECT erp_pessoa_id FROM colaboradores WHERE id=?').get(colabId);
  const pessoa = col && col.erp_pessoa_id;
  if (!habilitado() || !pessoa) return zero;
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const r = await erpQuery(`
      WITH prem AS (
        SELECT COALESCE(SUM(iv.valortotal),0) liquido
        FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
          JOIN embalagem e ON e.id=iv.embalagemid
          JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
        WHERE cp.classificacaoid IN (SELECT classificacaoid FROM planoremuneracaoitem WHERE planoremuneracaoid=$1 AND classificacaoid IS NOT NULL)
          AND v.status='F' AND iv.status='F' AND u.pessoaid=$2
          AND v.datahorafechamento >= $3 AND v.datahorafechamento < $4
      ),
      uv AS (
        SELECT COALESCE(SUM(iv.quantidade*pbe.bonificacao),0) rem
        FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
          JOIN planoremuneracaoitem pbe ON pbe.embalagemid=iv.embalagemid AND pbe.planoremuneracaoid=$5 AND pbe.embalagemid IS NOT NULL
        WHERE v.status='F' AND iv.status='F' AND u.pessoaid=$2
          AND v.datahorafechamento >= $3 AND v.datahorafechamento < $4
      )
      SELECT (SELECT liquido FROM prem) liquido, (SELECT rem FROM uv) uv`,
      [PLANO_PREMIACAO, pessoa, ini, fim, PLANO_UV]);
    return { premiacao_liquido: Number(r[0].liquido) || 0, uv_remuneracao: Number(r[0].uv) || 0 };
  } catch (e) { console.error(`[ERP] falha em premiacaoBaseVendedor(${colabId}):`, e.message); return zero; }
}

// Base de premiação de TODOS os vendedores de uma loja (2 consultas). Vendedor por ITEM.
// Retorna { colaboradorId: { premiacao_liquido, uv_remuneracao } }.
async function premiacaoBaseVendedoresLoja(lojaId, mes, ano) {
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  const colabs = db.prepare('SELECT id, erp_pessoa_id FROM colaboradores WHERE loja_id=? AND erp_pessoa_id IS NOT NULL AND ativo=1').all(lojaId);
  const porPessoa = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.id]));
  const out = {}; colabs.forEach(c => { out[c.id] = { premiacao_liquido: 0, uv_remuneracao: 0 }; });
  if (!habilitado() || !uni || !colabs.length) return out;
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const pessoas = colabs.map(c => Number(c.erp_pessoa_id));
    const seller = 'LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)';
    // Líquido do plano Premiação por vendedor
    const prem = await erpQuery(`
      SELECT u.pessoaid, COALESCE(SUM(iv.valortotal),0) liquido
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid ${seller}
        JOIN embalagem e ON e.id=iv.embalagemid JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
      WHERE cp.classificacaoid IN (SELECT classificacaoid FROM planoremuneracaocomissaoclassificacao WHERE planoremuneracaoid=$1)
        AND v.status='F' AND iv.status='F' AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
        AND u.pessoaid = ANY($4::bigint[])
      GROUP BY u.pessoaid`, [PLANO_PREMIACAO, ini, fim, pessoas]);
    for (const r of prem) { const id = porPessoa.get(Number(r.pessoaid)); if (id) out[id].premiacao_liquido = Number(r.liquido) || 0; }
    // Remuneração do plano Unidades Vendidas por vendedor
    const uvq = await erpQuery(`
      SELECT u.pessoaid, COALESCE(SUM(iv.quantidade*pbe.bonificacao),0) rem
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid ${seller}
        JOIN planoremuneracaoitem pbe ON pbe.embalagemid=iv.embalagemid AND pbe.planoremuneracaoid=$1 AND pbe.embalagemid IS NOT NULL
      WHERE v.status='F' AND iv.status='F' AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
        AND u.pessoaid = ANY($4::bigint[])
      GROUP BY u.pessoaid`, [PLANO_UV, ini, fim, pessoas]);
    for (const r of uvq) { const id = porPessoa.get(Number(r.pessoaid)); if (id) out[id].uv_remuneracao = Number(r.rem) || 0; }
    return out;
  } catch (e) { console.error(`[ERP] falha em premiacaoBaseVendedoresLoja(${lojaId}):`, e.message); return out; }
}

module.exports = {
  indicadoresLojaMes, indicadoresVendedoresLojaMes, cmvVendedoresLojaMes,
  prewarmIndicadoresVendedores, indicadorVendedorSync, pbmDeixouSync, pbmPerdoadosSync, pbmAderenciaAjustadaSync, pbmItensNaoPassados, itensIndicador, INDICADORES_ERP,
  listarCadernosOferta, cadernosVigentesMes, cadernosSelecionados, premiacaoBaseVendedor, premiacaoBaseVendedoresLoja,
};

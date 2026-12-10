// lib/vendasErp.js — Fonte de vendas AO VIVO a partir do ERP (Postgres A7/Trier).
// Traduz os IDs do Mutti (loja/colaborador) para os do ERP (unidadenegocio/pessoa),
// aplica as regras validadas (status F/D por datahorafechamento) e devolve os totais.
//
// - Cache em memória com TTL (ERP_CACHE_TTL) evita marteladas no ERP a cada tela.
// - Fallback: se o ERP estiver indisponível/desligado, cai para a tabela local
//   `vendas` (lançamentos manuais), para o sistema nunca ficar sem número.
const db = require('../db/connection');
const { erpQuery, habilitado } = require('../db/erp');

const TTL = parseInt(process.env.ERP_CACHE_TTL || '120', 10) * 1000;
const cache = new Map(); // chave -> { exp, val }

function getCache(k) {
  const e = cache.get(k);
  if (e && e.exp > Date.now()) return e.val;
  if (e) cache.delete(k);
  return undefined;
}
function setCache(k, val) {
  if (TTL > 0) cache.set(k, { exp: Date.now() + TTL, val });
  return val;
}
function pad2(n) { return String(n).padStart(2, '0'); }
// Intervalo [início, fimExclusivo) do mês, em texto 'YYYY-MM-DD'.
function faixaMes(mes, ano) {
  const ini = `${ano}-${pad2(mes)}-01`;
  const pm = mes === 12 ? 1 : mes + 1;
  const pa = mes === 12 ? ano + 1 : ano;
  const fim = `${pa}-${pad2(pm)}-01`;
  return [ini, fim];
}

// ── Fallbacks locais (tabela `vendas` do SQLite) ─────────────────────────────
function localLoja(lojaId, mes, ano) {
  return db.prepare(`SELECT COALESCE(SUM(valor),0) t FROM vendas
    WHERE loja_id=? AND CAST(strftime('%m',data_venda) AS INTEGER)=? AND CAST(strftime('%Y',data_venda) AS INTEGER)=?`
  ).get(lojaId, mes, ano).t;
}
function localColab(colabId, mes, ano) {
  return db.prepare(`SELECT COALESCE(SUM(valor),0) t FROM vendas
    WHERE colaborador_id=? AND CAST(strftime('%m',data_venda) AS INTEGER)=? AND CAST(strftime('%Y',data_venda) AS INTEGER)=?`
  ).get(colabId, mes, ano).t;
}

// ── Total de vendas de uma LOJA no mês (faturamento status F/D) ──────────────
async function totalLojaMes(lojaId, mes, ano) {
  const k = `loja:${lojaId}:${mes}:${ano}`;
  const c = getCache(k); if (c !== undefined) return c;

  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!habilitado() || !uni) return setCache(k, localLoja(lojaId, mes, ano));

  try {
    const [ini, fim] = faixaMes(mes, ano);
    const r = await erpQuery(
      `SELECT COALESCE(SUM(v.valortotal),0) t FROM venda v
       WHERE v.unidadenegocioid=$1 AND v.status IN ('F','D')
         AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3`,
      [uni, ini, fim]
    );
    return setCache(k, Number(r[0].t) || 0);
  } catch (e) {
    console.error(`[ERP] falha em totalLojaMes(${lojaId}); usando local:`, e.message);
    return localLoja(lojaId, mes, ano);
  }
}

// ── Total de vendas de um COLABORADOR no mês (por pessoa do ERP) ─────────────
async function totalVendedorMes(colabId, mes, ano) {
  const k = `colab:${colabId}:${mes}:${ano}`;
  const c = getCache(k); if (c !== undefined) return c;

  const col = db.prepare('SELECT erp_pessoa_id FROM colaboradores WHERE id=?').get(colabId);
  const pessoa = col && col.erp_pessoa_id;
  if (!habilitado() || !pessoa) return setCache(k, localColab(colabId, mes, ano));

  try {
    const [ini, fim] = faixaMes(mes, ano);
    const r = await erpQuery(
      `SELECT COALESCE(SUM(v.valortotal),0) t FROM venda v
       LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(o.usuarioid,v.usuarioid)
       WHERE u.pessoaid=$1 AND v.status IN ('F','D')
         AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3`,
      [pessoa, ini, fim]
    );
    return setCache(k, Number(r[0].t) || 0);
  } catch (e) {
    console.error(`[ERP] falha em totalVendedorMes(${colabId}); usando local:`, e.message);
    return localColab(colabId, mes, ano);
  }
}

// ── Total de vendas de um COLABORADOR num DIA (ymd 'YYYY-MM-DD') ─────────────
// Para o "destino do dia" do portal: quanto a pessoa já vendeu hoje.
function localColabDia(colabId, ymd) {
  return db.prepare(`SELECT COALESCE(SUM(valor),0) t FROM vendas
    WHERE colaborador_id=? AND date(data_venda)=?`).get(colabId, ymd).t;
}
async function totalVendedorDia(colabId, ymd) {
  const k = `colabdia:${colabId}:${ymd}`;
  const c = getCache(k); if (c !== undefined) return c;

  const col = db.prepare('SELECT erp_pessoa_id FROM colaboradores WHERE id=?').get(colabId);
  const pessoa = col && col.erp_pessoa_id;
  if (!habilitado() || !pessoa) return setCache(k, localColabDia(colabId, ymd));

  try {
    const r = await erpQuery(
      `SELECT COALESCE(SUM(v.valortotal),0) t FROM venda v
       LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(o.usuarioid,v.usuarioid)
       WHERE u.pessoaid=$1 AND v.status IN ('F','D')
         AND v.datahorafechamento >= $2::date AND v.datahorafechamento < ($2::date + interval '1 day')`,
      [pessoa, ymd]
    );
    return setCache(k, Number(r[0].t) || 0);
  } catch (e) {
    console.error(`[ERP] falha em totalVendedorDia(${colabId}); usando local:`, e.message);
    return localColabDia(colabId, ymd);
  }
}

// ── Mapa colaboradorId -> total no mês, para TODOS os vendedores de uma loja ──
// (1 só consulta ao ERP; usado no ranking/metas para não fazer N round-trips)
async function mapaVendedoresLojaMes(lojaId, mes, ano) {
  const k = `mapa:${lojaId}:${mes}:${ano}`;
  const c = getCache(k); if (c !== undefined) return c;

  const colabs = db.prepare(
    'SELECT id, erp_pessoa_id FROM colaboradores WHERE loja_id=? AND erp_pessoa_id IS NOT NULL'
  ).all(lojaId);
  const porPessoa = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.id]));
  const out = {};
  if (!habilitado() || !colabs.length) return setCache(k, out);

  try {
    const [ini, fim] = faixaMes(mes, ano);
    const pessoas = colabs.map(c => Number(c.erp_pessoa_id));
    const r = await erpQuery(
      `SELECT u.pessoaid, COALESCE(SUM(v.valortotal),0) t FROM venda v
       LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(o.usuarioid,v.usuarioid)
       WHERE u.pessoaid = ANY($1::bigint[]) AND v.status IN ('F','D')
         AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
       GROUP BY u.pessoaid`,
      [pessoas, ini, fim]
    );
    for (const row of r) {
      const id = porPessoa.get(Number(row.pessoaid));
      if (id) out[id] = Number(row.t) || 0;
    }
    return setCache(k, out);
  } catch (e) {
    console.error(`[ERP] falha em mapaVendedoresLojaMes(${lojaId}); usando local:`, e.message);
    for (const c of colabs) out[c.id] = localColab(c.id, mes, ano);
    return out;
  }
}

// ── TODOS os vendedores que realizaram venda na loja no mês (ERP, sem filtro de
//    função nem de vínculo). Retorna [{pessoaid, nome, vendido}]. Traz toda venda. ──
async function vendedoresRealizadosLoja(lojaId, mes, ano) {
  const k = `realizados:${lojaId}:${mes}:${ano}`;
  const c = getCache(k); if (c !== undefined) return c;
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!habilitado() || !uni) return setCache(k, []);
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const r = await erpQuery(
      `SELECT u.pessoaid, COALESCE(pe.nome, 'Operador ' || u.id) nome, COALESCE(SUM(v.valortotal),0) t
       FROM venda v LEFT JOIN orcamento o ON o.id=v.orcamentoid
       JOIN usuario u ON u.id=COALESCE(o.usuarioid, v.usuarioid)
       LEFT JOIN pessoa pe ON pe.id=u.pessoaid
       WHERE v.unidadenegocioid=$1 AND v.status IN ('F','D')
         AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
       GROUP BY u.pessoaid, pe.nome, u.id
       HAVING COALESCE(SUM(v.valortotal),0) > 0
       ORDER BY t DESC`,
      [uni, ini, fim]
    );
    return setCache(k, r.map(x => ({ pessoaid: x.pessoaid == null ? null : Number(x.pessoaid), nome: x.nome, vendido: Number(x.t) || 0 })));
  } catch (e) {
    console.error(`[ERP] falha em vendedoresRealizadosLoja(${lojaId}):`, e.message);
    return [];
  }
}

// ── Pré-aquecimento + acessores SÍNCRONOS ────────────────────────────────────
// A app é síncrona (better-sqlite3) e o ERP é assíncrono (pg). Para não reescrever
// toda a cadeia de cálculo, a ROTA chama `await prewarmLoja(...)` (async, popula o
// cache) e os helpers de cálculo usam os acessores *Sync (leem o cache; se vazio,
// caem para a tabela local). Assim a leitura fica "ao vivo" sem espalhar async.
async function prewarmLoja(lojaId, mes, ano) {
  const tasks = [
    totalLojaMes(lojaId, mes, ano),
    mapaVendedoresLojaMes(lojaId, mes, ano),
    vendedoresRealizadosLoja(lojaId, mes, ano),
  ];
  // Matriz vendedor×grupo (consulta mais cara) só quando a loja tem perfumista.
  let temPerf = false;
  try { temPerf = !!db.prepare('SELECT 1 FROM colaboradores WHERE loja_id=? AND perfumista=1 AND ativo=1 LIMIT 1').get(lojaId); } catch { temPerf = false; }
  if (temPerf) tasks.push(mapaGruposVendedoresLojaMes(lojaId, mes, ano));
  await Promise.all(tasks);
}
function vendedoresRealizadosLojaSync(lojaId, mes, ano) {
  const v = getCache(`realizados:${lojaId}:${mes}:${ano}`);
  return v !== undefined ? v : [];
}

function totalLojaMesSync(lojaId, mes, ano) {
  const v = getCache(`loja:${lojaId}:${mes}:${ano}`);
  return v !== undefined ? v : localLoja(lojaId, mes, ano);
}

function totalVendedorMesSync(colabId, mes, ano) {
  const direto = getCache(`colab:${colabId}:${mes}:${ano}`);
  if (direto !== undefined) return direto;
  const col = db.prepare('SELECT loja_id FROM colaboradores WHERE id=?').get(colabId);
  if (col) {
    const mapa = getCache(`mapa:${col.loja_id}:${mes}:${ano}`);
    if (mapa !== undefined) return mapa[colabId] || 0;
  }
  return localColab(colabId, mes, ano);
}

function mapaVendedoresLojaMesSync(lojaId, mes, ano) {
  const m = getCache(`mapa:${lojaId}:${mes}:${ano}`);
  if (m !== undefined) return m;
  const colabs = db.prepare('SELECT id FROM colaboradores WHERE loja_id=? AND ativo=1').all(lojaId);
  const out = {}; for (const c of colabs) out[c.id] = localColab(c.id, mes, ano);
  return out;
}

// ── Detalhe de vendas do mês (por dia + vendedor), para relatórios/exportação ──
// lojaIds = array de IDs de loja do Mutti (ou null = todas as mapeadas da empresa).
// Retorna [{data, loja, vendedor, valor}]. Fallback: tabela local.
async function detalheVendasMes(lojaIds, mes, ano) {
  let lojasQ = 'SELECT id, nome, erp_unidadenegocio_id FROM lojas WHERE erp_unidadenegocio_id IS NOT NULL';
  const args = [];
  if (Array.isArray(lojaIds) && lojaIds.length) {
    lojasQ += ` AND id IN (${lojaIds.map(() => '?').join(',')})`;
    args.push(...lojaIds);
  }
  const lojas = db.prepare(lojasQ).all(...args);
  const unis = lojas.map(l => Number(l.erp_unidadenegocio_id));

  if (habilitado() && unis.length) {
    try {
      const [ini, fim] = faixaMes(mes, ano);
      const r = await erpQuery(
        `SELECT to_char(v.datahorafechamento,'YYYY-MM-DD') AS data,
                un.nome AS loja, COALESCE(pe.nome,'(sem vendedor)') AS vendedor,
                SUM(v.valortotal) AS valor
         FROM venda v
         JOIN unidadenegocio un ON un.id = v.unidadenegocioid
         LEFT JOIN orcamento o ON o.id=v.orcamentoid LEFT JOIN usuario u ON u.id = COALESCE(o.usuarioid,v.usuarioid)
         LEFT JOIN pessoa pe ON pe.id = u.pessoaid
         WHERE v.status IN ('F','D') AND v.datahorafechamento >= $1 AND v.datahorafechamento < $2
           AND v.unidadenegocioid = ANY($3::bigint[])
         GROUP BY 1,2,3 ORDER BY 1,2,3`,
        [ini, fim, unis]
      );
      return r.map(x => ({ data_venda: x.data, loja: x.loja, vendedor: x.vendedor, valor: Number(x.valor) || 0 }));
    } catch (e) {
      console.error('[ERP] falha em detalheVendasMes; usando local:', e.message);
    }
  }
  // Fallback local
  let q = `SELECT v.data_venda, l.nome loja, c.nome vendedor, v.valor
    FROM vendas v JOIN lojas l ON l.id=v.loja_id JOIN colaboradores c ON c.id=v.colaborador_id
    WHERE CAST(strftime('%m',v.data_venda) AS INTEGER)=? AND CAST(strftime('%Y',v.data_venda) AS INTEGER)=?`;
  const p = [mes, ano];
  if (Array.isArray(lojaIds) && lojaIds.length) { q += ` AND v.loja_id IN (${lojaIds.map(() => '?').join(',')})`; p.push(...lojaIds); }
  return db.prepare(q + ' ORDER BY v.data_venda').all(...p).map(x => ({ data_venda: x.data_venda, loja: x.loja, vendedor: x.vendedor, valor: Number(x.valor) || 0 }));
}

// ── Série mensal de vendas de uma loja (para análise/sugestão de meta) ────────
// Retorna os `nMeses` meses ANTERIORES a (anoAte/mesAte), exclusivo desse mês.
// [{ano, mes, total}] em ordem cronológica. Fallback: tabela local.
async function serieMensalLoja(lojaId, mesAte, anoAte, nMeses = 13) {
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  // início = nMeses antes do mês alvo; fim = 1º dia do mês alvo (exclui o alvo, que pode estar aberto)
  const fim = faixaMes(mesAte, anoAte)[0];
  let mi = mesAte - nMeses, ai = anoAte;
  while (mi <= 0) { mi += 12; ai -= 1; }
  const ini = faixaMes(mi, ai)[0];

  if (habilitado() && uni) {
    try {
      const rows = await erpQuery(
        `SELECT extract(year from v.datahorafechamento)::int ano,
                extract(month from v.datahorafechamento)::int mes,
                SUM(v.valortotal) total
         FROM venda v
         WHERE v.unidadenegocioid=$1 AND v.status IN ('F','D')
           AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
         GROUP BY 1,2 ORDER BY 1,2`,
        [uni, ini, fim]
      );
      return rows.map(r => ({ ano: Number(r.ano), mes: Number(r.mes), total: Number(r.total) || 0 }));
    } catch (e) {
      console.error(`[ERP] falha em serieMensalLoja(${lojaId}); usando local:`, e.message);
    }
  }
  const rows = db.prepare(
    `SELECT CAST(strftime('%Y',data_venda) AS INTEGER) ano, CAST(strftime('%m',data_venda) AS INTEGER) mes, SUM(valor) total
     FROM vendas WHERE loja_id=? AND data_venda >= ? AND data_venda < ? GROUP BY 1,2 ORDER BY 1,2`
  ).all(lojaId, ini, fim);
  return rows.map(r => ({ ano: r.ano, mes: r.mes, total: Number(r.total) || 0 }));
}

// Série mensal por VENDEDOR de uma loja (para sugerir meta individual).
// Retorna { colaboradorId: [{ano, mes, total}] } cronológico. 1 só consulta ao ERP.
async function serieMensalVendedoresLoja(lojaId, mesAte, anoAte, nMeses = 6) {
  const colabs = db.prepare(
    'SELECT id, erp_pessoa_id FROM colaboradores WHERE loja_id=? AND erp_pessoa_id IS NOT NULL AND ativo=1'
  ).all(lojaId);
  const porPessoa = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.id]));
  const out = {}; colabs.forEach(c => { out[c.id] = []; });
  if (!colabs.length) return out;

  const fim = faixaMes(mesAte, anoAte)[0];
  let mi = mesAte - nMeses, ai = anoAte;
  while (mi <= 0) { mi += 12; ai -= 1; }
  const ini = faixaMes(mi, ai)[0];

  if (habilitado()) {
    try {
      const pessoas = colabs.map(c => Number(c.erp_pessoa_id));
      const rows = await erpQuery(
        `SELECT u.pessoaid,
                extract(year from v.datahorafechamento)::int ano,
                extract(month from v.datahorafechamento)::int mes,
                SUM(v.valortotal) total
         FROM venda v LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(o.usuarioid,v.usuarioid)
         WHERE u.pessoaid = ANY($1::bigint[]) AND v.status IN ('F','D')
           AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
         GROUP BY 1,2,3 ORDER BY 2,3`,
        [pessoas, ini, fim]
      );
      for (const r of rows) {
        const id = porPessoa.get(Number(r.pessoaid));
        if (id) out[id].push({ ano: Number(r.ano), mes: Number(r.mes), total: Number(r.total) || 0 });
      }
      return out;
    } catch (e) {
      console.error(`[ERP] falha em serieMensalVendedoresLoja(${lojaId}):`, e.message);
    }
  }
  return out;
}

// Média mensal de vendas POR GRUPO de produto (últimos nMeses fechados) de uma loja.
// Retorna { generico, similar, perfumaria, varejo, conveniencia, propagado, vitaminas }.
const CLASSIF_GRUPO = {
  'GENERICO': 'generico', 'SIMILAR': 'similar', 'PERFUMARIA': 'perfumaria',
  'VAREJO': 'varejo', 'CONVENIENCIA': 'conveniencia', 'PROPAGADO': 'propagado',
  'SUPLEMENTO ALIMENTAR': 'vitaminas',
};
async function mediaGruposLoja(lojaId, mesAte, anoAte, nMeses = 3) {
  const zero = { generico: 0, similar: 0, perfumaria: 0, varejo: 0, conveniencia: 0, propagado: 0, vitaminas: 0 };
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  // vitaminas_un = média de UNIDADES/mês (a premiação de vitaminas é por unidade, não por R$).
  if (!habilitado() || !uni) return { ...zero, vitaminas_un: 0 };

  const fim = faixaMes(mesAte, anoAte)[0];
  let mi = mesAte - nMeses, ai = anoAte;
  while (mi <= 0) { mi += 12; ai -= 1; }
  const ini = faixaMes(mi, ai)[0];
  try {
    const rows = await erpQuery(
      `SELECT split_part(cl.caminho,' > ',2) cat,
              extract(year from v.datahorafechamento)::int ano,
              extract(month from v.datahorafechamento)::int mes,
              SUM(iv.valortotal) total,
              SUM(iv.quantidade) qtd
       FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
         JOIN embalagem e ON e.id=iv.embalagemid
         JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
         JOIN classificacao cl ON cl.id=cp.classificacaoid AND cl.caminho LIKE 'PRINCIPAL >%'
       WHERE v.status IN ('F','D') AND iv.status='F'
         AND v.unidadenegocioid=$1 AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
       GROUP BY 1,2,3`,
      [uni, ini, fim]
    );
    // soma por grupo (R$) + unidades de vitaminas; conta meses distintos com dados p/ tirar a média
    const soma = { ...zero };
    let somaUnVit = 0;
    const mesesSet = new Set();
    for (const r of rows) {
      const g = CLASSIF_GRUPO[r.cat];
      if (!g) continue;
      soma[g] += Number(r.total) || 0;
      if (g === 'vitaminas') somaUnVit += Number(r.qtd) || 0;
      mesesSet.add(`${r.ano}-${r.mes}`);
    }
    const nm = Math.max(1, mesesSet.size);
    const out = {};
    for (const k of Object.keys(zero)) out[k] = Math.round((soma[k] / nm) / 100) * 100; // média/mês arred. centena
    out.vitaminas_un = Math.round(somaUnVit / nm); // média de UNIDADES/mês (sem arredondar p/ centena)
    return out;
  } catch (e) {
    console.error(`[ERP] falha em mediaGruposLoja(${lojaId}):`, e.message);
    return { ...zero, vitaminas_un: 0 };
  }
}

// Vendas da LOJA no mês, quebradas por GRUPO de produto (visão inicial do gerente).
async function vendasGruposLojaMes(lojaId, mes, ano) {
  const zero = { generico: 0, similar: 0, perfumaria: 0, varejo: 0, conveniencia: 0, propagado: 0, vitaminas: 0, outros: 0, total: 0 };
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!habilitado() || !uni) return zero;
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const rows = await erpQuery(`
      SELECT split_part(cl.caminho,' > ',2) cat, SUM(iv.valortotal) total
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        JOIN embalagem e ON e.id=iv.embalagemid
        JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
        JOIN classificacao cl ON cl.id=cp.classificacaoid AND cl.caminho LIKE 'PRINCIPAL >%'
      WHERE v.status='F' AND iv.status='F' AND v.unidadenegocioid=$1
        AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
      GROUP BY 1`, [uni, ini, fim]);
    const out = { ...zero };
    for (const r of rows) {
      const g = CLASSIF_GRUPO[r.cat]; const val = Number(r.total) || 0;
      if (g) out[g] += val; else out.outros += val;
      out.total += val;
    }
    return out;
  } catch (e) {
    console.error(`[ERP] falha em vendasGruposLojaMes(${lojaId}):`, e.message);
    return zero;
  }
}

// Vendas de UM vendedor no mês, quebradas por GRUPO de produto (para o gerente ver ao clicar).
// Retorna { generico, similar, perfumaria, varejo, conveniencia, propagado, vitaminas, outros, total }.
async function vendasGruposVendedor(colabId, mes, ano) {
  const zero = { generico: 0, similar: 0, perfumaria: 0, varejo: 0, conveniencia: 0, propagado: 0, vitaminas: 0, outros: 0, total: 0 };
  const col = db.prepare('SELECT erp_pessoa_id FROM colaboradores WHERE id=?').get(colabId);
  const pessoa = col && col.erp_pessoa_id;
  if (!habilitado() || !pessoa) return zero;
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const rows = await erpQuery(`
      SELECT split_part(cl.caminho,' > ',2) cat, SUM(iv.valortotal) total
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid
        LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        JOIN embalagem e ON e.id=iv.embalagemid
        JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
        JOIN classificacao cl ON cl.id=cp.classificacaoid AND cl.caminho LIKE 'PRINCIPAL >%'
      WHERE v.status='F' AND iv.status='F' AND u.pessoaid=$1
        AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
      GROUP BY 1`, [pessoa, ini, fim]);
    const out = { ...zero };
    for (const r of rows) {
      const g = CLASSIF_GRUPO[r.cat];
      const val = Number(r.total) || 0;
      if (g) out[g] += val; else out.outros += val;
      out.total += val;
    }
    return out;
  } catch (e) {
    console.error(`[ERP] falha em vendasGruposVendedor(${colabId}):`, e.message);
    return zero;
  }
}

// ── Venda por VENDEDOR × GRUPO de produto de uma loja no mês (1 consulta) ─────
// Base da premiação da PERFUMISTA: venda dela nos grupos de foco (os grupos_sel da
// meta dela). Usa as MESMAS 7 chaves de grupo de `vendasGruposVendedor`/metas
// (CLASSIF_GRUPO), p/ casar com grupos_sel. Versão em LOTE (1 consulta p/ a loja toda)
// + acessor SÍNCRONO (fotoVendedor é síncrona) — prewarm só quando a loja tem perfumista.
// Retorna { colabId: { total, grupos: { generico,...,vitaminas } } }.
async function mapaGruposVendedoresLojaMes(lojaId, mes, ano) {
  const k = `gruposvend:${lojaId}:${mes}:${ano}`;
  const c = getCache(k); if (c !== undefined) return c;

  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  const colabs = db.prepare('SELECT id, erp_pessoa_id FROM colaboradores WHERE loja_id=? AND erp_pessoa_id IS NOT NULL').all(lojaId);
  const porPessoa = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.id]));
  const out = {};
  if (!habilitado() || !uni) return setCache(k, out);

  try {
    const [ini, fim] = faixaMes(mes, ano);
    const rows = await erpQuery(`
      SELECT u.pessoaid, split_part(cl.caminho,' > ',2) cat, SUM(iv.valortotal) venda
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid
        LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        JOIN embalagem e ON e.id=iv.embalagemid
        JOIN classificacaoproduto cp ON cp.produtoid=e.produtoid
        JOIN classificacao cl ON cl.id=cp.classificacaoid AND cl.caminho LIKE 'PRINCIPAL >%'
      WHERE v.status IN ('F','D') AND iv.status='F' AND v.unidadenegocioid=$1
        AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3
      GROUP BY 1,2`, [uni, ini, fim]);
    for (const r of rows) {
      const id = porPessoa.get(Number(r.pessoaid));
      if (!id) continue;
      const g = CLASSIF_GRUPO[r.cat]; // chave lowercase dos 7 grupos (ou undefined → ignora)
      if (!g) continue;
      const venda = Number(r.venda) || 0;
      if (!out[id]) out[id] = { total: 0, grupos: {} };
      out[id].grupos[g] = (out[id].grupos[g] || 0) + venda;
      out[id].total += venda;
    }
    return setCache(k, out);
  } catch (e) {
    console.error(`[ERP] falha em mapaGruposVendedoresLojaMes(${lojaId}):`, e.message);
    return setCache(k, out);
  }
}
function mapaGruposVendedoresLojaMesSync(lojaId, mes, ano) {
  const v = getCache(`gruposvend:${lojaId}:${mes}:${ano}`);
  return v !== undefined ? v : {};
}

// Unidades vendidas dos itens dos CADERNOS DE OFERTA informados, numa loja, no mês.
// Base da "meta de campanha por cadernos" (Joe 2026-12-05): a loja precisa vender X unidades.
async function unidadesCadernosLojaMes(lojaId, cadernoIds, mes, ano) {
  const ids = (cadernoIds || []).map(Number).filter(Boolean);
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!habilitado() || !uni || !ids.length) return 0;
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const r = await erpQuery(`
      SELECT COALESCE(SUM(iv.quantidade),0) un
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
      WHERE iv.embalagemid IN (SELECT DISTINCT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($1::bigint[]))
        AND v.status='F' AND iv.status='F' AND v.unidadenegocioid=$2
        AND v.datahorafechamento >= $3 AND v.datahorafechamento < $4`, [ids, uni, ini, fim]);
    return Number(r[0] && r[0].un) || 0;
  } catch (e) {
    console.error(`[ERP] falha em unidadesCadernosLojaMes(${lojaId}):`, e.message);
    return 0;
  }
}

// Unidades vendidas dos itens dos cadernos informados por UM vendedor, no mês.
async function unidadesCadernosVendedor(colabId, cadernoIds, mes, ano) {
  const ids = (cadernoIds || []).map(Number).filter(Boolean);
  const col = db.prepare('SELECT erp_pessoa_id FROM colaboradores WHERE id=?').get(colabId);
  const pessoa = col && col.erp_pessoa_id;
  if (!habilitado() || !pessoa || !ids.length) return 0;
  try {
    const [ini, fim] = faixaMes(mes, ano);
    const r = await erpQuery(`
      SELECT COALESCE(SUM(iv.quantidade),0) un
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid
        LEFT JOIN orcamento o ON o.id=v.orcamentoid JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
      WHERE iv.embalagemid IN (SELECT DISTINCT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($1::bigint[]))
        AND v.status='F' AND iv.status='F' AND u.pessoaid=$2
        AND v.datahorafechamento >= $3 AND v.datahorafechamento < $4`, [ids, pessoa, ini, fim]);
    return Number(r[0] && r[0].un) || 0;
  } catch (e) {
    console.error(`[ERP] falha em unidadesCadernosVendedor(${colabId}):`, e.message);
    return 0;
  }
}

// Venda (R$ + unidades) POR CADERNO de oferta, num conjunto de lojas (unis do ERP) e período
// livre [desde, ate] (ambos inclusivos). Para o menu SUPERVISÃO (Joe 2026-12-08): acompanhar o
// giro de cada caderno curado pelo supervisor. Dedupe embalagem DENTRO de cada caderno
// (itemcadernooferta pode repetir a mesma embalagem), mas um item que esteja em 2 cadernos
// selecionados conta nos dois (atribuição por caderno — correto p/ a visão por caderno).
async function vendaPorCadernoLojas(unis, cadernoIds, desde, ate) {
  const ids = (cadernoIds || []).map(Number).filter(Boolean);
  const us = (unis || []).map(Number).filter(Boolean);
  if (!habilitado() || !us.length || !ids.length) return [];
  const rows = await erpQuery(`
    SELECT ic.cadernoofertaid cid, co.nome nome,
           COALESCE(SUM(iv.quantidade),0) un, COALESCE(SUM(iv.valortotal),0) rs
    FROM itemvenda iv
      JOIN venda v ON v.id=iv.vendaid
      JOIN (SELECT DISTINCT cadernoofertaid, embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($1::bigint[])) ic
        ON ic.embalagemid = iv.embalagemid
      JOIN cadernooferta co ON co.id = ic.cadernoofertaid
    WHERE v.status IN ('F','D') AND iv.status='F'
      AND v.unidadenegocioid = ANY($2::int[])
      AND v.datahorafechamento >= $3::date AND v.datahorafechamento < ($4::date + interval '1 day')
    GROUP BY 1,2
    ORDER BY rs DESC`, [ids, us, desde, ate]);
  return rows.map(r => ({ caderno_id: String(r.cid), nome: r.nome, unidades: Number(r.un) || 0, valor: Number(r.rs) || 0 }));
}

// Detalhe de 1 caderno: quebra a venda por LOJA, VENDEDOR e CAIXA (unidades + R$).
// Uma varredura só no itemvenda (GROUPING SETS); nomes de vendedor/caixa vêm do ERP em lote,
// e o nome da loja do próprio app. Usado pelo drill-down da aba Cadernos (Joe 2026-12-10).
async function vendaCadernoDetalhe(unis, cadernoIds, desde, ate) {
  const vazio = { porLoja: [], porVendedor: [], porCaixa: [] };
  const ids = (cadernoIds || []).map(Number).filter(Boolean);
  const us = (unis || []).map(Number).filter(Boolean);
  if (!habilitado() || !us.length || !ids.length) return vazio;
  const rows = await erpQuery(`
    SELECT GROUPING(v.unidadenegocioid) gl, GROUPING(v.usuarioid) gv, GROUPING(v.caixaid) gc,
           v.unidadenegocioid loja, v.usuarioid vend, v.caixaid caixa,
           COALESCE(SUM(iv.quantidade),0) un, COALESCE(SUM(iv.valortotal),0) rs
    FROM itemvenda iv
      JOIN venda v ON v.id=iv.vendaid
      JOIN (SELECT DISTINCT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($1::bigint[])) ic
        ON ic.embalagemid = iv.embalagemid
    WHERE v.status IN ('F','D') AND iv.status='F'
      AND v.unidadenegocioid = ANY($2::int[])
      AND v.datahorafechamento >= $3::date AND v.datahorafechamento < ($4::date + interval '1 day')
    GROUP BY GROUPING SETS ((v.unidadenegocioid),(v.usuarioid),(v.caixaid))`, [ids, us, desde, ate]);
  const porLoja = [], vRaw = [], cRaw = [];
  for (const r of rows) {
    const un = Number(r.un) || 0, rs = Number(r.rs) || 0;
    if (Number(r.gl) === 0) porLoja.push({ id: String(r.loja), unidades: un, valor: rs });
    else if (Number(r.gv) === 0) vRaw.push({ id: r.vend == null ? null : String(r.vend), unidades: un, valor: rs });
    else if (Number(r.gc) === 0) cRaw.push({ id: r.caixa == null ? null : String(r.caixa), unidades: un, valor: rs });
  }
  const nomeLoja = new Map(db.prepare('SELECT erp_unidadenegocio_id uid, nome FROM lojas').all().map(l => [String(l.uid), l.nome]));
  let nomeVend = new Map(), nomeCaixa = new Map();
  const vendIds = vRaw.map(x => x.id).filter(Boolean).map(Number);
  const caixaIds = cRaw.map(x => x.id).filter(Boolean).map(Number);
  if (vendIds.length) {
    const vr = await erpQuery('SELECT u.id, COALESCE(p.nome, u.apelido) nome FROM usuario u LEFT JOIN pessoa p ON p.id=u.pessoaid WHERE u.id = ANY($1::bigint[])', [vendIds]);
    nomeVend = new Map(vr.map(x => [String(x.id), String(x.nome || '').trim()]));
  }
  if (caixaIds.length) {
    const cr = await erpQuery('SELECT id, descricao, numero FROM caixa WHERE id = ANY($1::bigint[])', [caixaIds]);
    nomeCaixa = new Map(cr.map(x => [String(x.id), String(x.descricao || ('Caixa ' + x.numero) || '').trim()]));
  }
  const ord = a => a.sort((x, y) => y.valor - x.valor);
  return {
    porLoja: ord(porLoja.map(x => ({ rotulo: nomeLoja.get(x.id) || ('Loja ' + x.id), unidades: x.unidades, valor: x.valor }))),
    porVendedor: ord(vRaw.map(x => ({ rotulo: x.id ? (nomeVend.get(x.id) || ('Usuário ' + x.id)) : 'Sem vendedor', unidades: x.unidades, valor: x.valor }))),
    porCaixa: ord(cRaw.map(x => ({ rotulo: x.id ? (nomeCaixa.get(x.id) || ('Caixa ' + x.id)) : 'Sem caixa', unidades: x.unidades, valor: x.valor }))),
  };
}

// Total de vendas de uma loja num intervalo livre [deISO, ateISO] (inclusivo em ambos os dias).
async function totalLojaIntervalo(lojaId, deISO, ateISO) {
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=?').get(lojaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  // ateISO inclusivo -> soma < dia seguinte
  const [y, m, d] = ateISO.split('-').map(Number);
  const ate = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  if (habilitado() && uni) {
    try {
      const r = await erpQuery(
        `SELECT COALESCE(SUM(v.valortotal),0) t, COUNT(*) FILTER (WHERE v.status='F') n
         FROM venda v WHERE v.unidadenegocioid=$1 AND v.status IN ('F','D')
           AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3`,
        [uni, deISO, ate]
      );
      return { total: Number(r[0].t) || 0, clientes: Number(r[0].n) || 0 };
    } catch (e) {
      console.error(`[ERP] falha em totalLojaIntervalo(${lojaId}); usando local:`, e.message);
    }
  }
  const r = db.prepare(`SELECT COALESCE(SUM(valor),0) t FROM vendas WHERE loja_id=? AND data_venda >= ? AND data_venda < ?`).get(lojaId, deISO, ate);
  return { total: Number(r.t) || 0, clientes: 0 };
}

// ── Gamificação FASE 2 (fatia 2): apuração do RANKING de uma competição ──────
// Soma a venda (unidades e R$) que casa com o VÍNCULO da competição, no período livre,
// por vendedor e por loja. Vínculos: 'laboratorio'/'marca' → produto.fabricanteid;
// 'caderno' → itens dos cadernos (itemcadernooferta); 'livre' → toda a venda. 'fornecedor'
// ainda não suportado (o ERP não liga produto↔fornecedor de forma direta) → devolve aviso.
// Monta pódio por LOJA (escopo loja) ou único (escopo rede) p/ vendedor, e ranking de LOJAS
// p/ gerente (o gerente compete pela venda total da loja). Calcula o prêmio por modelo.
function _premioDe(modelo, cfg, pos, un, rs, cresc) {
  cfg = cfg || {};
  if (modelo === 'podio') { const p = (cfg.posicoes || []).find(x => Number(x.pos) === pos); return p ? Number(p.valor) || 0 : 0; }
  if (modelo === 'por_unidade') return (Number(cfg.valor) || 0) * un;
  if (modelo === 'meta_un_valor') return un >= (Number(cfg.un) || 0) && (Number(cfg.un) || 0) > 0 ? Number(cfg.valor) || 0 : 0;
  if (modelo === 'pct_valor') return (Number(cfg.pct) || 0) / 100 * rs;
  if (modelo === 'meta_rs_valor') return rs >= (Number(cfg.rs) || 0) && (Number(cfg.rs) || 0) > 0 ? Number(cfg.valor) || 0 : 0;
  // meta de CRESCIMENTO: cresceu >= X% (em relação ao período-base) → prêmio fixo
  if (modelo === 'meta_cresc_valor') return (cresc != null && Number(cfg.pct) > 0 && cresc >= Number(cfg.pct)) ? Number(cfg.valor) || 0 : 0;
  return 0;
}
function _rankear(itens, medida, modelo, cfg, minimo) {
  // 'crescimento' rankeia por % de crescimento (x.cresc); null (sem base p/ comparar) vai pro fim.
  const ehCresc = medida === 'crescimento';
  const val = x => ehCresc ? (x.cresc == null ? -Infinity : x.cresc) : (medida === 'valor' ? x.rs : x.un);
  const piso = Number(minimo) || 0; // crescimento: % mínimo p/ valer; demais: venda mínima na unidade
  const ord = [...itens].sort((a, b) => val(b) - val(a));
  return ord.map((x, i) => {
    const pos = i + 1;
    const qualificou = val(x) >= piso && (!ehCresc || x.cresc != null); // sem base → não qualifica no crescimento
    const premio = qualificou ? Math.round(_premioDe(modelo, cfg, pos, x.un, x.rs, x.cresc) * 100) / 100 : 0;
    // brinde (só no pódio): texto por colocação, além/no lugar do valor em R$
    const premio_brinde = (qualificou && modelo === 'podio') ? (((cfg.posicoes || []).find(p => Number(p.pos) === pos) || {}).brinde || '') : '';
    return { ...x, pos, premio, premio_brinde, qualificou };
  });
}
// Dias entre duas datas (ate é exclusivo: dia seguinte ao fim), mínimo 1.
function _dias(iniISO, ateExclISO) { return Math.max(1, Math.round((Date.parse(ateExclISO) - Date.parse(iniISO)) / 86400000)); }
// % de crescimento do período atual vs. base, NORMALIZADO por dia (períodos de tamanhos
// diferentes ficam justos: compara a média diária). base 0 → null (não dá p/ medir %).
function _crescPct(atual, base, diasAtual, diasBase) {
  const ra = (Number(atual) || 0) / Math.max(1, diasAtual);
  const rb = (Number(base) || 0) / Math.max(1, diasBase);
  if (rb <= 0) return null;
  return Math.round(((ra / rb) - 1) * 1000) / 10; // 1 casa
}
async function competicaoRanking(comp) {
  const ehCresc = comp.medida === 'crescimento';
  const out = { habilitado: habilitado(), medida: comp.medida, escopo: comp.escopo, publico: comp.publico, premio_modelo: comp.premio_modelo, premio_config: comp.premio_config || {}, min_para_valer: comp.min_para_valer != null ? Number(comp.min_para_valer) : null, base_ini: comp.base_ini || null, base_fim: comp.base_fim || null, vendedor: [], vendedor_loja: [], vendedor_rede: [], gerente: [], erro: null };
  const piso = comp.min_para_valer != null ? Number(comp.min_para_valer) : 0;
  // lojas em escopo
  const sel = Array.isArray(comp.lojas_sel) ? comp.lojas_sel : (comp.lojas_sel ? String(comp.lojas_sel).split(',').filter(Boolean) : []);
  let lojasQ = `SELECT id, nome, erp_unidadenegocio_id FROM lojas WHERE empresa_id=? AND erp_unidadenegocio_id IS NOT NULL`;
  const lojasP = [comp.empresa_id];
  if (sel.length) { lojasQ += ` AND id IN (${sel.map(() => '?').join(',')})`; lojasP.push(...sel); }
  const lojasRows = db.prepare(lojasQ).all(...lojasP);
  const uniToLoja = new Map(lojasRows.map(l => [Number(l.erp_unidadenegocio_id), l]));
  const unis = lojasRows.map(l => Number(l.erp_unidadenegocio_id));
  if (!out.habilitado || !unis.length || !comp.periodo_ini || !comp.periodo_fim) return out;
  if (comp.vinculo_tipo === 'fornecedor') { out.erro = 'Apuração por fornecedor ainda não disponível (o ERP não liga produto↔fornecedor diretamente). Use laboratório/marca ou caderno.'; return out; }
  if (ehCresc && (!comp.base_ini || !comp.base_fim)) { out.erro = 'Competição por crescimento precisa do período-base (retroativo) para comparar.'; return out; }

  // período inclusivo → < dia seguinte ao fim
  const exclusivo = fimISO => { const [yy, mm, dd] = String(fimISO).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(yy, mm - 1, dd + 1)).toISOString().slice(0, 10); };
  const ate = exclusivo(comp.periodo_fim);
  const ini = String(comp.periodo_ini).slice(0, 10);
  const diasComp = _dias(ini, ate);
  const baseIni = ehCresc ? String(comp.base_ini).slice(0, 10) : null;
  const baseAte = ehCresc ? exclusivo(comp.base_fim) : null;
  const diasBase = ehCresc ? _dias(baseIni, baseAte) : 1;

  // monta a cláusula do vínculo (refIds sempre em $4; params reconstruídos por período)
  const refIds = String(comp.vinculo_ref || '').split(',').map(Number).filter(Boolean);
  let joinProduto = '', where = '';
  if (comp.vinculo_tipo === 'laboratorio' || comp.vinculo_tipo === 'marca') {
    if (!refIds.length) { out.erro = 'Competição sem laboratório/marca selecionado.'; return out; }
    joinProduto = ' JOIN embalagem e ON e.id=iv.embalagemid JOIN produto pr ON pr.id=e.produtoid';
    where = ` AND pr.fabricanteid = ANY($4::bigint[])`;
  } else if (comp.vinculo_tipo === 'produto') {
    if (!refIds.length) { out.erro = 'Competição sem produto selecionado.'; return out; }
    joinProduto = ' JOIN embalagem e ON e.id=iv.embalagemid';
    where = ` AND e.produtoid = ANY($4::bigint[])`;
  } else if (comp.vinculo_tipo === 'grupo_remarcacao') {
    if (!refIds.length) { out.erro = 'Competição sem grupo de remarcação selecionado.'; return out; }
    joinProduto = ' JOIN embalagem e ON e.id=iv.embalagemid';
    where = ` AND e.gruporemarcacaoid = ANY($4::bigint[])`;
  } else if (comp.vinculo_tipo === 'caderno') {
    if (!refIds.length) { out.erro = 'Competição por caderno sem caderno selecionado.'; return out; }
    where = ` AND iv.embalagemid IN (SELECT DISTINCT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY($4::bigint[]))`;
  } // 'livre' → sem filtro de produto

  // Roda a venda por vendedor/loja num período qualquer (reusado p/ atual e p/ base).
  const rodar = iniP => ateP => erpQuery(`
      SELECT v.unidadenegocioid uni, u.pessoaid, pu.nome nome,
             COALESCE(SUM(iv.quantidade),0) un, COALESCE(SUM(iv.valortotal),0) rs
      FROM itemvenda iv JOIN venda v ON v.id=iv.vendaid
        LEFT JOIN itemorcamento io ON io.id=iv.itemorcamentoid
        LEFT JOIN orcamento o ON o.id=v.orcamentoid
        JOIN usuario u ON u.id=COALESCE(io.usuarioid,o.usuarioid,v.usuarioid)
        JOIN pessoa pu ON pu.id=u.pessoaid${joinProduto}
      WHERE v.status IN ('F','D') AND iv.status='F'
        AND v.unidadenegocioid = ANY($1::int[])
        AND v.datahorafechamento >= $2 AND v.datahorafechamento < $3${where}
      GROUP BY 1,2,3`, refIds.length ? [unis, iniP, ateP, refIds] : [unis, iniP, ateP]);

  try {
    const rows = await rodar(ini)(ate);
    // crescimento: venda do período-base por (loja, pessoa) e por loja (p/ gerente)
    const baseVend = new Map(); // `${uni}|${pessoaid}` -> {un, rs}  (p/ pódio por loja)
    const basePessoa = new Map(); // pessoaid -> {un, rs}            (p/ pódio rede)
    const baseLoja = new Map(); // uni -> {un, rs}                   (p/ ranking de lojas / gerente)
    if (ehCresc) {
      const bRows = await rodar(baseIni)(baseAte);
      for (const r of bRows) {
        const kv = `${Number(r.uni)}|${Number(r.pessoaid)}`;
        const av = baseVend.get(kv) || { un: 0, rs: 0 }; av.un += Number(r.un) || 0; av.rs += Number(r.rs) || 0; baseVend.set(kv, av);
        const ap = basePessoa.get(Number(r.pessoaid)) || { un: 0, rs: 0 }; ap.un += Number(r.un) || 0; ap.rs += Number(r.rs) || 0; basePessoa.set(Number(r.pessoaid), ap);
        const al = baseLoja.get(Number(r.uni)) || { un: 0, rs: 0 }; al.un += Number(r.un) || 0; al.rs += Number(r.rs) || 0; baseLoja.set(Number(r.uni), al);
      }
    }
    // crescimento é medido sobre a VENDA (R$): cresce quem vende mais R$ que no período-base
    // (média diária, p/ ser justo entre períodos de tamanhos diferentes). base = {un,rs}.
    const cresc = (atual, base) => ehCresc ? _crescPct(atual.rs, (base || {}).rs || 0, diasComp, diasBase) : undefined;

    // mapa erp_pessoa_id → colaborador (nome + id, preferido p/ exibição e p/ destacar "você")
    const colabs = db.prepare('SELECT id, erp_pessoa_id, nome FROM colaboradores WHERE empresa_id=? AND erp_pessoa_id IS NOT NULL').all(comp.empresa_id);
    const nomeColab = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.nome]));
    const idColab = new Map(colabs.map(c => [Number(c.erp_pessoa_id), c.id]));
    const nm = (pessoaid, fallback) => nomeColab.get(Number(pessoaid)) || fallback || 'Vendedor ' + pessoaid;
    const cid = pessoaid => idColab.get(Number(pessoaid)) || null;

    // gerente por loja (p/ rotular o ranking de lojas)
    const gerRows = db.prepare(`SELECT loja_id, nome FROM colaboradores WHERE empresa_id=? AND ativo=1 AND (premiacao_gestao='gerente' OR funcao_id IN (SELECT id FROM funcoes WHERE nome='Gerente'))`).all(comp.empresa_id);
    const gerDeLoja = new Map(); gerRows.forEach(g => { if (!gerDeLoja.has(g.loja_id)) gerDeLoja.set(g.loja_id, g.nome); });

    const wantVend = comp.publico === 'vendedor' || comp.publico === 'ambos';
    const wantGer = comp.publico === 'gerente' || comp.publico === 'ambos';

    if (wantVend) {
      // Sempre calcula AS DUAS visões (a página do vendedor alterna geral/minha loja; Joe 2026-12-05):
      //   vendedor_loja = pódio por loja · vendedor_rede = pódio único (rede).
      const porLoja = new Map(); // lojaId -> itens[]
      const porPessoa = new Map();
      for (const r of rows) {
        const loja = uniToLoja.get(Number(r.uni));
        const atual = { nome: nm(r.pessoaid, r.nome), colaborador_id: cid(r.pessoaid), un: Number(r.un) || 0, rs: Number(r.rs) || 0 };
        if (loja) {
          if (!porLoja.has(loja.id)) porLoja.set(loja.id, []);
          const b = baseVend.get(`${Number(r.uni)}|${Number(r.pessoaid)}`);
          porLoja.get(loja.id).push({ ...atual, cresc: cresc(atual, b), base_rs: ehCresc ? ((b || {}).rs || 0) : undefined });
        }
        const k = Number(r.pessoaid);
        if (!porPessoa.has(k)) porPessoa.set(k, { nome: atual.nome, colaborador_id: atual.colaborador_id, un: 0, rs: 0 });
        const o = porPessoa.get(k); o.un += atual.un; o.rs += atual.rs;
      }
      if (ehCresc) for (const [k, o] of porPessoa) { const b = basePessoa.get(k); o.cresc = cresc(o, b); o.base_rs = (b || {}).rs || 0; }
      out.vendedor_loja = lojasRows.filter(l => porLoja.has(l.id)).map(l => ({ loja_id: l.id, loja_nome: l.nome, itens: _rankear(porLoja.get(l.id), comp.medida, comp.premio_modelo, comp.premio_config, piso) }));
      out.vendedor_rede = _rankear([...porPessoa.values()], comp.medida, comp.premio_modelo, comp.premio_config, piso);
      out.vendedor = comp.escopo === 'loja' ? out.vendedor_loja : out.vendedor_rede; // back-compat (admin)
    }
    if (wantGer) {
      // ranking de LOJAS (gerente compete pela venda total da loja) — sempre rede
      const porLoja = new Map(); const uniDe = new Map();
      for (const r of rows) {
        const loja = uniToLoja.get(Number(r.uni)); if (!loja) continue;
        if (!porLoja.has(loja.id)) { porLoja.set(loja.id, { loja_id: loja.id, loja_nome: loja.nome, nome: gerDeLoja.get(loja.id) || loja.nome, un: 0, rs: 0 }); uniDe.set(loja.id, Number(r.uni)); }
        const o = porLoja.get(loja.id); o.un += Number(r.un) || 0; o.rs += Number(r.rs) || 0;
      }
      if (ehCresc) for (const [id, o] of porLoja) { const b = baseLoja.get(uniDe.get(id)); o.cresc = cresc(o, b); o.base_rs = (b || {}).rs || 0; }
      out.gerente = _rankear([...porLoja.values()], comp.medida, comp.premio_modelo, comp.premio_config, piso);
    }
    return out;
  } catch (e) {
    console.error('[ERP] falha em competicaoRanking:', e.message);
    out.erro = 'Falha ao apurar no ERP: ' + e.message;
    return out;
  }
}

// Busca de fabricantes (laboratórios/marcas) por nome — p/ o seletor de vínculo da competição.
async function buscarFabricantes(q, limite = 30) {
  if (!habilitado() || !q || q.trim().length < 2) return [];
  try {
    const rows = await erpQuery(
      `SELECT f.id, p.nome FROM fabricante f JOIN pessoa p ON p.id=f.pessoaid
       WHERE p.nome ILIKE $1 ORDER BY p.nome LIMIT $2`, ['%' + q.trim() + '%', limite]);
    return rows.map(r => ({ id: String(r.id), nome: r.nome }));
  } catch (e) { console.error('[ERP] buscarFabricantes:', e.message); return []; }
}

// Busca de produto por descrição ou código — p/ o seletor de vínculo da competição.
async function buscarProdutos(q, limite = 30) {
  if (!habilitado() || !q || q.trim().length < 2) return [];
  const t = q.trim();
  try {
    const rows = await erpQuery(
      `SELECT id, codigo, descricao FROM produto
       WHERE status='A' AND (descricao ILIKE $1 OR CAST(codigo AS text) = $2)
       ORDER BY descricao LIMIT $3`, ['%' + t + '%', t, limite]);
    return rows.map(r => ({ id: String(r.id), nome: r.descricao + (r.codigo ? ` (cód ${r.codigo})` : '') }));
  } catch (e) { console.error('[ERP] buscarProdutos:', e.message); return []; }
}

// Busca de grupo de remarcação por nome — p/ o seletor de vínculo da competição.
async function buscarGruposRemarcacao(q, limite = 30) {
  if (!habilitado() || !q || q.trim().length < 2) return [];
  try {
    const rows = await erpQuery(
      `SELECT id, nome FROM gruporemarcacao WHERE nome ILIKE $1 ORDER BY nome LIMIT $2`, ['%' + q.trim() + '%', limite]);
    return rows.map(r => ({ id: String(r.id), nome: r.nome }));
  } catch (e) { console.error('[ERP] buscarGruposRemarcacao:', e.message); return []; }
}

// Invalida o cache (ex.: após trocar de mês ou re-sincronizar).
function limparCache() { cache.clear(); }

module.exports = {
  totalLojaMes, totalVendedorMes, mapaVendedoresLojaMes, vendedoresRealizadosLoja, vendedoresRealizadosLojaSync, faixaMes, limparCache,
  prewarmLoja, totalLojaMesSync, totalVendedorMesSync, totalVendedorDia, mapaVendedoresLojaMesSync,
  detalheVendasMes, serieMensalLoja, totalLojaIntervalo, serieMensalVendedoresLoja,
  mediaGruposLoja, vendasGruposVendedor, vendasGruposLojaMes,
  mapaGruposVendedoresLojaMes, mapaGruposVendedoresLojaMesSync,
  unidadesCadernosLojaMes, unidadesCadernosVendedor, vendaPorCadernoLojas, vendaCadernoDetalhe,
  competicaoRanking, buscarFabricantes, buscarProdutos, buscarGruposRemarcacao,
};

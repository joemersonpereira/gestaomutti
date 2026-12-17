// faturamento.js — tela de Faturamento (venda/CMV/unidades/clientes/ticket por loja, vendedor, grupo,
// classificação) + projeção do mês + metas de faturamento (ticket, cmv, unidades, clientes, vitaminas, entrega).
const express = require('express');
const router = express.Router();
const { auth, exigePerfil } = require('../middleware/auth');
const { faturamento, historico, vendedorGrupos, comparativo, comparativoItens, mediaVendaVendedores, mediaIndicadoresVendedores } = require('../lib/faturamentoErp');
const fatMetas = require('../lib/faturamentoMetas');
const { lojasEmpresa, unisEmpresa } = require('../lib/escopoCompras');
const { erpQuery, habilitado } = require('../db/erp');
const db = require('../db/connection');
const { cacheMiddleware: _ccMw, invalidarMiddleware: _ccInv, ler: cacheLer, gravar: cacheGravar, lerStale: cacheLerStale, comMeta: cacheComMeta } = require('../lib/erpCache');
const idf = require('../lib/identificacaoErp');
const fatCache = _ccMw('fat');
const fatInval = _ccInv('fat:');
const GESTAO = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Controladoria', 'Financeiro'];
const GESTAO_SET = new Set(GESTAO);

router.use(auth);

// TRAVA DE LOJA (Joe 2026-12-14): quem NÃO é gestão (ex.: Gerente/Subgerente) só enxerga a PRÓPRIA loja.
// Força req.query.loja = loja do usuário ANTES de qualquer handler/cache — assim TODO route do Faturamento
// (visão geral, histórico, comparativo, vendedores, metas…) fica escopado, e o cache não vaza entre gerentes
// de lojas diferentes (a chave do cache inclui a loja). Gestão passa livre (escolhe rede/loja no seletor).
router.use((req, res, next) => {
  const u = req.usuario || {};
  if (!GESTAO_SET.has(u.funcao_nome) && u.loja_id) req.query.loja = u.loja_id;
  next();
});

// lista de lojas do seletor: gestão vê todas; gerente/loja vê SÓ a própria (o front não oferece "Rede").
router.get('/lojas', (req, res) => {
  const u = req.usuario; const todas = lojasEmpresa(u.empresa_id);
  const lojas = (!GESTAO_SET.has(u.funcao_nome) && u.loja_id) ? todas.filter(l => l.id === u.loja_id) : todas;
  res.json({ lojas });
});

// Rank dos DIAS com mais venda no ano (top 15) — venda fechada. Usado em Faturamento/Online.
router.get('/top-dias', fatCache, async (req, res) => {
  try {
    const unis = unisEmpresa(req.usuario.empresa_id, req.query.loja);
    if (!unis.length || !habilitado()) return res.json({ dias: [] });
    const ano = Number(req.query.ano) || new Date().getFullYear();
    const r = await erpQuery(`
      SELECT to_char(v.datahorafechamento,'YYYY-MM-DD') dia, extract(dow from v.datahorafechamento)::int dow,
        count(*) cupons, sum(v.valortotal)::float8 total
      FROM venda v WHERE v.status='F' AND v.unidadenegocioid = ANY($1::bigint[])
        AND v.datahorafechamento >= $2::date AND v.datahorafechamento < $3::date
      GROUP BY 1,2 ORDER BY total DESC LIMIT 15`, [unis, `${ano}-01-01`, `${ano + 1}-01-01`]);
    res.json({ dias: r.map(x => ({ dia: x.dia, dow: Number(x.dow), cupons: Number(x.cupons) || 0, total: Math.round(Number(x.total) || 0) })) });
  } catch (e) { res.status(502).json({ erro: 'ERP indisponível: ' + e.message }); }
});

// Faturamento e cupons por HORÁRIO do dia (0–23h) — venda fechada no período. Usado em Faturamento e Online.
router.get('/por-horario', fatCache, async (req, res) => {
  try {
    const unis = unisEmpresa(req.usuario.empresa_id, req.query.loja);
    if (!unis.length || !habilitado()) return res.json({ horas: [] });
    const hoje = new Date();
    const ini = req.query.ini || new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString().slice(0, 10);
    const fim = req.query.fim || hoje.toISOString().slice(0, 10);
    const r = await erpQuery(`
      SELECT extract(hour from v.datahorafechamento)::int h, count(*) cupons, sum(v.valortotal)::float8 total
      FROM venda v WHERE v.status='F' AND v.unidadenegocioid = ANY($1::bigint[])
        AND v.datahorafechamento >= $2::date AND v.datahorafechamento < ($3::date + 1)
      GROUP BY 1 ORDER BY 1`, [unis, ini, fim]);
    const horas = Array.from({ length: 24 }, (_, h) => ({ h, cupons: 0, total: 0 }));
    r.forEach(x => { const h = Number(x.h); if (h >= 0 && h < 24) horas[h] = { h, cupons: Number(x.cupons) || 0, total: Math.round(Number(x.total) || 0) }; });
    res.json({ horas, ini, fim });
  } catch (e) { res.status(502).json({ erro: 'ERP indisponível: ' + e.message }); }
});

// Faixas de PREMIAÇÃO do vendedor (% da venda por faixa) — configurável. Padrão 3/4/5 (regra do Joe).
const cfgGet = (emp, k, d) => { const r = db.prepare('SELECT valor FROM configuracoes WHERE empresa_id=? AND chave=?').get(emp, k); return r && r.valor != null ? r.valor : d; };
router.get('/premiacao-config', (req, res) => {
  const e = req.usuario.empresa_id;
  res.json({ base: Number(cfgGet(e, 'fat_premio_base', 3)), meta: Number(cfgGet(e, 'fat_premio_meta', 4)), superMeta: Number(cfgGet(e, 'fat_premio_super', 5)) });
});
router.put('/premiacao-config', exigePerfil(...GESTAO), (req, res) => {
  const e = req.usuario.empresa_id; const b = req.body || {};
  const up = (k, v) => db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor').run(e, k, String(v));
  if (b.base != null && b.base !== '') up('fat_premio_base', Number(b.base) || 0);
  if (b.meta != null && b.meta !== '') up('fat_premio_meta', Number(b.meta) || 0);
  if (b.superMeta != null && b.superMeta !== '') up('fat_premio_super', Number(b.superMeta) || 0);
  res.json({ ok: true });
});
// Tempos de atendimento online (BotVendas) — p/ o Online
const { atendimentoOnline } = require('../lib/atendimentoOnlineLib');
router.get('/atendimento-online', (req, res) => { try { res.json(atendimentoOnline(req.usuario.empresa_id, { lojaId: req.query.loja || '', dias: req.query.dias, ini: req.query.ini || '', fim: req.query.fim || '' })); } catch (e) { res.status(500).json({ erro: e.message }); } });

// Vendas por vendedor AO VIVO (relatório Resumo de Vendas → Atendentes do BotVendas). Fonte certa de
// venda/ticket/CONVERSÃO por vendedor (vs. aproximação dos atendimentos sincronizados).
router.get('/vendas-online', async (req, res) => {
  try {
    const api = require('../lib/botvendasApi');
    if (!api.habilitado()) return res.json({ habilitado: false });
    const hoje = new Date(); const ymd = d => d.toISOString().slice(0, 10);
    const ini = req.query.ini || (req.query.dias ? ymd(new Date(Date.now() - (Number(req.query.dias) || 30) * 864e5)) : '');
    const fim = req.query.fim || (req.query.dias ? ymd(hoje) : '');
    // Só WhatsApp (origins=[1]) — é o que o Joe filtra na tela Detalhamento do BotVendas. Sem o filtro,
    // o total inclui Loja Virtual/API (venda automática do e-commerce, sem atendente) = uma linha "sem nome"
    // de ~R$1M que inflava o "Venda via bot". Validado 2026-11-17: todos canais R$1,18M → WhatsApp R$120k.
    const linhas = await api.vendasPorVendedor({ iniDate: ini, endDate: fim, origins: [1] });
    const n = (v) => Number(v) || 0;
    const todos = linhas.map(s => {
      const at = n(s.attendance_count), vd = n(s.closed_count);
      return { nome: (s.name || '').trim(), atendimentos: at, vendas: vd, perdidas: Math.max(0, at - vd),
        venda: Math.round(n(s.closed_total) * 100) / 100, ticket: Math.round(n(s.ticket_avg) * 100) / 100,
        conversao: at ? Math.round(vd / at * 1000) / 10 : null,
        tmaMin: s.tma != null ? Math.round(n(s.tma) / 60 * 10) / 10 : null };
    });
    // Totais = TODAS as linhas (inclui o balde "sem atendente"). Tabela por vendedor = só os NOMEADOS.
    const atend = todos.reduce((a, v) => a + v.atendimentos, 0);
    const vendas = todos.reduce((a, v) => a + v.vendas, 0);
    const vendaTotal = Math.round(todos.reduce((a, v) => a + v.venda, 0) * 100) / 100;
    const vendedores = todos.filter(v => v.nome).sort((a, b) => b.venda - a.venda);
    const semVendedor = todos.filter(v => !v.nome).reduce((a, v) => ({ atendimentos: a.atendimentos + v.atendimentos, vendas: a.vendas + v.vendas, venda: a.venda + v.venda }), { atendimentos: 0, vendas: 0, venda: 0 });
    res.json({ habilitado: true, periodo: `${ini || 'mês'}..${fim || 'atual'}`,
      resumo: { atendimentos: atend, vendas, perdidas: Math.max(0, atend - vendas), vendaTotal,
        conversao: atend ? Math.round(vendas / atend * 1000) / 10 : null, ticket: vendas ? Math.round(vendaTotal / vendas * 100) / 100 : null,
        semVendedor: { atendimentos: semVendedor.atendimentos, vendas: semVendedor.vendas, venda: Math.round(semVendedor.venda * 100) / 100 } },
      vendedores });
  } catch (e) { res.status(500).json({ erro: e.message }); }
});

// Avaliações baixas (CSAT ≤ 3) que precisam de justificativa do responsável. ?minhas=1 = só as do
// colaborador logado (a "minha área" do Online). Gestão vê todas. (Joe 2026-11-17: inclui a nota 3 — "de 3 a 0".)
router.get('/avaliacoes-baixas', (req, res) => {
  const emp = req.usuario.empresa_id;
  const w = ['s.empresa_id=?', 's.nota <= 3']; const p = [emp];
  if (req.query.minhas === '1') { w.push('s.colaborador_id=?'); p.push(req.usuario.id); }
  if (req.query.loja) { w.push('s.loja_id=?'); p.push(req.query.loja); }
  if (req.query.ini && req.query.fim) { w.push("COALESCE(s.respondido_em,s.sincronizado_em) BETWEEN ? AND ?"); p.push(String(req.query.ini).slice(0, 10) + 'T00:00:00', String(req.query.fim).slice(0, 10) + 'T23:59:59'); }
  // Corte: só avaliações do MÊS ATUAL pra frente (Joe 2026-11: desconsiderar outubro pra trás a justificar).
  else { const ag = new Date(); const corte = `${ag.getFullYear()}-${String(ag.getMonth() + 1).padStart(2, '0')}-01T00:00:00`; w.push("COALESCE(s.respondido_em,s.sincronizado_em) >= ?"); p.push(corte); }
  const rows = db.prepare(`SELECT s.answer_id, s.order_id, s.nota, s.vendedor_nome, s.colaborador_id, s.loja_id,
      s.respondido_em, j.justificativa, j.por AS justificado_por, j.criado_em AS justificado_em
    FROM botvendas_satisfacao s
    LEFT JOIN botvendas_avaliacao_justificativa j ON j.empresa_id=s.empresa_id AND j.answer_id=s.answer_id
    WHERE ${w.join(' AND ')} ORDER BY COALESCE(s.respondido_em,s.sincronizado_em) DESC LIMIT 500`).all(...p);
  res.json({ itens: rows, total: rows.length, pendentes: rows.filter(r => !r.justificativa).length });
});
// Salva/atualiza a justificativa de uma avaliação (o próprio responsável, ou gestão).
router.post('/avaliacao-justificar', (req, res) => {
  const emp = req.usuario.empresa_id; const b = req.body || {};
  const ans = Number(b.answer_id); const just = (b.justificativa || '').trim();
  if (!ans || !just) return res.status(400).json({ erro: 'Informe a avaliação e a justificativa.' });
  const s = db.prepare('SELECT colaborador_id FROM botvendas_satisfacao WHERE empresa_id=? AND answer_id=?').get(emp, ans);
  if (!s) return res.status(404).json({ erro: 'Avaliação não encontrada.' });
  db.prepare(`INSERT INTO botvendas_avaliacao_justificativa (empresa_id, answer_id, justificativa, colaborador_id, por, criado_em)
    VALUES (?,?,?,?,?, datetime('now'))
    ON CONFLICT(empresa_id, answer_id) DO UPDATE SET justificativa=excluded.justificativa, por=excluded.por, criado_em=datetime('now')`)
    .run(emp, ans, just.slice(0, 1000), s.colaborador_id || req.usuario.id, req.usuario.nome || null);
  res.json({ ok: true });
});

router.get('/', fatCache, async (req, res) => {
  try { res.json(await faturamento(req.usuario.empresa_id, { lojaId: req.query.loja || '', dias: req.query.dias, ini: req.query.ini || '', fim: req.query.fim || '', canal: req.query.canal })); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});

// Histórico mês a mês (p/ replicar/puxar). Aceita loja e vendedor.
router.get('/historico', fatCache, async (req, res) => {
  try { res.json(await historico(req.usuario.empresa_id, { lojaId: req.query.loja || '', vendedorId: req.query.vendedor || null, meses: req.query.meses, canal: req.query.canal })); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});
// Comparativo de 2 períodos (o que subiu/caiu) em todas as métricas + por grupo.
router.get('/comparativo', fatCache, async (req, res) => {
  try { res.json(await comparativo(req.usuario.empresa_id, { lojaId: req.query.loja || '', canal: req.query.canal, ini1: req.query.ini1, fim1: req.query.fim1, ini2: req.query.ini2, fim2: req.query.fim2 })); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});
// Drill-down: produtos de um grupo no comparativo (A × B)
router.get('/comparativo-itens', fatCache, async (req, res) => {
  try { res.json(await comparativoItens(req.usuario.empresa_id, { lojaId: req.query.loja || '', canal: req.query.canal, grupo: req.query.grupo, ini1: req.query.ini1, fim1: req.query.fim1, ini2: req.query.ini2, fim2: req.query.fim2 })); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});
// Detalhe do vendedor (vendas por grupo)
router.get('/vendedor-grupos', fatCache, async (req, res) => {
  try { res.json(await vendedorGrupos(req.usuario.empresa_id, { usuarioId: req.query.vendedor, lojaId: req.query.loja || '', dias: req.query.dias, canal: req.query.canal, ini: req.query.ini || '', fim: req.query.fim || '' })); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});

// Metas por CANAL (todos/entrega), ESCOPO (rede/loja/vendedor), COMPETÊNCIA (mês) e indicador.
router.get('/metas', (req, res) => res.json({ itens: fatMetas.listar(req.usuario.empresa_id, { canal: req.query.canal, escopo: req.query.escopo, alvo: req.query.alvo || '' }), catalogo: fatMetas.catalogo(req.query.canal) }));
// Crescimento do MERCADO (setor) — benchmark ao lançar metas (cadastrável; seed IQVIA/Abafarma).
router.get('/mercado-crescimento', (req, res) => {
  const r = db.prepare('SELECT pct, fonte, referencia, atualizado_em FROM mercado_crescimento WHERE empresa_id=?').get(req.usuario.empresa_id);
  res.json(r || { pct: null, fonte: null, referencia: null });
});
router.put('/mercado-crescimento', exigePerfil(...GESTAO), (req, res) => {
  const { pct, fonte, referencia } = req.body || {};
  db.prepare(`INSERT INTO mercado_crescimento (empresa_id, pct, fonte, referencia, atualizado_por, atualizado_em)
    VALUES (?,?,?,?,?, datetime('now'))
    ON CONFLICT(empresa_id) DO UPDATE SET pct=excluded.pct, fonte=excluded.fonte, referencia=excluded.referencia, atualizado_por=excluded.atualizado_por, atualizado_em=excluded.atualizado_em`)
    .run(req.usuario.empresa_id, (pct === '' || pct == null) ? null : Number(pct), fonte || null, referencia || null, req.usuario?.nome || null);
  res.json({ ok: true });
});
router.put('/metas', exigePerfil(...GESTAO), fatInval, (req, res) => { try { res.json(fatMetas.setMeta(req.usuario.empresa_id, req.body, req.usuario)); } catch (e) { res.status(400).json({ erro: e.message }); } });
router.put('/metas-lote', exigePerfil(...GESTAO), fatInval, (req, res) => { try { res.json(fatMetas.setLote(req.usuario.empresa_id, req.body.itens, req.usuario)); } catch (e) { res.status(400).json({ erro: e.message }); } });
// Gera a meta de venda (+super) de TODOS os vendedores de uma vez, pela média/último da venda de cada um.
router.put('/metas-gerar-vendedores', exigePerfil(...GESTAO), fatInval, async (req, res) => {
  try {
    const b = req.body || {};
    const med = await mediaVendaVendedores(req.usuario.empresa_id, { lojaId: b.loja || '', meses: b.meses, canal: b.canal });
    const futMeses = Array.isArray(b.futMeses) ? b.futMeses : [];
    const aM = Number(b.ajusteMeta) || 0, aS = Number(b.ajusteSuper) || 0;
    const its = [];
    for (const uid in med) {
      const base = b.base === 'ultimo' ? med[uid].ultimo : med[uid].media;
      if (base == null) continue;
      futMeses.forEach(comp => {
        its.push({ canal: b.canal, escopo: 'vendedor', alvo: uid, competencia: comp, indicador: 'venda', meta: Math.round(base * (1 + aM / 100)) });
        its.push({ canal: b.canal, escopo: 'vendedor', alvo: uid, competencia: comp, indicador: 'venda_super', meta: Math.round(base * (1 + aS / 100)) });
      });
    }
    fatMetas.setLote(req.usuario.empresa_id, its, req.usuario);
    res.json({ ok: true, vendedores: Object.keys(med).length, metas: its.length });
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
// Sugestão de meta por vendedor (média mensal de venda de cada um) — p/ pré-preencher a grade editável.
router.get('/metas-sugestao-vendedores', fatCache, async (req, res) => {
  try { res.json({ base: await mediaVendaVendedores(req.usuario.empresa_id, { lojaId: req.query.loja || '', meses: req.query.meses, canal: req.query.canal }) }); }
  catch (e) { res.status(500).json({ erro: e.message }); }
});
// Gera a grade COMPLETA por vendedor: venda+super vêm da grade (editáveis); ticket, CMV, unidades, clientes%,
// vitaminas e entrega vêm da MÉDIA mensal de cada vendedor; tempos vêm da média global do atendimento online.
router.put('/metas-gerar-completo-vendedores', exigePerfil(...GESTAO), fatInval, async (req, res) => {
  try {
    const b = req.body || {};
    const futMeses = Array.isArray(b.futMeses) ? b.futMeses.filter(x => /^\d{4}-\d{2}$/.test(x)) : [];
    const vends = Array.isArray(b.vendedores) ? b.vendedores : [];
    if (!futMeses.length || !vends.length) throw new Error('Informe os meses e os vendedores.');
    const med = await mediaIndicadoresVendedores(req.usuario.empresa_id, { lojaId: b.loja || '', meses: b.meses, canal: b.canal });
    // tempos = média do atendimento online (rede toda — a base do bot é de rede, não por loja/vendedor)
    let at = {}; try { at = atendimentoOnline(req.usuario.empresa_id, { lojaId: '', dias: 90 }); } catch (e) { at = {}; }
    const its = [];
    const ok = v => v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) !== 0;
    vends.forEach(v => {
      const uid = String(v.uid); const mi = med[uid] || {};
      futMeses.forEach(comp => {
        const push = (indicador, meta) => { if (ok(meta)) its.push({ canal: b.canal, escopo: 'vendedor', alvo: uid, competencia: comp, indicador, meta: Number(meta) }); };
        push('venda', v.meta); push('venda_super', v.super);
        push('ticket', mi.ticket); push('cmv', mi.cmv); push('unidades', mi.unidades);
        push('clientes_identif', mi.clientes_identif);
        if (b.canal === 'entrega') { push('tempo_resposta', at.respMin); push('tempo_atendimento', at.taMin); }
        else push('vitaminas', mi.vitaminas);
      });
    });
    if (!its.length) throw new Error('Nada para gerar — verifique o histórico dos vendedores.');
    fatMetas.setLote(req.usuario.empresa_id, its, req.usuario);
    res.json({ ok: true, vendedores: vends.length, metas: its.length });
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
// Rateio TOP-DOWN loja→vendedores: pega a meta (e super) de VENDA da loja e divide entre os
// vendedores dela pela participação histórica (share de cada um na venda da loja), somando ao total.
router.put('/metas-distribuir-vendedores', exigePerfil(...GESTAO), fatInval, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.loja) throw new Error('Informe a loja.');
    if (!b.competencia && !(Array.isArray(b.competencias) && b.competencias.length)) throw new Error('Informe a competência (mês).');
    // Aceita uma competência (meta/metaSuper) OU uma lista [{competencia, meta, metaSuper}] — share calculado 1x.
    const comps = Array.isArray(b.competencias) && b.competencias.length
      ? b.competencias
      : [{ competencia: b.competencia, meta: b.meta, metaSuper: b.metaSuper }];
    const med = await mediaVendaVendedores(req.usuario.empresa_id, { lojaId: b.loja, meses: b.meses, canal: b.canal });
    const uids = Object.keys(med).filter(u => Number(med[u].media) > 0);
    const totalBase = uids.reduce((s, u) => s + Number(med[u].media), 0);
    if (!totalBase) throw new Error('Sem base histórica de vendas para esta loja.');
    const its = [];
    comps.forEach(cp => {
      if (!cp.competencia) return;
      const metaTot = Number(cp.meta) || 0, superTot = Number(cp.metaSuper) || 0;
      if (!metaTot && !superTot) return;
      uids.forEach(u => {
        const sh = Number(med[u].media) / totalBase;
        if (metaTot) its.push({ canal: b.canal, escopo: 'vendedor', alvo: u, competencia: cp.competencia, indicador: 'venda', meta: Math.round(metaTot * sh) });
        if (superTot) its.push({ canal: b.canal, escopo: 'vendedor', alvo: u, competencia: cp.competencia, indicador: 'venda_super', meta: Math.round(superTot * sh) });
      });
    });
    if (!its.length) throw new Error('Defina a meta de venda da loja antes de distribuir.');
    fatMetas.setLote(req.usuario.empresa_id, its, req.usuario);
    res.json({ ok: true, vendedores: uids.length, metas: its.length });
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
router.delete('/metas', exigePerfil(...GESTAO), fatInval, (req, res) => res.json(fatMetas.remover(req.usuario.empresa_id, { canal: req.query.canal, escopo: req.query.escopo, alvo: req.query.alvo || '', competencia: req.query.competencia || '', indicador: req.query.indicador })));

// ── Acompanhamento consolidado da EQUIPE (supervisor E gerente) ───────────────
// Cada vendedor: realizado (venda/cmv/ticket/unidades/identificação, ao vivo do ERP) × meta e SUPER meta
// de venda + indicadores com meta, já classificando a FAIXA de premiação (abaixo/meta/super) e o prêmio.
// Gestão (Supervisor/Diretoria/…) escolhe rede ou loja; GERENTE/Subgerente fica TRAVADO na própria loja.
// Fonte única: faturamento() (realizado) + faturamento_meta (metas) + premiacao-config (faixas %).
// Cache manual keyado pela LOJA EFETIVA (não vaza dados entre gerentes de lojas diferentes).
// v2.0 (Postgres): 1 query de realizado por vendedor + 1 query nas metas (faturamento_meta) por
//   competência, resolvendo meta efetiva (competência específica → padrão comp='') em memória.
const GERENCIA = ['Gerente', 'Subgerente'];

// Diretório de vendedores (usuarioId→nome/loja) alimentado a cada conexão boa do ERP, pra conseguir
// mostrar as metas LANÇADAS com nome mesmo quando o ERP está fora e ainda não há snapshot. (Joe 2026-12-14)
function gravarDirVendedores(emp, vendedores, lojaEff) {
  try {
    const up = db.prepare(`INSERT INTO faturamento_vendedor_dir (empresa_id, usuario_id, nome, loja_id, pessoa_id, atualizado_em)
      VALUES (?,?,?,?,?,datetime('now'))
      ON CONFLICT(empresa_id, usuario_id) DO UPDATE SET nome=excluded.nome, loja_id=excluded.loja_id, pessoa_id=excluded.pessoa_id, atualizado_em=excluded.atualizado_em`);
    const tx = db.transaction(rows => { for (const v of rows) if (v.usuarioId != null) up.run(emp, Number(v.usuarioId), v.nome || null, lojaEff || '', v.pessoaId != null ? Number(v.pessoaId) : null); });
    tx(vendedores || []);
  } catch (_) { /* diretório é apoio; se falhar, segue */ }
}

// Monta a lista OFFLINE (ERP fora + sem snapshot): metas LANÇADAS (SQLite) × nome do diretório.
// Sem venda/realizado — só a meta cadastrada, pra tela não ficar cega. `aguardando:true` por item.
function listaOfflineMetas(emp, canal, comp, lojaEff) {
  try {
    const rows = db.prepare(`SELECT alvo, competencia, indicador, meta FROM faturamento_meta
        WHERE empresa_id=? AND canal=? AND escopo='vendedor' AND competencia IN (?, '') AND indicador IN ('venda','venda_super')`).all(emp, canal, comp);
    if (!rows.length) return [];
    const metaMap = {}; // alvo → {venda:{comp,def}, venda_super:{comp,def}}
    for (const r of rows) { const m = (metaMap[r.alvo] = metaMap[r.alvo] || {}); const mi = (m[r.indicador] = m[r.indicador] || {}); if (r.competencia === comp) mi.comp = r.meta; else mi.def = r.meta; }
    const val = mi => mi ? (mi.comp != null ? mi.comp : (mi.def != null ? mi.def : null)) : null;
    const dir = {}; // usuario_id → {nome, loja_id, pessoa_id}
    db.prepare(`SELECT usuario_id, nome, loja_id, pessoa_id FROM faturamento_vendedor_dir WHERE empresa_id=?`).all(emp)
      .forEach(d => { dir[String(d.usuario_id)] = d; });
    const out = [];
    for (const alvo of Object.keys(metaMap)) {
      const d = dir[alvo];
      if (lojaEff && (!d || (d.loja_id || '') !== lojaEff)) continue; // gerência/loja: só quem o diretório conhece nessa loja
      const metaVenda = val(metaMap[alvo].venda), metaSuper = val(metaMap[alvo].venda_super);
      if (metaVenda == null && metaSuper == null) continue;
      out.push({ usuarioId: Number(alvo), colaboradorId: null, nome: (d && d.nome) || ('Vendedor ' + alvo),
        venda: null, cmv: null, ticket: null, unidades: null, cupons: null, clientes: null, identificacao: null,
        metaVenda: metaVenda != null ? Number(metaVenda) : null, metaSuper: metaSuper != null ? Number(metaSuper) : null,
        pctMeta: null, faixa: null, faixaPct: null, premiacaoBase: null, premio: null, bateuMeta: false, bateuSuper: false, aguardando: true });
    }
    return out.sort((a, b) => (b.metaVenda || 0) - (a.metaVenda || 0));
  } catch (_) { return []; }
}

router.get('/metas-equipe', async (req, res) => {
  let empRef = null, qCacheRef = null, nMetasRef = 0; // p/ servir stale/estado calmo no catch se o ERP estourar
  let canalRef = 'todos', compRef = '', lojaEffRef = ''; // p/ montar a lista offline no fallback
  try {
    const u = req.usuario;
    const ehGestao = GESTAO.includes(u.funcao_nome);
    const ehGerencia = GERENCIA.includes(u.funcao_nome) || !!u.lideranca;
    if (!ehGestao && !ehGerencia) return res.status(403).json({ erro: 'Sem permissão para esta ação.' });
    const emp = u.empresa_id;
    const canal = req.query.canal === 'entrega' ? 'entrega' : 'todos';
    // base de tempo do acompanhamento: 'mes' (venda do mês × meta mensal) ou 'dia' (venda do dia ×
    // meta do dia = meta mensal ÷ dias do mês). NÃO é período livre — meta só faz sentido por dia ou mês. (Joe 2026-12-10)
    const baseTempo = req.query.base === 'dia' ? 'dia' : 'mes';
    // gerência só enxerga a própria loja (ignora o seletor); gestão escolhe rede/loja
    const lojaEff = ehGestao ? (req.query.loja || '') : (u.loja_id || '');
    // cache manual pela loja EFETIVA (o middleware fatCache keya pela querystring e vazaria entre gerentes)
    // chave de cache ESTÁVEL (por competência/dia), não pela janela crua — assim o snapshot do mês é
    // reencontrado no fallback quando o ERP cai, e as metas já lançadas continuam aparecendo. (Joe 2026-12-10)
    const comp = (req.query.fim && /^\d{4}-\d{2}/.test(req.query.fim)) ? String(req.query.fim).slice(0, 7) : new Date().toISOString().slice(0, 7);
    const diaKey = baseTempo === 'dia' ? (req.query.ini || req.query.fim || '') : '';
    const qCache = { b: 'equipe', loja: lojaEff, canal, base: baseTempo, comp, dia: diaKey, forcar: req.query.forcar };
    empRef = emp; qCacheRef = qCache; canalRef = canal; compRef = comp; lojaEffRef = lojaEff;
    // quantas metas já foram lançadas (local, independe do ERP) — p/ o aviso dizer "X metas salvas"
    try { nMetasRef = db.prepare(`SELECT COUNT(DISTINCT alvo) n FROM faturamento_meta WHERE empresa_id=? AND canal=? AND escopo='vendedor' AND competencia IN (?, '') AND indicador IN ('venda','venda_super')`).get(emp, canal, comp).n; } catch (_) { nMetasRef = 0; }
    const hit = cacheLer('fat', emp, qCache);
    if (hit) return res.json(hit.payload);
    const fat = await faturamento(emp, { lojaId: lojaEff, dias: req.query.dias, ini: req.query.ini || '', fim: req.query.fim || '', canal: req.query.canal });
    if (fat.erp === false) {
      // ERP fora: serve o ÚLTIMO salvo (metas + venda da última conexão), avisado — em vez de tela cega.
      try { const st = cacheLerStale('fat', emp, qCache); if (st) return res.json(cacheComMeta(st.payload, { atualizado_em: st.atualizado_em, deCache: true, stale: true, erro: 'ERP indisponível' })); } catch (_) { /* sem snapshot */ }
      // nem snapshot: mostra ao menos as metas LANÇADAS (com nome, via diretório) — a venda entra quando o ERP voltar. (Joe 2026-12-14)
      const off = listaOfflineMetas(emp, canal, comp, lojaEff);
      const mesO = Number(comp.slice(5, 7)), anoO = Number(comp.slice(0, 4));
      return res.json({ erp: false, offline: off.length > 0, vendedores: off, metasLancadas: nMetasRef,
        competencia: comp, base_tempo: baseTempo, dias_mes: new Date(anoO, mesO, 0).getDate(),
        faixas: { base: Number(cfgGet(emp, 'fat_premio_base', 3)), meta: Number(cfgGet(emp, 'fat_premio_meta', 4)), super: Number(cfgGet(emp, 'fat_premio_super', 5)) },
        loja: lojaEff, loja_nome: lojaEff ? (u.loja_id === lojaEff ? u.loja_nome : null) : null, travadoNaLoja: !ehGestao });
    }
    // metas de TODOS os vendedores de uma vez (competência pedida + padrão), resolvendo a efetiva em memória
    const rows = db.prepare(`SELECT alvo, competencia, indicador, meta FROM faturamento_meta
        WHERE empresa_id=? AND canal=? AND escopo='vendedor' AND competencia IN (?, '')`).all(emp, canal, comp);
    const metaMap = {}; // alvo → indicador → {comp, def}
    for (const r of rows) { (metaMap[r.alvo] = metaMap[r.alvo] || {})[r.indicador] = metaMap[r.alvo][r.indicador] || {}; if (r.competencia === comp) metaMap[r.alvo][r.indicador].comp = r.meta; else metaMap[r.alvo][r.indicador].def = r.meta; }
    const metaDe = (alvo, ind) => { const m = metaMap[alvo] && metaMap[alvo][ind]; if (!m) return null; return m.comp != null ? m.comp : (m.def != null ? m.def : null); };
    const base = Number(cfgGet(emp, 'fat_premio_base', 3)), metaP = Number(cfgGet(emp, 'fat_premio_meta', 4)), superP = Number(cfgGet(emp, 'fat_premio_super', 5));
    // mapa pessoa(ERP) → colaborador(app), p/ o frontend casar com os INDICADORES reais
    // (/vendas/indicador-realizado é keyado por colaborador). Escopo loja quando houver.
    const colMap = {}; // pessoaId → colaborador id
    const qCol = `SELECT id, erp_pessoa_id FROM colaboradores WHERE empresa_id=? AND erp_pessoa_id IS NOT NULL AND ativo=1${lojaEff ? ' AND loja_id=?' : ''}`;
    (lojaEff ? db.prepare(qCol).all(emp, lojaEff) : db.prepare(qCol).all(emp)).forEach(c => { colMap[Number(c.erp_pessoa_id)] = c.id; });
    // ── BASE da premiação (ERP) — Joe 2026-12-05: o prêmio NÃO é % sobre a venda total;
    // é a faixa % (3/4/5) aplicada sobre a VENDA DOS ITENS DO PLANO "premiação" (basesErp.premiacao_venda).
    // A meta/super (ex. 50k) só decide a FAIXA; o % incide sobre o plano, não sobre a venda.
    const mes = Number(comp.slice(5, 7)), ano = Number(comp.slice(0, 4));
    // modo Dia: a meta do dia = meta mensal ÷ dias do mês (prorrateio simples e explicável).
    const diasMes = new Date(ano, mes, 0).getDate();
    const fatorDia = baseTempo === 'dia' ? (1 / diasMes) : 1;
    const prem = require('../lib/premiacaoFechamento');
    let bases = null; try { bases = await prem.basesErp(emp, mes, ano); } catch (e) { bases = null; }
    const vendedores = (fat.porVendedor || []).filter(v => v.usuarioId).map(v => {
      const alvo = String(v.usuarioId);
      const colaboradorId = (v.pessoaId != null ? colMap[v.pessoaId] : null) || null;
      const metaVendaRaw = metaDe(alvo, 'venda'), metaSuperRaw = metaDe(alvo, 'venda_super');
      const metaVenda = metaVendaRaw != null ? Math.round(metaVendaRaw * fatorDia) : null;
      const metaSuper = metaSuperRaw != null ? Math.round(metaSuperRaw * fatorDia) : null;
      const bateuMeta = metaVenda != null && v.venda >= metaVenda;
      const bateuSuper = metaSuper != null && v.venda >= metaSuper;
      const faixa = bateuSuper ? 'super' : bateuMeta ? 'meta' : 'abaixo';
      const faixaPct = bateuSuper ? superP : bateuMeta ? metaP : base;
      const premiacaoBase = (bases && colaboradorId && bases.get(colaboradorId)) ? Number(bases.get(colaboradorId).premiacao_venda) || 0 : 0;
      return { usuarioId: v.usuarioId, colaboradorId,
        nome: v.nome, venda: v.venda, cmv: v.cmv, ticket: v.ticket, unidades: v.unidades,
        cupons: v.cupons, clientes: v.clientes, identificacao: v.identificacao,
        metaVenda: metaVenda != null ? Number(metaVenda) : null, metaSuper: metaSuper != null ? Number(metaSuper) : null,
        pctMeta: metaVenda ? Math.round(v.venda / metaVenda * 100) : null,
        faixa, faixaPct, premiacaoBase, premio: Math.round(premiacaoBase * (faixaPct || 0) / 100), bateuMeta, bateuSuper };
    }).sort((a, b) => b.venda - a.venda);
    // ── Perfumistas: a meta/venda delas é a de PERFUMISTA (grupos de perfumaria do MÊS), não a venda
    // geral. Para quem é perfumista e tem meta perfumista lançada no mês, sobrepõe meta+venda na base de
    // perfumaria (sempre mensal — a meta da perfumista é mensal por natureza). (Joe 2026-12-10)
    try {
      const perfRows = lojaEff
        ? db.prepare(`SELECT id FROM colaboradores WHERE empresa_id=? AND perfumista=1 AND ativo=1 AND loja_id=?`).all(emp, lojaEff)
        : db.prepare(`SELECT id FROM colaboradores WHERE empresa_id=? AND perfumista=1 AND ativo=1`).all(emp);
      const perfSet = new Set(perfRows.map(r => r.id));
      if (perfSet.size) {
        const { resolverGruposPerfumista } = require('../lib/gruposVenda');
        const vendasErp = require('../lib/vendasErp');
        for (const v of vendedores) {
          if (!v.colaboradorId || !perfSet.has(v.colaboradorId)) continue;
          v.perfumista = true;
          const pm = db.prepare(`SELECT valor_meta, valor_super_meta, grupos_sel FROM metas
            WHERE empresa_id=? AND colaborador_id=? AND mes=? AND ano=? AND modo='perfumista'
            ORDER BY criado_em DESC LIMIT 1`).get(emp, v.colaboradorId, mes, ano);
          if (!pm) { v.perfSemMeta = true; continue; } // perfumista sem meta perfumista lançada no mês
          const gk = resolverGruposPerfumista(emp, v.colaboradorId, pm.grupos_sel);
          // venda de PERFUMARIA (mês) — é ELA que baliza se bateu a meta. A venda TOTAL (todos os grupos)
          // continua exibida em v.venda; só o "bateu/não" e o % é que são da perfumaria × meta. (Joe 2026-12-10)
          let vendaPerf = null;
          try { const g = await vendasErp.vendasGruposVendedor(v.colaboradorId, mes, ano); vendaPerf = gk.reduce((a, k) => a + (Number(g[k]) || 0), 0); } catch (_) { /* ERP fora: sem venda de perfumaria agora */ }
          const metaPf = Number(pm.valor_meta) || null, superPf = Number(pm.valor_super_meta) || null;
          v.perfBaseMes = true;
          v.vendaPerfumaria = vendaPerf != null ? Math.round(vendaPerf) : null; // venda SÓ de perfumaria (mês)
          v.metaVenda = metaPf; v.metaSuper = superPf;        // meta de perfumaria (mês)
          const vp = v.vendaPerfumaria;                       // balizador = venda de perfumaria × meta
          v.bateuMeta = metaPf != null && vp != null && vp >= metaPf;
          v.bateuSuper = superPf != null && vp != null && vp >= superPf;
          v.faixa = v.bateuSuper ? 'super' : v.bateuMeta ? 'meta' : 'abaixo';
          v.faixaPct = v.bateuSuper ? superP : v.bateuMeta ? metaP : base;
          v.pctMeta = (metaPf && vp != null) ? Math.round(vp / metaPf * 100) : null;
          v.premio = Math.round((v.premiacaoBase || 0) * (v.faixaPct || 0) / 100);
        }
      }
    } catch (e) { console.error('[metas-equipe] perfumista:', e.message); /* segue com a meta geral */ }
    // ── Caixas (premiação por KITS, por FAIXA de unidades) — Joe 2026-12-05 ──
    // Mesma regra do Fechamento (Pagamento): kits_qtd ao vivo do ERP (basesErp) + faixa cadastrável
    // (>= kit_min → kit_alto; senão kit_baixo). Mensal por natureza (usa a competência do período).
    let caixas = [], kitCfg = null;
    try {
      const qCx = `SELECT id, nome, loja_id FROM colaboradores WHERE empresa_id=? AND premiacao_caixa=1 AND ativo=1${lojaEff ? ' AND loja_id=?' : ''} ORDER BY nome`;
      const caixasRows = lojaEff ? db.prepare(qCx).all(emp, lojaEff) : db.prepare(qCx).all(emp);
      if (caixasRows.length && bases) {
        const cfg = prem.getCfg(emp);
        kitCfg = { min: cfg.kit_min, alto: cfg.kit_alto, baixo: cfg.kit_baixo };
        caixas = caixasRows.map(cx => {
          const b = bases.get(cx.id) || {};
          const kits = Number(b.kits_qtd) || 0;
          return { colaborador_id: cx.id, nome: cx.nome, loja_id: cx.loja_id, kits_qtd: kits,
            faixa: kits <= 0 ? null : (kits >= cfg.kit_min ? 'alto' : 'baixo'),
            premio: kits <= 0 ? 0 : (kits >= cfg.kit_min ? cfg.kit_alto : cfg.kit_baixo) };
        }).sort((a, b) => b.kits_qtd - a.kits_qtd);
      }
    } catch (e) { /* ERP/base de kits indisponível: segue sem caixas */ }
    const payload = { erp: true, competencia: comp, base_tempo: baseTempo, dias_mes: diasMes, faixas: { base, meta: metaP, super: superP },
      loja: lojaEff, loja_nome: lojaEff ? (u.loja_id === lojaEff ? u.loja_nome : null) : null,
      travadoNaLoja: !ehGestao, vendedores, caixas, kitCfg };
    try { cacheGravar('fat', emp, qCache, payload); } catch (e) { /* cache falhou: responde normal */ }
    gravarDirVendedores(emp, vendedores, lojaEff); // alimenta o diretório p/ o modo offline
    res.json(payload);
  } catch (e) {
    console.error('[faturamento/metas-equipe]', e.message);
    // ERP fora: em vez de tela cega, serve o ÚLTIMO dado salvo (metas + venda da última conexão),
    // avisado como defasado. Assim as metas cadastradas continuam aparecendo. (Joe 2026-12-10)
    try {
      if (qCacheRef) { const st = cacheLerStale('fat', empRef, qCacheRef); if (st) return res.json(cacheComMeta(st.payload, { atualizado_em: st.atualizado_em, deCache: true, stale: true, erro: e.message })); }
    } catch (_) { /* sem snapshot salvo */ }
    // sem snapshot ainda: estado CALMO (200) em vez de erro duro — mostra as metas LANÇADAS (com nome,
    // via diretório); a venda entra quando o ERP voltar. A tela avisa "sem conexão" sem derrubar nada. (Joe 2026-12-10/14)
    const off = (empRef && compRef) ? listaOfflineMetas(empRef, canalRef, compRef, lojaEffRef) : [];
    return res.json({ erp: false, offline: off.length > 0, vendedores: off, metasLancadas: nMetasRef, erro: e.message });
  }
});

// ── 📍 Identificação (gerente): % identificado por vendedor + ALERTA de CPF repetido ──
// Cada GERENTE vê SÓ a própria loja (trava); gestão escolhe loja/rede. Alerta padrão: o MESMO CPF usado
// por um vendedor ≥ N vezes no mês (default 10) = "identificação furada" / vendedor usando o próprio CPF.
// Resiliente ao ERP fora (snapshot por loja/competência), igual ao Acompanhamento. (Joe 2026-12-14)
router.get('/identificacao', async (req, res) => {
  const u = req.usuario, emp = u.empresa_id;
  const ehGestao = GESTAO.includes(u.funcao_nome);
  const ehGerencia = GERENCIA.includes(u.funcao_nome) || !!u.lideranca;
  if (!ehGestao && !ehGerencia) return res.status(403).json({ erro: 'Sem permissão para esta ação.' });
  const lojaEff = ehGestao ? (req.query.loja || '') : (u.loja_id || '');
  const minVezes = Math.max(2, Number(req.query.min) || 10);
  const comp = (req.query.fim && /^\d{4}-\d{2}/.test(req.query.fim)) ? String(req.query.fim).slice(0, 7) : new Date().toISOString().slice(0, 7);
  const q = { loja: lojaEff, comp, min: String(minVezes), forcar: req.query.forcar };
  const servirSalvo = (erro) => { try { const st = cacheLerStale('identif', emp, q); if (st) { res.json(cacheComMeta(st.payload, { atualizado_em: st.atualizado_em, deCache: true, stale: true, erro: erro || 'ERP indisponível' })); return true; } } catch (_) { /* sem snapshot */ } return false; };
  try {
    const pan = await idf.panoramaIdentificacao(emp, { ini: req.query.ini || '', fim: req.query.fim || '', lojaId: lojaEff, minVezes });
    if (pan.erp === false) { if (servirSalvo()) return; return res.json({ erp: false, vendedores: [], repetidos: [], travadoNaLoja: !ehGestao }); }
    const payload = { ...pan, lojaEff, travadoNaLoja: !ehGestao, loja_nome: lojaEff && u.loja_id === lojaEff ? u.loja_nome : null };
    const at = cacheGravar('identif', emp, q, payload);
    return res.json(cacheComMeta(payload, { atualizado_em: at, deCache: false }));
  } catch (e) {
    console.error('[faturamento/identificacao]', e.message);
    if (servirSalvo(e.message)) return;
    return res.json({ erp: false, vendedores: [], repetidos: [], travadoNaLoja: !ehGestao, erro: e.message });
  }
});

// ── Filipeta (encarte) do Trivio no painel de Faturamento — Joe 2026-12-05 ──
// Fica no topo pro gerente (por loja). É a conversão da FILIPETA, separada do PDV+ (que é só sugestão).
// Mensal (Trivio só quebra por loja). loja vazia + gestão = rede (soma de todas as lojas).
router.get('/filipeta', async (req, res) => {
  try {
    const u = req.usuario;
    const ehGestao = GESTAO.includes(u.funcao_nome);
    const now = new Date();
    // mês/ano: do fim do período quando vier 'YYYY-MM…', senão mês atual
    const fim = req.query.fim;
    const mes = (fim && /^\d{4}-\d{2}/.test(fim)) ? Number(fim.slice(5, 7)) : (parseInt(req.query.mes) || now.getMonth() + 1);
    const ano = (fim && /^\d{4}-\d{2}/.test(fim)) ? Number(fim.slice(0, 4)) : (parseInt(req.query.ano) || now.getFullYear());
    const loja = ehGestao ? (req.query.loja || '') : (u.loja_id || ''); // gerente travado na própria loja
    const tp = require('../lib/trivioPdv');
    if (!tp.temCredenciais()) return res.json({ erp: false });
    await tp.prewarmFilipeta(mes, ano);
    if (loja) {
      const f = tp.filipetaLojaSync(loja, mes, ano);
      return res.json({ erp: true, mes, ano, loja, filipeta: f || null });
    }
    // rede: soma de todas as lojas
    const crm = require('../lib/trivioCrm');
    const all = await crm.filipetas({ mes, ano });
    if (all.erp === false) return res.json({ erp: false });
    return res.json({ erp: true, mes, ano, loja: '', filipeta: all.total || null, lojas: all.lojas || [] });
  } catch (e) { res.json({ erp: false, erro: e.message }); }
});

module.exports = router;

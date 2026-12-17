// portalCaixa.js — PORTAL DO COLABORADOR POR CPF (público, sem login). Joe 2026-11-12.
//   CAIXA  entra por CPF → vê SÓ os PONTOS dele + as DIFERENÇAS de caixa dele.
//   GERENTE entra por CPF → vê os CAIXAS da loja dele no dia + ANEXA depósitos/despesas da loja.
// Cada um só o que lhe cabe: a sessão nunca enxerga dados de outro colaborador (caixa) nem de outra loja (gerente).
//
// ── Caminho técnico v2.0 (Postgres) ──
// Tabela portal_caixa_sessao já no 378. Papel = função do colaborador (func-gerente/subgerente/supervisor
// = gerente; demais = caixa). erp_uid = usuario(s) do ERP com o mesmo CPF (mapeado no acesso, não guardado
// no cadastro — só 10 colaboradores têm erp_usuario_id preenchido). Diferenças = quebracaixa por operador
// (lib tesourariaErp.quebras filtrada pelo erp_uid). Pontos = pontos_lancamentos por colaborador_id.
// Anexos = tesouraria_anexo (mesma tabela do fechamento de caixa da gestão), tipo deposito/despesa/recarga.
const express = require('express');
const router = express.Router();
const db = require('../db/connection');
const { v4: uuid } = require('uuid');
const { erpQuery, habilitado } = require('../db/erp');
const tes = require('../lib/tesourariaErp');
const cpontos = require('../lib/caixaPontos');
const tang = require('../lib/tangerino');
const cc = require('../lib/conciliacaoCartao');
const orcErp = require('../lib/orcamentoErp');
const vendasErp = require('../lib/vendasErp');
const { unisEmpresa, lojasEmpresa } = require('../lib/escopoCompras');
const ehContaAdm = nome => /\badm\b/i.test(String(nome || '')); // contas "ADM …" (e ESC) são do escritório
const EMP = 'empresa-mutti-001';
const soDig = s => String(s || '').replace(/\D/g, '');
// Valor digitado pelo gerente no portal aceita vírgula decimal (padrão BR). Number("12,50")=NaN gravava
// nulo e o valor "sumia" (Joe 2026-12-16). numBR: vírgula=decimal, ponto=milhar; tolera "R$", espaços.
const numBR = v => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/[^\d.,-]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); // 1.500,00 -> 1500.00 ; 12,50 -> 12.50
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const GESTAO_FUNC = new Set(['func-gerente', 'func-subgerente', 'func-supervisor', 'func-coordenador', 'func-diretor']);
// gerente = função de gestão OU marcado como conferente/chefe de setor/liderança no cadastro.
// (hoje ninguém tem função "gerente" na base; quem confere o caixa da loja é o conferente — Joe pode marcar mais.)
function ehGerente(c) {
  if (GESTAO_FUNC.has(c.funcao_id)) return true;
  if (Number(c.conferente) === 1 || Number(c.chefe_setor) === 1 || Number(c.lideranca) === 1) return true;
  const fn = String(c.funcao_nome || '').toLowerCase();
  return /geren|supervis|coorden|diretor|l[ií]der/.test(fn);
}
// Allowlist configurável (tesouraria_config 'portal_gerente_cpfs' = CSV de CPFs): tratados como gerente
// no portal da loja base deles (ex.: Weleson, Tesouraria, p/ ver o Orçamento da loja). Joe 2026-11-30.
function gerentePorConfig(cpf) {
  try {
    const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_gerente_cpfs'").get(EMP);
    if (!r) return false;
    return String(r.valor || '').split(',').map(s => s.replace(/\D/g, '')).filter(Boolean).includes(soDig(cpf));
  } catch (e) { return false; }
}
// Mapa CPF->loja_id dos RESPONSÁVEIS de loja (tesouraria_config 'portal_responsaveis' = JSON). O
// responsável acessa o portal detalhado (papel gerente) SEMPRE escopado na loja pela qual responde —
// esse vínculo SOBREPÕE o loja_id do cadastro (há responsável cadastrado no escritório/outra loja).
// Lojas que um RESPONSÁVEL pode ver (config portal_responsaveis). Valor por CPF pode ser:
//   string (seed 419) | { loja, nome } (1 loja) | { lojas:[ids]|['*'], nome } (várias/todas).
// '*' = todas as lojas da empresa. fallbackLoja = loja do cadastro (gerente por função/allowlist).
function lojasResponsavel(cpf, fallbackLoja) {
  let ids = [];
  try {
    const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_responsaveis'").get(EMP);
    if (r && r.valor) {
      const v = (JSON.parse(r.valor) || {})[soDig(cpf)];
      if (v) ids = typeof v === 'string' ? [v] : (Array.isArray(v.lojas) ? v.lojas : (v.loja ? [v.loja] : []));
    }
  } catch (e) { /* */ }
  const todas = lojasEmpresa(EMP);
  if (ids.includes('*') || ids.includes('todas')) ids = todas.map(l => l.id);
  if (!ids.length && fallbackLoja) ids = [fallbackLoja];
  const nome = {}; todas.forEach(l => { nome[l.id] = l.nome; });
  return [...new Set(ids)].filter(id => nome[id]).map(id => ({ id, nome: nome[id] }));
}
// 1ª loja do mapa (p/ papel e loja_id default da sessão). null se o CPF não for responsável no mapa.
function responsavelLoja(cpf) { const l = lojasResponsavel(cpf, null); return l.length ? l[0].id : null; }
// lojas que ESTE acesso (gerente/responsável) pode ver no portal, e a loja ATUAL escolhida (?loja= / body.loja).
function gerenteLojas(req) { return lojasResponsavel(req.portal.cpf, req.portal.loja_id); }
function gerenteLojaAtual(req) {
  const ls = gerenteLojas(req);
  const q = (req.query && req.query.loja) || (req.body && req.body.loja);
  if (q && ls.some(l => l.id === q)) return q;
  return ls[0] ? ls[0].id : (req.portal.loja_id || null);
}
// Data MÍNIMA de consulta do portal (gerente/caixa só veem a partir dela). Editável em tesouraria_config.
function dataMin() {
  try { const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_data_minima'").get(EMP); return r && /^\d{4}-\d{2}-\d{2}$/.test(String(r.valor || '')) ? r.valor : null; }
  catch (e) { return null; }
}
const antesDoMin = d => { const m = dataMin(); return !!(m && String(d) < m); };

// ── ACESSO: entra por CPF. Acha o colaborador ativo, define o papel e emite um token de sessão. ──
router.post('/acesso', async (req, res) => {
  const cpf = soDig((req.body || {}).cpf);
  if (cpf.length !== 11) return res.status(400).json({ erro: 'Informe um CPF válido (11 dígitos).' });
  const colab = db.prepare(`SELECT c.*, l.nome loja_nome, f.nome funcao_nome
      FROM colaboradores c LEFT JOIN lojas l ON l.id=c.loja_id LEFT JOIN funcoes f ON f.id=c.funcao_id
      WHERE c.empresa_id=? AND replace(replace(replace(COALESCE(c.cpf,''),'.',''),'-',''),' ','')=? AND COALESCE(c.ativo,1)=1`).get(EMP, cpf);
  if (!colab) return res.status(403).json({ erro: 'CPF não encontrado entre os colaboradores ativos. Procure o RH.' });
  const lojaResp = responsavelLoja(cpf); // 1ª loja do mapa (null se o CPF não for responsável cadastrado)
  const papel = (ehGerente(colab) || gerentePorConfig(cpf) || lojaResp) ? 'gerente' : 'caixa';
  // Lojas que o gerente/responsável pode ver: várias/todas (mapa) ou, no fallback, a loja do cadastro.
  const lojasAcesso = papel === 'gerente' ? lojasResponsavel(cpf, colab.loja_id) : [];
  const lojaIdSessao = (lojasAcesso[0] && lojasAcesso[0].id) || colab.loja_id || null; // loja DEFAULT (1ª)
  const lojaNomeSessao = (lojasAcesso[0] && lojasAcesso[0].nome) || colab.loja_nome || null;
  // usuario(s) do ERP com esse CPF → p/ filtrar as diferenças de caixa do operador
  let erpUids = [];
  if (habilitado()) {
    try {
      const us = await erpQuery(`SELECT u.id::text uid FROM usuario u JOIN pessoa p ON p.id=u.pessoaid
        WHERE regexp_replace(COALESCE(p.cpf,''),'[^0-9]','','g') = $1`, [cpf]);
      erpUids = (us || []).map(r => String(r.uid));
    } catch (e) { /* ERP fora do ar → caixa vê só pontos */ }
  }
  const token = uuid().replace(/-/g, '');
  db.prepare(`INSERT INTO portal_caixa_sessao (token, empresa_id, colaborador_id, cpf, nome, papel, loja_id, erp_uid)
    VALUES (?,?,?,?,?,?,?,?)`).run(token, EMP, colab.id, cpf, colab.nome, papel, lojaIdSessao, erpUids.join(','));
  res.json({ ok: true, token, papel, nome: colab.nome, apelido: colab.apelido || null, loja: lojaNomeSessao || null, loja_id: lojaIdSessao || null, lojas: lojasAcesso, funcao: colab.funcao_nome || null, dataMinima: dataMin() });
});

// ── TRAVA DE PONTO (Joe 2026-12-05): só acessa o portal quem está com o ponto ABERTO ──
// Vale p/ TODO o portal (caixa + gerente + faturamento). Fail-closed: se o Tangerino não
// confirmar a batida aberta, bloqueia. Isentos: o ESCRITÓRIO — AUTOMÁTICO pela loja base
// (ehEscritorio: loja_id='loja-escritorio') + a lista manual 'portal_ponto_isento_cpfs' como extra.
// Gerente/liderança de loja NÃO é isento — bate ponto como todo mundo (Joe 2026-12-05): só quem é
// do escritório acessa a qualquer momento.
const pontoCache = new Map(); // colaborador_id -> { r, ts }
const PONTO_TTL = 150000;     // 2,5 min (não martela a API do Tangerino a cada request)
function pontoIsento(cpf) {
  try {
    const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_ponto_isento_cpfs'").get(EMP);
    return !!(r && String(r.valor || '').split(',').map(soDig).includes(cpf));
  } catch (e) { return false; }
}
// ESCRITÓRIO é isento AUTOMATICAMENTE (Joe 2026-12-10): quem tem a loja base = Escritório
// (supervisão/RH/direção/compras/marketing...) não bate ponto em loja — não pode cair na trava.
// Antes dependia de adicionar o CPF na lista manual acima e o do escritório ficava de fora.
// NÃO usamos funcao.escritorio porque GERENTE também é escritorio=1 e trabalha NA loja (bate ponto).
function ehEscritorio(colaboradorId) {
  try {
    const r = db.prepare(`SELECT c.loja_id AS lid, l.nome AS lnome FROM colaboradores c
      LEFT JOIN lojas l ON l.id = c.loja_id WHERE c.id = ?`).get(colaboradorId);
    if (!r) return false;
    return r.lid === 'loja-escritorio' || String(r.lnome || '').trim().toLowerCase() === 'escritório';
  } catch (e) { return false; }
}
// Liga/desliga a trava inteira (config 'portal_trava_ponto'; default LIGADA). Reversível sem deploy.
function travaPontoLigada() {
  try { const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_trava_ponto'").get(EMP); return !(r && String(r.valor) === '0'); }
  catch (e) { return true; }
}
async function statusPonto(colaboradorId, tangerinoId) {
  const c = pontoCache.get(colaboradorId);
  if (c && Date.now() - c.ts < PONTO_TTL) return c.r;
  const r = await tang.pontoAberto(tangerinoId); // lança se a API falhar (→ fail-closed no chamador)
  pontoCache.set(colaboradorId, { r, ts: Date.now() });
  return r;
}

// middleware: exige uma sessão de portal válida (token emitido em /acesso) + ponto aberto.
async function exigePortal(req, res, next) {
  const tok = String(req.get('x-portal') || req.query.portal || '');
  const s = tok && db.prepare('SELECT * FROM portal_caixa_sessao WHERE token=? AND empresa_id=?').get(tok, EMP);
  if (!s) return res.status(401).json({ erro_acesso: true, erro: 'Entre com seu CPF para continuar.' });
  req.portal = s;
  // Trava de ponto — escritório é isento (automático pela loja base) + lista manual de CPF
  if (travaPontoLigada() && !pontoIsento(s.cpf) && !ehEscritorio(s.colaborador_id)) {
    if (!tang.habilitado()) return res.status(423).json({ ponto_bloqueado: true, erro: 'Controle de ponto indisponível no momento. Tente novamente em instantes.' });
    const colab = db.prepare('SELECT tangerino_id FROM colaboradores WHERE id=?').get(s.colaborador_id);
    if (!colab || !colab.tangerino_id) return res.status(423).json({ ponto_bloqueado: true, erro: 'Seu cadastro não está vinculado ao ponto. Procure o RH.' });
    try {
      const r = await statusPonto(s.colaborador_id, colab.tangerino_id);
      if (!r.aberto) {
        const msg = r.motivo === 'fora'
          ? 'Seu ponto está fechado (almoço/saída). Bata a entrada para acessar o portal.'
          : 'Você precisa estar com o ponto aberto (bater a entrada) para acessar o portal.';
        return res.status(423).json({ ponto_bloqueado: true, erro: msg });
      }
    } catch (e) {
      return res.status(423).json({ ponto_bloqueado: true, erro: 'Não foi possível validar seu ponto agora. Tente novamente em instantes.' });
    }
  }
  next();
}
function soGerente(req, res, next) { if (req.portal.papel !== 'gerente') return res.status(403).json({ erro: 'Disponível só para o gerente da loja.' }); next(); }
const hojeISO = () => new Date().toISOString().slice(0, 10);
const diasAtras = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

// ── CAIXA: meus pontos + minhas diferenças de caixa ──
router.get('/meu-resumo', exigePortal, async (req, res) => {
  const s = req.portal;
  // pontos (saldo + extrato)
  const lanc = db.prepare(`SELECT tipo, descricao, pontos, competencia, criado_em FROM pontos_lancamentos
    WHERE empresa_id=? AND colaborador_id=? ORDER BY criado_em DESC LIMIT 60`).all(EMP, s.colaborador_id);
  const saldo = db.prepare(`SELECT COALESCE(SUM(pontos),0) saldo FROM pontos_lancamentos WHERE empresa_id=? AND colaborador_id=?`).get(EMP, s.colaborador_id).saldo;
  // diferenças de caixa do operador em TODAS as lojas (a pessoa roda em várias) — filtradas pelo erp_uid.
  // Filtros opcionais: de/ate (período) e lojas (CSV de loja_id, múltipla). Default = mês atual.
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const fim = re.test(req.query.ate || '') ? req.query.ate : hojeISO();
  const dmin = dataMin();
  let ini = re.test(req.query.de || '') ? req.query.de : (hojeISO().slice(0, 8) + '01');
  if (dmin && ini < dmin) ini = dmin; // trava: o caixa só consulta a partir da data mínima
  const lojasSel = new Set(String(req.query.lojas || '').split(',').map(x => x.trim()).filter(Boolean));
  let diferencas = [], resumoDif = { faltas: 0, sobras: 0, valorFalta: 0, valorSobra: 0 }, lojasOperou = [], opNome = '', diferencaCobrar = 0;
  const uids = new Set(String(s.erp_uid || '').split(',').filter(Boolean));
  const nomeSelf = String(s.nome || '').trim().toLowerCase();
  if ((uids.size || nomeSelf) && habilitado()) {
    try {
      const q = await tes.quebras(EMP, { ini, fim, lojaId: '' }); // TODAS as lojas
      const todas = q.quebras || [];
      // nomes deste operador no ERP (ligados ao erp_uid) + nome do cadastro — p/ casar a diferença AVULSA,
      // que não tem operadorId (vem com operador por nome). Demanda 6: erro de etiqueta precisa chegar aqui no portal do CPF.
      const nomesOk = new Set(); if (nomeSelf) nomesOk.add(nomeSelf);
      todas.forEach(x => { if (x.operadorId && uids.has(String(x.operadorId)) && x.operador) nomesOk.add(x.operador.trim().toLowerCase()); });
      let rows = todas.filter(x => (x.operadorId && uids.has(String(x.operadorId))) || (x.avulso && x.operador && nomesOk.has(x.operador.trim().toLowerCase())));
      const lm = {}; rows.forEach(x => { if (x.lojaId) lm[x.lojaId] = x.loja; });
      lojasOperou = Object.entries(lm).map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
      if (lojasSel.size) rows = rows.filter(x => x.lojaId && lojasSel.has(x.lojaId));
      opNome = rows[0] ? rows[0].operador : '';
      diferencas = rows.map(x => ({ data: x.data, valor: x.valor, tipo: x.tipo, loja: x.loja, lojaId: x.lojaId, relevante: x.relevante, valorApurado: x.valorApurado, observacao: x.observacao, origem: x.origem, cobranca: x.cobranca?.status || null }));
      diferencas.forEach(d => { if (d.tipo === 'falta') { resumoDif.faltas++; resumoDif.valorFalta += Math.abs(d.valor); } else { resumoDif.sobras++; resumoDif.valorSobra += Math.abs(d.valor); } });
      // "diferença a ser cobrada": junta falta+sobra com |valor efetivo| > 5 (sobra entra negativo) → total único.
      // Correção de cartão TAMBÉM entra quando passa da média (Joe 2026-12-01), igual a uma diferença normal.
      diferencas.forEach(d => { const ef = d.valorApurado != null ? Number(d.valorApurado) : Number(d.valor) || 0; if (Math.abs(ef) > 5 || d.origem === 'etiqueta') diferencaCobrar -= Math.abs(ef); });
      diferencaCobrar = Math.round(diferencaCobrar * 100) / 100;
      resumoDif.valorFalta = Math.round(resumoDif.valorFalta * 100) / 100; resumoDif.valorSobra = Math.round(resumoDif.valorSobra * 100) / 100;
    } catch (e) { /* ERP indisponível → mostra só pontos */ }
  }
  // pontos do operador NO PERÍODO filtrado (soma) + valores das regras automáticas (p/ pontos por diferença).
  let pontosPeriodo = 0, regrasAuto = null;
  try { regrasAuto = cpontos.regrasAuto(EMP); } catch (e) { /* */ }
  if (uids.size && habilitado()) {
    try {
      const rk = await cpontos.rankingPontos(EMP, { ini, fim, lojaId: '' });
      const alvo = String(opNome || s.nome).trim().toLowerCase();
      const o = (rk.ranking || []).find(x => (x.operador || '').trim().toLowerCase() === alvo) || (rk.ranking || []).find(x => (x.operador || '').trim().toLowerCase() === String(s.nome).trim().toLowerCase());
      pontosPeriodo = o ? o.total : 0;
    } catch (e) { /* */ }
  }
  // LÍQUIDO por dia (automático das diferenças pelo apurado + manual lançado) — mesma info da gestão.
  if (regrasAuto && diferencas.length) {
    const limiar = regrasAuto.limiar;
    const faixa = a => a <= 30 ? regrasAuto.ate30 : a <= 100 ? regrasAuto.de30a100 : regrasAuto.acima100;
    const diasCorr = new Set(diferencas.filter(d => d.origem === 'correcao_cartao').map(d => d.data)); // dias sem +2 de acerto
    const corrAplicada = new Set(); // correção de cartão: só -1 por dia (Joe 2026-12-03)
    const autoByDay = {}, manByDay = {};
    diferencas.forEach(d => {
      if (d.avulso) return;                                                                            // diferença avulsa (inclui erro de etiqueta) NÃO pontua — igual à gestão (demanda 6)
      const a = Math.abs(Number(d.valorApurado != null ? d.valorApurado : d.valor) || 0);
      let p = 0;
      if (d.origem === 'correcao_cartao') { if (corrAplicada.has(d.data)) p = 0; else { p = (regrasAuto.correcao || 0); corrAplicada.add(d.data); } } // só -1 por dia, nunca +2/faixa
      else if (a <= limiar) p = diasCorr.has(d.data) ? 0 : regrasAuto.acerto;                          // acerto, salvo se teve correção no dia
      else p = faixa(a);
      autoByDay[d.data] = (autoByDay[d.data] || 0) + p;
    });
    try { db.prepare(`SELECT data, SUM(pontos) pontos FROM caixa_pontos_lancamento WHERE empresa_id=? AND operador_nome=? AND data>=? AND data<=? GROUP BY data`).all(EMP, opNome || s.nome, ini, fim).forEach(r => { manByDay[r.data] = Number(r.pontos) || 0; }); } catch (e) { /* */ }
    diferencas.forEach(d => { d.pontosDia = (autoByDay[d.data] || 0) + (manByDay[d.data] || 0); });
  }
  // justificativas que ESTE operador já mandou no período (demanda 10) — anexa à diferença pela data.
  try {
    const js = db.prepare(`SELECT id, ref_data, ref_valor, texto, visto, criado_em FROM tesouraria_justificativa
      WHERE empresa_id=? AND operador=? AND (ref_data IS NULL OR (ref_data>=? AND ref_data<=?)) ORDER BY criado_em DESC`).all(EMP, opNome || s.nome, ini, fim);
    const byDia = {}; js.forEach(j => { if (j.ref_data) { (byDia[j.ref_data] = byDia[j.ref_data] || []).push(j); } });
    diferencas.forEach(d => { if (byDia[d.data] && byDia[d.data].length) d.justificativa = byDia[d.data][0].texto; });
  } catch (e) { /* sem tabela: segue */ }
  res.json({ ok: true, nome: s.nome, opNome: opNome || s.nome, papel: s.papel, loja_id: s.loja_id, colaborador_id: s.colaborador_id, periodo: { ini, fim }, dataMinima: dmin,
    pontos: { saldo, periodo: pontosPeriodo, lancamentos: lanc },
    diferencas, resumoDif, diferencaCobrar, pontosPeriodo, regrasAuto, lojasOperou, erpVinculado: uids.size > 0 });
});

// CAIXA (demanda 10): justificar uma diferença/pontuação minha. A justificativa volta pra gestão
// (aba Diferença de Caixa). Amarra no operador da sessão + a referência (data/valor/tipo/loja).
router.post('/justificar', exigePortal, (req, res) => {
  const s = req.portal, b = req.body || {};
  const texto = String(b.texto || '').trim();
  if (!texto) return res.status(400).json({ erro: 'Escreva a justificativa.' });
  if (texto.length > 1500) return res.status(400).json({ erro: 'Justificativa muito longa.' });
  const refData = /^\d{4}-\d{2}-\d{2}$/.test(b.data || '') ? b.data : null;
  const id = uuid();
  db.prepare(`INSERT INTO tesouraria_justificativa (id, empresa_id, cpf, operador, loja_id, ref_data, ref_valor, ref_tipo, texto, visto)
    VALUES (?,?,?,?,?,?,?,?,?,0)`).run(id, EMP, s.cpf || null, (b.operador && String(b.operador).trim()) || s.nome, b.loja_id || s.loja_id || null, refData,
    b.valor != null && b.valor !== '' ? Number(b.valor) : null, b.tipo || 'ponto', texto);
  res.status(201).json({ ok: true, id });
});

// CAIXA: pontos do Caixa Destaque que EU fiz num dia (engine), inclui ajustes manuais. Sob demanda.
router.get('/meu-pontos-dia', exigePortal, async (req, res) => {
  const s = req.portal;
  const data = /^\d{4}-\d{2}-\d{2}$/.test(req.query.data || '') ? req.query.data : null;
  if (!data) return res.status(400).json({ erro: 'Informe a data.' });
  if (antesDoMin(data)) return res.json({ ok: false, bloqueado: true, dataMinima: dataMin() });
  if (!habilitado()) return res.json({ ok: false, erro: 'ERP indisponível.' });
  try { res.json(await cpontos.pontosDoDia(EMP, { operador: s.nome, data })); }
  catch (e) { res.status(502).json({ erro: e.message }); }
});

// ── GERENTE: caixas da loja no dia + anexos ──
router.get('/caixas', exigePortal, soGerente, async (req, res) => {
  const s = req.portal;
  const data = /^\d{4}-\d{2}-\d{2}$/.test(req.query.data || '') ? req.query.data : hojeISO();
  const lojas = gerenteLojas(req);          // lojas que este responsável pode ver (1, várias ou todas)
  const lojaAtual = gerenteLojaAtual(req);  // a escolhida (?loja=) ou a 1ª
  if (antesDoMin(data)) return res.json({ ok: true, data, loja_id: lojaAtual, lojas, bloqueado: true, dataMinima: dataMin(), sessoes: [], resumo: null, pessoal: [], anexos: [] });
  let sessoes = [], resumo = null, pessoal = [];
  // SEMPRE escopado na loja ATUAL. Sem loja NÃO cai para "todas" (unisEmpresa('') devolveria tudo) —
  // melhor mostrar vazio + aviso do que vazar diferenças de outra loja.
  if (habilitado() && lojaAtual) {
    try { const c = await tes.conferenciaCaixa(EMP, { data, lojaId: lojaAtual }); if (c.ok) { sessoes = c.sessoes || []; resumo = c.resumo; } }
    catch (e) { /* ERP fora do ar */ }
    // PESSOAL DO DIA: cada operador que operou caixa no dia, com a diferença (quebra de CASH) e os pontos
    // do Caixa Destaque do próprio dia — a mesma apuração da gestão, escopada na loja atual.
    try {
      const [q, rk] = await Promise.all([
        tes.quebras(EMP, { ini: data, fim: data, lojaId: lojaAtual }).catch(() => ({ quebras: [] })),
        cpontos.rankingPontos(EMP, { ini: data, fim: data, lojaId: lojaAtual }).catch(() => ({ ranking: [] })),
      ]);
      const norm = x => String(x || '').trim().toLowerCase();
      const limiar = (() => { try { return cpontos.regrasAuto(EMP).limiar; } catch (e) { return 5; } })();
      const difByOp = new Map();   // diferença de CASH (quebra de fechamento)
      const corrByOp = new Map();  // correção de cartão do dia (−1 ponto; entra como diferença se passar da média)
      (q.quebras || []).forEach(d => {
        if (d.origem === 'correcao_cartao') {
          const k = norm(d.operador); const a = Math.abs(Number(d.valorApurado != null ? d.valorApurado : d.valor) || 0);
          const o = corrByOp.get(k) || { n: 0, maiorAbs: 0, valor: 0, tipo: null, valorApurado: null, entra: false };
          o.n++; if (a >= o.maiorAbs) { o.maiorAbs = a; o.valor = d.valor; o.tipo = d.tipo; o.valorApurado = d.valorApurado; } o.entra = o.entra || a > limiar;
          corrByOp.set(k, o); return;
        }
        difByOp.set(norm(d.operador), { valor: d.valor, tipo: d.tipo, valorApurado: d.valorApurado, observacao: d.observacao || null, cobranca: d.cobranca?.status || null });
      });
      const ptByOp = new Map();
      (rk.ranking || []).forEach(o => ptByOp.set(norm(o.operador), { total: Number(o.total) || 0, criterios: o.criterios || [] }));
      const porNome = new Map();
      (sessoes || []).forEach(se => { const k = norm(se.operador); if (!porNome.has(k)) porNome.set(k, { operador: se.operador, operadorId: se.operadorId, caixas: 0, fechados: 0, comSessao: true }); const o = porNome.get(k); o.caixas++; if (se.fechado) o.fechados++; });
      // inclui quem teve diferença/correção/pontos mas não apareceu em sessão (ex.: diferença avulsa)
      for (const k of new Set([...difByOp.keys(), ...corrByOp.keys(), ...ptByOp.keys()])) {
        if (!porNome.has(k)) { const nome = (rk.ranking || []).find(o => norm(o.operador) === k)?.operador || (q.quebras || []).find(d => norm(d.operador) === k)?.operador || '—'; porNome.set(k, { operador: nome, operadorId: null, caixas: 0, fechados: 0, comSessao: false }); }
      }
      pessoal = [...porNome.entries()].map(([k, o]) => ({ ...o, diferenca: difByOp.get(k) || null, correcao: corrByOp.get(k) || null, pontos: ptByOp.get(k)?.total ?? 0, criterios: ptByOp.get(k)?.criterios || [] }))
        .sort((a, b) => b.pontos - a.pontos || a.operador.localeCompare(b.operador));
    } catch (e) { /* ERP fora: segue sem o pessoal */ }
  }
  const anx = anexosDoDia(lojaAtual, data);
  const lojaNome = (lojas.find(l => l.id === lojaAtual) || {}).nome || null;
  res.json({ ok: true, data, loja_id: lojaAtual, loja_nome: lojaNome, lojas, semLoja: !lojaAtual, sessoes, resumo, pessoal, anexos: anx });
});

function anexosDoDia(lojaId, data) {
  const rows = db.prepare(`SELECT id, tipo, data, descricao, valor, nome, tipo_mime, criado_em FROM tesouraria_anexo
    WHERE empresa_id=? AND loja_id=? AND data=? ORDER BY criado_em DESC`).all(EMP, lojaId || '', data);
  return rows.map(r => ({ id: r.id, tipo: r.tipo, data: r.data, descricao: r.descricao, valor: r.valor, nome: r.nome, tem_foto: !!r.tipo_mime, criado_em: r.criado_em }));
}

// ── GERENTE: indicadores do dia da loja (cancelamentos, estornos, erros de cartão, atendimento top) ──
// Mesmos dados da tela de gestão (/tesouraria/loja-painel), escopados na loja do gerente.
router.get('/indicadores', exigePortal, soGerente, async (req, res) => {
  const data = /^\d{4}-\d{2}-\d{2}$/.test(req.query.data || '') ? req.query.data : hojeISO();
  const lojaAtual = gerenteLojaAtual(req);
  if (antesDoMin(data)) return res.json({ data, loja_id: lojaAtual, erp: false, bloqueado: true, dataMinima: dataMin() });
  if (!habilitado() || !lojaAtual) return res.json({ data, loja_id: lojaAtual, erp: false, semLoja: !lojaAtual }); // sem loja = sem indicadores (nunca todas)
  try {
    const nada = () => null;
    const [ind, canc, corr, cup] = await Promise.all([
      Promise.resolve().then(() => tes.indicadoresSetor(EMP, { ini: data, fim: data, lojaId: lojaAtual })).catch(nada),
      Promise.resolve().then(() => tes.cancelamentos(EMP, { ini: data, fim: data, lojaId: lojaAtual })).catch(nada),
      Promise.resolve().then(() => cc.correcoes(EMP, { ini: data, fim: data, lojaId: lojaAtual })).catch(nada),
      Promise.resolve().then(() => tes.cuponsPorOperador(EMP, { ini: data, fim: data, lojaId: lojaAtual })).catch(nada),
    ]);
    const top = (cup && cup.operadores && cup.operadores[0]) || null;
    res.json({
      data, loja_id: lojaAtual,
      cancelamentos: { qtd: (ind && ind.cancelamentos && ind.cancelamentos.qtd) || (canc && canc.resumo && canc.resumo.total) || 0, taxa: (ind && ind.cancelamentos && ind.cancelamentos.taxa) != null ? ind.cancelamentos.taxa : null, fora: (canc && canc.resumo && canc.resumo.fora) || 0, valorFora: (canc && canc.resumo && canc.resumo.valorFora) || 0 },
      estornos: { qtd: (ind && ind.estornos && ind.estornos.qtd) || 0, taxa: (ind && ind.estornos && ind.estornos.taxa) != null ? ind.estornos.taxa : null },
      cartaoErros: { qtd: (corr && corr.total) || 0, trocaDeForma: (corr && corr.trocaDeForma) || 0 },
      atendimento: top ? { operador: top.operador, cupons: top.cupons, valor: top.valor } : null,
    });
  } catch (e) { res.json({ data, loja_id: lojaAtual, erro: 'Indicadores indisponíveis.' }); }
});

// ── GERENTE (demanda 9): DETALHE de um indicador do dia (cancelamentos, estornos, erros de cartão).
// Clicar no card abre a lista — sem precisar ir no "Atendimento TOP". Escopado na loja do gerente.
router.get('/indicadores-detalhe', exigePortal, soGerente, async (req, res) => {
  const data = /^\d{4}-\d{2}-\d{2}$/.test(req.query.data || '') ? req.query.data : hojeISO();
  const tipo = String(req.query.tipo || '');
  const lojaAtual = gerenteLojaAtual(req);
  if (antesDoMin(data)) return res.json({ tipo, data, bloqueado: true, dataMinima: dataMin(), itens: [] });
  if (!habilitado() || !lojaAtual) return res.json({ tipo, data, erp: false, semLoja: !lojaAtual, itens: [] });
  try {
    let itens = [];
    if (tipo === 'cancelamentos') {
      const c = await tes.cancelamentos(EMP, { ini: data, fim: data, lojaId: lojaAtual });
      itens = (c.cancelamentos || []).map(x => ({ data: x.data, valor: x.valor, caixa: x.caixa || '—', autoriz: x.gerente || '—', situacao: x.situacao }));
    } else if (tipo === 'estornos') {
      const e = await tes.estornosLista(EMP, { ini: data, fim: data, lojaId: lojaAtual });
      itens = (e.itens || []).map(x => ({ data: x.data, valor: x.valor, operador: x.operador, motivo: x.motivo }));
    } else if (tipo === 'cartao') {
      const c = await cc.correcoes(EMP, { ini: data, fim: data, lojaId: lojaAtual });
      itens = (c.itens || []).map(x => ({ data: x.data, valor: x.valor, operador: x.operador, troca: x.troca, quem: x.quem }));
    } else {
      return res.status(400).json({ erro: 'Indicador inválido.' });
    }
    res.json({ ok: true, tipo, data, loja_id: lojaAtual, itens });
  } catch (e) { res.json({ tipo, data, erro: 'Detalhe indisponível.', itens: [] }); }
});

// ── GERENTE: Orçamento da loja (verba × gasto × saldo do mês, SEMPRE visível) + despesas do Alpha 7
// lançadas na conta "Orçamento - <loja>" pra comprovar. Exclui contas "ADM …" (essas são do escritório).
router.get('/orcamento', exigePortal, soGerente, async (req, res) => {
  const data = /^\d{4}-\d{2}-\d{2}$/.test(req.query.data || '') ? req.query.data : hojeISO();
  const lojaAtual = gerenteLojaAtual(req);
  if (antesDoMin(data)) return res.json({ data, erp: false, resumo: null, lancamentos: [], bloqueado: true, dataMinima: dataMin() });
  const unis = lojaAtual ? unisEmpresa(EMP, lojaAtual) : []; // sem loja NÃO busca todas as lojas
  if (!habilitado() || !lojaAtual || !unis.length) return res.json({ data, erp: false, resumo: null, lancamentos: [], semLoja: !lojaAtual });
  try {
    // Mês da data escolhida: do dia 1 ao último dia do mês. O responsável vê os lançamentos da conta
    // "Orçamento - <loja>" lançados no ERP (mesma tabela que a gestão vê) e comprova cada um com 1+ anexos.
    const mesIni = data.slice(0, 8) + '01';
    const dd = new Date(data + 'T12:00:00');
    const fim = new Date(dd.getFullYear(), dd.getMonth() + 1, 0);
    const mesFim = `${fim.getFullYear()}-${String(fim.getMonth() + 1).padStart(2, '0')}-${String(fim.getDate()).padStart(2, '0')}`;
    const resumoAll = await orcErp.orcamentoResumo(unis, { de: mesIni, ate: mesFim }).catch(() => []);
    const contasOk = (resumoAll || []).filter(r => !ehContaAdm(r.conta));
    const resumo = contasOk.map(r => {
      const verba = Number(r.verba) || 0, gasto = Number(r.gasto) || 0;
      return { conta: r.conta, verba, gasto, saldo: Number(r.saldo) || 0, nGastos: Number(r.n_gastos) || 0, consumido: verba > 0 ? Math.round(gasto / verba * 100) : null };
    })[0] || null;
    // Só os lançamentos DO MÊS escolhido (o responsável filtra por mês). Mês sem lançamento vem vazio
    // — NÃO cai mais no extrato geral da conta, pra não misturar datas de outros meses.
    const contaId = contasOk[0] ? contasOk[0].conta_id : null;
    let lancamentos = [], fallback = false;
    if (contaId) {
      lancamentos = await orcErp.orcamentoMovimento(unis, { de: mesIni, ate: mesFim, contas: String(contaId) }).catch(() => []);
    }
    // Comprovação: 1+ anexos por lançamento (ref_orcamento = id do movimento do ERP), só os desta loja.
    const anexosPorMov = {};
    const ids = lancamentos.filter(l => !l.credito).map(l => String(l.mov_id));
    if (ids.length) {
      db.prepare(`SELECT id, ref_orcamento, nome, tipo_mime FROM tesouraria_anexo WHERE empresa_id=? AND loja_id=? AND ref_orcamento IN (${ids.map(() => '?').join(',')})`)
        .all(EMP, lojaAtual, ...ids)
        .forEach(a => { const k = String(a.ref_orcamento); (anexosPorMov[k] = anexosPorMov[k] || []).push({ id: a.id, nome: a.nome, temFoto: !!a.tipo_mime }); });
    }
    res.json({
      data, erp: true, resumo, fallback, mesFim,
      lancamentos: lancamentos.map(l => ({
        mov_id: String(l.mov_id), data: l.data, tipo: l.tipo, credito: !!l.credito,
        valor: Number(l.valor) || 0, plano_contas: l.plano_contas, descricao: l.descricao,
        numerodocumento: l.numerodocumento, usuario: l.usuario, anexos: anexosPorMov[String(l.mov_id)] || [],
      })),
    });
  } catch (e) { res.json({ data, erp: false, resumo: null, lancamentos: [], erro: 'Orçamento indisponível.' }); }
});
// gerente comprova uma despesa lançada na conta Orçamento do Alpha 7 (anexa foto; vincula por ref_orcamento)
router.post('/orcamento/comprovar', exigePortal, soGerente, (req, res) => {
  const s = req.portal, b = req.body || {};
  const lojaAtual = gerenteLojaAtual(req); // loja escolhida (body.loja), validada contra as do responsável
  if (!b.ref_orcamento) return res.status(400).json({ erro: 'Falta a despesa do orçamento.' });
  if (!b.dados) return res.status(400).json({ erro: 'Anexe a foto/arquivo.' });
  // 1+ anexos por lançamento: cada comprovante vira uma linha (não trava mais o 2º).
  const data = /^\d{4}-\d{2}-\d{2}$/.test(b.data || '') ? b.data : hojeISO();
  const id = uuid();
  db.prepare(`INSERT INTO tesouraria_anexo (id,empresa_id,loja_id,data,tipo,descricao,valor,plano_contas,nome,tipo_mime,dados,origem,criado_por,ref_orcamento)
    VALUES (?,?,?,?,'orcamento',?,?,?,?,?,?,?,?,?)`).run(id, EMP, lojaAtual || '', data,
    b.descricao || 'Despesa do orçamento', numBR(b.valor), b.plano_contas || null,
    b.nome || 'comprovacao.jpg', b.tipo_mime || null, String(b.dados).slice(0, 8000000), 'portal', 'portal:' + s.nome, String(b.ref_orcamento));
  res.status(201).json({ ok: true, id });
});

// gerente anexa um depósito / despesa / recarga da loja dele (mesma tabela do fechamento da gestão)
router.post('/anexo', exigePortal, soGerente, (req, res) => {
  const s = req.portal; const b = req.body || {};
  const lojaAtual = gerenteLojaAtual(req); // loja escolhida (body.loja), validada contra as do responsável
  const data = /^\d{4}-\d{2}-\d{2}$/.test(b.data || '') ? b.data : hojeISO();
  if (antesDoMin(data)) return res.status(403).json({ erro: 'Data anterior ao início do controle (' + (dataMin() || '').split('-').reverse().join('/') + '). Não é possível anexar nessa data.' });
  if (!['deposito', 'despesa', 'recarga'].includes(b.tipo)) return res.status(400).json({ erro: 'Tipo inválido.' });
  if (!b.dados) return res.status(400).json({ erro: 'Anexe o arquivo/foto.' });
  const ROT = { deposito: 'depósito', despesa: 'despesa', recarga: 'recarga' };
  if (b.tipo !== 'despesa') { // despesa pode ter várias no dia; depósito/recarga só uma
    const ja = db.prepare(`SELECT 1 FROM tesouraria_anexo WHERE empresa_id=? AND loja_id=? AND data=? AND tipo=? LIMIT 1`).get(EMP, lojaAtual || '', data, b.tipo);
    if (ja) return res.status(409).json({ erro: `Já existe ${ROT[b.tipo]} anexado para esta loja em ${data.split('-').reverse().join('/')}. Exclua o anterior para anexar outro.` });
  }
  const id = uuid();
  db.prepare(`INSERT INTO tesouraria_anexo (id,empresa_id,loja_id,data,tipo,descricao,valor,nome,tipo_mime,dados,origem,criado_por)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, EMP, lojaAtual || '', data, b.tipo, b.descricao || null, numBR(b.valor),
      b.nome || (b.tipo + '.jpg'), b.tipo_mime || null, String(b.dados).slice(0, 8000000), 'portal', 'portal:' + s.nome);
  res.status(201).json({ ok: true, id });
});

// valida que o anexo é de ALGUMA loja que este responsável pode ver (não só da loja atual).
function anexoDoEscopo(req, id) {
  const a = db.prepare('SELECT loja_id FROM tesouraria_anexo WHERE id=? AND empresa_id=?').get(id, EMP);
  if (!a) return null;
  const lojas = gerenteLojas(req).map(l => l.id);
  return lojas.includes(String(a.loja_id || '')) ? a : false;
}
router.delete('/anexo/:id', exigePortal, soGerente, (req, res) => {
  const a = anexoDoEscopo(req, req.params.id);
  if (a === false) return res.status(403).json({ erro: 'Anexo de outra loja.' });
  if (!a) return res.status(404).json({ erro: 'Anexo não encontrado.' });
  db.prepare('DELETE FROM tesouraria_anexo WHERE id=? AND empresa_id=?').run(req.params.id, EMP);
  res.json({ ok: true });
});
// corrigir a DATA de um anexo (lançou no dia errado) — gerente, só das lojas dele.
router.put('/anexo/:id/data', exigePortal, soGerente, (req, res) => {
  const a = anexoDoEscopo(req, req.params.id);
  if (a === false) return res.status(403).json({ erro: 'Anexo de outra loja.' });
  if (!a) return res.status(404).json({ erro: 'Anexo não encontrado.' });
  const nova = String((req.body || {}).data || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nova)) return res.status(400).json({ erro: 'Data inválida.' });
  if (antesDoMin(nova)) return res.status(400).json({ erro: 'Data anterior ao mínimo permitido.' });
  db.prepare('UPDATE tesouraria_anexo SET data=? WHERE id=? AND empresa_id=?').run(nova, req.params.id, EMP);
  res.json({ ok: true, data: nova });
});

// visualizar o anexo (gerente, só da própria loja)
router.get('/anexo/:id/arquivo', exigePortal, soGerente, (req, res) => {
  const a = db.prepare('SELECT loja_id, nome, tipo_mime, dados FROM tesouraria_anexo WHERE id=? AND empresa_id=?').get(req.params.id, EMP);
  const lojas = gerenteLojas(req).map(l => l.id);
  if (!a || !lojas.includes(String(a.loja_id || ''))) return res.status(404).end();
  if (!a.dados) return res.status(404).end();
  res.setHeader('Content-Type', a.tipo_mime || 'application/octet-stream');
  res.end(Buffer.from(String(a.dados).replace(/^data:[^,]+,/, ''), 'base64'));
});

// ── FATURAMENTO (Joe 2026-12-05) — gated pela trava de ponto (exigePortal) ──
// Gerente: faturamento da(s) loja(s) dele no mês. Vendedor/caixa: o faturamento INDIVIDUAL dele.
router.get('/faturamento', exigePortal, async (req, res) => {
  const s = req.portal;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || (hoje.getMonth() + 1);
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  if (!habilitado()) return res.json({ ok: false, erro: 'Faturamento indisponível (ERP fora do ar).' });
  try {
    if (s.papel === 'gerente') {
      const lojas = gerenteLojas(req); // [{id,nome}]
      const out = [];
      for (const l of lojas) {
        let total = 0; try { total = await vendasErp.totalLojaMes(l.id, mes, ano); } catch (e) { /* loja sem ERP */ }
        out.push({ loja_id: l.id, loja: l.nome, total: Number(total) || 0 });
      }
      out.sort((a, b) => b.total - a.total);
      return res.json({ ok: true, papel: 'gerente', mes, ano, lojas: out, total_rede: out.reduce((a, l) => a + l.total, 0) });
    }
    // vendedor/caixa: individual (precisa de erp_pessoa_id no cadastro)
    const g = await vendasErp.vendasGruposVendedor(s.colaborador_id, mes, ano);
    const grupos = Object.entries(g).filter(([k]) => !['outros', 'total'].includes(k)).map(([k, v]) => ({ grupo: k, valor: Number(v) || 0 })).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor);
    return res.json({ ok: true, papel: 'vendedor', mes, ano, total: Number(g.total) || 0, grupos });
  } catch (e) {
    return res.json({ ok: false, erro: 'Não foi possível calcular o faturamento agora.' });
  }
});

// ── ACOMPANHAMENTO DE VENDAS (Meus Alvos) — tela PADRÃO do colaborador no portal unificado. (Joe 2026-12-10)
// Mesma montagem do /vendas/meu-premio (meta/venda/faixa/premiação + indicadores). Gated pela trava de ponto.
router.get('/meu-premio', exigePortal, async (req, res) => {
  const s = req.portal;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || (hoje.getMonth() + 1);
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  try {
    const premio = await require('./vendas').montarMeuPremio(EMP, s.colaborador_id, s.loja_id, mes, ano);
    res.json({ ok: true, nome: s.nome, primeiro_nome: String(s.nome || '').split(' ')[0], mes, ano, ...premio });
  } catch (e) { console.error('[portalCaixa/meu-premio]', e.message); res.status(500).json({ ok: false, erro: 'Falha ao montar o acompanhamento de vendas.' }); }
});

// ── "MEUS ALVOS" rico no portal unificado — reaproveita os MESMOS handlers do app autenticado,
//    montando req.usuario a partir da sessão do portal (CPF). Traz rankings/competições/PBM iguais. (Joe 2026-12-10)
function usuarioDaSessao(s) {
  return { empresa_id: EMP, id: s.colaborador_id, loja_id: s.loja_id, nome: s.nome,
    funcao: s.papel === 'gerente' ? 'Gerente' : 'Vendedor',
    premiacao_gestao: s.papel === 'gerente' ? 'gerente' : null };
}
// resolve o handler em TEMPO DE REQUEST (require lazy) → sem risco de require circular na carga.
const comoUsuario = (mod, fn) => (req, res) => { req.usuario = usuarioDaSessao(req.portal); return require(mod)[fn](req, res); };
router.get('/metas-minhas', exigePortal, comoUsuario('./metas', 'minhasHandler'));
router.get('/competicoes-minhas', exigePortal, comoUsuario('./competicoes', 'minhasHandler'));
router.get('/competicoes/:id/ranking', exigePortal, comoUsuario('./competicoes', 'rankingHandler'));
router.get('/minha-posicao', exigePortal, comoUsuario('./certificados', 'minhaPosicaoHandler'));
router.get('/meu-pbm', exigePortal, comoUsuario('./vendas', 'meuPbmHandler'));
router.post('/pbm-justificar', exigePortal, comoUsuario('./vendas', 'pbmJustificarHandler'));

module.exports = router;

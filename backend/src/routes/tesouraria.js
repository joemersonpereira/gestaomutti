// tesouraria.js — Módulo Tesouraria: quebras de caixa (cobrança do operador) + indicadores do setor.
const express = require('express');
const router = express.Router();
const { auth, exigePerfil } = require('../middleware/auth');
const { lojasEmpresa } = require('../lib/escopoCompras');
const t = require('../lib/tesourariaErp');
const db = require('../db/connection');
const { v4: uuidv4 } = require('uuid');
const fsNode = require('fs');
const pathNode = require('path');
const { erpQuery } = require('../db/erp');
const cc = require('../lib/conciliacaoCartao'); // erros de cartão (correções) p/ o painel da loja
const cpontos = require('../lib/caixaPontos'); // Caixa Destaque por pontos (ranking trimestral + avulso)
const orcErp = require('../lib/orcamentoErp'); // movimento do orçamento no Alpha 7 (p/ cruzar a despesa do gerente)
const metas = require('../lib/tesourariaMetas'); // metas do setor (alvo cadastrável + realizado automático)
const { unisEmpresa } = require('../lib/escopoCompras');

// Chefe de tesouraria + gestão (veem tudo, todas as lojas). O GERENTE também acessa, mas SÓ a parte
// de anexar depósitos/despesas e SÓ as lojas configuradas pra ele (colaborador_lojas). Os indicadores
// e quebras de caixa continuam só da gestão (middleware soGestao nas rotas de análise).
const GESTAO_TES = ['Diretor Geral', 'Gestor Geral', 'Controladoria', 'Tesouraria', 'Supervisor', 'Financeiro'];
const ACESSO_ANEXO = [...GESTAO_TES, 'Gerente', 'Subgerente'];
router.use(auth);
router.use(exigePerfil(...ACESSO_ANEXO));
// cache de ERP por rota (aplicado DEPOIS do soGestao, pra não vazar dado de gestão em cache hit).
// SERVE-STALE: o cache fica salvo e abre na hora; só recalcula com ?forcar=1 ou quando uma escrita que
// muda o relatório (diferença avulsa / cobrança) invalida. Anexos/lançamentos NÃO limpam o cache.
const { cacheMiddleware: _tesCacheMw, invalidarMiddleware: _tesInvMw } = require('../lib/erpCache');
const tesCache = _tesCacheMw('tes');
const tesInval = _tesInvMw('tes:'); // aplicar só nas rotas que mudam o que os relatórios do ERP mostram
const soGestao = exigePerfil(...GESTAO_TES); // bloqueia gerente nas telas de indicador/quebra
// Cadastro de META/PREMIAÇÃO: só Diretoria (ninguém edita a própria meta, nem a Tesouraria a dela).
const soDiretoriaMeta = exigePerfil('Diretor Geral', 'Gestor Geral');

const hoje = () => new Date().toISOString().slice(0, 10);
const primeiroDoMes = () => hoje().slice(0, 8) + '01';

// lojas que ESTE usuário pode operar na Tesouraria: gestão = todas; gerente = só as configuradas.
function lojasDoUsuario(req) {
  const todas = lojasEmpresa(req.usuario.empresa_id);
  if (GESTAO_TES.includes(req.usuario.funcao_nome) || req.usuario.lideranca) return todas;
  const ids = new Set(db.prepare('SELECT loja_id FROM colaborador_lojas WHERE colaborador_id=?').all(req.usuario.id).map(r => r.loja_id));
  if (req.usuario.loja_id) ids.add(req.usuario.loja_id);
  return todas.filter(l => ids.has(l.id));
}
function podeLoja(req, lojaId) { return !!lojaId && lojasDoUsuario(req).some(l => l.id === lojaId); }

router.get('/lojas', (req, res) => res.json({ lojas: lojasDoUsuario(req) }));

router.get('/config', soGestao, (req, res) => res.json(t.getConfig(req.usuario.empresa_id)));
router.post('/config', soDiretoriaMeta, (req, res) => res.json(t.setConfig(req.usuario.empresa_id, { limiar: req.body.limiar, pontosTopOperador: req.body.pontosTopOperador, pontosDescontoQuebra: req.body.pontosDescontoQuebra, pontosCaixaZerado: req.body.pontosCaixaZerado, escalaNotaCaixa: req.body.escalaNotaCaixa })));
// Motivos cadastráveis da diferença (aparecem ao perdoar/pagar).
// Conferência dos caixas (data finalizado até + observação por loja).
router.get('/conferencia', soGestao, (req, res) => res.json({ linhas: t.listConferencia(req.usuario.empresa_id) }));
router.put('/conferencia', soGestao, (req, res) => { try { res.json(t.setConferencia(req.usuario.empresa_id, { ...req.body, usuario: req.usuario })); } catch (e) { res.status(400).json({ erro: e.message }); } });
// Conferência POR PERÍODO: caixas + diferença por loja/dia (várias lojas, de/até) + a última data conferida.
router.get('/caixas-periodo', soGestao, tesCache, async (req, res) => {
  try {
    const re = /^\d{4}-\d{2}-\d{2}$/;
    const de = re.test(req.query.de || '') ? req.query.de : primeiroDoMes();
    const ate = re.test(req.query.ate || '') ? req.query.ate : hoje();
    const r = await t.caixasPeriodo(req.usuario.empresa_id, { lojas: req.query.lojas, ini: de, fim: ate });
    const conf = {}; t.listConferencia(req.usuario.empresa_id).forEach(c => { conf[c.loja_id] = c.finalizado_ate || null; });
    const linhas = (r.linhas || []).map(l => ({ ...l, conferidoAte: conf[l.loja_id] || null, conferido: !!(conf[l.loja_id] && String(conf[l.loja_id]) >= String(l.dia)) }));
    res.json({ de, ate, linhas });
  } catch (e) { res.status(503).json({ erro: 'ERP indisponível para a conferência por período.', detalhe: String(e.message || e) }); }
});
router.get('/motivos', soGestao, (req, res) => res.json({ motivos: t.getMotivos(req.usuario.empresa_id) }));
router.put('/motivos', soGestao, (req, res) => { try { res.json({ motivos: t.setMotivos(req.usuario.empresa_id, req.body.motivos) }); } catch (e) { res.status(400).json({ erro: e.message }); } });

// ── Responsáveis do portal (CPF → loja): quem acessa o LINK DETALHADO (gerente) travado numa loja ──
// Guardado em tesouraria_config 'portal_responsaveis' (JSON { "<cpf>": {loja, nome} }); aceita também
// valor string (loja) dos seeds antigos (migr 419). Só gestão cadastra. O portalCaixa lê esse mesmo mapa.
const _soDig = s => String(s || '').replace(/\D/g, '');
function _lerResponsaveis(emp) {
  try { const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_responsaveis'").get(emp); return r && r.valor ? (JSON.parse(r.valor) || {}) : {}; }
  catch (e) { return {}; }
}
function _salvarResponsaveis(emp, mapa) {
  db.prepare(`INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES (?, 'portal_responsaveis', ?)
    ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(emp, JSON.stringify(mapa));
}
function _nomeColabPorCpf(emp, cpf) {
  const c = db.prepare("SELECT nome FROM colaboradores WHERE empresa_id=? AND replace(replace(replace(COALESCE(cpf,''),'.',''),'-',''),' ','')=? AND COALESCE(ativo,1)=1").get(emp, cpf);
  return c ? c.nome : null;
}
// extrai os loja_ids de um valor do mapa (string | {loja} | {lojas:[...]|['*']}); '*'/'todas' = todas.
function _lojasDoValor(v, todasIds) {
  let ids = typeof v === 'string' ? [v] : (Array.isArray(v && v.lojas) ? v.lojas : (v && v.loja ? [v.loja] : []));
  const todas = ids.includes('*') || ids.includes('todas');
  if (todas) ids = todasIds.slice();
  return { ids: [...new Set(ids)], todas };
}
router.get('/portal-responsaveis', soGestao, (req, res) => {
  const emp = req.usuario.empresa_id;
  const mapa = _lerResponsaveis(emp);
  const lojas = lojasEmpresa(emp); const nomeLoja = id => (lojas.find(l => l.id === id) || {}).nome || id;
  const todasIds = lojas.map(l => l.id);
  const lista = Object.entries(mapa).map(([cpf, v]) => {
    const { ids, todas } = _lojasDoValor(v, todasIds);
    const nomeCad = _nomeColabPorCpf(emp, cpf);
    const nome = (typeof v === 'object' && v && v.nome) ? v.nome : (nomeCad || '');
    return { cpf, nome, todas, lojas: ids.filter(id => todasIds.includes(id)).map(id => ({ id, nome: nomeLoja(id) })), noCadastro: !nomeCad };
  }).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  res.json({ responsaveis: lista, lojas });
});
router.post('/portal-responsaveis', soGestao, (req, res) => {
  const emp = req.usuario.empresa_id; const b = req.body || {};
  const cpf = _soDig(b.cpf);
  if (cpf.length !== 11) return res.status(400).json({ erro: 'CPF inválido (11 dígitos).' });
  const todasIds = lojasEmpresa(emp).map(l => l.id);
  let lojasReq = Array.isArray(b.lojas) ? b.lojas : (b.loja_id ? [b.loja_id] : []); // aceita array OU 1 loja (legado)
  if (b.todas) lojasReq = ['*'];
  else {
    lojasReq = [...new Set(lojasReq.filter(id => todasIds.includes(id)))];
    if (!lojasReq.length) return res.status(400).json({ erro: 'Escolha pelo menos uma loja (ou marque Todas).' });
  }
  const mapa = _lerResponsaveis(emp);
  const nome = String(b.nome || '').trim() || _nomeColabPorCpf(emp, cpf) || '';
  mapa[cpf] = { lojas: lojasReq, nome };
  _salvarResponsaveis(emp, mapa);
  res.json({ ok: true, cpf, noCadastro: !_nomeColabPorCpf(emp, cpf) });
});
router.delete('/portal-responsaveis/:cpf', soGestao, (req, res) => {
  const emp = req.usuario.empresa_id; const cpf = _soDig(req.params.cpf);
  const mapa = _lerResponsaveis(emp);
  if (mapa[cpf] != null) { delete mapa[cpf]; _salvarResponsaveis(emp, mapa); }
  res.json({ ok: true });
});
// Pontos do Caixa Destaque de um operador NUM dia (p/ mostrar na aba Diferenças + ajuste manual).
router.get('/pontos/dia', soGestao, async (req, res) => { try { res.json(await cpontos.pontosDoDia(req.usuario.empresa_id, { operador: req.query.operador, data: req.query.data, lojaId: req.query.loja || null })); } catch (e) { res.status(502).json({ erro: e.message }); } });
// Menu de regras MANUAIS (p/ a ⭐ lançar com o valor pronto) + lançamentos do operador no dia (listar/excluir).
router.get('/pontos/regras-manuais', soGestao, (req, res) => res.json({ regras: cpontos.regrasManuais(req.usuario.empresa_id) }));
router.get('/pontos/regras-auto', soGestao, (req, res) => res.json(cpontos.regrasAuto(req.usuario.empresa_id)));
router.get('/pontos/lancamentos-dia', soGestao, (req, res) => res.json(cpontos.lancamentosDia(req.usuario.empresa_id, { operador: req.query.operador, data: req.query.data })));
router.get('/pontos/lancamentos-periodo', soGestao, (req, res) => res.json(cpontos.lancamentosPeriodo(req.usuario.empresa_id, { ini: req.query.ini, fim: req.query.fim })));

// ── Caixa Destaque por PONTOS — critérios CONFIGURÁVEIS (Joe 2026-11-11). tipo auto=sai do ERP/ponto; manual=lançamento avulso. ──
const _pontosMin = (emp) => { try { const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='pontos_minimo_premiacao'").get(emp); return r ? (Number(r.valor) || 0) : 30; } catch (e) { return 30; } };
router.get('/pontos/regras', soGestao, (req, res) => {
  const emp = req.usuario.empresa_id;
  const regras = db.prepare('SELECT chave, label, pontos, tipo, desclassifica, ordem, ativo FROM caixa_pontos_regra WHERE empresa_id=? ORDER BY ordem, label').all(emp)
    .map(r => ({ ...r, motor: CHAVES_MOTOR.has(r.chave) }));
  res.json({ regras, minimo: _pontosMin(emp) });
});
router.put('/pontos/regras', soDiretoriaMeta, (req, res) => {
  const emp = req.usuario.empresa_id;
  const up = db.prepare('UPDATE caixa_pontos_regra SET pontos=?, desclassifica=?, ativo=? WHERE empresa_id=? AND chave=?');
  const tx = db.transaction((rows) => { for (const r of rows) up.run(Number(r.pontos) || 0, r.desclassifica ? 1 : 0, r.ativo === false ? 0 : 1, emp, r.chave); });
  tx(Array.isArray(req.body.regras) ? req.body.regras : []);
  if (req.body.minimo != null) {
    const v = String(Number(req.body.minimo) || 0);
    const ex = db.prepare("SELECT 1 FROM tesouraria_config WHERE empresa_id=? AND chave='pontos_minimo_premiacao'").get(emp);
    if (ex) db.prepare("UPDATE tesouraria_config SET valor=? WHERE empresa_id=? AND chave='pontos_minimo_premiacao'").run(v, emp);
    else db.prepare("INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES (?, 'pontos_minimo_premiacao', ?)").run(emp, v);
  }
  res.json({ ok: true });
});
// Critérios de pontos AUTOMÁTICOS do motor (saem do ERP/ponto) — NÃO podem ser apagados (a engine lê por
// estas chaves). Os demais critérios são MANUAIS (lançados pela gestão) e podem ser criados/removidos.
const CHAVES_MOTOR = new Set(['acerto_caixa', 'dif_ate30', 'dif_30a100', 'dif_acima100', 'sem_erro_1sem', 'sem_erro_2sem', 'sem_erro_3sem', 'sem_erro_4sem', 'erro_3dias', 'erro_5dias', 'pontual_1015', 'pontual_1630', 'pontual_mais30', 'correcao_cartao']);
const _slug = (s) => 'cx_' + String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
// Criar um critério NOVO (Joe 2026-12-03): label + tipo (auto/manual) + pontos (+/-) + desclassifica.
router.post('/pontos/regras/nova', soDiretoriaMeta, (req, res) => {
  const emp = req.usuario.empresa_id;
  const label = String(req.body.label || '').trim();
  if (!label) return res.status(400).json({ erro: 'Informe o nome do critério.' });
  const tipo = req.body.tipo === 'auto' ? 'auto' : 'manual';
  const pontos = Number(req.body.pontos) || 0;
  const desclassifica = req.body.desclassifica ? 1 : 0;
  let chave = _slug(label); if (!chave || chave === 'cx_') chave = 'cx_' + Date.now();
  // garante unicidade da chave
  let base = chave, n = 2;
  while (db.prepare('SELECT 1 FROM caixa_pontos_regra WHERE empresa_id=? AND chave=?').get(emp, chave)) { chave = base + '_' + (n++); }
  const ordem = ((db.prepare('SELECT COALESCE(MAX(ordem),0)+1 n FROM caixa_pontos_regra WHERE empresa_id=?').get(emp) || {}).n) || 1;
  const id = require('crypto').randomUUID();
  db.prepare(`INSERT INTO caixa_pontos_regra (id, empresa_id, chave, label, pontos, tipo, desclassifica, ordem, ativo)
    VALUES (?,?,?,?,?,?,?,?,1)`).run(id, emp, chave, label, pontos, tipo, desclassifica, ordem);
  res.json({ ok: true, chave });
});
// Remover um critério — só os que NÃO são do motor automático.
router.delete('/pontos/regras/:chave', soDiretoriaMeta, (req, res) => {
  const chave = String(req.params.chave || '');
  if (CHAVES_MOTOR.has(chave)) return res.status(400).json({ erro: 'Critério automático do sistema — não pode ser removido (só desative ou zere os pontos).' });
  db.prepare('DELETE FROM caixa_pontos_regra WHERE empresa_id=? AND chave=?').run(req.usuario.empresa_id, chave);
  res.json({ ok: true });
});

// Nomes dos colaboradores ativos (p/ buscar o operador no lançamento avulso de pontos/diferença).
router.get('/colaboradores-nomes', soGestao, (req, res) => {
  const rows = db.prepare("SELECT id, nome FROM colaboradores WHERE empresa_id=? AND ativo=1 AND nome IS NOT NULL AND nome<>'' ORDER BY nome").all(req.usuario.empresa_id);
  res.json({ nomes: rows.map(r => r.nome), colaboradores: rows });
});

// Ranking de pontos (Caixa Destaque) — trimestral, com o critério de cada ponto.
router.get('/pontos/ranking', soGestao, async (req, res) => {
  try { res.json(await cpontos.rankingComCache(req.usuario.empresa_id, { ano: req.query.ano, tri: req.query.tri, lojaId: req.query.loja || null, forcar: req.query.forcar === '1', ini: req.query.ini, fim: req.query.fim })); }
  catch (e) { res.status(502).json({ erro: e.message }); }
});
router.get('/pontos/lancamentos', soGestao, (req, res) => res.json(cpontos.listarLancamentos(req.usuario.empresa_id, { ano: req.query.ano, tri: req.query.tri })));
router.post('/pontos/lancamento', soGestao, (req, res) => {
  try { res.json(cpontos.lancar(req.usuario.empresa_id, { ...req.body, usuario: req.usuario })); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
router.delete('/pontos/lancamento/:id', soGestao, (req, res) => res.json(cpontos.removerLancamento(req.usuario.empresa_id, req.params.id)));
// Ciclo de apuração do Caixa Destaque (a cada N meses, fechando no dia de corte).
// Metas do setor (alvo cadastrável + realizado automático + farol)
router.get('/metas', soGestao, tesCache, async (req, res) => {
  try { res.json(await metas.apurar(req.usuario.empresa_id, { ini: req.query.ini, fim: req.query.fim, lojaId: req.query.loja || null })); }
  catch (e) { res.status(502).json({ erro: e.message }); }
});
router.get('/metas/config', soGestao, (req, res) => res.json({ metas: metas.configMetas(req.usuario.empresa_id) }));
// Lista os últimos N ciclos de fechamento (atual + anteriores) com a janela ini/fim — p/ o seletor.
router.get('/ciclos-fechamento', soGestao, (req, res) => {
  const emp = req.usuario.empresa_id;
  const n = Math.min(12, Math.max(1, Number(req.query.n) || 6));
  const { periodos } = cpontos.cicloConfig(emp);
  const atual = cpontos.periodoAtual(emp);
  const out = []; let { ano, periodo } = atual;
  for (let i = 0; i < n; i++) {
    const r = cpontos.periodoRange(emp, ano, periodo);
    out.push({ ano, periodo, ini: r.ini, fim: r.fim, label: cpontos.periodoLabel(emp, ano, periodo), atual: i === 0 });
    periodo -= 1; if (periodo < 1) { periodo = periodos; ano -= 1; }
  }
  res.json({ ciclos: out, config: cpontos.cicloConfig(emp) });
});
router.put('/metas/config', soDiretoriaMeta, (req, res) => { try { res.json(metas.setMeta(req.usuario.empresa_id, { chave: req.body.chave, meta_valor: req.body.meta_valor, ativo: req.body.ativo })); } catch (e) { res.status(400).json({ erro: e.message }); } });
router.get('/metas/sugerir', soGestao, tesCache, async (req, res) => {
  try { res.json(await metas.sugerir(req.usuario.empresa_id, { reducao: req.query.reducao, ciclos: req.query.ciclos })); }
  catch (e) { res.status(502).json({ erro: e.message }); }
});
router.post('/metas/aplicar-sugestoes', soDiretoriaMeta, (req, res) => res.json(metas.aplicarSugestoes(req.usuario.empresa_id, req.body.sugestoes)));
// Faixas do prêmio: teto R$/pilar + pessoas vinculadas (colaborador + fator). Configurado na aba Metas.
router.get('/premio', soGestao, (req, res) => res.json({ premioValor: metas.premioPilar(req.usuario.empresa_id), bonusPct: metas.premioBonusPct(req.usuario.empresa_id), pessoas: metas.listPremioPessoas(req.usuario.empresa_id) }));
router.put('/premio', soDiretoriaMeta, tesInval, (req, res) => { try { res.json(metas.setPremioConfig(req.usuario.empresa_id, { valor: req.body.valor, bonusPct: req.body.bonusPct })); } catch (e) { res.status(400).json({ erro: e.message }); } });
router.post('/premio/pessoa', soDiretoriaMeta, tesInval, (req, res) => { try { res.json(metas.setPremioPessoa(req.usuario.empresa_id, { colaborador_id: req.body.colaborador_id, fator: req.body.fator })); } catch (e) { res.status(400).json({ erro: e.message }); } });
router.delete('/premio/pessoa/:id', soDiretoriaMeta, tesInval, (req, res) => res.json(metas.removePremioPessoa(req.usuario.empresa_id, req.params.id)));
// Piso de data da conciliação (padrão 01/10/2026)
router.get('/conc-inicio', soGestao, (req, res) => res.json({ conc_inicio: metas.concInicio(req.usuario.empresa_id) }));
router.put('/conc-inicio', soGestao, (req, res) => res.json(metas.setConcInicio(req.usuario.empresa_id, req.body.data)));
// Controle de saldo bancário (financeiro anota data da última conciliação + saldo)
// Observações do Meu Setor (Tesouraria)
const obs = require('../lib/setorObservacoes');
router.get('/observacoes', soGestao, (req, res) => res.json(obs.list(req.usuario.empresa_id, 'tesouraria')));
router.post('/observacoes', soGestao, (req, res) => { try { res.json(obs.add(req.usuario.empresa_id, 'tesouraria', { texto: req.body.texto, usuario: req.usuario })); } catch (e) { res.status(400).json({ erro: e.message }); } });
router.delete('/observacoes/:id', soGestao, (req, res) => { try { res.json(obs.remover(req.usuario.empresa_id, 'tesouraria', req.params.id, { usuario: req.usuario })); } catch (e) { res.status(400).json({ erro: e.message }); } });

router.get('/saldos-banco', soGestao, async (req, res) => { try { res.json({ contas: await t.saldosBanco(req.usuario.empresa_id) }); } catch (e) { res.status(502).json({ erro: e.message }); } });
router.put('/saldos-banco', soGestao, (req, res) => { try { res.json(t.setSaldoBanco(req.usuario.empresa_id, { ...req.body, usuario: req.usuario })); } catch (e) { res.status(400).json({ erro: e.message }); } });

router.get('/pontos/ciclo', soGestao, (req, res) => { const c = cpontos.cicloConfig(req.usuario.empresa_id); res.json({ ...c, atual: cpontos.periodoAtual(req.usuario.empresa_id) }); });
router.put('/pontos/ciclo', soGestao, (req, res) => res.json(cpontos.setCiclo(req.usuario.empresa_id, { meses: req.body.meses, diaCorte: req.body.diaCorte })));

// Horário do mês POR OPERADOR (p/ validar pontualidade com o Tangerino). colaboradorId '' = padrão da loja.
router.get('/horario-mes', soGestao, (req, res) => res.json(cpontos.getHorario(req.usuario.empresa_id, { ano: req.query.ano, mes: req.query.mes, lojaId: req.query.loja || '', colaboradorId: req.query.colaborador || '' }) || {}));
router.get('/horarios-mes', soGestao, (req, res) => res.json(cpontos.listarHorarios(req.usuario.empresa_id, { ano: req.query.ano, mes: req.query.mes })));
router.put('/horario-mes', soGestao, (req, res) => {
  try { res.json(cpontos.setHorario(req.usuario.empresa_id, { ano: req.body.ano, mes: req.body.mes, lojaId: req.body.loja || '', colaboradorId: req.body.colaborador || '', entrada: req.body.entrada, saida_almoco: req.body.saida_almoco, volta_almoco: req.body.volta_almoco, saida: req.body.saida, tolerancia_min: req.body.tolerancia_min })); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
router.delete('/horario-mes/:id', soGestao, (req, res) => res.json(cpontos.removerHorario(req.usuario.empresa_id, req.params.id)));

// A pagar / Desconto do operador (ciclo configurável + contato p/ a Agilidade).
router.get('/apagar', soGestao, (req, res) => res.json(t.listApagar(req.usuario.empresa_id, { status: req.query.status || 'aberto' })));
router.post('/apagar', soGestao, (req, res) => {
  try { res.json(t.addApagar(req.usuario.empresa_id, { ...req.body, usuario: req.usuario })); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
router.post('/apagar/:id/contato', soGestao, (req, res) => res.json(t.registrarContatoApagar(req.usuario.empresa_id, req.params.id, { contato_em: req.body.contato_em, retorno_em: req.body.retorno_em })));
router.post('/apagar/:id/quitar', soGestao, (req, res) => res.json(t.quitarApagar(req.usuario.empresa_id, req.params.id, { usuario: req.usuario, origem: req.body.origem })));
router.post('/apagar/quitar-todos', soGestao, (req, res) => res.json(t.quitarTodosApagar(req.usuario.empresa_id, { usuario: req.usuario, origem: req.body.origem })));
router.delete('/apagar/:id', soGestao, (req, res) => res.json(t.removerApagar(req.usuario.empresa_id, req.params.id)));
// Pagamentos (quitação parcial) do débito do caixa — Joe 2026-12-03.
router.get('/caixa-pagamentos', soGestao, (req, res) => res.json(t.pagamentosCaixa(req.usuario.empresa_id)));
router.post('/caixa-pagamento', soGestao, (req, res) => { try { res.json(t.addPagamentoCaixa(req.usuario.empresa_id, { ...req.body, usuario: req.usuario })); } catch (e) { res.status(400).json({ erro: e.message }); } });
router.delete('/caixa-pagamento/:id', soGestao, (req, res) => res.json(t.removerPagamentoCaixa(req.usuario.empresa_id, req.params.id)));
router.get('/apagar-config', soGestao, (req, res) => res.json(t.cfgDesconto(req.usuario.empresa_id)));
router.put('/apagar-config', soGestao, (req, res) => res.json(t.setCfgDesconto(req.usuario.empresa_id, { diaCorte: req.body.diaCorte, slaHoras: req.body.slaHoras })));

// Débitos do operador (quebras cobradas em aberto) — "contas a receber do funcionário".
router.get('/debitos', soGestao, (req, res) => res.json(t.debitosOperador(req.usuario.empresa_id, { lojaId: req.query.loja || null, incluirPagos: req.query.incluirPagos === '1' })));
router.post('/debitos/:id/pagar', soGestao, (req, res) => res.json(t.marcarPagoCobranca(req.usuario.empresa_id, req.params.id, { pago: req.body.pago !== false, usuarioId: req.usuario.id })));

// Cupons baixados por operador de caixa (avaliação de atendimento). Filtro por filial ou todas.
router.get('/cupons-operador', soGestao, tesCache, async (req, res) => {
  try {
    const { ini = primeiroDoMes(), fim = hoje(), loja } = req.query;
    res.json(await t.cuponsPorOperador(req.usuario.empresa_id, { ini, fim, lojaId: loja || null }));
  } catch (e) { res.status(502).json({ erro: e.message }); }
});

// Premia o operador que mais atendeu no mês (idempotente por ano-mês).
router.post('/cupons-operador/premiar', soGestao, async (req, res) => {
  try {
    const { ano, mes, loja } = req.body || {};
    res.json(await t.premiarTopOperador(req.usuario.empresa_id, { ano, mes, lojaId: loja || null, usuarioId: req.usuario.id }));
  } catch (e) { res.status(502).json({ erro: e.message }); }
});

// Quebras de caixa (sobra/falta) do período
router.get('/quebras', soGestao, tesCache, async (req, res) => {
  try {
    const { ini = primeiroDoMes(), fim = hoje(), loja } = req.query;
    res.json(await t.quebras(req.usuario.empresa_id, { ini, fim, lojaId: loja || null }));
  } catch (e) { res.status(502).json({ erro: e.message }); }
});

// Lançamento AVULSO de diferença (falta/sobra) pela gestão — aparece na aba Diferenças.
router.post('/diferenca-avulsa', soGestao, tesInval, (req, res) => {
  try { res.json(t.addDiferencaAvulsa(req.usuario.empresa_id, { ...req.body, usuario: req.usuario })); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});
router.delete('/diferenca-avulsa/:id', soGestao, tesInval, (req, res) => res.json(t.removerDiferencaAvulsa(req.usuario.empresa_id, req.params.id)));

// Justificativas que os caixas mandaram pelo Portal (link CPF) — aparecem na aba Diferença de Caixa
// ao lado do nome (demanda 10). Lista por período + marcar como lida.
router.get('/justificativas', soGestao, (req, res) => {
  const re = /^\d{4}-\d{2}-\d{2}$/; const ini = re.test(req.query.ini || '') ? req.query.ini : null; const fim = re.test(req.query.fim || '') ? req.query.fim : null;
  try {
    let sql = `SELECT id, cpf, operador, loja_id, ref_data, ref_valor, ref_tipo, texto, visto, criado_em FROM tesouraria_justificativa WHERE empresa_id=?`;
    const args = [req.usuario.empresa_id];
    if (ini && fim) { sql += ` AND (ref_data IS NULL OR (ref_data>=? AND ref_data<=?))`; args.push(ini, fim); }
    sql += ` ORDER BY visto ASC, criado_em DESC`;
    const itens = db.prepare(sql).all(...args);
    const porOperador = {}; itens.forEach(j => { const k = (j.operador || '—').trim(); (porOperador[k] = porOperador[k] || { n: 0, naoLidas: 0 }); porOperador[k].n++; if (!j.visto) porOperador[k].naoLidas++; });
    res.json({ ok: true, itens, porOperador });
  } catch (e) { res.json({ ok: true, itens: [], porOperador: {} }); }
});
router.post('/justificativas/:id/visto', soGestao, (req, res) => {
  try { db.prepare(`UPDATE tesouraria_justificativa SET visto=? WHERE empresa_id=? AND id=?`).run(req.body && req.body.visto === false ? 0 : 1, req.usuario.empresa_id, req.params.id); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});

// Marca decisão de cobrança de uma quebra (cobrado/perdoado/pontuado/pendente)
router.post('/quebras/cobranca', soGestao, tesInval, async (req, res) => {
  const { quebra, status, valorCobrado, observacao } = req.body || {};
  if (!quebra || !quebra.id) return res.status(400).json({ erro: 'Quebra inválida.' });
  const st = ['pendente', 'cobrado', 'perdoado', 'pontuado'].includes(status) ? status : 'pendente';
  const r = t.marcarCobranca(req.usuario.empresa_id, quebra, { status: st, valorCobrado, observacao, usuarioId: req.usuario.id });
  let pontos = null;
  try { pontos = await t.aplicarPontosQuebra(req.usuario.empresa_id, quebra, st, req.usuario.id); } catch (e) { pontos = { erro: e.message }; }
  res.json({ ...r, pontos });
});

// Indicadores do setor (cancelamentos, estornos, conciliação no prazo)
router.get('/indicadores', soGestao, tesCache, async (req, res) => {
  try {
    const { ini = primeiroDoMes(), fim = hoje(), loja } = req.query;
    res.json(await t.indicadoresSetor(req.usuario.empresa_id, { ini, fim, lojaId: loja || null }));
  } catch (e) { res.status(502).json({ erro: e.message }); }
});

// Cancelamentos × ponto (quem cancelou estava dentro do horário de trabalho?)
router.get('/cancelamentos', soGestao, tesCache, async (req, res) => {
  try {
    const { ini = primeiroDoMes(), fim = hoje(), loja } = req.query;
    res.json(await t.cancelamentos(req.usuario.empresa_id, { ini, fim, lojaId: loja || null }));
  } catch (e) { res.status(502).json({ erro: e.message }); }
});

// Cruzamento: sessões de caixa do dia (ERP) × operadores informados pelo gerente (checklist/lançamentos)
router.get('/sessoes', soGestao, tesCache, async (req, res) => {
  try {
    const { data = hoje(), loja } = req.query;
    res.json(await t.conferenciaCaixa(req.usuario.empresa_id, { data, lojaId: loja || null }));
  } catch (e) { res.status(502).json({ erro: e.message }); }
});

// ===== FECHAMENTO DO CAIXA DO DIA: anexos de depósitos e despesas =====
// Situação do dia: caixas (sessões) abertos/fechados da loja + se já tem depósito anexado.
router.get('/dia', tesCache, async (req, res) => {
  try {
    const data = req.query.data || hoje();
    const loja = req.query.loja;
    const r = await t.sessoesDia(req.usuario.empresa_id, { data, lojaId: loja });
    const sessoes = r.sessoes || [];
    const fechados = sessoes.filter(s => s.fechado).length;
    const anexos = db.prepare(`SELECT SUM(CASE WHEN tipo='deposito' THEN 1 ELSE 0 END) dep, SUM(CASE WHEN tipo='despesa' THEN 1 ELSE 0 END) desp, SUM(CASE WHEN tipo='recarga' THEN 1 ELSE 0 END) rec FROM tesouraria_anexo WHERE empresa_id=? AND loja_id=? AND data=?`).get(req.usuario.empresa_id, loja || '', data);
    res.json({ data, sessoes, total_caixas: sessoes.length, fechados, todos_fechados: sessoes.length > 0 && fechados === sessoes.length,
      n_depositos: anexos ? (anexos.dep || 0) : 0, n_despesas: anexos ? (anexos.desp || 0) : 0, n_recargas: anexos ? (anexos.rec || 0) : 0 });
  } catch (e) { res.status(503).json({ erro: 'ERP indisponível para o fechamento do dia.', detalhe: String(e.message || e) }); }
});

// Visão GERAL do dia (todas as lojas do usuário, lado a lado): caixas + diferenças (read-only) + contagem de anexos.
// Acessível ao GERENTE (anexa as fotos e SÓ VISUALIZA quem teve diferença — a apuração é da gestão). Joe 2026-11-11.
router.get('/dia-geral', tesCache, async (req, res) => {
  try {
    const emp = req.usuario.empresa_id;
    const data = req.query.data || hoje();
    const lojas = lojasDoUsuario(req);
    const cnt = db.prepare(`SELECT SUM(CASE WHEN tipo='deposito' THEN 1 ELSE 0 END) dep, SUM(CASE WHEN tipo='despesa' THEN 1 ELSE 0 END) desp, SUM(CASE WHEN tipo='recarga' THEN 1 ELSE 0 END) rec FROM tesouraria_anexo WHERE empresa_id=? AND loja_id=? AND data=?`);
    const out = [];
    for (const l of lojas) {
      let sessoes = [], difs = [];
      try { sessoes = (await t.sessoesDia(emp, { data, lojaId: l.id })).sessoes || []; } catch (e) { /* ERP pode falhar p/ uma loja */ }
      try {
        const q = await t.quebras(emp, { ini: data, fim: data, lojaId: l.id });
        difs = (q.quebras || []).map(x => ({ operador: x.operador, login: x.login, valor: x.valor, tipo: x.tipo, relevante: !!x.relevante }));
      } catch (e) { /* idem */ }
      const a = cnt.get(emp, l.id, data) || {};
      const fechados = sessoes.filter(s => s.fechado).length;
      out.push({
        loja_id: l.id, loja_nome: l.nome,
        caixas: sessoes, total_caixas: sessoes.length, fechados,
        todos_fechados: sessoes.length > 0 && fechados === sessoes.length,
        diferencas: difs,
        n_diferencas: difs.length, n_relevantes: difs.filter(d => d.relevante).length,
        n_depositos: a.dep || 0, n_despesas: a.desp || 0, n_recargas: a.rec || 0,
      });
    }
    res.json({ data, lojas: out });
  } catch (e) { res.status(503).json({ erro: 'ERP indisponível para a visão do dia.', detalhe: String(e.message || e) }); }
});

// Painel de indicadores do DIA de UMA loja (carrega só da loja selecionada = rápido). Acessível ao
// gerente da própria loja (vê os indicadores dela) e à gestão. Joe 2026-11-11.
router.get('/loja-painel', tesCache, async (req, res) => {
  try {
    const emp = req.usuario.empresa_id;
    const data = req.query.data || hoje();
    const loja = req.query.loja;
    if (!loja || !podeLoja(req, loja)) return res.status(403).json({ erro: 'Sem acesso a esta loja.' });
    const nada = () => null;
    const [ind, canc, corr, cup] = await Promise.all([
      Promise.resolve().then(() => t.indicadoresSetor(emp, { ini: data, fim: data, lojaId: loja })).catch(nada),
      Promise.resolve().then(() => t.cancelamentos(emp, { ini: data, fim: data, lojaId: loja })).catch(nada),
      Promise.resolve().then(() => cc.correcoes(emp, { ini: data, fim: data, lojaId: loja })).catch(nada),
      Promise.resolve().then(() => t.cuponsPorOperador(emp, { ini: data, fim: data, lojaId: loja })).catch(nada),
    ]);
    const top = (cup && cup.operadores && cup.operadores[0]) || null;
    res.json({
      data, loja,
      cancelamentos: { qtd: (ind && ind.cancelamentos && ind.cancelamentos.qtd) || (canc && canc.resumo && canc.resumo.total) || 0, taxa: (ind && ind.cancelamentos && ind.cancelamentos.taxa) ?? null, fora: (canc && canc.resumo && canc.resumo.fora) || 0, valorFora: (canc && canc.resumo && canc.resumo.valorFora) || 0 },
      estornos: { qtd: (ind && ind.estornos && ind.estornos.qtd) || 0, taxa: (ind && ind.estornos && ind.estornos.taxa) ?? null },
      cartaoErros: { qtd: (corr && corr.total) || 0, trocaDeForma: (corr && corr.trocaDeForma) || 0 },
      atendimento: top ? { operador: top.operador, cupons: top.cupons, valor: top.valor, ticket: top.ticket } : null,
      atendimentoTotal: (cup && cup.total) || 0,
    });
  } catch (e) { res.status(503).json({ erro: 'Indicadores indisponíveis.', detalhe: String(e.message || e) }); }
});

// Detalhe de um indicador do painel da loja (drill-down ao clicar no tile). Acessível ao gerente da loja.
router.get('/loja-painel-detalhe', tesCache, async (req, res) => {
  try {
    const emp = req.usuario.empresa_id, data = req.query.data || hoje(), loja = req.query.loja, tipo = req.query.tipo;
    if (!loja || !podeLoja(req, loja)) return res.status(403).json({ erro: 'Sem acesso a esta loja.' });
    if (tipo === 'cancelamentos') {
      const r = await t.cancelamentos(emp, { ini: data, fim: data, lojaId: loja });
      return res.json({ tipo, itens: (r.cancelamentos || []).map(c => ({ caixa: c.caixa, gerente: c.gerente, valor: c.valor, situacao: c.situacao })) });
    }
    if (tipo === 'estornos') {
      const r = await t.estornosLista(emp, { ini: data, fim: data, lojaId: loja });
      return res.json({ tipo, itens: r.itens || [] });
    }
    if (tipo === 'cartao') {
      const r = await cc.correcoes(emp, { ini: data, fim: data, lojaId: loja });
      return res.json({ tipo, total: r.total || 0, trocaDeForma: r.trocaDeForma || 0, itens: r.itens || [], porTroca: r.porTroca || [], porOperador: r.porOperador || [] });
    }
    if (tipo === 'atendimento') {
      const r = await t.cuponsPorOperador(emp, { ini: data, fim: data, lojaId: loja });
      return res.json({ tipo, itens: (r.operadores || []).slice(0, 30) });
    }
    return res.status(400).json({ erro: 'Tipo inválido.' });
  } catch (e) { res.status(503).json({ erro: 'Detalhe indisponível.', detalhe: String(e.message || e) }); }
});

// OCR do comprovante (foto/PDF) → lê o valor (e fornecedor) pra preencher na hora.
router.post('/ler-valor', async (req, res) => {
  const b = req.body || {};
  if (!b.dados) return res.status(400).json({ erro: 'Envie o arquivo.' });
  try {
    const lerNf = require('../lib/lerNf');
    const r = await lerNf.ocrComprovanteAny(b.dados, b.tipo_mime);
    if (!r) return res.json({ ok: false, aviso: 'Não consegui ler (sem OCR disponível ou imagem ruim).' });
    res.json({ ok: true, ...r });
  } catch (e) { res.status(503).json({ erro: 'Erro ao ler o comprovante.', detalhe: String(e.message || e) }); }
});

// Planos de contas de DESPESA do ERP (código começa com "2.") — p/ o datalist da despesa.
router.get('/planos', async (req, res) => {
  try { res.json({ planos: await erpQuery(`SELECT id, nome FROM planocontas WHERE nome IS NOT NULL AND nome ~ '^2\\.' ORDER BY nome LIMIT 1000`) }); }
  catch (e) { res.json({ planos: [] }); }
});

// Despesas lançadas na conta "Orçamento - <loja>" do Alpha 7 NESTE dia — o gerente anexa a comprovação
// (foto/PDF) de cada uma. ✅ comprovado = já existe anexo ligado (ref_orcamento = id do movimento do ERP).
router.get('/orcamento-despesas', async (req, res) => {
  const emp = req.usuario.empresa_id;
  const loja = req.query.loja;
  const data = req.query.data || hoje();
  if (!loja) return res.json({ despesas: [] });
  if (!podeLoja(req, loja)) return res.status(403).json({ erro: 'Você não tem acesso a essa loja.' });
  let despesas = [];
  try {
    const unis = unisEmpresa(emp, loja);
    despesas = await orcErp.orcamentoDespesasDia(unis, { data });
  } catch (e) { return res.json({ despesas: [], erp: false, erro: 'Alpha 7 indisponível para as despesas do orçamento.' }); }
  const ids = despesas.map(d => d.mov_id).filter(Boolean);
  const comp = {};
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    db.prepare(`SELECT ref_orcamento, id, nome, tipo_mime, fiscal, fiscal_conf FROM tesouraria_anexo
      WHERE empresa_id=? AND loja_id=? AND ref_orcamento IN (${ph})`).all(emp, loja, ...ids)
      .forEach(a => { comp[a.ref_orcamento] = a; });
  }
  res.json({ erp: true, data, despesas: despesas.map(d => ({ ...d, comprovado: !!comp[d.mov_id], anexo: comp[d.mov_id] || null })) });
});

// Lista os anexos do dia (sem o base64, só metadados).
router.get('/anexos', (req, res) => {
  const rows = db.prepare(`SELECT id, loja_id, data, tipo, descricao, valor, plano_contas, nome, tipo_mime, origem, arquivo_salvo, fiscal, tipo_doc, fiscal_conf, fiscal_conf_por, fiscal_conf_em, conferido, conferido_por, conferido_em, criado_em FROM tesouraria_anexo
    WHERE empresa_id=? AND loja_id=? AND data=? ORDER BY tipo, criado_em DESC`).all(req.usuario.empresa_id, req.query.loja || '', req.query.data || hoje());
  const total = { deposito: 0, despesa: 0 };
  rows.forEach(r => { total[r.tipo] = (total[r.tipo] || 0) + (Number(r.valor) || 0); });
  res.json({ anexos: rows, total });
});
// Despesas anexadas no período (p/ a conferência fiscal dentro do Orçamento loja): lista + totais fiscal/não-fiscal/pendente.
router.get('/despesas-fiscal', soGestao, async (req, res) => {
  const emp = req.usuario.empresa_id;
  const de = req.query.de || primeiroDoMes();
  const ate = req.query.ate || hoje();
  const loja = req.query.loja || null;
  const rows = db.prepare(`SELECT id, loja_id, data, descricao, valor, plano_contas, fiscal, tipo_doc, fiscal_conf, fiscal_conf_por
    FROM tesouraria_anexo WHERE empresa_id=? AND tipo='orcamento' AND data>=? AND data<=? ${loja ? 'AND loja_id=?' : ''}
    ORDER BY data DESC`).all(...(loja ? [emp, de, ate, loja] : [emp, de, ate]));
  const lojas = {}, appParaErp = {};
  try { lojasEmpresa(emp).forEach(l => { lojas[l.id] = l.nome; appParaErp[l.id] = String(l.erp_unidadenegocio_id); }); } catch (e) { /* */ }

  // Cruzamento com o Alpha 7: casa a despesa do gerente (loja + valor + data próxima) a um gasto já lançado
  // na conta "Orçamento - <loja>". ERP indisponível não derruba a lista — só não marca o Alpha.
  let poolAlpha = null; // Map loja_erp -> [{valor, data, plano, descricao, usado}]
  try {
    const unis = unisEmpresa(emp, loja);
    if (unis.length) {
      const mov = await orcErp.orcamentoMovimento(unis, { de, ate });
      poolAlpha = new Map();
      for (const m of mov) {
        if (m.credito) continue; // só gastos (débitos)
        const k = String(m.loja_erp);
        if (!poolAlpha.has(k)) poolAlpha.set(k, []);
        poolAlpha.get(k).push({ valor: Math.abs(Number(m.valor) || 0), data: m.data, plano: m.plano_contas || null, descricao: m.descricao || null, usado: false });
      }
    }
  } catch (e) { poolAlpha = null; }
  const casarAlpha = (anexo) => {
    if (!poolAlpha) return null;
    const erpId = appParaErp[anexo.loja_id]; if (!erpId) return null;
    const lista = poolAlpha.get(erpId); if (!lista) return { lancado: false };
    const v = Number(anexo.valor) || 0;
    // candidato: mesmo valor (±R$0,02), ainda não usado, data mais próxima
    let melhor = null, melhorDist = Infinity;
    for (const g of lista) {
      if (g.usado || Math.abs(g.valor - v) > 0.02) continue;
      const dist = Math.abs((new Date(g.data) - new Date(anexo.data)) / 86400000);
      if (dist < melhorDist) { melhorDist = dist; melhor = g; }
    }
    if (melhor) { melhor.usado = true; return { lancado: true, data: melhor.data, plano: melhor.plano, descricao: melhor.descricao, dias: Math.round(melhorDist) }; }
    return { lancado: false };
  };

  const tot = { fiscal: 0, nao_fiscal: 0, pendente: 0, vFiscal: 0, vNaoFiscal: 0, vPendente: 0, lancadoAlpha: 0, naoLancadoAlpha: 0, vNaoLancado: 0 };
  const despesas = rows.map(r => {
    const v = Number(r.valor) || 0;
    if (r.fiscal_conf === 1) { tot.fiscal++; tot.vFiscal += v; }
    else if (r.fiscal_conf === 0) { tot.nao_fiscal++; tot.vNaoFiscal += v; }
    else { tot.pendente++; tot.vPendente += v; }
    const alpha = casarAlpha(r);
    if (alpha) { if (alpha.lancado) tot.lancadoAlpha++; else { tot.naoLancadoAlpha++; tot.vNaoLancado += v; } }
    return { ...r, loja: lojas[r.loja_id] || r.loja_id, alpha };
  });
  res.json({ ok: true, despesas, total: tot, alphaOk: poolAlpha != null });
});

// Conferência fiscal da despesa pelo escritório: marca fiscal (1) / não fiscal (0) / limpa (null). Só gestão.
router.post('/anexos/:id/fiscal', soGestao, (req, res) => {
  const v = req.body.fiscal;
  const val = v === null || v === undefined || v === '' ? null : (v ? 1 : 0);
  const r = db.prepare('UPDATE tesouraria_anexo SET fiscal_conf=?, fiscal_conf_por=?, fiscal_conf_em=datetime(\'now\') WHERE id=? AND empresa_id=?')
    .run(val, (req.usuario.nome || req.usuario.id || null), req.params.id, req.usuario.empresa_id);
  res.json({ ok: r.changes > 0, fiscal_conf: val });
});
// Validação da CONFERÊNCIA do anexo (depósito/recarga/despesa) pela gestão: confere que bate com o
// fechamento do caixa. conferido=1 (ok) / null (limpa, p/ refazer). Só gestão. (Joe 2026-12-03)
router.post('/anexos/:id/conferir', soGestao, (req, res) => {
  const v = req.body.conferido;
  const val = v === null || v === undefined || v === '' ? null : (v ? 1 : 0);
  const r = db.prepare('UPDATE tesouraria_anexo SET conferido=?, conferido_por=?, conferido_em=datetime(\'now\') WHERE id=? AND empresa_id=?')
    .run(val, (req.usuario.nome || req.usuario.id || null), req.params.id, req.usuario.empresa_id);
  // Validou a conferência (conferido=1) → avança o "Finalizado até" da loja p/ a data do anexo
  // (Conferência dos caixas = conferência da movimentação). Só pra frente; nunca regride.
  let conferidoAte = null;
  if (val === 1) {
    const a = db.prepare('SELECT loja_id, data FROM tesouraria_anexo WHERE id=? AND empresa_id=?').get(req.params.id, req.usuario.empresa_id);
    if (a && t.avancarConferencia(req.usuario.empresa_id, a.loja_id, a.data, req.usuario)) conferidoAte = a.data;
  }
  res.json({ ok: r.changes > 0, conferido: val, conferidoAte });
});
router.get('/anexo/:id', (req, res) => {
  const a = db.prepare(`SELECT nome, tipo_mime AS tipo, dados FROM tesouraria_anexo WHERE id=? AND empresa_id=?`).get(req.params.id, req.usuario.empresa_id);
  if (!a || !a.dados) return res.status(404).json({ erro: 'Sem anexo.' });
  res.json(a);
});
router.post('/anexos', (req, res) => {
  const b = req.body || {};
  if (!b.loja_id || !b.data || !b.tipo) return res.status(400).json({ erro: 'Loja, data e tipo são obrigatórios.' });
  if (!podeLoja(req, b.loja_id)) return res.status(403).json({ erro: 'Você não tem acesso a essa loja.' });
  if (!['deposito', 'despesa', 'recarga', 'orcamento'].includes(b.tipo)) return res.status(400).json({ erro: 'Tipo inválido.' });
  if (!b.dados) return res.status(400).json({ erro: 'Anexe o arquivo/foto.' });
  // Vários anexos por dia são PERMITIDOS (Joe 2026-12-01: dá pra anexar várias fotos / lote no mesmo
  // dia, em depósito/despesa/recarga/orçamento). Só a COMPROVAÇÃO de um lançamento específico do Alpha 7
  // (ref_orcamento) continua 1 por movimento (exclua p/ trocar).
  if (b.tipo === 'orcamento' && b.ref_orcamento) {
    const ja = db.prepare(`SELECT 1 FROM tesouraria_anexo WHERE empresa_id=? AND ref_orcamento=? LIMIT 1`).get(req.usuario.empresa_id, String(b.ref_orcamento));
    if (ja) return res.status(409).json({ erro: 'Essa despesa do orçamento já tem comprovação anexada.' });
  }
  const id = uuidv4();
  // Salva organizado em <ano>/<mês>/<loja>/ — despesa→pasta do Orçamento; depósito/recarga→Controle de Caixa.
  const buf = base64ParaBuffer(b.dados);
  const salvo = salvarOrganizado(baseDe(req.usuario.empresa_id, b.tipo), lojaNomeDe(req.usuario.empresa_id, b.loja_id), b.data, b.nome || (b.tipo + '.jpg'), buf);
  db.prepare(`INSERT INTO tesouraria_anexo (id,empresa_id,loja_id,data,tipo,descricao,valor,plano_contas,nome,tipo_mime,dados,origem,criado_por,arquivo_salvo,fiscal,tipo_doc,ref_orcamento)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, req.usuario.empresa_id, b.loja_id, b.data, b.tipo, b.descricao || null, b.valor != null ? Number(b.valor) : null, b.plano_contas || null,
      b.nome || 'anexo', b.tipo_mime || null, String(b.dados).slice(0, 8000000), b.origem || 'anexo', req.usuario.id, salvo,
      (b.fiscal == null ? null : (b.fiscal ? 1 : 0)), b.tipo_doc || null, b.ref_orcamento || null);
  res.status(201).json({ id, mensagem: salvo ? 'Anexado e salvo na pasta.' : 'Anexado.', arquivo_salvo: salvo });
});
router.delete('/anexos/:id', (req, res) => {
  const emp = req.usuario.empresa_id;
  // Antes de excluir, guarda a "lápide" do anexo (quem/quando/qual) — a Diretoria revê as exclusões (fila #8).
  const a = db.prepare(`SELECT id, loja_id, data, tipo, descricao, valor, nome, criado_em FROM tesouraria_anexo WHERE id=? AND empresa_id=?`).get(req.params.id, emp);
  const tx = db.transaction(() => {
    if (a) {
      db.prepare(`INSERT INTO tesouraria_anexo_exclusao (empresa_id, anexo_id, loja_id, data, tipo, descricao, valor, nome_arquivo, criado_em, excluido_por, excluido_por_id, motivo, excluido_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`)
        .run(emp, String(a.id), a.loja_id, a.data, a.tipo, a.descricao, a.valor, a.nome, a.criado_em,
          req.usuario.nome || req.usuario.funcao_nome || '—', req.usuario.id, String(req.body?.motivo || '').trim() || null);
    }
    db.prepare(`DELETE FROM tesouraria_anexo WHERE id=? AND empresa_id=?`).run(req.params.id, emp);
  });
  tx();
  res.json({ ok: true });
});

// Exclusões de anexos (depósitos em destaque) — a Diretoria revê quem excluiu o quê. Só gestão.
router.get('/exclusoes', soGestao, (req, res) => {
  const emp = req.usuario.empresa_id;
  const { ini, fim, tipo } = req.query;
  let q = `SELECT e.*, l.nome AS loja_nome FROM tesouraria_anexo_exclusao e LEFT JOIN lojas l ON l.id=e.loja_id WHERE e.empresa_id=?`;
  const p = [emp];
  if (ini) { q += ' AND e.data >= ?'; p.push(ini); }
  if (fim) { q += ' AND e.data <= ?'; p.push(fim); }
  if (tipo) { q += ' AND e.tipo = ?'; p.push(tipo); }
  q += ' ORDER BY e.excluido_em DESC LIMIT 500';
  const rows = db.prepare(q).all(...p);
  const totDep = rows.filter(r => r.tipo === 'deposito').reduce((a, r) => a + (Number(r.valor) || 0), 0);
  res.json({ exclusoes: rows, total: rows.length, totalDepositos: totDep, qtdDepositos: rows.filter(r => r.tipo === 'deposito').length });
});

// Pasta da nuvem (OneDrive sincronizado) de onde o gerente sobe as fotos de despesa.
function cfgGet(emp, chave) { const r = db.prepare(`SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave=?`).get(emp, chave); return r ? r.valor : null; }
function cfgSet(emp, chave, valor) { db.prepare(`INSERT INTO tesouraria_config (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(emp, chave, String(valor || '')); }
router.get('/pasta-config', (req, res) => res.json({
  base: cfgGet(req.usuario.empresa_id, 'despesa_pasta_base') || '',
  salvarBase: cfgGet(req.usuario.empresa_id, 'despesa_salvar_base') || '',
  depositoBase: cfgGet(req.usuario.empresa_id, 'deposito_salvar_base') || '',
}));
router.put('/pasta-config', soGestao, (req, res) => {
  if (req.body.base !== undefined) cfgSet(req.usuario.empresa_id, 'despesa_pasta_base', req.body.base);
  if (req.body.salvarBase !== undefined) cfgSet(req.usuario.empresa_id, 'despesa_salvar_base', req.body.salvarBase);
  if (req.body.depositoBase !== undefined) cfgSet(req.usuario.empresa_id, 'deposito_salvar_base', req.body.depositoBase);
  res.json({ ok: true });
});

// Salva a despesa ORGANIZADA em <base>/<ano>/<loja>/<N - Mês>/ (reutiliza pastas que já existem).
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
function subdir(parent, exato, matchFn) {
  let itens = []; try { itens = fsNode.readdirSync(parent, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { /* cria abaixo */ }
  const hit = itens.find(matchFn);
  const full = pathNode.join(parent, hit || exato);
  try { fsNode.mkdirSync(full, { recursive: true }); } catch { /* ok */ }
  return full;
}
function lojaKey(nome) { return String(nome || '').toLowerCase().replace(/^(mutti|ultra)\s*-?\s*/i, '').replace(/[^a-zà-ú0-9]+/gi, ' ').trim(); }
// Salva o arquivo em <base>/<ano>/<N - Mês>/<loja>/ (reutiliza pastas que já existem).
function salvarOrganizado(base, lojaNome, dataStr, nomeArq, buffer) {
  if (!base || !buffer) return null;
  try { if (!fsNode.existsSync(base)) return null; } catch { return null; }
  const [ano, mesN] = [dataStr.slice(0, 4), parseInt(dataStr.slice(5, 7), 10)];
  const mesNome = MESES[mesN - 1] || String(mesN);
  const anoDir = subdir(base, ano, n => n === ano);
  const mesDir = subdir(anoDir, `${mesN} - ${mesNome}`, n => n.startsWith(mesN + ' ') || n.replace(/\s/g, '').startsWith(mesN + '-') || n.toLowerCase().includes(mesNome.toLowerCase()));
  const key = lojaKey(lojaNome);
  const lojaDir = subdir(mesDir, lojaNome, n => key && lojaKey(n).includes(key));
  let destino = pathNode.join(lojaDir, nomeArq);
  if (fsNode.existsSync(destino)) { const e = pathNode.extname(nomeArq); destino = pathNode.join(lojaDir, pathNode.basename(nomeArq, e) + '_' + Date.now() + e); }
  try { fsNode.writeFileSync(destino, buffer); return destino; } catch { return null; }
}
// Pasta de destino conforme o tipo: despesa→orçamento; depósito/recarga→controle de caixa.
// despesa (caixa) E orcamento (verba) → pasta do Orçamento (Notas Fiscais - Orçamento); depósito/recarga → Controle de Caixa.
function baseDe(emp, tipo) { return cfgGet(emp, (tipo === 'orcamento' || tipo === 'despesa') ? 'despesa_salvar_base' : 'deposito_salvar_base'); }
function lojaNomeDe(emp, lojaId) { const l = lojasEmpresa(emp).find(x => x.id === lojaId); return l ? l.nome : lojaId; }
function base64ParaBuffer(dados) { const b64 = String(dados || '').replace(/^data:[^;]+;base64,/, ''); try { return Buffer.from(b64, 'base64'); } catch { return null; } }
// Lista imagens/PDFs da pasta (recursivo, até 200) p/ o gerente/tesouraria escolher e importar.
router.get('/pasta/listar', (req, res) => {
  const base = cfgGet(req.usuario.empresa_id, 'despesa_pasta_base');
  if (!base) return res.status(400).json({ erro: 'Configure a pasta primeiro.' });
  const raiz = pathNode.join(base, req.query.sub || '');
  const out = [];
  const anda = (d) => { let it = []; try { it = fsNode.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const i of it) { if (out.length >= 200) return; const p = pathNode.join(d, i.name); if (i.isDirectory()) anda(p); else if (/\.(pdf|jpe?g|png|webp|heic)$/i.test(i.name)) { let st; try { st = fsNode.statSync(p); } catch { st = null; } out.push({ caminho: p, arquivo: i.name, pasta: pathNode.relative(base, pathNode.dirname(p)), tamanho: st ? st.size : 0, mtime: st ? Math.floor(st.mtimeMs) : 0 }); } } };
  try { anda(raiz); } catch { return res.status(400).json({ erro: 'Pasta inválida.' }); }
  out.sort((a, b) => b.mtime - a.mtime);
  res.json({ base, total: out.length, arquivos: out });
});
// Importa um arquivo da pasta → salva como anexo de despesa (ou depósito) do dia.
router.post('/pasta/importar', (req, res) => {
  const b = req.body || {};
  const base = cfgGet(req.usuario.empresa_id, 'despesa_pasta_base');
  if (!base || !b.caminho || !b.loja_id || !b.data) return res.status(400).json({ erro: 'Dados incompletos.' });
  if (!podeLoja(req, b.loja_id)) return res.status(403).json({ erro: 'Você não tem acesso a essa loja.' });
  if (!pathNode.resolve(b.caminho).startsWith(pathNode.resolve(base))) return res.status(400).json({ erro: 'Arquivo fora da pasta configurada.' });
  let buf; try { buf = fsNode.readFileSync(b.caminho); } catch { return res.status(400).json({ erro: 'Não foi possível ler o arquivo.' }); }
  const ext = pathNode.extname(b.caminho).toLowerCase();
  const mime = ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const id = uuidv4();
  const tipo = ['deposito', 'recarga', 'orcamento'].includes(b.tipo) ? b.tipo : 'despesa';
  if (tipo !== 'orcamento') { // orçamento aceita vários por dia
    const jaImp = db.prepare(`SELECT 1 FROM tesouraria_anexo WHERE empresa_id=? AND loja_id=? AND data=? AND tipo=? LIMIT 1`).get(req.usuario.empresa_id, b.loja_id, b.data, tipo);
    if (jaImp) return res.status(409).json({ erro: `Já existe ${tipo} anexado para esta loja nessa data. Exclua o anterior para anexar outro.` });
  }
  const salvo = salvarOrganizado(baseDe(req.usuario.empresa_id, tipo), lojaNomeDe(req.usuario.empresa_id, b.loja_id), b.data, pathNode.basename(b.caminho), buf);
  db.prepare(`INSERT INTO tesouraria_anexo (id,empresa_id,loja_id,data,tipo,descricao,valor,plano_contas,nome,tipo_mime,dados,origem,criado_por,arquivo_salvo)
    VALUES (?,?,?,?,?,?,?,?,?,?,?, 'pasta', ?, ?)`)
    .run(id, req.usuario.empresa_id, b.loja_id, b.data, tipo, b.descricao || pathNode.basename(b.caminho),
      b.valor != null ? Number(b.valor) : null, b.plano_contas || null, pathNode.basename(b.caminho), mime, (`data:${mime};base64,` + buf.toString('base64')).slice(0, 8000000), req.usuario.id, salvo);
  res.status(201).json({ id, mensagem: salvo ? 'Importado e salvo na pasta.' : 'Importado da pasta.', arquivo_salvo: salvo });
});

module.exports = router;

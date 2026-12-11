// tesourariaErp.js — dados de Tesouraria a partir do ERP + controle de cobrança de quebras (Mutti).
//  • Quebras de caixa (sobra/falta) do operador: quebracaixa tipo 'A', cash (sem correção de cartão).
//    valor > 0 = FALTA (coberta por depósito de apuração); valor < 0 = SOBRA. Acima do limiar (padrão
//    R$5) entra p/ cobrança do operador — SÓ falta. (O sinal do ERP é esse; confirmado pelos depósitos.)
//  • Indicadores do SETOR (chefe de tesouraria, não do operador): cancelamentos, estornos, conciliação no prazo.
//  • Cruzamento: operadores com sessão de caixa no dia (sessaocaixa) x quem o gerente informou no checklist.
const db = require('../db/connection');
const { erpQuery, habilitado } = require('../db/erp');
const { unisEmpresa, lojasEmpresa } = require('./escopoCompras');
const tang = require('./tangerino');

const soDigitos = s => String(s || '').replace(/\D/g, '');
// Mapa usuário do ERP (id) -> colaborador Mutti {nome, tangerino_id}, casando por CPF.
async function mapaUsuarioColaborador(empresaId) {
  const cols = db.prepare(`SELECT id, nome, cpf, tangerino_id FROM colaboradores WHERE empresa_id=? AND cpf IS NOT NULL`).all(empresaId);
  const porCpf = new Map(cols.map(c => [soDigitos(c.cpf), c]));
  const us = await erpQuery(`SELECT u.id::text uid, p.cpf FROM usuario u JOIN pessoa p ON p.id=u.pessoaid WHERE p.cpf IS NOT NULL AND p.cpf<>''`, []);
  const m = new Map();
  for (const u of us) { const c = porCpf.get(soDigitos(u.cpf)); if (c) m.set(u.uid, c); }
  return m;
}

const LIMIAR_PADRAO = 5;
// Escala PADRÃO (fonte) que transforma a diferença de caixa em nota. Agora personalizável.
const ESCALA_CAIXA_PADRAO = [{ ate: 0, nota: 100 }, { ate: 5, nota: 90 }, { ate: 20, nota: 70 }, { ate: 50, nota: 40 }];

function getConfig(empresaId) {
  const g = (k, d) => { const r = db.prepare('SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave=?').get(empresaId, k); return r == null ? d : r.valor; };
  const czRaw = g('pontos_caixa_zerado', 100);
  const cz = Number(czRaw); // 0 = desliga; default 100
  let escala; try { escala = JSON.parse(g('escala_nota_caixa', 'null')); } catch { escala = null; }
  if (!Array.isArray(escala) || !escala.length) escala = ESCALA_CAIXA_PADRAO;
  else escala = escala.map(f => ({ ate: Number(f.ate) || 0, nota: Number(f.nota) || 0 })).sort((a, b) => a.ate - b.ate);
  return { limiar: Number(g('limiar_cobranca', LIMIAR_PADRAO)) || LIMIAR_PADRAO, pontosTopOperador: Number(g('pontos_top_operador', 0)) || 0, pontosDescontoQuebra: Number(g('pontos_desconto_quebra', 0)) || 0, pontosCaixaZerado: Number.isFinite(cz) ? cz : 100, escalaNotaCaixa: escala };
}
function setConfig(empresaId, { limiar, pontosTopOperador, pontosDescontoQuebra, pontosCaixaZerado, escalaNotaCaixa } = {}) {
  const up = (k, v) => db.prepare(`INSERT INTO tesouraria_config (empresa_id,chave,valor) VALUES (?,?,?)
    ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, k, String(v));
  if (limiar != null) up('limiar_cobranca', Math.max(0, Number(limiar) || 0));
  if (pontosTopOperador != null) up('pontos_top_operador', Math.max(0, Number(pontosTopOperador) || 0));
  if (pontosDescontoQuebra != null) up('pontos_desconto_quebra', Math.max(0, Number(pontosDescontoQuebra) || 0));
  if (pontosCaixaZerado != null) up('pontos_caixa_zerado', Math.max(0, Number(pontosCaixaZerado) || 0));
  if (Array.isArray(escalaNotaCaixa)) {
    const lim = escalaNotaCaixa.map(f => ({ ate: Math.max(0, Number(f.ate) || 0), nota: Math.max(0, Math.min(100, Number(f.nota) || 0)) })).sort((a, b) => a.ate - b.ate);
    up('escala_nota_caixa', JSON.stringify(lim));
  }
  return getConfig(empresaId);
}

// MOTIVOS da diferença (cadastráveis) — aparecem ao perdoar/pagar p/ a gestão escolher o porquê.
// Joe 2026-11-30. Guardados em tesouraria_config 'motivos_diferenca' (JSON). Default se não cadastrado.
const MOTIVOS_PADRAO = ['Erro de sangria', 'Esquecimento de sangria', 'Troco errado', 'Mexeram no caixa', 'Diferença de fechamento', 'Sem causa identificada'];
function getMotivos(empresaId) {
  try { const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='motivos_diferenca'").get(empresaId); if (r) { const a = JSON.parse(r.valor); if (Array.isArray(a) && a.length) return a.map(String); } } catch (e) { /* default */ }
  return MOTIVOS_PADRAO.slice();
}
function setMotivos(empresaId, motivos) {
  const arr = (Array.isArray(motivos) ? motivos : []).map(m => String(m).trim()).filter(Boolean).slice(0, 40);
  db.prepare(`INSERT INTO tesouraria_config (empresa_id,chave,valor) VALUES (?, 'motivos_diferenca', ?)
    ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, JSON.stringify(arr));
  return getMotivos(empresaId);
}

// Liga a cobrança da quebra ao LEDGER DE PONTOS (gamificação): "só pontuar" desconta pontos do operador.
// Idempotente por ref = quebra-pontos:<quebraId>. Se sair de 'pontuado', remove o desconto.
async function aplicarPontosQuebra(empresaId, quebra, status, usuarioId) {
  const { v4: uuid } = require('uuid');
  const ref = `quebra-pontos:${quebra.id}`;
  const jaId = db.prepare('SELECT id FROM pontos_lancamentos WHERE empresa_id=? AND ref=?').get(empresaId, ref);
  if (status !== 'pontuado') { if (jaId) db.prepare('DELETE FROM pontos_lancamentos WHERE id=?').run(jaId.id); return { removido: !!jaId }; }
  if (jaId) return { jaExistia: true };
  const pontos = Number(getConfig(empresaId).pontosDescontoQuebra) || 0;
  if (!pontos) return { semConfig: true };
  const mapU = await mapaUsuarioColaborador(empresaId);
  const colab = mapU.get(String(quebra.operadorId));
  if (!colab) return { semColaborador: true };
  const comp = (quebra.data || '').slice(0, 7);
  db.prepare(`INSERT INTO pontos_lancamentos (id,empresa_id,colaborador_id,colaborador_nome,loja_id,tipo,descricao,pontos,competencia,origem,ref,criado_por,criado_em)
    VALUES (?,?,?,?,?, 'ajuste', ?, ?, ?, 'tesouraria', ?, ?, datetime('now'))`)
    .run(uuid(), empresaId, colab.id, colab.nome, quebra.lojaId || colab.loja_id || null,
      `Quebra de caixa em ${String(quebra.data || '').split('-').reverse().join('/')} — −${pontos} pontos`, -pontos, comp, ref, usuarioId || null);
  return { descontado: pontos, colaborador: colab.nome };
}

// unidade ERP -> nome da loja Mutti (p/ rotular linhas)
function mapaUnidadeLoja(empresaId) {
  const m = new Map();
  for (const l of lojasEmpresa(empresaId)) if (l.erp_unidadenegocio_id != null) m.set(Number(l.erp_unidadenegocio_id), l);
  return m;
}

// ── Quebras de caixa (operador) ─────────────────────────────────────────────
async function quebras(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: true, quebras: [], resumo: vazioResumo(), limiar: getConfig(empresaId).limiar };
  const cfg = getConfig(empresaId);
  const rows = await erpQuery(`
    SELECT q.id::text id, q.datahora::date::text data, q.valor::float8 valor,
           q.usuarioresponsavelid::text operador_id, q.unidadenegocioid::int unidade,
           q.observacao, q.status, u.login, p.nome operador, q.origem origem_cod,
           (q.origemcorrecaocartaoreceberid IS NOT NULL) AS correcao_cartao,
           sc.usuarioid::text abriu_id, su.login abriu_login, sp.nome abriu_nome,
           ap.dep::float8 deposito_correcao, ap.valorapurado::float8 valor_apurado, ap.justificativa justificativa_apur
    FROM quebracaixa q
    LEFT JOIN usuario u ON u.id=q.usuarioresponsavelid
    LEFT JOIN pessoa p ON p.id=u.pessoaid
    LEFT JOIN sessaocaixa sc ON sc.id=q.sessaocaixaid
    LEFT JOIN usuario su ON su.id=sc.usuarioid
    LEFT JOIN pessoa sp ON sp.id=su.pessoaid
    LEFT JOIN (
      SELECT aq.quebracaixaid, SUM(d.valor) dep, MAX(aq.valorapurado) valorapurado, MAX(aq.justificativa) justificativa
      FROM apuracaoquebracaixa aq
      LEFT JOIN depositoapuracaoquebracaixa d ON d.apuracaoquebracaixaid = aq.id
      GROUP BY aq.quebracaixaid
    ) ap ON ap.quebracaixaid = q.id
    WHERE q.tipo='A'
      AND q.unidadenegocioid = ANY($1::bigint[])
      AND q.datahora >= $2::date AND q.datahora < ($3::date + 1)
    ORDER BY q.datahora DESC, abs(q.valor) DESC`, [unis, ini, fim]);

  const mapLoja = mapaUnidadeLoja(empresaId);
  const ids = rows.map(r => r.id);
  const cobr = ids.length
    ? new Map(db.prepare(`SELECT quebra_erp_id, status, valor_cobrado, observacao, resolvido_em FROM caixa_cobrancas
        WHERE empresa_id=? AND quebra_erp_id IN (${ids.map(() => '?').join(',')})`).all(empresaId, ...ids).map(c => [c.quebra_erp_id, c]))
    : new Map();

  const resumo = vazioResumo();
  const quebras = rows.map(r => {
    const valor = Number(r.valor) || 0;
    // ⚠️ No ERP (quebracaixa.valor) o sinal é: valor>0 = FALTA (faltou dinheiro — é coberto por DEPÓSITO
    // de apuração, confirmado nos dados) e valor<0 = SOBRA. (Antes estava invertido e cobrava a sobra.)
    const tipo = valor > 0 ? 'falta' : 'sobra';
    const relevante = Math.abs(valor) > cfg.limiar;   // acima do limiar = diferença que exige atenção/justificativa
    const acobrar = relevante && tipo === 'falta';    // cobrança monetária do operador só em FALTA
    const c = cobr.get(r.id);
    const loja = mapLoja.get(Number(r.unidade));
    // Correção de cartão: o erro é do RESPONSÁVEL pelo caixa — o operador que ABRIU a sessão —, não
    // do usuário de inclusão/responsável que aparece no registro (Joe 2026-12-03, CORREÇÕES NOVAS).
    const ehCorr = !!(r.correcao_cartao || r.origem_cod === 'D');
    const opId = ehCorr && r.abriu_id ? r.abriu_id : r.operador_id;
    const opLogin = ehCorr && r.abriu_id ? r.abriu_login : r.login;
    const opNome = ehCorr && r.abriu_id ? (r.abriu_nome || r.abriu_login) : (r.operador || r.login);
    resumo.total++;
    if (tipo === 'falta') { resumo.faltas++; resumo.valorFalta += Math.abs(valor); } else { resumo.sobras++; resumo.valorSobra += Math.abs(valor); }
    if (relevante) { resumo.relevantes++; if (tipo === 'sobra') resumo.sobrasRelevantes++; }
    if (acobrar) { resumo.acobrar++; resumo.valorAcobrar += Math.abs(valor); if (!c || c.status === 'pendente') resumo.pendentes++; }
    return {
      id: r.id, data: r.data, valor, tipo, acobrar, relevante,
      origem: (Number(r.deposito_correcao) || 0) > 0 ? 'sangria' : r.origem_cod === 'C' ? 'sangria' : (r.correcao_cartao || r.origem_cod === 'D') ? 'correcao_cartao' : 'fechamento',
      depositoCorrecao: round(r.deposito_correcao || 0), valorApurado: (r.valor_apurado != null ? round(r.valor_apurado) : null), justificativaErp: r.justificativa_apur || '',
      operadorId: opId, operador: (opNome || '—').trim(), login: opLogin,
      lojaId: loja?.id || null, loja: loja?.nome || ('Unid. ' + r.unidade),
      observacao: r.observacao || '', erpStatus: r.status,
      cobranca: c ? { status: c.status, valorCobrado: c.valor_cobrado, observacao: c.observacao, resolvidoEm: c.resolvido_em } : { status: 'pendente' },
    };
  });
  // + diferenças AVULSAS lançadas pela gestão (app db) — aparecem junto, marcadas origem 'avulso'.
  try {
    const av = db.prepare(`SELECT * FROM tesouraria_diferenca_avulsa WHERE empresa_id=? AND data>=? AND data<=?${lojaId ? ' AND loja_id=?' : ''} ORDER BY data DESC`)
      .all(...(lojaId ? [empresaId, ini, fim, lojaId] : [empresaId, ini, fim]));
    const nomeLojas = {}; try { db.prepare('SELECT id, nome FROM lojas WHERE empresa_id=?').all(empresaId).forEach(l => { nomeLojas[l.id] = l.nome; }); } catch (e) { /* */ }
    for (const a of av) {
      const ehEtiqueta = !!a.etiqueta;
      const tipo = a.tipo === 'sobra' ? 'sobra' : 'falta';
      const vSigned = tipo === 'falta' ? -Math.abs(Number(a.valor) || 0) : Math.abs(Number(a.valor) || 0);
      // ERRO DE ETIQUETA cobra SEMPRE (ignora ±limiar); CAIXA só é relevante acima do limiar.
      const relevante = ehEtiqueta || Math.abs(vSigned) > cfg.limiar;
      if (tipo === 'falta') { resumo.faltas++; resumo.valorFalta += vSigned; } else { resumo.sobras++; resumo.valorSobra += vSigned; }
      if (relevante) { resumo.relevantes++; if (tipo === 'sobra') resumo.sobrasRelevantes++; }
      quebras.unshift({
        id: 'av:' + a.id, data: (a.data || '').slice(0, 10), valor: vSigned, tipo, acobrar: false, relevante,
        origem: ehEtiqueta ? 'etiqueta' : 'avulso', etiqueta: ehEtiqueta,
        operador: (a.operador || '—').trim(), login: a.operador_login || null, operadorId: null,
        lojaId: a.loja_id || null, loja: nomeLojas[a.loja_id] || a.loja_id || '—',
        observacao: a.obs || '', erpStatus: null, cobranca: { status: 'avulso' }, avulso: true,
      });
    }
  } catch (e) { /* sem tabela/erro: segue só com as do ERP */ }
  resumo.valorFalta = round(resumo.valorFalta); resumo.valorSobra = round(resumo.valorSobra); resumo.valorAcobrar = round(resumo.valorAcobrar);
  return { ok: true, quebras, resumo, limiar: cfg.limiar };
}
// Diferença avulsa (falta/sobra) lançada pela gestão.
function addDiferencaAvulsa(empresaId, { loja_id, data, operador, operador_login, valor, tipo, obs, usuario, etiqueta } = {}) {
  if (!operador) throw new Error('Informe o operador.');
  if (valor == null || isNaN(Number(valor)) || Number(valor) === 0) throw new Error('Informe o valor da diferença.');
  const id = require('crypto').randomUUID();
  const ehEtiqueta = etiqueta === true || etiqueta === 1 || etiqueta === '1' || etiqueta === 'etiqueta' ? 1 : 0;
  db.prepare(`INSERT INTO tesouraria_diferenca_avulsa (id, empresa_id, loja_id, data, operador, operador_login, valor, tipo, obs, por, etiqueta) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, empresaId, loja_id || null, (data || new Date().toISOString().slice(0, 10)).slice(0, 10), String(operador).trim(), operador_login || null, Math.abs(Number(valor)), tipo === 'sobra' ? 'sobra' : 'falta', obs || null, (usuario && (usuario.nome || usuario.id)) || null, ehEtiqueta);
  return { ok: true, id };
}
function removerDiferencaAvulsa(empresaId, id) {
  const real = String(id || '').replace(/^av:/, '');
  db.prepare('DELETE FROM tesouraria_diferenca_avulsa WHERE empresa_id=? AND id=?').run(empresaId, real);
  return { ok: true };
}
function vazioResumo() { return { total: 0, faltas: 0, sobras: 0, valorFalta: 0, valorSobra: 0, relevantes: 0, sobrasRelevantes: 0, acobrar: 0, valorAcobrar: 0, pendentes: 0 }; }
const round = n => Math.round((Number(n) || 0) * 100) / 100;

// Marca a decisão de cobrança de uma quebra (upsert por quebra_erp_id).
function marcarCobranca(empresaId, quebra, { status, valorCobrado, observacao, usuarioId } = {}) {
  const { v4: uuid } = require('uuid');
  const comp = (quebra.data || '').slice(0, 7);
  const existe = db.prepare('SELECT id FROM caixa_cobrancas WHERE empresa_id=? AND quebra_erp_id=?').get(empresaId, quebra.id);
  const resolvido = status && status !== 'pendente';
  if (existe) {
    db.prepare(`UPDATE caixa_cobrancas SET status=?, valor_cobrado=?, observacao=?, resolvido_em=${resolvido ? "datetime('now')" : 'NULL'}, resolvido_por=? WHERE id=?`)
      .run(status || 'pendente', Number(valorCobrado) || 0, observacao || null, resolvido ? (usuarioId || null) : null, existe.id);
    return { ok: true, id: existe.id, atualizado: true };
  }
  const id = uuid();
  db.prepare(`INSERT INTO caixa_cobrancas (id,empresa_id,quebra_erp_id,loja_id,operador_erp_id,operador_nome,data,valor,tipo,status,valor_cobrado,observacao,competencia,resolvido_em,resolvido_por)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,${resolvido ? "datetime('now')" : 'NULL'},?)`)
    .run(id, empresaId, quebra.id, quebra.lojaId || null, quebra.operadorId || null, quebra.operador || null, quebra.data || null,
      Number(quebra.valor) || 0, quebra.tipo || null, status || 'pendente', Number(valorCobrado) || 0, observacao || null, comp, resolvido ? (usuarioId || null) : null);
  return { ok: true, id, criado: true };
}

// ── Indicadores do SETOR (chefe de tesouraria) ──────────────────────────────
async function indicadoresSetor(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: false, erro: 'Sem lojas mapeadas no ERP.' };
  const [canc, est, conc] = await Promise.all([
    // Cancelamentos de venda (status C) x fechadas (F)
    erpQuery(`SELECT count(*) FILTER (WHERE status='C') canceladas, count(*) FILTER (WHERE status='F') fechadas
      FROM venda WHERE unidadenegocioid = ANY($1::bigint[]) AND datahoraabertura >= $2::date AND datahoraabertura < ($3::date + 1)`, [unis, ini, fim]),
    // Estornos de pagamento de venda (envolve conciliação de cartão)
    erpQuery(`SELECT count(*) estornos FROM estornovenda
      WHERE unidadenegocioid = ANY($1::bigint[]) AND datahora >= $2::date AND datahora < ($3::date + 1)`, [unis, ini, fim]),
    // Conciliação de cartão: itens conciliados (baixadata) e no prazo (baixa <= vencimento)
    erpQuery(`SELECT count(*) itens, count(baixadata) conciliados,
        count(*) FILTER (WHERE baixadata IS NOT NULL AND baixadata::date <= datavencimento) no_prazo
      FROM conciliacaocartaoitem
      WHERE unidadenegocioid = ANY($1::bigint[]) AND datahoratransacao >= $2::date AND datahoratransacao < ($3::date + 1)`, [unis, ini, fim]),
  ]);
  const c = canc[0] || {}, e = est[0] || {}, k = conc[0] || {};
  const canceladas = Number(c.canceladas) || 0, fechadas = Number(c.fechadas) || 0;
  const estornos = Number(e.estornos) || 0;
  const itens = Number(k.itens) || 0, conciliados = Number(k.conciliados) || 0, noPrazo = Number(k.no_prazo) || 0;
  const pct = (a, b) => b > 0 ? round(100 * a / b) : 0;
  return {
    ok: true, periodo: { ini, fim },
    cancelamentos: { qtd: canceladas, base: fechadas + canceladas, taxa: pct(canceladas, fechadas + canceladas) },
    estornos: { qtd: estornos, base: fechadas, taxa: pct(estornos, fechadas) },
    conciliacao: { itens, conciliados, pendentes: itens - conciliados, indice: pct(conciliados, itens), noPrazo, indiceNoPrazo: pct(noPrazo, conciliados) },
  };
}

// Indicadores de RISCO da loja no período (p/ o painel do gerente): cancelamentos, estornos e
// erros de cartão (troca de forma), todos como % das vendas — mesma conta de tesourariaMetas.apurar.
async function indicadoresRisco(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return null;
  const r1 = n => Math.round((Number(n) || 0) * 10) / 10;
  const out = { cancelamentos: null, estornos: null, erros_cartao: null };
  let totVendas = 0;
  try {
    const tv = await erpQuery(`SELECT count(*) n FROM venda v WHERE v.status='F' AND v.unidadenegocioid = ANY($1::bigint[]) AND v.datahorafechamento >= $2::date AND v.datahorafechamento < ($3::date + 1)`, [unis, ini, fim]);
    totVendas = Number(tv[0] && tv[0].n) || 0;
    const c = await erpQuery(`SELECT count(*) n FROM venda v WHERE v.status='C' AND v.unidadenegocioid = ANY($1::bigint[]) AND v.datahoraabertura >= $2::date AND v.datahoraabertura < ($3::date + 1)`, [unis, ini, fim]);
    out.cancelamentos = totVendas > 0 ? r1(Number(c[0] && c[0].n) / totVendas * 100) : 0;
    const es = await erpQuery(`SELECT count(*) n FROM estornovenda ev WHERE ev.unidadenegocioid = ANY($1::bigint[]) AND ev.datahora >= $2::date AND ev.datahora < ($3::date + 1)`, [unis, ini, fim]);
    out.estornos = totVendas > 0 ? r1(Number(es[0] && es[0].n) / totVendas * 100) : 0;
  } catch (e) { /* ERP off */ }
  try {
    const cc = require('./conciliacaoCartao');
    const corr = await cc.correcoes(empresaId, { ini, fim, lojaId });
    const qt = (corr.porOperador || []).reduce((a, o) => a + (Number(o.n) || 0), 0);
    out.erros_cartao = totVendas > 0 ? r1(qt / totVendas * 100) : 0;
  } catch (e) { /* conciliação opcional */ }
  return out;
}

// ── Cruzamento: sessões de caixa do dia (operadores que abriram/fecharam) ────
async function sessoesDia(empresaId, { data, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: true, sessoes: [] };
  const rows = await erpQuery(`
    SELECT s.id::text id, s.caixaid::text caixa, s.pdvid::text pdv, s.unidadenegocioid::int unidade,
           s.datahorainicial, s.datahorafinal, s.usuarioid::text operador_id, u.login, p.nome operador,
           (f.id IS NOT NULL) fechado
    FROM sessaocaixa s
    LEFT JOIN usuario u ON u.id=s.usuarioid
    LEFT JOIN pessoa p ON p.id=u.pessoaid
    LEFT JOIN fechamentocaixa f ON f.sessaocaixaid=s.id
    WHERE s.unidadenegocioid = ANY($1::bigint[]) AND s.datahorainicial::date = $2::date
    ORDER BY s.datahorainicial`, [unis, data]);
  const mapLoja = mapaUnidadeLoja(empresaId);
  const sessoes = rows.map(r => {
    const loja = mapLoja.get(Number(r.unidade));
    return {
      id: r.id, caixa: r.caixa, pdv: r.pdv, lojaId: loja?.id || null, loja: loja?.nome || ('Unid. ' + r.unidade),
      operadorId: r.operador_id, operador: (r.operador || r.login || '—').trim(), login: r.login,
      inicio: r.datahorainicial, fim: r.datahorafinal, fechado: !!r.fechado,
    };
  });
  return { ok: true, data, sessoes };
}

// ── Cancelamentos × ponto ───────────────────────────────────────────────────
// O cancelamento de venda no caixa é autorizado pelo GERENTE (senha de liberação), não pelo operador.
// Cruzamos o horário do cancelamento com as batidas do gerente que autorizou (liberacaousuario):
// 'dentro' (estava trabalhando), 'fora' (autorizou fora do horário) ou 'sem_vinculo'.
const TOL_MS = 5 * 60 * 1000;        // tolerância de 5 min nas bordas
const TURNO_MAX_MS = 12 * 3600 * 1000; // se faltou bater a saída, considera até 12h após a entrada
async function cancelamentos(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: false, erro: 'Sem lojas mapeadas no ERP.' };
  const rows = await erpQuery(`
    SELECT v.id::text id, v.datahoraabertura dh, v.valortotal::float8 valor, v.unidadenegocioid::int unidade,
           lu.usuarioid::text uid, gu.login, gp.nome gerente, op.nome caixa
    FROM venda v
    LEFT JOIN liberacaousuario lu ON lu.id=v.liberacaousuariocancelamentoid
    LEFT JOIN usuario gu ON gu.id=lu.usuarioid LEFT JOIN pessoa gp ON gp.id=gu.pessoaid
    LEFT JOIN usuario ou ON ou.id=v.usuarioid LEFT JOIN pessoa op ON op.id=ou.pessoaid
    WHERE v.status='C' AND v.unidadenegocioid = ANY($1::bigint[])
      AND v.datahoraabertura >= $2::date AND v.datahoraabertura < ($3::date + 1)
    ORDER BY v.datahoraabertura DESC LIMIT 2000`, [unis, ini, fim]);

  const mapU = await mapaUsuarioColaborador(empresaId);
  // batidas do período por tangerino_id -> [{in,out}]
  const batIdx = new Map(); let pontoOk = false;
  if (tang.habilitado()) {
    try {
      // endpoint novo da Sólides é POR colaborador — passa os tangerino_id dos colaboradores.
      const empIds = db.prepare(`SELECT DISTINCT tangerino_id FROM colaboradores WHERE empresa_id=? AND tangerino_id IS NOT NULL AND tangerino_id<>''`).all(empresaId).map(r => String(r.tangerino_id));
      const bat = await tang.todasBatidas({ startDate: ini, endDate: fim, employeeIds: empIds });
      for (const b of bat) {
        const tid = String(b.employeeId); if (!b.dateIn) continue;
        if (!batIdx.has(tid)) batIdx.set(tid, []);
        batIdx.get(tid).push({ in: Number(b.dateIn), out: b.dateOut ? Number(b.dateOut) : Number(b.dateIn) + TURNO_MAX_MS });
      }
      pontoOk = true;
    } catch { pontoOk = false; }
  }
  const mapLoja = mapaUnidadeLoja(empresaId);
  const resumo = { total: 0, valor: 0, dentro: 0, fora: 0, semVinculo: 0, valorFora: 0 };
  const lista = rows.map(r => {
    const t = new Date(r.dh).getTime();
    const col = mapU.get(r.uid); // gerente que autorizou → colaborador → Tangerino
    let situacao = 'sem_vinculo';
    if (col && col.tangerino_id && pontoOk) {
      const ivs = batIdx.get(String(col.tangerino_id)) || [];
      situacao = ivs.some(iv => t >= iv.in - TOL_MS && t <= iv.out + TOL_MS) ? 'dentro' : 'fora';
    }
    const valor = Number(r.valor) || 0;
    resumo.total++; resumo.valor += valor;
    if (situacao === 'dentro') resumo.dentro++;
    else if (situacao === 'fora') { resumo.fora++; resumo.valorFora += valor; }
    else resumo.semVinculo++;
    const loja = mapLoja.get(Number(r.unidade));
    return { id: r.id, data: r.dh, valor, gerente: (r.gerente || r.login || '—').trim(), login: r.login,
      caixa: (r.caixa || '').trim(), loja: loja?.nome || ('Unid. ' + r.unidade), situacao, colaborador: col?.nome || null };
  });
  resumo.valor = round(resumo.valor); resumo.valorFora = round(resumo.valorFora);
  return { ok: true, pontoOk, periodo: { ini, fim }, cancelamentos: lista, resumo };
}

// ── Cupons baixados por operador de caixa (desempenho de atendimento) ────────
// "Cupom baixado" = venda fechada (status='F') processada pelo operador (venda.usuarioid). Filtro por loja ou todas.
async function cuponsPorOperador(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: false, erro: 'Sem lojas mapeadas no ERP.' };
  const rows = await erpQuery(`
    SELECT COALESCE(p.nome, u.login, '—') operador, u.id::text operador_id, count(*) cupons,
      sum(v.valortotal)::float8 valor, count(DISTINCT v.unidadenegocioid) lojas
    FROM venda v LEFT JOIN usuario u ON u.id=v.usuarioid LEFT JOIN pessoa p ON p.id=u.pessoaid
    WHERE v.status='F' AND v.unidadenegocioid = ANY($1::bigint[])
      AND v.datahorafechamento >= $2::date AND v.datahorafechamento < ($3::date + 1)
    GROUP BY 1,2 ORDER BY cupons DESC`, [unis, ini, fim]);
  const total = rows.reduce((a, r) => a + Number(r.cupons), 0);
  const operadores = rows.map(r => ({
    operador: (r.operador || '—').trim(), operadorId: r.operador_id, cupons: Number(r.cupons) || 0,
    valor: round(r.valor), ticket: Number(r.cupons) ? round(Number(r.valor) / Number(r.cupons)) : 0, lojas: Number(r.lojas) || 1,
  }));
  return { ok: true, total, operadores, pontosTop: Number(getConfig(empresaId).pontosTopOperador) || 0 };
}

// Premia o operador que mais baixou cupons no mês. Idempotente por competência (ano-mês [+loja]).
async function premiarTopOperador(empresaId, { ano, mes, lojaId, usuarioId } = {}) {
  const pontos = Number(getConfig(empresaId).pontosTopOperador) || 0;
  if (!pontos) return { ok: false, erro: 'Configure os pontos do operador destaque antes de premiar.' };
  const y = Number(ano), m = Number(mes);
  if (!y || !m) return { ok: false, erro: 'Informe ano e mês.' };
  const ini = `${y}-${String(m).padStart(2, '0')}-01`;
  const fimD = new Date(y, m, 0).getDate();
  const fim = `${y}-${String(m).padStart(2, '0')}-${String(fimD).padStart(2, '0')}`;
  const r = await cuponsPorOperador(empresaId, { ini, fim, lojaId });
  if (!r.ok || !r.operadores.length) return { ok: false, erro: r.erro || 'Sem cupons no período.' };
  const top = r.operadores[0];
  const mapU = await mapaUsuarioColaborador(empresaId);
  const colab = mapU.get(top.operadorId);
  if (!colab) return { ok: false, erro: `Operador destaque (${top.operador}) sem colaborador vinculado por CPF.` };
  const { v4: uuid } = require('uuid');
  const competencia = `${y}-${String(m).padStart(2, '0')}`;
  const ref = `top-operador:${competencia}:${lojaId || 'todas'}`;
  const ja = db.prepare('SELECT 1 FROM pontos_lancamentos WHERE empresa_id=? AND ref=?').get(empresaId, ref);
  if (ja) return { ok: true, premiado: false, jaExistia: true, top, pontos };
  db.prepare(`INSERT INTO pontos_lancamentos (id,empresa_id,colaborador_id,colaborador_nome,loja_id,tipo,descricao,pontos,competencia,origem,ref,criado_por,criado_em)
    VALUES (?,?,?,?,?, 'premio', ?, ?, ?, 'tesouraria', ?, ?, datetime('now'))`)
    .run(uuid(), empresaId, colab.id, colab.nome, colab.loja_id || null,
      `Operador destaque do caixa em ${String(m).padStart(2, '0')}/${y} (${top.cupons} cupons) — +${pontos} pontos`,
      pontos, competencia, ref, usuarioId || null);
  return { ok: true, premiado: true, top, colaborador: colab.nome, pontos };
}

// Conferência: cruza as SESSÕES de caixa do ERP com os operadores que o gerente INFORMOU no
// checklist do dia (= os lancamentos_caixa do dia/loja). Flag por sessão + lista de informados sem sessão.
async function conferenciaCaixa(empresaId, { data, lojaId } = {}) {
  const s = await sessoesDia(empresaId, { data, lojaId });
  if (!s.ok) return s;
  const mapU = await mapaUsuarioColaborador(empresaId); // uid ERP -> colaborador
  const inf = db.prepare(`SELECT DISTINCT lc.colaborador_id, lc.loja_id, c.nome, l.nome loja
      FROM lancamentos_caixa lc JOIN colaboradores c ON c.id=lc.colaborador_id LEFT JOIN lojas l ON l.id=lc.loja_id
      WHERE lc.empresa_id=? AND date(lc.data)=date(?) ${lojaId ? 'AND lc.loja_id=?' : ''}`).all(...(lojaId ? [empresaId, data, lojaId] : [empresaId, data]));
  const infSet = new Set(inf.map(i => i.colaborador_id));
  const sessoes = s.sessoes.map(se => {
    const colab = mapU.get(String(se.operadorId));
    const foiInformado = colab ? infSet.has(colab.id) : false;
    return { ...se, colaboradorId: colab?.id || null, colaboradorNome: colab?.nome || null,
      status: !colab ? 'sem_vinculo' : (foiInformado ? 'ok' : 'nao_informado') };
  });
  const comSessao = new Set(sessoes.map(se => se.colaboradorId).filter(Boolean));
  const informadosSemSessao = inf.filter(i => !comSessao.has(i.colaborador_id)).map(i => ({ colaboradorId: i.colaborador_id, nome: i.nome, loja: i.loja }));
  const resumo = {
    sessoes: sessoes.length,
    ok: sessoes.filter(x => x.status === 'ok').length,
    naoInformado: sessoes.filter(x => x.status === 'nao_informado').length,
    semVinculo: sessoes.filter(x => x.status === 'sem_vinculo').length,
    informadosSemSessao: informadosSemSessao.length,
  };
  return { ok: true, data, sessoes, informadosSemSessao, resumo };
}

// Caixas + diferença por LOJA e DIA num intervalo (p/ a conferência por período: várias lojas, de/até).
// Uma linha por (loja, dia) com total de caixas, fechados, diferença de cash e nº de diferenças relevantes.
async function caixasPeriodo(empresaId, { lojas, ini, fim } = {}) {
  const unis = unisEmpresa(empresaId, lojas);
  if (!unis.length || !habilitado()) return { ok: true, linhas: [] };
  const limiar = Number(getConfig(empresaId).limiar) || 5;
  const [sess, qb] = await Promise.all([
    erpQuery(`
      SELECT s.unidadenegocioid uni, s.datahorainicial::date::text dia,
        count(*) total, count(*) FILTER (WHERE f.id IS NOT NULL) fechados
      FROM sessaocaixa s LEFT JOIN fechamentocaixa f ON f.sessaocaixaid=s.id
      WHERE s.unidadenegocioid = ANY($1::bigint[])
        AND s.datahorainicial >= $2::date AND s.datahorainicial < ($3::date + 1)
      GROUP BY s.unidadenegocioid, s.datahorainicial::date`, [unis, ini, fim]),
    erpQuery(`
      SELECT q.unidadenegocioid uni, q.datahora::date::text dia,
        COALESCE(SUM(q.valor),0) dif, count(*) FILTER (WHERE abs(q.valor) > $4) n_relev
      FROM quebracaixa q
      WHERE q.unidadenegocioid = ANY($1::bigint[]) AND q.tipo='A' AND q.origemcorrecaocartaoreceberid IS NULL
        AND q.datahora >= $2::date AND q.datahora < ($3::date + 1)
      GROUP BY q.unidadenegocioid, q.datahora::date`, [unis, ini, fim, limiar]),
  ]);
  const mapLoja = mapaUnidadeLoja(empresaId);
  const k = (u, d) => u + '|' + d;
  const difMap = {}; (qb || []).forEach(r => { difMap[k(r.uni, r.dia)] = { dif: Number(r.dif) || 0, nRelev: Number(r.n_relev) || 0 }; });
  const linhas = (sess || []).map(r => {
    const loja = mapLoja.get(Number(r.uni));
    const dd = difMap[k(r.uni, r.dia)] || { dif: 0, nRelev: 0 };
    const total = Number(r.total) || 0, fechados = Number(r.fechados) || 0;
    return { loja_id: loja ? loja.id : null, loja: loja ? loja.nome : ('Unid. ' + r.uni), dia: r.dia, total, fechados,
      diferenca: Math.round(dd.dif * 100) / 100, difRelevante: dd.nRelev, todosFechados: total > 0 && fechados === total };
  }).sort((a, b) => (a.loja || '').localeCompare(b.loja || '') || (a.dia < b.dia ? 1 : -1)); // loja, depois dia desc
  return { ok: true, linhas };
}

// Débitos do operador = quebras marcadas como COBRADO ainda não quitadas (contas a receber do funcionário).
function debitosOperador(empresaId, { lojaId, incluirPagos } = {}) {
  const nomeLoja = mapaUnidadeLoja(empresaId);
  const rows = db.prepare(`SELECT id, quebra_erp_id, loja_id, operador_erp_id, operador_nome, data, valor, valor_cobrado, competencia, observacao, pago, pago_em
    FROM caixa_cobrancas WHERE empresa_id=? AND status='cobrado' AND valor_cobrado>0 ${lojaId ? 'AND loja_id=?' : ''} ${incluirPagos ? '' : 'AND COALESCE(pago,0)=0'}
    ORDER BY pago ASC, data DESC`).all(...(lojaId ? [empresaId, lojaId] : [empresaId]));
  const nomeDaLoja = id => { const l = db.prepare('SELECT nome FROM lojas WHERE id=?').get(id); return l ? l.nome : (nomeLoja[id] || '—'); };
  const itens = rows.map(r => ({
    id: r.id, quebraId: r.quebra_erp_id, loja: nomeDaLoja(r.loja_id), operador: r.operador_nome || '—', operadorId: r.operador_erp_id,
    data: r.data, valor: round(r.valor), valorCobrado: round(r.valor_cobrado), competencia: r.competencia, observacao: r.observacao,
    pago: !!r.pago, pagoEm: r.pago_em,
  }));
  // agrega por operador (só em aberto)
  const porOp = new Map();
  for (const it of itens) { if (it.pago) continue; const k = it.operadorId || it.operador; if (!porOp.has(k)) porOp.set(k, { operador: it.operador, operadorId: it.operadorId, qtd: 0, total: 0 }); const o = porOp.get(k); o.qtd++; o.total = round(o.total + it.valorCobrado); }
  const operadores = [...porOp.values()].sort((a, b) => b.total - a.total);
  const totalAberto = round(itens.filter(i => !i.pago).reduce((a, i) => a + i.valorCobrado, 0));
  return { ok: true, totalAberto, qtdAberto: itens.filter(i => !i.pago).length, operadores, itens };
}
function marcarPagoCobranca(empresaId, cobrancaId, { pago = true, usuarioId } = {}) {
  const c = db.prepare('SELECT id FROM caixa_cobrancas WHERE id=? AND empresa_id=?').get(cobrancaId, empresaId);
  if (!c) return { ok: false, erro: 'Cobrança não encontrada.' };
  db.prepare(`UPDATE caixa_cobrancas SET pago=?, pago_em=${pago ? "datetime('now')" : 'NULL'}, pago_por=? WHERE id=?`).run(pago ? 1 : 0, pago ? (usuarioId || null) : null, cobrancaId);
  return { ok: true };
}

// Acertos de caixa (fechamentos SEM quebra = diferença zero) por operador, p/ pontuar +X no Caixa Destaque.
async function acertosCaixa(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: true, porOperador: {} };
  // Acerto (+2) = fechamento SEM quebra de cash E sem CORREÇÃO DE CARTÃO do mesmo operador naquele dia/loja
  // (Joe 2026-12-01: quando há correção, o operador não ganha o +2 daquele dia).
  const rows = await erpQuery(`
    SELECT p.nome operador, u.login, count(*) FILTER (WHERE f.quebracaixaid IS NULL AND NOT EXISTS (
        SELECT 1 FROM quebracaixa cq
         WHERE cq.origemcorrecaocartaoreceberid IS NOT NULL
           AND cq.usuarioresponsavelid = s.usuarioid
           AND cq.unidadenegocioid = s.unidadenegocioid
           AND cq.datahora::date = s.datahorainicial::date)) acertos
    FROM fechamentocaixa f
    JOIN sessaocaixa s ON s.id=f.sessaocaixaid
    LEFT JOIN usuario u ON u.id=s.usuarioid LEFT JOIN pessoa p ON p.id=u.pessoaid
    WHERE s.unidadenegocioid = ANY($1::bigint[])
      AND s.datahorainicial >= $2::date AND s.datahorainicial < ($3::date + 1)
    GROUP BY p.nome, u.login`, [unis, ini, fim]);
  const porOperador = {};
  for (const r of rows) { const k = (r.operador || r.login || '—').trim(); porOperador[k] = (porOperador[k] || 0) + (Number(r.acertos) || 0); }
  return { ok: true, porOperador };
}

// Dias trabalhados por operador no caixa (fechamentos) + se o dia teve ERRO (quebracaixa != null).
// Base dos STREAKS (semanas consecutivas sem erro) e dos dias de erro consecutivos. Mesmo operador/fonte
// do acertosCaixa (sessaocaixa.usuarioid → pessoa.nome; fechamentocaixa.quebracaixaid IS NOT NULL = errou).
async function diasOperadorCaixa(empresaId, { ini, fim, lojaId, limiar = 0 } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return [];
  // errou = a quebra VINCULADA ao fechamento é RELEVANTE: |valor| acima do limiar (micro-diferença de
  // centavos NÃO conta como erro). tipo 'A' e não é correção de cartão (mesma base do quebras()).
  const lim = Math.max(0, Number(limiar) || 0);
  const rows = await erpQuery(`
    SELECT COALESCE(p.nome, u.login, '—') operador,
      to_char(s.datahorainicial::date,'YYYY-MM-DD') dia,
      bool_or(qc.id IS NOT NULL AND abs(COALESCE(qc.valor,0)) > $4 AND COALESCE(qc.tipo,'A')='A' AND qc.origemcorrecaocartaoreceberid IS NULL) errou
    FROM fechamentocaixa f
    JOIN sessaocaixa s ON s.id=f.sessaocaixaid
    LEFT JOIN quebracaixa qc ON qc.id=f.quebracaixaid
    LEFT JOIN usuario u ON u.id=s.usuarioid LEFT JOIN pessoa p ON p.id=u.pessoaid
    WHERE s.unidadenegocioid = ANY($1::bigint[])
      AND s.datahorainicial >= $2::date AND s.datahorainicial < ($3::date + 1)
    GROUP BY COALESCE(p.nome, u.login, '—'), s.datahorainicial::date
    ORDER BY 1, 2`, [unis, ini, fim, lim]).catch(() => []);
  return rows.map(r => ({ operador: (r.operador || '—').trim() || '—', dia: r.dia, errou: r.errou === true || r.errou === 't' }));
}

// Lista de estornos do período (p/ o drill-down do painel da loja).
async function estornosLista(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: true, itens: [] };
  const rows = await erpQuery(`
    SELECT ev.datahora::date::text data, ev.motivo, v.valortotal::float8 valor, p.nome operador, u.login
    FROM estornovenda ev
    LEFT JOIN venda v ON v.id=ev.vendaid
    LEFT JOIN usuario u ON u.id=ev.usuarioid LEFT JOIN pessoa p ON p.id=u.pessoaid
    WHERE ev.unidadenegocioid = ANY($1::bigint[]) AND ev.datahora >= $2::date AND ev.datahora < ($3::date + 1)
    ORDER BY ev.datahora DESC LIMIT 200`, [unis, ini, fim]);
  return { ok: true, itens: rows.map(r => ({ data: r.data, operador: (r.operador || r.login || '—').trim(), valor: round(r.valor), motivo: r.motivo || '' })) };
}

// ── Venda/entrega deixada na tela sem baixar ────────────────────────────────
// Orçamento status 'A' (aberto na tela) cuja data JÁ passou (virou o dia) = não foi baixado.
// Atribuído ao usuário que criou (orcamento.usuarioid). Conta por operador no período.
async function vendasNaTela(empresaId, { ini, fim, lojaId } = {}) {
  const unis = unisEmpresa(empresaId, lojaId);
  if (!unis.length || !habilitado()) return { ok: true, porOperador: {}, itens: [] };
  const rows = await erpQuery(`
    SELECT o.id::text id, o.datahora::date::text data, o.tipo,
           o.unidadenegocioid::int unidade, COALESCE(p.nome, u.login, '—') operador, u.id::text operador_id
    FROM orcamento o
    LEFT JOIN usuario u ON u.id=o.usuarioid
    LEFT JOIN pessoa p ON p.id=u.pessoaid
    WHERE o.status='A'
      AND o.unidadenegocioid = ANY($1::bigint[])
      AND o.datahora >= $2::date AND o.datahora < ($3::date + 1)
      AND o.datahora::date < current_date
    ORDER BY o.datahora DESC`, [unis, ini, fim]);
  const mapLoja = mapaUnidadeLoja(empresaId);
  const porOperador = {};
  const itens = rows.map(r => {
    const nome = (r.operador || '—').trim();
    porOperador[nome] = (porOperador[nome] || 0) + 1;
    return { id: r.id, data: r.data, tipo: r.tipo === 'E' ? 'entrega' : 'venda', operador: nome, operadorId: r.operador_id, loja: (mapLoja.get(Number(r.unidade)) || {}).nome || null };
  });
  return { ok: true, porOperador, itens };
}

// ── A pagar / Desconto do operador (ciclo configurável + contato p/ a Agilidade) ──
function cfgDesconto(emp) {
  const g = k => { try { const r = db.prepare('SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave=?').get(emp, k); return r ? r.valor : null; } catch (e) { return null; } };
  return { diaCorte: Number(g('desconto_dia_corte')) || 25, slaHoras: Number(g('agilidade_sla_horas')) || 4 };
}
function setCfgDesconto(emp, { diaCorte, slaHoras } = {}) {
  const up = (k, v) => { const ex = db.prepare('SELECT 1 FROM tesouraria_config WHERE empresa_id=? AND chave=?').get(emp, k); if (ex) db.prepare('UPDATE tesouraria_config SET valor=? WHERE empresa_id=? AND chave=?').run(String(v), emp, k); else db.prepare('INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES (?,?,?)').run(emp, k, String(v)); };
  if (diaCorte != null) up('desconto_dia_corte', Math.min(28, Math.max(1, Number(diaCorte) || 25)));
  if (slaHoras != null) up('agilidade_sla_horas', Math.max(1, Number(slaHoras) || 4));
  return { ok: true };
}
const horasEntre = (a, b) => (new Date(b).getTime() - new Date(a).getTime()) / 3600000;
function calcNoPrazo(emp, contato_em, retorno_em) {
  if (!contato_em || !retorno_em) return { no_prazo: null, sla: cfgDesconto(emp).slaHoras };
  const sla = cfgDesconto(emp).slaHoras; const h = horasEntre(contato_em, retorno_em);
  return { no_prazo: (h >= 0 && h <= sla) ? 1 : 0, sla, horas: Math.round(h * 10) / 10 };
}
function addApagar(emp, { operador, colaborador_id, loja_id, de, ate, valor, obs, contato_em, retorno_em, usuario } = {}) {
  if (!operador) throw new Error('Informe o operador.');
  if (!(Number(valor) > 0)) throw new Error('Valor inválido.');
  const { no_prazo, sla } = calcNoPrazo(emp, contato_em, retorno_em);
  const id = require('crypto').randomUUID();
  db.prepare(`INSERT INTO tesouraria_apagar (id, empresa_id, operador, loja_id, de, ate, valor, obs, contato_em, retorno_em, sla_horas, no_prazo, status, por)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'aberto', ?)`)
    .run(id, emp, String(operador).trim(), loja_id || null, de || null, ate || null, round(valor), obs || null, contato_em || null, retorno_em || null, sla, no_prazo, (usuario && (usuario.nome || usuario.id)) || null);
  return { ok: true, id, no_prazo };
}
function registrarContatoApagar(emp, id, { contato_em, retorno_em } = {}) {
  const { no_prazo, sla } = calcNoPrazo(emp, contato_em, retorno_em);
  db.prepare('UPDATE tesouraria_apagar SET contato_em=?, retorno_em=?, sla_horas=?, no_prazo=? WHERE empresa_id=? AND id=?')
    .run(contato_em || null, retorno_em || null, sla, no_prazo, emp, id);
  return { ok: true, no_prazo };
}
function listApagar(emp, { status } = {}) {
  let sql = 'SELECT a.*, l.nome loja_nome FROM tesouraria_apagar a LEFT JOIN lojas l ON l.id=a.loja_id WHERE a.empresa_id=?'; const p = [emp];
  if (status && status !== 'todos') { sql += ' AND a.status=?'; p.push(status); }
  sql += " ORDER BY (a.status='aberto') DESC, a.criado_em DESC";
  const itens = db.prepare(sql).all(...p);
  const { diaCorte, slaHoras } = cfgDesconto(emp);
  const abertoTotal = round(itens.filter(r => r.status === 'aberto').reduce((a, r) => a + (Number(r.valor) || 0), 0));
  return { ok: true, itens, diaCorte, slaHoras, abertoTotal };
}
function quitarApagar(emp, id, { usuario, origem } = {}) {
  db.prepare("UPDATE tesouraria_apagar SET status='pago', pago_em=date('now'), origem_quitacao=?, por=COALESCE(por,?) WHERE empresa_id=? AND id=? AND status='aberto'")
    .run(origem || 'manual', (usuario && (usuario.nome || usuario.id)) || null, emp, id);
  return { ok: true };
}
function quitarTodosApagar(emp, { usuario, origem } = {}) {
  const r = db.prepare("UPDATE tesouraria_apagar SET status='pago', pago_em=date('now'), origem_quitacao=?, por=COALESCE(por,?) WHERE empresa_id=? AND status='aberto'")
    .run(origem || 'manual', (usuario && (usuario.nome || usuario.id)) || null, emp);
  return { ok: true, quitados: r.changes };
}
function removerApagar(emp, id) { db.prepare('DELETE FROM tesouraria_apagar WHERE empresa_id=? AND id=?').run(emp, id); return { ok: true }; }

// ── Pagamentos (quitação PARCIAL) do débito do caixa — Joe 2026-12-03 ────────
// O débito é o acumulado em módulo das diferenças (calculado do ERP). Aqui só guardamos os PAGAMENTOS.
function addPagamentoCaixa(emp, { operador, loja_id, valor, data, obs, usuario } = {}) {
  if (!operador) throw new Error('Informe o operador.');
  const v = round(valor);
  if (!(v > 0)) throw new Error('Informe um valor de pagamento maior que zero.');
  const id = require('crypto').randomUUID();
  db.prepare(`INSERT INTO tesouraria_caixa_pagamento (id, empresa_id, operador, loja_id, valor, data, obs, por)
    VALUES (?,?,?,?,?,?,?,?)`).run(id, emp, String(operador).trim(), loja_id || null, v, (data || new Date().toISOString().slice(0, 10)).slice(0, 10), obs || null, (usuario && (usuario.nome || usuario.id)) || null);
  return { ok: true, id };
}
// Soma paga por operador (mapa nome→total) + lista crua (p/ detalhe/remoção).
function pagamentosCaixa(emp) {
  const itens = db.prepare('SELECT id, operador, loja_id, valor, data, obs, por, criado_em FROM tesouraria_caixa_pagamento WHERE empresa_id=? ORDER BY criado_em DESC').all(emp);
  const porOperador = {};
  for (const p of itens) { const k = (p.operador || '').trim(); porOperador[k] = round((porOperador[k] || 0) + (Number(p.valor) || 0)); }
  return { ok: true, itens, porOperador };
}
function removerPagamentoCaixa(emp, id) { db.prepare('DELETE FROM tesouraria_caixa_pagamento WHERE empresa_id=? AND id=?').run(emp, id); return { ok: true }; }

// ── Controle de saldo bancário (substitui a planilha) ───────────────────────
// Lista as contas de banco do ERP + a data da última conciliação e o saldo que o financeiro anotou,
// mais a referência do sistema (até quando o extrato já foi conciliado) p/ comparar.
async function saldosBanco(empresaId) {
  const mapLoja = mapaUnidadeLoja(empresaId);
  let contas = [];
  if (habilitado()) {
    contas = await erpQuery(`
      SELECT cc.id::text conta_id, cc.nome conta_nome, cc.unidadenegocioid::int loja_erp,
        to_char(MAX(eb.datahora) FILTER (WHERE ec.id IS NOT NULL),'YYYY-MM-DD') conciliado_ate_sistema,
        to_char(MAX(eb.datahora),'YYYY-MM-DD') ultima_linha,
        COUNT(eb.id) FILTER (WHERE ec.id IS NULL) pendentes
      FROM contabancaria cb
      JOIN contacorrente cc ON cc.id=cb.contacorrenteid AND cc.status='A'
      LEFT JOIN extratobancario eb ON eb.contabancariaid=cb.id
      LEFT JOIN extratobancarioconciliacao ec ON ec.extratobancarioid=eb.id
      GROUP BY cc.id, cc.nome, cc.unidadenegocioid
      ORDER BY cc.nome`, []);
  }
  const salvos = {};
  db.prepare('SELECT * FROM tesouraria_saldo_banco WHERE empresa_id=?').all(empresaId).forEach(r => { salvos[r.conta_id] = r; });
  return contas.map(c => {
    const s = salvos[c.conta_id] || {};
    const loja = mapLoja.get(Number(c.loja_erp));
    return {
      conta_id: c.conta_id, conta_nome: c.conta_nome, loja_erp: c.loja_erp, loja: loja ? loja.nome : null,
      conciliado_ate_sistema: c.conciliado_ate_sistema || null, ultima_linha: c.ultima_linha || null, pendentes: Number(c.pendentes) || 0,
      data_conciliacao: s.data_conciliacao || null, saldo: s.saldo != null ? s.saldo : null, obs: s.obs || null, por: s.por || null, atualizado_em: s.atualizado_em || null,
    };
  });
}
function setSaldoBanco(empresaId, { conta_id, conta_nome, loja_erp, data_conciliacao, saldo, obs, usuario } = {}) {
  if (!conta_id) throw new Error('Conta não informada.');
  db.prepare(`INSERT INTO tesouraria_saldo_banco (empresa_id, conta_id, conta_nome, loja_erp, data_conciliacao, saldo, obs, por, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?, datetime('now'))
    ON CONFLICT(empresa_id,conta_id) DO UPDATE SET conta_nome=excluded.conta_nome, loja_erp=excluded.loja_erp, data_conciliacao=excluded.data_conciliacao, saldo=excluded.saldo, obs=excluded.obs, por=excluded.por, atualizado_em=excluded.atualizado_em`)
    .run(empresaId, String(conta_id), conta_nome || null, loja_erp != null ? Number(loja_erp) : null,
      data_conciliacao || null, (saldo != null && saldo !== '') ? Number(saldo) : null, obs || null, (usuario && (usuario.nome || usuario.id)) || null);
  return { ok: true };
}

// ── Conferência dos caixas (substitui a planilha): por loja, até que data está finalizado + obs ──
function listConferencia(empresaId) {
  const lojas = db.prepare(`SELECT id, nome, apelido FROM lojas WHERE empresa_id=? AND ativa=1 ORDER BY nome`).all(empresaId);
  const conf = {}; db.prepare('SELECT loja_id, finalizado_ate, observacao, por, atualizado_em FROM caixa_conferencia WHERE empresa_id=?').all(empresaId).forEach(r => { conf[r.loja_id] = r; });
  return lojas.map(l => { const c = conf[l.id] || {}; return { loja_id: l.id, loja: l.nome, apelido: l.apelido || '', finalizado_ate: c.finalizado_ate || '', observacao: c.observacao || '', por: c.por || null, atualizado_em: c.atualizado_em || null }; });
}
function setConferencia(empresaId, { loja_id, finalizado_ate, observacao, usuario } = {}) {
  if (!loja_id) throw new Error('Loja não informada.');
  const fa = /^\d{4}-\d{2}-\d{2}$/.test(String(finalizado_ate || '')) ? finalizado_ate : null;
  db.prepare(`INSERT INTO caixa_conferencia (loja_id, empresa_id, finalizado_ate, observacao, por, atualizado_em)
    VALUES (?,?,?,?,?, datetime('now'))
    ON CONFLICT(loja_id) DO UPDATE SET finalizado_ate=excluded.finalizado_ate, observacao=excluded.observacao, por=excluded.por, atualizado_em=excluded.atualizado_em`)
    .run(loja_id, empresaId, fa, observacao || null, (usuario && (usuario.nome || usuario.id)) || null);
  return { ok: true };
}
// Avança a conferência da loja para `data` (só pra frente — nunca regride; preserva a observação).
// Usado quando a gestão valida a conferência de um depósito do dia X: a "Conferência dos caixas"
// (conferência da MOVIMENTAÇÃO) passa a mostrar que está conferido até X. Joe 2026-12-03.
function avancarConferencia(empresaId, loja_id, data, usuario) {
  if (!loja_id || !/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) return false;
  const cur = db.prepare('SELECT finalizado_ate, observacao FROM caixa_conferencia WHERE empresa_id=? AND loja_id=?').get(empresaId, loja_id);
  if (cur && cur.finalizado_ate && String(cur.finalizado_ate) >= String(data)) return false; // já conferido até essa data ou depois
  const por = (usuario && (usuario.nome || usuario.id)) || null;
  if (cur) db.prepare(`UPDATE caixa_conferencia SET finalizado_ate=?, por=?, atualizado_em=datetime('now') WHERE empresa_id=? AND loja_id=?`).run(data, por, empresaId, loja_id);
  else db.prepare(`INSERT INTO caixa_conferencia (loja_id, empresa_id, finalizado_ate, observacao, por, atualizado_em) VALUES (?,?,?,?,?, datetime('now'))`).run(loja_id, empresaId, data, null, por);
  return true;
}

module.exports = { getConfig, setConfig, getMotivos, setMotivos, listConferencia, setConferencia, avancarConferencia, quebras, marcarCobranca, indicadoresSetor, indicadoresRisco, sessoesDia, cancelamentos, mapaUsuarioColaborador, cuponsPorOperador, premiarTopOperador, aplicarPontosQuebra, debitosOperador, marcarPagoCobranca, conferenciaCaixa, caixasPeriodo, estornosLista, acertosCaixa, diasOperadorCaixa, addDiferencaAvulsa, removerDiferencaAvulsa, vendasNaTela, cfgDesconto, setCfgDesconto, addApagar, registrarContatoApagar, listApagar, quitarApagar, quitarTodosApagar, removerApagar, saldosBanco, setSaldoBanco, addPagamentoCaixa, pagamentosCaixa, removerPagamentoCaixa };

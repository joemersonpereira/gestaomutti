// caixaPontos.js — Caixa Destaque por PONTOS (Joe 2026-11-11).
// Ranking TRIMESTRAL por operador, somando os critérios (valores configuráveis em caixa_pontos_regra):
//  AUTO (saem do ERP): diferença de caixa por faixa (-1/-5/-30), erro de sangria (-2, quebra origem 'sangria'),
//      modalidade errada (-1, "troca de forma" na conciliação de cartão).
//  AVULSO (lançado pela gestão): qualquer critério manual + ponto/diferença avulsos (caixa_pontos_lancamento).
// Cada contribuição guarda o CRITÉRIO que gerou (transparência). "Perdoar sem pontos" (apuração da diferença)
// tira a diferença do cálculo. Ganha quem alcança o mínimo (default 30). Pontualidade (Tangerino) e
// acerto, streaks (semanas consecutivas sem erro) e dias de erro consecutivos JÁ são calculados (via diasOperadorCaixa).
const db = require('../db/connection');
const t = require('./tesourariaErp');
const cc = require('./conciliacaoCartao');
const tang = require('./tangerino');
const crypto = require('crypto');
const uuid = () => crypto.randomUUID();

// Horário do mês (seg-sex) p/ validar pontualidade. Agora POR OPERADOR (colaborador_id).
// colaborador_id '' = padrão da loja (fallback); loja_id '' = vale p/ todas.
function getHorario(emp, { ano, mes, lojaId, colaboradorId } = {}) {
  const q = (lj, cid) => db.prepare('SELECT * FROM caixa_horario_mes WHERE empresa_id=? AND ano=? AND mes=? AND loja_id=? AND colaborador_id=?').get(emp, Number(ano), Number(mes), lj, cid);
  const cid = colaboradorId || '';
  // 1) operador na loja  2) operador global  3) padrão da loja  4) padrão global
  return (cid && (q(lojaId || '', cid) || q('', cid))) || q(lojaId || '', '') || (lojaId ? q('', '') : null);
}
function setHorario(emp, { ano, mes, lojaId, colaboradorId, entrada, saida_almoco, volta_almoco, saida, tolerancia_min }) {
  const lj = lojaId || '', cid = colaboradorId || '';
  const ex = db.prepare('SELECT id FROM caixa_horario_mes WHERE empresa_id=? AND ano=? AND mes=? AND loja_id=? AND colaborador_id=?').get(emp, Number(ano), Number(mes), lj, cid);
  if (ex) db.prepare('UPDATE caixa_horario_mes SET entrada=?, saida_almoco=?, volta_almoco=?, saida=?, tolerancia_min=?, atualizado_em=datetime(\'now\') WHERE id=?')
    .run(entrada || null, saida_almoco || null, volta_almoco || null, saida || null, Number(tolerancia_min) || 5, ex.id);
  else db.prepare('INSERT INTO caixa_horario_mes (id, empresa_id, ano, mes, loja_id, colaborador_id, entrada, saida_almoco, volta_almoco, saida, tolerancia_min) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(uuid(), emp, Number(ano), Number(mes), lj, cid, entrada || null, saida_almoco || null, volta_almoco || null, saida || null, Number(tolerancia_min) || 5);
  return { ok: true };
}
// Lista os horários cadastrados no mês (padrão + por operador), com o nome do colaborador.
function listarHorarios(emp, { ano, mes } = {}) {
  const rows = db.prepare(`SELECT h.*, c.nome colaborador_nome, l.nome loja_nome
    FROM caixa_horario_mes h LEFT JOIN colaboradores c ON c.id=h.colaborador_id LEFT JOIN lojas l ON l.id=h.loja_id
    WHERE h.empresa_id=? AND h.ano=? AND h.mes=? ORDER BY (h.colaborador_id=''), c.nome`).all(emp, Number(ano), Number(mes));
  return { ok: true, horarios: rows };
}
function removerHorario(emp, id) { db.prepare('DELETE FROM caixa_horario_mes WHERE empresa_id=? AND id=?').run(emp, id); return { ok: true }; }
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const pad = n => String(n).padStart(2, '0');

function trimestreRange(ano, tri) {
  const m0 = (Number(tri) - 1) * 3 + 1;            // 1,4,7,10
  const ini = `${ano}-${pad(m0)}-01`;
  const mEnd = m0 + 2;                              // 3,6,9,12
  const lastDay = new Date(Number(ano), mEnd, 0).getDate();
  const fim = `${ano}-${pad(mEnd)}-${pad(lastDay)}`;
  return { ini, fim };
}

// ── Ciclo de apuração CONFIGURÁVEL do Caixa Destaque (Joe 2026-11-11) ───────────
// A cada N meses (1/2/3/4/6/12) fechando no DIA DE CORTE (ex.: a cada 3 meses, dia 25 → 25).
// destaque_ciclo_meses (default 3 = trimestral) e destaque_dia_corte (default 1).
function cicloConfig(emp) {
  const g = k => { try { const r = db.prepare('SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave=?').get(emp, k); return r ? Number(r.valor) : null; } catch (e) { return null; } };
  let meses = g('destaque_ciclo_meses') || 3; if (![1, 2, 3, 4, 6, 12].includes(meses)) meses = 3;
  let diaCorte = g('destaque_dia_corte') || 1; diaCorte = Math.min(28, Math.max(1, diaCorte));
  return { meses, diaCorte, periodos: 12 / meses };
}
function setCiclo(emp, { meses, diaCorte } = {}) {
  const up = (k, v) => { const ex = db.prepare('SELECT 1 FROM tesouraria_config WHERE empresa_id=? AND chave=?').get(emp, k); if (ex) db.prepare('UPDATE tesouraria_config SET valor=? WHERE empresa_id=? AND chave=?').run(String(v), emp, k); else db.prepare('INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES (?,?,?)').run(emp, k, String(v)); };
  if (meses != null) { let m = Number(meses) || 3; if (![1, 2, 3, 4, 6, 12].includes(m)) m = 3; up('destaque_ciclo_meses', m); }
  if (diaCorte != null) up('destaque_dia_corte', Math.min(28, Math.max(1, Number(diaCorte) || 1)));
  return { ok: true };
}
const fmtD = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Janela [ini, fim] (inclusive) do período `periodo` (1-based) no ano, conforme o ciclo configurado.
function periodoRange(emp, ano, periodo) {
  const { meses, diaCorte } = cicloConfig(emp);
  const p = Math.max(1, Number(periodo) || 1);
  const startMonth0 = (p - 1) * meses;             // 0-based mês de início dentro do ano
  const ini = new Date(Number(ano), startMonth0, diaCorte);
  const fimEx = new Date(Number(ano), startMonth0 + meses, diaCorte);  // exclusivo
  const fim = new Date(fimEx.getTime() - 86400000);  // último dia inclusive
  return { ini: fmtD(ini), fim: fmtD(fim), meses, diaCorte, periodos: 12 / meses };
}
// Em que (ano, periodo) cai a data de hoje, respeitando o dia de corte.
function periodoAtual(emp, hoje = new Date()) {
  const { meses, diaCorte } = cicloConfig(emp);
  let y = hoje.getFullYear(), m0 = hoje.getMonth();
  if (hoje.getDate() < diaCorte) { m0 -= 1; if (m0 < 0) { m0 = 11; y -= 1; } }
  return { ano: y, periodo: Math.floor(m0 / meses) + 1 };
}
// Rótulo amigável do período (ex.: "25/01 a 24/04/2026").
function periodoLabel(emp, ano, periodo) {
  const { ini, fim } = periodoRange(emp, ano, periodo);
  const br = s => s.slice(8, 10) + '/' + s.slice(5, 7);
  return `${br(ini)} a ${br(fim)}/${fim.slice(0, 4)}`;
}

function regrasMapa(emp) {
  const m = {};
  db.prepare('SELECT chave, label, pontos, tipo, desclassifica, ativo FROM caixa_pontos_regra WHERE empresa_id=?').all(emp)
    .forEach(r => { m[r.chave] = r; });
  return m;
}
function minimo(emp) {
  try { const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='pontos_minimo_premiacao'").get(emp); return r ? (Number(r.valor) || 0) : 30; } catch (e) { return 30; }
}
function faixaDiferenca(valorAbs) {
  if (valorAbs <= 30) return 'dif_ate30';
  if (valorAbs <= 100) return 'dif_30a100';
  return 'dif_acima100';
}

async function rankingPontos(emp, { ano, tri, lojaId, ini: iniArg, fim: fimArg } = {}) {
  const atual = periodoAtual(emp);
  ano = Number(ano) || atual.ano;
  tri = Number(tri) || atual.periodo;             // "tri" agora = índice do período do ciclo configurado
  const pr = periodoRange(emp, ano, tri);
  // Data LIVRE (de/até): quando ini/fim vêm válidos, usa o intervalo escolhido no lugar do período do ciclo.
  const usaRange = /^\d{4}-\d{2}-\d{2}$/.test(String(iniArg || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(fimArg || ''));
  const ini = usaRange ? String(iniArg) : pr.ini;
  const fim = usaRange ? String(fimArg) : pr.fim;
  const { meses, diaCorte, periodos } = pr;
  const reg = regrasMapa(emp);
  const min = minimo(emp);
  // Tolerância do acerto: diferença dentro de ±limiar (padrão R$5) = ACERTO (+), não penaliza (Joe 2026-12-01).
  const limiar = (() => { try { return Number(t.getConfig(emp).limiar) || 5; } catch (e) { return 5; } })();
  const pts = ch => (reg[ch] && reg[ch].ativo !== 0 ? Number(reg[ch].pontos) || 0 : 0);
  const ativo = ch => reg[ch] && reg[ch].ativo !== 0;

  // acumulador por operador (nome)
  const ops = new Map();
  const get = nome => { const k = (nome || '—').trim() || '—'; if (!ops.has(k)) ops.set(k, { operador: k, total: 0, desclassificado: false, criterios: {} }); return ops.get(k); };
  const add = (nome, chave, pontos, n = 1) => {
    if (!pontos && !(reg[chave] && reg[chave].desclassifica)) { /* ainda registra o critério mesmo com 0? não */ }
    const o = get(nome);
    const c = o.criterios[chave] || { chave, label: (reg[chave] && reg[chave].label) || chave, pontos: 0, n: 0 };
    c.pontos += pontos; c.n += n; o.criterios[chave] = c; o.total += pontos;
    if (reg[chave] && reg[chave].desclassifica) o.desclassificado = true;
  };

  // 1) Diferenças de caixa + sangria (do ERP). Respeita "perdoar sem pontos".
  try {
    const q = await t.quebras(emp, { ini, fim, lojaId: lojaId || null });
    // Dias (por operador) que tiveram CORREÇÃO DE CARTÃO — nesses dias NÃO há +2 de acerto da diferença
    // de cash (Joe 2026-12-01: "se a diferença estiver na média, não ganha os 2 pontos").
    const diasComCorrecao = new Map();
    for (const d of (q.quebras || [])) { if (d.origem === 'correcao_cartao') { const k = (d.operador || '—').trim(); if (!diasComCorrecao.has(k)) diasComCorrecao.set(k, new Set()); diasComCorrecao.get(k).add(d.data); } }
    const temCorrecao = (nome, data) => { const s = diasComCorrecao.get((nome || '—').trim()); return !!(s && s.has(data)); };
    const corrAplicada = new Set(); // correção de cartão penaliza SÓ 1 ponto por operador/dia (Joe 2026-12-03)
    for (const d of (q.quebras || [])) {
      const perdoadoSemPontos = d.cobranca && d.cobranca.status === 'perdoado' && String(d.cobranca.observacao || '').startsWith('[sem pontos]');
      if (perdoadoSemPontos) continue;
      if (d.etiqueta || d.origem === 'etiqueta') continue; // ERRO DE ETIQUETA: cobra a diferença, mas NÃO ganha/perde ponto (Joe 2026-12-03)
      const abs = Math.abs(d.valorApurado != null ? Number(d.valorApurado) : (Number(d.valor) || 0));
      // CORREÇÃO DE CARTÃO: perde SÓ 1 ponto (o critério correcao_cartao), NUNCA +2 de acerto e NUNCA a
      // faixa por valor — Joe 2026-12-03 (CORREÇÕES NOVAS): "só perde 1 ponto, tinha caixa perdendo 2".
      if (d.origem === 'correcao_cartao') {
        const kc = (d.operador || '—').trim() + '|' + d.data;
        if (ativo('correcao_cartao') && !corrAplicada.has(kc)) { add(d.operador, 'correcao_cartao', pts('correcao_cartao')); corrAplicada.add(kc); }
        continue;
      }
      // sangria também é diferença de CASH → entra pelo VALOR. O "erro de sangria" (−2) é MANUAL (a gestão
      // marca quando SABE que foi sangria; o ERP não classifica isso de forma confiável).
      // Quando há APURAÇÃO (gerente corrigiu, ex.: sangria esquecida), os pontos usam o VALOR APURADO
      // (ex.: falta 99,75 apurada p/ 0,25 → vira acerto +2; o −2 da sangria entra pela ação manual).
      if (abs <= limiar) { if (ativo('acerto_caixa') && !temCorrecao(d.operador, d.data)) add(d.operador, 'acerto_caixa', pts('acerto_caixa')); continue; } // dentro de ±limiar = acerto (+2), salvo se teve correção no dia
      const ch = faixaDiferenca(abs);
      if (ativo(ch)) add(d.operador, ch, pts(ch));
    }
  } catch (e) { /* ERP indisponível: segue sem diferença */ }

  // Regras MANUAIS (modalidade errada, venda na tela, agilidade, pontualidade, erro 3/5 dias, sangria…)
  // NÃO são mais calculadas aqui: a gestão lança pela ⭐ (viram caixa_pontos_lancamento, somadas abaixo).

  // 3) Lançamentos AVULSOS/MANUAIS (pontos e critérios manuais) no período.
  try {
    const lanc = db.prepare(`SELECT operador_nome, regra_chave, SUM(pontos) pontos, COUNT(*) n
      FROM caixa_pontos_lancamento WHERE empresa_id=? AND data>=? AND data<=? GROUP BY operador_nome, regra_chave`).all(emp, ini, fim);
    for (const l of lanc) add(l.operador_nome, l.regra_chave || 'avulso', Number(l.pontos) || 0, Number(l.n) || 0);
  } catch (e) { /* sem lançamentos */ }

  // 4) ACERTO de caixa (fechamento sem quebra = diferença zero) — ponto positivo automático.
  try {
    if (ativo('acerto_caixa')) {
      const ac = await t.acertosCaixa(emp, { ini, fim, lojaId: lojaId || null });
      for (const [nome, n] of Object.entries(ac.porOperador || {})) { if (n > 0) add(nome, 'acerto_caixa', pts('acerto_caixa') * n, n); }
    }
  } catch (e) { /* ERP indisponível */ }

  // 4b) SEMANAS SEM ERRAR (automático) — escada que ACUMULA por nível (Joe 2026-12-01):
  //   1ª sem +5 · 2ª +15 · 3ª +30 · 4ª +50 · depois da 4ª RESETA e recomeça do +5.
  //   Semana = seg→dom; só conta se trabalhou ≥4 dias; "sem errar" = nenhuma diferença fora de ±limiar.
  //   Qualquer erro ZERA a sequência. (gaps de semana <4 dias não avançam nem zeram.)
  try {
    const usaStreak = ['sem_erro_1sem', 'sem_erro_2sem', 'sem_erro_3sem', 'sem_erro_4sem'].some(ativo);
    if (usaStreak) {
      const dias = await t.diasOperadorCaixa(emp, { ini, fim, lojaId: lojaId || null, limiar });
      const semanaIdx = s => Math.floor((Date.parse(s + 'T00:00:00Z') / 86400000 + 3) / 7); // nº da semana (base segunda)
      const LADDER = { 1: 'sem_erro_1sem', 2: 'sem_erro_2sem', 3: 'sem_erro_3sem', 4: 'sem_erro_4sem' };
      const porOp = new Map();
      for (const d of (dias || [])) { const k = (d.operador || '—').trim() || '—'; if (!porOp.has(k)) porOp.set(k, []); porOp.get(k).push(d); }
      for (const [nome, lista] of porOp) {
        // agrega por semana: nº de dias trabalhados + se houve erro
        const wk = new Map();
        for (const d of lista) { const w = semanaIdx(d.dia); const o = wk.get(w) || { dias: 0, erro: false }; o.dias++; if (d.errou) o.erro = true; wk.set(w, o); }
        let streak = 0;
        for (const w of [...wk.keys()].sort((a, b) => a - b)) {
          const s = wk.get(w);
          if (s.erro) { streak = 0; continue; }          // errou na semana → zera
          if (s.dias < 4) continue;                       // <4 dias → não avança nem zera
          streak = (streak % 4) + 1;                      // avança 1→2→3→4→1… (reseta após a 4ª)
          const ch = LADDER[streak];
          if (ativo(ch)) add(nome, ch, pts(ch), 1);
        }
      }
    }
  } catch (e) { /* ERP indisponível: segue sem sequência */ }

  const ranking = [...ops.values()].map(o => ({
    operador: o.operador, total: r2(o.total), desclassificado: o.desclassificado,
    elegivel: !o.desclassificado && o.total >= min,
    criterios: Object.values(o.criterios).sort((a, b) => a.pontos - b.pontos),
  })).sort((a, b) => (b.desclassificado ? -1 : 1) - (a.desclassificado ? -1 : 1) || b.total - a.total);

  const brD = sdt => sdt.slice(8, 10) + '/' + sdt.slice(5, 7);
  const label = usaRange ? `${brD(ini)} a ${brD(fim)}/${fim.slice(0, 4)} (personalizado)` : periodoLabel(emp, ano, tri);
  return { ok: true, ano, tri, personalizado: usaRange, periodo: { ini, fim }, ciclo: { meses, diaCorte, periodos, label }, minimo: min, ranking };
}

// Planilha de ponto do mês (Tangerino): entrada/saída por colaborador por dia + atraso vs horário padrão.
async function pontoMes(emp, { ano, mes, lojaId } = {}) {
  if (!tang.habilitado()) return { ok: false, erro: 'Tangerino não configurado.' };
  const ini = `${ano}-${pad(mes)}-01`;
  const lastDay = new Date(Number(ano), Number(mes), 0).getDate();
  const fim = `${ano}-${pad(mes)}-${pad(lastDay)}`;
  const h = getHorario(emp, { ano, mes, lojaId: lojaId || '' });
  const tgNome = {};
  db.prepare("SELECT nome, tangerino_id FROM colaboradores WHERE tangerino_id IS NOT NULL AND tangerino_id<>''").all().forEach(c => { tgNome[String(c.tangerino_id)] = c.nome; });
  const bat = await tang.todasBatidas({ startDate: ini, endDate: fim });
  const dias = {};
  for (const b of bat) {
    const ts = b.dateIn ? Number(b.dateIn) : null; if (!ts) continue;
    const dia = new Date(ts).toISOString().slice(0, 10);
    const k = String(b.employeeId) + '|' + dia;
    if (!dias[k]) dias[k] = { ins: [], outs: [] };
    dias[k].ins.push(ts); if (b.dateOut) dias[k].outs.push(Number(b.dateOut));
  }
  const hm = ts => new Date(ts).toTimeString().slice(0, 5);
  const rows = [];
  for (const [k, v] of Object.entries(dias)) {
    const [eid, dia] = k.split('|'); const nome = tgNome[eid] || ('Tangerino ' + eid);
    const entradaTs = Math.min(...v.ins); const saidaTs = v.outs.length ? Math.max(...v.outs) : Math.max(...v.ins);
    let atraso = '';
    if (h && h.entrada) { const [eh, em] = String(h.entrada).split(':').map(Number); const esp = new Date(dia + 'T00:00:00'); esp.setHours(eh || 0, em || 0, 0, 0); atraso = Math.round((entradaTs - esp.getTime()) / 60000); }
    const dow = new Date(dia + 'T12:00:00').getDay();
    rows.push({ colaborador: nome, data: dia, dia_semana: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][dow], entrada: hm(entradaTs), saida: hm(saidaTs), atraso });
  }
  rows.sort((a, b) => a.colaborador.localeCompare(b.colaborador) || a.data.localeCompare(b.data));
  return { ok: true, horario: h || null, rows };
}

// Lançamento avulso de pontos OU de diferença (a diferença avulsa também é só pontos aqui).
function lancar(emp, { operador_nome, colaborador_id, loja_id, data, regra_chave, pontos, obs, usuario }) {
  if (!operador_nome) throw new Error('Informe o operador.');
  const d = (data || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const id = uuid();
  db.prepare(`INSERT INTO caixa_pontos_lancamento (id, empresa_id, colaborador_id, operador_nome, loja_id, data, regra_chave, pontos, origem, obs, por)
    VALUES (?,?,?,?,?,?,?,?, 'avulso', ?, ?)`)
    .run(id, emp, colaborador_id || null, String(operador_nome).trim(), loja_id || null, d, regra_chave || 'avulso', Math.round(Number(pontos) || 0), obs || null, (usuario && (usuario.nome || usuario.id)) || null);
  return { ok: true, id };
}
function listarLancamentos(emp, { ano, tri } = {}) {
  const atual = periodoAtual(emp);
  const { ini, fim } = periodoRange(emp, Number(ano) || atual.ano, Number(tri) || atual.periodo);
  const rows = db.prepare('SELECT * FROM caixa_pontos_lancamento WHERE empresa_id=? AND data>=? AND data<=? ORDER BY data DESC, criado_em DESC').all(emp, ini, fim);
  return { ok: true, lancamentos: rows };
}
function removerLancamento(emp, id) {
  db.prepare('DELETE FROM caixa_pontos_lancamento WHERE empresa_id=? AND id=?').run(emp, id);
  return { ok: true };
}

// Snapshot persistente do ranking: abre na hora o último salvo; recalcula só com forcar.
function rankingSnapshot(emp, ano, periodo, lojaId) {
  const row = db.prepare('SELECT payload, atualizado_em FROM caixa_ranking_cache WHERE empresa_id=? AND ano=? AND periodo=? AND loja_id=?').get(emp, Number(ano), Number(periodo), lojaId || '');
  if (!row || !row.payload) return null;
  try { return { payload: JSON.parse(row.payload), atualizado_em: row.atualizado_em }; } catch (e) { return null; }
}
async function rankingComCache(emp, { ano, tri, lojaId, forcar, ini, fim } = {}) {
  // Data livre (de/até) não entra no cache de ciclo (senão sobrescreveria o snapshot do período): calcula direto.
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(ini || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(fim || ''))) {
    return rankingPontos(emp, { ano, tri, lojaId: lojaId || null, ini, fim });
  }
  const atual = periodoAtual(emp);
  ano = Number(ano) || atual.ano;
  tri = Number(tri) || atual.periodo;
  const lj = lojaId || '';
  if (!forcar) {
    const snap = rankingSnapshot(emp, ano, tri, lj);
    if (snap) return { ...snap.payload, ano, tri, cache: { salvo: true, atualizado_em: snap.atualizado_em } };
  }
  const r = await rankingPontos(emp, { ano, tri, lojaId: lojaId || null });
  try {
    db.prepare(`INSERT INTO caixa_ranking_cache (empresa_id, ano, periodo, loja_id, payload, atualizado_em) VALUES (?,?,?,?,?, datetime('now'))
      ON CONFLICT(empresa_id,ano,periodo,loja_id) DO UPDATE SET payload=excluded.payload, atualizado_em=excluded.atualizado_em`).run(emp, ano, tri, lj, JSON.stringify(r));
  } catch (e) { /* cache é opcional */ }
  const row = db.prepare('SELECT atualizado_em FROM caixa_ranking_cache WHERE empresa_id=? AND ano=? AND periodo=? AND loja_id=?').get(emp, ano, tri, lj);
  return { ...r, cache: { salvo: false, atualizado_em: row ? row.atualizado_em : null } };
}

// Regras AUTOMÁTICAS (calculadas pelo motor) — todo o resto é MANUAL (lançado pela gestão na ⭐).
const CHAVES_AUTO = new Set(['acerto_caixa', 'dif_ate30', 'dif_30a100', 'dif_acima100', 'sem_erro_1sem', 'sem_erro_2sem', 'sem_erro_3sem', 'sem_erro_4sem', 'correcao_cartao']);
// Valores das regras AUTOMÁTICAS de diferença/acerto (p/ mostrar os pontos de cada diferença na linha).
function regrasAuto(emp) {
  const r = regrasMapa(emp);
  const v = ch => (r[ch] && r[ch].ativo !== 0 ? Number(r[ch].pontos) || 0 : 0);
  const limiar = (() => { try { return Number(t.getConfig(emp).limiar) || 5; } catch (e) { return 5; } })();
  return { limiar, acerto: v('acerto_caixa'), ate30: v('dif_ate30'), de30a100: v('dif_30a100'), acima100: v('dif_acima100'), correcao: v('correcao_cartao') };
}
// Lista das regras MANUAIS ativas (p/ o menu da ⭐): chave, label, pontos. Exclui as automáticas.
function regrasManuais(emp) {
  const rows = db.prepare('SELECT chave, label, pontos FROM caixa_pontos_regra WHERE empresa_id=? AND COALESCE(ativo,1)=1 ORDER BY pontos DESC, label').all(emp);
  return rows.filter(r => !CHAVES_AUTO.has(r.chave)).map(r => ({ chave: r.chave, label: r.label || r.chave, pontos: Number(r.pontos) || 0 }));
}
// Soma dos lançamentos manuais por operador+dia num período (p/ a linha da Diferenças mostrar o líquido do dia).
function lancamentosPeriodo(emp, { ini, fim } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ini || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(fim || ''))) return { itens: [] };
  const rows = db.prepare(`SELECT operador_nome, data, SUM(pontos) pontos FROM caixa_pontos_lancamento
    WHERE empresa_id=? AND data>=? AND data<=? GROUP BY operador_nome, data`).all(emp, ini, fim);
  return { itens: rows };
}
// Lançamentos manuais de um operador num dia (p/ listar/excluir na ⭐).
function lancamentosDia(emp, { operador, data } = {}) {
  if (!operador || !/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) return { ok: false, itens: [], total: 0 };
  const itens = db.prepare(`SELECT id, regra_chave, pontos, obs, por, criado_em FROM caixa_pontos_lancamento
    WHERE empresa_id=? AND operador_nome=? AND data=? ORDER BY criado_em DESC`).all(emp, String(operador).trim(), data);
  return { ok: true, itens, total: itens.reduce((s, x) => s + (Number(x.pontos) || 0), 0) };
}

// Pontos do Caixa Destaque de UM operador NUM dia (mesma engine do ranking, janela = o dia). Joe 2026-11-30.
// Usado na aba Diferenças p/ mostrar quantos pontos a pessoa fez naquele dia (e permitir ajuste manual).
async function pontosDoDia(emp, { operador, data, lojaId } = {}) {
  if (!operador || !/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) return { ok: false, erro: 'Informe operador e data.' };
  const r = await rankingPontos(emp, { ini: String(data), fim: String(data), lojaId: lojaId || null });
  const alvo = String(operador).trim().toLowerCase();
  const o = (r.ranking || []).find(x => (x.operador || '').trim().toLowerCase() === alvo);
  return { ok: true, data, operador, total: o ? o.total : 0, criterios: o ? o.criterios : [], encontrado: !!o };
}

module.exports = { rankingPontos, rankingComCache, pontosDoDia, regrasAuto, regrasManuais, lancamentosDia, lancamentosPeriodo, lancar, listarLancamentos, removerLancamento, trimestreRange, getHorario, setHorario, listarHorarios, removerHorario, pontoMes, cicloConfig, setCiclo, periodoRange, periodoAtual, periodoLabel };

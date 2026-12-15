// escalaGerador.js — Fatia 2: GERADOR da escala por recozimento simulado (simulated annealing).
// Segue as regras ao gerar, mas NUNCA bloqueia: o resultado é a melhor escala achada; os alertas
// (fatia 3) apontam o que ficou irregular. As penalidades abaixo são pesos de OTIMIZAÇÃO (quanto maior,
// mais o sistema evita), conforme a tabela do spec — não são valores de negócio editáveis.
const db = require('../db/connection');
const { randomUUID } = require('crypto');
const esc = require('./escalaTrabalho');

const PESOS = {
  faltaPessoa: 100,      // falta de pessoa na loja (por pessoa/dia)
  excesso: 2,            // pessoa a mais que o necessário
  faltaFuncao: 60,       // falta de caixa/perfumista/online. A cobertura da função vem de ter CAPACIDADE
  //   (gente "também caixa/online", contada nas linhas de caixa/online) — não de peso alto que negaria
  //   folga em loja apertada. Ex.: estagiária marcada tambem_caixa+cobre_efetivo substitui o caixa na folga.
  faltaEntregMoto: 8,    // falta de entregador: peso BAIXO — na folga dele o moto-táxi cobre (Joe 2026-12-09)
  faltaFechaNoite: 80,   // faltam pessoas pra fechar à noite (por pessoa)
  diasSeguidos: 120,     // mais dias seguidos que o máximo (por dia a mais)
  domingosSeguidos: 200, // mais domingos seguidos que o máximo, ou quebra da escala quinzenal
  doisDomingos: 25,      // 2 domingos seguidos (com preferência de alternar ligada)
  domingoExtra: 40,      // domingos no mês além dos compensáveis
  descanso11: 150,       // fecha à noite e volta cedo (<11h)
  foraBaseNormal: 4,     // pessoa fora da loja base (dia normal)
  foraBaseFechaNoite: 40,// idem, pra quem fecha à noite
  foraLotacao: 50,       // sair da LOTAÇÃO explícita do grupo (Joe 2026-12-12): mais forte que a base incidental,
  //   mas < faltaPessoa(100) — buraco real em outra loja ainda puxa a pessoa pra lá.
  folgaFaltante: 90,     // semana com menos folgas que o regime (CLT art.67). Fica ABAIXO da cobertura
  //   (faltaPessoa 100, faltaTurmaOficial 95): a loja funcionando e as TURMAS OBRIGATÓRIAS vêm primeiro
  //   (Joe 2026-12-14). O 5x2 sai equilibrado do recozimento; o passe garantirFolgas completa a cota só
  //   onde NÃO piora a cobertura (não derruba nec/função/turma oficial) — senão deixa alerta de falta de folga.
  folgasNaoSeguidas: 2,  // as 2 folgas da semana não seguidas (5x2)
  volanteSemCobertura: 30,// volante trabalhando numa loja/dia SEM folga de fixo pra cobrir (turno fantasma).
  //   < faltaPessoa(100): buraco real ainda puxa o volante. > excesso(2): sem buraco, ele folga. (Joe 2026-12-10)
  faltaTurmaOficial: 95,  // turma OFICIAL (crucial) sem o mínimo na faixa — quase máximo (Joe 2026-12-12):
  //   abaixo das travas legais (diasSeguidos 120, domingosSeguidos 200, descanso 150), mas forte o
  //   bastante pra o gerador GARANTIR o horário crucial.
  bonusTurmaOpcional: 3,  // BÔNUS (custo negativo) por preencher turma OPCIONAL (extra) — pequeno: só
  //   atrai quem já está trabalhando/sobrando, nunca força trabalho extra (folgaFaltante=90 vence).
  // divisão justa de domingos/feriados: 3*(n-1)^2 por pessoa
};
// Pessoa presente na faixa [ini,fim) se algum trecho do horário cadastrado sobrepõe (igual aos
// alertas). Sem horário = presente o dia todo (fixo sem janela).
function hNumG(s) { const m = String(s || '').match(/(\d{1,2})/); return m ? Math.min(23, Math.max(0, Number(m[1]))) : 0; }
function presenteNaFaixaG(str, ini, fim) {
  if (!str) return true;
  let ok = false;
  String(str).split(/[/;,]+/).forEach(f => {
    const m = f.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
    if (m) { const a = Number(m[1]) + Number(m[2]) / 60; let b = Number(m[3]) + Number(m[4]) / 60; if (b < a) b += 24; if (a < fim && b > ini) ok = true; }
  });
  return ok;
}

// ---- utilidades de data/hora --------------------------------------------------------------------
const pad = n => String(n).padStart(2, '0');
function iso(d) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
function addDias(d, n) { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; }
function dowSeg0(d) { return (d.getUTCDay() + 6) % 7; } // 0=Seg .. 6=Dom
function horaNum(txt) { // "07:30" -> 7.5 ; primeiro horário de "10:00-13:00 / 17:00-22:00" -> 10
  const m = String(txt || '').match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) + Number(m[2]) / 60 : null;
}

// período: semanas inteiras (Seg..Dom) que cobrem o mês.
function montarDias(ano, mes, inicio) {
  const ini = new Date(Date.UTC(ano, mes - 1, 1));
  const fim = new Date(Date.UTC(ano, mes, 0)); // último dia do mês
  let d0 = addDias(ini, -dowSeg0(ini));        // volta até a segunda (padrão: mês inteiro)
  // "Gerar a partir de" (Joe 2026-12-12): começa EXATAMENTE na data pedida (1ª semana parcial);
  // os dias antes dela nem entram na grade. Só vale se a data cai dentro do mês-alvo.
  if (inicio && /^\d{4}-\d{2}-\d{2}$/.test(inicio)) {
    const di = new Date(inicio + 'T00:00:00Z');
    if (di > d0 && di <= fim) d0 = di;
  }
  const d1 = addDias(fim, 6 - dowSeg0(fim));   // avança até o domingo
  const dias = [];
  for (let d = new Date(d0); d <= d1; d = addDias(d, 1)) {
    dias.push({ iso: iso(d), dow: dowSeg0(d), noMes: d.getUTCMonth() === mes - 1, semana: 0 });
  }
  let w = 0; dias.forEach((dd, i) => { if (i > 0 && dd.dow === 0) w++; dd.semana = w; });
  return dias;
}

// ---- carga dos cadastros ------------------------------------------------------------------------
function carregar(empresaId, cidade, ano, mes, inicio) {
  const regra = esc.getRegra(empresaId);
  // Só escala loja que TEM rota (turma) definida. Uma loja pode "abrir" sem fazer parte do rodízio
  // de balcão (o Escritório e o Posto, p.ex., ficam na cidade Esplanada-BA mas não têm turma) — sem
  // esse corte, o escritório inteiro entrava na grade da Esplanada sem horário/cobertura. (Joe 2026-12-14)
  const comTurma = new Set(db.prepare('SELECT DISTINCT loja_id FROM esc_turma WHERE empresa_id=?').all(empresaId).map(r => r.loja_id));
  const lojasArr = esc.listarLojas(empresaId, cidade).filter(l => l.config && l.config.abre.some(x => x) && comTurma.has(l.loja_id));
  const lojas = {}; lojasArr.forEach(l => { lojas[l.loja_id] = { id: l.loja_id, nome: l.nome, ...l.config }; });
  const pessoasAll = esc.listarPessoas(empresaId, cidade).filter(p => p.ativo && !p.moto_taxi); // moto-táxi fica fora do rodízio (cobre entrega via pool)
  // só quem tem loja base (ou é volante) numa loja da cidade
  const idsLoja = new Set(Object.keys(lojas));
  const pessoas = pessoasAll.filter(p => p.volante || (p.loja_base_id && idsLoja.has(p.loja_base_id))).map(p => ({
    id: p.colaborador_id, nome: p.nome, lojaBase: p.loja_base_id, volante: p.volante,
    funcao: p.funcao_escala || '', fechaNoite: p.fecha_noite, domQuinzenal: p.domingo_quinzenal,
    tambemCaixa: p.tambem_caixa, tambemOnline: p.tambem_online, entrada: horaNum(p.horario_semana), horarioSemana: p.horario_semana || '',
    // Escala v2: regime próprio (null = global), pode trabalhar domingo, e estagiário (fora da necessidade CLT).
    regime: p.regime || null, podeDomingo: !!p.pode_domingo, estagiario: !!p.estagiario,
    // Escala v3: estagiário VOLANTE (cobre_efetivo) — experiente, PODE assumir vaga de efetivo (conta na necessidade/função).
    cobreEfetivo: !!p.cobre_efetivo,
    // Escala v4: disponibilidade de horário (volante/estagiário) — janela(s) em que a pessoa pode cobrir.
    // Usada p/ escolher substituto compatível com o turno; vazio = sem restrição.
    disponibilidade: p.disponibilidade || '',
  }));
  const dias = montarDias(ano, mes, inicio);
  // férias → mapa colaborador→Set(dias)
  const ferias = {};
  for (const f of esc.listarFerias(empresaId)) {
    for (const d of dias) if (d.iso >= f.inicio && d.iso <= f.fim) { (ferias[f.colaborador_id] = ferias[f.colaborador_id] || new Set()).add(d.iso); }
  }
  // feriados → mapa dia→{tipo, situacao por loja}
  const feriados = {};
  for (const f of esc.listarFeriados(empresaId, ano)) {
    if (f.cidade && f.cidade !== cidade) continue;
    const sit = {}; f.lojas.forEach(s => { sit[s.loja_id] = s.situacao; });
    feriados[f.data] = { tipo: f.tipo, nome: f.nome, sit };
  }
  // DOMINGOS — rodízio semeado (automático): quem trabalha cada domingo (Set de colaborador_id por iso).
  // Vazio quando a cidade ainda não tem rodízio; aí o domingo cai no fluxo normal do otimizador.
  // FERIADOS — regra do Joe: quem trabalhou no ÚLTIMO DOMINGO trabalha o feriado na loja de PLANTÃO
  // (os demais seguem a situação da sua loja + o rodízio justo do otimizador).
  const domingos = {}, feriadoRoster = {}, domingosHor = {};
  const sabados = {}, sabadosHor = {}, sabadosLoja = {};
  const feriadosFixos = {}, feriadosFixosHor = {}, feriadosFixosLoja = {}, feriadosFixosTipo = {};
  try {
    const dom = require('./escalaDomingos');
    // SÁBADO: rodízio por loja (cada um na sua loja, com horário da vaga). Reaproveita a âncora do domingo.
    try {
      const sab = require('./escalaSabados');
      for (const d of dias) if (d.dow === 5) {
        const ids = sab.idsDoSabado(empresaId, cidade, d.iso); if (ids && ids.size) sabados[d.iso] = ids;
        const hor = sab.horariosDoSabado(empresaId, cidade, d.iso); if (hor) sabadosHor[d.iso] = hor;
        const lj = sab.lojasDoSabado(empresaId, cidade, d.iso); if (lj) sabadosLoja[d.iso] = lj;
      }
    } catch { /* sem rodízio de sábado */ }
    // FERIADO com escala própria (25/12, 01/01): equipe reduzida por loja, com horário da vaga; resto descansa.
    try {
      const fer = require('./escalaFeriados');
      for (const iso of fer.datasFeriado(empresaId, cidade)) {
        const ids = fer.idsDoFeriado(empresaId, cidade, iso); if (ids && ids.size) feriadosFixos[iso] = ids;
        const hor = fer.horariosDoFeriado(empresaId, cidade, iso); if (hor) feriadosFixosHor[iso] = hor;
        const lj = fer.lojasDoFeriado(empresaId, cidade, iso); if (lj) feriadosFixosLoja[iso] = lj;
        const tp = fer.tipoDoFeriado(empresaId, cidade, iso); if (tp) feriadosFixosTipo[iso] = tp;
      }
    } catch { /* sem feriado próprio */ }
    if (dom.getCfg(empresaId, cidade)) {
      for (const d of dias) if (d.dow === 6) {
        const ids = dom.idsDoDomingo(empresaId, cidade, d.iso); if (ids && ids.size) domingos[d.iso] = ids;
        const hor = dom.horariosDoDomingo(empresaId, cidade, d.iso); if (hor) domingosHor[d.iso] = hor; // colabId → horário da vaga
      }
      for (const d of dias) {
        const fe = feriados[d.iso]; if (!fe) continue;
        if (!Object.values(fe.sit).includes('plantao')) continue;   // só feriado COM loja de plantão
        const { roster } = dom.rosterUltimoDomingo(empresaId, cidade, d.iso);
        if (roster && roster.vagas.length) feriadoRoster[d.iso] = new Set(roster.vagas.map(v => String(v.colaborador_id)));
      }
    }
  } catch { /* lib/rodízio ausente: ignora */ }
  // LOTAÇÃO DO GRUPO (Joe 2026-12-12): loja efetiva por pessoa por DIA — override por dia-da-semana se
  // a loja da lotação abrir naquele dia; senão a loja-base. Vira a "base do dia" usada pelo otimizador
  // (estado inicial, penalidade fora-da-base e a troca folga→trabalho). Sem lotação = idêntico ao de antes.
  const lot = esc.lotacaoMap(empresaId);
  for (const p of pessoas) {
    const ov = lot[p.id] || null;
    // lotDia[di] = loja da LOTAÇÃO explícita naquele dia (se a loja abre); null = sem lotação → usa base.
    p.lotDia = dias.map(d => { const l = ov && ov[d.dow]; return (l && lojas[l] && demandaDia(lojas[l], d, feriados).abre) ? l : null; });
    p.baseDia = dias.map((d, i) => p.lotDia[i] || p.lojaBase);
  }
  // TURMAS que o gerador respeita (Joe 2026-12-12): OFICIAL (garante a faixa crucial) e OPCIONAL
  // (bônus leve por preencher se sobra gente). Turma NORMAL não entra na geração — MAS as de ESTÁGIO
  // entram mesmo Normal, só p/ DAR HORÁRIO ao estagiário (o func 'Estágio' é ignorado no custo).
  const turmasLoja = {};
  try {
    for (const t of esc.listarTurmas(empresaId)) {
      if (!t.ativo || !lojas[t.loja_id]) continue;
      const min = t.min_func || {}; if (!Object.keys(min).some(f => min[f] > 0)) continue;
      const temEstagio = !!min['Estágio'];
      if (!(t.oficial || t.opcional || temEstagio)) continue;
      (turmasLoja[t.loja_id] = turmasLoja[t.loja_id] || []).push(t);
    }
  } catch { /* sem turmas */ }
  return { regra, lojas, lojasArr, pessoas, dias, ferias, feriados, domingos, domingosHor, sabados, sabadosHor, sabadosLoja, feriadosFixos, feriadosFixosHor, feriadosFixosLoja, feriadosFixosTipo, feriadoRoster, turmasLoja };
}

// necessidade/horário efetivos de uma loja num dia (resolve feriado: normal/fechada/plantão).
function demandaDia(loja, dia, feriados) {
  const fe = feriados[dia.iso];
  const sit = fe ? (fe.sit[loja.id] || 'normal') : null;
  let dow = dia.dow, plantao = false, fechada = false, feriadoDescanso = false;
  if (fe) {
    if (sit === 'fechada') fechada = true;
    else if (sit === 'plantao') { plantao = true; dow = loja.abre[6] ? 6 : 5; } // usa domingo, ou sábado se não abre dom
    else { /* normal: opera como o próprio dia da semana */ }
    if (sit !== 'plantao' && sit !== 'normal') feriadoDescanso = true;
  }
  const abre = !fechada && loja.abre[dow];
  return {
    abre: !!abre, fechada, plantao, feriadoDescanso,
    nec: abre ? (loja.necessidade[dow] || 0) : 0,
    minCaixa: abre ? (loja.min_caixa[dow] || 0) : 0,
    minPerf: abre ? (loja.min_perfumista[dow] || 0) : 0,
    minEntreg: abre ? ((loja.moto_taxi_entregador && loja.moto_taxi_entregador[dow]) ? 0 : (loja.min_entregador[dow] || 0)) : 0,
    minOnline: abre ? ((loja.min_online && loja.min_online[dow]) || 0) : 0,
    fechamNoite: abre ? (loja.fecham_noite[dow] || 0) : 0,
    fechaHora: horaNum(loja.fechamento[dow]), abreHora: horaNum(loja.abertura[dow]),
  };
}

// ---- estado: cel[pi][di] = {t, loja} ; t ∈ folga|trab|fe|fer|plantao ----------------------------
function estadoInicial(ctx) {
  const { pessoas, dias, lojas, ferias, feriados, domingos, sabados, sabadosLoja, feriadosFixos, feriadosFixosLoja, feriadosFixosTipo, feriadoRoster } = ctx;
  // lojas ABERTAS em cada domingo — pra fixar o roster na loja certa (base se abrir; senão a de domingo).
  const abreDom = {};
  dias.forEach(d => { if (d.dow === 6) abreDom[d.iso] = Object.keys(lojas).filter(lid => demandaDia(lojas[lid], d, feriados).abre); });
  const cel = pessoas.map(p => dias.map((d, di) => {
    if (ferias[p.id] && ferias[p.id].has(d.iso)) return { t: 'fe', loja: null, manual: false };
    // FERIADO com escala PRÓPRIA (25/12, 01/01): só o roster trabalha (na sua loja, com horário da vaga);
    // todo o resto DESCANSA. Tem prioridade sobre a regra de plantão abaixo.
    const rostFer = feriadosFixos && feriadosFixos[d.iso];
    if (rostFer) {
      if (rostFer.has(String(p.id))) {
        const loja = (feriadosFixosLoja[d.iso] && feriadosFixosLoja[d.iso][String(p.id)]) || p.lojaBase || null;
        return { t: 'trab', loja, manual: true, ferFixo: true };
      }
      // quem não está no roster: no DOMINGO fica de folga (descanso de domingo); no FERIADO, descanso de feriado.
      const ehDomFixo = feriadosFixosTipo && feriadosFixosTipo[d.iso] === 'domingo';
      return { t: ehDomFixo ? 'folga' : 'fer', loja: null, manual: true, ferFixo: true };
    }
    // FERIADO (regra): quem trabalhou no último domingo trabalha o feriado na loja de PLANTÃO. Os demais
    // caem na regra normal abaixo (situação da própria loja + rodízio justo do otimizador).
    const ferRost = feriadoRoster && feriadoRoster[d.iso];
    if (ferRost && ferRost.has(String(p.id))) {
      const fe = feriados[d.iso];
      const plantaoLoja = Object.keys(lojas).find(lid => fe && fe.sit[lid] === 'plantao');
      if (plantaoLoja) return { t: 'plantao', loja: plantaoLoja, manual: true, fer: true };
    }
    // SÁBADO com rodízio semeado: cada um na SUA loja (do quadro), com horário da vaga; o resto folga.
    const rostSab = sabados && sabados[d.iso];
    if (rostSab) {
      if (rostSab.has(String(p.id))) {
        const loja = (sabadosLoja[d.iso] && sabadosLoja[d.iso][String(p.id)]) || (p.baseDia && p.baseDia[di]) || p.lojaBase || null;
        return { t: 'trab', loja, manual: true, sab: true };
      }
      return { t: 'folga', loja: null, manual: true, sab: true };
    }
    // DOMINGO com rodízio semeado: escala AUTOMÁTICA e travada — quem está no roster trabalha, o resto folga.
    const rost = domingos && domingos[d.iso];
    if (rost) {
      if (rost.has(String(p.id))) {
        const abertas = abreDom[d.iso] || [];
        const loja = (p.lojaBase && abertas.includes(p.lojaBase)) ? p.lojaBase : (abertas[0] || p.lojaBase || null);
        return { t: 'trab', loja, manual: true, dom: true };
      }
      return { t: 'folga', loja: null, manual: true, dom: true };
    }
    const base = (p.baseDia && p.baseDia[di]) || p.lojaBase || (p.volante ? Object.keys(lojas)[0] : null);
    const loja = base ? lojas[base] : null;
    if (!loja) return { t: 'folga', loja: null, manual: false };
    const dem = demandaDia(loja, d, feriados);
    if (dem.feriadoDescanso) return { t: 'fer', loja: base, manual: false };
    if (dem.abre) return { t: 'trab', loja: base, manual: false };
    return { t: 'folga', loja: null, manual: false };
  }));
  return cel;
}

// aplica ajustes manuais travados de uma grade salva anterior (se "manter ajustes")
function aplicarManuais(cel, ctx, gradeAnterior) {
  if (!gradeAnterior || !gradeAnterior.cel) return;
  const pIdx = {}; ctx.pessoas.forEach((p, i) => { pIdx[p.id] = i; });
  const dIdx = {}; ctx.dias.forEach((d, i) => { dIdx[d.iso] = i; });
  for (const row of gradeAnterior.cel) {
    const pi = pIdx[row.id]; if (pi == null) continue;
    const ferDe = ctx.ferias[row.id]; // dias de férias desta pessoa
    for (const c of row.dias || []) {
      const di = dIdx[c.iso]; if (di == null) continue;
      if (ferDe && ferDe.has(c.iso)) continue;           // FÉRIAS sempre vence o ajuste manual anterior (não reagenda trabalho)
      // DOMINGO/SÁBADO com rodízio semeado: o ROSTER manda (Joe 2026-12-12). Não restaura o manual antigo —
      // senão mantém a placação velha (loja/horário errados) por cima do roster novo.
      if ((ctx.domingos && ctx.domingos[c.iso]) || (ctx.sabados && ctx.sabados[c.iso]) || (ctx.feriadosFixos && ctx.feriadosFixos[c.iso])) continue;
      if (c.manual) {
        let loja = c.loja || null;
        // ajuste salvo de TRABALHO sem loja vira "fantasma" (some da tela, que só desenha lojas reais).
        // Joe 2026-12-12: trabalho sem loja cai na loja-base (ou lotação do dia). Nunca trab com loja nula.
        if (!loja && (c.t === 'trab' || c.t === 'plantao')) loja = (ctx.pessoas[pi].baseDia && ctx.pessoas[pi].baseDia[di]) || ctx.pessoas[pi].lojaBase || null;
        cel[pi][di] = { t: c.t, loja, manual: true, dompago: !!c.dompago };
      }
    }
  }
}

// ---- custo ---------------------------------------------------------------------------------------
const TRAB = new Set(['trab', 'plantao']);

// span (início→fim) de uma turma a partir das faixas (manhã..tarde).
function spanTurma(faixas) {
  let ini = 99, fim = 0;
  for (const f of (faixas || [])) { const a = hNumG(f.inicio); const b = hNumG(f.fim) > a ? hNumG(f.fim) : a + 1; if (a < ini) ini = a; if (b > fim) fim = b; }
  return [ini === 99 ? 0 : ini, fim];
}
function podeFuncG(p, func) {
  if (func === 'Estágio') return false; // estágio é mão-extra: não entra na GARANTIA (só alerta)
  // Estagiário NUNCA cobre posto especializado/regulado (Joe 2026-12-12: "Guilherme cobrindo perfumista,
  // não dá pra ele substituir"): perfumaria e farmacêutico exigem profissional treinado/habilitado — nem
  // o estagiário-volante (cobre_efetivo) satisfaz esses postos.
  if (p.estagiario && (func === 'Perfumaria' || func === 'Farmacêutico')) return false;
  return p.funcao === func || (func === 'Caixa' && p.tambemCaixa) || (func === 'Online' && p.tambemOnline);
}
// TURMA MANDA (Joe 2026-12-12): aloca cada pessoa que trabalha na loja/dia a UMA turma, preenchendo o
// mínimo por função. Quem tem horário próprio fica onde o horário casa; quem NÃO tem recebe o horário da
// turma (as faixas juntas). Devolve o que faltou (custo p/ turma oficial), o bônus (opcional) e o horário
// atribuído por pessoa (p/ exibir no lugar do nome da loja). Cada pessoa é usada UMA vez (sem double-count).
function coberturaTurmasDia(ctx, cel, di, lid, preencheExtra) {
  const { pessoas, dias, turmasLoja } = ctx;
  const out = { unmet: 0, bonus: 0, hor: {} };
  const tl = turmasLoja && turmasLoja[lid]; if (!tl || !tl.length) return out;
  const dow = dias[di].dow;
  const turmas = tl.filter(t => t.dias[dow]).slice().sort((a, b) => (b.oficial ? 1 : 0) - (a.oficial ? 1 : 0));
  const usado = new Set();
  for (const t of turmas) {
    const min = t.min_func || {}; const horStr = (t.faixas || []).map(f => f.inicio + '-' + f.fim).join(' / ');
    const [sIni, sFim] = spanTurma(t.faixas);
    for (const func of Object.keys(min)) {
      if (func === 'Estágio') continue;
      const need = min[func] || 0; let have = 0;
      for (const flexPass of [false, true]) { // 1º quem tem horário que casa; 2º flex (sem horário)
        for (let pi = 0; pi < pessoas.length && have < need; pi++) {
          if (usado.has(pi)) continue;
          const cl = cel[pi][di]; if (!TRAB.has(cl.t) || cl.loja !== lid) continue;
          const p = pessoas[pi]; if (p.estagiario && !p.cobreEfetivo) continue;
          const temHor = !!(p.horarioSemana && String(p.horarioSemana).trim());
          if (flexPass === temHor) continue;
          if (temHor && !presenteNaFaixaG(p.horarioSemana, sIni, sFim)) continue;
          if (!podeFuncG(p, func)) continue;
          usado.add(pi); have++;
          if (!temHor) out.hor[pi] = horStr;
        }
      }
      const falta = Math.max(0, need - have);
      if (t.oficial) out.unmet += falta; else out.bonus += Math.min(have, need);
    }
  }
  // só p/ EXIBIR: quem trabalha e não tem horário próprio e ficou sem turma recebe um horário de turma
  // (round-robin) — assim a célula mostra um horário no lugar do nome da loja. Estagiário pega uma turma
  // de ESTÁGIO da loja (se houver); efetivo pega uma turma operacional. Sem a turma certa, qualquer uma.
  if (preencheExtra && turmas.length) {
    const horDe = t => (t.faixas || []).map(f => f.inicio + '-' + f.fim).join(' / ');
    const estagTurmas = turmas.filter(t => (t.min_func || {})['Estágio']);
    const opTurmas = turmas.filter(t => !(t.min_func || {})['Estágio']);
    for (let pi = 0; pi < pessoas.length; pi++) {
      if (usado.has(pi) || out.hor[pi]) continue;
      const cl = cel[pi][di]; if (!TRAB.has(cl.t) || cl.loja !== lid) continue;
      const p = pessoas[pi];
      if (p.horarioSemana && String(p.horarioSemana).trim()) continue;
      if (p.disponibilidade && String(p.disponibilidade).trim()) { out.hor[pi] = String(p.disponibilidade).trim(); continue; } // janela própria (estágio/volante)
      // ESTÁGIO (Joe 2026-12-12): NUNCA pega turma operacional (horário sem sentido, variando por dia).
      // Só a turma de ESTÁGIO, escolhida de forma ESTÁVEL por pessoa (pi), igual todo dia. Sem turma de
      // estágio, fica em branco → a tela mostra "🎓 estágio" (horário a definir no cadastro).
      if (p.estagiario) { if (estagTurmas.length) out.hor[pi] = horDe(estagTurmas[pi % estagTurmas.length]); continue; }
      // efetivo flex (sem horário): turma operacional ESTÁVEL por pessoa (pi), não rodízio por dia.
      const pool = opTurmas.length ? opTurmas : turmas;
      if (pool.length) out.hor[pi] = horDe(pool[pi % pool.length]);
    }
  }
  return out;
}

function custoDia(ctx, cel, di) {
  const { pessoas, lojas, dias, feriados } = ctx;
  let c = 0;
  for (const lid of Object.keys(lojas)) {
    const loja = lojas[lid]; const dem = demandaDia(loja, dias[di], feriados);
    if (!dem.abre) continue;
    let n = 0, caixa = 0, perf = 0, entreg = 0, online = 0, fecha = 0;
    let volTrab = 0, folgasFixos = 0; // volantes trabalhando aqui × folgas de fixos desta loja (vagas a cobrir)
    for (let pi = 0; pi < pessoas.length; pi++) {
      const cl = cel[pi][di];
      const p = pessoas[pi];
      // folga de um FIXO da base = vaga que um volante pode assumir naquele dia
      if (cl.t === 'folga' && !p.volante && !p.estagiario && p.lojaBase === lid) folgasFixos++;
      if (!TRAB.has(cl.t) || cl.loja !== lid) continue;
      // estagiário comum é mão EXTRA: não satisfaz necessidade nem função. Estagiário VOLANTE (cobreEfetivo) conta.
      if (p.estagiario && !p.cobreEfetivo) continue;
      n++;
      if (p.volante) volTrab++;
      if (p.funcao === 'Caixa' || p.tambemCaixa) caixa++;
      if (p.funcao === 'Perfumaria') perf++;
      if (p.funcao === 'Entregador') entreg++;
      if (p.funcao === 'Online' || p.tambemOnline) online++;
      if (p.fechaNoite) fecha++;
    }
    if (n < dem.nec) c += (dem.nec - n) * PESOS.faltaPessoa; else c += (n - dem.nec) * PESOS.excesso;
    // volante só existe pra cobrir folga: trabalhando além das folgas de fixo daquela loja = turno fantasma
    if (volTrab > folgasFixos) c += (volTrab - folgasFixos) * PESOS.volanteSemCobertura;
    if (caixa < dem.minCaixa) c += (dem.minCaixa - caixa) * PESOS.faltaFuncao;
    if (perf < dem.minPerf) c += (dem.minPerf - perf) * PESOS.faltaFuncao;
    if (entreg < dem.minEntreg) c += (dem.minEntreg - entreg) * PESOS.faltaEntregMoto; // entregador PODE folgar: moto-táxi supre (peso baixo, Joe 2026-12-09)
    if (online < dem.minOnline) c += (dem.minOnline - online) * PESOS.faltaFuncao;
    if (fecha < dem.fechamNoite) c += (dem.fechamNoite - fecha) * PESOS.faltaFechaNoite;
    // TURMA MANDA: aloca gente nas turmas (sem double-count). OFICIAL garante o mínimo; OPCIONAL dá bônus.
    const cob = coberturaTurmasDia(ctx, cel, di, lid);
    c += cob.unmet * PESOS.faltaTurmaOficial;
    c -= cob.bonus * PESOS.bonusTurmaOpcional;
  }
  return c;
}

function custoPessoa(ctx, cel, pi) {
  const { pessoas, dias, lojas, feriados, regra } = ctx;
  const p = pessoas[pi]; const row = cel[pi];
  let c = 0;
  // dias seguidos de trabalho
  let streak = 0;
  for (let di = 0; di < dias.length; di++) {
    if (TRAB.has(row[di].t)) { streak++; if (streak > regra.max_dias_seguidos) c += PESOS.diasSeguidos; }
    else streak = 0;
  }
  // folgas por semana (pula semanas com férias) + folgas não seguidas (5x2). Regime da PESSOA manda (ex.:
  // estagiário 6x1 enquanto a loja é 5x2) — senão cai no global.
  const folgasReq = (p.estagiario || (p.regime || regra.regime) === '6x1') ? 1 : 2;
  const porSemana = {};
  dias.forEach((d, di) => { (porSemana[d.semana] = porSemana[d.semana] || []).push(di); });
  for (const w of Object.keys(porSemana)) {
    const idxs = porSemana[w];
    if (idxs.some(di => row[di].t === 'fe')) continue; // férias na semana: não cobra folga
    const folgaDias = idxs.filter(di => row[di].t === 'folga');
    // regime = nº EXATO de folgas/semana (5x2→2, 6x1→1): penaliza desvio nos dois sentidos, senão o
    // otimizador deixaria o excedente de pessoas ocioso em folga em vez de distribuir o trabalho.
    // O VOLANTE segue o MESMO regime (é funcionário de tempo integral, não banco de reserva — Joe:
    // "não tá sobra de pessoas"). A diferença dele é não ter posto fixo: trabalha o 5x2 cobrindo a folga
    // de alguém a cada dia (trava volanteSemCobertura no custoDia roteia o dia de trabalho dele pro buraco).
    const desvio = Math.abs(folgaDias.length - folgasReq);
    if (desvio > 0) c += desvio * PESOS.folgaFaltante;
    if (folgasReq === 2 && folgaDias.length >= 2) { // penaliza folgas não seguidas (consecutivas é melhor)
      const seguidas = folgaDias.some((di, k) => k > 0 && di === folgaDias[k - 1] + 1);
      if (!seguidas) c += PESOS.folgasNaoSeguidas;
    }
  }
  // domingos — quem PODE domingo (ex.: estagiário) não leva as travas de domingo (trabalha livre, só a
  // folga/semana do regime vale).
  const domingos = dias.map((d, di) => ({ di, dom: d.dow === 6 })).filter(x => x.dom);
  const trabDom = domingos.filter(x => TRAB.has(row[x.di].t));
  if (!p.podeDomingo) {
    let seguidosDom = 0;
    for (let k = 0; k < domingos.length; k++) {
      const trab = TRAB.has(row[domingos[k].di].t);
      if (trab) { seguidosDom++;
        if (seguidosDom > regra.max_domingos_seguidos) c += PESOS.domingosSeguidos;
        if (p.domQuinzenal && seguidosDom >= 2) c += PESOS.domingosSeguidos;
        if (regra.preferir_domingos_alternados && seguidosDom >= 2) c += PESOS.doisDomingos;
      } else seguidosDom = 0;
    }
    const domNoMes = domingos.filter(x => dias[x.di].noMes && TRAB.has(row[x.di].t)).length;
    if (domNoMes > regra.domingos_compensaveis_mes) c += (domNoMes - regra.domingos_compensaveis_mes) * PESOS.domingoExtra;
  }
  // divisão justa: domingos + feriados plantão trabalhados (não penaliza quem pode domingo livre)
  const nFer = dias.filter((d, di) => feriados[d.iso] && row[di].t === 'plantao').length;
  const n = (p.podeDomingo ? 0 : trabDom.length) + nFer;
  if (n > 1) c += 3 * (n - 1) * (n - 1);
  // fora da loja base — o VOLANTE é isento: ele existe justamente pra FLUTUAR e cobrir o buraco de outra
  // loja (a sobra de uma loja é a substituição de outra — Joe 2026-12-09). Sem essa isenção o "custo de sair
  // da base" prendia o volante na base dele, e ele ficava parado numa loja cheia enquanto outra faltava gente.
  // Fixo continua preso à base (penalizado ao sair). O otimizador já sabe trocar de loja (vizinhança linha ~321);
  // tirar a trava do volante faz ele migrar sozinho pra loja com falta (falta é punida pesado, e agora sem
  // contrapeso pro volante).
  if (!p.volante) for (let di = 0; di < dias.length; di++) {
    const cl = row[di]; if (!TRAB.has(cl.t)) continue;
    const baseDi = (p.baseDia && p.baseDia[di]) || p.lojaBase; // loja do dia (lotação do grupo) ou base
    if (baseDi && cl.loja !== baseDi) c += (p.lotDia && p.lotDia[di]) ? PESOS.foraLotacao : (p.fechaNoite ? PESOS.foraBaseFechaNoite : PESOS.foraBaseNormal);
  }
  // descanso 11h: quem fecha à noite e trabalha no dia seguinte cedo
  if (p.fechaNoite) {
    for (let di = 0; di < dias.length - 1; di++) {
      if (!TRAB.has(row[di].t) || !TRAB.has(row[di + 1].t)) continue;
      const loja = lojas[row[di].loja]; if (!loja) continue;
      const dem = demandaDia(loja, dias[di], feriados); const fecha = dem.fechaHora;
      const loja2 = lojas[row[di + 1].loja] || loja;
      const dem2 = demandaDia(loja2, dias[di + 1], feriados);
      const entra = (dem2.plantao || feriados[dias[di + 1].iso]) ? dem2.abreHora : (p.entrada != null && dem2.abreHora != null ? Math.max(p.entrada, dem2.abreHora) : (p.entrada != null ? p.entrada : dem2.abreHora));
      if (fecha != null && entra != null) { const gap = 24 - fecha + entra; if (gap < regra.descanso_min_horas) c += PESOS.descanso11; }
    }
  }
  return c;
}

function custoTotal(ctx, cel) {
  let c = 0;
  for (let di = 0; di < ctx.dias.length; di++) c += custoDia(ctx, cel, di);
  for (let pi = 0; pi < ctx.pessoas.length; pi++) c += custoPessoa(ctx, cel, pi);
  return c;
}

// ---- recozimento simulado -----------------------------------------------------------------------
// Reparo da cota de folga (5x2 → 2/sem, 6x1/estagiário → 1/sem), CONSCIENTE DE COBERTURA, em 2 fases:
//  (1) DIRETA: folga a pessoa num dia cuja cobertura NÃO piora (custoDia abrange nec, caixa/perf/online,
//      turma oficial e fechamento) — ou seja, dia que tem gente SOBRANDO. Nunca esvazia a loja.
//  (2) TROCA (Joe 2026-12-14: "se tem gente disponível, encaixe em quem vai folgar"): se todo dia da
//      pessoa está no mínimo, procura alguém Q de FOLGA naquele dia, com folga de SOBRA (acima da cota),
//      que possa assumir o posto; faz P→folga e Q→trabalho se a cobertura não piorar. Assim o excedente
//      do dia (quem está "disponível"/sobrando) é remanejado pra cobrir e liberar a folga de quem falta.
// Se nem assim, deixa a pessoa 1 folga a menos (vira alerta — é falta real de efetivo, não some com o
// esvaziamento da loja). Não mexe em dia manual (roster/ajuste) nem em férias.
// v2.0 Postgres: mesmo passe após o solver, sobre a matriz pessoa×dia, lendo a demanda mínima por loja/dia.
function garantirFolgas(ctx, cel) {
  const { pessoas, dias, regra } = ctx;
  const porSemana = {};
  dias.forEach((d, di) => { (porSemana[d.semana] = porSemana[d.semana] || []).push(di); });
  const reqDe = qi => (pessoas[qi].estagiario || (pessoas[qi].regime || regra.regime) === '6x1') ? 1 : 2;
  let orcamentoSwap = 9000; // teto de avaliações de custoDia na fase de troca (não deixa o reparo travar em loja grande)
  const folgasNaSem = (qi, idxs) => idxs.filter(di => cel[qi][di].t === 'folga').length;
  const podeTrabQ = (qi, di, loja) => {
    if (pessoas[qi].estagiario && !pessoas[qi].cobreEfetivo) return false; // estagiário comum é mão extra: não cobre mínimo
    if (cel[qi][di].manual || cel[qi][di].t === 'fe') return false;
    const baseQ = (pessoas[qi].baseDia && pessoas[qi].baseDia[di]) || pessoas[qi].lojaBase;
    return pessoas[qi].volante || baseQ === loja; // não-volante só cobre na própria base/lotação
  };
  for (let pi = 0; pi < pessoas.length; pi++) {
    const row = cel[pi];
    const folgasReq = reqDe(pi);
    for (const w of Object.keys(porSemana)) {
      const idxs = porSemana[w];
      if (idxs.some(di => row[di].t === 'fe')) continue; // férias na semana: não cobra folga
      let folgas = idxs.filter(di => row[di].t === 'folga').length;
      const temFolga = di => row[di] && row[di].t === 'folga';
      let trava = idxs.length + 2;
      while (folgas < folgasReq && trava-- > 0) {
        const cand = idxs.filter(di => TRAB.has(row[di].t) && !row[di].manual && row[di].loja);
        if (!cand.length) break;
        // FASE 1 — DIRETA: dia cuja folga não piora a cobertura (tem gente sobrando).
        let bestDi = -1, bestDelta = Infinity, bestAdj = -1;
        for (const di of cand) {
          const antes = row[di];
          const cB = custoDia(ctx, cel, di);
          cel[pi][di] = { t: 'folga', loja: null, manual: false };
          const delta = custoDia(ctx, cel, di) - cB;
          cel[pi][di] = antes;
          const adj = (temFolga(di - 1) || temFolga(di + 1)) ? 1 : 0;
          if (delta < bestDelta || (delta === bestDelta && adj > bestAdj)) { bestDelta = delta; bestDi = di; bestAdj = adj; }
        }
        if (bestDi >= 0 && bestDelta <= 0) { cel[pi][bestDi] = { t: 'folga', loja: null, manual: false }; folgas++; continue; }
        // FASE 2 — TROCA: encaixa quem está de folga com SOBRA no posto, liberando a folga da pessoa.
        let trocou = false;
        if (orcamentoSwap > 0) for (const di of cand) {
          const loja = row[di].loja;
          for (let qi = 0; qi < pessoas.length; qi++) {
            if (qi === pi || cel[qi][di].t !== 'folga') continue;
            if (folgasNaSem(qi, porSemana[w]) <= reqDe(qi)) continue; // Q só cede se tem folga de SOBRA
            if (!podeTrabQ(qi, di, loja)) continue;
            if (orcamentoSwap-- <= 0) break;
            const aP = row[di], aQ = cel[qi][di];
            const cB = custoDia(ctx, cel, di);
            cel[pi][di] = { t: 'folga', loja: null, manual: false };
            cel[qi][di] = { t: 'trab', loja, manual: false };
            if (custoDia(ctx, cel, di) - cB <= 0) { folgas++; trocou = true; break; }
            cel[pi][di] = aP; cel[qi][di] = aQ; // desfaz
          }
          if (trocou || orcamentoSwap <= 0) break;
        }
        if (!trocou) break; // nem direto nem troca: falta real de efetivo (vira alerta)
      }
    }
  }
}

function gerar(empresaId, cidade, ano, mes, { iteracoes = 60000, manterManuais = true, inicio = null } = {}) {
  const existente = carregarGrade(empresaId, cidade, ano, mes);
  // "a partir de" fica PEGAJOSO: se não vier no parâmetro, herda o da grade salva (boot/resemear não zeram).
  const inicioEff = inicio || (existente && existente.payload && existente.payload.inicio) || null;
  const ctx = carregar(empresaId, cidade, ano, mes, inicioEff);
  if (!ctx.pessoas.length || !Object.keys(ctx.lojas).length) {
    return { ok: false, erro: 'Sem lojas configuradas (que abrem) ou sem pessoas com loja base nesta cidade.' };
  }
  const cel = estadoInicial(ctx);
  let anterior = null;
  if (manterManuais && existente) { anterior = existente.payload; aplicarManuais(cel, ctx, anterior); }
  const { pessoas, dias, lojas, feriados } = ctx;
  const lojasCidade = Object.keys(lojas);
  // lojas ABERTAS em cada dia (trabalho só pode cair em loja que abre no dia — senão vira "loja fechada").
  const abertasPorDia = dias.map(d => lojasCidade.filter(lid => demandaDia(lojas[lid], d, feriados).abre));

  const bloqueado = (pi, di) => cel[pi][di].manual || cel[pi][di].t === 'fe';
  const parcial = (pi, di) => custoPessoa(ctx, cel, pi) + custoDia(ctx, cel, di);
  const rnd = n => Math.floor(Math.random() * n);

  let custo = custoTotal(ctx, cel);
  let best = cel.map(r => r.map(c => ({ ...c }))), bestCusto = custo;
  let T = Math.max(10, custo / Math.max(1, pessoas.length)); const cool = Math.pow(0.0005, 1 / iteracoes);

  for (let it = 0; it < iteracoes; it++) {
    const pi = rnd(pessoas.length), di = rnd(dias.length);
    if (bloqueado(pi, di)) { T *= cool; continue; }
    const antes = { ...cel[pi][di] }; const custoAntes = parcial(pi, di);
    const fe = ctx.feriados[dias[di].iso];
    const sitFer = fe && antes.loja ? (fe.sit[antes.loja] || 'normal') : null;
    // escolhe o tipo de troca
    const r = Math.random();
    if (fe && (sitFer === 'plantao') && r < 0.34) {
      // troca descanso(fer/folga) ↔ plantão no feriado
      cel[pi][di] = TRAB.has(antes.t) ? { t: 'fer', loja: antes.loja, manual: false } : { t: 'plantao', loja: antes.loja || pessoas[pi].lojaBase, manual: false };
    } else if (r < 0.67 && antes.t === 'trab' && pessoas[pi].volante && abertasPorDia[di].length > 1) {
      // muda de loja no dia — SÓ VOLANTE cruza de loja (Joe 2026-12-12: não-volante fica preso à base/lotação).
      const outras = abertasPorDia[di].filter(l => l !== antes.loja);
      if (!outras.length) { T *= cool; continue; }
      cel[pi][di] = { t: 'trab', loja: outras[rnd(outras.length)], manual: false };
    } else {
      // alterna folga ↔ trabalho — trabalho só em loja aberta
      if (TRAB.has(antes.t)) cel[pi][di] = { t: 'folga', loja: null, manual: false };
      else if (antes.t === 'folga') {
        const abertas = abertasPorDia[di]; if (!abertas.length) { T *= cool; continue; }
        const base = (pessoas[pi].baseDia && pessoas[pi].baseDia[di]) || pessoas[pi].lojaBase;
        const baseAberta = base && abertas.includes(base);
        // NÃO-VOLANTE fica na BASE/LOTAÇÃO (para o empréstimo entre lojas). Base fechada no dia → continua
        // folga (não vai pra outra loja). Volante pode flutuar pra qualquer loja aberta.
        if (pessoas[pi].volante) cel[pi][di] = { t: 'trab', loja: baseAberta ? base : abertas[rnd(abertas.length)], manual: false };
        else if (baseAberta) cel[pi][di] = { t: 'trab', loja: base, manual: false };
        else { T *= cool; continue; }
      } else { T *= cool; continue; } // fer sem plantão: não mexe
    }
    const delta = parcial(pi, di) - custoAntes;
    if (delta <= 0 || Math.random() < Math.exp(-delta / T)) {
      custo += delta;
      if (custo < bestCusto) { bestCusto = custo; best = cel.map(row => row.map(c => ({ ...c }))); }
    } else { cel[pi][di] = antes; } // rejeita
    T *= cool;
  }
  garantirFolgas(ctx, best); // reparo final: cota de folga 5x2 é LEI, nunca fica devendo (CLT art.67)
  const payload = montarPayload(ctx, best);
  payload.ver = 'folga5x2-troca-2026-12-15'; // carimbo de versão do motor — confirma no quadro qual código gerou
  if (inicioEff) payload.inicio = inicioEff; // guarda o "a partir de" na grade (pegajoso)
  salvarGrade(empresaId, cidade, ano, mes, payload);
  return { ok: true, custo: bestCusto, ...payload, resumo: resumoGrade(ctx, best) };
}

function montarPayload(ctx, cel) {
  // horário atribuído pela TURMA (quem não tem horário próprio) por pessoa/dia — p/ exibir no lugar da loja.
  const horG = ctx.pessoas.map(() => []);
  for (let di = 0; di < ctx.dias.length; di++) {
    for (const lid of Object.keys(ctx.lojas)) {
      if (!demandaDia(ctx.lojas[lid], ctx.dias[di], ctx.feriados).abre) continue;
      const cob = coberturaTurmasDia(ctx, cel, di, lid, true);
      for (const pi of Object.keys(cob.hor)) horG[pi][di] = cob.hor[pi];
    }
  }
  // ESTABILIZA o horário (Joe 2026-12-12): quem não tem horário fixo preenchia turmas diferentes a cada
  // dia → horário "sem sentido" variando. Agora usa o MAIS COMUM em todos os dias. Volante fica de fora
  // (ele assume de propósito o horário de quem cobre, que muda).
  // o DOMINGO/SÁBADO têm horário próprio (vaga do quadro) — não entram na média nem são sobrescritos por ela.
  const ehDom = di => {
    const iso = ctx.dias[di].iso;
    return (ctx.dias[di].dow === 6 && ctx.domingos && ctx.domingos[iso]) || (ctx.dias[di].dow === 5 && ctx.sabados && ctx.sabados[iso]) || (ctx.feriadosFixos && ctx.feriadosFixos[iso]);
  };
  for (let pi = 0; pi < ctx.pessoas.length; pi++) {
    const p = ctx.pessoas[pi];
    if (p.volante || (p.horarioSemana && String(p.horarioSemana).trim())) continue;
    const cnt = {}; for (let di = 0; di < ctx.dias.length; di++) { if (ehDom(di)) continue; const h = horG[pi][di]; if (h) cnt[h] = (cnt[h] || 0) + 1; }
    const chaves = Object.keys(cnt); if (chaves.length <= 1) continue;
    const mode = chaves.sort((a, b) => cnt[b] - cnt[a])[0];
    for (let di = 0; di < ctx.dias.length; di++) if (!ehDom(di) && horG[pi][di]) horG[pi][di] = mode;
  }
  // HORÁRIO DO DOMINGO/SÁBADO (Joe 2026-12-12): cada pessoa do rodízio faz o horário da SUA vaga (quadro
  // oficial). Sobrepõe o horário de turma no fim de semana.
  {
    const idIdx = {}; ctx.pessoas.forEach((p, i) => { idIdx[String(p.id)] = i; });
    for (let di = 0; di < ctx.dias.length; di++) {
      const iso = ctx.dias[di].iso;
      const mapa = (ctx.domingosHor && ctx.domingosHor[iso]) || (ctx.sabadosHor && ctx.sabadosHor[iso]) || (ctx.feriadosFixosHor && ctx.feriadosFixosHor[iso]); if (!mapa) continue;
      for (const id of Object.keys(mapa)) { const pi = idIdx[id]; if (pi != null && TRAB.has((cel[pi][di] || {}).t)) horG[pi][di] = mapa[id]; }
    }
  }
  // ESTAGIÁRIO SEMPRE COM FAIXA CONCRETA (Joe 2026-12-12, todas as cidades): nunca o selo genérico
  // "🎓 estágio". Preenche o dia de trabalho sem horário com a disponibilidade; se não houver, usa a faixa
  // mais comum da própria pessoa no mês.
  for (let pi = 0; pi < ctx.pessoas.length; pi++) {
    const p = ctx.pessoas[pi]; if (!p.estagiario) continue;
    const disp = (p.disponibilidade && String(p.disponibilidade).trim()) || '';
    const cnt = {}; for (let di = 0; di < ctx.dias.length; di++) { const h = horG[pi][di]; if (h) cnt[h] = (cnt[h] || 0) + 1; }
    const faixa = disp || (Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '');
    if (!faixa) continue;
    for (let di = 0; di < ctx.dias.length; di++) if (TRAB.has((cel[pi][di] || {}).t) && !horG[pi][di]) horG[pi][di] = faixa;
  }
  return {
    cidade: ctx.lojasArr[0] ? ctx.lojasArr[0].cidade : '',
    dias: ctx.dias.map(d => ({ iso: d.iso, dow: d.dow, noMes: d.noMes, semana: d.semana, feriado: ctx.feriados[d.iso] ? ctx.feriados[d.iso].tipo : null })),
    lojas: ctx.lojasArr.map(l => ({ id: l.loja_id, nome: l.nome, apelido: l.apelido })),
    cel: ctx.pessoas.map((p, pi) => ({
      id: p.id, nome: p.nome, funcao: p.funcao, lojaBase: p.lojaBase, volante: p.volante,
      dias: cel[pi].map((c, di) => {
        // trava: trabalho SEMPRE com loja (senão a pessoa some da tela). Fallback: lotação do dia → base.
        let loja = c.loja;
        if (!loja && (c.t === 'trab' || c.t === 'plantao')) loja = (p.baseDia && p.baseDia[di]) || p.lojaBase || null;
        return { iso: ctx.dias[di].iso, t: c.t, loja, manual: !!c.manual, dompago: !!c.dompago, hor: horG[pi][di] || '' };
      }),
    })),
  };
}

function resumoGrade(ctx, cel) {
  let faltas = 0, trabDias = 0, folgas = 0, plantoes = 0;
  for (let di = 0; di < ctx.dias.length; di++) {
    for (const lid of Object.keys(ctx.lojas)) {
      const dem = demandaDia(ctx.lojas[lid], ctx.dias[di], ctx.feriados); if (!dem.abre) continue;
      let n = 0; for (let pi = 0; pi < ctx.pessoas.length; pi++) { const c = cel[pi][di]; if (TRAB.has(c.t) && c.loja === lid) n++; }
      if (n < dem.nec) faltas += dem.nec - n;
    }
  }
  for (let pi = 0; pi < ctx.pessoas.length; pi++) for (let di = 0; di < ctx.dias.length; di++) {
    const t = cel[pi][di].t; if (t === 'trab') trabDias++; else if (t === 'folga') folgas++; else if (t === 'plantao') plantoes++;
  }
  return { pessoas: ctx.pessoas.length, lojas: Object.keys(ctx.lojas).length, dias: ctx.dias.length, faltasCobertura: faltas, diasTrabalho: trabDias, folgas, plantoes };
}

// ---- persistência da grade ----------------------------------------------------------------------
function carregarGrade(empresaId, cidade, ano, mes) {
  const r = db.prepare('SELECT * FROM esc_grade WHERE empresa_id=? AND cidade=? AND ano=? AND mes=?').get(empresaId, cidade, ano, mes);
  if (!r) return null;
  try { return { gerado_em: r.gerado_em, payload: JSON.parse(r.payload_json) }; } catch { return null; }
}
function salvarGrade(empresaId, cidade, ano, mes, payload) {
  const r = db.prepare('SELECT id FROM esc_grade WHERE empresa_id=? AND cidade=? AND ano=? AND mes=?').get(empresaId, cidade, ano, mes);
  const id = r ? r.id : randomUUID();
  db.prepare(`INSERT INTO esc_grade (id, empresa_id, cidade, ano, mes, payload_json, gerado_em)
    VALUES (?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(empresa_id, cidade, ano, mes) DO UPDATE SET payload_json=excluded.payload_json, gerado_em=datetime('now')`)
    .run(id, empresaId, cidade, ano, mes, JSON.stringify(payload));
  return id;
}

// Ajuste manual de um dia de uma pessoa (trava a célula). desfazer=true solta a trava.
function ajusteManual(empresaId, cidade, ano, mes, b) {
  const g = carregarGrade(empresaId, cidade, ano, mes);
  if (!g) throw new Error('Gere a escala primeiro.');
  const p = (g.payload.cel || []).find(r => r.id === b.colaborador_id);
  if (!p) throw new Error('Pessoa não está nesta escala.');
  const cel = (p.dias || []).find(d => d.iso === b.iso);
  if (!cel) throw new Error('Dia fora do período.');
  if (b.desfazer) { cel.manual = false; }
  else {
    const t = ['folga', 'trab', 'fe', 'fer', 'plantao'].includes(b.t) ? b.t : cel.t;
    cel.t = t;
    cel.loja = (t === 'trab' || t === 'plantao') ? (b.loja || cel.loja || p.lojaBase) : null;
    cel.manual = true; cel.dompago = !!b.dompago;
  }
  salvarGrade(empresaId, cidade, ano, mes, g.payload);
  return { ok: true };
}

// Trava FOLGAS (já liberadas) como células manuais na grade de um mês. folgasPorId = { colaborador_id: Set(iso) }.
// Se não há grade ainda, cria um esqueleto (estado inicial) e marca as folgas — o gerar (manter manuais) respeita.
function importarFolgas(empresaId, cidade, ano, mes, folgasPorId) {
  const ctx = carregar(empresaId, cidade, ano, mes);
  const idset = new Set(ctx.pessoas.map(p => p.id));
  let payload = (carregarGrade(empresaId, cidade, ano, mes) || {}).payload;
  if (!payload || !Array.isArray(payload.cel)) {
    const cel = estadoInicial(ctx);
    payload = { cidade, ano, mes, cel: ctx.pessoas.map((p, pi) => ({ id: p.id, nome: p.nome, dias: ctx.dias.map((d, di) => ({ iso: d.iso, ...cel[pi][di] })) })) };
  }
  let aplicadas = 0; const pessoas = new Set();
  for (const row of payload.cel) {
    const isos = folgasPorId[row.id]; if (!isos || !isos.size) continue;
    for (const cel of (row.dias || [])) {
      if (isos.has(cel.iso) && cel.t !== 'fe') { cel.t = 'folga'; cel.loja = null; cel.manual = true; aplicadas++; pessoas.add(row.id); }
    }
  }
  salvarGrade(empresaId, cidade, ano, mes, payload);
  // folgas de quem não está na escala desta cidade (sem loja base) — reporta pra avisar
  const foraDaEscala = Object.keys(folgasPorId).filter(id => !idset.has(id));
  return { ok: true, aplicadas, pessoas: pessoas.size, foraDaEscala };
}

// SUGESTÃO DE CORREÇÃO (Joe 2026-12-12): dado um buraco (loja, dia, [função]), acha quem pode cobrir.
// Prioriza quem está de FOLGA (não abre buraco em outro lugar), com base na loja do buraco. Depois quem
// trabalha em outra loja (abre buraco lá — avisa). Estagiário comum (mão extra) não satisfaz função.
function sugerirCorrecao(empresaId, cidade, ano, mes, gap) {
  const g = carregarGrade(empresaId, cidade, ano, mes);
  if (!g || !g.payload) return { candidatos: [] };
  const ctx = carregar(empresaId, cidade, ano, mes, g.payload.inicio || null);
  const { pessoas, dias, lojas } = ctx;
  const iso = gap.iso, lojaId = gap.lojaId || gap.loja, func = gap.funcao || null;
  if (!dias.some(d => d.iso === iso) || !lojas[lojaId]) return { candidatos: [] };
  const temFunc = p => !func || p.funcao === func || (func === 'Caixa' && p.tambemCaixa) || (func === 'Online' && p.tambemOnline);
  const row = {}; (g.payload.cel || []).forEach(r => { row[r.id] = r; });
  const cands = [];
  for (const p of pessoas) {
    if (p.estagiario && !p.cobreEfetivo) continue;      // mão extra não satisfaz função/necessidade
    if (!temFunc(p)) continue;
    const r = row[p.id]; if (!r) continue;
    const cel = (r.dias || []).find(d => d.iso === iso); if (!cel || cel.manual) continue; // não mexe em travado
    let prioridade, motivo;
    if (cel.t === 'folga') { const naBase = p.lojaBase === lojaId; prioridade = naBase ? 1 : 2; motivo = naBase ? 'de folga · base nesta loja' : 'de folga'; }
    else if ((cel.t === 'trab' || cel.t === 'plantao') && cel.loja !== lojaId) { prioridade = 4; motivo = 'trabalha em ' + ((lojas[cel.loja] || {}).nome || 'outra loja') + ' (abre buraco lá)'; }
    else continue; // já nesta loja, férias ou feriado → não ajuda
    cands.push({ colaborador_id: p.id, nome: p.nome, funcao: p.funcao || (p.volante ? 'Volante' : ''), motivo, prioridade, de_folga: cel.t === 'folga' });
  }
  cands.sort((a, b) => a.prioridade - b.prioridade || String(a.nome).localeCompare(String(b.nome)));
  return { candidatos: cands.slice(0, 6), loja: lojas[lojaId].nome, lojaId, iso, funcao: func };
}

module.exports = { gerar, carregarGrade, salvarGrade, ajusteManual, importarFolgas, montarDias, carregar, custoTotal, demandaDia, sugerirCorrecao, PESOS, TRAB };

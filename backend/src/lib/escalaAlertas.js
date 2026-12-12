// escalaAlertas.js — Fatia 3: motor de ALERTAS da escala (regras CLT/CCT/Portaria). O sistema nunca
// bloqueia; aqui ele RECALCULA os alertas sobre a grade salva, cada um com o artigo/cláusula ao lado.
// Também apura ABONOS, FÉRIAS do mês e PENDÊNCIAS de cadastro. Lê a mesma carga do gerador.
const gen = require('./escalaGerador');
const esc = require('./escalaTrabalho');

const TRAB = gen.TRAB;
const SEM = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

// Reconstrói a matriz cel[pi][di] da grade salva, alinhada aos cadastros atuais (ctx).
function matriz(ctx, payload) {
  const dIdx = {}; ctx.dias.forEach((d, i) => { dIdx[d.iso] = i; });
  const byId = {}; (payload && payload.cel || []).forEach(r => { byId[r.id] = r; });
  return ctx.pessoas.map(p => {
    const row = byId[p.id]; const arr = ctx.dias.map(() => ({ t: 'folga', loja: null, manual: false, dompago: false }));
    if (row) for (const c of row.dias || []) { const di = dIdx[c.iso]; if (di != null) arr[di] = { t: c.t, loja: c.loja || null, manual: !!c.manual, dompago: !!c.dompago }; }
    return arr;
  });
}

function alertas(empresaId, cidade, ano, mes) {
  const g = gen.carregarGrade(empresaId, cidade, ano, mes);
  const inicio = (g && g.payload && g.payload.inicio) || null; // mesmo período "a partir de" da grade
  const ctx = gen.carregar(empresaId, cidade, ano, mes, inicio);
  const out = { cidade, ano, mes, temGrade: !!g, gerado_em: g ? g.gerado_em : null, alertas: [], abonos: null, ferias: [], pendencias: [] };
  // Pendências de cadastro valem mesmo sem grade.
  out.pendencias = pendencias(ctx);
  out.ferias = feriasDoMes(ctx);
  if (!g) return out;
  const cel = matriz(ctx, g.payload);
  const A = []; const push = (tipo, grave, msg, base, itens) => A.push({ tipo, grave: !!grave, msg, base: base || '', itens: itens || [] });
  const { pessoas, dias, lojas, feriados, regra } = ctx;
  // Estagiário comum é mão EXTRA: não satisfaz necessidade/função. Estagiário VOLANTE (cobreEfetivo) conta.
  // Função "Estágio" (escolhida no dropdown) também marca estagiário, mesmo sem o marcador Estag.
  const ehEstag = p => p.estagiario || p.funcao === 'Estágio';
  const conta = p => !ehEstag(p) || p.cobreEfetivo;

  // 1/2/3 — cobertura: faltas por loja/dia + "gente a mais necessária" (pior semana ÷ 5).
  // NÃO existe "gente sobrando": a necessidade cadastrada é o MÍNIMO OPERACIONAL (piso), não o
  // headcount ideal (Joe 2026-12-10). A equipe cheia trabalhando ACIMA do piso é o normal — não é
  // desperdício nem oportunidade de folga. Com volante 5x2 a capacidade (dias de trabalho) é maior
  // que a soma dos pisos, então "acima do mínimo" é a regra, não a exceção. O sinal de excesso REAL
  // fica nos TURNOS DESCOBERTOS (função certa na faixa certa) e nas FALTAS (abaixo do piso).
  const faltasLoja = {}; let vagasDescobertas = 0; const faltaPorSemana = {};
  for (let di = 0; di < dias.length; di++) {
    for (const lid of Object.keys(lojas)) {
      const dem = gen.demandaDia(lojas[lid], dias[di], feriados); if (!dem.abre) continue;
      let n = 0; for (let pi = 0; pi < pessoas.length; pi++) { const c = cel[pi][di]; if (TRAB.has(c.t) && c.loja === lid && conta(pessoas[pi])) n++; }
      if (n < dem.nec) { const f = dem.nec - n; vagasDescobertas += f; faltaPorSemana[dias[di].semana] = (faltaPorSemana[dias[di].semana] || 0) + f;
        (faltasLoja[lid] = faltasLoja[lid] || []).push({ dia: dias[di].iso, dow: SEM[dias[di].dow], lojaId: lid, loja: lojas[lid].nome, faltam: f }); }
    }
  }
  out.sobra_dias = 0; out.sobra_itens = []; // compat: removido o indicador de "sobra" (piso ≠ ideal)
  const piorSemana = Math.max(0, ...Object.values(faltaPorSemana));
  if (piorSemana > 0) push('gente_a_mais', true, `Precisa de ~${Math.ceil(piorSemana / 5)} pessoa(s) a mais (pior semana com ${piorSemana} vagas de trabalho em aberto).`, 'dimensionamento');
  if (vagasDescobertas > 0) push('vagas_descobertas', true, `${vagasDescobertas} vaga(s) descoberta(s) no mês.`, '');
  for (const lid of Object.keys(faltasLoja)) push('falta_gente', true, `${lojas[lid].nome}: falta gente em ${faltasLoja[lid].length} dia(s).`, 'CLT art. 58', faltasLoja[lid]);

  // 4 — falta de função por dia
  const faltaFuncao = [];
  const entregMoto = []; // folga do entregador: NÃO é falta grave — o moto-táxi entra pra suprir (Joe 2026-12-09)
  for (let di = 0; di < dias.length; di++) for (const lid of Object.keys(lojas)) {
    const dem = gen.demandaDia(lojas[lid], dias[di], feriados); if (!dem.abre) continue;
    let caixa = 0, perf = 0, entreg = 0;
    for (let pi = 0; pi < pessoas.length; pi++) { const c = cel[pi][di]; if (!TRAB.has(c.t) || c.loja !== lid) continue; const p = pessoas[pi]; if (!conta(p)) continue;
      if (p.funcao === 'Caixa' || p.tambemCaixa) caixa++; if (p.funcao === 'Perfumaria') perf++; if (p.funcao === 'Entregador') entreg++; }
    if (caixa < dem.minCaixa) faltaFuncao.push({ dia: dias[di].iso, loja: lojas[lid].nome, funcao: 'Caixa', faltam: dem.minCaixa - caixa });
    if (perf < dem.minPerf) faltaFuncao.push({ dia: dias[di].iso, loja: lojas[lid].nome, funcao: 'Perfumaria', faltam: dem.minPerf - perf });
    if (entreg < dem.minEntreg) entregMoto.push({ dia: dias[di].iso, loja: lojas[lid].nome, faltam: dem.minEntreg - entreg }); // moto-táxi cobre
  }
  if (faltaFuncao.length) push('falta_funcao', true, `Falta função (caixa/perfumaria) em ${faltaFuncao.length} ocasião(ões).`, 'cadastro de mínimos', faltaFuncao);
  if (entregMoto.length) push('entregador_mototaxi', false, `Entregador em folga em ${entregMoto.length} ocasião(ões) — coberto por moto-táxi.`, 'regra: moto-táxi supre a folga do entregador', entregMoto);

  // 4b — TURNO DESCOBERTO: por turma da loja, no dia em que ela vale, conta quem está PRESENTE na faixa
  // (overlap do horário cadastrado) por função × o mínimo da turma. Estagiário comum não conta; volante conta.
  const turnoDescoberto = [];
  const estagFalta = []; // 🎓 estágio abaixo do alvo da turma — mão-extra, só avisa (não trava)
  const turmasPorLoja = {};
  try {
    for (const t of esc.listarTurmas(empresaId)) {
      if (!t.ativo || !lojas[t.loja_id]) continue;
      (turmasPorLoja[t.loja_id] = turmasPorLoja[t.loja_id] || []).push(t);
    }
  } catch (e) { /* sem turmas cadastradas */ }
  for (let di = 0; di < dias.length; di++) {
    const dow = dias[di].dow;
    for (const lid of Object.keys(turmasPorLoja)) {
      const dem = gen.demandaDia(lojas[lid], dias[di], feriados); if (!dem.abre) continue;
      for (const t of turmasPorLoja[lid]) {
        if (t.opcional) continue; // turma OPCIONAL (extra): não entra no mínimo nem gera alerta
        if (!t.dias[dow]) continue; // turma não vale neste dia da semana
        const min = t.min_func || {}; if (!Object.keys(min).some(f => min[f] > 0)) continue;
        const faixas = (t.faixas && t.faixas.length) ? t.faixas : [{ inicio: t.inicio, fim: t.fim }];
        for (const fx of faixas) { // cada faixa da turma precisa do mínimo (manhã e tarde, etc.)
          const tIni = hNum(fx.inicio); const tFim = hNum(fx.fim) > tIni ? hNum(fx.fim) : tIni + 1;
          const cont = {}; // função -> nº presentes na faixa (só quem conta como operação)
          let estagN = 0; // estagiários "puros" presentes na faixa (mão-extra)
          for (let pi = 0; pi < pessoas.length; pi++) {
            const c = cel[pi][di]; if (!TRAB.has(c.t) || c.loja !== lid) continue;
            const p = pessoas[pi];
            if (!presenteNaFaixa(p.horarioSemana, tIni, tFim)) continue;
            if (!conta(p)) { if (ehEstag(p)) estagN++; continue; } // estagiário comum = mão-extra
            if (p.funcao) cont[p.funcao] = (cont[p.funcao] || 0) + 1;
            if (p.tambemCaixa && p.funcao !== 'Caixa') cont.Caixa = (cont.Caixa || 0) + 1;
            if (p.tambemOnline && p.funcao !== 'Online') cont.Online = (cont.Online || 0) + 1; // suporte/estag. que cobre o online conta na turma Online (Joe 2026-12-09)
          }
          const turmaLbl = faixas.length > 1 ? `${t.nome} (${fx.inicio}–${fx.fim})` : t.nome;
          for (const f of Object.keys(min)) {
            if (f === 'Estágio') { // mão-extra: só avisa, não entra no turno descoberto
              const faltaE = (min[f] || 0) - estagN;
              if (faltaE > 0) estagFalta.push({ dia: dias[di].iso, dow: SEM[dow], loja: lojas[lid].nome, lojaId: lid, turma: turmaLbl, faltam: faltaE, leve: 1 });
              continue;
            }
            const falta = (min[f] || 0) - (cont[f] || 0);
            if (falta > 0) turnoDescoberto.push({ dia: dias[di].iso, dow: SEM[dow], loja: lojas[lid].nome, lojaId: lid, turma: turmaLbl, funcao: f, faltam: falta });
          }
        }
      }
    }
  }
  if (turnoDescoberto.length) push('turno_descoberto', true, `${turnoDescoberto.length} turno(s) com função descoberta — turma sem o mínimo de gente na faixa.`, 'cadastro de turmas (mín. por função)', turnoDescoberto);
  if (estagFalta.length) push('estagio_faltando', false, `${estagFalta.length} turno(s) com menos estagiários que o planejado — mão-extra (não trava a escala).`, 'cadastro de turmas (🎓 estágio)', estagFalta);

  // 5 — pessoa escalada em loja fechada
  const emFechada = [];
  for (let pi = 0; pi < pessoas.length; pi++) for (let di = 0; di < dias.length; di++) {
    const c = cel[pi][di]; if (!TRAB.has(c.t) || !c.loja) continue;
    const dem = gen.demandaDia(lojas[c.loja], dias[di], feriados);
    if (!dem.abre && c.t !== 'plantao') emFechada.push({ pessoa: pessoas[pi].nome, dia: dias[di].iso, loja: lojas[c.loja].nome });
  }
  if (emFechada.length) push('loja_fechada', true, `${emFechada.length} escala(s) em loja fechada no dia.`, '', emFechada);

  // 6/7/8/9/10/11 — por pessoa
  const seisDias = [], domSeguidos = [], domMes = [], folgaSemana = [], descanso = [];
  for (let pi = 0; pi < pessoas.length; pi++) {
    const p = pessoas[pi], row = cel[pi];
    // folgas exigidas/semana = regime DA PESSOA (estagiário faz 6x1 = 1 folga; senão o regime próprio, senão o global).
    // Sem isto, o estagiário (1 folga) aparecia como "folga abaixo do regime" comparado ao 5x2 global (Joe 2026-12-08).
    const folgasReq = (p.estagiario || (p.regime || regra.regime) === '6x1') ? 1 : 2;
    // 6 — >6 dias seguidos
    let streak = 0, pico = 0; for (let di = 0; di < dias.length; di++) { if (TRAB.has(row[di].t)) { streak++; pico = Math.max(pico, streak); } else streak = 0; }
    if (pico > regra.max_dias_seguidos) seisDias.push({ pessoa: p.nome, dias: pico });
    // 7/8 — domingos
    const doms = dias.map((d, di) => ({ di, dom: d.dow === 6 })).filter(x => x.dom);
    let seg = 0, maxSeg = 0; for (const x of doms) { if (TRAB.has(row[x.di].t)) { seg++; maxSeg = Math.max(maxSeg, seg); } else seg = 0; }
    if (maxSeg > regra.max_domingos_seguidos) domSeguidos.push({ pessoa: p.nome, seguidos: maxSeg, base: 'Lei 10.101/2000 art. 6º' });
    else if (p.domQuinzenal && maxSeg >= 2) domSeguidos.push({ pessoa: p.nome, seguidos: maxSeg, base: 'CLT art. 386 (quinzenal)' });
    const nMes = doms.filter(x => dias[x.di].noMes && TRAB.has(row[x.di].t)).length;
    if (nMes > regra.domingos_compensaveis_mes) domMes.push({ pessoa: p.nome, domingos: nMes, excedente: nMes - regra.domingos_compensaveis_mes });
    // 9 — folgas por semana
    const porSem = {}; dias.forEach((d, di) => { (porSem[d.semana] = porSem[d.semana] || []).push(di); });
    for (const w of Object.keys(porSem)) { const idxs = porSem[w]; if (idxs.some(di => row[di].t === 'fe')) continue;
      const f = idxs.filter(di => row[di].t === 'folga').length;
      if (f === 0) folgaSemana.push({ pessoa: p.nome, semana: Number(w) + 1, folgas: 0, grave: true });
      else if (f < folgasReq) folgaSemana.push({ pessoa: p.nome, semana: Number(w) + 1, folgas: f, grave: false }); }
    // 10 — descanso <11h (fecha à noite)
    if (p.fechaNoite) for (let di = 0; di < dias.length - 1; di++) {
      if (!TRAB.has(row[di].t) || !TRAB.has(row[di + 1].t)) continue; const loja = lojas[row[di].loja]; if (!loja) continue;
      const dem = gen.demandaDia(loja, dias[di], feriados); const loja2 = lojas[row[di + 1].loja] || loja; const dem2 = gen.demandaDia(loja2, dias[di + 1], feriados);
      const entra = (dem2.plantao || feriados[dias[di + 1].iso]) ? dem2.abreHora : (p.entrada != null && dem2.abreHora != null ? Math.max(p.entrada, dem2.abreHora) : (p.entrada != null ? p.entrada : dem2.abreHora));
      if (dem.fechaHora != null && entra != null) { const gap = 24 - dem.fechaHora + entra; if (gap < regra.descanso_min_horas) descanso.push({ pessoa: p.nome, dia: dias[di].iso, gap: Math.round(gap * 10) / 10 }); }
    }
  }
  if (seisDias.length) push('dias_seguidos', true, `${seisDias.length} pessoa(s) com mais de ${regra.max_dias_seguidos} dias seguidos.`, 'CLT art. 67; OJ 410 TST', seisDias);
  if (domSeguidos.length) push('domingos_seguidos', true, `${domSeguidos.length} pessoa(s) com domingos seguidos acima do limite.`, 'Lei 10.101/2000 art. 6º', domSeguidos);
  if (domMes.length) push('domingos_mes', false, `${domMes.length} pessoa(s) com mais de ${regra.domingos_compensaveis_mes} domingos no mês (gera abono).`, 'CCT cl. 7ª', domMes);
  if (folgaSemana.length) push('folgas_semana', folgaSemana.some(x => x.grave), `${folgaSemana.length} semana(s)-pessoa com folga abaixo do regime.`, 'CLT art. 67 (descanso semanal 24h)', folgaSemana);
  if (descanso.length) push('descanso_11h', true, `${descanso.length} caso(s) de descanso menor que ${regra.descanso_min_horas}h entre jornadas.`, 'CLT art. 66', descanso);

  // 11 — faltam pessoas pra fechar à noite
  const fechaNoite = [];
  for (let di = 0; di < dias.length; di++) for (const lid of Object.keys(lojas)) {
    const dem = gen.demandaDia(lojas[lid], dias[di], feriados); if (!dem.abre || !dem.fechamNoite) continue;
    let f = 0; for (let pi = 0; pi < pessoas.length; pi++) { const c = cel[pi][di]; if (TRAB.has(c.t) && c.loja === lid && pessoas[pi].fechaNoite) f++; }
    if (f < dem.fechamNoite) fechaNoite.push({ dia: dias[di].iso, loja: lojas[lid].nome, faltam: dem.fechamNoite - f });
  }
  if (fechaNoite.length) push('fecha_noite', true, `Faltam pessoas pra fechar à noite em ${fechaNoite.length} ocasião(ões).`, 'descanso 11h (CLT art. 66)', fechaNoite);

  // 12 — domingo pago (ajuste manual)
  const domPago = [];
  for (let pi = 0; pi < pessoas.length; pi++) for (let di = 0; di < dias.length; di++) {
    if (cel[pi][di].dompago) domPago.push({ pessoa: pessoas[pi].nome, dia: dias[di].iso });
  }
  if (domPago.length) push('domingo_pago', false, `${domPago.length} domingo(s) marcado(s) como pago — bate o ponto normalmente; horas acima da jornada entram como extra.`, 'CLT arts. 59 e 74', domPago);

  // 13/14/15 — feriados + domingo >6h
  const alertFeriado = [], naoFarmaciaFeriado = [], dom6h = [];
  for (let di = 0; di < dias.length; di++) {
    const fe = feriados[dias[di].iso];
    if (fe) for (const lid of Object.keys(lojas)) {
      const sit = (fe.sit[lid] || 'normal'); const loja = lojas[lid];
      if (sit === 'plantao') {
        const dem = gen.demandaDia(loja, dias[di], feriados);
        const jornada = (dem.fechaHora != null && dem.abreHora != null) ? dem.fechaHora - dem.abreHora : null;
        alertFeriado.push({ dia: dias[di].iso, nome: fe.nome || '', loja: loja.nome, tipo: fe.tipo, abono: fe.tipo === 'vedado' ? regra.abono_feriado_vedado : regra.abono_feriado_permitido, jornada, acima6h: jornada != null && jornada > regra.jornada_max_dom_fer });
        if (loja.atividade !== 'farmacia') naoFarmaciaFeriado.push({ dia: dias[di].iso, loja: loja.nome });
      }
    }
    // domingo com horário >6h
    if (dias[di].dow === 6) for (const lid of Object.keys(lojas)) {
      const dem = gen.demandaDia(lojas[lid], dias[di], feriados);
      if (dem.abre && dem.fechaHora != null && dem.abreHora != null && (dem.fechaHora - dem.abreHora) > regra.jornada_max_dom_fer)
        dom6h.push({ dia: dias[di].iso, loja: lojas[lid].nome, horas: dem.fechaHora - dem.abreHora });
    }
  }
  if (alertFeriado.length) push('feriado', alertFeriado.some(x => x.acima6h), `${alertFeriado.length} plantão(ões) de feriado — plantão até ${regra.jornada_max_dom_fer}h por pessoa, sem compensação; abono por quem trabalhar.`, 'CCT cl. 8ª; Portaria MTE 1.316/2026', alertFeriado);
  if (naoFarmaciaFeriado.length) push('nao_farmacia_feriado', true, `Loja que não é farmácia em plantão de feriado — precisa de autorização na convenção da categoria.`, 'Portaria MTE 1.316/2026', naoFarmaciaFeriado);
  if (dom6h.length) push('domingo_6h', false, `${dom6h.length} domingo(s) com horário acima de ${regra.jornada_max_dom_fer}h — dividir em turnos.`, 'CCT cl. 7ª §2º', dom6h);

  // 16b — CARGA HORÁRIA: a jornada DIÁRIA do horário cadastrado tem que fechar no alvo (carga ÷ dias do
  // regime). 5x2 = 42h → 8h24/dia; estagiário 6x1/30h → 5h/dia. Avisa quem está fora (Joe 2026-12-02).
  const cargaFora = [];
  try {
    for (const p of esc.listarPessoas(empresaId, cidade)) {
      if (!p.ativo) continue;
      const jornada = horasDoHorario(p.horario_semana, regra.intervalo_horas); if (jornada == null) continue; // sem horário cadastrado
      const alvo = esc.cargaDia(regra, p);
      const diff = Math.round((jornada - alvo) * 100) / 100;
      if (Math.abs(diff) > 0.17) { // ~10min de tolerância
        const diasReg = (p.regime || regra.regime) === '6x1' ? 6 : 5;
        cargaFora.push({ pessoa: p.nome, jornada, alvo, diff, semana: Math.round(jornada * diasReg * 100) / 100, alvoSemana: Math.round(alvo * diasReg * 100) / 100, estagiario: !!p.estagiario });
      }
    }
  } catch (e) { /* sem pessoas */ }
  if (cargaFora.length) push('carga_horaria', false, `${cargaFora.length} pessoa(s) com a jornada diária fora da carga alvo (5x2 = 42h → 8h24/dia; estagiário 30h → 5h/dia).`, 'CLT art. 58', cargaFora);

  // 17 — abonos do mês
  out.abonos = apurarAbonos(ctx, cel);
  out.alertas = A.sort((a, b) => (b.grave - a.grave));
  return out;
}

// Horas trabalhadas por dia do horário cadastrado. Turno quebrado ("07:00-11:00 / 13:00-17:00" → 8): as
// faixas já são o líquido (o almoço é o vão). Faixa ÚNICA longa (>6h, ex.: "08:00-17:00") desconta o
// intervalo (almoço dentro do vão). Faixa única curta (≤6h, ex.: estagiário "08:00-13:00") = cheia. null=sem.
function horasDoHorario(str, intervalo) {
  if (!str) return null;
  let tot = 0, n = 0;
  String(str).split(/[/;,]+/).forEach(faixa => {
    const m = faixa.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
    if (m) { n++; const a = Number(m[1]) + Number(m[2]) / 60; let d = (Number(m[3]) + Number(m[4]) / 60) - a; if (d < 0) d += 24; tot += d; }
  });
  if (!n) return null;
  if (n === 1 && tot > 6) tot -= (Number(intervalo) || 1); // faixa única longa: tira o almoço
  return Math.round(tot * 100) / 100;
}

function hNum(s) { const m = String(s || '').match(/(\d{1,2})/); return m ? Math.min(23, Math.max(0, Number(m[1]))) : 0; }
// Pessoa presente na faixa [ini,fim) se algum trecho do horário cadastrado sobrepõe. Sem horário = presente o dia todo.
function presenteNaFaixa(str, ini, fim) {
  if (!str) return true;
  let ok = false;
  String(str).split(/[/;,]+/).forEach(f => {
    const m = f.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
    if (m) { const a = Number(m[1]) + Number(m[2]) / 60; let b = Number(m[3]) + Number(m[4]) / 60; if (b < a) b += 24; if (a < fim && b > ini) ok = true; }
  });
  return ok;
}

// Abonos: domingo além dos compensáveis (ou domingo pago) + plantão de feriado.
function apurarAbonos(ctx, cel) {
  const { pessoas, dias, feriados, regra } = ctx; const porPessoa = {};
  const add = (nome, tipo, valor) => { const k = nome; (porPessoa[k] = porPessoa[k] || { pessoa: nome, domingo: 0, feriado: 0, total: 0 }); porPessoa[k][tipo] += valor; porPessoa[k].total += valor; };
  for (let pi = 0; pi < pessoas.length; pi++) {
    const row = cel[pi], nome = pessoas[pi].nome;
    const doms = dias.map((d, di) => ({ di, dom: d.dow === 6 })).filter(x => x.dom);
    const trabDomMes = doms.filter(x => dias[x.di].noMes && TRAB.has(row[x.di].t));
    const pagos = trabDomMes.filter(x => row[x.di].dompago).length;
    const extra = Math.max(0, trabDomMes.length - regra.domingos_compensaveis_mes);
    const abonaveis = Math.max(pagos, extra); // domingo pago OU além do compensável
    if (abonaveis > 0) add(nome, 'domingo', abonaveis * regra.abono_domingo);
    for (let di = 0; di < dias.length; di++) { const fe = feriados[dias[di].iso]; if (fe && row[di].t === 'plantao' && dias[di].noMes) add(nome, 'feriado', fe.tipo === 'vedado' ? regra.abono_feriado_vedado : regra.abono_feriado_permitido); }
  }
  const lista = Object.values(porPessoa).filter(x => x.total > 0).sort((a, b) => b.total - a.total);
  return { lista, total: lista.reduce((s, x) => s + x.total, 0) };
}

function feriasDoMes(ctx) {
  const dentro = {};
  for (const d of ctx.dias) if (d.noMes) dentro[d.iso] = true;
  const r = [];
  for (const [id, set] of Object.entries(ctx.ferias)) {
    const diasMes = [...set].filter(iso => dentro[iso]).length;
    if (diasMes > 0) { const p = ctx.pessoas.find(x => x.id === id); if (p) r.push({ pessoa: p.nome, dias: diasMes }); }
  }
  return r.sort((a, b) => b.dias - a.dias);
}

// Pendências de cadastro (seção 5 do spec) — as mais objetivas.
function pendencias(ctx) {
  const p = [];
  for (const l of ctx.lojasArr) {
    const c = l.config; const nome = l.nome;
    for (let d = 0; d < 7; d++) if (c.abre[d] && (!c.abertura[d] || !c.fechamento[d])) { p.push({ tipo: 'loja_sem_horario', msg: `${nome}: abre ${SEM[d]} mas falta horário de abertura/fechamento.` }); break; }
    if (c.abre.some((x, d) => x && !(c.necessidade[d] > 0))) p.push({ tipo: 'loja_sem_necessidade', msg: `${nome}: dia que abre sem quantidade de pessoas definida.` });
    for (let d = 0; d < 7; d++) { const fecha = parseInt((c.fechamento[d] || '').slice(0, 2), 10); if (c.abre[d] && fecha >= 21 && !(c.fecham_noite[d] > 0)) { p.push({ tipo: 'sem_fecha_noite', msg: `${nome}: fecha depois das 21h ${SEM[d]} e ninguém marcado pra fechar à noite.` }); break; } }
  }
  // pessoas sem horário cadastrado (entre as que entram na escala desta cidade)
  const semHor = ctx.pessoas.filter(x => x.entrada == null);
  if (semHor.length) p.push({ tipo: 'pessoa_sem_horario', msg: `${semHor.length} pessoa(s) sem horário cadastrado (afeta o descanso de 11h).`, itens: semHor.map(x => x.nome) });
  return p;
}

// Previsão de férias do ano (seção 7 do spec): por mês, quantas pessoas a mais a cidade precisa.
// pessoas a mais = ceil((dias perdidos com férias/semana − sobra da equipe/semana) ÷ dias trabalhados/pessoa)
function previsaoFerias(empresaId, cidade, ano) {
  const regra = esc.getRegra(empresaId);
  const diasPorPessoa = regra.regime === '6x1' ? 6 : 5;
  const lojas = esc.listarLojas(empresaId, cidade).filter(l => l.config && l.config.abre.some(x => x));
  // necessidade semanal = soma, por loja e dia que abre, da necessidade.
  let necSemana = 0;
  for (const l of lojas) for (let d = 0; d < 7; d++) if (l.config.abre[d]) necSemana += (l.config.necessidade[d] || 0);
  const pessoas = esc.listarPessoas(empresaId, cidade).filter(p => p.ativo);
  const idsLoja = new Set(lojas.map(l => l.loja_id));
  const ativos = pessoas.filter(p => p.volante || (p.loja_base_id && idsLoja.has(p.loja_base_id)));
  const ativosId = new Set(ativos.map(p => p.colaborador_id));
  const sobraSemana = ativos.length * diasPorPessoa - necSemana;
  const ferias = esc.listarFerias(empresaId).filter(f => ativosId.has(f.colaborador_id));
  const meses = [];
  for (let m = 1; m <= 12; m++) {
    const ini = `${ano}-${String(m).padStart(2, '0')}-01`;
    const fimDate = new Date(Date.UTC(ano, m, 0)); const fim = fimDate.toISOString().slice(0, 10);
    const diasMes = fimDate.getUTCDate();
    let diasFerias = 0;
    for (const f of ferias) { // dias de férias que caem no mês
      const a = f.inicio > ini ? f.inicio : ini, b = f.fim < fim ? f.fim : fim;
      if (a <= b) diasFerias += (Date.parse(b) - Date.parse(a)) / 86400000 + 1;
    }
    const semanasMes = diasMes / 7;
    const perdidosSemana = (diasFerias * diasPorPessoa / 7) / semanasMes;
    const faltamSemana = perdidosSemana - sobraSemana;
    const aMais = faltamSemana > 0 ? Math.ceil(faltamSemana / diasPorPessoa) : 0;
    meses.push({ mes: m, diasFerias, pessoasAMais: aMais });
  }
  return { cidade, ano, ativos: ativos.length, necessidadeSemanal: necSemana, sobraSemana, diasPorPessoa, meses };
}

module.exports = { alertas, previsaoFerias };

// escalaTrabalho.js — rota do módulo Escala de Trabalho (5x2/6x1). Cadastros (fatia 1).
// Gerador, alertas e previsão de férias entram nas próximas fatias.
const express = require('express');
const router = express.Router();
const { auth, exigePerfil } = require('../middleware/auth');
const esc = require('../lib/escalaTrabalho');
const gen = require('../lib/escalaGerador');
const al = require('../lib/escalaAlertas');
const turmasPadrao = require('../lib/escalaTurmasPadrao');

router.use(auth);
const GESTAO = ['Diretor Geral', 'Gestor Geral', 'RH', 'Supervisor', 'Gerente', 'Subgerente'];
const emp = req => req.usuario.empresa_id;
const ok = (res, fn) => { try { res.json(fn()); } catch (e) { res.status(400).json({ erro: e.message }); } };
const okA = (res, fn) => Promise.resolve().then(fn).then(v => res.json(v)).catch(e => res.status(400).json({ erro: e.message }));

// opções/listas base
router.get('/opcoes', (req, res) => ok(res, () => ({
  cidades: esc.cidades(emp(req)), funcoes: esc.FUNCOES_ESCALA, dias: esc.DIAS,
})));

// lojas (config por dia)
router.get('/lojas', (req, res) => ok(res, () => ({ lojas: esc.listarLojas(emp(req), req.query.cidade || undefined) })));
router.put('/lojas/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarLoja(emp(req), req.params.id, req.body)));

// pessoas (vêm de colaboradores; aqui só a config de escala)
router.get('/pessoas', (req, res) => ok(res, () => ({ pessoas: esc.listarPessoas(emp(req), req.query.cidade || undefined) })));
router.put('/pessoas/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarPessoa(emp(req), req.params.id, req.body)));

// férias
router.get('/ferias', (req, res) => ok(res, () => ({ ferias: esc.listarFerias(emp(req)) })));
router.post('/ferias', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarFerias(emp(req), req.body)));
router.delete('/ferias/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.excluirFerias(emp(req), req.params.id)));
router.get('/moto-taxi', (req, res) => ok(res, () => ({ motoTaxi: esc.listarMotoTaxi(emp(req), req.query.cidade || undefined) })));
router.post('/moto-taxi', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarMotoTaxi(emp(req), req.body)));
router.delete('/moto-taxi/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.excluirMotoTaxi(emp(req), req.params.id)));

// feriados (+ situação por loja)
router.get('/feriados', (req, res) => ok(res, () => ({ feriados: esc.listarFeriados(emp(req), req.query.ano || undefined) })));
router.post('/feriados', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarFeriado(emp(req), req.body)));
router.delete('/feriados/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.excluirFeriado(emp(req), req.params.id)));

// regras (parâmetros editáveis)
router.get('/regras', (req, res) => ok(res, () => ({ regras: esc.getRegra(emp(req)) })));
router.put('/regras', exigePerfil(...GESTAO), (req, res) => ok(res, () => ({ regras: esc.salvarRegra(emp(req), req.body) })));

// lotação do grupo — loja por pessoa por dia-da-semana (0=Seg..6=Dom); vazio = loja-base
router.get('/lotacao', (req, res) => ok(res, () => esc.listarLotacao(emp(req), req.query.cidade || undefined)));
router.put('/lotacao', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarLotacao(emp(req), req.body)));
router.put('/lotacao/semana', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarLotacaoSemana(emp(req), req.body)));

// turmas (faixas por loja) + curva de movimento do ERP + sugestão híbrida do nº por turma
router.get('/turmas', (req, res) => ok(res, () => ({ turmas: esc.listarTurmas(emp(req), req.query.loja || undefined) })));
router.post('/turmas', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarTurma(emp(req), req.body)));
router.delete('/turmas/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.excluirTurma(emp(req), Number(req.params.id))));
router.get('/turmas-sugestao', (req, res) => okA(res, () => esc.sugerirTurmas(emp(req), req.query.loja, Number(req.query.dias) || 90)));
router.get('/turmas-padrao/preview', (req, res) => ok(res, () => turmasPadrao.preview(emp(req), (alvo(req).cidade))));
router.post('/turmas-padrao/aplicar', exigePerfil(...GESTAO), (req, res) => ok(res, () => turmasPadrao.aplicar(emp(req), (alvo(req).cidade))));
router.get('/movimento', (req, res) => okA(res, () => esc.curvaMovimentoLoja(emp(req), req.query.loja, Number(req.query.dias) || 90)));

// ── grade: gerar / ler / alertas / ajuste manual / previsão de férias ─────────────────────
const CAM = (req, k) => req.query[k] || (req.body && req.body[k]);
const alvo = req => ({ cidade: CAM(req, 'cidade'), ano: Number(CAM(req, 'ano')), mes: Number(CAM(req, 'mes')) });

router.post('/gerar', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const a = alvo(req); if (!a.cidade || !a.ano || !a.mes) throw new Error('cidade, ano e mês são obrigatórios');
  const inicio = (typeof req.body.inicio === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.inicio)) ? req.body.inicio : null;
  return gen.gerar(emp(req), a.cidade, a.ano, a.mes, { iteracoes: Number(req.body.iteracoes) || undefined, manterManuais: req.body.manterManuais !== false, inicio });
}));
router.get('/grade', (req, res) => ok(res, () => {
  const a = alvo(req); const g = gen.carregarGrade(emp(req), a.cidade, a.ano, a.mes);
  if (!g) return { temGrade: false };
  // enriquece cada pessoa com HORÁRIO/DISPONIBILIDADE atuais do cadastro (sem precisar regerar a escala):
  // assim o grid mostra o horário da pessoa ao lado do nome e distingue volante/estagiário.
  const pes = {}; try { esc.listarPessoas(emp(req), a.cidade).forEach(p => { pes[p.colaborador_id] = p; }); } catch { /* ignore */ }
  const cel = (g.payload.cel || []).map(c => { const p = pes[c.id] || {};
    return { ...c, volante: !!p.volante, lojaBase: p.loja_base_id || null, horario: p.horario_semana || '', disponibilidade: p.disponibilidade || '', funcao: p.funcao_escala || '', estagiario: !!p.estagiario, tambemOnline: !!p.tambem_online, tambemCaixa: !!p.tambem_caixa }; });

  // COBERTURA DO VOLANTE (Joe 2026-12-10): volante NÃO tem horário fixo — no dia, ele assume o
  // horário/posto de QUEM ESTÁ DE FOLGA na turma principal daquela loja. Monto, por dia, a fila de
  // folgas por loja (efetivos, não-volante/não-estagiário) e atribuo cada volante que trabalha ali a
  // uma folga a cobrir. Sem folga pra cobrir → o volante não ganha horário fantasma (semCobertura).
  const TRABV = new Set(['trab', 'plantao']);
  const folgaQ = {}; // folgaQ[iso][lojaBase] = [{nome,horario,funcao}]
  for (const c of cel) {
    if (c.volante || c.estagiario || !c.lojaBase) continue;
    for (const d of (c.dias || [])) {
      if (d.t !== 'folga') continue;
      (folgaQ[d.iso] = folgaQ[d.iso] || {});
      (folgaQ[d.iso][c.lojaBase] = folgaQ[d.iso][c.lojaBase] || []).push({ nome: c.nome, horario: c.horario, funcao: c.funcao });
    }
  }
  for (const iso of Object.keys(folgaQ)) for (const l of Object.keys(folgaQ[iso]))
    folgaQ[iso][l].sort((x, y) => String(x.horario).localeCompare(String(y.horario)));
  // Quem o volante cobre segue a FUNÇÃO dele (Joe 2026-12-12): volante Caixa cobre folga de Caixa,
  // motoboy (volante Entregador) cobre folga de Entregador — uma pessoa específica por posto, sem
  // bagunça. Regras: (a) especialista pega a MESMA função primeiro; (b) ENTREGADOR só é coberto por
  // motoboy/moto-táxi — volante comum NUNCA cobre entrega; (c) volante comum pega a 1ª folga que não
  // é entrega. Processo os especialistas (com função) antes dos genéricos, pra ficarem com a vaga certa.
  const NAO_CRUZA_LOJA = new Set(['loja-esplanada', 'loja-ultraesplanada']); // Esplanada: cobertura não cruza Mutti↔Ultra
  const vols = cel.filter(c => c.volante).sort((a, b) => (a.funcao ? 0 : 1) - (b.funcao ? 0 : 1));
  const motoCobriu = new Set(); // 'iso|nomeEntregador' coberto por um motoboy → não vira moto-táxi
  const cobertoPor = {};        // iso -> { nomeDeFolga: nomeDoVolante } — p/ mostrar quem substitui na folga
  for (const c of vols) {
    const minhaFunc = c.funcao, souMoto = minhaFunc === 'Entregador';
    for (const d of (c.dias || [])) {
      if (!TRABV.has(d.t)) continue;
      // (a) ESPECIALISTA (volante com função) cobre SÓ a mesma função — volante de Caixa cobre só caixa,
      //     nunca vira balconista (Joe 2026-12-12). (b) Motoboy (Entregador) sem entrega de folga pode,
      //     em último caso, cobrir qualquer um. (c) Volante GENÉRICO (sem função) pega a 1ª não-entrega.
      // O volante FLUTUA pra onde a folga da função dele está (Joe 2026-12-12): tenta a loja onde o gerador
      // o colocou e, se lá não há folga compatível, procura em QUALQUER loja aberta — senão a loja grande
      // fica "sem substituto" só porque o volante da função caiu noutra loja (certo só na Ultra, errado nas Mutti).
      const lojasDia = folgaQ[d.iso] || {};
      // Joe 2026-12-14: na ESPLANADA o volante NÃO cruza de loja — Mutti Esplanada cobre só Mutti; André/
      // Aline (Ultra) cobrem só a Ultra. Pra quem é base de uma loja que-não-cruza, a busca fica SÓ na dela.
      const ordem = NAO_CRUZA_LOJA.has(c.lojaBase)
        ? [c.lojaBase]
        : [d.loja, ...Object.keys(lojasDia).filter(l => l !== d.loja)].filter(Boolean);
      const acharIdx = fila => souMoto
        ? (() => { const i = fila.findIndex(f => f.funcao === 'Entregador'); return i; })()
        : (minhaFunc ? fila.findIndex(f => f.funcao === minhaFunc) : fila.findIndex(f => f.funcao !== 'Entregador'));
      let escolha = null;
      for (const lj of ordem) {
        const fila = lojasDia[lj] || []; let idx = acharIdx(fila);
        if (idx < 0 && souMoto && lj === (d.loja || ordem[0])) idx = fila.length ? 0 : -1; // motoboy sem entrega: cobre qualquer um na própria loja
        if (idx >= 0 && idx < fila.length) { escolha = { lj, idx, fila }; break; }
      }
      if (escolha) { const cobre = escolha.fila.splice(escolha.idx, 1)[0]; d.loja = escolha.lj; d.cobreNome = cobre.nome; d.cobreHorario = cobre.horario || ''; d.cobreFuncao = cobre.funcao || '';
        (cobertoPor[d.iso] = cobertoPor[d.iso] || {})[cobre.nome] = c.nome; // quem está de folga → quem cobre
        if (cobre.funcao === 'Entregador') motoCobriu.add(d.iso + '|' + cobre.nome); }
      else d.semCobertura = true;           // nada compatível → sem horário fixo (folga de entrega fica pro moto-táxi)
    }
  }
  // marca NA FOLGA de quem foi coberto quem o substitui (Joe 2026-12-12): "↪ coberto por Fulano".
  for (const c of cel) {
    for (const d of (c.dias || [])) {
      if (d.t !== 'folga') continue;
      const por = cobertoPor[d.iso] && cobertoPor[d.iso][c.nome];
      if (por) d.cobertoPor = por;
    }
  }

  // MOTO-TÁXI (Joe 2026-12-12): entregador de folga é coberto por moto-táxi externo. Marca na folga do
  // entregador QUAL moto-táxi cobre a rota (rodízio entre os ativos da loja/cidade), pra equipe saber.
  // Só quando NÃO foi um motoboy que cobriu. Sem cadastro, mostra "Moto-táxi" genérico.
  // pool de moto-táxi = cadastro (aba Moto-táxi) ∪ colaboradores marcados 🏍️ Moto (ex.: Wallan)
  const motos = (() => {
    let base = []; try { base = esc.listarMotoTaxi(emp(req), a.cidade).filter(m => m.ativo); } catch { /* sem cadastro */ }
    let colab = []; try { colab = esc.listarPessoas(emp(req), a.cidade).filter(p => p.moto_taxi).map(p => ({ nome: p.nome, loja_id: p.loja_base_id })); } catch { /* sem pessoas */ }
    return base.concat(colab);
  })();
  // Cada moto-táxi cobre NO MÁXIMO 1 entregador por DIA (Joe 2026-12-12: impossível o mesmo cobrir 3 no
  // mesmo domingo). Esgotado o pool do dia, o excedente vira "Moto-táxi" genérico (= contratar outro).
  const usadoDia = {}; // iso -> Set(nomes de moto-táxi já usados naquele dia)
  for (const c of cel) {
    if (c.funcao !== 'Entregador' || c.estagiario) continue;
    for (const d of (c.dias || [])) {
      if (d.t !== 'folga' || motoCobriu.has(d.iso + '|' + c.nome)) continue;
      const esp = motos.filter(m => m.loja_id === c.lojaBase);
      const pool = esp.length ? esp : motos.filter(m => !m.loja_id);
      const usados = usadoDia[d.iso] = usadoDia[d.iso] || new Set();
      const livre = pool.find(m => !usados.has(m.nome));
      if (livre) { d.motoTaxi = livre.nome; usados.add(livre.nome); }
      else d.motoTaxi = ''; // sem moto-táxi livre no dia (ou sem cadastro) → genérico "Moto-táxi"
    }
  }
  // lojas ABERTAS por dia = as que têm pelo menos 1 EFETIVO trabalhando (define se a loja abriu; volante
  // não conta, senão ele "abre" a loja sozinho). Folga em loja FECHADA é descanso normal (ex.: Mutti 1 no
  // domingo) e NÃO deve disparar alerta.
  const abertaDia = {};
  for (const c of cel) { if (c.volante || c.estagiario) continue; for (const d of (c.dias || [])) {
    if (TRABV.has(d.t) && d.loja) (abertaDia[d.iso] = abertaDia[d.iso] || new Set()).add(d.loja);
  } }
  const aberta = (iso, loja) => loja && abertaDia[iso] && abertaDia[iso].has(loja);
  // VOLANTE SEM COBERTURA trabalha na BASE (Joe 2026-12-12): volante que num dia não tem ninguém da
  // função dele pra cobrir não fica "—"/perdido em outra loja — ele trabalha NORMAL na loja-base dele
  // (horário = disponibilidade). Só flutua pra cobrir quando há folga da função dele. Se a base não abre
  // nesse dia, vira folga (não inventa trabalho em loja fechada).
  for (const c of cel) {
    if (!c.volante) continue;
    for (const d of (c.dias || [])) {
      if (!TRABV.has(d.t) || d.cobreNome) continue;    // cobrindo alguém: fica onde cobre
      if (aberta(d.iso, c.lojaBase)) { d.loja = c.lojaBase; d.semCobertura = false; if (!d.hor && c.disponibilidade) d.hor = c.disponibilidade; }
      else { d.t = 'folga'; d.loja = null; d.semCobertura = false; } // base fechada → folga (sem cobrir ninguém)
    }
  }
  // ALERTA de folga SEM SUBSTITUTO (Joe 2026-12-12): NÃO é toda folga de descanso — só quando a folga
  // deixa a FUNÇÃO abaixo do mínimo da turma OFICIAL naquele dia/loja (buraco real). Ex.: no domingo a
  // loja abre com time pequeno e a maioria folga — isso é normal, não dispara ❓.
  let turmasOf = []; try { turmasOf = esc.listarTurmas(emp(req)).filter(t => t.ativo && t.oficial); } catch { /* sem turmas */ }
  const dowByIso = {}; (g.payload.dias || []).forEach(d => { dowByIso[d.iso] = d.dow; });
  // needed[loja][dow][funcao] = soma dos mínimos das turmas oficiais ativas nesse dia-da-semana
  const needed = {};
  for (const t of turmasOf) {
    const td = Array.isArray(t.dias) ? t.dias : []; const mf = t.min_func || {};
    for (let dw = 0; dw < 7; dw++) { if (!td[dw]) continue;
      for (const f of Object.keys(mf)) { if (f === 'Estágio' || !(mf[f] > 0)) continue;
        const L = needed[t.loja_id] = needed[t.loja_id] || {}; const D = L[dw] = L[dw] || {}; D[f] = (D[f] || 0) + mf[f]; } }
  }
  // funções que a pessoa COBRE naquele dia (p/ contar quem está trabalhando por função)
  const cobreFunc = (c, d) => { const fs = []; if (c.funcao) fs.push(c.funcao);
    if (c.tambemCaixa) fs.push('Caixa'); if (c.tambemOnline) fs.push('Online');
    if (c.volante && d.cobreFuncao) fs.push(d.cobreFuncao); return fs; };
  // working[iso][loja][funcao] = quantos trabalham por função
  const working = {};
  for (const c of cel) for (const d of (c.dias || [])) { if (!TRABV.has(d.t) || !d.loja) continue;
    const I = working[d.iso] = working[d.iso] || {}; const L = I[d.loja] = I[d.loja] || {};
    for (const f of cobreFunc(c, d)) L[f] = (L[f] || 0) + 1; }
  // marca só o número de folgas = o que FALTA pra bater o mínimo (não todas as folgas da função)
  const falta = {};
  for (const c of cel) {
    if (c.volante || c.estagiario || !c.funcao || !c.lojaBase) continue;
    for (const d of (c.dias || [])) {
      if (d.t !== 'folga' || d.cobertoPor || d.motoTaxi != null) continue;
      const dw = dowByIso[d.iso]; if (dw == null) continue;
      const need = (needed[c.lojaBase] && needed[c.lojaBase][dw] && needed[c.lojaBase][dw][c.funcao]) || 0;
      if (!need) continue; // função não exigida nesse dia/loja → folga normal
      const k = d.iso + '|' + c.lojaBase + '|' + c.funcao;
      if (!(k in falta)) { const have = (working[d.iso] && working[d.iso][c.lojaBase] && working[d.iso][c.lojaBase][c.funcao]) || 0; falta[k] = Math.max(0, need - have); }
      if (falta[k] > 0) { d.semSubstituto = true; falta[k]--; }
    }
  }
  return { temGrade: true, gerado_em: g.gerado_em, ...g.payload, cel };
}));
router.get('/alertas', (req, res) => ok(res, () => { const a = alvo(req); return al.alertas(emp(req), a.cidade, a.ano, a.mes); }));
router.put('/grade/ajuste', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const a = alvo(req); return gen.ajusteManual(emp(req), a.cidade, a.ano, a.mes, req.body);
}));
router.post('/sugerir-correcao', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const a = alvo(req); return gen.sugerirCorrecao(emp(req), a.cidade, a.ano, a.mes, { iso: req.body.iso, lojaId: req.body.lojaId, funcao: req.body.funcao || null });
}));
router.get('/previsao-ferias', (req, res) => ok(res, () => al.previsaoFerias(emp(req), req.query.cidade, Number(req.query.ano))));

// coberturas do dia (anotação livre: moto-taxi etc.)
router.get('/coberturas', (req, res) => ok(res, () => { const a = alvo(req); return { coberturas: esc.coberturas(emp(req), a.cidade, a.ano, a.mes) }; }));
router.put('/coberturas', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.setCobertura(emp(req), { ...req.body, usuario: req.usuario })));

// Importar FOLGAS já liberadas (planilha xlsx) e TRAVAR na grade. preview=1 só mostra o casamento dos nomes;
// sem preview, aplica as folgas como células manuais (o gerador respeita no 5x2). Datas Jan = ano+1.
router.post('/importar-folgas', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const imp = require('../lib/escalaFolgasImport');
  const b = req.body || {};
  const cidade = b.cidade; const anoBaseDez = Number(b.anoBaseDez) || new Date().getFullYear();
  if (!cidade) throw new Error('Informe a cidade.');
  if (!b.arquivo) throw new Error('Envie a planilha (.xlsx).');
  const buffer = Buffer.from(String(b.arquivo).replace(/^data:[^,]+,/, ''), 'base64');
  const r = imp.parse(emp(req), buffer, { anoBaseDez, cidade, resolucoes: b.resolucoes });
  if (b.preview) return { preview: true, cidade, aba: r.aba, total: r.folgas.length, pessoas: r.pessoasCasadas.length, pessoasCasadas: r.pessoasCasadas, naoCasou: r.naoCasou, ambiguos: r.ambiguos };
  const porMes = {}; // "ano-mes" → { colaborador_id: Set(iso) }
  for (const f of r.folgas) { const [ano, mes] = f.iso.split('-'); const k = ano + '-' + mes; (porMes[k] = porMes[k] || {}); (porMes[k][f.colaborador_id] = porMes[k][f.colaborador_id] || new Set()).add(f.iso); }
  let aplicadas = 0; const meses = [];
  for (const k of Object.keys(porMes)) { const [ano, mes] = k.split('-').map(Number); const r2 = gen.importarFolgas(emp(req), cidade, ano, mes, porMes[k]); aplicadas += r2.aplicadas; meses.push({ ano, mes, aplicadas: r2.aplicadas, pessoas: r2.pessoas }); }
  return { ok: true, cidade, aplicadas, meses, naoCasou: r.naoCasou, ambiguos: r.ambiguos };
}));

// Importar HORÁRIO SEMANAL FIXO (planilha xlsx) como BASE nas pessoas. preview=1 só mostra o casamento;
// sem preview, grava horario_semana (+ volante/estagiário quando a planilha indicar). resolucoes: escolha dos xará.
router.post('/importar-horarios', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const imp = require('../lib/escalaHorarioImport');
  const b = req.body || {};
  if (!b.arquivo) throw new Error('Envie a planilha (.xlsx).');
  const buffer = Buffer.from(String(b.arquivo).replace(/^data:[^,]+,/, ''), 'base64');
  const r = imp.parse(emp(req), buffer, { resolucoes: b.resolucoes });
  if (b.preview) return { preview: true, abas: r.abas, puladas: r.puladas, total: r.casados.length, casados: r.casados, naoCasou: r.naoCasou, ambiguos: r.ambiguos };
  const casados = Array.isArray(b.casados) && b.casados.length ? b.casados : r.casados; // o front pode reenviar a lista revisada
  // AUTORITATIVO: a planilha manda — zera a escala das lojas dela e reconstrói turmas (tira resíduo antigo).
  const ap = imp.aplicar(emp(req), casados, { autoritativo: true });
  let turmas = 0;
  try {
    const { semearTurmas } = require('../lib/escalaSeedHorario');
    // Esplanada usa turmas POR HORÁRIO (Joe 2026-12-14): uma turma por faixa real, não só Abertura/Fechamento.
    const db = require('../db/connection');
    const ESP = require('../lib/escalaEsplanada').CIDADE;
    const lojasCob = [...new Set((casados || []).map(c => c.loja).filter(Boolean))];
    const cidades = lojasCob.length ? [...new Set(lojasCob.map(l => { const r = db.prepare('SELECT cidade FROM lojas WHERE id=?').get(l); return r && r.cidade; }).filter(Boolean))] : [];
    const porHorario = cidades.length > 0 && cidades.every(c => c === ESP);
    turmas = (semearTurmas(emp(req), casados, { autoritativo: true, porHorario }) || {}).criadas || 0;
  } catch (e) { /* turmas: segue */ }
  return { ok: true, aplicadas: ap.aplicadas, turmas, naoCasou: r.naoCasou, ambiguos: r.ambiguos };
}));

// RECONSTRUIR PELA PLANILHA EMBUTIDA (sem upload). Joe 2026-12-09: o seed de boot estava frágil (dependia
// de flag/timing do container e o erro ficava engolido no log). Este botão roda o MESMO seed na hora,
// força (apaga o flag), limpa a grade SALVA das cidades afetadas (a grade é um retrato — não muda sozinha)
// e, se vier cidade/ano/mês, já regenera. Retorna o diagnóstico (casou/não casou) pra ficar visível.
// v2.0: endpoint equivalente POST /escala/resemear que roda o job do .xlsx versionado e invalida esc_grade.
router.post('/resemear', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const db = require('../db/connection');
  const seed = require('../lib/escalaSeedHorario');
  const E = emp(req);
  db.prepare('DELETE FROM configuracoes WHERE empresa_id=? AND chave=?').run(E, seed.FLAG); // força re-rodar
  const r = seed.semearSePreciso(E);                                                        // reconstrói esc_pessoa + esc_turma (autoritativo)
  const a = alvo(req); let gradesLimpas = 0, regerou = false;
  // a grade é um RETRATO salvo: invalida as da cidade vista (todos os meses) pra regenerar com os dados novos.
  if (a.cidade) { try { gradesLimpas = db.prepare('DELETE FROM esc_grade WHERE empresa_id=? AND cidade=?').run(E, a.cidade).changes; } catch { /* grade: segue */ } }
  if (a.cidade && a.ano && a.mes) { try { gen.gerar(E, a.cidade, a.ano, a.mes, { manterManuais: true }); regerou = true; } catch { /* regera: segue */ } }
  return { ok: !r.erro, ...r, gradesLimpas, regerou };
}));

// RODÍZIO DE DOMINGO (automático). Semeia UMA vez pela planilha; depois o gerador escala os domingos sozinho.
// GET → estado atual do rodízio da cidade. POST preview=1 → casamento dos nomes; sem preview → grava.
router.get('/domingos', (req, res) => ok(res, () => {
  const dom = require('../lib/escalaDomingos');
  if (!req.query.cidade) throw new Error('Informe a cidade.');
  return dom.estado(emp(req), req.query.cidade);
}));
router.post('/domingos/semear', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const dom = require('../lib/escalaDomingos');
  const b = req.body || {};
  if (!b.cidade) throw new Error('Informe a cidade.');
  if (!b.arquivo) throw new Error('Envie a planilha (.xlsx).');
  const buffer = Buffer.from(String(b.arquivo).replace(/^data:[^,]+,/, ''), 'base64');
  return dom.semear(emp(req), b.cidade, buffer, { resolucoes: b.resolucoes, aplicar: !b.preview });
}));

module.exports = router;

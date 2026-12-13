// escalaRioReal.js — cadastro de ESCALA de Rio Real (loja nova). Joe 2026-12-12 passou as funções
// (balcão/caixa/volante/aux.loja/entregador/perfumista). Semeia funcao_escala (+volante) casando por
// nome com os colaboradores de Rio Real, UMA vez (guardado por flag), sem apagar o que já estiver lá.
// v2.0 (Postgres): UPDATE esc_pessoa SET funcao_escala/volante WHERE colaborador_id IN (…cidade Rio Real…).
const db = require('../db/connection');
const esc = require('./escalaTrabalho');
const { casar } = require('./escalaFolgasImport');

const CIDADE = 'Rio Real-BA';
const LOJA_RR = 'loja-rioreal';
const FLAG = 'escala_riorreal_funcoes_v2'; // v2: UPSERT (v1 marcou a flag sem gravar — UPDATE 0 linhas)

// nome (como o Joe falou) → [funcao_escala, volante, estagiario]
const FUNCOES = [
  ['Davi', 'Balcão', 0, 0], ['Jossiane', 'Balcão', 0, 0], ['Caroline', 'Balcão', 0, 0], ['Mileide', 'Balcão', 0, 0],
  ['Izabelle', 'Balcão', 0, 0], ['Aline', 'Balcão', 0, 0], ['Kayky', 'Balcão', 0, 0], ['Pricila', 'Balcão', 0, 0],
  ['Marilene', 'Caixa', 0, 0], ['Rose Maria', 'Caixa', 0, 0], ['Daniele da Costa', 'Caixa', 0, 0],
  ['Jacieli', 'Balcão', 1, 0], ['Gustavo', 'Balcão', 1, 0],      // volantes (flexíveis)
  ['Dariana', 'Perfumaria', 0, 0],                               // faltava no cadastro (Perfumista)
  ['Alexandre Santos', 'Operador Loja', 0, 0],                   // aux. loja (Alexandre p/ fugir do alias de Entre Rios)
  ['Adelson Rocha', 'Entregador', 0, 0], ['Rui', 'Entregador', 0, 0],
  ['Luzinete', 'Perfumaria', 0, 0], ['Michelle', 'Perfumaria', 0, 0],
  ['Maria Eduarda', '', 0, 1],                                   // estagiária (faltava no cadastro) — mão-extra
];

// HORÁRIO de semana por pessoa (Joe 2026-12-12, prints do Pulsy). São 3 turnos fixos + estágio.
// A loja opera 07:00–21:00. Domingo = rodízio 08:00-12:00 (esc_feriado_vaga); sábado = gerente lança.
const H_ABERTURA = '07:00-11:00 / 13:00-17:00';
const H_INTERMED = '08:00-12:00 / 14:00-18:00';
const H_FECHAMENTO = '09:00-13:00 / 17:00-21:00';
const HORARIOS = [
  ['Davi', H_FECHAMENTO], ['Jossiane', H_ABERTURA], ['Caroline', H_FECHAMENTO], ['Mileide', H_FECHAMENTO],
  ['Izabelle', H_ABERTURA], ['Aline', H_FECHAMENTO], ['Kayky', H_ABERTURA], ['Pricila', H_INTERMED],
  ['Marilene', H_FECHAMENTO], ['Rose Maria', H_FECHAMENTO], ['Daniele da Costa', H_ABERTURA],
  ['Jacieli', H_ABERTURA], ['Gustavo', H_ABERTURA], ['Dariana', H_ABERTURA],
  ['Alexandre Santos', H_INTERMED], ['Adelson Rocha', H_FECHAMENTO], ['Rui', H_ABERTURA],
  ['Luzinete', H_FECHAMENTO], ['Michelle', H_ABERTURA], ['Maria Eduarda', '15:00-20:00'], // Maria Eduarda = estagiária
];

// casa em 2 passadas: 1º no quadro de Rio Real (nomes curtos, seguro); 2º no quadro GERAL só se ÚNICO
// (pega quem o ERP marcou noutra loja — ex.: Adelson/Daniele no escritório — e o UPSERT re-marca pra Rio Real).
function colabsTodos(empresaId) {
  try { return db.prepare('SELECT id, nome FROM colaboradores WHERE empresa_id=?').all(empresaId).map(c => ({ id: c.id, nome: c.nome })); }
  catch { return db.prepare('SELECT id, nome FROM colaboradores').all().map(c => ({ id: c.id, nome: c.nome })); }
}
function matchRR(nome, colabsCidade, colabsAll) {
  let r = casar(nome, colabsCidade, { estrito: true });
  if (r && !r.ambiguo) return r;
  const r2 = casar(nome, colabsAll, { estrito: true });
  if (r2 && !r2.ambiguo) return r2;
  return r; // devolve o 1º resultado (null/ambíguo) p/ o log de naoCasou
}

// garante a coluna esc_turma.oficial (migração 468) — proteção caso o INSERT com `oficial` fosse falhar no prod.
function garantirColunaOficial() {
  try {
    const cols = db.prepare('PRAGMA table_info(esc_turma)').all().map(c => c.name);
    if (!cols.includes('oficial')) db.exec('ALTER TABLE esc_turma ADD COLUMN oficial INTEGER DEFAULT 0');
  } catch { /* tabela ainda não existe: migração cria */ }
}
function marcarFlag(empresaId, chave) {
  db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor')
    .run(empresaId, chave, new Date().toISOString().slice(0, 10));
}

function semearFuncoes(empresaId, { aplicar } = {}) {
  const colabs = esc.listarPessoas(empresaId, CIDADE).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const todos = colabsTodos(empresaId);
  const naoCasou = [], muda = [];
  for (const [nome, func, vol, estag] of FUNCOES) {
    const r = matchRR(nome, colabs, todos);
    if (!r || r.ambiguo) { naoCasou.push(nome + (r && r.ambiguo ? ' (ambíguo)' : '')); continue; }
    muda.push({ id: String(r.id), nome, func, vol, estag: estag || 0 });
  }
  if (!aplicar) return { preview: true, muda: muda.length, naoCasou };
  // UPSERT (não UPDATE): Rio Real é loja nova → as pessoas ainda NÃO têm linha em esc_pessoa, então um
  // UPDATE puro não afetava nada (funcao_escala/volante ficavam nulos e turmas/gerador não achavam função).
  const upd = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, funcao_escala, volante, estagiario, atualizado_em)
    VALUES (?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET funcao_escala=excluded.funcao_escala, volante=excluded.volante, estagiario=excluded.estagiario, atualizado_em=datetime('now')`);
  const tx = db.transaction(() => { for (const m of muda) upd.run(m.id, empresaId, LOJA_RR, m.func, m.vol, m.estag); });
  tx();
  return { ok: true, muda: muda.length, naoCasou };
}

// HORÁRIOS por pessoa (semana) — UPSERT em esc_pessoa.horario_semana, casando por nome (Rio Real).
// Cria a linha se ainda não existir (ex.: Maria Eduarda, que só entrou pelos horários). v2.0: idem no seed.
const FLAG_HORARIOS = 'escala_horarios_riorreal_v1';
function semearHorarios(empresaId, { aplicar } = {}) {
  const colabs = esc.listarPessoas(empresaId, CIDADE).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const todos = colabsTodos(empresaId);
  const naoCasou = [], muda = [];
  for (const [nome, hor] of HORARIOS) {
    const r = matchRR(nome, colabs, todos);
    if (!r || r.ambiguo) { naoCasou.push(nome + (r && r.ambiguo ? ' (ambíguo)' : '')); continue; }
    muda.push({ id: String(r.id), hor });
  }
  if (!aplicar) return { preview: true, muda: muda.length, naoCasou };
  const upd = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, horario_semana, atualizado_em)
    VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET horario_semana=excluded.horario_semana, atualizado_em=datetime('now')`);
  const tx = db.transaction(() => { for (const m of muda) upd.run(m.id, empresaId, LOJA_RR, m.hor); });
  tx();
  return { ok: true, muda: muda.length, naoCasou };
}

function semearHorariosSePreciso(empresaId) {
  try {
    if (!esc.listarPessoas(empresaId, CIDADE).length) return { pulou: 'sem-colaboradores' };
    // AUTO-CURA: re-semeia a menos que a sentinela (Maria Eduarda já com horário em Rio Real) confirme.
    const pronto = db.prepare(`SELECT 1 FROM esc_pessoa ep JOIN colaboradores c ON c.id=ep.colaborador_id
      WHERE ep.loja_base_id=? AND c.nome LIKE '%MARIA EDUARDA SANTANA%' AND ep.horario_semana IS NOT NULL AND ep.horario_semana<>'' LIMIT 1`).get(LOJA_RR);
    if (pronto) { marcarFlag(empresaId, FLAG_HORARIOS); return { pulou: 'ja-correto' }; }
    const r = semearHorarios(empresaId, { aplicar: true });
    marcarFlag(empresaId, FLAG_HORARIOS);
    console.log(`✅ escala: horários (c/ intervalo) de Rio Real semeados — ${r.muda} pessoa(s).`);
    if ((r.naoCasou || []).length) console.log('   ⚠️ horário não casou:', r.naoCasou.join(', '));
    return r;
  } catch (e) { console.error('escala: seed de horários Rio Real falhou —', e.message); return { erro: e.message }; }
}

// sentinela por ESTADO REAL: exige que as funções estejam de fato gravadas (≥18 pessoas de Rio Real com
// função) E que seja a VERSÃO NOVA (Dariana=Perfumaria). Só checar presença de pessoa dava falso-positivo
// quando a flag estava marcada mas as funções estavam zeradas (era o bug). Se não bater, re-semeia.
function versaoNovaJaRodou() {
  const comFunc = db.prepare(`SELECT COUNT(*) n FROM esc_pessoa
    WHERE loja_base_id=? AND funcao_escala IS NOT NULL AND funcao_escala<>''`).get(LOJA_RR).n;
  if (comFunc < 18) return false;
  return !!db.prepare(`SELECT 1 FROM esc_pessoa ep JOIN colaboradores c ON c.id=ep.colaborador_id
    WHERE ep.loja_base_id=? AND c.nome LIKE '%DARIANA%' AND ep.funcao_escala='Perfumaria' LIMIT 1`).get(LOJA_RR);
}

function semearPadraoSePreciso(empresaId) {
  try {
    const temGente = esc.listarPessoas(empresaId, CIDADE).length;
    if (!temGente) return { pulou: 'sem-colaboradores' };
    // AUTO-CURA por ESTADO (não por flag): o seed de funções era travado por flag — no prod a flag estava
    // marcada de um run antigo que NÃO gravou, então pulava sempre e as turmas ficavam sem base. Agora
    // re-semeia a menos que a sentinela confirme que a versão nova já gravou.
    if (versaoNovaJaRodou()) { marcarFlag(empresaId, FLAG); return { pulou: 'ja-correto' }; }
    const r = semearFuncoes(empresaId, { aplicar: true });
    marcarFlag(empresaId, FLAG);
    console.log(`✅ escala: funções de Rio Real semeadas — ${r.muda} colaborador(es).`);
    if ((r.naoCasou || []).length) console.log('   ⚠️ função não casou (ajustar na tela):', r.naoCasou.join(', '));
    return r;
  } catch (e) { console.error('escala: seed de funções Rio Real falhou —', e.message); return { erro: e.message }; }
}

// TURMAS de Rio Real a partir dos HORÁRIOS já cadastrados em prod (Joe 2026-12-12: "você não subiu as
// turmas de Rio Real, já tinha os horários"). Reusa o MESMO derivador de Entre Rios (escalaSeedHorario.
// semearTurmas): monta Abertura/Fechamento por loja pelo envelope manhã/tarde, mínimo OPERACIONAL por
// função = floor(pool×5/7). Padrão — Joe ajusta na aba Turmas. Horário só existe em PROD (dev é stale),
// então em dev isto fica em 'sem-horarios' até subir. v2.0: derivar turma do horario_semana no seed.
const FLAG_TURMAS = 'escala_turmas_riorreal_v2'; // v2: envelope real 07–21 (era 22), oficial=1, mínimo travado
// Envelope real das imagens: 3 turnos fixos (Abertura 07-11/13-17, Intermediário 08-12/14-18, Fechamento
// 09-13/17-21) → 2 turmas que cobrem manhã (07–13) e tarde (13–21). Seg–sex (sáb = rodízio; dom = rodízio).
const ENVELOPE_RR = [['Abertura', '07:00', '13:00'], ['Fechamento', '13:00', '21:00']];

// cria 2 turmas OFICIAIS (Abertura/Fechamento) das FUNÇÕES semeadas, com mínimo por função TRAVADO (oficial=1).
function criarTurmasPadraoRR(empresaId, pessoas) {
  const cont = {};
  for (const p of pessoas) { if (p.estagiario || p.volante) continue; const f = p.funcao_escala; if (f) cont[f] = (cont[f] || 0) + 1; }
  const min = {}; for (const f of Object.keys(cont)) min[f] = Math.max(1, Math.floor(cont[f] * 5 / 7)); // mínimo OPERACIONAL (desconta folga)
  if (!Object.keys(min).length) return { criadas: 0, resumo: [] };
  const minJ = JSON.stringify(min), dias = '[1,1,1,1,1,0,0]'; // seg–sex (sábado e domingo têm rodízio próprio)
  // oficial=1 → o gerador GARANTE o mínimo por função na faixa (trava), peso faltaTurmaOficial=95.
  const ins = db.prepare('INSERT INTO esc_turma (empresa_id, loja_id, nome, inicio, fim, dias_json, min_func_json, oficial, ordem, ativo) VALUES (?,?,?,?,?,?,?,1,?,1)');
  const tx = db.transaction(() => { ENVELOPE_RR.forEach(([nome, ini, fim], i) => ins.run(empresaId, LOJA_RR, nome, ini, fim, dias, minJ, i)); });
  tx();
  return { criadas: 2, resumo: ENVELOPE_RR.map(([n, i, f]) => `${n} ${i}-${f} 🔒 ${minJ}`) };
}

function semearTurmasRioRealSePreciso(empresaId) {
  try {
    garantirColunaOficial();
    // AUTO-CURA (não depende de flag): só pula se o estado JÁ está certo — Fechamento 13:00-21:00 e oficial=1.
    // Assim conserta o estado antigo (22:00/Normal) mesmo que a flag tenha sido marcada por um run anterior.
    const certo = db.prepare("SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id=? AND nome='Fechamento' AND fim='21:00' AND oficial=1").get(empresaId, LOJA_RR);
    if (certo) { marcarFlag(empresaId, FLAG_TURMAS); return { pulou: 'ja-correto' }; }
    const pessoas = esc.listarPessoas(empresaId, CIDADE).filter(p => p.ativo !== false && !p.volante);
    if (!pessoas.length) return { pulou: 'sem-colaboradores' };
    // re-semeia: apaga as turmas antigas de Rio Real (v1 subiu com envelope 22h e sem oficial) e recria certas.
    db.prepare('DELETE FROM esc_turma WHERE empresa_id=? AND loja_id=?').run(empresaId, LOJA_RR);
    const r = criarTurmasPadraoRR(empresaId, pessoas);
    marcarFlag(empresaId, FLAG_TURMAS);
    console.log(`✅ escala: turmas OFICIAIS de Rio Real semeadas — ${r.criadas} turma(s), mínimo por função travado.`);
    if ((r.resumo || []).length) console.log('   ', r.resumo.join(' | '));
    return { ok: true, criadas: r.criadas, resumo: r.resumo };
  } catch (e) { console.error('escala: seed de turmas Rio Real falhou —', e.message); return { erro: e.message }; }
}

// ---- SÁBADO: rodízio pelo SISTEMA (2 turnos alternando) — Joe 2026-12-12 --------------------------
// "não vamos deixar o gerente informar, vamos botar o sistema pra fazer o rodízio entre turnos."
// Sábado abre em 2 turnos: Manhã 07:00-13:00 e Tarde 13:00-20:00. A equipe alterna de turno a cada sábado
// (Grupo A e Grupo B trocam). Modelado como as outras cidades (esc_sabado_vaga + âncora de ciclo de 4 sem),
// gerado do split A/B (12/12: A=manhã, B=tarde). v2.0 (Postgres): esc_domingo_cfg (âncora) + esc_sabado_vaga.
const FLAG_SABADO = 'escala_sabado_riorreal_v1';
const SAB_MANHA = '07:00-13:00', SAB_TARDE = '13:00-20:00';
const SAB_GRUPO_A = ['Alexandre Santos', 'Daniele da Costa', 'Dariana', 'Jacieli', 'Jossiane', 'Kayky', 'Izabelle', 'Michelle', 'Mileide', 'Rui'];
const SAB_GRUPO_B = ['Adelson Rocha', 'Aline', 'Caroline', 'Davi', 'Gustavo', 'Luzinete', 'Marilene', 'Pricila', 'Rose Maria'];
const SEM_A_MANHA = new Set([1, 3]); // Grupo A: manhã nas semanas 1 e 3 (12/12=sem3=manhã); Grupo B o oposto.
function funcDe(nome) { const f = FUNCOES.find(x => x[0] === nome); return f ? (f[1] || 'Estágio') : 'Atendente'; }

function semearSabadoRioReal(empresaId, { aplicar } = {}) {
  const colabs = esc.listarPessoas(empresaId, CIDADE).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const todos = colabsTodos(empresaId);
  const naoCasou = [], linhas = [];
  let ordem = 0;
  const add = (nome, horManha, horTarde, gA) => {
    const r = matchRR(nome, colabs, todos);
    if (!r || r.ambiguo) { naoCasou.push(nome + (r && r.ambiguo ? ' (ambíguo)' : '')); return; }
    ordem++;
    const vaga = funcDe(nome);
    for (const s of [1, 2, 3, 4]) {
      const manha = gA == null ? true : (gA ? SEM_A_MANHA.has(s) : !SEM_A_MANHA.has(s));
      linhas.push({ vaga, ordem, ciclo_semana: s, colaborador_id: String(r.id), horario: manha ? horManha : horTarde });
    }
  };
  for (const n of SAB_GRUPO_A) add(n, SAB_MANHA, SAB_TARDE, true);
  for (const n of SAB_GRUPO_B) add(n, SAB_MANHA, SAB_TARDE, false);
  add('Maria Eduarda', '08:00-13:00', '08:00-13:00', null); // estagiária: sempre manhã
  if (!aplicar) return { preview: true, linhas: linhas.length, naoCasou };
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, CIDADE);
    const ins = db.prepare(`INSERT INTO esc_sabado_vaga (empresa_id,cidade,loja_id,vaga,ordem,ciclo_semana,colaborador_id,horario)
      VALUES (?,?,?,?,?,?,?,?)`);
    for (const l of linhas) ins.run(empresaId, CIDADE, LOJA_RR, l.vaga, l.ordem, l.ciclo_semana, l.colaborador_id, l.horario);
  });
  tx();
  return { ok: true, linhas: linhas.length, naoCasou };
}

// garante a âncora do ciclo de 4 semanas p/ Rio Real (o sábado precisa dela). 05/12/2026 = semana 2.
function garantirAncoraRR(empresaId) {
  const dom = require('./escalaDomingos');
  if (dom.getCfg(empresaId, CIDADE)) return;
  db.prepare(`INSERT INTO esc_domingo_cfg (empresa_id,cidade,data_ancora,semana_ancora,ciclo_len,atualizado_em)
    VALUES (?,?,?,?,?,datetime('now'))`).run(empresaId, CIDADE, '2026-12-05', 2, 4);
}

function semearSabadoRioRealSePreciso(empresaId) {
  try {
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_sabado_vaga'").get()) return { pulou: 'sem-schema' };
    if (db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_SABADO)) return { pulou: 'ja-feito' };
    if (!esc.listarPessoas(empresaId, CIDADE).length) return { pulou: 'sem-colaboradores' };
    garantirAncoraRR(empresaId);
    const r = semearSabadoRioReal(empresaId, { aplicar: true });
    db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor')
      .run(empresaId, FLAG_SABADO, new Date().toISOString().slice(0, 10));
    console.log(`✅ escala: rodízio de sábado de Rio Real semeado — ${r.linhas} linha(s) (2 turnos alternando, sistema faz).`);
    if ((r.naoCasou || []).length) console.log('   ⚠️ sábado não casou:', r.naoCasou.join(', '));
    return r;
  } catch (e) { console.error('escala: seed de sábado Rio Real falhou —', e.message); return { erro: e.message }; }
}

module.exports = {
  semearFuncoes, semearPadraoSePreciso, semearHorariosSePreciso, semearTurmasRioRealSePreciso,
  semearSabadoRioRealSePreciso, FUNCOES, HORARIOS, CIDADE,
};

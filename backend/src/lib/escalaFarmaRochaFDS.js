// escalaFarmaRochaFDS.js — RODÍZIO de FIM DE SEMANA + FERIADO da Farma Rocha (Inhambupe).
// Joe 2026-12-12: travar sábado/domingo/feriado EXATAMENTE como o PDF oficial do Pulsy (escala real).
// Modelo igual às outras cidades: esc_domingo_vaga (ciclo 4 sem) + esc_sabado_vaga (horário na linha) +
// esc_feriado_vaga; âncora em esc_domingo_cfg. Âncora 06/12/2026 = semana 1 do ciclo:
//   domingos 06/13/20/27 → sem 1/2/3/4 ; sábados 05/12/19/26 → sem 1/2/3/4 (semanasEntre arredonda ~1 dia).
// v2.0 (Postgres): mesmas 3 tabelas; seed idempotente a partir destes arrays.
const db = require('../db/connection');
const esc = require('./escalaTrabalho');
const { casar } = require('./escalaFolgasImport');

const CIDADE = 'Inhambupe-BA', LOJA = 'loja-farmarocha';
const ANCORA = '2026-12-06', SEM_ANCORA = 1, CICLO = 4;
const FLAG = 'escala_fds_farmarocha_v1';

// ───────── DOMINGO ───────── vaga → horário (p/ HORARIO_VAGA do escalaDomingos). semana → {vaga:[nomes]}
const DOM_HOR = {
  'Turno 1': '08:00-11:00 / 14:00-21:00', 'Turno 2': '08:00-14:00 / 17:00-21:00',
  'Turno 3': '08:00-13:00 / 16:00-21:00', 'Entrega': '08:00-12:00 / 17:00-21:00',
  'Caixa': '08:00-10:00 / 14:00-21:00', 'Estágio 1': '10:00-15:00', 'Estágio 2': '16:00-21:00',
};
const DOMINGO = {
  1: { 'Turno 1': ['Douglas', 'Marli'], 'Turno 2': ['Agnaldo', 'Ana Grasiele', 'Ane Clesiane', 'Randal'], 'Entrega': ['Jose Carlos'], 'Caixa': ['Emilly'], 'Estágio 1': ['Yasmin'], 'Estágio 2': ['Cleyton', 'Livia'] },
  2: { 'Turno 1': ['Alana', 'Fernando'], 'Turno 2': ['Alitiane', 'Angela', 'Telma'], 'Turno 3': ['Mikaelly'], 'Entrega': ['Thierrysmar'], 'Caixa': ['Maria Luiza'], 'Estágio 1': ['Francely', 'Juan Bruno'], 'Estágio 2': ['Bianca', 'Gabriela Prata'] },
  3: { 'Turno 1': ['Edmar', 'Joscivania', 'Vinicius'], 'Turno 2': ['Auzenilda', 'Kaio', 'Thaina'], 'Turno 3': ['Tais'], 'Entrega': ['Jose Carlos'], 'Caixa': ['Arthur'], 'Estágio 1': ['Yasmin'], 'Estágio 2': ['Cleyton', 'Livia'] },
  4: { 'Turno 1': ['Agnaldo', 'Ana Grasiele', 'Ane Clesiane'], 'Turno 2': ['Douglas', 'Marli', 'Randal'], 'Caixa': ['Emilly'], 'Entrega': ['Thierrysmar'], 'Estágio 1': ['Francely'], 'Estágio 2': ['Bianca', 'Gabriela Prata'] },
};

// ───────── SÁBADO ───────── grupos A/B trocam manhã/tarde; Randal sempre manhã. Estagiários têm rodízio próprio.
const SAB_MANHA = '07:00-14:30', SAB_TARDE = '14:30-22:00';
const GRUPO_A = ['Alana', 'Ana Grasiele', 'Auzenilda', 'Douglas', 'Edmar', 'Emilly', 'Fernando', 'Gabriel Cruz', 'Jose Carlos', 'Kaio', 'Marli', 'Mikaelly'];
const GRUPO_B = ['Agnaldo', 'Alitiane', 'Ane Clesiane', 'Angela', 'Arthur', 'Guilherme', 'Joscivania', 'Maria Luiza', 'Tais', 'Telma', 'Thaina', 'Thierrysmar', 'Vinicius'];
// estágios do sábado por semana: [horario, [nomes]]
const SAB_EST = {
  2: [['07:00-12:00', ['Cleyton']], ['08:00-13:00', ['Livia']], ['13:00-18:00', ['Francely', 'Gabriela Prata']], ['17:00-22:00', ['Bianca', 'Yasmin']]],   // 12/12
  3: [['07:00-12:00', ['Yasmin']], ['08:00-13:00', ['Bianca']], ['13:00-18:00', ['Cleyton', 'Livia']], ['17:00-22:00', ['Francely', 'Gabriela Prata']]],   // 19/12
  4: [['07:00-12:00', ['Francely']], ['08:00-13:00', ['Gabriela Prata']], ['13:00-18:00', ['Bianca', 'Yasmin']], ['17:00-22:00', ['Cleyton', 'Livia']]],   // 26/12
};
SAB_EST[1] = SAB_EST[3];   // 05/12 (semana 1) ≈ 19/12 (semana B) — 05/12 é passado; futuro (19,26) é exato.
// A em manhã nas semanas {2,4}; B em manhã nas {1,3}.
const A_MANHA = new Set([2, 4]);
function sabadoLinhas(sem) {
  const aManha = A_MANHA.has(sem);
  const manha = [...(aManha ? GRUPO_A : GRUPO_B), 'Randal'];
  const tarde = aManha ? GRUPO_B : GRUPO_A;
  const linhas = [];
  for (const n of manha) linhas.push(['Turno 1', SAB_MANHA, n]);
  for (const n of tarde) linhas.push(['Turno 2', SAB_TARDE, n]);
  linhas.push(['Farmacêutico', '08:00-12:00', 'Evanete']);
  linhas.push(['Limpeza', '07:00-11:00', 'Raimunda']);
  for (const [hor, nomes] of SAB_EST[sem]) for (const n of nomes) linhas.push(['Estágio', hor, n]);
  return linhas;
}

// ───────── FERIADO 25/12/2026 ───────── [vaga, horario, [nomes]]
const FERIADO_DATA = '2026-12-25';
const FERIADO = [
  ['Turno 1', '08:00-14:30', ['Alana', 'Emilly', 'Fernando', 'Maria Luiza', 'Telma', 'Thaina']],
  ['Turno 2', '14:30-21:00', ['Auzenilda', 'Edmar', 'Gabriel Cruz', 'Marli', 'Tais', 'Vinicius']],
  ['Entregador', '08:00-12:00 / 17:00-21:00', ['Jose Carlos']],
  ['Limpeza', '08:00-11:00', ['Raimunda']],
  ['Estágio 1', '08:00-13:00', ['Cleyton']],
  ['Estágio 2', '16:00-21:00', ['Livia', 'Yasmin']],
];

function matchFR(nome, colabs) { const r = casar(nome, colabs, { estrito: true }); return r && !r.ambiguo ? r : null; }

function semear(empresaId, { aplicar } = {}) {
  const colabs = esc.listarPessoas(empresaId, CIDADE).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const naoCasou = new Set();
  const id = nome => { const r = matchFR(nome, colabs); if (!r) { naoCasou.add(nome); return null; } return String(r.id); };

  const domVagas = [], sabVagas = [], ferVagas = [];
  // DOMINGO
  for (const sem of [1, 2, 3, 4]) {
    let ordem = 0;
    for (const vaga of Object.keys(DOMINGO[sem])) for (const nome of DOMINGO[sem][vaga]) {
      const cid = id(nome); ordem++; if (cid) domVagas.push({ vaga, ordem, ciclo_semana: sem, colaborador_id: cid });
    }
  }
  // SÁBADO
  for (const sem of [1, 2, 3, 4]) {
    let ordem = 0;
    for (const [vaga, hor, nome] of sabadoLinhas(sem)) { const cid = id(nome); ordem++; if (cid) sabVagas.push({ loja_id: LOJA, vaga, ordem, ciclo_semana: sem, colaborador_id: cid, horario: hor }); }
  }
  // FERIADO
  let fo = 0;
  for (const [vaga, hor, nomes] of FERIADO) for (const nome of nomes) { const cid = id(nome); fo++; if (cid) ferVagas.push({ vaga, ordem: fo, colaborador_id: cid, horario: hor }); }

  if (!aplicar) return { preview: true, dom: domVagas.length, sab: sabVagas.length, fer: ferVagas.length, naoCasou: [...naoCasou] };

  const tx = db.transaction(() => {
    // âncora do ciclo
    db.prepare(`INSERT INTO esc_domingo_cfg (empresa_id,cidade,data_ancora,semana_ancora,ciclo_len,atualizado_em)
      VALUES (?,?,?,?,?,datetime('now'))
      ON CONFLICT(empresa_id,cidade) DO UPDATE SET data_ancora=excluded.data_ancora, semana_ancora=excluded.semana_ancora, ciclo_len=excluded.ciclo_len, atualizado_em=datetime('now')`)
      .run(empresaId, CIDADE, ANCORA, SEM_ANCORA, CICLO);
    // loja abre domingo
    const l = esc.listarLojas(empresaId, CIDADE).find(x => x.loja_id === LOJA);
    if (l && !(l.config && l.config.abre && l.config.abre[6])) { const cfg = { ...l.config, abre: [...((l.config && l.config.abre) || [1, 1, 1, 1, 1, 1, 0])] }; cfg.abre[6] = 1; esc.salvarLoja(empresaId, LOJA, cfg); }
    // DOMINGO
    db.prepare('DELETE FROM esc_domingo_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, CIDADE);
    const insD = db.prepare('INSERT INTO esc_domingo_vaga (empresa_id,cidade,vaga,ordem,ciclo_semana,colaborador_id,loja_id) VALUES (?,?,?,?,?,?,?)');
    for (const v of domVagas) insD.run(empresaId, CIDADE, v.vaga, v.ordem, v.ciclo_semana, v.colaborador_id, LOJA);
    // SÁBADO
    db.prepare('DELETE FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, CIDADE);
    const insS = db.prepare('INSERT INTO esc_sabado_vaga (empresa_id,cidade,loja_id,vaga,ordem,ciclo_semana,colaborador_id,horario) VALUES (?,?,?,?,?,?,?,?)');
    for (const v of sabVagas) insS.run(empresaId, CIDADE, v.loja_id, v.vaga, v.ordem, v.ciclo_semana, v.colaborador_id, v.horario);
    // FERIADO (registra o dia + vagas fixas)
    let fid = db.prepare('SELECT id FROM esc_feriado WHERE empresa_id=? AND data=? AND (cidade=? OR cidade IS NULL)').get(empresaId, FERIADO_DATA, CIDADE);
    if (!fid) { const nid = require('crypto').randomUUID(); db.prepare("INSERT INTO esc_feriado (id,empresa_id,data,nome,tipo,cidade,criado_em) VALUES (?,?,?,?,?,?,datetime('now'))").run(nid, empresaId, FERIADO_DATA, 'Natal', 'Feriado', CIDADE); fid = { id: nid }; }
    db.prepare("INSERT INTO esc_feriado_loja (feriado_id,loja_id,situacao) VALUES (?,?,'plantao') ON CONFLICT(feriado_id,loja_id) DO UPDATE SET situacao='plantao'").run(fid.id, LOJA);
    db.prepare('DELETE FROM esc_feriado_vaga WHERE empresa_id=? AND cidade=? AND data=?').run(empresaId, CIDADE, FERIADO_DATA);
    const insF = db.prepare('INSERT INTO esc_feriado_vaga (empresa_id,cidade,data,loja_id,vaga,ordem,colaborador_id,horario,tipo) VALUES (?,?,?,?,?,?,?,?,?)');
    for (const v of ferVagas) insF.run(empresaId, CIDADE, FERIADO_DATA, LOJA, v.vaga, v.ordem, v.colaborador_id, v.horario, 'Feriado');
  });
  tx();
  return { ok: true, dom: domVagas.length, sab: sabVagas.length, fer: ferVagas.length, naoCasou: [...naoCasou] };
}

function semearSePreciso(empresaId) {
  try {
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_domingo_vaga'").get()) return { pulou: 'sem-schema' };
    if (!esc.listarPessoas(empresaId, CIDADE).length) return { pulou: 'sem-colaboradores' };
    // auto-cura: se já tem vaga de domingo da FR, respeita (Joe pode ter editado). Senão, semeia.
    const temDom = db.prepare('SELECT COUNT(*) n FROM esc_domingo_vaga WHERE empresa_id=? AND cidade=?').get(empresaId, CIDADE).n;
    if (temDom) return { pulou: 'ja-semeado' };
    const r = semear(empresaId, { aplicar: true });
    db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor').run(empresaId, FLAG, new Date().toISOString().slice(0, 10));
    console.log(`✅ escala: fim de semana Farma Rocha semeado — domingo ${r.dom}, sábado ${r.sab}, feriado ${r.fer} vaga(s).`);
    if (r.naoCasou.length) console.log('   ⚠️ FDS Farma Rocha não casou:', r.naoCasou.join(', '));
    return r;
  } catch (e) { console.error('escala: seed FDS Farma Rocha falhou —', e.message); return { erro: e.message }; }
}

module.exports = { semear, semearSePreciso, DOM_HOR, CIDADE, LOJA, FERIADO_DATA };

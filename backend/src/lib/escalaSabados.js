// escalaSabados.js — RODÍZIO de sábado (Joe 2026-12-12: "sobe considerando o quadro de sábado").
// Igual ao domingo, mas as 3 lojas abrem no sábado — cada pessoa trabalha na SUA loja com o horário da
// sua vaga. Ciclo de 4 semanas; reaproveita a ÂNCORA do domingo (esc_domingo_cfg): o sábado 05/12 cai na
// mesma semana do ciclo que o domingo 06/12 (semanasEntre arredonda ~1 dia → mesma semana).
// v2.0 (Postgres): esc_sabado_vaga (empresa,cidade,loja_id,vaga,ordem,ciclo_semana,colaborador_id,horario).
const db = require('../db/connection');
const esc = require('./escalaTrabalho');
const dom = require('./escalaDomingos');
const { casar } = require('./escalaFolgasImport');

// QUADRO OFICIAL de sábado. Para cada loja, uma lista de vagas; `nomes` = [semana2, semana3, semana4, semana1]
// (colunas 05/12, 12/12, 19/12, 26/12 do PDF). Nome vazio/"-" = ninguém nessa semana.
const SEMANAS = [2, 3, 4, 1];            // semana do ciclo de cada coluna
const SABADO_PADRAO = {
  'Entre Rios-BA': {
    'loja-entrerioss1': [
      ['Atendente', '07:30-13:00', ['Milton', 'Uiana', 'Ailton', 'Uiana']],
      ['Atendente', '07:30-13:00', ['Luselete', 'Geisa', 'Luselete', 'Geisa']],
      ['Atendente', '07:30-13:00', ['Uiana', 'Ailton', 'Geisa', 'Milton']],
      ['Atendente', '08:00-13:00', ['Ailton', 'Uiana', 'Milton', 'Luselete']],
      ['Perfumista', '07:30-13:00', ['Simara', 'Simara', 'Simara', 'Simara']],
      ['Caixa', '07:30-13:00', ['Thifany', 'Edivania', 'Thifany', 'Edivania']],
      ['Estágio', '08:00-13:00', ['Heloisa', 'Heloisa', 'Heloisa', 'Heloisa']],
      ['Caixa', '08:00-14:00', ['Edivania', 'Thifany', 'Edivania', 'Thifany']],
      ['Aux.Loja', '09:00-14:00', ['Nicolas R', 'Nicolas R', 'Nicolas R', 'Nicolas R']],
      ['Atendente', '13:00-19:00', ['Geisa', 'Milton', 'Uiana', 'Ailton']],
      ['Atendente', '13:00-19:00', ['Nicoly', 'Nicoly', 'Nicoly', 'Nicoly']],
      ['Caixa', '14:00-19:00', ['Ayla', 'Ayla', 'Ayla', 'Ayla']],
    ],
    'loja-entrerios2': [
      ['Atendente', '07:00-14:30', ['Alessandra', 'Willian', 'Alessandra', 'Willian']],
      ['Atendente', '07:00-14:30', ['Joel', 'Solange', 'Joel', 'Solange']],
      ['Atendente', '07:00-14:30', ['Thiago', 'Andreia', 'Thiago', 'Andreia']],
      ['Atendente', '07:00-14:30', ['Lurdinha', 'Isaltina', 'Lurdinha', 'Isaltina']],
      ['Atendente', '14:30-22:00', ['Willian', 'Alessandra', 'Willian', 'Alessandra']],
      ['Atendente', '14:30-22:00', ['Solange', 'Joel', 'Solange', 'Joel']],
      ['Atendente', '14:30-22:00', ['Andreia', 'Thiago', 'Andreia', 'Thiago']],
      ['Atendente', '14:30-22:00', ['Isaltina', 'Lurdinha', 'Isaltina', 'Lurdinha']],
      ['Entrada', '09:00-14:00', ['Joao', 'Joao', 'Joao', 'Joao']],
      ['Perfumaria', '08:00-14:00', ['Luciana', 'Liliane', 'Luciana', 'Liliane']],
      ['Perfumaria', '15:00-21:00', ['Liliane', 'Luciana', 'Liliane', 'Luciana']],
      ['Caixa', '07:00-14:30', ['Alexandre', 'Eduarda', 'Alexandre', 'Eduarda']],
      ['Caixa', '14:30-22:00', ['Eduarda', 'Alexandre', 'Eduarda', 'Alexandre']],
      ['Online', '07:00-14:30', ['Juliana', 'Cleidison', 'Juliana', 'Cleidison']],
      ['Online', '07:00-14:30', ['Mario', 'Kauny', 'Mario', 'Kauny']],
      ['Online', '07:00-14:30', ['Irys', 'Irys', 'Irys', 'Irys']],
      ['Online', '14:30-22:00', ['Cleidison', 'Juliana', 'Cleidison', 'Juliana']],
      ['Online', '14:30-22:00', ['Kauny', 'Mario', 'Kauny', 'Mario']],
      ['Estagio-Sup Entrega', '17:00-22:00', ['Evely', 'Evely', 'Evely', 'Evely']],
      ['Estagio-Sup Entrega', '08:00-13:00', ['Marconi', 'Marconi', 'Marconi', 'Marconi']],
      ['Estagio-Sup Entrega', '17:00-22:00', ['Nathiele', 'Nathiele', 'Nathiele', 'Nathiele']],
      ['Entregador', '07:00-14:29', ['Piedade', 'Jonatas', 'Piedade', 'Jonatas']],
      ['Entregador', '07:00-14:30', ['Piedade', 'Jonatas', 'Piedade', 'Jonatas']],
      ['Entregador', '07:00-14:30', ['Matheus', 'Manaia', 'Matheus', 'Manaia']],
      ['Entregador', '14:30-22:00', ['Jonatas', 'Piedade', 'Jonatas', 'Piedade']],
      ['Entregador', '14:30-22:00', ['Manaia', 'Matheus', 'Manaia', 'Matheus']],
      ['Estagio-Entrega', '07:00-13:00', ['Mariana', 'Mariana', 'Mariana', 'Mariana']],
      ['Estagio-Entrega', '13:00-18:00', ['Jennifer', 'Jennifer', 'Jennifer', 'Jennifer']],
      ['Estagio-Entrega', '17:00-22:00', ['Nicolas F', 'Nicolas F', 'Nicolas F', 'Nicolas F']],
      ['Estagio-Geral', '08:00-13:00', ['Joao L', 'Joao L', 'Joao L', 'Joao L']],
      ['Estagio-Geral', '13:00-17:00', ['Ilmara', 'Ilmara', 'Ilmara', 'Ilmara']],
      ['Estagio-Geral', '17:00-22:00', ['Luiz', 'Luiz', 'Luiz', 'Luiz']],
      ['Estagio-Geral', '17:00-22:00', ['Julia Oliveira', 'Julia Oliveira', 'Julia Oliveira', 'Julia Oliveira']],
    ],
    'loja-ultraentrerios': [
      ['Atendente', '07:30-14:00', ['Maira', 'Debora', 'Maira', 'Debora']],
      ['Atendente', '07:30-14:00', ['Rainara', 'Antonio', 'Rainara', 'Antonio']],
      ['Atendente', '07:30-13:00', ['Debora', 'Maira', 'Debora', 'Maira']],
      ['Atendente', '07:30-13:00', ['Antonio', 'Rainara', 'Antonio', 'Rainara']],
      ['Atendente', '07:30-14:00', ['Jaqueline', 'Jaqueline', 'Jaqueline', 'Jaqueline']],
      ['Aux.Loja', '08:00-13:00', ['Tauan', 'Tauan', 'Tauan', 'Tauan']],
      ['Perfumista', '07:30-12:30', ['Marinara', 'Marinara', 'Marinara', 'Marinara']],
      ['Estágio', '08:00-13:00', ['Julia Silveira', 'Julia Silveira', 'Julia Silveira', 'Julia Silveira']],
      ['Estágio', '08:00-13:00', ['Raelma', 'Raelma', 'Raelma', 'Raelma']],
    ],
  },
};

// casa os nomes do quadro de sábado → vagas por loja/semana. Preview (aplicar=false) devolve naoCasou.
function semearSabado(empresaId, cidade, { aplicar } = {}) {
  const mapa = SABADO_PADRAO[cidade]; if (!mapa) return { pulou: 'sem-padrao' };
  const colabs = esc.listarPessoas(empresaId, cidade).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const cache = {}, naoCasou = new Set();
  const linhas = [];       // {loja_id, vaga, ordem, ciclo_semana, colaborador_id, horario}
  for (const [lojaId, vagas] of Object.entries(mapa)) {
    let ordem = 0;
    for (const [vaga, horario, nomes] of vagas) {
      ordem++;
      nomes.forEach((nomePlan, i) => {
        const n = String(nomePlan || '').trim(); if (!n || n === '-' || n.length < 2) return;
        if (!(n in cache)) cache[n] = casar(n, colabs, { estrito: true });
        const r = cache[n];
        if (!r || r.ambiguo) { naoCasou.add(n + (r && r.ambiguo ? ' (ambíguo)' : '')); return; }
        linhas.push({ loja_id: lojaId, vaga, ordem, ciclo_semana: SEMANAS[i], colaborador_id: String(r.id), horario });
      });
    }
  }
  if (!aplicar) return { preview: true, linhas: linhas.length, naoCasou: [...naoCasou] };
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, cidade);
    const ins = db.prepare(`INSERT INTO esc_sabado_vaga (empresa_id,cidade,loja_id,vaga,ordem,ciclo_semana,colaborador_id,horario)
      VALUES (?,?,?,?,?,?,?,?)`);
    for (const l of linhas) ins.run(empresaId, cidade, l.loja_id, l.vaga, l.ordem, l.ciclo_semana, l.colaborador_id, l.horario);
  });
  tx();
  return { ok: true, linhas: linhas.length, naoCasou: [...naoCasou] };
}

// roster de um sábado: linhas {loja_id, vaga, colaborador_id, horario} da semana do ciclo. null se não semeado.
function rosterSabado(empresaId, cidade, isoSab) {
  const cfg = dom.getCfg(empresaId, cidade); if (!cfg) return null;
  const s = dom.semanaDoCiclo(cfg, isoSab);
  const linhas = db.prepare(
    `SELECT loja_id, vaga, colaborador_id, horario FROM esc_sabado_vaga
      WHERE empresa_id=? AND cidade=? AND ciclo_semana=? AND colaborador_id IS NOT NULL ORDER BY ordem`
  ).all(empresaId, cidade, s);
  return linhas.length ? { semana: s, linhas } : null;
}
function idsDoSabado(empresaId, cidade, iso) { const r = rosterSabado(empresaId, cidade, iso); return r ? new Set(r.linhas.map(v => String(v.colaborador_id))) : null; }
function horariosDoSabado(empresaId, cidade, iso) { const r = rosterSabado(empresaId, cidade, iso); if (!r) return null; const m = {}; for (const v of r.linhas) if (v.horario) m[String(v.colaborador_id)] = v.horario; return m; }
function lojasDoSabado(empresaId, cidade, iso) { const r = rosterSabado(empresaId, cidade, iso); if (!r) return null; const m = {}; for (const v of r.linhas) m[String(v.colaborador_id)] = v.loja_id; return m; }

// semeia o rodízio de sábado PADRÃO se ainda não existe nesta cidade. Idempotente.
function semearPadraoSePreciso(empresaId, cidade) {
  try {
    const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_sabado_vaga'").get();
    if (!temTab) return { pulou: 'sem-schema' };
    const ja = db.prepare('SELECT 1 FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=? LIMIT 1').get(empresaId, cidade);
    if (ja) return { pulou: 'ja-semeado' };
    if (!dom.getCfg(empresaId, cidade)) return { pulou: 'sem-ancora' };   // precisa do ciclo do domingo
    const r = semearSabado(empresaId, cidade, { aplicar: true });
    if (r.ok) {
      console.log(`✅ escala: rodízio de sábado semeado (${cidade}) — ${r.linhas} vaga(s).`);
      if ((r.naoCasou || []).length) console.log('   ⚠️ sábado não casou (ajustar na tela):', r.naoCasou.join(', '));
    }
    return r;
  } catch (e) { console.error('escala: seed de sábado falhou —', e.message); return { erro: e.message }; }
}

module.exports = {
  semearSabado, rosterSabado, idsDoSabado, horariosDoSabado, lojasDoSabado,
  semearPadraoSePreciso, SABADO_PADRAO,
};

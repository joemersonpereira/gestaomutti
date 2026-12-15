// escalaDomingos.js — RODÍZIO de domingo AUTOMÁTICO (Joe 2026-12-08: "no futuro não usar planilha").
// A planilha de domingos é lida UMA vez pra SEMEAR o rodízio (quem faz cada vaga em cada semana do ciclo)
// + a âncora (um domingo de referência e sua semana no ciclo). Depois disso o sistema escala QUALQUER
// domingo sozinho: dado um domingo, calcula a posição no ciclo e devolve o escalado de cada vaga.
// Também expõe o roster do ÚLTIMO domingo — base da regra de feriado (quem trabalhou no último domingo
// trabalha o feriado em Entre Rios 2, e os demais entram por rodízio).
//
// v2.0 (Postgres): tabelas esc_domingo_vaga (empresa_id,cidade,vaga,ordem,ciclo_semana,colaborador_id,loja_id)
// e esc_domingo_cfg (empresa_id,cidade,data_ancora,semana_ancora,ciclo_len). A lógica abaixo é portável:
// semana_do_ciclo = ((semana_ancora-1 + semanas_entre(ancora,domingo)) mod ciclo_len) + 1.
const XLSX = require('xlsx');
const db = require('../db/connection');
const esc = require('./escalaTrabalho');
const { casar } = require('./escalaFolgasImport');

// ---- datas (UTC, sempre domingo) ----------------------------------------------------------------
const pad = n => String(n).padStart(2, '0');
function iso(d) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
function dUTC(y, m, day) { return new Date(Date.UTC(y, m - 1, day)); }
function ehDomingo(isoStr) { return new Date(isoStr + 'T00:00:00Z').getUTCDay() === 0; }
function semanasEntre(isoA, isoB) { // nº inteiro de semanas de A→B (pode ser negativo)
  const a = Date.parse(isoA + 'T00:00:00Z'), b = Date.parse(isoB + 'T00:00:00Z');
  return Math.round((b - a) / (7 * 86400000));
}
// célula de data da planilha → ISO. Aceita Date (cellDates), serial Excel e texto "m/d/aa" ou "d/m/aa".
// Desempata m/d × d/m exigindo que o resultado caia num DOMINGO (a planilha é toda de domingos).
function dataCelula(v) {
  if (v instanceof Date && !isNaN(v)) return iso(dUTC(v.getFullYear(), v.getMonth() + 1, v.getDate()));
  if (typeof v === 'number' && isFinite(v)) { const o = XLSX.SSF.parse_date_code(v); if (o) return iso(dUTC(o.y, o.m, o.d)); }
  const m = String(v || '').trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (!m) return null;
  let [, a, b, y] = m; a = +a; b = +b; y = +y; if (y < 100) y += 2000;
  const cand = [[y, a, b], [y, b, a]].map(([Y, M, D]) => (M >= 1 && M <= 12 && D >= 1 && D <= 31) ? iso(dUTC(Y, M, D)) : null).filter(Boolean);
  return cand.find(ehDomingo) || cand[0] || null;
}

// ---- config / cálculo do ciclo ------------------------------------------------------------------
function getCfg(empresaId, cidade) {
  return db.prepare('SELECT * FROM esc_domingo_cfg WHERE empresa_id=? AND cidade=?').get(empresaId, cidade) || null;
}
// semana do ciclo (1..ciclo_len) de um domingo qualquer, a partir da âncora.
function semanaDoCiclo(cfg, isoDom) {
  if (!cfg) return null;
  const d = semanasEntre(cfg.data_ancora, isoDom);
  const L = cfg.ciclo_len || 4;
  return ((((cfg.semana_ancora - 1 + d) % L) + L) % L) + 1;
}
// roster de um domingo: [{vaga, ordem, colaborador_id, loja_id}] (só vagas preenchidas). null se não semeado.
function rosterDomingo(empresaId, cidade, isoDom) {
  const cfg = getCfg(empresaId, cidade); if (!cfg) return null;
  const s = semanaDoCiclo(cfg, isoDom);
  const linhas = db.prepare(
    `SELECT vaga, ordem, colaborador_id, loja_id FROM esc_domingo_vaga
      WHERE empresa_id=? AND cidade=? AND ciclo_semana=? AND colaborador_id IS NOT NULL ORDER BY ordem`
  ).all(empresaId, cidade, s);
  return { semana: s, vagas: linhas };
}
// conjunto de colaborador_id escalados num domingo (pra o gerador fixar trab/folga).
function idsDoDomingo(empresaId, cidade, isoDom) {
  const r = rosterDomingo(empresaId, cidade, isoDom);
  return r ? new Set(r.vagas.map(v => String(v.colaborador_id))) : null;
}
// HORÁRIO por vaga do quadro oficial de domingo (lado direito do PDF). O domingo roda só no Mutti 2;
// cada pessoa faz o horário da SUA vaga. Editável aqui (ou, na v2.0, coluna horario em esc_domingo_vaga).
const HORARIO_VAGA = {
  'Equipe 1': '08:00-11:00 / 14:00-19:30', 'Equipe 2': '08:00-14:00 / 17:00-20:00',
  'Apoio': '08:00-13:00 / 16:30-19:30', 'Caixa 1': '08:00-11:00 / 14:00-19:30',
  'Caixa 2': '08:00-14:00 / 17:00-20:00', 'Online 1': '08:00-11:00 / 14:00-19:30',
  'Online 2': '08:00-14:00 / 17:00-20:00', 'Online 3': '08:00-13:00 / 14:30-17:30',
  'Estagio 1': '08:00-13:00', 'Estagio 2': '13:00-18:00', 'Estagio 3': '15:00-20:00',
  'Entrega-1': '09:00-14:00 / 17:00-20:00', 'Entrega-2': '11:00-15:00 / 16:00-20:00',
  // Farma Rocha (Inhambupe) — quadro de domingo próprio (Joe 2026-12-12, do PDF oficial).
  'Turno 1': '08:00-11:00 / 14:00-21:00', 'Turno 2': '08:00-14:00 / 17:00-21:00',
  'Turno 3': '08:00-13:00 / 16:00-21:00', 'Entrega': '08:00-12:00 / 17:00-21:00',
  'Caixa': '08:00-10:00 / 14:00-21:00', 'Estágio 1': '10:00-15:00', 'Estágio 2': '16:00-21:00',
};
// HORÁRIO FIXO de domingo por CIDADE (quando a loja abre num único turno). Se a cidade está aqui, TODAS as
// vagas do domingo usam esse horário (ignora o HORARIO_VAGA por rótulo). Joe 2026-12-14: Esplanada abre o
// domingo só das 08:00 às 13:00. v2.0: coluna horario em esc_domingo_vaga ou config por cidade.
const HORARIO_DOMINGO_CIDADE = { 'Esplanada-BA': '08:00-13:00' };
// mapa colaborador_id → horário do domingo (do quadro). null se não semeado.
function horariosDoDomingo(empresaId, cidade, isoDom) {
  const r = rosterDomingo(empresaId, cidade, isoDom); if (!r) return null;
  const fixo = HORARIO_DOMINGO_CIDADE[cidade];
  const m = {}; for (const v of r.vagas) { const h = fixo || HORARIO_VAGA[v.vaga]; if (h) m[String(v.colaborador_id)] = h; }
  return m;
}
// último domingo ANTES (ou no dia) de uma data — base da regra do feriado.
function ultimoDomingo(isoData) {
  const d = new Date(isoData + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - d.getUTCDay()); // volta até o domingo (getUTCDay 0=dom)
  return iso(d);
}
function rosterUltimoDomingo(empresaId, cidade, isoData) {
  const dom = ultimoDomingo(isoData);
  return { domingo: dom, roster: rosterDomingo(empresaId, cidade, dom) };
}

// ---- SEMEAR a partir da planilha (uma vez) ------------------------------------------------------
// Estrutura: uma linha de DATAS (domingos), a linha seguinte com a SEMANA do ciclo (1..N) de cada coluna,
// e abaixo uma linha por VAGA (rótulo na col 0, o nome escalado em cada coluna de domingo).
function lerPlanilha(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const aba = wb.SheetNames.find(n => /domingo/i.test(n)) || wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, raw: true, defval: '' });
  // linha de datas = a PRIMEIRA que tem MAIS células de domingo (a planilha pode ter uma 2ª tabela de HORÁRIOS embaixo)
  let di = -1, melhor = 1;
  rows.forEach((r, i) => { const n = (r || []).filter(c => dataCelula(c) && ehDomingo(dataCelula(c))).length; if (n > melhor) { melhor = n; di = i; } });
  if (di < 0) return { aba, erro: 'Não achei a linha de datas (domingos) na planilha.' };
  const datas = (rows[di] || []).map(dataCelula); // [null, iso, iso, ...]
  // linha de semanas = próxima linha com números nas colunas de data
  let wi = di + 1;
  const ehNumLinha = r => datas.some((dt, c) => dt && Number.isFinite(Number(r && r[c])) && String(r[c]).trim() !== '');
  if (!ehNumLinha(rows[wi])) { const alt = rows.findIndex((r, i) => i > di && ehNumLinha(r)); if (alt > 0) wi = alt; }
  const semanas = (rows[wi] || []).map(x => { const n = Number(x); return Number.isFinite(n) && n > 0 ? n : null; });
  const temSemana = semanas.some(x => x);
  const cicloLen = temSemana ? Math.max(...semanas.filter(Boolean)) : datas.filter(Boolean).length;
  // âncora = 1ª coluna com data
  let ancoraCol = datas.findIndex(Boolean);
  const dataAncora = datas[ancoraCol];
  const semanaAncora = temSemana ? (semanas[ancoraCol] || 1) : 1;
  // mapa coluna → semana do ciclo (se não há linha de semana, usa a ordem das datas)
  const colSemana = datas.map((dt, c) => dt ? (temSemana ? semanas[c] : (c - ancoraCol + 1)) : null);
  return { aba, rows, datas, colSemana, cicloLen, dataAncora, semanaAncora, linhaDatas: di, linhaSemana: wi };
}

// Preview/semeia. resolucoes = { nomePlan: colaborador_id } p/ os xará. Quando aplicar=true, grava as tabelas.
function semear(empresaId, cidade, buffer, { resolucoes, aplicar } = {}) {
  const resol = resolucoes || {};
  const meta = lerPlanilha(buffer);
  if (meta.erro) throw new Error(meta.erro);
  const { rows, colSemana, cicloLen, dataAncora, semanaAncora, linhaDatas, linhaSemana } = meta;
  const colabs = esc.listarPessoas(empresaId, cidade).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  // loja de domingo: a(s) loja(s) que ABREM no domingo nesta cidade; se só uma, é a loja do roster.
  const lojasDom = esc.listarLojas(empresaId, cidade).filter(l => l.config && l.config.abre && l.config.abre[6]);
  const lojaUnica = lojasDom.length === 1 ? lojasDom[0].loja_id : null;

  const vagas = [];               // {ordem, vaga, ciclo_semana, colaborador_id, nome, planilha, loja_id}
  const naoCasou = new Set(), ambiguos = {}, cache = {};
  let ordem = 0;
  for (let i = Math.max(linhaDatas, linhaSemana) + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const label = String(row[0] || '').trim();
    if (!label) continue;
    // 2ª tabela (HORÁRIOS por vaga) tem células de hora, não nomes → se a linha não tem NENHUM nome textual, pula.
    const temNome = row.slice(1).some((c, k) => colSemana[k + 1] && typeof c === 'string' && /[a-zA-Zà-ú]/.test(c) && c.trim().length > 1);
    if (!temNome) continue;
    ordem++;
    const vistosSemana = {};      // ciclo_semana → já gravado? (colunas repetem a mesma semana)
    for (let col = 1; col < row.length; col++) {
      const sem = colSemana[col]; if (!sem) continue;
      if (vistosSemana[sem]) continue;          // 1ª ocorrência da semana no ciclo basta (colunas repetem a semana)
      const raw = row[col];
      if (raw instanceof Date || typeof raw === 'number') continue; // célula de HORÁRIO (tabela de baixo), não nome
      const cellTxt = String(raw || '').replace(/\(.*?\)/g, '').trim();
      if (!cellTxt || cellTxt === '-' || cellTxt.length < 2) continue;
      vistosSemana[sem] = true;
      // UMA célula pode ter VÁRIOS nomes (ex.: "Gabriel/João" = os dois trabalham; o novato + quem ajuda).
      // Separa por "/", vírgula ou " e " → cada nome vira uma vaga dessa semana do ciclo.
      const nomesCel = cellTxt.split(/\s*[/,]\s*|\s+e\s+/i).map(s => s.trim()).filter(s => s.length > 1);
      for (const nomePlan of nomesCel) {
        if (!(nomePlan in cache)) cache[nomePlan] = casar(nomePlan, colabs, { estrito: true });
        const r = cache[nomePlan];
        let colabId = null, nome = null;
        // escolha manual do usuário (resolucoes) resolve TANTO xará QUANTO "não casou" — aponta p/ qualquer colaborador da cidade.
        const pick = resol[nomePlan];
        const manual = (pick != null && pick !== '') ? colabs.find(x => String(x.id) === String(pick)) : null;
        if (manual) { colabId = manual.id; nome = manual.nome; }
        else if (!r) { naoCasou.add(nomePlan); }
        else if (r.ambiguo) { ambiguos[nomePlan] = r.ambiguo; }
        else { colabId = r.id; nome = r.nome; }
        vagas.push({ ordem, vaga: label, ciclo_semana: sem, colaborador_id: colabId, nome, planilha: nomePlan, loja_id: lojaUnica });
      }
    }
  }
  const casadas = vagas.filter(v => v.colaborador_id);
  const resumo = {
    aba: meta.aba, cidade, cicloLen, dataAncora, semanaAncora,
    totalVagas: new Set(vagas.map(v => v.ordem + '|' + v.vaga)).size,
    casadas: casadas.length, pessoas: new Set(casadas.map(v => v.colaborador_id)).size,
    naoCasou: [...naoCasou], ambiguos, lojaDomingo: lojaUnica, lojasAbremDomingo: lojasDom.map(l => l.loja_id),
    pessoas: colabs,   // todas as pessoas da cidade — p/ a tela escolher manualmente quem é um nome que não casou
    vagas: vagas.map(v => ({ vaga: v.vaga, semana: v.ciclo_semana, planilha: v.planilha, nome: v.nome || null })),
  };
  if (!aplicar) return { preview: true, ...resumo };

  // grava (substitui o rodízio atual desta cidade)
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM esc_domingo_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, cidade);
    const ins = db.prepare(`INSERT INTO esc_domingo_vaga (empresa_id,cidade,vaga,ordem,ciclo_semana,colaborador_id,loja_id)
      VALUES (?,?,?,?,?,?,?)`);
    for (const v of casadas) ins.run(empresaId, cidade, v.vaga, v.ordem, v.ciclo_semana, String(v.colaborador_id), v.loja_id || null);
    db.prepare(`INSERT INTO esc_domingo_cfg (empresa_id,cidade,data_ancora,semana_ancora,ciclo_len,atualizado_em)
      VALUES (?,?,?,?,?,datetime('now'))
      ON CONFLICT(empresa_id,cidade) DO UPDATE SET data_ancora=excluded.data_ancora, semana_ancora=excluded.semana_ancora,
        ciclo_len=excluded.ciclo_len, atualizado_em=datetime('now')`)
      .run(empresaId, cidade, dataAncora, semanaAncora, cicloLen);
  });
  tx();
  return { ok: true, ...resumo };
}

// estado atual do rodízio (pra tela mostrar): cfg + vagas por semana.
function estado(empresaId, cidade) {
  const cfg = getCfg(empresaId, cidade);
  if (!cfg) return { semeado: false };
  const vagas = db.prepare('SELECT vaga, ordem, ciclo_semana, colaborador_id, loja_id FROM esc_domingo_vaga WHERE empresa_id=? AND cidade=? ORDER BY ciclo_semana, ordem').all(empresaId, cidade);
  const nomes = {}; esc.listarPessoas(empresaId, cidade).forEach(p => { nomes[String(p.colaborador_id)] = p.nome; });
  return {
    semeado: true, cfg,
    vagas: vagas.map(v => ({ ...v, nome: nomes[String(v.colaborador_id)] || v.colaborador_id })),
  };
}

// ---- SEED PADRÃO do rodízio (Joe 2026-12-12: "não precisa subir planilha, já sobe considerando eles") --
// Quadro oficial de domingo do Joe (ciclo de 4 semanas; âncora 06/12/2026 = semana 2). Linha 0 = datas,
// linha 1 = semana do ciclo, demais = uma vaga por linha (rótulo + nome por domingo). É SEMENTE: roda no
// boot só se o rodízio ainda não existe; depois é editável pela tela (Escala › Domingos › Semear).
// v2.0 (Postgres): mesma matriz vira INSERTs em esc_domingo_vaga/_cfg; ou subir a planilha uma vez.
// lojas que ABREM no domingo por cidade (o quadro oficial do Joe trabalha no ER2 e na Ultra; Mutti 1 fecha).
// É semente: marca abre[domingo]=1 nessas lojas se o rodízio ainda não existe. Editável na tela de Lojas.
const DOMINGO_LOJAS = { 'Entre Rios-BA': ['loja-entrerios2'] };   // Joe 2026-12-12: só o Mutti 2 abre domingo (Ultra NÃO).
const ROSTER_PADRAO = {
  'Entre Rios-BA': [
    ['Domingo', '06/12/2026', '13/12/2026', '20/12/2026', '27/12/2026', '03/01/2027'],
    ['', 2, 3, 4, 1, 2],
    ['Equipe 1', 'Solange', 'Debora', 'Lurdinha', 'Andreia', 'Solange'],
    ['Equipe 1', 'Antonio', 'Willian', 'Ailton', 'Joel', 'Antonio'],
    ['Equipe 2', 'Geisa', 'Milton', 'Maira', 'Alessandra', 'Geisa'],
    ['Equipe 2', 'Luciana', 'Luselete', 'Uiana', 'Thiago', 'Luciana'],
    ['Apoio', 'Simara', 'Isaltina', 'Irys', 'Marinara', 'Simara'],
    ['Online 1', 'Liliane', 'Rainara', 'Jaqueline', 'Juliana', 'Liliane'],
    ['Online 2', 'Cleidison', 'Mario', 'Nicolas R', 'Nicoly', 'Cleidison'],
    ['Online 3', 'Kauany', 'Gabriel/Joao', 'Breno', 'Natiely', 'Kauany'],
    ['Caixa 1', 'Alexandre', 'Eduarda', 'Edivania', 'Thifany', 'Alexandre'],
    ['Caixa 2', 'Edivania', 'Thifany', 'Alexandre', 'Eduarda', 'Edivania'],
    ['Estagio 1', 'Joao L', 'Nicolas F', 'Mariana', 'Evely', 'Raelma'],
    ['Estagio 2', 'Ayla', 'Julia Oliveira', 'Tauan', 'Heloisa', 'Julia Silveira'],
    ['Estagio 3', 'Marconi', 'Ilmara', 'Luiz', 'Jenifer', 'Marconi'],
    ['Entrega-1', 'Manaia', 'Matheus', 'Manaia', 'Matheus', 'Manaia'],
    ['Entrega-2', 'Jonatas', 'Piedade', 'Jonatas', 'Piedade', 'Jonatas'],
  ],
};
// semeia o rodízio PADRÃO se a cidade ainda não tem rodízio semeado. Idempotente (não mexe se já existe).
function semearPadraoSePreciso(empresaId, cidade) {
  try {
    const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_domingo_cfg'").get();
    if (!temTab) return { pulou: 'sem-schema' };
    if (getCfg(empresaId, cidade)) return { pulou: 'ja-semeado' };   // respeita o que o Joe editou na tela
    const aoa = ROSTER_PADRAO[cidade]; if (!aoa) return { pulou: 'sem-padrao' };
    // marca as lojas que abrem no domingo (sem isso o roster cai na loja-base, que fecha no domingo).
    const abrem = DOMINGO_LOJAS[cidade] || [];
    if (abrem.length) {
      const lojas = esc.listarLojas(empresaId, cidade);
      for (const lid of abrem) {
        const l = lojas.find(x => x.loja_id === lid); if (!l) continue;
        if (l.config && l.config.abre && l.config.abre[6]) continue;   // já abre domingo: não mexe
        const cfg = { ...l.config, abre: [...(l.config.abre || [1, 1, 1, 1, 1, 1, 0])] };
        cfg.abre[6] = 1;
        esc.salvarLoja(empresaId, lid, cfg);
        console.log(`✅ escala: loja ${lid} marcada como abre-domingo.`);
      }
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Domingo');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const r = semear(empresaId, cidade, buf, { aplicar: true });
    console.log(`✅ escala: rodízio de domingo semeado (${cidade}) — ${r.casadas} vaga(s), ciclo ${r.cicloLen}, âncora ${r.dataAncora}.`);
    if ((r.naoCasou || []).length) console.log('   ⚠️ domingo não casou (ajustar na tela):', r.naoCasou.join(', '));
    return { ok: true, casadas: r.casadas, naoCasou: r.naoCasou };
  } catch (e) { console.error('escala: seed de domingo falhou —', e.message); return { erro: e.message }; }
}

module.exports = {
  semear, estado, getCfg, semanaDoCiclo, rosterDomingo, idsDoDomingo,
  ultimoDomingo, rosterUltimoDomingo, dataCelula, semanasEntre,
  semearPadraoSePreciso, ROSTER_PADRAO, horariosDoDomingo, HORARIO_VAGA,
};

// escalaEsplanada.js — cadastro de ESCALA de ESPLANADA (Joe 2026-12-14, fotos do Pulsy das 2 lojas).
// Esplanada tem DUAS lojas que abrem no domingo: Mutti Esplanada (loja-esplanada) e Ultra Esplanada
// (loja-ultraesplanada). O modelo de domingo padrão assume 1 loja/cidade, então aqui as vagas de domingo
// são inseridas DIRETO com loja_id por loja (como o sábado do Rio Real), compartilhando UMA âncora de ciclo.
//
// Casa por NOME com os colaboradores (loja → cidade → rede), UMA vez (guardado por flag de ESTADO, auto-cura),
// sem apagar o que a gestão editou depois. Semeia: horário_semana + funcao_escala (+estagiário/tambem_caixa),
// turmas (Abertura/Fechamento por loja) e o rodízio de domingo das 2 lojas.
//
// Apelidos → nome real (confirmados pelo Joe): Kalyane=Isabelly Kaliany · Yasmin Rib=Yasmim Ribeiro (caixa) ·
// Yasmin V=Yasmin Vieira (estágio) · Jucy=Lucilene Rodrigues (perfumista) · Rafaela=Rafaela Noronha ·
// Vania=Edivania Bispo · Aline=Aline Ferreira (veio do escritório p/ a Ultra) · Luiz(Ultra)=Luiz Eduardo
// Dantas · Helenildes=Elenildes Rodrigues (limpeza, cobre caixa no domingo 27/12). Greici=perfumista
// da Mutti (já cadastrada no sistema — casa em prod; substituiu a "Gleise" que o Joe mandou apagar).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// UPSERT em esc_pessoa (horario_semana, funcao_escala, estagiario, tambem_caixa, loja_base_id) casando por
// nome contra colaboradores das lojas da cidade; INSERT em esc_turma (Abertura/Fechamento, min por função =
// floor(pool×5/7)); INSERT em esc_domingo_vaga (loja_id por loja) + esc_domingo_cfg (âncora 06/12/2026,
// semana 1, ciclo 5). Guardar "já rodou" em configuracoes(empresa,chave) por ESTADO (sentinela), não por flag cega.
const db = require('../db/connection');
const esc = require('./escalaTrabalho');
const { casar } = require('./escalaFolgasImport');
const { semearTurmas } = require('./escalaSeedHorario');

const CIDADE = 'Esplanada-BA';
const LOJA_MUTTI = 'loja-esplanada';
const LOJA_ULTRA = 'loja-ultraesplanada';

// ── PESSOAS (semana): [apelido, nomeReal p/ casar, funcao, horario, estagiario, flags] ──────────────
// funcao '' + estagiario 1 = mão-extra flexível (ganha horário, não entra no mínimo da turma).
const MUTTI = [
  // Renato saiu da empresa (Joe 2026-12-14) — fora da escala.
  ['Paloma', 'Paloma Cardoso', 'Balcão', '08:30-13:00 / 17:30-21:30', 0],
  ['Guilherme', 'Guilherme Cinacchi', 'Balcão', '09:00-13:00 / 17:00-21:00', 0],
  ['Heleneide', 'Heleneide Sena', 'Balcão', '07:00-11:00 / 13:00-17:00', 0],
  ['Helder', 'Helder Santos dos Anjos', 'Balcão', '07:00-11:00 / 13:00-17:00', 0],
  ['Rafaela', 'Rafaela Noronha', 'Balcão', '08:00-12:00 / 14:00-18:00', 0],
  ['Nayara', 'Nayara da Silva Santos', 'Balcão', '08:00-13:00 / 16:00-19:00', 0],
  ['Ingrid', 'Ingrid Flavia', 'Balcão', '09:00-14:00', 0],
  ['Kalyane', 'Isabelly Kaliany', 'Balcão', '09:00-13:30 / 15:30-19:00', 0],
  ['Vanderlei', 'Vanderlei Alves de Lima', 'Balcão', '09:30-13:30 / 17:30-21:30', 0],
  ['Greici', 'Greici', 'Perfumaria', '09:00-13:30 / 17:00-20:30', 0],            // Greici (Joe 2026-12-14): já cadastrada no sistema → casa em prod; antes era a "Gleise" (apagada)
  ['Jucy', 'Lucilene Rodrigues', 'Perfumaria', '07:00-11:30 / 13:30-17:30', 0],  // perfumista
  ['Gabriel', 'Gabriel de Almeida Veloso', 'Operador Loja', '09:00-13:00 / 15:00-19:00', 0], // conferente
  ['Caio', 'Caio Gabriel Santos de Oliveira', 'Balcão', '07:00-11:00 / 13:00-17:00', 0],     // único
  ['Bianca', 'Bianca Santos Nascimento', 'Balcão', '09:00-12:00 / 14:00-19:00', 0],          // único
  ['Jeferson', 'Jeferson Conceicao', 'Balcão', '09:00-13:00 / 16:30-20:30', 0],              // único
  ['Valdice', 'Valdice Maria', 'Caixa', '07:00-11:00 / 13:30-17:30', 0],
  ['Yasmin Rib', 'Yasmim Ribeiro', 'Caixa', '10:00-14:00 / 17:30-21:30', 0],
  ['Eduarda', 'Maria Eduarda Santos da Silva', 'Caixa', '10:00-14:00 / 17:30-21:30', 0],
  ['Vitor', 'Vitor Eduardo', 'Entregador', '07:30-11:30 / 14:00-17:30', 0],
  ['Joilson', 'Joilson Alves', 'Entregador', '10:00-14:00 / 17:30-21:30', 0],
  ['Yasmin V', 'Yasmin Vieira', '', '08:00-13:00', 1],
  ['Davi', 'Davi Fiel', '', '15:00-20:00', 1],
  ['Juliana', 'Juliana Santos de Souza', '', '08:00-13:00', 1],
  ['Lorena', 'Lorena de Brito', '', '14:00-19:00', 1],
  ['Vanessa', 'Vanessa Lima', '', '13:00-18:00', 1, { tambem_caixa: 1 }],        // estágio de caixa
];
const ULTRA = [
  ['Adeilton', 'Adeilton Machado', 'Balcão', '07:30-11:30 / 13:00-17:00', 0],
  ['Jaciane', 'Jaciane de Souza', 'Balcão', '07:30-11:30 / 13:00-17:00', 0],
  ['Ana Clara', 'Ana Clara de Oliveira', 'Farmacêutico', '07:30-11:30 / 13:00-17:00', 0],
  ['Vania', 'Edivania Bispo', 'Balcão', '08:00-13:00 / 15:30-18:30', 0],
  ['Simone', 'Simone Bezerra', 'Balcão', '08:00-12:00 / 15:00-19:00', 0, { dup: 1 }], // ficha duplicada: pega a do ERP
  ['Andre', 'Andre Luis Santos de Jesus', 'Balcão', '08:30-13:00 / 15:00-18:30', 0],
  ['Luiz', 'Luiz Eduardo Santos Dantas', 'Balcão', '08:00-13:30 / 16:30-19:00', 0],
  ['Joseane', 'Joseane dos Santos', 'Balcão', '07:30-13:00 / 16:30-19:00', 0],
  ['Caio', 'Caio Matos da Silva', 'Operador Loja', '08:30-13:00 / 15:00-18:30', 0],  // aux. de loja
  ['Aline', 'Aline Ferreira', 'Balcão', '08:00-13:00', 0],
  ['Kaemilys', 'Kaemilys Bernadete', '', '13:00-18:00', 1],
];

// ── DOMINGO (só MUTTI): ciclo de 5 semanas, UMA âncora p/ a cidade (06/12/2026 = semana 1). A Mutti
// mandou os domingos 13/12..10/01 (semanas 2,3,4,5,1). A ULTRA NÃO abre domingo (Joe 2026-12-14): o
// quadro que a Ultra rotulou "sábado" É o SÁBADO mesmo (está em DOM_ULTRA abaixo, só como referência do
// rodízio de turnos do sábado — o sábado de verdade é semeado por semearSabadoEsplanada com TODOS).
const ANCORA = '2026-12-06', SEM_ANCORA = 1, CICLO = 5;
const MUTTI_COL_SEM = [2, 3, 4, 5, 1];  // coluna c1..c5 da planilha Mutti → semana do ciclo
const ULTRA_COL_SEM = [1, 2, 3, 4, 5];  // (ref.) coluna c1..c5 do SÁBADO da Ultra → semana do ciclo
// Só as pessoas da PRÓPRIA loja (o apoio de entrega "X ultra" da Mutti é cross-loja — fica pro ajuste fino).
const DOM_MUTTI = [
  ['Atendente', ['Helder', 'Renato', 'Paloma', 'Helder', 'Renato']],
  ['Atendente', ['Isabelly Kaliany', 'Vanderlei', 'Heleneide', 'Isabelly Kaliany', 'Vanderlei']],
  ['Atendente', ['Nayara', 'Ingrid', 'Rafaela Noronha', 'Nayara', 'Ingrid']],
  ['Atendente', ['Lorena', 'Lucilene Rodrigues', 'Valeria', 'Lorena', 'Lucilene Rodrigues']],
  ['Único 1', ['Jeferson', 'Caio Gabriel', 'Bianca', 'Jeferson', 'Caio Gabriel']],
  ['Único 3', ['Joilson', 'Vitor', 'Railan', 'Joilson', 'Vitor']],
  ['Caixa 1', ['Vanessa', 'Valdice', 'Maria Eduarda', 'Vanessa', 'Valdice']],
  ['Caixa 2', ['Yasmin Vieira', 'Guilherme', 'Elenildes', 'Davi Fiel', 'Guilherme']],
  ['Estagio 1', ['Yasmim Ribeiro', '', '', 'Yasmim Ribeiro', 'Yasmin Vieira']],
];
const DOM_ULTRA = [
  ['Turno 1', ['Simone Bezerra', 'Simone Bezerra', 'Simone Bezerra', 'Simone Bezerra', 'Simone Bezerra']],
  ['Turno 1', ['Luiz Eduardo', 'Jaciane', 'Luiz Eduardo', 'Jaciane', 'Luiz Eduardo']],
  ['Turno 1', ['Joseane', 'Adeilton', 'Joseane', 'Adeilton', 'Joseane']],
  ['Turno 1', ['Edivania', 'Edivania', 'Edivania', 'Edivania', 'Edivania']],
  ['Turno 1', ['Andre Luis', 'Andre Luis', 'Andre Luis', 'Andre Luis', 'Andre Luis']],
  ['Turno 1', ['Ana Clara', 'Ana Clara', 'Ana Clara', 'Ana Clara', 'Ana Clara']],  // farmacêutica
  ['Turno 2', ['Jaciane', 'Luiz Eduardo', 'Jaciane', 'Luiz Eduardo', 'Jaciane']],
  ['Turno 2', ['Adeilton', 'Joseane', 'Adeilton', 'Joseane', 'Adeilton']],
  ['Estágio 1', ['Kaemilys', 'Kaemilys', 'Kaemilys', 'Kaemilys', 'Kaemilys']],
  ['Caixa', ['Caio Matos', 'Caio Matos', 'Caio Matos', 'Caio Matos', 'Caio Matos']],  // aux. de loja
];

// ── matching (loja → cidade → rede), estrito. Trata ficha DUPLICADA (mesmo nome 2x): pega a do ERP. ──
function poolLoja(empresaId, lojaId) {
  return db.prepare('SELECT id, nome, erp_pessoa_id FROM colaboradores WHERE empresa_id=? AND loja_id=? AND ativo=1').all(empresaId, lojaId).map(c => ({ id: c.id, nome: c.nome, erp: c.erp_pessoa_id }));
}
function poolCidade(empresaId) {
  return db.prepare(`SELECT c.id, c.nome, c.erp_pessoa_id erp FROM colaboradores c JOIN lojas l ON l.id=c.loja_id
    WHERE c.empresa_id=? AND l.cidade=? AND c.ativo=1`).all(empresaId, CIDADE).map(c => ({ id: c.id, nome: c.nome, erp: c.erp }));
}
function poolTodos(empresaId) {
  return db.prepare('SELECT id, nome, erp_pessoa_id erp FROM colaboradores WHERE empresa_id=? AND ativo=1').all(empresaId).map(c => ({ id: c.id, nome: c.nome, erp: c.erp }));
}
// nome "limpo": tira marcadores como "✔ERP" grudados no cadastro (artefato de dados) p/ comparar.
const nomeCore = s => String(s || '').replace(/[✔✓].*$/u, '').replace(/\s+/g, ' ').trim().toUpperCase();
// desempata ficha duplicada (mesmo nome): prefere a marcada ✔ERP / com erp_pessoa_id; senão o menor id.
function escolheDup(cands, pool) {
  const full = cands.map(a => pool.find(p => String(p.id) === String(a.id)) || a);
  const pref = full.filter(p => p.erp != null || /[✔✓]\s*ERP/i.test(p.nome || ''));
  const alvo = (pref.length ? pref : full).sort((a, b) => String(a.id).localeCompare(String(b.id)))[0];
  return alvo ? { id: alvo.id, nome: (alvo.nome || '').replace(/[✔✓].*$/u, '').trim() } : null;
}
function match(nome, pLoja, pCidade, pTodos) {
  for (const pool of [pLoja, pCidade, pTodos]) {
    const r = casar(nome, pool, { estrito: true });
    if (r && !r.ambiguo) return r;
    if (r && r.ambiguo) {
      // todos os candidatos têm o MESMO nome (ignorando marcadores)? é ficha duplicada → resolve; senão xará real.
      const nomesUnicos = new Set(r.ambiguo.map(a => nomeCore(a.nome)));
      if (nomesUnicos.size === 1) { const u = escolheDup(r.ambiguo, pool); if (u) return u; }
      return r;
    }
  }
  return null;
}

// ── 1) PESSOAS: horário + função + estagiário (+tambem_caixa), por loja (UPSERT). ──
function semearPessoas(empresaId, { aplicar } = {}) {
  const pCidade = poolCidade(empresaId), pTodos = poolTodos(empresaId);
  const naoCasou = [], ambiguos = [], muda = [];
  for (const [lojaId, lista] of [[LOJA_MUTTI, MUTTI], [LOJA_ULTRA, ULTRA]]) {
    const pLoja = poolLoja(empresaId, lojaId);
    for (const [ap, real, func, hor, estag, flags] of lista) {
      const r = match(real, pLoja, pCidade, pTodos);
      if (!r) { naoCasou.push(`${ap} (${lojaId.replace('loja-', '')})`); continue; }
      if (r.ambiguo) { ambiguos.push(`${ap} → ${r.ambiguo.map(a => a.nome).join(' | ')}`); continue; }
      muda.push({ id: String(r.id), lojaId, func: func || '', hor, estag: estag ? 1 : 0, flags: flags || {} });
    }
  }
  if (!aplicar) return { preview: true, muda: muda.length, naoCasou, ambiguos };
  const upd = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, funcao_escala, horario_semana, estagiario, tambem_caixa, disponibilidade, ativo, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,1,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET loja_base_id=excluded.loja_base_id, funcao_escala=excluded.funcao_escala,
      horario_semana=excluded.horario_semana, estagiario=excluded.estagiario, tambem_caixa=excluded.tambem_caixa,
      disponibilidade=excluded.disponibilidade, atualizado_em=datetime('now')`);
  const tx = db.transaction(() => {
    for (const m of muda) upd.run(m.id, empresaId, m.lojaId, m.func, m.hor, m.estag, m.flags.tambem_caixa ? 1 : 0, m.estag ? m.hor : null);
  });
  tx();
  return { ok: true, muda: muda.length, naoCasou, ambiguos };
}

// ── 2) TURMAS: POR HORÁRIO REAL (Joe 2026-12-14). Uma turma por faixa de horário (não só Abertura/
// Fechamento) — o Joe quer ver os turnos reais. São Normais (informativas); ele marca 🔒 Oficial nas
// cruciais. Lê direto do esc_pessoa (fonte da verdade após o import), não do array embutido. ──
function semearTurmasEsplanada(empresaId) {
  const casados = db.prepare(`SELECT ep.colaborador_id id, ep.loja_base_id loja, ep.funcao_escala funcao,
      ep.horario_semana horario, ep.estagiario estagiario
    FROM esc_pessoa ep JOIN lojas l ON l.id=ep.loja_base_id
    WHERE ep.empresa_id=? AND l.cidade=? AND ep.ativo=1 AND ep.horario_semana IS NOT NULL AND ep.horario_semana<>''`)
    .all(empresaId, CIDADE).map(r => ({ id: String(r.id), loja: r.loja, funcao: r.funcao || '', horario: r.horario, estagiario: r.estagiario ? 1 : 0 }));
  return semearTurmas(empresaId, casados, { autoritativo: true, porHorario: true });
}

// ── 3) DOMINGO: SÓ A MUTTI abre domingo (rodízio). A ULTRA NÃO abre domingo (Joe 2026-12-14) → folga
// garantida p/ todos da Ultra no domingo. Vagas por loja (loja_id explícito) + UMA âncora da cidade. ──
function marcarAbreDomingo(empresaId) {
  const lojas = esc.listarLojas(empresaId, CIDADE);
  const l = lojas.find(x => x.loja_id === LOJA_MUTTI);
  if (l && !(l.config && l.config.abre && l.config.abre[6])) {
    const cfg = { ...l.config, abre: [...((l.config && l.config.abre) || [1, 1, 1, 1, 1, 1, 0])] };
    cfg.abre[6] = 1;
    esc.salvarLoja(empresaId, LOJA_MUTTI, cfg);
  }
  fixarUltraDomingoFechado(empresaId);
}
// ULTRA: Seg–Sáb, FECHA domingo. Corrige inclusive um estado anterior que a tinha aberta aos domingos.
function fixarUltraDomingoFechado(empresaId) {
  const l = esc.listarLojas(empresaId, CIDADE).find(x => x.loja_id === LOJA_ULTRA); if (!l) return;
  const abre = [...((l.config && l.config.abre) || [1, 1, 1, 1, 1, 1, 0])];
  if (abre[5] === 1 && abre[6] === 0) return;          // já está certo
  abre[5] = 1; abre[6] = 0;
  esc.salvarLoja(empresaId, LOJA_ULTRA, { ...l.config, abre });
}
function semearDomingo(empresaId, { aplicar } = {}) {
  const pCidade = poolCidade(empresaId), pTodos = poolTodos(empresaId);
  const naoCasou = new Set(), linhas = [];
  let ordem = 0;
  for (const [lojaId, roster, colSem] of [[LOJA_MUTTI, DOM_MUTTI, MUTTI_COL_SEM]]) {   // Ultra NÃO abre domingo
    const pLoja = poolLoja(empresaId, lojaId);
    for (const [vaga, nomes] of roster) {
      ordem++;
      nomes.forEach((nome, col) => {
        const n = String(nome || '').trim();
        if (!n) return;
        const sem = colSem[col]; if (!sem) return;
        const r = match(n, pLoja, pCidade, pTodos);
        if (!r || r.ambiguo) { naoCasou.add(n); return; }
        linhas.push({ lojaId, vaga, ordem, ciclo_semana: sem, colaborador_id: String(r.id) });
      });
    }
  }
  if (!aplicar) return { preview: true, linhas: linhas.length, naoCasou: [...naoCasou] };
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM esc_domingo_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, CIDADE);
    const ins = db.prepare(`INSERT INTO esc_domingo_vaga (empresa_id,cidade,vaga,ordem,ciclo_semana,colaborador_id,loja_id,atualizado_em)
      VALUES (?,?,?,?,?,?,?,datetime('now'))`);
    for (const l of linhas) ins.run(empresaId, CIDADE, l.vaga, l.ordem, l.ciclo_semana, l.colaborador_id, l.lojaId);
    db.prepare(`INSERT INTO esc_domingo_cfg (empresa_id,cidade,data_ancora,semana_ancora,ciclo_len,atualizado_em)
      VALUES (?,?,?,?,?,datetime('now'))
      ON CONFLICT(empresa_id,cidade) DO UPDATE SET data_ancora=excluded.data_ancora, semana_ancora=excluded.semana_ancora,
        ciclo_len=excluded.ciclo_len, atualizado_em=datetime('now')`).run(empresaId, CIDADE, ANCORA, SEM_ANCORA, CICLO);
  });
  tx();
  marcarAbreDomingo(empresaId);
  return { ok: true, linhas: linhas.length, naoCasou: [...naoCasou] };
}

// ── 4) SÁBADO: TODOS trabalham (Joe 2026-12-14). Não tem folga no sábado. Semeia esc_sabado_vaga com
// TODAS as pessoas ativas da cidade (Mutti + Ultra), cada uma no SEU horário de semana, em TODAS as
// semanas do ciclo. O gerador trata "sábado com rodízio" assim: quem está no roster trabalha (travado),
// o resto folga — como está TODO MUNDO, ninguém folga no sábado, e cada um aparece na sua faixa de
// horário. Precisa da âncora do ciclo (a Mutti semeia no domingo). Para a Ultra (que fecha domingo) isso
// é o único dia de rodízio; p/ a Mutti soma ao domingo. v2.0 (Postgres): esc_sabado_vaga (empresa,
// cidade, loja_id, vaga, ordem, ciclo_semana, colaborador_id, horario) — mesmo seed, 1 linha/pessoa/semana.
function semearSabadoEsplanada(empresaId) {
  const cfg = dom.getCfg(empresaId, CIDADE); if (!cfg) return { pulou: 'sem-ancora' };
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_sabado_vaga'").get()) return { pulou: 'sem-schema' };
  const ciclo = cfg.ciclo_len || CICLO;
  // TODOS os colaboradores ativos das lojas da cidade (é a população que o gerador enxerga) — assim ninguém
  // fica fora do roster e, portanto, ninguém folga no sábado. Horário vem do esc_pessoa quando houver.
  const pessoas = db.prepare(`SELECT c.id, c.loja_id loja, COALESCE(ep.horario_semana,'') hor
    FROM colaboradores c JOIN lojas l ON l.id=c.loja_id
    LEFT JOIN esc_pessoa ep ON ep.colaborador_id=c.id
    WHERE c.empresa_id=? AND l.cidade=? AND c.ativo=1`).all(empresaId, CIDADE);
  if (!pessoas.length) return { pulou: 'sem-pessoas' };
  const linhas = [];
  let ordem = 0;
  for (const p of pessoas) { ordem++; for (let s = 1; s <= ciclo; s++) linhas.push({ loja: p.loja, ordem, s, id: String(p.id), hor: p.hor || '' }); }
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, CIDADE);
    const ins = db.prepare(`INSERT INTO esc_sabado_vaga (empresa_id,cidade,loja_id,vaga,ordem,ciclo_semana,colaborador_id,horario)
      VALUES (?,?,?,?,?,?,?,?)`);
    for (const l of linhas) ins.run(empresaId, CIDADE, l.loja, 'Sábado', l.ordem, l.s, l.id, l.hor);
  });
  tx();
  return { ok: true, pessoas: pessoas.length, linhas: linhas.length };
}

// ── MOTO-TÁXI da cidade (Joe 2026-12-14: Genivaldo). Cobre folga de entregador não coberta. ──
function semearMotoTaxi(empresaId) {
  const existe = db.prepare('SELECT 1 FROM esc_moto_taxi WHERE empresa_id=? AND cidade=? AND UPPER(nome) LIKE ? LIMIT 1').get(empresaId, CIDADE, '%GENIVALDO%');
  if (existe) return { pulou: 'ja-existe' };
  db.prepare(`INSERT INTO esc_moto_taxi (id, empresa_id, cidade, nome, loja_id, telefone, ativo, criado_em)
    VALUES (?,?,?,?,?,?,1,datetime('now'))`).run(require('crypto').randomUUID(), empresaId, CIDADE, 'Genivaldo', null, '');
  return { criado: 'Genivaldo' };
}

// ── guards de boot (auto-cura por ESTADO, não por flag cega) ──
const dom = require('./escalaDomingos');
function temGente(empresaId) { return esc.listarPessoas(empresaId, CIDADE).length > 0; }

function semearSePreciso(empresaId) {
  const out = {};
  try {
    if (!temGente(empresaId)) return { pulou: 'sem-colaboradores' };
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_pessoa'").get()) return { pulou: 'sem-schema' };
    // Pessoas: re-semeia se a sentinela (Mutti com ≥20 pessoas com horário) ainda não bate.
    const comHor = db.prepare(`SELECT COUNT(*) n FROM esc_pessoa WHERE loja_base_id IN (?,?) AND horario_semana IS NOT NULL AND horario_semana<>''`).get(LOJA_MUTTI, LOJA_ULTRA).n;
    if (comHor < 25) { out.pessoas = semearPessoas(empresaId, { aplicar: true }); }
    // Domingo (só Mutti): semeia se a cidade ainda não tem rodízio; OU re-semeia se ainda houver vaga da
    // Ultra no domingo (estado antigo em que a Ultra abria domingo — Joe 2026-12-14 corrigiu).
    const temUltraDom = !!db.prepare('SELECT 1 FROM esc_domingo_vaga WHERE empresa_id=? AND cidade=? AND loja_id=? LIMIT 1').get(empresaId, CIDADE, LOJA_ULTRA);
    if (!dom.getCfg(empresaId, CIDADE) || temUltraDom) { out.domingo = semearDomingo(empresaId, { aplicar: true }); }
    else { fixarUltraDomingoFechado(empresaId); }       // garante Ultra Seg–Sáb mesmo sem re-semear
    // Sábado: TODOS trabalham. Semeia se a cidade ainda não tem rodízio de sábado.
    const temSab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_sabado_vaga'").get()
      && db.prepare('SELECT 1 FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=? LIMIT 1').get(empresaId, CIDADE);
    if (!temSab) { try { out.sabado = semearSabadoEsplanada(empresaId); } catch (e) { console.error('   ⚠️ sábado Esplanada:', e.message); } }
    // Turmas: cria se Mutti/Ultra ainda não têm turma; OU re-semeia POR HORÁRIO se ainda são as antigas
    // Abertura/Fechamento (Joe 2026-12-14 quer uma turma por faixa de horário real).
    const turmaAntiga = !!db.prepare("SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id IN (?,?) AND nome IN ('Abertura','Fechamento') LIMIT 1").get(empresaId, LOJA_MUTTI, LOJA_ULTRA);
    const temTurma = db.prepare('SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id IN (?,?) LIMIT 1').get(empresaId, LOJA_MUTTI, LOJA_ULTRA);
    if (!temTurma || turmaAntiga) { out.turmas = semearTurmasEsplanada(empresaId); }
    // Moto-táxi (idempotente): cadastra o Genivaldo se ainda não houver.
    try { out.motoTaxi = semearMotoTaxi(empresaId); } catch (e) { console.error('   ⚠️ moto-táxi Esplanada:', e.message); }
    if (out.pessoas) {
      console.log(`✅ escala Esplanada: ${out.pessoas.muda} pessoa(s) (horário+função).`);
      if (out.pessoas.naoCasou.length) console.log('   ⚠️ não casou:', out.pessoas.naoCasou.join(', '));
      if (out.pessoas.ambiguos.length) console.log('   ⚠️ ambíguo:', out.pessoas.ambiguos.join(' ; '));
    }
    if (out.turmas) console.log(`✅ escala Esplanada: ${out.turmas.criadas} turma(s) por horário.`);
    if (out.domingo) { console.log(`✅ escala Esplanada: domingo (só Mutti) ${out.domingo.linhas} vaga(s).`); if (out.domingo.naoCasou.length) console.log('   ⚠️ domingo não casou:', out.domingo.naoCasou.join(', ')); }
    if (out.sabado && out.sabado.ok) console.log(`✅ escala Esplanada: sábado TODOS trabalham — ${out.sabado.pessoas} pessoa(s).`);
    return out;
  } catch (e) { console.error('escala Esplanada: seed falhou —', e.message); return { erro: e.message }; }
}

module.exports = { semearPessoas, semearTurmasEsplanada, semearDomingo, semearSabadoEsplanada, semearSePreciso, CIDADE, MUTTI, ULTRA };

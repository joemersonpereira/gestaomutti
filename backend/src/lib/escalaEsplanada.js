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
  ['Paloma', 'Paloma Cardoso', 'Balcão', '08:00-13:00 / 15:30-18:30', 0],   // Joe 2026-12-14: fixo toda semana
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
// Quadro OFICIAL do domingo (foto do Joe 2026-12-14). Semanas: 13/12=1, 20/12=2, 27/12=3, 03/01=4, 10/01=5.
// Entrega 1/2 = apoio de entrega da ULTRA no domingo (Ultra fecha dom → essas pessoas cobrem a entrega na
// MUTTI). Renato saiu → vagas dele (sem 2 e 5, 1ª Atendente) ficam ABERTAS p/ o Joe designar substituto.
const DOM_MUTTI = [
  ['Atendente', ['Helder', '', 'Paloma', 'Helder', '']],              // Renato (sem 2,5) SAIU — vaga aberta
  ['Atendente', ['Isabelly', 'Vanderlei', 'Heleneide', 'Isabelly', 'Vanderlei']],  // Kalyane = Isabelly (cadastro)
  ['Atendente', ['Nayara', 'Ingrid', 'Rafaela Noronha', 'Nayara', 'Ingrid']],
  ['Atendente', ['Lorena', 'Lucilene', 'Valeria', 'Lorena', 'Lucilene']],          // Jucy = Lucilene (cadastro)
  ['Único 1', ['Jeferson', 'Caio Gabriel', 'Bianca', 'Jeferson', 'Caio Gabriel']],
  ['Único 3', ['Joilson', 'Vitor', 'Railan', 'Joilson', 'Vitor']],
  ['Caixa 1', ['Vanessa', 'Valdice', 'Maria Eduarda', 'Vanessa', 'Valdice']],
  ['Caixa 2', ['Yasmin Vieira', 'Guilherme', 'Elenildes', 'Davi Fiel', 'Guilherme']],
  ['Estagio 1', ['Yasmim Ribeiro', '', '', 'Yasmim Ribeiro', 'Yasmin Vieira']],
  ['Entrega 1', ['Andre Luis', 'Davi Fiel', '', '', '']],             // apoio entrega (Ultra na Mutti)
  ['Entrega 2', ['', 'Luiz Eduardo', 'Caio Matos', 'Andre Luis', 'Luiz Eduardo']],
];
const DOM_ULTRA = [
  ['Turno 1', ['Simone Bezerra', 'Simone Bezerra', 'Simone Bezerra', 'Simone Bezerra', 'Simone Bezerra']],
  ['Turno 1', ['Luiz Eduardo', 'Jaciane', 'Luiz Eduardo', 'Jaciane', 'Luiz Eduardo']],
  ['Turno 1', ['Joseane', 'Adeilton', 'Joseane', 'Adeilton', 'Joseane']],
  ['Turno 1', ['Edivania Bispo', 'Edivania Bispo', 'Edivania Bispo', 'Edivania Bispo', 'Edivania Bispo']],  // Vania = Edivania Bispo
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

// ── 4) SÁBADO: "sábado cheio" (Joe 2026-12-14). O quadro de folga TEM folgas específicas no sábado
// (Bianca 12/12, Jeferson 19/12, Caio+Vanderlei 26/12) — então NÃO é um rodízio que trava todo mundo
// trabalhando (isso ignoraria essas folgas, pois o rodízio de sábado sobrepõe folga travada). O certo:
// NÃO usar rodízio de sábado na Esplanada; travar as folgas do quadro (inclusive as de sábado) e deixar o
// gerador manter o sábado cheio via a penalidade folgaSabado (loja aberta no sábado sem rodízio → não cria
// folga nova no sábado, só respeita as travadas). Esta função só LIMPA o rodízio de sábado que uma versão
// anterior chegou a semear. v2.0 (Postgres): DELETE das esc_sabado_vaga da cidade + regra no gerador.
function limparSabadoEsplanada(empresaId) {
  try {
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_sabado_vaga'").get()) return { pulou: 'sem-schema' };
    const r = db.prepare('DELETE FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, CIDADE);
    return { removidas: r.changes };
  } catch (e) { return { erro: e.message }; }
}

// ── 4b) ROSTER DE SÁBADO per-pessoa (Joe 2026-12-14: "já deixar os turnos montados"). MUTTI = 2 turnos
// (manhã 07:00-13:30 / tarde 13:30-20:00) com composição: Paloma SEMPRE manhã (horário próprio dela),
// estagiários SEMPRE tarde 15:00-20:00, 2 caixas manhã / 1 tarde, 1 perfumista + 1 entregador + 1 online por
// turno (online = Bianca/Caio Gabriel/Jeferson), resto balcão dividido. ULTRA = quadro DOM_ULTRA (Turno 1 =
// manhã, Turno 2 = tarde; ⚠️ horário padrão = o da Mutti, Joe ajusta na tela). As folgas de SÁBADO do quadro
// (derivadas de FOLGAS_ESP) são respeitadas EXCLUINDO a pessoa do roster na semana do ciclo daquele sábado
// (o roster sobrepõe folga travada — linha 277 do gerador). Tudo editável na tela Sábados.
// v2.0 (Postgres): esc_sabado_vaga(ciclo_semana, colaborador_id, horario, loja_id) por semana do ciclo.
const MANHA_SAB = '07:00-13:30', TARDE_SAB = '13:30-20:00', PALOMA_SAB = '08:00-13:00 / 15:30-18:30', ESTAG_SAB = '15:00-20:00';
function semearSabadoEsplanada(empresaId) {
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_sabado_vaga'").get()) return { pulou: 'sem-schema' };
  const cfg = dom.getCfg(empresaId, CIDADE); if (!cfg) return { pulou: 'sem-cfg-domingo' };
  const imp = require('./escalaFolgasImport');
  const colabsCidade = esc.listarPessoas(empresaId, CIDADE).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const pCidadeSab = poolCidade(empresaId);             // p/ resolver ficha DUPLICADA (ex.: Simone ✔ERP)
  const idPorNome = (n) => {
    let r = imp.casar(n, colabsCidade, { estrito: true });
    if (r && r.ambiguo && new Set(r.ambiguo.map(a => nomeCore(a.nome))).size === 1) r = escolheDup(r.ambiguo, pCidadeSab);
    return r && !r.ambiguo ? String(r.id) : null;
  };

  // (A) MUTTI: monta times por função. assign[id] = {vaga, horario}
  const mutti = db.prepare(`SELECT ep.colaborador_id id, UPPER(c.nome) nome, COALESCE(ep.funcao_escala,'') f, ep.estagiario est
    FROM esc_pessoa ep JOIN colaboradores c ON c.id=ep.colaborador_id
    WHERE ep.empresa_id=? AND ep.loja_base_id=? AND ep.ativo=1`).all(empresaId, LOJA_MUTTI);
  const assign = {};                                   // id → {loja, vaga, horario}
  const ehOnline = (n) => /^BIANCA|^CAIO GABRIEL|^JEFERSON|^JEFFERSON/.test(n);
  const grp = { entreg: [], perf: [], caixa: [], online: [], outros: [] };
  for (const p of mutti) {
    if (p.est) { assign[p.id] = { loja: LOJA_MUTTI, vaga: 'Estágio', horario: ESTAG_SAB }; continue; }   // estagiário → tarde 15-20
    if (/^PALOMA/.test(p.nome)) { assign[p.id] = { loja: LOJA_MUTTI, vaga: 'Manhã', horario: PALOMA_SAB }; continue; } // Paloma pin manhã
    if (/entreg/i.test(p.f)) grp.entreg.push(p);
    else if (/perfum/i.test(p.f)) grp.perf.push(p);
    else if (/caixa/i.test(p.f)) grp.caixa.push(p);
    else if (ehOnline(p.nome)) grp.online.push(p);
    else grp.outros.push(p);
  }
  const byNome = (a, b) => a.nome.localeCompare(b.nome);
  const put = (p, manha) => { assign[p.id] = { loja: LOJA_MUTTI, vaga: manha ? 'Manhã' : 'Tarde', horario: manha ? MANHA_SAB : TARDE_SAB }; };
  grp.entreg.sort(byNome).forEach((p, i) => put(p, i % 2 === 0));     // 1 manhã, 1 tarde, alterna
  grp.perf.sort(byNome).forEach((p, i) => put(p, i % 2 === 0));       // 1 manhã, 1 tarde
  grp.caixa.sort(byNome).forEach((p, i) => put(p, i < 2));            // 2 primeiros manhã, resto tarde
  grp.online.sort(byNome).forEach((p, i) => put(p, i === 0));         // 1 manhã (1º), resto tarde
  grp.outros.sort(byNome).forEach((p, i) => put(p, i % 2 === 0));     // balcão/limpeza/operador: divide

  // (B) ULTRA: quadro DOM_ULTRA do Joe, com HORÁRIO por vaga (ele mandou com horário): Turno 1 = 07:30-13:00,
  // Turno 2 = 13:00-17:00, Estágio (Kaemilys) = 08:00-13:00, Caixa/aux. loja (Caio) = 09:00-14:00. As colunas
  // do quadro são os SÁBADOS 05/12…02/01 → semana do ciclo via semanaDoCiclo (NÃO o mapa do domingo).
  const ULTRA_SAB_DATAS = ['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26', '2027-01-02'];
  const horUltra = (vaga) => {
    const v = String(vaga).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (/turno 2/.test(v)) return '13:00-17:00';
    if (/estag/.test(v)) return '08:00-13:00';
    if (/caixa/.test(v)) return '09:00-14:00';
    return '07:30-13:00';                               // Turno 1 / Atendente manhã / Farmacêutica
  };
  const ultraPorSem = {};
  for (let k = 0; k < ULTRA_SAB_DATAS.length; k++) {
    const sem = dom.semanaDoCiclo(cfg, ULTRA_SAB_DATAS[k]);
    const linhas = [];
    for (const [vaga, nomes] of DOM_ULTRA) {
      const nome = nomes[k]; if (!nome) continue;
      const id = idPorNome(nome); if (!id) continue;
      linhas.push({ id, vaga, horario: horUltra(vaga) });
    }
    ultraPorSem[sem] = linhas;
  }

  // (C) FOLGAS de SÁBADO do quadro → excluir da semana do ciclo. Deriva de FOLGAS_ESP as datas que caem no sábado.
  const excl = {};                                      // sem → Set(id)
  for (const [nome, isosCsv] of Object.entries(FOLGAS_ESP)) {
    for (const iso of isosCsv.split(',')) {
      const [y, m, d] = iso.split('-').map(Number);
      if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() !== 6) continue;   // 6 = sábado
      const id = idPorNome(nome); if (!id) continue;
      const sem = dom.semanaDoCiclo(cfg, iso);
      (excl[sem] = excl[sem] || new Set()).add(id);
    }
  }

  // (D) grava esc_sabado_vaga por semana do ciclo (1..CICLO), excluindo folgas de sábado.
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM esc_sabado_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, CIDADE);
    const ins = db.prepare(`INSERT INTO esc_sabado_vaga (empresa_id,cidade,loja_id,vaga,ordem,ciclo_semana,colaborador_id,horario,atualizado_em)
      VALUES (?,?,?,?,?,?,?,?,datetime('now'))`);
    let n = 0;
    for (let sem = 1; sem <= CICLO; sem++) {
      const fora = excl[sem] || new Set();
      let ord = 0;
      for (const [id, a] of Object.entries(assign)) { if (fora.has(id)) continue; ins.run(empresaId, CIDADE, a.loja, a.vaga, ord++, sem, id, a.horario); n++; }
      for (const l of (ultraPorSem[sem] || [])) { if (fora.has(l.id)) continue; ins.run(empresaId, CIDADE, LOJA_ULTRA, l.vaga, ord++, sem, l.id, l.horario); n++; }
    }
    return n;
  });
  const linhas = tx();
  return { ok: true, linhas, muttiManha: Object.values(assign).filter(a => a.vaga === 'Manhã').length, muttiTarde: Object.values(assign).filter(a => a.vaga === 'Tarde').length, estag: Object.values(assign).filter(a => a.vaga === 'Estágio').length };
}

// ── 5) TURMAS DE SÁBADO da MUTTI (Joe 2026-12-14): 2 turnos OFICIAIS. Manhã 07:00–13:30, Tarde 13:30–20:00.
// Composição: 2 caixas manhã / 1 tarde; 1 perfumista, 1 entregador e 1 online em CADA turno (online = Bianca/
// Caio/Jeferson, marcados tambem_online). Oficiais → o gerador garante a composição e dispara alerta quando
// uma folga deixa o turno abaixo do mínimo; mantém o sábado staffado e OTIMIZA as folgas. v2.0 (Postgres):
// esc_turma com dias_json só sábado, faixas_json [{inicio,fim}], min_func_json, oficial=1.
function semearTurmasSabadoEsplanada(empresaId) {
  const ins = db.prepare(`INSERT INTO esc_turma (empresa_id, loja_id, nome, inicio, fim, dias_json, min_func_json, faixas_json, ordem, ativo, oficial)
    VALUES (?,?,?,?,?,?,?,?,?,1,1)`);
  const SAB = '[0,0,0,0,0,1,0]';
  db.prepare("DELETE FROM esc_turma WHERE empresa_id=? AND loja_id=? AND nome LIKE 'Sábado %'").run(empresaId, LOJA_MUTTI);
  ins.run(empresaId, LOJA_MUTTI, 'Sábado manhã', '07:00', '13:30', SAB,
    JSON.stringify({ Caixa: 2, Perfumaria: 1, Entregador: 1, Online: 1 }), JSON.stringify([{ inicio: '07:00', fim: '13:30' }]), 90);
  ins.run(empresaId, LOJA_MUTTI, 'Sábado tarde', '13:30', '20:00', SAB,
    JSON.stringify({ Caixa: 1, Perfumaria: 1, Entregador: 1, Online: 1 }), JSON.stringify([{ inicio: '13:30', fim: '20:00' }]), 91);
  // ONLINE no sábado = Bianca / Caio / Jeferson (balconistas habilitados). Marca tambem_online p/ satisfazerem
  // o mínimo Online das turmas. Idempotente.
  const upOnline = db.prepare(`UPDATE esc_pessoa SET tambem_online=1 WHERE empresa_id=? AND colaborador_id IN
    (SELECT id FROM colaboradores WHERE empresa_id=? AND loja_id=? AND (UPPER(nome) LIKE 'BIANCA%' OR UPPER(nome) LIKE 'CAIO GABRIEL%' OR UPPER(nome) LIKE 'JEFERSON%' OR UPPER(nome) LIKE 'JEFFERSON%'))`);
  const onl = upOnline.run(empresaId, empresaId, LOJA_MUTTI);
  return { turmas: 2, online: onl.changes };
}

// ── 6) HORÁRIO da PALOMA (Joe 2026-12-14): 08:00–13:00 / 15:30–18:30, todas as semanas (inclusive sábado,
// sempre no turno da manhã). Atualiza direto o esc_pessoa (o import pode ter trazido outro horário). Idempotente.
function fixarHorarioPaloma(empresaId) {
  const HOR = '08:00-13:00 / 15:30-18:30';
  const r = db.prepare(`UPDATE esc_pessoa SET horario_semana=?, atualizado_em=datetime('now')
    WHERE empresa_id=? AND loja_base_id=? AND colaborador_id IN
      (SELECT id FROM colaboradores WHERE empresa_id=? AND loja_id=? AND UPPER(nome) LIKE 'PALOMA%')
      AND COALESCE(horario_semana,'')<>?`).run(HOR, empresaId, LOJA_MUTTI, empresaId, LOJA_MUTTI, HOR);
  return { paloma: r.changes };
}

// ── 7) FOLGAS OFICIAIS do mês (quadro do Joe 2026-12-14): Mutti + Ultra. Trava as folgas na grade (células
// manuais); o gerador respeita e completa o 5x2 (acrescenta folga onde faltar). Nomes disambiguados (Caio
// Gabriel×Caio Matos etc.). Dez/2026 e Jan/2027. casar() reaproveita o matcher do import (aliases). O que não
// casar (ex.: Greici/Gleice, Juliana, Railan — cadastro pendente) é reportado e fica de fora até cadastrar.
// v2.0 (Postgres): esc_grade célula manual t='folga' nas datas; mesmo matcher por nome.
const FOLGAS_ESP = {
  // MUTTI
  'Juliana': '2026-12-03', 'Vanessa': '2026-12-04',
  'Valdice': '2026-12-07,2026-12-17', 'Nayara': '2026-12-07,2026-12-15',
  'Greice Kelly': '2026-12-08,2026-12-18', 'Rafaela Noronha': '2026-12-08,2026-12-09',  // Greici/Gleice = Greice Kelly dos Santos
  'Railan': '2026-12-09,2026-12-10,2026-12-22', 'Vitor': '2026-12-09,2026-12-11',
  'Lucilene': '2026-12-10,2026-12-11,2026-12-22', 'Bianca': '2026-12-12,2026-12-14',    // Jucy = Lucilene
  'Yasmin Vieira': '2026-12-12', 'Isabelly': '2026-12-14', 'Davi Fiel': '2026-12-15',   // Kalyane = Isabelly
  'Ingrid': '2026-12-16,2026-12-17', 'Lorena': '2026-12-16,2026-12-23',
  'Guilherme': '2026-12-18,2026-12-28', 'Jeferson': '2026-12-19,2026-12-21', 'Helder': '2026-12-21',
  'Heleneide': '2026-12-23,2026-12-24', 'Vanderlei': '2026-12-24,2026-12-26',
  'Caio Gabriel': '2026-12-26,2026-12-28', 'Maria Eduarda': '2026-12-29',
  // ULTRA (Andre cobre; folga = quem está na coluna Atendimento)
  'Jaciane': '2026-12-07,2026-12-24,2027-01-02', 'Adeilton': '2026-12-08,2026-12-14,2026-12-21',
  'Luiz Eduardo': '2026-12-09,2026-12-17', 'Joseane': '2026-12-10,2026-12-15,2026-12-22',
  'Edivania Bispo': '2026-12-11,2026-12-16,2026-12-29', 'Simone Bezerra': '2026-12-12,2026-12-18,2026-12-23',  // Vania = Edivania Bispo (cadastro Ultra; ≠ Edvania Carvalho de ER)
  'Andre Luis': '2026-12-30,2027-01-01', 'Caio Matos': '2026-12-19,2026-12-28,2026-12-31',
  'Ana Clara': '2027-01-02',
};
function semearFolgasEsplanada(empresaId) {
  const imp = require('./escalaFolgasImport');
  const gen = require('./escalaGerador');
  const colabs = esc.listarPessoas(empresaId, CIDADE).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  if (!colabs.length) return { pulou: 'sem-pessoas' };
  const pCidade = poolCidade(empresaId);                 // p/ resolver ficha DUPLICADA (ex.: Simone ✔ERP)
  const porMes = {}; const naoCasou = [];               // "ano-mes" → { id: Set(iso) }
  for (const [nome, isosCsv] of Object.entries(FOLGAS_ESP)) {
    let r = imp.casar(nome, colabs, { estrito: true });
    // ficha duplicada (mesmo nome 2x) → ambíguo só por isso: resolve pela do ERP.
    if (r && r.ambiguo && new Set(r.ambiguo.map(a => nomeCore(a.nome))).size === 1) r = escolheDup(r.ambiguo, pCidade);
    if (!r || r.ambiguo) { naoCasou.push(nome + (r && r.ambiguo ? ' (ambíguo)' : '')); continue; }
    for (const iso of isosCsv.split(',')) {
      const k = iso.slice(0, 7);
      ((porMes[k] = porMes[k] || {})[String(r.id)] = porMes[k][String(r.id)] || new Set()).add(iso);
    }
  }
  let aplicadas = 0;
  for (const k of Object.keys(porMes)) { const [ano, mes] = k.split('-').map(Number); aplicadas += (gen.importarFolgas(empresaId, CIDADE, ano, mes, porMes[k]) || {}).aplicadas || 0; }
  return { ok: true, aplicadas, naoCasou };
}

// ── DESLIGADOS (Joe 2026-12-14): tira da escala (esc_pessoa.ativo=0) quem saiu — Renato Ferreira, Lucas
// Vinicius, Renato Santos. UPSERT (funciona mesmo p/ quem não tem linha de extensão: insere ativo=0). Não
// mexe no cadastro de colaboradores (ERP). Idempotente. v2.0: esc_pessoa.ativo=false por colaborador.
const SAIDOS_ESP = ['RENATO FERREIRA%', 'LUCAS VINICIUS%', 'RENATO SANTOS DE LIMA%'];
function desativarSaidosEsplanada(empresaId) {
  const ins = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, ativo, atualizado_em)
    VALUES (?,?,?,0,datetime('now')) ON CONFLICT(colaborador_id) DO UPDATE SET ativo=0, atualizado_em=datetime('now')`);
  let n = 0;
  for (const like of SAIDOS_ESP) {
    const colabs = db.prepare(`SELECT id, loja_id FROM colaboradores WHERE empresa_id=? AND ativo=1 AND UPPER(nome) LIKE ?`).all(empresaId, like);
    for (const c of colabs) { ins.run(c.id, empresaId, c.loja_id || LOJA_MUTTI); n++; }
  }
  return { desativados: n };
}

// ── ESTAGIÁRIOS sem horário (Joe 2026-12-14: "coloque os horários desses estagiários"): UPSERT horário+
// disponibilidade (5h) p/ os estagiários da Mutti Esplanada que estavam sem. Hora base editável na tela Pessoas.
const ESTAG_HOR_ESP = {
  'MARIA ANTONIA DOS SANTOS CRUZ%': '13:00-18:00',
  'RAILAN RIBEIRO DOS SANTOS%': '15:00-20:00',
  'RAFAELA DOS SANTOS NASCIMENTO%': '08:00-13:00',
};
// ── HORÁRIOS que o match por nome deixou vazio em prod (Joe 2026-12-14, quadro oficial dez/2026):
// Heleneide, Guilherme e Jeferson apareciam "—" porque não casaram no semearPessoas. UPSERT do horário
// de cadastro (com intervalo), sem tocar função/estagiário. Hora editável na tela Pessoas depois.
const HORARIO_FALTA_ESP = {
  'HELENEIDE SENA%': '07:00-11:00 / 13:00-17:00',
  'GUILHERME CINACCHI%': '09:00-13:00 / 17:00-21:00',
  'JEFERSON CONCEICAO%': '09:00-13:00 / 16:30-20:30',
};
function semearHorarioFaltanteEsplanada(empresaId) {
  const ins = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, horario_semana, disponibilidade, ativo, atualizado_em)
    VALUES (?,?,?,?,?,1,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET horario_semana=excluded.horario_semana, disponibilidade=excluded.disponibilidade, atualizado_em=datetime('now')`);
  let n = 0;
  for (const [like, hor] of Object.entries(HORARIO_FALTA_ESP)) {
    const c = db.prepare(`SELECT id FROM colaboradores WHERE empresa_id=? AND ativo=1 AND UPPER(nome) LIKE ? LIMIT 1`).get(empresaId, like);
    if (c) { ins.run(c.id, empresaId, LOJA_MUTTI, hor, hor); n++; }
  }
  return { horarios: n };
}
function semearEstagiariosHorarioEsplanada(empresaId) {
  const ins = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, estagiario, horario_semana, disponibilidade, ativo, atualizado_em)
    VALUES (?,?,?,1,?,?,1,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET estagiario=1, horario_semana=excluded.horario_semana, disponibilidade=excluded.disponibilidade, atualizado_em=datetime('now')`);
  let n = 0;
  for (const [like, hor] of Object.entries(ESTAG_HOR_ESP)) {
    const c = db.prepare(`SELECT id FROM colaboradores WHERE empresa_id=? AND ativo=1 AND UPPER(nome) LIKE ? LIMIT 1`).get(empresaId, like);
    if (c) { ins.run(c.id, empresaId, LOJA_MUTTI, hor, hor); n++; }
  }
  return { estagiarios: n };
}

// ── COBERTURA da ULTRA Esplanada (Joe 2026-12-14: "André cobre o balcão e Aline a perfumista — mas André e
// Aline cobrem SÓ as folgas da Ultra; os volantes da Mutti Esplanada cobrem SÓ a Mutti"). Marca André (Balcão)
// e Aline (Perfumaria) como VOLANTES com loja-base ULTRA Esplanada. O não-cruza-loja (Mutti↔Ultra) é tratado
// no route /grade (volante só flutua dentro da própria loja na Esplanada). UPSERT.
function semearCoberturaEsplanada(empresaId) {
  const ins = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, volante, funcao_escala, ativo, atualizado_em)
    VALUES (?,?,?,1,?,1,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET loja_base_id=excluded.loja_base_id, volante=1, funcao_escala=excluded.funcao_escala, ativo=1, atualizado_em=datetime('now')`);
  const alvos = [['ANDRÉ LUIS SANTOS%', 'Balcão'], ['ANDRE LUIS SANTOS%', 'Balcão'], ['ALINE FERREIRA DOS SANTOS%', 'Perfumaria']];
  let n = 0;
  for (const [like, func] of alvos) {
    const c = db.prepare(`SELECT id FROM colaboradores WHERE empresa_id=? AND ativo=1 AND UPPER(nome) LIKE ? LIMIT 1`).get(empresaId, like);
    if (c) { ins.run(c.id, empresaId, LOJA_ULTRA, func); n++; }
  }
  return { cobertura: n };
}

// ── SUBSTITUTAS de CAIXA (Joe 2026-12-14: "Rafaela e Juliana podem substituir o caixa, são estagiárias
// que já sabem; eu acerto um extra por fora"). Marca as duas estagiárias com tambem_caixa + cobre_efetivo:
// assim CONTAM como caixa quando trabalham (gerador linhas 383/386: estagiário só conta se cobre_efetivo),
// cobrindo a folga do caixa fixo SEM precisar ser volante. Continuam estagiárias (6x1, horário mantido). UPSERT.
function semearSubstitutoCaixaEsplanada(empresaId) {
  const ins = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, estagiario, tambem_caixa, cobre_efetivo, ativo, atualizado_em)
    VALUES (?,?,?,1,1,1,1,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET estagiario=1, tambem_caixa=1, cobre_efetivo=1, ativo=1, atualizado_em=datetime('now')`);
  const alvos = ['RAFAELA DOS SANTOS NASCIMENTO%', 'JULIANA SANTOS DE SOUZA%'];
  let n = 0;
  for (const like of alvos) {
    const c = db.prepare(`SELECT id FROM colaboradores WHERE empresa_id=? AND ativo=1 AND UPPER(nome) LIKE ? LIMIT 1`).get(empresaId, like);
    if (c) { ins.run(c.id, empresaId, LOJA_MUTTI); n++; }
  }
  return { substitutas: n };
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
    try { out.saidos = desativarSaidosEsplanada(empresaId); } catch (e) { console.error('   ⚠️ desligados:', e.message); }   // Renato/Lucas saíram — fora antes de rostear
    // Estagiários sem horário + cobertura (André/Aline na Ultra): semeia 1x (flag) — depois a tela manda.
    const FLAG_AJ = 'esc_esp_ajustes_v1';
    if (!db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_AJ)) {
      try {
        out.estagiarios = semearEstagiariosHorarioEsplanada(empresaId);
        out.cobertura = semearCoberturaEsplanada(empresaId);
        db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG_AJ, new Date().toISOString().slice(0, 10));
      } catch (e) { console.error('   ⚠️ ajustes Esplanada:', e.message); }
    }
    // Domingo (só Mutti): semeia se a cidade ainda não tem rodízio; OU re-semeia se ainda houver vaga da
    // Ultra no domingo (estado antigo em que a Ultra abria domingo — Joe 2026-12-14 corrigiu).
    const temUltraDom = !!db.prepare('SELECT 1 FROM esc_domingo_vaga WHERE empresa_id=? AND cidade=? AND loja_id=? LIMIT 1').get(empresaId, CIDADE, LOJA_ULTRA);
    if (!dom.getCfg(empresaId, CIDADE) || temUltraDom) { out.domingo = semearDomingo(empresaId, { aplicar: true }); }
    else { fixarUltraDomingoFechado(empresaId); }       // garante Ultra Seg–Sáb mesmo sem re-semear
    // Sábado: roster per-pessoa (Mutti 2 turnos montados + Ultra do quadro DOM_ULTRA), respeitando folgas de
    // sábado do quadro. Semeia 1x (flag) — substitui o rodízio antigo "todos trabalham"; depois a tela manda
    // (não sobrescreve edição). Bump a chave p/ re-semear numa correção.
    const FLAG_SAB = 'esc_esp_sabado_roster_v1';
    if (!db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_SAB)) {
      try {
        out.sabado = semearSabadoEsplanada(empresaId);
        if (out.sabado && out.sabado.ok) db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG_SAB, new Date().toISOString().slice(0, 10));
      } catch (e) { console.error('   ⚠️ sábado Esplanada:', e.message); }
    }
    // Turmas: cria se Mutti/Ultra ainda não têm turma; OU re-semeia POR HORÁRIO se ainda são as antigas
    // Abertura/Fechamento (Joe 2026-12-14 quer uma turma por faixa de horário real).
    const turmaAntiga = !!db.prepare("SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id IN (?,?) AND nome IN ('Abertura','Fechamento') LIMIT 1").get(empresaId, LOJA_MUTTI, LOJA_ULTRA);
    const temTurma = db.prepare('SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id IN (?,?) LIMIT 1').get(empresaId, LOJA_MUTTI, LOJA_ULTRA);
    if (!temTurma || turmaAntiga) { out.turmas = semearTurmasEsplanada(empresaId); }
    // Turmas de SÁBADO (2 turnos oficiais) + Paloma 08:00-13:00/15:30-18:30. Idempotentes.
    try { out.turmasSab = semearTurmasSabadoEsplanada(empresaId); } catch (e) { console.error('   ⚠️ turmas sábado:', e.message); }
    try { out.paloma = fixarHorarioPaloma(empresaId); } catch (e) { console.error('   ⚠️ Paloma:', e.message); }
    // Folgas oficiais do mês (quadro do Joe) — trava 1x. Bump a chave p/ reaplicar numa correção futura.
    const FLAG_FOLGAS = 'esc_esp_folgas_dez2026_v1';
    if (!db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_FOLGAS)) {
      try {
        out.folgas = semearFolgasEsplanada(empresaId);
        db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG_FOLGAS, new Date().toISOString().slice(0, 10));
      } catch (e) { console.error('   ⚠️ folgas Esplanada:', e.message); }
    }
    // Horários que não casaram em prod (Heleneide/Guilherme/Jeferson) — trava 1x (flag); depois a tela manda.
    const FLAG_HORF = 'esc_esp_hor_falta_v1';
    if (!db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_HORF)) {
      try {
        out.horFalta = semearHorarioFaltanteEsplanada(empresaId);
        db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG_HORF, new Date().toISOString().slice(0, 10));
      } catch (e) { console.error('   ⚠️ horários faltantes Esplanada:', e.message); }
    }
    // Substitutas de caixa (Rafaela/Juliana estagiárias) — trava 1x (flag); depois a tela manda.
    const FLAG_SUBST = 'esc_esp_subst_caixa_v1';
    if (!db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_SUBST)) {
      try {
        out.substCaixa = semearSubstitutoCaixaEsplanada(empresaId);
        db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG_SUBST, new Date().toISOString().slice(0, 10));
      } catch (e) { console.error('   ⚠️ substitutas caixa Esplanada:', e.message); }
    }
    // Moto-táxi (idempotente): cadastra o Genivaldo se ainda não houver.
    try { out.motoTaxi = semearMotoTaxi(empresaId); } catch (e) { console.error('   ⚠️ moto-táxi Esplanada:', e.message); }
    if (out.pessoas) {
      console.log(`✅ escala Esplanada: ${out.pessoas.muda} pessoa(s) (horário+função).`);
      if (out.pessoas.naoCasou.length) console.log('   ⚠️ não casou:', out.pessoas.naoCasou.join(', '));
      if (out.pessoas.ambiguos.length) console.log('   ⚠️ ambíguo:', out.pessoas.ambiguos.join(' ; '));
    }
    if (out.turmas) console.log(`✅ escala Esplanada: ${out.turmas.criadas} turma(s) por horário.`);
    if (out.domingo) { console.log(`✅ escala Esplanada: domingo (só Mutti) ${out.domingo.linhas} vaga(s).`); if (out.domingo.naoCasou.length) console.log('   ⚠️ domingo não casou:', out.domingo.naoCasou.join(', ')); }
    if (out.turmasSab) console.log(`✅ escala Esplanada: 2 turmas de sábado (online marcados: ${out.turmasSab.online}).`);
    if (out.sabado && out.sabado.ok) console.log(`✅ escala Esplanada: roster de sábado — Mutti manhã ${out.sabado.muttiManha}/tarde ${out.sabado.muttiTarde}/estág ${out.sabado.estag} + Ultra; ${out.sabado.linhas} linha(s).`);
    if (out.folgas && out.folgas.ok) { console.log(`✅ escala Esplanada: ${out.folgas.aplicadas} folga(s) do quadro travadas.`); if (out.folgas.naoCasou.length) console.log('   ⚠️ folga não casou (cadastro pendente):', out.folgas.naoCasou.join(', ')); }
    return out;
  } catch (e) { console.error('escala Esplanada: seed falhou —', e.message); return { erro: e.message }; }
}

module.exports = { semearPessoas, semearTurmasEsplanada, semearDomingo, semearTurmasSabadoEsplanada, semearSabadoEsplanada, fixarHorarioPaloma, semearFolgasEsplanada, desativarSaidosEsplanada, semearEstagiariosHorarioEsplanada, semearHorarioFaltanteEsplanada, semearCoberturaEsplanada, semearSubstitutoCaixaEsplanada, semearSePreciso, CIDADE, MUTTI, ULTRA };

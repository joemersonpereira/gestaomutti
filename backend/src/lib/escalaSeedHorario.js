// escalaSeedHorario.js — Joe 2026-12-09: "suba os turnos sem eu precisar subir planilha".
// Importa os HORÁRIOS-BASE (esc_pessoa.horario_semana) a partir da planilha padrão EMBUTIDA no deploy
// (src/db/seeds/escala/horario-padrao.xlsx), casando pelos nomes dos colaboradores. Roda UMA vez por
// empresa (marca em configuracoes) e é idempotente — o import só LIGA dado, nunca apaga o que a gestão
// editou depois. Assim, os turnos "sobem sozinhos" no 1º boot após o deploy, sem upload manual.
//
// Por que seed (e não migration): migration não semeia (regra do projeto) e, principalmente, o
// casamento de nome→colaborador precisa do cadastro COMPLETO de produção, que só existe no banco vivo.
//
// NÃO cria turmas automaticamente: as faixas são por pessoa (cada um tem o seu horário) e inventar
// turmas disso geraria "turnos descobertos" falsos. A contagem por turno fica para um passo à parte.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// Mesmo desenho: um job de boot (ou comando `npm run seed:escala`) lê o .xlsx versionado, casa por nome
// contra `colaboradores` e faz UPSERT em `esc_pessoa (horario_semana, disponibilidade, volante, ...)`
// com a MESMA cláusula "só liga, nunca desliga". Guardar o "já rodou" em `configuracoes(empresa,chave)`.
const fs = require('fs');
const path = require('path');
const db = require('../db/connection');
const imp = require('./escalaHorarioImport');

// v2 (Joe 2026-12-09): import AUTORITATIVO (zera a escala das lojas da planilha e reconstrói) + função só da
// coluna A. Trocar a versão faz o seed rodar DE NOVO no próximo boot, limpando a escala antiga gravada no v1.
// v4 (Joe 2026-12-09): mínimo OPERACIONAL (floor pool×5/7) + separação dos 4 tipos de estagiário +
// volante também-caixa. Bumpar a versão força o seed re-rodar no boot aplicando a lógica nova (sem a
// versão o servidor pulava com "já feito" e a escala velha ficava). O boot também regenera a grade.
const FLAG = 'escala_seed_horario_v4';
const ARQ = path.join(__dirname, '..', 'db', 'seeds', 'escala', 'horario-padrao.xlsx');

function jaFez(empresaId) {
  return !!db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG);
}
function marca(empresaId, resumo) {
  db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?)
    ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG, String(resumo || '1'));
}

const toMin = h => { const m = String(h || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const toHHMM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// divide a faixa "07:30-11:30 / 13:00-17:00" (ou "14:00-22:00") nos 2 turnos (manhã/tarde).
function turnos(faixa) {
  const partes = String(faixa || '').split('/').map(s => s.trim()).filter(Boolean);
  const par = p => { const m = p.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/); return m ? { ini: toMin(m[1]), fim: toMin(m[2]) } : null; };
  const a = par(partes[0] || ''), b = par(partes[1] || '');
  if (a && b) return { manha: a, tarde: b };
  const u = a || b; if (!u) return { manha: null, tarde: null };
  return u.ini < 13 * 60 ? { manha: u, tarde: null } : { manha: null, tarde: u }; // turno único: antes das 13h = abertura
}

// Cria 2 TURMAS por loja (Abertura / Fechamento) com o MÍNIMO por função vindo da contagem da planilha:
// balcão, caixa, online e entregador seguem os 2 turnos; perfumaria/operador entram onde estão; estagiário
// (mão-extra flexível) NÃO entra no mínimo. Só cria onde a loja ainda não tem turma (não sobrescreve).
function semearTurmas(empresaId, casados, opts = {}) {
  const getLoja = db.prepare('SELECT loja_id FROM colaboradores WHERE id=?');
  const temTurma = db.prepare('SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id=? LIMIT 1');
  if (opts.autoritativo) {
    // a planilha manda: apaga as turmas das lojas que ela cobre, pra recriar com a necessidade correta.
    const lojas = [...new Set((casados || []).map(c => c.loja).filter(Boolean))];
    if (lojas.length) db.prepare(`DELETE FROM esc_turma WHERE empresa_id=? AND loja_id IN (${lojas.map(() => '?').join(',')})`).run(empresaId, ...lojas);
  }
  if (opts.porHorario) return semearTurmasPorHorario(empresaId, casados, opts, { getLoja, temTurma });
  const ins = db.prepare(`INSERT INTO esc_turma (empresa_id, loja_id, nome, inicio, fim, dias_json, min_func_json, ordem, ativo)
    VALUES (?,?,?,?,?,?,?,?,1)`);
  // por loja: envelope de horário e contagem de função por turno
  const L = {}; // loja -> { ab:{ini,fim,func{}}, fe:{ini,fim,func{}} }
  for (const c of casados || []) {
    if (c.estagiario) continue;                       // mão-extra flexível não entra no mínimo da turma
    // loja = a da ESCALA (seção da planilha); só cai no cadastro se a planilha não trouxe loja
    let loja = c.loja; if (!loja) { const lj = getLoja.get(c.id); loja = lj && lj.loja_id; } if (!loja) continue;
    const t = turnos(c.horario); const bucket = (L[loja] = L[loja] || { ab: { ini: null, fim: null, func: {} }, fe: { ini: null, fim: null, func: {} } });
    const add = (slot, tr) => {
      if (!tr) return;
      if (slot.ini == null || tr.ini < slot.ini) slot.ini = tr.ini;
      if (slot.fim == null || tr.fim > slot.fim) slot.fim = tr.fim;
      // necessidade = SÓ a função de operação (col A). Online/Entrega só contam na loja que REALMENTE os tem
      // (o hub ER2); não adicionar Online/Caixa por "também-online" (isso vinha da coluna Domingo e inflava).
      if (c.funcao) slot.func[c.funcao] = (slot.func[c.funcao] || 0) + 1;
    };
    add(bucket.ab, t.manha); add(bucket.fe, t.tarde);
  }
  let criadas = 0; const resumo = [];
  const tx = db.transaction(() => {
    for (const loja of Object.keys(L)) {
      if (temTurma.get(empresaId, loja)) continue;    // loja já tem turma cadastrada: respeita
      const dias = '[1,1,1,1,1,1,0]';                 // seg–sáb (domingo tem rodízio próprio)
      const b = L[loja]; let ordem = 0;
      for (const [slot, nome] of [[b.ab, 'Abertura'], [b.fe, 'Fechamento']]) {
        if (slot.ini == null || !Object.keys(slot.func).length) continue;
        // MÍNIMO OPERACIONAL (quantos PRECISAM estar juntos no turno), NÃO o headcount da planilha.
        // Joe 2026-12-09: "se são 2 por turno já está contemplado"; "não precisa de 4 balcão". O pool da
        // planilha (ex.: 4 balcão) rotaciona folgas 5x2 → o nº sustentável presente é floor(pool×5/7).
        // Pool 4 → 2; 3 → 2; 2 → 1. Isso MATA os "turnos descobertos" falsos (era impossível ter 4 todo
        // dia) e impede o gerador de empurrar volante pra loja que, no operacional, já está contemplada.
        // É só o PADRÃO — dá pra ajustar o nº por função de cada turma na aba Turmas.
        const min = {}; for (const f of Object.keys(slot.func)) min[f] = Math.max(1, Math.floor(slot.func[f] * 5 / 7));
        ins.run(empresaId, loja, nome, toHHMM(slot.ini), toHHMM(slot.fim), dias, JSON.stringify(min), ordem++);
        criadas++; resumo.push(`${loja}/${nome} ${toHHMM(slot.ini)}-${toHHMM(slot.fim)} ${JSON.stringify(min)}`);
      }
    }
  });
  tx();
  return { criadas, resumo };
}

// MODO POR HORÁRIO (Joe 2026-12-14): uma turma por FAIXA real de horário, em vez de só Abertura/Fechamento.
// Agrupa as pessoas pelo horário (string) e cria um card por turno real, com as faixas certas (faixas_json)
// e o mínimo operacional (floor pool×5/7) por função. São turmas NORMAIS (informativas): o gerador NÃO as
// força — só OFICIAL/OPCIONAL/Estágio entram na geração — então ficam como retrato dos turnos reais na aba
// Turmas (o Joe marca 🔒 Oficial nas que quer garantir). v2.0 (Postgres): esc_turma com faixas_json =
// jsonb [{inicio,fim}]; mesma derivação (GROUP BY horario_semana por loja).
function semearTurmasPorHorario(empresaId, casados, opts, { getLoja, temTurma }) {
  const insF = db.prepare(`INSERT INTO esc_turma (empresa_id, loja_id, nome, inicio, fim, dias_json, min_func_json, faixas_json, ordem, ativo)
    VALUES (?,?,?,?,?,?,?,?,?,1)`);
  const byLoja = {};                                  // loja -> { horarioKey -> {fx,ini,fim,func{}} }
  for (const c of casados || []) {
    if (c.estagiario) continue;                       // mão-extra flexível não vira turma
    let loja = c.loja; if (!loja) { const lj = getLoja.get(c.id); loja = lj && lj.loja_id; } if (!loja) continue;
    const key = String(c.horario || '').trim(); if (!key) continue;
    const t = turnos(key); const fx = [t.manha, t.tarde].filter(Boolean); if (!fx.length) continue;
    const g = (byLoja[loja] = byLoja[loja] || {});
    const slot = (g[key] = g[key] || { fx, ini: null, fim: null, func: {} });
    for (const f of fx) { if (slot.ini == null || f.ini < slot.ini) slot.ini = f.ini; if (slot.fim == null || f.fim > slot.fim) slot.fim = f.fim; }
    if (c.funcao) slot.func[c.funcao] = (slot.func[c.funcao] || 0) + 1;
  }
  let criadas = 0; const resumo = [];
  const tx = db.transaction(() => {
    for (const loja of Object.keys(byLoja)) {
      if (!opts.autoritativo && temTurma.get(empresaId, loja)) continue;   // respeita loja já cadastrada
      const dias = '[1,1,1,1,1,1,0]';                 // seg–sáb (domingo/sábado têm rodízio próprio)
      const grupos = Object.entries(byLoja[loja]).sort((a, b) => (a[1].ini || 0) - (b[1].ini || 0));
      let ordem = 0;
      for (const [key, slot] of grupos) {
        if (slot.ini == null || !Object.keys(slot.func).length) continue;
        const min = {}; for (const f of Object.keys(slot.func)) min[f] = Math.max(1, Math.floor(slot.func[f] * 5 / 7));
        const faixas = slot.fx.map(f => ({ inicio: toHHMM(f.ini), fim: toHHMM(f.fim) }));
        insF.run(empresaId, loja, key, toHHMM(slot.ini), toHHMM(slot.fim), dias, JSON.stringify(min), JSON.stringify(faixas), ordem++);
        criadas++; resumo.push(`${loja}/${key} ${JSON.stringify(min)}`);
      }
    }
  });
  tx();
  return { criadas, resumo };
}

// semeia os horários da planilha embutida, se ainda não semeado nesta empresa.
function semearSePreciso(empresaId) {
  try {
    if (jaFez(empresaId)) return { pulou: 'ja-feito' };
    const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_pessoa'").get();
    if (!temTab) return { pulou: 'sem-schema-escala' };          // migrations da escala ainda não rodaram
    if (!fs.existsSync(ARQ)) return { erro: 'planilha-ausente' };
    const buf = fs.readFileSync(ARQ);
    const r = imp.parse(empresaId, buf);
    const ap = imp.aplicar(empresaId, r.casados, { autoritativo: true });
    let t = { criadas: 0, resumo: [] };
    try { t = semearTurmas(empresaId, r.casados, { autoritativo: true }); } catch (e) { console.error('escala: seed de turmas falhou —', e.message); }
    marca(empresaId, `aplicadas=${ap.aplicadas};turmas=${t.criadas};naoCasou=${r.naoCasou.length};${new Date().toISOString().slice(0, 10)}`);
    console.log(`✅ escala: seed de horários — ${ap.aplicadas} horário(s) de ${r.casados.length} casado(s); ${t.criadas} turma(s) criada(s).`);
    if (t.resumo.length) t.resumo.forEach(s => console.log('   • turma', s));
    if (r.naoCasou.length) console.log('   ⚠️ não casaram (ajustar na tela de Escala › Pessoas):', r.naoCasou.join(', '));
    if (Object.keys(r.ambiguos || {}).length) console.log('   ⚠️ nomes ambíguos (xará):', Object.keys(r.ambiguos).join(', '));
    return { aplicadas: ap.aplicadas, casados: r.casados.length, turmas: t.criadas, naoCasou: r.naoCasou, ambiguos: Object.keys(r.ambiguos || {}) };
  } catch (e) {
    console.error('escala: seed de horários falhou —', e.message);
    return { erro: e.message };
  }
}

module.exports = { semearSePreciso, semearTurmas, FLAG, ARQ };

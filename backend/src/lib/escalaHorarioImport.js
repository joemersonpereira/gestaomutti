// escalaHorarioImport.js — lê as abas de HORÁRIO SEMANAL FIXO (Entrada/Saída em 2 turnos) de uma planilha
// e traz o horário como BASE na pessoa. Joe 2026-12-08:
// "se vc já pudesse reconhecer esses horários e já trazer nas pessoas como base seria ótimo".
// Reconhece:
//   • FIXO       → grava em esc_pessoa.horario_semana
//   • VOLANTE    → função "Folguista"/"Volante" ou "(volante)" no nome → marca volante
//   • ESTAGIÁRIO → prefixo "Estágio -", ou função "Estagio" → marca estagiário e grava em DISPONIBILIDADE
//                  (estagiário não tem horário fixo; sáb/dom faz 5h em qualquer faixa — Joe 08/12)
//   • Sup.Entrega → estagiário que cobre o ONLINE quando precisa → marca tambem_online
//   • Cx Entrega  → estagiário no caixa da entrega → marca tambem_caixa
// Formato da aba: header com "Funcionário" + "Entrada"/"Saída" (2x = 1º e 2º turno).
const XLSX = require('xlsx');
const db = require('../db/connection');
const { casar } = require('./escalaFolgasImport');

const hhmm = v => { const m = String(v || '').trim().match(/^(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
// prefixo de papel ("Estágio - João", "Cx Entrega - Luiz", "Sup.Entrega - Natiely", "Aux.de loja - X")
const PREFIXO = /^\s*(est[aá]gi\w*|cx\.?\s*entrega|caixa\s*entrega|sup\.?\s*entrega|supervis\w*\s*entrega|aux\.?\s*de?\s*loja)\s*[-–:]?\s*/i;
// sufixo de função ("Edivania - Caixa", "Joao - Aux.de loja")
const SUFIXO = /\s*[-–]\s*(caixa|cx|perfumaria|perfu|aux\.?\s*de?\s*loja|balc[aã]o|entrega|estagi\w*|farmac\w*).*$/i;
const limpaNome = n => String(n || '').replace(PREFIXO, '').replace(SUFIXO, '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
const temLetra = s => /[a-zA-ZÀ-ÿ]/.test(String(s || ''));

function colIdx(headerRow) {
  const H = headerRow.map(c => String(c || '').toLowerCase());
  const nome = H.findIndex(x => x.includes('funcion'));
  const ents = [], sais = [];
  H.forEach((x, i) => { if (x.includes('entrada')) ents.push(i); if (x.includes('saída') || x.includes('saida')) sais.push(i); });
  return { nome, e1: ents[0], s1: sais[0], e2: ents[1], s2: sais[1] };
}
// função vem da 1ª coluna quando é texto (ex.: "Balcao","Folguista","Estagio","Cx Entrega"); em Loja2/Ultra col 0 é número.
function funcaoDaLinha(row, ci) {
  const c0 = String(row[0] || '').trim();
  if (c0 && !/^\d+$/.test(c0) && ci.nome !== 0) return c0;
  return '';
}

function parse(empresaId, buffer, { resolucoes } = {}) {
  const resol = resolucoes || {};
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const colabs = db.prepare("SELECT id, nome FROM colaboradores WHERE empresa_id=? AND ativo=1").all(empresaId);
  const porPessoa = {};                 // id -> item
  const naoCasou = new Set(), ambiguos = {}, abasLidas = [];
  for (const sn of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' });
    const hi = rows.findIndex(r => (r || []).some(c => /funcion/i.test(String(c))) && (r || []).some(c => /entrada/i.test(String(c))));
    if (hi < 0) continue;               // não é aba de horário semanal
    const ci = colIdx(rows[hi]); if (ci.nome < 0 || ci.e1 == null || ci.s1 == null) continue;
    let nAba = 0;
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || []; const raw = String(r[ci.nome] || '').trim(); if (!raw || !temLetra(raw)) continue;
      const e1 = hhmm(r[ci.e1]), s1 = hhmm(r[ci.s1]), e2 = ci.e2 != null ? hhmm(r[ci.e2]) : '', s2 = ci.s2 != null ? hhmm(r[ci.s2]) : '';
      if (!e1 || !s1) continue;
      let faixa = `${e1}-${s1}`; if (e2 && s2 && e2 !== '00:00' && e1 !== '00:00') faixa += ` / ${e2}-${s2}`;
      else if ((e1 === '00:00' || !e1) && e2 && s2) faixa = `${e2}-${s2}`;
      const func = funcaoDaLinha(r, ci);
      const ctx = (func + ' ' + raw).toLowerCase();
      const ehVol = /folguista|volante/.test(ctx);
      const ehSup = /sup\.?\s*entrega/.test(ctx);
      const ehCx = /cx\.?\s*entrega|caixa\s*entrega/.test(ctx);
      const ehEst = /estag/.test(ctx) || ehSup || ehCx;
      for (const parte of raw.split('/')) {                 // "Milton/Geisa" = duas pessoas no mesmo horário
        const nomePlan = limpaNome(parte); if (nomePlan.length < 2 || !temLetra(nomePlan)) continue;
        const res = casar(nomePlan, colabs);
        if (!res) { naoCasou.add(limpaNome(parte)); continue; }
        let alvo = res;
        if (res.ambiguo) {
          const e = resol[nomePlan]; const cand = (e != null && e !== '') ? res.ambiguo.find(x => String(x.id) === String(e)) : null;
          if (!cand) { ambiguos[nomePlan] = res.ambiguo; continue; }
          alvo = cand;
        }
        porPessoa[alvo.id] = {
          id: alvo.id, nome: alvo.nome,
          horario: ehEst ? '' : faixa,                      // fixo grava no horário da semana
          disponibilidade: ehEst ? faixa : '',              // estagiário grava na disponibilidade
          volante: ehVol, estagiario: ehEst, tambemOnline: ehSup, tambemCaixa: ehCx,
          papel: ehSup ? 'Sup.Entrega (cobre online)' : ehCx ? 'Cx Entrega' : ehEst ? 'Estagiário' : ehVol ? 'Volante' : (func || 'Fixo'),
          planilha: nomePlan, aba: sn,
        };
        nAba++;
      }
    }
    if (nAba) abasLidas.push({ aba: sn, pessoas: nAba });
  }
  return { casados: Object.values(porPessoa), naoCasou: [...naoCasou], ambiguos, abas: abasLidas };
}

// aplica horário/disponibilidade e marca volante/estagiário/tambem_online/tambem_caixa (só LIGA, nunca desliga).
// Não mexe em loja base, turma nem outros campos.
function aplicar(empresaId, casados) {
  const ins = db.prepare(`INSERT INTO esc_pessoa
      (colaborador_id, empresa_id, horario_semana, disponibilidade, volante, estagiario, tambem_online, tambem_caixa, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET
      horario_semana   = CASE WHEN excluded.horario_semana  <> '' THEN excluded.horario_semana  ELSE esc_pessoa.horario_semana  END,
      disponibilidade  = CASE WHEN excluded.disponibilidade <> '' THEN excluded.disponibilidade ELSE esc_pessoa.disponibilidade END,
      volante          = CASE WHEN excluded.volante = 1       THEN 1 ELSE esc_pessoa.volante       END,
      estagiario       = CASE WHEN excluded.estagiario = 1    THEN 1 ELSE esc_pessoa.estagiario    END,
      tambem_online    = CASE WHEN excluded.tambem_online = 1 THEN 1 ELSE esc_pessoa.tambem_online END,
      tambem_caixa     = CASE WHEN excluded.tambem_caixa = 1  THEN 1 ELSE esc_pessoa.tambem_caixa  END,
      atualizado_em = datetime('now')`);
  let n = 0;
  const tx = db.transaction(() => {
    for (const c of (casados || [])) {
      if (!c || !c.id || (!c.horario && !c.disponibilidade)) continue;
      ins.run(c.id, empresaId, c.horario || '', c.disponibilidade || '', c.volante ? 1 : 0, c.estagiario ? 1 : 0, c.tambemOnline ? 1 : 0, c.tambemCaixa ? 1 : 0);
      n++;
    }
  });
  tx();
  return { aplicadas: n };
}

module.exports = { parse, aplicar };

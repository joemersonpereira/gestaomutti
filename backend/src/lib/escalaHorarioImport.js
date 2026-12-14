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
// Prefixo de papel. Joe 2026-12-09 usa papéis de 2+ palavras: "Estágio Geral - Nome", "Estagio Caixa
// Entrega - Nome", "Estagio Suporte Entrega - Nome". Pro estagiário, come TUDO até o traço (o papel fica
// no nome e o nome real vem depois do "-"). Os demais papéis (Cx/Sup/Aux) seguem o traço também.
const PREFIXO = /^\s*(est[aá]gi\w*[^-–:]*|cx\.?\s*entrega|caixa\s*entrega|sup\.?\s*entrega|supervis\w*\s*entrega|aux\.?\s*de?\s*loja)\s*[-–:]\s*/i;
// sufixo de função ("Edivania - Caixa", "Joao - Aux.de loja")
const SUFIXO = /\s*[-–]\s*(caixa|cx|perfumaria|perfu|aux\.?\s*de?\s*loja|balc[aã]o|entrega|estagi\w*|farmac\w*).*$/i;
const limpaNome = n => String(n || '').replace(PREFIXO, '').replace(SUFIXO, '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
const temLetra = s => /[a-zA-ZÀ-ÿ]/.test(String(s || ''));
// normaliza o rótulo de função da planilha para os NOMES que o motor usa (funcao_escala):
// 'Caixa' | 'Perfumaria' | 'Entregador' | 'Online' | 'Operador Loja' | 'Balcão'. Volante fica sem função
// fixa (a flag volante já cobre). Usa o contexto completo (função primária + 2ª coluna + nome).
function normFuncao(ctx) {
  const s = String(ctx || '').toLowerCase();
  if (/folguista|volante/.test(s)) return '';               // volante: cobre qualquer um, sem função fixa
  if (/farmac/.test(s)) return 'Farmacêutico';              // farmacêutico (posto regulado: tem que ter sempre 1)
  if (/perfum/.test(s)) return 'Perfumaria';
  if (/cx\.?\s*entrega|caixa\s*entrega|\bcaixa\b|\bcx\b/.test(s)) return 'Caixa';
  if (/entreg/.test(s)) return 'Entregador';
  if (/online|suporte/.test(s)) return 'Online';
  if (/operador|aux\.?\s*de?\s*loja|auxiliar/.test(s)) return 'Operador Loja';
  if (/balc/.test(s)) return 'Balcão';
  return '';
}

function colIdx(headerRow) {
  const H = headerRow.map(c => String(c || '').toLowerCase());
  const nome = H.findIndex(x => x.includes('funcion'));
  const ents = [], sais = [];
  H.forEach((x, i) => { if (x.includes('entrada')) ents.push(i); if (x.includes('saída') || x.includes('saida')) sais.push(i); });
  return { nome, e1: ents[0], s1: sais[0], e2: ents[1], s2: sais[1] };
}
// função: TODAS as colunas de texto ANTES do nome (planilha nova tem "Função" + "Domingo";
// ex.: "Volante Balcao/Online"). Em Loja2/Ultra a col 0 é número (ignorada).
function funcaoDaLinha(row, ci) {
  let t = '';
  for (let i = 0; i < ci.nome; i++) { const v = String(row[i] || '').trim(); if (v && !/^\d+([.,:]\d+)?$/.test(v)) t += ' ' + v; }
  return t.trim();
}

// acha a data de referência (ano-mês) no topo da aba, p/ pular aba DESATUALIZADA (ex.: "Loja 2 +" = Out/2023).
const MES3 = { jan: 1, feb: 2, fev: 2, mar: 3, apr: 4, abr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, out: 10, nov: 11, dec: 12, dez: 12 };
function refAba(rows, hi) {
  const lim = Math.min(hi >= 0 ? hi : 5, rows.length);
  for (let i = 0; i <= lim; i++) for (const c of (rows[i] || [])) {
    const s = String(c || '').trim(); if (!s) continue;
    let m = s.match(/(\d{1,2})\/(\d{4})/); if (m && +m[1] >= 1 && +m[1] <= 12) return +m[2] * 100 + +m[1];
    m = s.match(/\b([A-Za-z]{3})[-/ ](\d{2,4})\b/); if (m && MES3[m[1].toLowerCase()]) { let y = +m[2]; if (y < 100) y += 2000; return y * 100 + MES3[m[1].toLowerCase()]; }
  }
  return null;
}

// resolve o NOME da loja da seção da planilha → loja_id do app (ex.: "MUTTI ENTRE RIOS 1" → loja-entrerioss1).
// A loja da ESCALA (seção) é a fonte de verdade: na mesma cidade compartilham pessoas entre lojas (Joe 09/12).
function fazResolveLoja(empresaId) {
  const normL = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const lojas = db.prepare('SELECT id, nome FROM lojas WHERE empresa_id=?').all(empresaId).map(l => ({ id: l.id, key: normL(l.nome) })).filter(l => l.key);
  return txt => {
    const k = normL(txt); if (!k) return null;
    let best = null;
    for (const l of lojas) { if (k === l.key || k.includes(l.key) || l.key.includes(k)) { if (!best || l.key.length > best.key.length) best = l; } }
    return best ? best.id : null;
  };
}

function parse(empresaId, buffer, { resolucoes } = {}) {
  const resol = resolucoes || {};
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const colabs = db.prepare("SELECT id, nome FROM colaboradores WHERE empresa_id=? AND ativo=1").all(empresaId);
  const resolveLoja = fazResolveLoja(empresaId);
  const lojaDoColab = {}; db.prepare('SELECT id, loja_id FROM colaboradores WHERE empresa_id=?').all(empresaId).forEach(c => { lojaDoColab[c.id] = c.loja_id; });
  const porPessoa = {};                 // id -> item
  const naoCasou = new Set(), ambiguos = {}, abasLidas = [], puladas = [];
  const agora = new Date(); const corte = agora.getFullYear() * 100 + (agora.getMonth() + 1) - 3; // 3 meses atrás
  const ymTxt = ym => `${String(ym % 100).padStart(2, '0')}/${Math.floor(ym / 100)}`;
  const ehHeaderCol = r => (r || []).some(c => /funcion/i.test(String(c))) && (r || []).some(c => /entrada/i.test(String(c)));
  for (const sn of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' });
    const hi = rows.findIndex(ehHeaderCol);
    if (hi < 0) continue;               // não é aba de horário semanal
    let ci = colIdx(rows[hi]); if (ci.nome < 0 || ci.e1 == null || ci.s1 == null) continue;
    const ref = refAba(rows, hi);
    if (ref != null && ref < corte) { puladas.push({ aba: sn, ref: ymTxt(ref) }); continue; } // aba desatualizada → ignora
    let nAba = 0; let lojaAtual = null;  // loja da SEÇÃO corrente (cabeçalho mesclado com o nome da loja)
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || [];
      // título de SEÇÃO = C0 é um nome de loja e a linha não tem horário (não é pessoa) → troca a loja corrente
      const c0 = String(r[0] || '').trim();
      if (c0 && !hhmm(r[ci.e1])) { const lid = resolveLoja(c0); if (lid) { lojaAtual = lid; continue; } }
      if (ehHeaderCol(r)) { ci = colIdx(r); continue; }   // re-cabeçalho de colunas da seção
      const raw = String(r[ci.nome] || '').trim(); if (!raw || !temLetra(raw)) continue;
      const e1 = hhmm(r[ci.e1]), s1 = hhmm(r[ci.s1]), e2 = ci.e2 != null ? hhmm(r[ci.e2]) : '', s2 = ci.s2 != null ? hhmm(r[ci.s2]) : '';
      if (!e1 || !s1) continue;
      let faixa = `${e1}-${s1}`; if (e2 && s2 && e2 !== '00:00' && e1 !== '00:00') faixa += ` / ${e2}-${s2}`;
      else if ((e1 === '00:00' || !e1) && e2 && s2) faixa = `${e2}-${s2}`;
      // A FUNÇÃO do dia a dia vem SÓ da coluna A ("Função"). A coluna B ("Domingo") é o papel de DOMINGO
      // (ex.: um Balconista com domingo "Balcao/Online") e NÃO pode virar função de semana — senão a loja
      // ganha Online/Entrega que não existe nela (Joe 2026-12-09).
      const func0 = (() => { const v = String(r[0] || '').trim(); return (v && !/^\d/.test(v)) ? v : (ci.nome > 1 && !/^\d/.test(String(r[1] || '')) ? String(r[1] || '').trim() : ''); })(); // função PRIMÁRIA = coluna "Função" (col A)
      const f0 = func0.toLowerCase();
      if (/moto.?t[aá]xi/.test(f0)) continue;              // moto-táxi não é colaborador da escala (é cobertura da loja)
      // Joe 2026-12-09: os ESTAGIÁRIOS são separados pelo PREFIXO do nome (coluna C), não pela função — a
      // função col A deles pode ser "Online". Três tipos: "Estagio Caixa Entrega - X" (caixa da entrega),
      // "Estagio Suporte Entrega - X" / "Suporte Online" (ajuda no online), "Estágio Geral - X" (apoio geral).
      const rawL = raw.toLowerCase();
      const nomeCx = /c(ai)?xa\s*entrega/.test(rawL);                         // estagiário do CAIXA da entrega
      const nomeSup = /suporte\s*(online|entrega)|sup\.?\s*entrega/.test(rawL); // estagiário SUPORTE do online
      // ESTAGIÁRIO / SUPORTE: função col A, prefixo no nome, ou um dos sub-papéis acima — apoio flexível.
      const ehSup = /sup\.?\s*entrega|suporte\s*online/.test(f0) || nomeSup;
      const ehEst = /estag/.test(f0) || /^\s*est[aá]gio/i.test(raw) || ehSup || nomeCx;
      // VOLANTE: função primária Volante/Folguista — cobre qualquer loja.
      const ehVol = /folguista|volante/.test(f0);
      // CAPACIDADES: caixa-entrega conta como CAIXA (não online); suporte conta como ONLINE. Geral não ganha
      // capacidade (apoio de chão). Lê col A E o prefixo do nome.
      const ehCx = /cx\.?\s*entrega|caixa\s*entrega/.test(f0) || nomeCx;
      const ehOnline = (/online/.test(f0) || ehSup) && !nomeCx;               // caixa-entrega NÃO é online
      // sub-papel do estagiário, p/ exibir e separar: Caixa Entrega | Suporte Online | Geral.
      const subEstag = ehEst ? (nomeCx ? 'Caixa Entrega' : (ehSup ? 'Suporte Online' : 'Geral')) : '';
      for (const parte of raw.split('/')) {                 // "Milton/Geisa" = duas pessoas no mesmo horário
        const nomePlan = limpaNome(parte); if (nomePlan.length < 2 || !temLetra(nomePlan)) continue;
        const res = casar(nomePlan, colabs, { estrito: true });
        if (!res) { naoCasou.add(limpaNome(parte)); continue; }
        let alvo = res;
        if (res.ambiguo) {
          // 1º resolve pela LOJA da seção (xará em lojas diferentes): se só UM candidato é da loja atual, é ele.
          let cand = null;
          if (lojaAtual) { const naLoja = res.ambiguo.filter(x => lojaDoColab[x.id] === lojaAtual); if (naLoja.length === 1) cand = naLoja[0]; }
          // 2º cai na resolução manual passada (resolucoes); senão, marca ambíguo p/ a tela resolver.
          if (!cand) { const e = resol[nomePlan]; cand = (e != null && e !== '') ? res.ambiguo.find(x => String(x.id) === String(e)) : null; }
          if (!cand) { ambiguos[nomePlan] = res.ambiguo; continue; }
          alvo = cand;
        }
        porPessoa[alvo.id] = {
          id: alvo.id, nome: alvo.nome,
          horario: ehEst ? '' : faixa,                      // fixo grava no horário da semana
          disponibilidade: ehEst ? faixa : '',              // estagiário grava na disponibilidade
          funcao: nomeCx ? 'Caixa' : normFuncao(func0),     // caixa-entrega = Caixa; senão coluna A (sem a coluna Domingo)
          loja: lojaAtual,                                  // loja da ESCALA (seção da planilha) → esc_pessoa.loja_base_id
          volante: ehVol, estagiario: ehEst, tambemOnline: ehOnline, tambemCaixa: ehCx || ehVol, // Joe: o VOLANTE pode cobrir caixa se precisar
          papel: ehEst ? ('Estag. ' + subEstag) : (ehVol ? 'Volante' : (func0 || 'Fixo')),
          planilha: nomePlan, aba: sn,
        };
        nAba++;
      }
    }
    if (nAba) abasLidas.push({ aba: sn, pessoas: nAba, ref: refAba(rows, hi) != null ? ymTxt(refAba(rows, hi)) : null });
  }
  return { casados: Object.values(porPessoa), naoCasou: [...naoCasou], ambiguos, abas: abasLidas, puladas };
}

// aplica horário/disponibilidade e marca volante/estagiário/tambem_online/tambem_caixa.
// opts.autoritativo (Joe 2026-12-09): a PLANILHA manda — antes de inserir, APAGA a escala das lojas que a
// planilha cobre e das pessoas casadas, pra não restar registro antigo (ex.: Kauany "Online na Ultra" que
// veio de um seed anterior). Sem autoritativo, mantém o comportamento "só liga, nunca desliga".
function aplicar(empresaId, casados, opts = {}) {
  if (opts.autoritativo) {
    const lojas = [...new Set((casados || []).map(c => c.loja).filter(Boolean))];
    const ids = [...new Set((casados || []).map(c => c.id).filter(Boolean))];
    db.transaction(() => {
      if (lojas.length) db.prepare(`DELETE FROM esc_pessoa WHERE empresa_id=? AND loja_base_id IN (${lojas.map(() => '?').join(',')})`).run(empresaId, ...lojas);
      if (ids.length) db.prepare(`DELETE FROM esc_pessoa WHERE empresa_id=? AND colaborador_id IN (${ids.map(() => '?').join(',')})`).run(empresaId, ...ids);
    })();
  }
  const ins = db.prepare(`INSERT INTO esc_pessoa
      (colaborador_id, empresa_id, horario_semana, disponibilidade, funcao_escala, loja_base_id, volante, estagiario, tambem_online, tambem_caixa, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET
      horario_semana   = CASE WHEN excluded.horario_semana  <> '' THEN excluded.horario_semana  ELSE esc_pessoa.horario_semana  END,
      disponibilidade  = CASE WHEN excluded.disponibilidade <> '' THEN excluded.disponibilidade ELSE esc_pessoa.disponibilidade END,
      funcao_escala    = CASE WHEN COALESCE(esc_pessoa.funcao_escala,'')='' AND excluded.funcao_escala <> '' THEN excluded.funcao_escala ELSE esc_pessoa.funcao_escala END,
      loja_base_id     = CASE WHEN COALESCE(excluded.loja_base_id,'')<>'' THEN excluded.loja_base_id ELSE esc_pessoa.loja_base_id END,
      volante          = CASE WHEN excluded.volante = 1       THEN 1 ELSE esc_pessoa.volante       END,
      estagiario       = CASE WHEN excluded.estagiario = 1    THEN 1 ELSE esc_pessoa.estagiario    END,
      tambem_online    = CASE WHEN excluded.tambem_online = 1 THEN 1 ELSE esc_pessoa.tambem_online END,
      tambem_caixa     = CASE WHEN excluded.tambem_caixa = 1  THEN 1 ELSE esc_pessoa.tambem_caixa  END,
      atualizado_em = datetime('now')`);
  let n = 0;
  const tx = db.transaction(() => {
    for (const c of (casados || [])) {
      if (!c || !c.id || (!c.horario && !c.disponibilidade)) continue;
      ins.run(c.id, empresaId, c.horario || '', c.disponibilidade || '', c.funcao || '', c.loja || null, c.volante ? 1 : 0, c.estagiario ? 1 : 0, c.tambemOnline ? 1 : 0, c.tambemCaixa ? 1 : 0);
      n++;
    }
  });
  tx();
  return { aplicadas: n };
}

module.exports = { parse, aplicar };

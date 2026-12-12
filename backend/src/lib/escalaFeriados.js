// escalaFeriados.js — FERIADO com escala própria (Joe 2026-12-12). Igual ao sábado, mas por DATA.
// Quem está no roster do feriado trabalha na sua loja com o horário da vaga; o resto descansa (feriado).
// v2.0 (Postgres): esc_feriado_vaga (empresa,cidade,data,loja_id,vaga,ordem,colaborador_id,horario).
const db = require('../db/connection');
const esc = require('./escalaTrabalho');
const { casar } = require('./escalaFolgasImport');

// QUADRO OFICIAL de feriado. Por data → por loja → [vaga, horário, nome]. Nome "-" = ninguém.
// 25/12/2026 (Mutti 2 + Ultra) e 01/01/2027 (SÓ Mutti 2 — Joe: "a Ultra não abre mais no 01/01").
const FERIADO_PADRAO = {
  'Entre Rios-BA': {
    '2026-12-25': {
      'loja-entrerios2': [
        ['Atendente', '08:00-13:00 / 18:00-21:00', 'Lurdinha'],
        ['Atendente', '08:00-13:00 / 18:00-21:00', 'Ailton'],
        ['Atendente', '08:00-13:00 / 18:00-21:00', 'Irys'],
        ['Online', '08:00-13:00 / 18:00-21:00', 'Uiana'],
        ['Online', '08:00-13:00 / 18:00-21:00', 'Breno'],
        ['Online', '08:00-13:00 / 18:00-21:00', 'Jaqueline'],
        ['Caixa', '08:00-13:00 / 18:00-21:00', 'Edivania'],
        ['Entrega 1', '08:00-12:00 / 14:30-21:00', 'Manaia'],
        ['Entrega 2', '09:00-14:30 / 17:00-21:00', 'Jonatas'],
        ['Atendente', '13:00-18:00', 'Isaltina'],
        ['Atendente', '13:00-18:00', 'Maira'],
        ['Atendente', '13:00-18:00', 'Luselete'],
        ['Online', '13:00-18:00', 'Mario'],
        ['Online', '13:00-18:00', 'Evely'],
        ['Caixa', '13:00-18:00', 'Alexandre'],
        ['Caixa Entrega', '08:00-12:00', 'Mariana'],
        ['Caixa Entrega', '12:00-16:00', 'Tauan'],
        ['Caixa Entrega', '16:00-21:00', 'Luiz'],
      ],
      'loja-ultraentrerios': [
        ['Atendente', '08:00-13:00', 'Debora'],
        ['Atendente', '08:00-13:00', 'Kauany'],
      ],
    },
    '2027-01-01': {
      'loja-entrerios2': [
        ['Atendente', '08:00-13:00 / 18:00-21:00', 'Andreia'],
        ['Atendente', '08:00-13:00 / 18:00-21:00', 'Juliana'],
        ['Atendente', '08:00-13:00 / 18:00-21:00', 'Alessandra'],
        ['Online', '08:00-13:00 / 18:00-21:00', 'Nicoly'],
        ['Online', '08:00-13:00 / 18:00-21:00', 'Cleidison'],
        ['Online', '08:00-13:00 / 18:00-21:00', 'Marinara'],
        ['Caixa', '08:00-13:00 / 18:00-21:00', 'Thifany'],
        ['Entrega 1', '08:00-12:00 / 14:30-21:00', 'Matheus'],
        ['Entrega 2', '09:00-14:30 / 17:00-21:00', 'Piedade'],
        ['Atendente', '13:00-18:00', 'Thiago'],
        ['Atendente', '13:00-18:00', 'Joel'],
        ['Atendente', '13:00-18:00', 'Solange'],
        ['Online', '13:00-18:00', 'Natiely'],
        ['Online', '13:00-18:00', 'Luciana'],
        ['Caixa', '13:00-18:00', 'Eduarda'],
        ['Caixa Entrega', '08:00-12:00', 'João L'],
        ['Caixa Entrega', '12:00-16:00', 'Heloisa'],
        ['Caixa Entrega', '16:00-21:00', 'Jenifer'],
      ],
      // Ultra NÃO abre no 01/01 (Joe 2026-12-12).
    },
  },
};

// DOMINGO de rodízio FIXO por data (lojas que mandam a escala mensal com datas certas, ex.: Rio Real).
// Quem não está trabalha fica de FOLGA (não feriado). Rio Real abre domingo 08:00-12:00. 20/12 = CONFRA
// (sem expediente), por isso não entra. v2.0: esc_feriado_vaga com tipo='domingo'.
const H_DOM_RR = '08:00-12:00';
const D = (...nomes) => nomes.map(n => ['Domingo', H_DOM_RR, n]);
const DOMINGO_FIXO = {
  'Rio Real-BA': {
    '2026-12-06': { 'loja-rioreal': D('Davi', 'Jossiane', 'Caroline', 'Mileide', 'Rose Maria', 'Rui') },
    '2026-12-13': { 'loja-rioreal': D('Izabelle', 'Dariana', 'Aline', 'Gustavo', 'Marilene', 'Alexandre Santos') },
    '2026-12-27': { 'loja-rioreal': D('Kayky', 'Pricila', 'Luzinete', 'Jacieli', 'Daniele Costa', 'Adelson Rocha') },
    // 20/12 = CONFRA (confraternização, sem expediente de domingo) — não entra.
  },
};

// FERIADO pelo PADRÃO MUTTI (Joe 2026-12-12): "quem trabalhou no ÚLTIMO DOMINGO antes do feriado pega
// o feriado", MESMO quantitativo. A loja manda só a DATA + horário do feriado; o TIME é DERIVADO do
// último domingo COM expediente (DOMINGO_FIXO) anterior à data — 20/12 (CONFRA) não conta, então 25/12
// herda o time de 13/12. Feriados futuros derivam sozinhos. v2.0: regra no seed, nada hardcodado.
const FERIADO_ULT_DOMINGO = {
  'Rio Real-BA': {
    '2026-12-25': { loja: 'loja-rioreal', horario: '08:00-14:00' },
    // 01/01/2027 NÃO abre em Rio Real.
  },
};
function expandirFeriadoUltDomingo(cidade) {
  const cfg = FERIADO_ULT_DOMINGO[cidade], doms = DOMINGO_FIXO[cidade];
  if (!cfg || !doms) return null;
  const out = {};
  for (const [data, c] of Object.entries(cfg)) {
    const anteriores = Object.keys(doms).filter(d => d < data).sort();   // ISO → ordem lexicográfica = cronológica
    const ultDom = anteriores[anteriores.length - 1];
    if (!ultDom) continue;
    const nomes = [];
    for (const vagas of Object.values(doms[ultDom])) for (const v of vagas) nomes.push(v[2]);
    out[data] = { [c.loja]: nomes.map(n => ['Feriado', c.horario, n]) };
  }
  return out;
}

function semearFeriado(empresaId, cidade, { aplicar } = {}) {
  const fer = { ...(FERIADO_PADRAO[cidade] || {}), ...(expandirFeriadoUltDomingo(cidade) || {}) };
  const dom = DOMINGO_FIXO[cidade];
  if (!Object.keys(fer).length && !dom) return { pulou: 'sem-padrao' };
  const colabs = esc.listarPessoas(empresaId, cidade).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const cache = {}, naoCasou = new Set();
  const linhas = [];       // {data, tipo, loja_id, vaga, ordem, colaborador_id, horario}
  const addMapa = (mapa, tipo) => {
    for (const [data, lojas] of Object.entries(mapa || {})) {
      for (const [lojaId, vagas] of Object.entries(lojas)) {
        let ordem = 0;
        for (const [vaga, horario, nome] of vagas) {
          ordem++;
          const n = String(nome || '').trim(); if (!n || n === '-' || n.length < 2) continue;
          if (!(n in cache)) cache[n] = casar(n, colabs, { estrito: true });
          const r = cache[n];
          if (!r || r.ambiguo) { naoCasou.add(n + (r && r.ambiguo ? ' (ambíguo)' : '')); continue; }
          linhas.push({ data, tipo, loja_id: lojaId, vaga, ordem, colaborador_id: String(r.id), horario });
        }
      }
    }
  };
  addMapa(fer, 'feriado');
  addMapa(dom, 'domingo');
  if (!aplicar) return { preview: true, linhas: linhas.length, naoCasou: [...naoCasou] };
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM esc_feriado_vaga WHERE empresa_id=? AND cidade=?').run(empresaId, cidade);
    const ins = db.prepare(`INSERT INTO esc_feriado_vaga (empresa_id,cidade,data,tipo,loja_id,vaga,ordem,colaborador_id,horario)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    for (const l of linhas) ins.run(empresaId, cidade, l.data, l.tipo, l.loja_id, l.vaga, l.ordem, l.colaborador_id, l.horario);
  });
  tx();
  return { ok: true, linhas: linhas.length, naoCasou: [...naoCasou] };
}

function rosterFeriado(empresaId, cidade, iso) {
  const linhas = db.prepare(
    `SELECT loja_id, vaga, colaborador_id, horario FROM esc_feriado_vaga
      WHERE empresa_id=? AND cidade=? AND data=? AND colaborador_id IS NOT NULL ORDER BY ordem`
  ).all(empresaId, cidade, iso);
  return linhas.length ? { linhas } : null;
}
function idsDoFeriado(e, c, iso) { const r = rosterFeriado(e, c, iso); return r ? new Set(r.linhas.map(v => String(v.colaborador_id))) : null; }
function horariosDoFeriado(e, c, iso) { const r = rosterFeriado(e, c, iso); if (!r) return null; const m = {}; for (const v of r.linhas) if (v.horario) m[String(v.colaborador_id)] = v.horario; return m; }
function lojasDoFeriado(e, c, iso) { const r = rosterFeriado(e, c, iso); if (!r) return null; const m = {}; for (const v of r.linhas) m[String(v.colaborador_id)] = v.loja_id; return m; }
// datas de feriado com escala própria nesta cidade (pra o gerador tratar o dia).
function datasFeriado(e, c) { return db.prepare('SELECT DISTINCT data FROM esc_feriado_vaga WHERE empresa_id=? AND cidade=?').all(e, c).map(r => r.data); }
// tipo da data ('domingo' → quem não trabalha fica de FOLGA; 'feriado' → descanso de feriado).
function tipoDoFeriado(e, c, iso) { const r = db.prepare('SELECT tipo FROM esc_feriado_vaga WHERE empresa_id=? AND cidade=? AND data=? LIMIT 1').get(e, c, iso); return r ? r.tipo : null; }

function semearPadraoSePreciso(empresaId, cidade) {
  try {
    const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_feriado_vaga'").get();
    if (!temTab) return { pulou: 'sem-schema' };
    const ja = db.prepare('SELECT 1 FROM esc_feriado_vaga WHERE empresa_id=? AND cidade=? LIMIT 1').get(empresaId, cidade);
    if (ja) return { pulou: 'ja-semeado' };
    const r = semearFeriado(empresaId, cidade, { aplicar: true });
    if (r.ok) {
      console.log(`✅ escala: feriado com escala própria semeado (${cidade}) — ${r.linhas} vaga(s).`);
      if ((r.naoCasou || []).length) console.log('   ⚠️ feriado não casou (ajustar na tela):', r.naoCasou.join(', '));
    }
    return r;
  } catch (e) { console.error('escala: seed de feriado falhou —', e.message); return { erro: e.message }; }
}

module.exports = {
  semearFeriado, rosterFeriado, idsDoFeriado, horariosDoFeriado, lojasDoFeriado, datasFeriado, tipoDoFeriado,
  semearPadraoSePreciso, FERIADO_PADRAO, DOMINGO_FIXO,
};

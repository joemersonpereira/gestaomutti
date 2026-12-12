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

// nome (como o Joe falou) → [funcao_escala, volante]
const FUNCOES = [
  ['Davi', 'Balcão', 0], ['Jossiane', 'Balcão', 0], ['Caroline', 'Balcão', 0], ['Mileide', 'Balcão', 0],
  ['Izabelle', 'Balcão', 0], ['Aline', 'Balcão', 0], ['Kayky', 'Balcão', 0], ['Pricila', 'Balcão', 0],
  ['Marilene', 'Caixa', 0], ['Rose Maria', 'Caixa', 0], ['Daniele Costa', 'Caixa', 0],
  ['Jacieli', 'Balcão', 1], ['Gustavo', 'Balcão', 1],      // volantes (flexíveis)
  ['Alexandre Santos', 'Operador Loja', 0],                 // aux. loja (Alexandre p/ fugir do alias de Entre Rios)
  ['Adelson Rocha', 'Entregador', 0], ['Rui', 'Entregador', 0],
  ['Luzinete', 'Perfumaria', 0], ['Michelle', 'Perfumaria', 0],
];

function semearFuncoes(empresaId, { aplicar } = {}) {
  const colabs = esc.listarPessoas(empresaId, CIDADE).map(p => ({ id: p.colaborador_id, nome: p.nome }));
  const naoCasou = [], muda = [];
  for (const [nome, func, vol] of FUNCOES) {
    const r = casar(nome, colabs, { estrito: true });
    if (!r || r.ambiguo) { naoCasou.push(nome + (r && r.ambiguo ? ' (ambíguo)' : '')); continue; }
    muda.push({ id: String(r.id), nome, func, vol });
  }
  if (!aplicar) return { preview: true, muda: muda.length, naoCasou };
  // UPSERT (não UPDATE): Rio Real é loja nova → as pessoas ainda NÃO têm linha em esc_pessoa, então um
  // UPDATE puro não afetava nada (funcao_escala/volante ficavam nulos e turmas/gerador não achavam função).
  const upd = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, funcao_escala, volante, atualizado_em)
    VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET funcao_escala=excluded.funcao_escala, volante=excluded.volante, atualizado_em=datetime('now')`);
  const tx = db.transaction(() => { for (const m of muda) upd.run(m.id, empresaId, LOJA_RR, m.func, m.vol); });
  tx();
  return { ok: true, muda: muda.length, naoCasou };
}

function semearPadraoSePreciso(empresaId) {
  try {
    if (db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG)) return { pulou: 'ja-feito' };
    const temGente = esc.listarPessoas(empresaId, CIDADE).length;
    if (!temGente) return { pulou: 'sem-colaboradores' };
    const r = semearFuncoes(empresaId, { aplicar: true });
    db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor')
      .run(empresaId, FLAG, new Date().toISOString().slice(0, 10));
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
const FLAG_TURMAS = 'escala_turmas_riorreal_v1';
const ENVELOPE_RR =[['Abertura', '07:00', '13:00'], ['Fechamento', '13:00', '22:00']]; // das imagens (07:00–22:00)

// cria 2 turmas (Abertura/Fechamento) direto das FUNÇÕES semeadas, quando não há horario_semana em esc_pessoa.
function criarTurmasPadraoRR(empresaId, pessoas) {
  if (db.prepare('SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id=? LIMIT 1').get(empresaId, LOJA_RR)) return { criadas: 0, resumo: ['loja já tem turma'] };
  const cont = {};
  for (const p of pessoas) { if (p.estagiario || p.volante) continue; const f = p.funcao_escala; if (f) cont[f] = (cont[f] || 0) + 1; }
  const min = {}; for (const f of Object.keys(cont)) min[f] = Math.max(1, Math.floor(cont[f] * 5 / 7)); // mínimo OPERACIONAL
  if (!Object.keys(min).length) return { criadas: 0, resumo: [] };
  const minJ = JSON.stringify(min), dias = '[1,1,1,1,1,1,0]'; // seg–sáb (domingo tem rodízio próprio)
  const ins = db.prepare('INSERT INTO esc_turma (empresa_id, loja_id, nome, inicio, fim, dias_json, min_func_json, ordem, ativo) VALUES (?,?,?,?,?,?,?,?,1)');
  const tx = db.transaction(() => { ENVELOPE_RR.forEach(([nome, ini, fim], i) => ins.run(empresaId, LOJA_RR, nome, ini, fim, dias, minJ, i)); });
  tx();
  return { criadas: 2, resumo: ENVELOPE_RR.map(([n, i, f]) => `${n} ${i}-${f} ${minJ}`) };
}

function semearTurmasRioRealSePreciso(empresaId) {
  try {
    if (db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_TURMAS)) return { pulou: 'ja-feito' };
    const pessoas = esc.listarPessoas(empresaId, CIDADE).filter(p => p.ativo !== false && !p.volante);
    if (!pessoas.length) return { pulou: 'sem-colaboradores' };
    // 1º: se houver horário por pessoa (esc_pessoa.horario_semana), deriva as turmas dele (mais fiel).
    const casados = pessoas.filter(p => p.horario_semana).map(p => ({
      id: p.colaborador_id, nome: p.nome, horario: p.horario_semana,
      funcao: p.funcao_escala, estagiario: !!p.estagiario, loja: p.loja_base_id || LOJA_RR,
    }));
    let r = casados.length ? require('./escalaSeedHorario').semearTurmas(empresaId, casados) : null;
    // 2º FALLBACK: sem horário em esc_pessoa → cria das FUNÇÕES semeadas + envelope padrão de Rio Real.
    if (!r || !r.criadas) r = criarTurmasPadraoRR(empresaId, pessoas);
    db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor')
      .run(empresaId, FLAG_TURMAS, new Date().toISOString().slice(0, 10));
    console.log(`✅ escala: turmas de Rio Real semeadas — ${r.criadas} turma(s).`);
    if ((r.resumo || []).length) console.log('   ', r.resumo.join(' | '));
    return { ok: true, criadas: r.criadas, resumo: r.resumo };
  } catch (e) { console.error('escala: seed de turmas Rio Real falhou —', e.message); return { erro: e.message }; }
}

module.exports = { semearFuncoes, semearPadraoSePreciso, semearTurmasRioRealSePreciso, FUNCOES, CIDADE };

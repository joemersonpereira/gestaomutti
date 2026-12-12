// escalaRioReal.js — cadastro de ESCALA de Rio Real (loja nova). Joe 2026-12-12 passou as funções
// (balcão/caixa/volante/aux.loja/entregador/perfumista). Semeia funcao_escala (+volante) casando por
// nome com os colaboradores de Rio Real, UMA vez (guardado por flag), sem apagar o que já estiver lá.
// v2.0 (Postgres): UPDATE esc_pessoa SET funcao_escala/volante WHERE colaborador_id IN (…cidade Rio Real…).
const db = require('../db/connection');
const esc = require('./escalaTrabalho');
const { casar } = require('./escalaFolgasImport');

const CIDADE = 'Rio Real-BA';
const FLAG = 'escala_riorreal_funcoes_v1';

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
  const upd = db.prepare('UPDATE esc_pessoa SET funcao_escala=?, volante=?, atualizado_em=datetime(\'now\') WHERE colaborador_id=? AND empresa_id=?');
  const tx = db.transaction(() => { for (const m of muda) upd.run(m.func, m.vol, m.id, empresaId); });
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
function semearTurmasRioRealSePreciso(empresaId) {
  try {
    if (db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_TURMAS)) return { pulou: 'ja-feito' };
    const pessoas = esc.listarPessoas(empresaId, CIDADE).filter(p => p.ativo !== false && !p.volante);
    const casados = pessoas.filter(p => p.horario_semana).map(p => ({
      id: p.colaborador_id, nome: p.nome, horario: p.horario_semana,
      funcao: p.funcao_escala, estagiario: !!p.estagiario, loja: p.loja_base_id || 'loja-rioreal',
    }));
    if (!casados.length) return { pulou: 'sem-horarios' };   // horários só em prod → tenta de novo no próximo boot
    const r = require('./escalaSeedHorario').semearTurmas(empresaId, casados);
    db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor')
      .run(empresaId, FLAG_TURMAS, new Date().toISOString().slice(0, 10));
    console.log(`✅ escala: turmas de Rio Real semeadas dos horários — ${r.criadas} turma(s).`);
    if ((r.resumo || []).length) console.log('   ', r.resumo.join(' | '));
    return { ok: true, criadas: r.criadas, resumo: r.resumo };
  } catch (e) { console.error('escala: seed de turmas Rio Real falhou —', e.message); return { erro: e.message }; }
}

module.exports = { semearFuncoes, semearPadraoSePreciso, semearTurmasRioRealSePreciso, FUNCOES, CIDADE };

// escalaFarmaRocha.js — cadastro de ESCALA da Farma Rocha (Inhambupe). Joe 2026-12-12 passou as funções.
// A equipe estava ESPALHADA no cadastro (muitos em loja-escritorio/Esplanada); por isso casa os nomes
// contra TODOS os colaboradores, RE-MARCA todo mundo pra loja-farmarocha (loja_base_id) e seta a função.
// UMA vez (flag). Mesmo motor de turmas do Rio Real (fallback das funções, sem horário em esc_pessoa).
// v2.0 (Postgres): UPSERT esc_pessoa (loja_base_id=loja-farmarocha, funcao_escala, volante, estagiario).
const db = require('../db/connection');
const { casar } = require('./escalaFolgasImport');

const CIDADE = 'Inhambupe-BA';
const LOJA = 'loja-farmarocha';
const FLAG = 'escala_farmarocha_funcoes_v1';
const FLAG_TURMAS = 'escala_turmas_farmarocha_v2'; // v2: oficial=1 + mínimo travado + envelope real 07–22
const ENVELOPE = [['Abertura', '07:00', '14:00'], ['Fechamento', '14:00', '22:00']]; // loja opera 07:00–22:00 (dos prints de sábado 07-14:30/14:30-22)

// [nome (como veio do Joe), funcao_escala, volante(0/1), estagiario(0/1)]
// Estagiário = mão-extra (fora do mínimo). "Farmacêutico"/"Limpeza" ficam fora do mínimo das turmas padrão.
const FUNCOES = [
  ['Agnaldo Ramos da Silva Filho', 'Balcão', 1, 0],
  ['Alana Souza Mendes', 'Balcão', 1, 0],
  ['Alitiane de Portugal Rocha', 'Caixa', 0, 0],
  ['Ana Grasiele Rosa Veloso', 'Online', 0, 0],
  ['Ane Clesiane de Jesus da Paixao', 'Caixa', 0, 0],
  ['Angela Maria Miranda Barbosa da Mota', 'Online', 0, 0],
  ['Arthur Batista Freitas', 'Operador Loja', 0, 0],
  ['Auzenilda de Oliveira Santana', 'Caixa', 0, 0],
  ['Bianca Costa Santos', '', 0, 1],
  ['Cleyton Ribeiro dos Santos', '', 0, 1],
  ['Douglas dos Reis Dias', 'Balcão', 1, 0],
  ['Edmar Oliveira Soares', 'Caixa', 0, 0],
  ['Emilly de Santana Cardoso', '', 0, 1],
  ['Evanete da Rocha Figueiredo Bomfim', 'Farmacêutico', 0, 0],
  ['Fernando de Souza Silva', 'Balcão', 0, 0],
  ['Francely Santana Souza', '', 0, 1],
  ['Gabriel Cruz de Paiva', 'Balcão', 0, 0],
  ['Gabriela Prata Pinho', '', 0, 1],
  ['Guilherme Figueiredo Pinto Soares dos Santos', '', 0, 1],
  ['Jerfeson de Paiva Nascimento', 'Balcão', 1, 0],
  ['Joscivania Dias do Nascimento', 'Balcão', 0, 0],
  ['Jose Carlos de Jesus Santos', 'Entregador', 0, 0],
  ['Jose Eduardo Nascimento Lima', 'Operador Loja', 0, 0], // Joe deixou em branco → Aux. Loja (do cadastro)
  ['Juan Bruno Reis Figueiredo', '', 0, 1],
  ['Kaio Vinicius de Santana Pereira', 'Balcão', 0, 0],
  ['Livia Correia Costa', '', 0, 1],
  ['Maria Luiza Santos Pereira', '', 0, 1],
  ['Marli Santos dos Santos', 'Balcão', 0, 0],
  ['Mikaelly do Monte Almeida', 'Perfumaria', 0, 0],
  ['Raimunda Conceicao da Silva', 'Limpeza', 0, 0],
  ['Randal Alves de Souza', 'Balcão', 0, 0],
  ['Tais Silva dos Santos', 'Perfumaria', 0, 0],
  ['Telma dos Santos Oliveira', 'Balcão', 0, 0],
  ['Thaina Reis Golçalves', 'Balcão', 0, 0],
  ['Thierrysmar Ribeiro Lima', 'Entregador', 0, 0],
  ['Vinicius Santos e Santos', 'Balcão', 0, 0],
  ['Yasmin Souza Rosa dos Santos', '', 0, 1],
];

function todosColabs(empresaId) {
  // casa contra TODOS os colaboradores (a equipe está espalhada por várias lojas no cadastro).
  try { return db.prepare('SELECT id, nome FROM colaboradores WHERE empresa_id=?').all(empresaId).map(c => ({ id: c.id, nome: c.nome })); }
  catch { return db.prepare('SELECT id, nome FROM colaboradores').all().map(c => ({ id: c.id, nome: c.nome })); }
}

function semearFuncoes(empresaId, { aplicar } = {}) {
  const colabs = todosColabs(empresaId);
  const naoCasou = [], muda = [];
  for (const [nome, func, vol, estag] of FUNCOES) {
    const r = casar(nome, colabs, { estrito: true });
    if (!r || r.ambiguo) { naoCasou.push(nome + (r && r.ambiguo ? ' (ambíguo)' : '')); continue; }
    muda.push({ id: String(r.id), nome, func, vol, estag });
  }
  if (!aplicar) return { preview: true, muda: muda.length, naoCasou };
  // UPSERT: re-marca loja_base_id=Farma Rocha + função + volante + estagiário (cria a linha se não existir).
  const upd = db.prepare(`INSERT INTO esc_pessoa (colaborador_id, empresa_id, loja_base_id, funcao_escala, volante, estagiario, atualizado_em)
    VALUES (?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET loja_base_id=excluded.loja_base_id, funcao_escala=excluded.funcao_escala,
      volante=excluded.volante, estagiario=excluded.estagiario, atualizado_em=datetime('now')`);
  const tx = db.transaction(() => { for (const m of muda) upd.run(m.id, empresaId, LOJA, m.func, m.vol, m.estag); });
  tx();
  return { ok: true, muda: muda.length, naoCasou };
}

function marcarFlag(empresaId, chave) {
  db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor')
    .run(empresaId, chave, new Date().toISOString().slice(0, 10));
}

function semearPadraoSePreciso(empresaId) {
  try {
    // AUTO-CURA por ESTADO (não por flag): re-marca/semeia a menos que a equipe já esteja na loja-farmarocha
    // com função (≥18). Conserta o caso "flag marcada mas dados não gravados" que travava Rio Real/Inhambupe.
    const comFunc = db.prepare("SELECT COUNT(*) n FROM esc_pessoa WHERE empresa_id=? AND loja_base_id=? AND funcao_escala IS NOT NULL AND funcao_escala<>''").get(empresaId, LOJA).n;
    if (comFunc >= 18) { marcarFlag(empresaId, FLAG); return { pulou: 'ja-correto', comFunc }; }
    const r = semearFuncoes(empresaId, { aplicar: true });
    marcarFlag(empresaId, FLAG);
    console.log(`✅ escala: funções de Farma Rocha semeadas — ${r.muda} colaborador(es) marcados na loja-farmarocha.`);
    if ((r.naoCasou || []).length) console.log('   ⚠️ função não casou (ajustar na tela):', r.naoCasou.join(', '));
    return r;
  } catch (e) { console.error('escala: seed de funções Farma Rocha falhou —', e.message); return { erro: e.message }; }
}

// TURMAS a partir das funções (mesmo fallback do Rio Real): 2 turmas, mínimo operacional=floor(pool×5/7).
function garantirColunaOficial() {
  try {
    const cols = db.prepare('PRAGMA table_info(esc_turma)').all().map(c => c.name);
    if (!cols.includes('oficial')) db.exec('ALTER TABLE esc_turma ADD COLUMN oficial INTEGER DEFAULT 0');
  } catch { /* tabela ainda não existe */ }
}

function semearTurmasSePreciso(empresaId) {
  try {
    garantirColunaOficial();
    // AUTO-CURA (não depende de flag): só pula se já tem turma OFICIAL em Farma Rocha. Senão, re-semeia.
    const certo = db.prepare("SELECT 1 FROM esc_turma WHERE empresa_id=? AND loja_id=? AND oficial=1 LIMIT 1").get(empresaId, LOJA);
    if (certo) {
      db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor').run(empresaId, FLAG_TURMAS, new Date().toISOString().slice(0, 10));
      return { pulou: 'ja-correto' };
    }
    const esc = require('./escalaTrabalho');
    const pessoas = esc.listarPessoas(empresaId, CIDADE).filter(p => p.ativo !== false && !p.volante && !p.estagiario);
    const cont = {}; for (const p of pessoas) { const f = p.funcao_escala; if (f && f !== 'Farmacêutico' && f !== 'Limpeza') cont[f] = (cont[f] || 0) + 1; }
    const min = {}; for (const f of Object.keys(cont)) min[f] = Math.max(1, Math.floor(cont[f] * 5 / 7)); // mínimo OPERACIONAL (desconta folga)
    if (!Object.keys(min).length) return { pulou: 'sem-funcoes' };
    const minJ = JSON.stringify(min), dias = '[1,1,1,1,1,0,0]'; // seg–sex (sábado/domingo terão rodízio próprio)
    // re-semeia: apaga turmas antigas de Farma Rocha e recria OFICIAIS (oficial=1 → gerador trava o mínimo).
    db.prepare('DELETE FROM esc_turma WHERE empresa_id=? AND loja_id=?').run(empresaId, LOJA);
    const ins = db.prepare('INSERT INTO esc_turma (empresa_id, loja_id, nome, inicio, fim, dias_json, min_func_json, oficial, ordem, ativo) VALUES (?,?,?,?,?,?,?,1,?,1)');
    const tx = db.transaction(() => { ENVELOPE.forEach(([nome, ini, fim], i) => ins.run(empresaId, LOJA, nome, ini, fim, dias, minJ, i)); });
    tx();
    db.prepare('INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor')
      .run(empresaId, FLAG_TURMAS, new Date().toISOString().slice(0, 10));
    console.log(`✅ escala: turmas OFICIAIS de Farma Rocha semeadas — 2 turma(s), mínimo travado. min=${minJ}`);
    return { ok: true, criadas: 2, min };
  } catch (e) { console.error('escala: seed de turmas Farma Rocha falhou —', e.message); return { erro: e.message }; }
}

module.exports = { semearFuncoes, semearPadraoSePreciso, semearTurmasSePreciso, FUNCOES, CIDADE, LOJA };

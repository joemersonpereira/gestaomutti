// 462_sup_acao_enxuto.js — Ações da loja: padrão só Arrumação + Engajamento (Joe 2026-12-10).
// A migração 460 semeou 6 ações default (Arrumação, Engajamento, Vitrine, Reposição, Limpeza,
// Fardamento). O Joe quer só as 2 primeiras — "basta ter arrumação e engajamento". As outras 4
// são cadastráveis (a gestão readiciona quando quiser em ⚙️ Gerenciar ações), então removemos as
// 4 extras DEFAULT e as notas órfãs que apontavam pra elas. Idempotente (roda 1x; se já foram
// tiradas, no-op). NÃO mexe em ações que a gestão tenha criado/renomeado fora desses 4 nomes.
// v2.0 (Postgres): seed de sup_acao deve nascer só com ('Arrumação da loja','Engajamento da equipe').
const db = require('../connection');
console.log('▶ Migração 462 — Ações da loja: padrão enxuto (Arrumação + Engajamento)');

// a tabela pode não existir em bases muito antigas que ainda não rodaram a 460
const temTabela = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='sup_acao'`).get();
if (!temTabela) { console.log('  • sup_acao ainda não existe — nada a fazer'); return; }

const EXTRAS = ['Vitrine e exposição', 'Reposição / ruptura', 'Limpeza', 'Fardamento'];
const ph = EXTRAS.map(() => '?').join(',');

// as ações extras a remover (por nome exato do seed), com seus ids
const alvo = db.prepare(`SELECT id, empresa_id FROM sup_acao WHERE nome IN (${ph})`).all(...EXTRAS);
let nNotas = 0, nAcoes = 0;
const delNota = db.prepare(`DELETE FROM sup_validacao WHERE empresa_id=? AND tipo='acao' AND ref_id=?`);
const delAcao = db.prepare(`DELETE FROM sup_acao WHERE id=?`);
db.transaction(() => {
  for (const a of alvo) {
    nNotas += delNota.run(a.empresa_id, String(a.id)).changes; // notas órfãs dessa ação
    nAcoes += delAcao.run(a.id).changes;
  }
})();
console.log(`✓ Migração 462 concluída — ${nAcoes} ação(ões) extra removida(s), ${nNotas} nota(s) órfã(s) apagada(s)`);

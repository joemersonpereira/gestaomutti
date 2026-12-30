// 477_organizacao_validadores.js — Joe 2026-12-30 (correção supervisão, itens 2 e 3):
// os indicadores do VALIDADOR do supervisor (checklist, tarefas/avisos, campanhas, ações da loja)
// eram calculados em `live` mas foram DESATIVADOS em indicadores_def pela migração 464 → não
// apareciam no pilar Organização da aba Rede. Reativa-os no pilar 'organizacao' (ativo=1, fonte
// 'live'), por LOJA (loja_id) — assim o validador impacta só a loja dele (item 3).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// INSERT INTO indicadores_def (id,empresa_id,pilar_id,nome,min,fonte,ordem,ativo) VALUES (...)
//   ON CONFLICT (id) DO UPDATE SET pilar_id='organizacao', ativo=true, fonte='live';
const db = require('../connection');
const EMP = 'empresa-mutti-001';
console.log('▶ Migração 477 — validadores (checklist/tarefas/campanhas/ações) no pilar Organização');

// pilar, id, nome, min(valor aceitável), ordem — após pedidos_transf(1)/transf_pendentes(2)
const COMP = [
  ['organizacao', 'checklist',           'Validador de checklist',       90, 3],
  ['organizacao', 'tarefas_prazo',        'Tarefas e avisos no prazo',    85, 4],
  ['organizacao', 'campanhas_cumpridas',  'Campanhas cumpridas',          80, 5],
  ['organizacao', 'acoes_sup',            'Ações da loja',                80, 6],
];
const tx = db.transaction(() => {
  const temPilares = db.prepare('SELECT 1 FROM pilares WHERE empresa_id=? LIMIT 1').get(EMP);
  if (!temPilares) { console.log('  (empresa sem pilares; a semente cuida)'); return; }
  const up = db.prepare(`INSERT INTO indicadores_def (id,empresa_id,pilar_id,nome,min,fonte,acao,ordem,ativo)
    VALUES (@id,@eid,@pilar,@nome,@min,'live',NULL,@ordem,1)
    ON CONFLICT(id) DO UPDATE SET pilar_id=excluded.pilar_id, nome=excluded.nome, min=excluded.min, fonte='live', ordem=excluded.ordem, ativo=1`);
  for (const [pilar, id, nome, min, ordem] of COMP) up.run({ id, eid: EMP, pilar, nome, min, ordem });
  console.log('  ✓ 4 validadores reativados no pilar Organização.');
});
tx();
console.log('✓ Migração 477 concluída.');

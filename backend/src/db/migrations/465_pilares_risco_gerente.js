// 465 — Acrescenta ao pilar Qualidade os indicadores de RISCO (acompanhamento da gestão):
// Cancelamentos, Estornos e Erros de cartão. Reusam a meta já cadastrada na Tesouraria
// (tesouraria_meta: cancelamentos/estornos/erros_cartao). (Joe 2026-12-11)
const db = require('../connection');
const EMP = 'empresa-mutti-001';
console.log('▶ Migração 465 — risco (cancelamentos/estornos/erros de cartão) no pilar Qualidade');

const RISCO = [
  // id,             nome,                    min, ordem
  ['cancelamentos', 'Cancelamentos (% vendas)',    85, 3],
  ['estornos',      'Estornos (% vendas)',         90, 4],
  ['erros_cartao',  'Erros de cartão (% vendas)',  85, 5],
];
const tx = db.transaction(() => {
  const temQualidade = db.prepare("SELECT 1 FROM pilares WHERE empresa_id=? AND id='qualidade' LIMIT 1").get(EMP);
  if (!temQualidade) { console.log('  (sem pilar Qualidade; a semente aplicará)'); return; }
  const up = db.prepare(`INSERT INTO indicadores_def (id,empresa_id,pilar_id,nome,min,fonte,acao,ordem,ativo)
    VALUES (@id,@eid,'qualidade',@nome,@min,'live',NULL,@ordem,1)
    ON CONFLICT(id) DO UPDATE SET pilar_id='qualidade', nome=excluded.nome, min=excluded.min, fonte='live', ordem=excluded.ordem, ativo=1`);
  for (const [id, nome, min, ordem] of RISCO) up.run({ id, eid: EMP, nome, min, ordem });
  console.log('  ✓ 3 indicadores de risco ativados no pilar Qualidade.');
});
tx();
console.log('✓ Migração 465 concluída.');

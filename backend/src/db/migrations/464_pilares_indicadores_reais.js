// 464 — Pilares do gerente com os indicadores que a empresa REALMENTE usa + tolerâncias.
// Joe 2026-12-11: trocar a composição antiga (meta_vendas/auditoria/nps/checklist…) pelos indicadores
// reais, distribuídos nos 4 pilares:
//   Resultado   = Identificação, PBM, Vitaminas, Campanhas (média da loja = média dos vendedores)
//   Performance = Pdv+, Filipeta
//   Qualidade   = Conduta, Produtos vencidos (% perda)
//   Organização = Pedidos de transferência, Transferências pendentes
// Transferências e Vencidos REUSAM a meta já cadastrada em Compras (transf_dias, vencido_perda_max);
// Filipeta ganha "valor aceitável" próprio (tabela indicador_tolerancia). Não apaga os antigos:
// apenas desativa (preserva histórico/nota manual).
const db = require('../connection');
const EMP = 'empresa-mutti-001';
console.log('▶ Migração 464 — pilares do gerente com indicadores reais + tolerâncias');

// 1) Tolerâncias (valor aceitável) de indicadores de acompanhamento SEM meta própria (ex.: Filipeta).
db.exec(`CREATE TABLE IF NOT EXISTS indicador_tolerancia (
  empresa_id TEXT NOT NULL,
  indicador_id TEXT NOT NULL,
  valor_aceitavel REAL,
  direcao TEXT DEFAULT 'maior',   -- 'maior' = quanto maior melhor; 'menor' = quanto menor melhor
  atualizado_em TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, indicador_id)
);`);

// 2) Recompõe os pilares (só se a empresa já tem pilares montados; senão a semente cuida).
const COMPOSICAO = [
  // pilar,        id,                 nome,                             min, ordem
  ['resultado',    'identificacao',    'Identificação do cliente',        90, 1],
  ['resultado',    'pbm',              'PBM',                             75, 2],
  ['resultado',    'vitaminas',        'Vitaminas',                       80, 3],
  ['resultado',    'campanha',         'Campanhas',                       80, 4],
  ['performance',  'cadastro',         'Pdv+ (conversão)',                80, 1],
  ['performance',  'filipeta',         'Filipeta (conversão)',            70, 2],
  ['qualidade',    'conduta',          'Conduta',                         95, 1],
  ['qualidade',    'vencidos',         'Produtos vencidos (perda %)',     85, 2],
  ['organizacao',  'pedidos_transf',   'Pedidos de transferência',        85, 1],
  ['organizacao',  'transf_pendentes', 'Transferências pendentes',        85, 2],
];
const tx = db.transaction(() => {
  const temPilares = db.prepare('SELECT 1 FROM pilares WHERE empresa_id=? LIMIT 1').get(EMP);
  if (!temPilares) { console.log('  (empresa sem pilares; a semente aplicará a composição nova)'); return; }
  db.prepare('UPDATE indicadores_def SET ativo=0 WHERE empresa_id=?').run(EMP); // desativa os antigos
  const up = db.prepare(`INSERT INTO indicadores_def (id,empresa_id,pilar_id,nome,min,fonte,acao,ordem,ativo)
    VALUES (@id,@eid,@pilar,@nome,@min,'live',NULL,@ordem,1)
    ON CONFLICT(id) DO UPDATE SET pilar_id=excluded.pilar_id, nome=excluded.nome, min=excluded.min, fonte='live', ordem=excluded.ordem, ativo=1`);
  for (const [pilar, id, nome, min, ordem] of COMPOSICAO) up.run({ id, eid: EMP, pilar, nome, min, ordem });
  // Filipeta: o "valor aceitável" começa no padrão do código (lib/pilares.TOLERANCIAS_INDICADORES) e
  // é cadastrado na tela de Valores Aceitáveis; não semeamos linha aqui p/ não divergir dev/prod.
  console.log('  ✓ 10 indicadores reais ativados nos 4 pilares; antigos desativados.');
});
tx();
console.log('✓ Migração 464 concluída.');

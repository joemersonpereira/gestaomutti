// 455_sup_validacao.js — Validadores do SUPERVISÃO (Joe 2026-12-08).
// O supervisor valida, por loja, a execução de: checklist (diário), campanhas (por evento do
// calendário de Marketing) e ações de loja (arrumação + engajamento, mensal). Cada marca vira
// NOTA que alimenta os INDICADORES dos PILARES do gerente (lib/pilares) → aparece na visão do
// gerente E no Fechamento. Ver [[mutti-supervisao-menu]].
// tipos: 'checklist' (data=dia) · 'campanha' (data=dia do evento, ref_id=evento tmkt_calendario)
//        · 'arrumacao' / 'engajamento' (data=1º dia do mês, nota 0–100).
const db = require('../connection');

db.prepare(`CREATE TABLE IF NOT EXISTS sup_validacao (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  loja_id    TEXT NOT NULL,
  tipo       TEXT NOT NULL,            -- checklist | campanha | arrumacao | engajamento
  data       TEXT NOT NULL,            -- YYYY-MM-DD (dia, data do evento, ou 1º do mês)
  ref_id     TEXT,                     -- evento do calendário (campanha); NULL nos demais
  ref_nome   TEXT,                     -- nome do evento (cache p/ exibir)
  valor      INTEGER DEFAULT 100,      -- 0..100 (checklist/campanha: 0 ou 100; ações: nota)
  obs        TEXT,
  criado_por TEXT,
  criado_em  TEXT DEFAULT (datetime('now')),
  UNIQUE (empresa_id, loja_id, tipo, data, ref_id)
)`).run();
db.prepare(`CREATE INDEX IF NOT EXISTS idx_supvalid ON sup_validacao (empresa_id, tipo, data)`).run();

// 2 indicadores NOVOS em Organização (Joe 2026-12-08): "Ações — arrumação de loja" e
// "Engajamento da equipe nas ações". Inseridos em indicadores_def p/ quem já tem o pilar.
const orgs = db.prepare(`SELECT DISTINCT empresa_id FROM pilares WHERE id='organizacao'`).all();
const ins = db.prepare(`INSERT OR IGNORE INTO indicadores_def (id,empresa_id,pilar_id,nome,min,fonte,acao,ordem,ativo)
  VALUES (?,?,'organizacao',?,?,'live',?,?,1)`);
for (const { empresa_id } of orgs) {
  ins.run('acoes_arrumacao', empresa_id, 'Ações — arrumação de loja', 85, 'Arrumação da loja nas ações abaixo do esperado — alinhar com o gerente.', 10);
  ins.run('engajamento_acoes', empresa_id, 'Engajamento da equipe nas ações', 85, 'Equipe pouco engajada nas ações — trabalhar motivação e participação.', 11);
}

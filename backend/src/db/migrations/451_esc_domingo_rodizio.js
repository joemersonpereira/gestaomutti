// 451_esc_domingo_rodizio.js — RODÍZIO de domingo (automático, sem planilha depois de semeado).
// Joe 2026-12-08: "a ideia é no futuro não usar planilha, o sistema faz tudo". O domingo é um rodízio
// de N semanas por VAGA (Equipe 1, Apoio, Online 1…); o sistema gira sozinho a cada domingo.
//   esc_domingo_vaga  — as vagas do domingo e quem faz cada semana do ciclo (rodízio).
//   esc_domingo_cfg   — âncora (um domingo de referência + sua semana no ciclo) e tamanho do ciclo.
// A planilha só SEMEIA isso uma vez. Depois o gerador escala qualquer domingo pela posição no ciclo.
const db = require('../connection');

db.prepare(`CREATE TABLE IF NOT EXISTS esc_domingo_vaga (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  cidade TEXT NOT NULL,
  vaga TEXT NOT NULL,                -- rótulo da vaga (ex.: "Equipe 1", "Apoio", "Online 1")
  ordem INTEGER NOT NULL DEFAULT 0,  -- ordem/posição da vaga na grade (distingue 2 "Equipe 1")
  ciclo_semana INTEGER NOT NULL,     -- 1..ciclo_len
  colaborador_id TEXT,               -- quem faz essa vaga nessa semana do ciclo
  loja_id TEXT,                      -- loja onde trabalha no domingo (default = loja base)
  atualizado_em TEXT DEFAULT (datetime('now'))
)`).run();
db.prepare(`CREATE INDEX IF NOT EXISTS idx_esc_dom_vaga ON esc_domingo_vaga (empresa_id, cidade, ciclo_semana)`).run();

db.prepare(`CREATE TABLE IF NOT EXISTS esc_domingo_cfg (
  empresa_id TEXT NOT NULL,
  cidade TEXT NOT NULL,
  data_ancora TEXT NOT NULL,         -- ISO de um domingo de referência
  semana_ancora INTEGER NOT NULL,    -- a semana do ciclo (1..ciclo_len) desse domingo
  ciclo_len INTEGER NOT NULL DEFAULT 4,
  atualizado_em TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, cidade)
)`).run();

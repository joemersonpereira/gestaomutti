// 472_esc_feriado_rodizio.js — FERIADO com escala própria (Joe 2026-12-12: "bote o Excel do 25/12 e 01/01").
// Alguns feriados têm equipe reduzida própria, por LOJA, com horário por vaga (ex.: 25/12 e 01/01). Igual
// ao sábado, mas keyed por DATA específica (não por semana do ciclo). Quem não está no roster descansa.
//   esc_feriado_vaga — a escala de um feriado (data, loja, vaga, horário, quem faz).
const db = require('../connection');

db.prepare(`CREATE TABLE IF NOT EXISTS esc_feriado_vaga (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  cidade TEXT NOT NULL,
  data TEXT NOT NULL,                 -- ISO do feriado (ex.: 2026-12-25)
  loja_id TEXT NOT NULL,              -- loja onde trabalha no feriado
  vaga TEXT NOT NULL,                 -- rótulo da vaga
  ordem INTEGER NOT NULL DEFAULT 0,
  colaborador_id TEXT,               -- quem faz a vaga nesse feriado
  horario TEXT,                       -- horário da vaga no feriado
  atualizado_em TEXT DEFAULT (datetime('now'))
)`).run();
db.prepare(`CREATE INDEX IF NOT EXISTS idx_esc_fer_vaga ON esc_feriado_vaga (empresa_id, cidade, data)`).run();

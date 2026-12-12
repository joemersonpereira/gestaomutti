// 471_esc_sabado_rodizio.js — RODÍZIO de sábado (automático, igual ao domingo mas por LOJA + horário).
// Joe 2026-12-12: "sobe pra produção considerando o quadro de sábado". Diferente do domingo, no sábado
// as 3 lojas abrem — cada pessoa trabalha na SUA loja com o horário da sua vaga. Rodízio de N semanas.
//   esc_sabado_vaga — vaga do sábado (loja, horário) e quem faz cada semana do ciclo.
// A ÂNCORA/ciclo reaproveita esc_domingo_cfg (sábado 05/12 cai na mesma semana do ciclo que o domingo 06/12).
const db = require('../connection');

db.prepare(`CREATE TABLE IF NOT EXISTS esc_sabado_vaga (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  cidade TEXT NOT NULL,
  loja_id TEXT NOT NULL,              -- loja onde trabalha no sábado
  vaga TEXT NOT NULL,                 -- rótulo da vaga (ex.: "Atendente", "Caixa", "Online")
  ordem INTEGER NOT NULL DEFAULT 0,   -- posição da vaga na grade da loja (distingue 2 "Atendente")
  ciclo_semana INTEGER NOT NULL,      -- 1..ciclo_len
  colaborador_id TEXT,               -- quem faz essa vaga nessa semana do ciclo
  horario TEXT,                       -- horário da vaga no sábado (ex.: "07:30-13:00")
  atualizado_em TEXT DEFAULT (datetime('now'))
)`).run();
db.prepare(`CREATE INDEX IF NOT EXISTS idx_esc_sab_vaga ON esc_sabado_vaga (empresa_id, cidade, ciclo_semana)`).run();

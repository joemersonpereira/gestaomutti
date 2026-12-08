// 450_esc_pessoa_disponibilidade.js — janela(s) de horário em que a pessoa está DISPONÍVEL p/ cobrir.
// Joe 2026-12-08: fixos têm horário fixo (horario_semana); volantes e estagiários têm DISPONIBILIDADE
// (ex.: estagiário avisa quando pode fazer as 5h) — o gerador usa isso p/ escolher substituto.
// Texto livre no mesmo formato do horário ("07:00-12:00 / 14-19"); vazio = sem restrição de janela.
const db = require('../connection');
const cols = db.prepare("PRAGMA table_info(esc_pessoa)").all().map(c => c.name);
if (!cols.includes('disponibilidade')) {
  db.prepare("ALTER TABLE esc_pessoa ADD COLUMN disponibilidade TEXT").run();
}

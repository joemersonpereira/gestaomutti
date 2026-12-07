// 443_calendario_excecoes.js — Joe 2026-12-07 (Calendário de Trade):
// Um evento recorrente (ex. "Oferta Delivery" toda quinta) pode NÃO ocorrer num dia específico
// (feriado, imprevisto). Em vez de encerrar a recorrência toda, guardamos as DATAS PULADAS.
//   - tmkt_calendario.excecoes_json: JSON array de 'YYYY-MM-DD' que a recorrência deve pular.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE tmkt_calendario ADD COLUMN IF NOT EXISTS excecoes_json jsonb DEFAULT '[]';
//   -- ao expandir a recorrência (grade da gestão e portal do fornecedor), pular as datas
//   -- presentes neste array. Alternativa relacional: tabela tmkt_calendario_excecao(evento_id, data).
const db = require('../connection');
console.log('▶ Migração 443 — tmkt_calendario.excecoes_json (datas puladas da recorrência)');

const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tmkt_calendario'").get();
if (temTab) {
  const has = db.prepare("PRAGMA table_info(tmkt_calendario)").all().some(c => c.name === 'excecoes_json');
  if (!has) db.exec("ALTER TABLE tmkt_calendario ADD COLUMN excecoes_json TEXT DEFAULT '[]'");
}

console.log('✓ Migração 443 concluída');

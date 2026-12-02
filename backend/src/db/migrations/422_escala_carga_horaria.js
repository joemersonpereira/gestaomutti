// 422_escala_carga_horaria.js — Joe 2026-12-02: a escala passa a considerar a CARGA HORÁRIA semanal.
// No 5x2 a jornada semanal é reduzida (ex.: 42h) e a redução (as 2h vs 44h) é DILUÍDA nos dias trabalhados
// (≈ 42/5 = 8h24/dia). Guardamos a carga alvo e o intervalo na regra (esc_regra). ALTER idempotente.
const db = require('../connection');
function addCol(tabela, coluna, ddl) {
  const existe = db.prepare(`PRAGMA table_info(${tabela})`).all().some(c => c.name === coluna);
  if (!existe) { db.prepare(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${ddl}`).run(); return true; }
  return false;
}
try {
  const a = addCol('esc_regra', 'carga_semanal_horas', 'REAL DEFAULT 42'); // 42h no 5x2 (44h − 2h), editável
  const b = addCol('esc_regra', 'intervalo_horas', 'REAL DEFAULT 1');       // intervalo (almoço) p/ calcular a saída
  console.log(`✅ migration 422: esc_regra +carga_semanal_horas(${a?'nova':'ok'}) +intervalo_horas(${b?'nova':'ok'})`);
} catch (e) { console.log('⚠️ migration 422 (esc_regra ainda não existe?):', e.message); }

/* === Caminho técnico v2.0 (Postgres) ===
ALTER TABLE esc_regra ADD COLUMN IF NOT EXISTS carga_semanal_horas numeric DEFAULT 42;
ALTER TABLE esc_regra ADD COLUMN IF NOT EXISTS intervalo_horas numeric DEFAULT 1;
-- carga_semanal_horas = jornada alvo da semana (5x2 = 42h, 44h−2h de redução); jornada/dia = carga/dias do
-- regime (5x2→/5, 6x1→/6). O sistema distribui a jornada pelos dias trabalhados e ALERTA quando o horário
-- cadastrado da semana não fecha nessa carga (tolerância ~10min). intervalo_horas = almoço (p/ sugerir a saída).
*/

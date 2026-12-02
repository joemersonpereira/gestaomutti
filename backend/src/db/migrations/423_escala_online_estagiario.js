// 423_escala_online_estagiario.js — Joe 2026-12-02: Escala v2.
//  • função ONLINE (atendimento online): a loja ganha "mín. online" por dia (esc_loja.min_online_json).
//  • ESTAGIÁRIO na escala com regime próprio: regime/carga por PESSOA (sobrepõe o global) + pode trabalhar
//    domingo + flag estagiário (fica FORA da necessidade CLT da loja — é mão extra). esc_pessoa ganha os campos.
// ALTER idempotente.
const db = require('../connection');
function addCol(tabela, coluna, ddl) {
  const existe = db.prepare(`PRAGMA table_info(${tabela})`).all().some(c => c.name === coluna);
  if (!existe) { db.prepare(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${ddl}`).run(); return true; }
  return false;
}
try {
  addCol('esc_loja', 'min_online_json', 'TEXT');            // [Seg..Dom] mínimo de pessoas no online por dia
  addCol('esc_pessoa', 'regime', 'TEXT');                   // 5x2 | 6x1 (null = usa o global)
  addCol('esc_pessoa', 'carga_semanal_horas', 'REAL');      // carga própria (null = usa a global); estagiário = 30
  addCol('esc_pessoa', 'pode_domingo', 'INTEGER DEFAULT 0');// 1 = pode escalar no domingo sem as travas de domingo
  addCol('esc_pessoa', 'estagiario', 'INTEGER DEFAULT 0');  // 1 = estagiário (fora da necessidade CLT; mão extra)
  console.log('✅ migration 423: esc_loja +min_online_json; esc_pessoa +regime +carga_semanal_horas +pode_domingo +estagiario');
} catch (e) { console.log('⚠️ migration 423 (esc_loja/esc_pessoa ainda não existem?):', e.message); }

/* === Caminho técnico v2.0 (Postgres) ===
ALTER TABLE esc_loja   ADD COLUMN IF NOT EXISTS min_online_json jsonb;
ALTER TABLE esc_pessoa ADD COLUMN IF NOT EXISTS regime text;              -- null => global
ALTER TABLE esc_pessoa ADD COLUMN IF NOT EXISTS carga_semanal_horas numeric; -- null => global; estagiário 30
ALTER TABLE esc_pessoa ADD COLUMN IF NOT EXISTS pode_domingo boolean DEFAULT false;
ALTER TABLE esc_pessoa ADD COLUMN IF NOT EXISTS estagiario boolean DEFAULT false;
-- Gerador: função 'Online' conta p/ min_online; estagiário NÃO entra na necessidade CLT (n) mas soma nas
-- funções (ex.: min_online); folgas/semana e domingos usam o regime/pode_domingo da pessoa quando setados.
*/

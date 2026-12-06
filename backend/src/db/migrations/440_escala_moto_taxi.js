// 440_escala_moto_taxi.js — Joe 2026-12-05 (módulo Escala de Trabalho):
// marca por dia-da-semana que o ENTREGADOR da loja é coberto por MOTO-TÁXI (terceirizado).
// Quando ligado no dia, o gerador NÃO exige entregador próprio e NÃO alerta "falta entregador"
// naquele dia (o serviço de moto-táxi cobre). É cadastro por loja (nada fixo no código).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE esc_loja ADD COLUMN IF NOT EXISTS moto_taxi_entregador_json text;  -- JSON int[7] (dom=idx6), 1/0
const db = require('../connection');
console.log('▶ Migração 440 — esc_loja.moto_taxi_entregador_json (moto-táxi cobre entregador)');

// esc_loja é criada na 415; se ainda não existe neste banco, nada a fazer (será criada já com schema atual).
const temTabela = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='esc_loja'").get();
if (temTabela) {
  const has = db.prepare("PRAGMA table_info(esc_loja)").all().some(c => c.name === 'moto_taxi_entregador_json');
  if (!has) db.exec('ALTER TABLE esc_loja ADD COLUMN moto_taxi_entregador_json TEXT');
}

console.log('✓ Migração 440 concluída');

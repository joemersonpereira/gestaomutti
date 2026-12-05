// 434_meta_cadernos.js — Joe 2026-12-05: meta de CAMPANHA por cadernos de oferta.
// Cada campanha (linha de `metas`, modo='cadernos') tem o SEU conjunto de cadernos de oferta.
// A apuração é em UNIDADES: a loja (e cada vendedor) precisa vender X unidades dos itens dos
// cadernos selecionados. Esta tabela liga a campanha aos cadernos do ERP que a compõem.
// Idempotente.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS meta_cadernos (
//   id         text PRIMARY KEY,
//   empresa_id text NOT NULL,
//   meta_id    text NOT NULL REFERENCES metas(id) ON DELETE CASCADE,
//   caderno_id text NOT NULL,          -- cadernooferta.id do ERP (bigint como texto)
//   nome       text,
//   UNIQUE(meta_id, caderno_id));
// Apuração (unidades) = SUM(itemvenda.quantidade) onde iv.embalagemid IN
//   (SELECT embalagemid FROM itemcadernooferta WHERE cadernoofertaid = ANY(<cadernos da meta>)),
//   no período, por unidadenegócio (loja) e, por vendedor, com o SELLER_JOIN da premiação.
// A meta em si (valor_meta/valor_super na linha `metas`) está em UNIDADES quando modo='cadernos'.
const db = require('../connection');
console.log('▶ Migração 434 — meta_cadernos (campanha por cadernos de oferta)');

db.exec(`CREATE TABLE IF NOT EXISTS meta_cadernos (
  id         TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL,
  meta_id    TEXT NOT NULL,
  caderno_id TEXT NOT NULL,
  nome       TEXT,
  UNIQUE(meta_id, caderno_id)
)`);
console.log('✓ Migração 434 concluída (meta_cadernos)');

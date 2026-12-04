// 432_transferencia_pedido_arquivado.js — Joe 2026-12-04: "arquivar" pedido de transferência.
// O ERP (pedidotransferencia) mantém pedidos antigos em status B (Em separação) mesmo depois de a
// EXECUÇÃO (tabela transferencia) ter sido cancelada/recebida — não há FK ligando os dois, e o ERP é
// SOMENTE LEITURA, então não dá pra fechá-los lá por aqui. Esta tabela guarda, no banco do app, os
// códigos de pedido que a gestão marcou como "resolvidos/mortos" para sumirem da tela de Pedidos de
// Transferência (reversível). Chave = código do pedido no ERP (estável e único). Idempotente.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS transferencia_pedido_arquivado (
//   empresa_id    text    NOT NULL,
//   pedido_codigo integer NOT NULL,          -- pedidotransferencia.codigo do ERP
//   origem        text,
//   destino       text,
//   motivo        text,
//   arquivado_por text,
//   arquivado_em  timestamptz DEFAULT now(),
//   PRIMARY KEY (empresa_id, pedido_codigo));
// Uso: a consulta de pedidos pendentes (status A/B no ERP) exclui os códigos presentes aqui, salvo
// quando o usuário pede para ver os arquivados. Restaurar = DELETE da linha.
const db = require('../connection');
console.log('▶ Migração 432 — transferencia_pedido_arquivado');

db.exec(`CREATE TABLE IF NOT EXISTS transferencia_pedido_arquivado (
  empresa_id    TEXT    NOT NULL,
  pedido_codigo INTEGER NOT NULL,
  origem        TEXT,
  destino       TEXT,
  motivo        TEXT,
  arquivado_por TEXT,
  arquivado_em  TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, pedido_codigo)
)`);
console.log('✓ Migração 432 concluída (transferencia_pedido_arquivado)');

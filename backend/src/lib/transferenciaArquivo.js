// transferenciaArquivo.js — Joe 2026-12-04. "Arquivar" pedidos de transferência no banco do APP
// (o ERP é somente leitura; pedidos ficam presos em status B mesmo com a execução já cancelada).
// Marca códigos de pedido como resolvidos/mortos para sumirem da tela de Pedidos de Transferência.
const db = require('../db/connection');

// Set dos códigos arquivados (p/ excluir da listagem). Chave = pedidotransferencia.codigo.
function codigosSet(empresaId) {
  const rows = db.prepare('SELECT pedido_codigo FROM transferencia_pedido_arquivado WHERE empresa_id=?').all(empresaId);
  return new Set(rows.map(r => Number(r.pedido_codigo)));
}

function listar(empresaId) {
  return db.prepare(`SELECT pedido_codigo codigo, origem, destino, motivo, arquivado_por, arquivado_em
    FROM transferencia_pedido_arquivado WHERE empresa_id=? ORDER BY arquivado_em DESC`).all(empresaId)
    .map(r => ({ ...r, codigo: Number(r.codigo) }));
}

// Arquiva um ou vários pedidos. itens = [{ codigo, origem, destino }]. motivo/usuario comuns.
function arquivar(empresaId, itens, { motivo = '', usuario = '' } = {}) {
  const lista = (Array.isArray(itens) ? itens : [itens]).filter(i => i && Number(i.codigo));
  if (!lista.length) throw new Error('Informe o(s) código(s) do pedido.');
  const up = db.prepare(`INSERT INTO transferencia_pedido_arquivado (empresa_id, pedido_codigo, origem, destino, motivo, arquivado_por)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(empresa_id, pedido_codigo) DO UPDATE SET origem=excluded.origem, destino=excluded.destino, motivo=excluded.motivo, arquivado_por=excluded.arquivado_por, arquivado_em=datetime('now')`);
  const tx = db.transaction(() => { for (const i of lista) up.run(empresaId, Number(i.codigo), i.origem || null, i.destino || null, String(motivo || '').trim() || null, usuario || null); });
  tx();
  return { ok: true, n: lista.length };
}

function desarquivar(empresaId, codigo) {
  const r = db.prepare('DELETE FROM transferencia_pedido_arquivado WHERE empresa_id=? AND pedido_codigo=?').run(empresaId, Number(codigo));
  return { ok: r.changes > 0 };
}

module.exports = { codigosSet, listar, arquivar, desarquivar };

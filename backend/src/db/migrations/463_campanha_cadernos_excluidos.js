// 463 — exclusões do auto-incluir de cadernos no indicador "Campanhas".
// Os cadernos de oferta criados no mês COM VIGÊNCIA no mês entram sozinhos na seleção de Campanhas;
// se o usuário TIRAR um, o caderno fica aqui pra NÃO voltar automaticamente. (Joe 2026-12-11)
const db = require('../connection');
console.log('▶ Migração 463 — campanha_cadernos_excluidos (lembrar o que foi tirado do auto-incluir)');
db.exec(`CREATE TABLE IF NOT EXISTS campanha_cadernos_excluidos (
  empresa_id TEXT NOT NULL,
  caderno_id TEXT NOT NULL,   -- id do cadernooferta no ERP (texto)
  criado_em TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, caderno_id)
);`);
console.log('✓ Migração 463 concluída.');

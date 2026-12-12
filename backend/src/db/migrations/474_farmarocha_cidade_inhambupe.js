// 474_farmarocha_cidade_inhambupe.js — corrige a CIDADE da loja Farma Rocha para 'Inhambupe-BA'
// (Joe 2026-12-12). Estava como 'Esplanada-BA', a mesma da Mutti Esplanada, o que fazia a escala
// agrupar as DUAS lojas juntas (uma cidade só). Farma Rocha fica em Inhambupe → escala própria
// (turmas/domingo/feriado/folgas só dela). Idempotente (só mexe se ainda não estiver correto).
// v2.0 (Postgres): UPDATE lojas SET cidade='Inhambupe-BA' WHERE id='loja-farmarocha';
const db = require('../connection');

const r = db.prepare("SELECT cidade FROM lojas WHERE id='loja-farmarocha'").get();
if (r && r.cidade !== 'Inhambupe-BA') {
  db.prepare("UPDATE lojas SET cidade='Inhambupe-BA' WHERE id='loja-farmarocha'").run();
  console.log("✅ migr 474: Farma Rocha → cidade 'Inhambupe-BA' (era '" + r.cidade + "').");
}

// 452_loja_cidade_esplanada.js — corrige a CIDADE das lojas marcadas "Alagoinhas-BA".
// Joe 2026-12-08: "não existe nenhuma loja na cidade de Alagoinhas". As lojas da região de
// Esplanada (Mutti/Ultra Esplanada, Escritório, Farma Rocha, Posto) estavam com cidade
// 'Alagoinhas-BA' — isso criava uma cidade fantasma "Alagoinhas" no seletor da Escala e
// escondia "Esplanada". Correção ÚNICA: 'Alagoinhas-BA' → 'Esplanada-BA'. Depois disso o
// Joe pode reclassificar no cadastro de lojas qualquer uma que seja de outra cidade.
const db = require('../connection');

const r = db.prepare("UPDATE lojas SET cidade='Esplanada-BA' WHERE cidade='Alagoinhas-BA'").run();
if (r.changes) console.log(`[452] cidade das lojas 'Alagoinhas-BA' -> 'Esplanada-BA': ${r.changes} loja(s)`);

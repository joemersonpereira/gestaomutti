// 453_sup_caderno_sel.js — Cadernos de oferta selecionados para o menu SUPERVISÃO.
// Joe 2026-12-08: no Supervisão o supervisor escolhe QUAIS cadernos de oferta aparecem na
// visão de venda por caderno (R$ + unidades). Seleção SEPARADA da do indicador "Campanhas"
// (tabela campanha_cadernos) — uma não mexe na outra. Ver [[mutti-supervisao-menu]].
const db = require('../connection');

db.prepare(`CREATE TABLE IF NOT EXISTS sup_caderno_sel (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  caderno_id TEXT NOT NULL,              -- id do cadernooferta no ERP
  nome       TEXT,                       -- nome do caderno (cache p/ exibir sem bater no ERP)
  atualizado_em TEXT DEFAULT (datetime('now')),
  UNIQUE (empresa_id, caderno_id)
)`).run();

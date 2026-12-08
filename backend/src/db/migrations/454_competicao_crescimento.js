// 454_competicao_crescimento.js — competição por CRESCIMENTO (Joe 2026-12-08).
// "o ganhador não seja por quantidade e sim por crescimento": seleciono caderno/produto,
// analiso um período RETROATIVO (base) e ganha quem CRESCER mais % (ex.: loja que cresceu
// 10% a venda dos itens vs. o período-base). Guarda o período-base na competição.
// medida='crescimento' + premio_modelo='meta_cresc_valor' são tratados no app (não precisam
// de coluna). Ver [[mutti-premiacoes-reestrutura-2026-12-05]].
const db = require('../connection');

const cols = db.prepare("PRAGMA table_info(competicao)").all().map(c => c.name);
if (!cols.includes('base_ini')) db.prepare("ALTER TABLE competicao ADD COLUMN base_ini TEXT").run();
if (!cols.includes('base_fim')) db.prepare("ALTER TABLE competicao ADD COLUMN base_fim TEXT").run();

// 426_pesquisa_correcao_cheio.js — Joe 2026-12-04: o "nosso preço" do cruzamento passou a ser o ÚLTIMO
// PREÇO DE VENDA real praticado (balcão+PEC, PBM externo fora), não mais o preço cheio. Guardamos também
// o cheio e o % de desconto implícito em cada item de correção, pra mostrar "cheio → real" na tela. Idempotente.
const db = require('../connection');
const cols = db.prepare("PRAGMA table_info(pesquisa_correcao)").all().map(c => c.name);
if (!cols.includes('nosso_cheio')) db.prepare('ALTER TABLE pesquisa_correcao ADD COLUMN nosso_cheio REAL').run();
if (!cols.includes('desc_pct')) db.prepare('ALTER TABLE pesquisa_correcao ADD COLUMN desc_pct REAL').run();
console.log('✅ migration 426: pesquisa_correcao + nosso_cheio / desc_pct');

/* === Caminho técnico v2.0 (Postgres) ===
ALTER TABLE pesquisa_correcao ADD COLUMN IF NOT EXISTS nosso_cheio numeric;
ALTER TABLE pesquisa_correcao ADD COLUMN IF NOT EXISTS desc_pct numeric;
-- nosso_preco = ÚLTIMO preço de venda real (itemvenda.valortotal/quantidade da venda mais recente, status 'F',
--   balcão+PEC; PBM externo fora = pbmid cujo pbm.nome NÃO começa com 'PEC'). nosso_cheio = precovenda (cheio).
-- desc_pct = desconto implícito = round((1 - nosso_preco/nosso_cheio)*100).
-- Regra em pesquisaPrecoErp.precosPorEan: última venda na loja da cidade; se não houver, a última da rede; senão cheio.
*/

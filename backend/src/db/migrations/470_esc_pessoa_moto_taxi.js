// 470_esc_pessoa_moto_taxi.js — marcador "🏍️ Moto-táxi" no colaborador da escala.
// Joe 2026-12-12: um colaborador que, na verdade, é o moto-táxi (ex.: Wallan, cadastrado como
// Entregador no ERP, mas que faz a entrega como moto-táxi). Marcado assim ele SAI do rodízio normal
// da escala e ENTRA no pool de moto-táxi que cobre as folgas dos entregadores (aparece "🏍️ Moto-táxi
// Fulano" no dia do entregador, junto com os cadastrados na aba Moto-táxi).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
//   ALTER TABLE esc_pessoa ADD COLUMN IF NOT EXISTS moto_taxi boolean NOT NULL DEFAULT false;
// Carregar pessoas do gerador: WHERE ativo AND NOT moto_taxi (fora do rodízio).
// Pool de cobertura de entrega = esc_moto_taxi (ativos) ∪ colaboradores com moto_taxi=true.
const db = require('../connection');
const cols = db.prepare("PRAGMA table_info(esc_pessoa)").all().map(c => c.name);
if (!cols.includes('moto_taxi')) {
  db.prepare("ALTER TABLE esc_pessoa ADD COLUMN moto_taxi INTEGER DEFAULT 0").run();
}

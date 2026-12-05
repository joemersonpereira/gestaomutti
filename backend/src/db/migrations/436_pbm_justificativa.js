// 436_pbm_justificativa.js — Joe 2026-12-05 (épico Tela do Vendedor):
// o vendedor vê os itens elegíveis a PBM que NÃO passou pelo PBM (eleg − via, do ERP) e
// pode SE JUSTIFICAR direto no app. Guardamos a justificativa por item de venda.
// O gerente vê isso no Faturamento (quem está passando itens fora do PBM).
//
// Os MOTIVOS são um CADASTRO (não valor fixo no código): a gestão pode editar a lista.
// Semeado com motivos comuns; idempotente (INSERT OR IGNORE).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS pbm_justificativa_motivo (
//   id          bigserial PRIMARY KEY,
//   empresa_id  text NOT NULL,
//   rotulo      text NOT NULL,
//   ordem       int DEFAULT 0,
//   ativo       boolean DEFAULT true);
// CREATE TABLE IF NOT EXISTS pbm_justificativa (
//   id            bigserial PRIMARY KEY,
//   empresa_id    text NOT NULL,
//   colaborador_id text NOT NULL,
//   mes int NOT NULL, ano int NOT NULL,
//   erp_itemvenda_id text NOT NULL,     -- itemvenda.id do ERP (chave do item)
//   erp_venda_id     text, erp_embalagem_id text,
//   produto      text, valor numeric,
//   motivo_id    bigint REFERENCES pbm_justificativa_motivo(id),
//   texto        text,
//   criado_por   text, criado_em timestamptz DEFAULT now(),
//   UNIQUE (empresa_id, erp_itemvenda_id));
// -- índice de leitura do gerente: (empresa_id, mes, ano, colaborador_id)
const db = require('../connection');
console.log('▶ Migração 436 — pbm_justificativa (vendedor se justifica; gerente acompanha)');

db.exec(`CREATE TABLE IF NOT EXISTS pbm_justificativa_motivo (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id TEXT NOT NULL,
  rotulo     TEXT NOT NULL,
  ordem      INTEGER DEFAULT 0,
  ativo      INTEGER DEFAULT 1
)`);

db.exec(`CREATE TABLE IF NOT EXISTS pbm_justificativa (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  empresa_id       TEXT NOT NULL,
  colaborador_id   TEXT NOT NULL,
  mes              INTEGER NOT NULL,
  ano              INTEGER NOT NULL,
  erp_itemvenda_id TEXT NOT NULL,
  erp_venda_id     TEXT,
  erp_embalagem_id TEXT,
  produto          TEXT,
  valor            REAL,
  motivo_id        INTEGER,
  texto            TEXT,
  criado_por       TEXT,
  criado_em        TEXT DEFAULT (datetime('now')),
  UNIQUE (empresa_id, erp_itemvenda_id)
)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_pbmjust_periodo ON pbm_justificativa (empresa_id, mes, ano, colaborador_id)`);

// Motivos padrão (cadastráveis depois pela gestão).
const motivos = [
  'Cliente não quis identificar / usar o PBM',
  'Produto sem cobertura no plano do cliente',
  'PBM/autorizador fora do ar no momento',
  'Preço melhor sem o PBM (promoção/oferta)',
  'Item de higiene/perfumaria — não se aplica',
  'Esquecimento',
  'Outro',
];
const ins = db.prepare(`INSERT OR IGNORE INTO pbm_justificativa_motivo (empresa_id, rotulo, ordem, ativo) VALUES (?,?,?,1)`);
// idempotência por (empresa, rotulo): só insere se ainda não existe esse rótulo
const existe = db.prepare('SELECT 1 FROM pbm_justificativa_motivo WHERE empresa_id=? AND rotulo=?');
motivos.forEach((r, i) => { if (!existe.get('empresa-mutti-001', r)) ins.run('empresa-mutti-001', r, i + 1); });

console.log('✓ Migração 436 concluída (pbm_justificativa + motivos)');

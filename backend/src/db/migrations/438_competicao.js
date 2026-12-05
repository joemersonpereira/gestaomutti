// 438 — Gamificação FASE 2: COMPETIÇÃO / RANKING (Joe 2026-12-05).
// A aba "Gamificação" deixa de lançar meta de venda e vira competição com pódio/ranking:
// vínculo a laboratório/fornecedor/marca/caderno, período LIVRE (ex. semanal), escopo loja
// (pódio por loja) ou rede (pódio único), público vendedor/gerente, medida un ou R$, e um
// MODELO de prêmio cadastrável. Os parâmetros do prêmio ficam em JSON (`premio_config`) —
// nada de valor fixo no código. Apuração ao vivo do ERP e o pódio visual vêm na FASE 2 fatia 2.
//
// premio_modelo / premio_config (JSON):
//   'podio'         -> { posicoes: [{ pos:1, valor:150 }, { pos:2, valor:100 }, ...] }
//   'por_unidade'   -> { valor: 0.5 }                      // R$ por unidade vendida
//   'meta_un_valor' -> { un: 100, valor: 150 }             // vendeu >= un  -> R$ valor
//   'pct_valor'     -> { pct: 2 }                          // % sobre o R$ vendido do vínculo
//   'meta_rs_valor' -> { rs: 150000, valor: 150 }          // vendeu >= R$ rs -> R$ valor
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS competicao (
//   id text PRIMARY KEY,
//   empresa_id text NOT NULL,
//   nome text NOT NULL,
//   vinculo_tipo text,                 -- laboratorio|fornecedor|marca|caderno|livre
//   vinculo_ref text,                  -- codigo/id no ERP (nullable)
//   vinculo_label text,                -- rótulo legível
//   escopo text NOT NULL DEFAULT 'loja',       -- loja|rede
//   publico text NOT NULL DEFAULT 'vendedor',  -- vendedor|gerente|ambos
//   medida text NOT NULL DEFAULT 'unidades',   -- unidades|valor
//   periodo_ini date, periodo_fim date,
//   premio_modelo text NOT NULL DEFAULT 'podio',
//   premio_config jsonb,
//   lojas_sel text,                    -- CSV de loja_id (vazio = todas)
//   status text NOT NULL DEFAULT 'rascunho',   -- rascunho|ativa|encerrada
//   criado_em timestamptz DEFAULT now(),
//   criado_por text
// );
// CREATE INDEX IF NOT EXISTS idx_competicao_emp ON competicao(empresa_id, status);
const db = require('../connection');
console.log('▶ Migração 438 — competicao (Gamificação FASE 2)');
db.exec(`
  CREATE TABLE IF NOT EXISTS competicao (
    id TEXT PRIMARY KEY,
    empresa_id TEXT NOT NULL,
    nome TEXT NOT NULL,
    vinculo_tipo TEXT,
    vinculo_ref TEXT,
    vinculo_label TEXT,
    escopo TEXT NOT NULL DEFAULT 'loja',
    publico TEXT NOT NULL DEFAULT 'vendedor',
    medida TEXT NOT NULL DEFAULT 'unidades',
    periodo_ini TEXT,
    periodo_fim TEXT,
    premio_modelo TEXT NOT NULL DEFAULT 'podio',
    premio_config TEXT,
    lojas_sel TEXT,
    status TEXT NOT NULL DEFAULT 'rascunho',
    criado_em TEXT DEFAULT (datetime('now')),
    criado_por TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_competicao_emp ON competicao(empresa_id, status);
`);
console.log('✓ Migração 438 concluída (competicao)');

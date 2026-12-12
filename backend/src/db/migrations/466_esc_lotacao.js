// 466_esc_lotacao.js — Lotação do grupo (Joe 2026-12-12): em que loja cada pessoa trabalha em cada
// DIA DA SEMANA (0=Seg..6=Dom). Sem linha = a pessoa fica na loja-base. O gerador da escala usa isso
// como "loja do dia" (precomputa p.baseDia), então a pessoa é escalada/contada na loja da lotação —
// permitindo emprestar gente entre lojas sem mexer no cadastro de loja-base.
// v2.0 Postgres (DDL equivalente):
//   CREATE TABLE esc_lotacao (
//     empresa_id     text NOT NULL,
//     colaborador_id text NOT NULL,
//     dow            smallint NOT NULL CHECK (dow BETWEEN 0 AND 6),
//     loja_id        text NOT NULL,
//     atualizado_em  timestamptz DEFAULT now(),
//     PRIMARY KEY (empresa_id, colaborador_id, dow)
//   );
//   CREATE INDEX idx_esc_lotacao_emp ON esc_lotacao (empresa_id);
module.exports = function (db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS esc_lotacao (
      empresa_id     TEXT NOT NULL,
      colaborador_id TEXT NOT NULL,
      dow            INTEGER NOT NULL,
      loja_id        TEXT NOT NULL,
      atualizado_em  TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (empresa_id, colaborador_id, dow)
    );
    CREATE INDEX IF NOT EXISTS idx_esc_lotacao_emp ON esc_lotacao (empresa_id);
  `);
};

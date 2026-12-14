// 475_faturamento_vendedor_dir.js — diretório persistente de vendedores do Faturamento
// (Joe 2026-12-14). A meta lançada (faturamento_meta) guarda só o `alvo` = usuarioId do ERP,
// sem nome nem loja. Quando o ERP está fora E ainda não há snapshot salvo, o Acompanhamento
// não conseguia mostrar NADA (só o aviso "sem conexão"). Este diretório é alimentado toda vez
// que o ERP responde (nome + loja de cada vendedor) para que, offline, o Acompanhamento ainda
// consiga listar as metas LANÇADAS com o nome do vendedor (a venda entra quando o ERP voltar).
// Idempotente.
// v2.0 (Postgres):
//   CREATE TABLE IF NOT EXISTS faturamento_vendedor_dir (
//     empresa_id   text NOT NULL,
//     usuario_id   bigint NOT NULL,          -- usuario.id do ERP (= alvo da meta)
//     nome         text,
//     loja_id      text,                     -- loja do app em que foi visto por último ('' = rede)
//     pessoa_id    bigint,                   -- usuario.pessoaid (p/ casar colaborador/indicadores)
//     atualizado_em timestamptz NOT NULL DEFAULT now(),
//     PRIMARY KEY (empresa_id, usuario_id)
//   );
const db = require('../connection');

db.prepare(`CREATE TABLE IF NOT EXISTS faturamento_vendedor_dir (
  empresa_id   TEXT NOT NULL,
  usuario_id   INTEGER NOT NULL,
  nome         TEXT,
  loja_id      TEXT,
  pessoa_id    INTEGER,
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (empresa_id, usuario_id)
)`).run();

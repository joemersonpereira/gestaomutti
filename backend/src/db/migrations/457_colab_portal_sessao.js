// 457_colab_portal_sessao.js — Portal público do colaborador (acesso por CPF).
// O colaborador abre um link público, digita o CPF e vê o acompanhamento dele
// (metas %, indicadores incl. conduta, escada de premiação). Mesmo padrão dos
// outros portais públicos (sem senha): o CPF é a chave; emite um token de sessão.
//
// v2.0 (Postgres):
//   CREATE TABLE colab_portal_sessao (
//     token TEXT PRIMARY KEY, empresa_id TEXT NOT NULL, colaborador_id TEXT NOT NULL,
//     criado_em TIMESTAMPTZ DEFAULT now());

module.exports = function (db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS colab_portal_sessao (
      token TEXT PRIMARY KEY,
      empresa_id TEXT NOT NULL,
      colaborador_id TEXT NOT NULL,
      criado_em TEXT DEFAULT (datetime('now'))
    );
  `);
};

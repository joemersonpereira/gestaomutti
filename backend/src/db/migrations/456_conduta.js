// 456_conduta.js — Indicador CONDUTA do colaborador (Joe 2026-12-08)
// Fluxo SIMPLES e próprio (NÃO usa o fluxo de ocorrências/RH): o próprio supervisor
// lança uma ocorrência de conduta (motivo cadastrado: atraso/horário, tarefa atrasada,
// etc.), ela JÁ CONTA na hora (sem ciência, sem validação de RH) e baixa a conduta do
// mês a partir de 100. Só deixa de contar se for EXCLUÍDA. Conduta vira o 5º indicador
// da trava dos 5% do vendedor (ver calculosVendas.INDICADORES_TRAVA + lib/conduta.js).
//
// v2.0 (Postgres):
//   CREATE TABLE conduta_motivos (
//     id SERIAL PRIMARY KEY, empresa_id TEXT NOT NULL, motivo TEXT NOT NULL,
//     deducao INTEGER NOT NULL DEFAULT 10, ordem INTEGER DEFAULT 0, ativo INTEGER DEFAULT 1,
//     criado_em TIMESTAMPTZ DEFAULT now());
//   CREATE TABLE conduta_lancamentos (
//     id SERIAL PRIMARY KEY, empresa_id TEXT NOT NULL, loja_id TEXT, colaborador_id TEXT NOT NULL,
//     motivo_id INTEGER, motivo_txt TEXT, deducao INTEGER NOT NULL DEFAULT 0,
//     data DATE NOT NULL, obs TEXT, criado_por TEXT, criado_em TIMESTAMPTZ DEFAULT now());
//   CREATE INDEX idx_conduta_lanc ON conduta_lancamentos(empresa_id, colaborador_id, data);
//   -- config_indicadores: INSERT da linha 'conduta' (funcao_id='func-vendedor', peso cadastrável).

module.exports = function (db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conduta_motivos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      empresa_id TEXT NOT NULL,
      motivo TEXT NOT NULL,
      deducao INTEGER NOT NULL DEFAULT 10,
      ordem INTEGER DEFAULT 0,
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS conduta_lancamentos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      empresa_id TEXT NOT NULL,
      loja_id TEXT,
      colaborador_id TEXT NOT NULL,
      motivo_id INTEGER,
      motivo_txt TEXT,
      deducao INTEGER NOT NULL DEFAULT 0,
      data TEXT NOT NULL,
      obs TEXT,
      criado_por TEXT,
      criado_em TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_conduta_lanc ON conduta_lancamentos(empresa_id, colaborador_id, data);
  `);

  // Motivos padrão (cadastráveis) — semeia por empresa que tenha colaboradores.
  const empresas = db.prepare('SELECT DISTINCT empresa_id FROM colaboradores').all().map(r => r.empresa_id);
  const PADRAO = [
    { motivo: 'Atraso / não chegou no horário', deducao: 10, ordem: 1 },
    { motivo: 'Tarefa ou aviso atrasado', deducao: 10, ordem: 2 },
    { motivo: 'Saída antecipada / ausência não justificada', deducao: 10, ordem: 3 },
    { motivo: 'Descumprimento de norma / procedimento', deducao: 15, ordem: 4 },
    { motivo: 'Uniforme / apresentação pessoal', deducao: 5, ordem: 5 },
    { motivo: 'Postura ou atendimento inadequado', deducao: 15, ordem: 6 },
  ];
  const temMot = db.prepare('SELECT 1 FROM conduta_motivos WHERE empresa_id=? AND motivo=?');
  const insMot = db.prepare('INSERT INTO conduta_motivos (empresa_id, motivo, deducao, ordem) VALUES (?,?,?,?)');
  for (const emp of empresas) {
    for (const m of PADRAO) {
      if (!temMot.get(emp, m.motivo)) insMot.run(emp, m.motivo, m.deducao, m.ordem);
    }
  }

  // Indicador 'conduta' em config_indicadores (func-vendedor). peso 0 por padrão (não
  // mexe na nota ponderada já existente) — é CADASTRÁVEL; o que trava os 5% é a trava,
  // não o peso. Semeia para toda empresa que já tenha config de vendedor.
  const empVend = db.prepare("SELECT DISTINCT empresa_id FROM config_indicadores WHERE funcao_id='func-vendedor'").all().map(r => r.empresa_id);
  const temInd = db.prepare("SELECT 1 FROM config_indicadores WHERE empresa_id=? AND funcao_id='func-vendedor' AND indicador='conduta'");
  const maxOrd = db.prepare("SELECT COALESCE(MAX(ordem),0) m FROM config_indicadores WHERE empresa_id=? AND funcao_id='func-vendedor'");
  const insInd = db.prepare(`INSERT INTO config_indicadores (id, empresa_id, funcao_id, indicador, label, peso, pct_aceitavel, ordem, ativo)
                             VALUES (?,?,?,?,?,?,?,?,1)`);
  for (const emp of empVend) {
    if (!temInd.get(emp)) {
      const ord = (maxOrd.get(emp).m || 0) + 1;
      insInd.run(`ind-conduta-vend-${emp}`, emp, 'func-vendedor', 'conduta', 'Conduta', 0, 90, ord);
    }
  }
};

// 444_premiacao_base_colaborador.js — Joe 2026-12-07 (Fechamento de Premiação):
// Liga a base de premiação ao colaborador por ID (CPF-preciso), não por nome.
// Motivo: o "Puxar do ERP" calcula por erp_pessoa_id (sem homônimo), mas gravava a base
// por nome_norm; ao reler, o casamento por nome voltava a confundir homônimos (dois
// "SIMONE BEZERRA OLIVEIRA SANTOS", "ANTONIO CARLOS PEREIRA" etc. — mesmo nome, CPFs
// diferentes). Com colaborador_id o snapshot carrega o vínculo exato e o listar lê
// direto por ID; coluna nula = linha antiga (upload por planilha) → casa por nome.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// ALTER TABLE premiacao_base ADD COLUMN IF NOT EXISTS colaborador_id text
//   REFERENCES colaboradores(id);
// CREATE INDEX IF NOT EXISTS ix_prem_base_colab
//   ON premiacao_base (empresa_id, mes, ano, colaborador_id);
//   -- puxarDoErp() grava colaborador_id (vem de basesErp, que casa por erp_pessoa_id);
//   -- listar() usa colaborador_id quando presente e só cai no casamento por nome na
//   -- ausência dele (linhas vindas de planilha antiga).
const db = require('../connection');
console.log('▶ Migração 444 — premiacao_base.colaborador_id (vínculo CPF-preciso)');

const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='premiacao_base'").get();
if (temTab) {
  const has = db.prepare("PRAGMA table_info(premiacao_base)").all().some(c => c.name === 'colaborador_id');
  if (!has) db.exec('ALTER TABLE premiacao_base ADD COLUMN colaborador_id TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS ix_prem_base_colab ON premiacao_base(empresa_id, mes, ano, colaborador_id)');
}

console.log('✓ Migração 444 concluída');

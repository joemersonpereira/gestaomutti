// 416_portal_gerente_extra.js — Joe 2026-11-30 (planilha Ajuste sistema.xlsx, aba ORÇAMENTO):
// "liberar acesso ao Orçamento da loja para WELESON ALMEIDA DOS SANTOS". Weleson é func-vendedor
// (loja Entre Rios 2) e no portal por CPF cairia como "caixa", sem ver o orçamento. Criamos uma
// ALLOWLIST configurável (tesouraria_config, chave 'portal_gerente_cpfs' = CSV de CPFs) de quem é
// tratado como GERENTE no portal da loja base dele — e semeamos o CPF do Weleson. Idempotente.
const db = require('../connection');

const CPF_WELESON = '08811117593';
try {
  const row = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id='empresa-mutti-001' AND chave='portal_gerente_cpfs'").get();
  const atual = new Set(String(row ? row.valor : '').split(',').map(s => s.replace(/\D/g, '')).filter(Boolean));
  atual.add(CPF_WELESON);
  const csv = [...atual].join(',');
  db.prepare(`INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES ('empresa-mutti-001','portal_gerente_cpfs',?)
    ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(csv);
  console.log('✅ migration 416: portal_gerente_cpfs =', csv);
} catch (e) {
  console.log('⚠️ migration 416: tesouraria_config indisponível —', e.message);
}

/* === Caminho técnico v2.0 (Postgres) ===
INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES ('empresa-mutti-001','portal_gerente_cpfs','08811117593')
ON CONFLICT (empresa_id,chave) DO UPDATE SET valor = excluded.valor;
-- allowlist de CPFs tratados como gerente no portal do caixa (acesso ao Orçamento da loja base).
*/

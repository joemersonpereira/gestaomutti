// 421_portal_data_minima.js — Joe 2026-12-01: travar o acesso do portal (gerente e caixa, por CPF) para
// só CONSULTAR a partir de uma data mínima (início do controle). Valor inicial 2026-11-21 (início do ciclo
// 21→20). Fica em tesouraria_config 'portal_data_minima' (editável). Idempotente: só semeia se ainda não há.
const db = require('../connection');
const EMP = 'empresa-mutti-001';
try {
  const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_data_minima'").get(EMP);
  if (!r) {
    db.prepare("INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES (?, 'portal_data_minima', '2026-11-21')").run(EMP);
    console.log('✅ migration 421: portal_data_minima = 2026-11-21');
  } else { console.log('ℹ️ migration 421: portal_data_minima já existe (', r.valor, ')'); }
} catch (e) { console.log('⚠️ migration 421 (tesouraria_config?):', e.message); }

/* === Caminho técnico v2.0 (Postgres) ===
INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES ('empresa-mutti-001','portal_data_minima','2026-11-21')
ON CONFLICT (empresa_id,chave) DO NOTHING;
-- O portal (gerente/caixa por CPF) só consulta datas >= portal_data_minima. Aplicar nas rotas de leitura
-- (/meu-resumo, /caixas, /indicadores, /orcamento, /meu-pontos-dia) e no anexo do gerente (data >= mínima).
*/

// 417_caixa_regras_basicas.js — Joe 2026-12-01: regras do Caixa Destaque.
// PERÍODO de apuração: MENSAL do dia 21 ao dia 20 do mês seguinte (ciclo 1 mês, dia de corte 21).
// Regras AUTOMÁTICAS (calculadas do ERP): acerto (±5) +2 · diferença −1/−5/−30 por faixa ·
//   semanas sem errar +5/+15/+30/+50. As DEMAIS regras ficam MANUAIS (lançadas pela gestão na ⭐),
//   então NÃO desligamos nada — só garantimos os valores das automáticas. Idempotente, roda 1x no boot.
const db = require('../connection');
const EMP = 'empresa-mutti-001';
function cfg(k, v) {
  db.prepare(`INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES (?,?,?)
    ON CONFLICT(empresa_id, chave) DO UPDATE SET valor=excluded.valor`).run(EMP, k, String(v));
}
try {
  // período 21→20 (mensal)
  cfg('destaque_ciclo_meses', 1);
  cfg('destaque_dia_corte', 21);
  // garante os valores das regras AUTOMÁTICAS (ativas); não mexe nas manuais
  const AUTO = { acerto_caixa: 2, dif_ate30: -1, dif_30a100: -5, dif_acima100: -30, sem_erro_1sem: 5, sem_erro_2sem: 15, sem_erro_3sem: 30, sem_erro_4sem: 50 };
  const upd = db.prepare('UPDATE caixa_pontos_regra SET pontos=?, ativo=1 WHERE empresa_id=? AND chave=?');
  for (const [ch, p] of Object.entries(AUTO)) upd.run(p, EMP, ch);
  console.log('✅ migration 417: Caixa Destaque período 21→20 mensal + regras automáticas garantidas');
} catch (e) { console.log('⚠️ migration 417 (tabela ainda não existe?):', e.message); }

/* === Caminho técnico v2.0 (Postgres) ===
INSERT INTO tesouraria_config (empresa_id,chave,valor) VALUES
  ('empresa-mutti-001','destaque_ciclo_meses','1'),('empresa-mutti-001','destaque_dia_corte','21')
ON CONFLICT (empresa_id,chave) DO UPDATE SET valor=excluded.valor;
UPDATE caixa_pontos_regra SET pontos=v.p, ativo=true
  FROM (VALUES ('acerto_caixa',2),('dif_ate30',-1),('dif_30a100',-5),('dif_acima100',-30),
    ('sem_erro_1sem',5),('sem_erro_2sem',15),('sem_erro_3sem',30),('sem_erro_4sem',50)) AS v(chave,p)
  WHERE caixa_pontos_regra.empresa_id='empresa-mutti-001' AND caixa_pontos_regra.chave=v.chave;
-- período de apuracao = mensal, dia 21 ao 20. Regras nao-automaticas seguem ativas (menu manual da gestao).
*/

// 420_correcao_cartao_ponto.js — Joe 2026-12-01: a "Correção de Cartão" (origem da quebracaixa no ERP)
// passa a contar no Caixa Destaque. Regra: quando há correção, o responsável PERDE 1 ponto (penalidade),
// NÃO ganha o +2 de acerto naquele dia, e — se a diferença apurada passar da média (±5,00) — a diferença
// ENTRA (faixa de pontos + cobrança), igual a uma quebra normal. Critério 'correcao_cartao' (auto, -1),
// ajustável na tela de Critérios. Idempotente: só cria se ainda não existe (não mexe se a gestão alterou).
const db = require('../connection');
const EMP = 'empresa-mutti-001';
try {
  const ja = db.prepare("SELECT 1 FROM caixa_pontos_regra WHERE empresa_id=? AND chave='correcao_cartao' LIMIT 1").get(EMP);
  if (!ja) {
    const ordem = ((db.prepare('SELECT COALESCE(MAX(ordem),0)+1 n FROM caixa_pontos_regra WHERE empresa_id=?').get(EMP) || {}).n) || 50;
    const id = (require('crypto').randomUUID && require('crypto').randomUUID()) || ('cc' + Date.now());
    db.prepare(`INSERT INTO caixa_pontos_regra (id, empresa_id, chave, label, pontos, tipo, desclassifica, ordem, ativo)
      VALUES (?,?,?,?,?,?,0,?,1)`).run(id, EMP, 'correcao_cartao', 'Correção de cartão', -1, 'auto', ordem);
    console.log('✅ migration 420: critério correcao_cartao (-1, auto) criado');
  } else { console.log('ℹ️ migration 420: correcao_cartao já existe (mantido)'); }
} catch (e) { console.log('⚠️ migration 420 (tabela ainda não existe?):', e.message); }

/* === Caminho técnico v2.0 (Postgres) ===
INSERT INTO caixa_pontos_regra (id, empresa_id, chave, label, pontos, tipo, desclassifica, ordem, ativo)
SELECT gen_random_uuid(), 'empresa-mutti-001', 'correcao_cartao', 'Correção de cartão', -1, 'auto', 0,
       (SELECT COALESCE(MAX(ordem),0)+1 FROM caixa_pontos_regra WHERE empresa_id='empresa-mutti-001'), true
WHERE NOT EXISTS (SELECT 1 FROM caixa_pontos_regra WHERE empresa_id='empresa-mutti-001' AND chave='correcao_cartao');
-- Motor de pontos: correção de cartão => -1 sempre; sem +2 de acerto no dia; se |apurado|>limiar, aplica a
-- faixa (dif_ate30/30a100/acima100) e a diferença entra na cobrança. acertosCaixa (fechamento sem quebra)
-- exclui dias com correção do operador. Tudo ajustável pelo critério 'correcao_cartao'.
*/

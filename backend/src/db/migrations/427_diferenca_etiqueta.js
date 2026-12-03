// 427_diferenca_etiqueta.js — Joe 2026-12-03 (CORREÇÕES NOVAS, demanda 6):
// A diferença avulsa agora diz se foi do CAIXA ou ERRO DE ETIQUETA.
//   - CAIXA (etiqueta=0): segue as regras de ±limiar (só conta no débito/pontos se |valor|>limiar).
//   - ERRO DE ETIQUETA (etiqueta=1): cobra a diferença INDEPENDENTE do valor (entra no débito por
//     caixa e no link CPF mesmo dentro de ±5), NÃO ganha nem perde ponto, e soma no montante SEM
//     aplicar a regra de ±5.
const db = require('../connection');
console.log('▶ Migração 427 — tesouraria_diferenca_avulsa.etiqueta');
try {
  const cols = db.prepare(`PRAGMA table_info(tesouraria_diferenca_avulsa)`).all();
  if (!cols.some(c => c.name === 'etiqueta')) {
    db.exec(`ALTER TABLE tesouraria_diferenca_avulsa ADD COLUMN etiqueta INTEGER NOT NULL DEFAULT 0`);
    console.log('  + coluna etiqueta');
  } else {
    console.log('  = coluna etiqueta já existe');
  }
} catch (e) { console.log('  (tabela ainda não existe; 359 cria depois) —', e.message); }
console.log('✓ Migração 427 concluída');

/* === Caminho técnico v2.0 (Postgres) ===
ALTER TABLE tesouraria_diferenca_avulsa
  ADD COLUMN IF NOT EXISTS etiqueta boolean NOT NULL DEFAULT false;
-- etiqueta=true  → "erro de etiqueta": cobra sempre (ignora o ±limiar), entra no débito do caixa e
--                  no portal (link CPF), e NÃO entra no motor de pontos.
-- etiqueta=false → "caixa": comportamento atual (regra de ±limiar para débito e pontos).
*/

// 419_portal_responsaveis.js — Joe 2026-12-01: lista oficial dos RESPONSÁVEIS de cada loja (por CPF)
// que acessam o link do portal com os detalhes (gerente): caixas do dia, diferenças e pontos — SEMPRE
// escopado na loja pela qual cada um responde. Não dá pra confiar no loja_id do cadastro: 4 responsáveis
// estão cadastrados no "escritório" (Simone/Maira/Antonio Carlos/Randal) e 1 ainda não está no cadastro
// (Geisa). Por isso o vínculo CPF→loja é EXPLÍCITO, numa config editável (tesouraria_config
// 'portal_responsaveis' = JSON { "<cpf>": "<loja_id>" }). Idempotente: faz merge, não apaga o que já existe.
const db = require('../connection');

const RESP = {
  // Mutti Entre Rios 2
  '04902248573': 'loja-entrerios2',   // Willian
  '40390643807': 'loja-entrerios2',   // Alessandra
  '08435797570': 'loja-entrerios2',   // Irys
  // Mutti Entre Rios 1
  '74424122549': 'loja-entrerioss1',  // Carmelia
  '09200277541': 'loja-entrerioss1',  // Geisa (ainda não achada no cadastro — ao ser cadastrada já entra)
  // Mutti Esplanada
  '84454024553': 'loja-esplanada',    // Paloma
  '15800166854': 'loja-esplanada',    // Renato
  // Ultra Esplanada
  '03487698579': 'loja-ultraesplanada', // Simone  (cadastro no escritório → aqui aponta p/ a loja certa)
  '06195174505': 'loja-ultraesplanada', // Ana Clara
  // Ultra Entre Rios
  '00569525543': 'loja-ultraentrerios', // Maira          (cadastro no escritório)
  '06136075547': 'loja-ultraentrerios', // Antonio Carlos (cadastro no escritório)
  // Rio Real
  '88125440534': 'loja-rioreal',      // Edcarlos
  '92044654504': 'loja-rioreal',      // Cristiano
  // Farma Rocha
  '05383553525': 'loja-farmarocha',   // Fernando
  '54662613515': 'loja-farmarocha',   // Randal (cadastro no escritório)
  '86031029537': 'loja-farmarocha',   // Joscivania
};

try {
  const row = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id='empresa-mutti-001' AND chave='portal_responsaveis'").get();
  let mapa = {};
  try { if (row && row.valor) mapa = JSON.parse(row.valor) || {}; } catch (e) { mapa = {}; }
  // merge: adiciona/atualiza os CPFs desta lista, preserva os demais já cadastrados
  for (const [cpf, loja] of Object.entries(RESP)) mapa[String(cpf).replace(/\D/g, '')] = loja;
  const json = JSON.stringify(mapa);
  db.prepare(`INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES ('empresa-mutti-001','portal_responsaveis',?)
    ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(json);
  console.log('✅ migration 419: portal_responsaveis =', Object.keys(mapa).length, 'responsáveis');
} catch (e) {
  console.log('⚠️ migration 419: tesouraria_config indisponível —', e.message);
}

/* === Caminho técnico v2.0 (Postgres) ===
INSERT INTO tesouraria_config (empresa_id, chave, valor)
VALUES ('empresa-mutti-001','portal_responsaveis', '{"04902248573":"loja-entrerios2", ...}'::text)
ON CONFLICT (empresa_id,chave) DO UPDATE SET valor = excluded.valor;
-- Mapa CPF->loja_id dos responsáveis que acessam o portal detalhado (papel gerente) escopados na loja.
-- No /acesso: se o CPF está no mapa => papel='gerente' e loja_id = loja do mapa (sobrepõe o loja_id do
-- cadastro, pois o responsável pode estar cadastrado no escritório/outra loja). Editável (cadastro),
-- futura tela de gestão só faz UPSERT deste JSON.
*/

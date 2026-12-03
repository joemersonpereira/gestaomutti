// 429_portal_responsaveis_geisa_cpf.js — Joe 2026-12-03: corrige o CPF da Geisa no mapa de
// responsáveis do portal. A migração 419 semeou a Geisa com o CPF ERRADO (09200277541, que não
// casa com o cadastro → aparecia sem nome, "não está no cadastro"). O CPF certo dela é 09200237541.
// Esta migração: (1) remove a chave errada e (2) garante a chave certa → loja-entrerioss1.
// Idempotente: se a chave certa já existir (ex.: cadastrada pela tela), preserva; só remove a errada.
const db = require('../connection');

const EMP = 'empresa-mutti-001';
const CPF_ERRADO = '09200277541';
const CPF_CERTO = '09200237541';
const LOJA = 'loja-entrerioss1';
const NOME = 'GEISA DE SOUZA CAVALCANTI';

try {
  const row = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_responsaveis'").get(EMP);
  let mapa = {};
  try { if (row && row.valor) mapa = JSON.parse(row.valor) || {}; } catch (e) { mapa = {}; }

  let mudou = false;
  // 1) remove o CPF errado
  if (mapa[CPF_ERRADO] != null) { delete mapa[CPF_ERRADO]; mudou = true; }
  // 2) garante o CPF certo (só cria se faltar; não sobrescreve o que a gestão já ajustou)
  if (mapa[CPF_CERTO] == null) { mapa[CPF_CERTO] = { lojas: [LOJA], nome: NOME }; mudou = true; }

  if (mudou) {
    db.prepare(`INSERT INTO tesouraria_config (empresa_id, chave, valor) VALUES (?, 'portal_responsaveis', ?)
      ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(EMP, JSON.stringify(mapa));
    console.log('✅ migration 429: Geisa', CPF_ERRADO, '→', CPF_CERTO, '(', Object.keys(mapa).length, 'responsáveis )');
  } else {
    console.log('✅ migration 429: nada a corrigir (CPF da Geisa já certo)');
  }
} catch (e) {
  console.log('⚠️ migration 429: tesouraria_config indisponível —', e.message);
}

/* === Caminho técnico v2.0 (Postgres) ===
   O mapa de responsáveis é um JSON em tesouraria_config (chave 'portal_responsaveis').
   Correção pontual de uma chave (CPF) dentro do JSON:

   UPDATE tesouraria_config
      SET valor = (
        (valor::jsonb - '09200277541')                                   -- remove o CPF errado
        || CASE WHEN (valor::jsonb ? '09200237541') THEN '{}'::jsonb      -- preserva se já existir
                ELSE jsonb_build_object('09200237541',
                       jsonb_build_object('lojas', jsonb_build_array('loja-entrerioss1'),
                                          'nome', 'GEISA DE SOUZA CAVALCANTI')) END
      )::text
    WHERE empresa_id = 'empresa-mutti-001' AND chave = 'portal_responsaveis';
   -- Em v2.0 o ideal é normalizar isso numa tabela portal_responsavel(empresa_id, cpf, loja_id, nome),
   -- aí a correção vira um UPDATE cpf = '09200237541' WHERE cpf = '09200277541'.
*/

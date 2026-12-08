// 447_garante_vendedor_por_pid.js — Joe 2026-12-08 (Fechamento de Premiação):
// GARANTE que exista um cadastro ATIVO e CORRETO para cada vendedor cuja venda não
// carregava, CHAVEADO PELO erp_pessoa_id (o pid real do ERP) — a ÚNICA chave estável
// entre dev e produção e exatamente a que o basesErp() usa para casar a venda.
//
// Por que as migrations 445/446 não resolveram em produção:
//   • 445 DESATIVOU o único cadastro do Antonio em prod (o fantasma) → "Antonio sumiu".
//   • 446 chaveou por CPF e só fazia UPDATE: se o cadastro certo (pid real) não EXISTE
//     em prod, não casava nada → a pessoa continuava fantasma/sumida.
// Esta migration é à prova disso: se a linha do pid real EXISTE (caso dev), só atualiza
// (idempotente); se NÃO existe (caso prod), INSERE o cadastro correto. Nunca duplica
// (chave = pid) e nunca deixa ninguém sumir. NÃO desativa os antigos — o Joe desativa
// os cadastros SEM "✔ERP" manualmente em produção, como ele pediu.
//
// Fonte dos nomes/CPF/pid: ERP (pessoa/usuario) — idêntico em prod. Venda confirmada
// (plano "premiação", nov/2026): Antonio 19.665,78 · Carmelia 20.741,12 · Simone 3.703,01
// · Cleyton 10,47.
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
//   INSERT ... ON CONFLICT (empresa_id, erp_pessoa_id) DO UPDATE
//     SET ativo=true, loja_id=EXCLUDED.loja_id, premiacao_gestao=EXCLUDED.premiacao_gestao;
//   -- erp_pessoa_id é a chave natural do vínculo colaborador↔ERP; o marcador de nome é temporário.
const db = require('../connection');
console.log('▶ Migração 447 — garante cadastro ativo por erp_pessoa_id (pid real)');

const emp = 'empresa-mutti-001';
const MARCA = ' ✔ERP';
const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='colaboradores'").get();
if (temTab) {
  const cols = db.prepare('PRAGMA table_info(colaboradores)').all().map(c => c.name);
  const has = n => cols.includes(n);
  // função padrão de vendedor (fallback defensivo p/ prod)
  const funcVend = (db.prepare("SELECT id FROM funcoes WHERE id='func-vendedor'").get()
    || db.prepare('SELECT id FROM funcoes LIMIT 1').get() || {}).id;

  // vendedores cuja venda não carregava — chaveados pelo pid REAL (com venda no ERP)
  const PESSOAS = [
    { pid: '2126331',      nome: 'ANTONIO CARLOS PEREIRA DOREA JUNIOR', cpf: '06136075547', loja: 'loja-ultraentrerios', gerente: true },
    { pid: '200000331899', nome: 'SIMONE BEZERRA OLIVEIRA SANTOS',       cpf: '03487698579', loja: 'loja-ultraesplanada',  gerente: true },
    { pid: '2247094',      nome: 'CARMELIA DA CONCEICAO DE ACONDE PINTO', cpf: '74424122549', loja: 'loja-entrerioss1',    gerente: false },
    { pid: '400000896510', nome: 'CLEYTON RIBEIRO DOS SANTOS',           cpf: '13037079509', loja: 'loja-farmarocha',     gerente: false },
  ];

  for (const p of PESSOAS) {
    const email = 'erp-' + p.pid + '@grupomutti.local';
    // procura por PID real OU pelo e-mail gerado (email é UNIQUE) → nunca duplica nem colide.
    // prefere a linha ativa, se houver mais de uma.
    const existe = db.prepare(
      'SELECT id, nome, ativo FROM colaboradores WHERE empresa_id=? AND (CAST(erp_pessoa_id AS TEXT)=? OR email=?) ORDER BY ativo DESC LIMIT 1'
    ).get(emp, String(p.pid), email);

    if (existe) {
      // CASO DEV (e prod já corrigida): garante pid/ativo/loja/gerente + marca o nome (idempotente)
      const sets = ['ativo=1', 'erp_pessoa_id=?'];
      const args = [p.pid];
      if (has('situacao')) sets.push("situacao='ativo'");
      if (p.loja && has('loja_id')) { sets.push('loja_id=?'); args.push(p.loja); }
      if (p.gerente && has('premiacao_gestao')) { sets.push("premiacao_gestao='gerente'"); }
      if (!String(existe.nome || '').includes(MARCA.trim())) { sets.push('nome=?'); args.push(String(existe.nome || '') + MARCA); }
      args.push(existe.id);
      db.prepare(`UPDATE colaboradores SET ${sets.join(', ')} WHERE id=?`).run(...args);
      console.log(`  • ${p.nome.split(' ')[0]}: já existia (pid ${p.pid}) → ativado/atualizado ${existe.id.slice(0, 8)}`);
    } else {
      // CASO PROD (cadastro correto AUSENTE): INSERE o cadastro certo pelo pid real
      const id = 'erp-pid-' + p.pid;
      const campos = {
        id, empresa_id: emp, loja_id: p.loja, funcao_id: funcVend,
        nome: p.nome + MARCA, cpf: p.cpf, email,
        senha_hash: '!sem-acesso', senha_provisoria: 1,
        ativo: 1, origem_erp: 1, erp_pessoa_id: p.pid,
        premiacao_gestao: p.gerente ? 'gerente' : '',
      };
      if (has('situacao')) campos.situacao = 'ativo';
      // só colunas que existem no schema
      const ks = Object.keys(campos).filter(has);
      const ph = ks.map(() => '?').join(',');
      db.prepare(`INSERT OR IGNORE INTO colaboradores (${ks.join(',')}) VALUES (${ph})`).run(...ks.map(k => campos[k]));
      // se por acaso o id já existia (re-run), garante os campos-chave
      db.prepare('UPDATE colaboradores SET ativo=1, loja_id=?, erp_pessoa_id=? WHERE id=?').run(p.loja, p.pid, id);
      console.log(`  • ${p.nome.split(' ')[0]}: NÃO existia em prod → INSERIDO cadastro ${id} (pid ${p.pid})${p.gerente ? ' · gerente' : ''}`);
    }
  }
}

console.log('✓ Migração 447 concluída');

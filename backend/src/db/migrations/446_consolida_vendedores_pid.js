// 446_consolida_vendedores_pid.js — Joe 2026-12-07 (Fechamento de Premiação):
// Corrige o VÍNCULO ERP (erp_pessoa_id) de pessoas cujo cadastro apontava para uma
// pessoa SEM venda no ERP (pid fantasma), enquanto a venda real está em outro pid.
// Diagnóstico pelo ERP (fonte real, igual em produção) — CPFs confirmados pelo Joe:
//   Antonio  → cpf 06136075547, pid 2126331 (DOREA JUNIOR, R$19.665,78) · fantasma cpf 39805352587
//   Simone   → cpf 03487698579, pid 200000331899 (R$3.703,01)           · fantasma cpf 84787568094
//   Carmelia → cpf 74424122549, pid 2247094 (R$20.741,12)               · (cadastro único, pid errado em prod)
//   Cleyton  → cpf 13037079509, pid 400000896510 (R$10,47)              · (cadastro único)
// Por decisão do Joe: a migration SÓ ATIVA/corrige o cadastro CORRETO e marca o nome com
// " ✔ERP" para ele identificar. NÃO desativa nada — o Joe desativa o antigo manualmente
// em produção (evita qualquer "sumiço"). Lógica por PESSOA, chaveada por CPF (estável
// mesmo com o pid errado em prod): escolhe o cadastro do CPF com venda; se não existir,
// usa outro cadastro da pessoa e conserta o pid dele. Idempotente (não re-marca o nome).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// UPDATE colaboradores SET erp_pessoa_id=<pid>, ativo=true, loja_id=<loja>,
//   premiacao_gestao='gerente' WHERE empresa_id='empresa-mutti-001'
//   AND regexp_replace(cpf,'\\D','','g') = <cpf-com-venda>;  (marcador de nome é temporário)
const db = require('../connection');
console.log('▶ Migração 446 — ativa/corrige vínculo ERP do cadastro CORRETO (por CPF)');

const emp = 'empresa-mutti-001';
const MARCA = ' ✔ERP';
const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='colaboradores'").get();
if (temTab) {
  const names = db.prepare("PRAGMA table_info(colaboradores)").all().map(c => c.name);
  const has = n => names.includes(n);
  const norm = s => String(s == null ? '' : s).replace(/\D/g, '');

  const PESSOAS = [
    { nome: 'Antonio', cpfs: ['06136075547', '39805352587'], pid: '2126331',      loja: 'loja-ultraentrerios', gerente: true },
    { nome: 'Simone',  cpfs: ['03487698579', '84787568094'], pid: '200000331899', loja: 'loja-ultraesplanada',  gerente: true },
    { nome: 'Carmelia',cpfs: ['74424122549'],                pid: '2247094' },
    { nome: 'Cleyton', cpfs: ['13037079509'],                pid: '400000896510' },
  ];

  const todos = db.prepare("SELECT id, nome, cpf, erp_pessoa_id, loja_id, premiacao_gestao, premiacao_gestao_valor, ativo FROM colaboradores WHERE empresa_id=?").all(emp);
  for (const p of PESSOAS) {
    const cpfSet = p.cpfs.map(norm);
    const matches = todos.filter(c => cpfSet.includes(norm(c.cpf)));
    if (!matches.length) { console.log(`  • ${p.nome}: nenhum cadastro com os CPFs — ignorado`); continue; }
    // cadastro correto = o do CPF com venda (cpfs[0]); se não existir, usa outro e conserta o pid
    const real = matches.find(c => norm(c.cpf) === cpfSet[0]) || matches[0];
    const comValor = matches.find(c => Number(c.premiacao_gestao_valor) > 0);

    const sets = ['erp_pessoa_id=?', 'ativo=1'];
    const args = [p.pid];
    if (p.loja && has('loja_id')) { sets.push('loja_id=?'); args.push(p.loja); }
    if (p.gerente && has('premiacao_gestao')) { sets.push('premiacao_gestao=?'); args.push('gerente'); }
    if (has('premiacao_gestao_valor') && comValor && !(Number(real.premiacao_gestao_valor) > 0)) {
      sets.push('premiacao_gestao_valor=?'); args.push(comValor.premiacao_gestao_valor);
    }
    // marca o nome (idempotente)
    if (!String(real.nome || '').includes(MARCA.trim())) { sets.push('nome=?'); args.push(String(real.nome || '') + MARCA); }
    args.push(real.id);
    db.prepare(`UPDATE colaboradores SET ${sets.join(', ')} WHERE id=?`).run(...args);
    console.log(`  • ${p.nome}: ATIVADO cadastro ${real.id.slice(0,8)} (cpf ${real.cpf}) → pid ${p.pid}${p.loja ? ' · ' + p.loja : ''}${p.gerente ? ' · gerente' : ''} · nome marcado "${MARCA.trim()}"`);
    // NÃO desativa os outros — Joe desativa o antigo manualmente em produção.
    const outros = matches.filter(c => c.id !== real.id);
    if (outros.length) console.log(`      (deixei ${outros.length} cadastro(s) antigo(s) ATIVO(s) p/ você desativar: ${outros.map(c => c.cpf).join(', ')})`);
  }
}

console.log('✓ Migração 446 concluída');

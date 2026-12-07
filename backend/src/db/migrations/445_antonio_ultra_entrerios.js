// 445_antonio_ultra_entrerios.js — Joe 2026-12-07 (Fechamento de Premiação):
// Consolida o cadastro duplicado do "ANTONIO CARLOS PEREIRA".
// No ERP existe só UM Antonio que vende: ANTONIO CARLOS PEREIRA DOREA JUNIOR
// (erp_pessoa_id 2126331, usuário 70055, CPF ...5547 — 1.316 vendas, R$19.665,78 no
// plano Premiação em nov/2026). O outro cadastro (erp_pessoa_id 1147399, que aparecia
// como gerente de Ultra Entre Rios) NÃO tem usuário no ERP e vende ZERO — é fantasma.
// Correção pedida pelo Joe: o Dorea Junior é o Antonio de Ultra Entre Rios.
//   - move o Dorea Junior para loja-ultraentrerios;
//   - herda o papel/valor de gestão do fantasma (se o Dorea ainda não tiver) — assim o
//     prêmio de gestão não se perde nem é pago em dobro;
//   - desativa o fantasma (senão ficam dois Antonios e a gestão seria paga 2x).
// Idempotente e guardada por empresa + erp_pessoa_id exatos (no-op se os cadastros não
// existirem/ já estiverem assim). Reversível (ativo=1).
//
// ── Caminho técnico v2.0 (Postgres) — correção de dado pontual ───────────────
// UPDATE colaboradores SET loja_id='loja-ultraentrerios' WHERE empresa_id='empresa-mutti-001' AND erp_pessoa_id=2126331;
// UPDATE colaboradores r SET premiacao_gestao=COALESCE(NULLIF(r.premiacao_gestao,''), f.premiacao_gestao),
//        premiacao_gestao_valor=CASE WHEN COALESCE(r.premiacao_gestao_valor,0)=0 THEN f.premiacao_gestao_valor ELSE r.premiacao_gestao_valor END
//   FROM colaboradores f WHERE r.erp_pessoa_id=2126331 AND f.erp_pessoa_id=1147399 AND r.empresa_id='empresa-mutti-001';
// UPDATE colaboradores SET ativo=0 WHERE empresa_id='empresa-mutti-001' AND erp_pessoa_id=1147399;
const db = require('../connection');
console.log('▶ Migração 445 — consolida cadastro do Antonio (Ultra Entre Rios)');

const emp = 'empresa-mutti-001';
const temTab = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='colaboradores'").get();
if (temTab) {
  const names = db.prepare("PRAGMA table_info(colaboradores)").all().map(c => c.name);
  const has = n => names.includes(n);
  const real = db.prepare("SELECT * FROM colaboradores WHERE empresa_id=? AND erp_pessoa_id=2126331").get(emp); // Dorea Junior (vende)
  const fant = db.prepare("SELECT * FROM colaboradores WHERE empresa_id=? AND erp_pessoa_id=1147399").get(emp); // fantasma
  if (real && has('loja_id')) {
    db.prepare("UPDATE colaboradores SET loja_id='loja-ultraentrerios' WHERE id=?").run(real.id);
    console.log('  • Dorea Junior → loja-ultraentrerios');
    if (fant && has('premiacao_gestao')) {
      if (!real.premiacao_gestao && fant.premiacao_gestao) {
        db.prepare("UPDATE colaboradores SET premiacao_gestao=? WHERE id=?").run(fant.premiacao_gestao, real.id);
        console.log('  • herdou papel de gestão do fantasma:', fant.premiacao_gestao);
      }
      if (has('premiacao_gestao_valor') && !(Number(real.premiacao_gestao_valor) > 0) && Number(fant.premiacao_gestao_valor) > 0) {
        db.prepare("UPDATE colaboradores SET premiacao_gestao_valor=? WHERE id=?").run(fant.premiacao_gestao_valor, real.id);
        console.log('  • herdou valor de gestão do fantasma: R$', fant.premiacao_gestao_valor);
      }
    }
  }
  if (fant && Number(fant.ativo) !== 0) {
    db.prepare("UPDATE colaboradores SET ativo=0 WHERE id=?").run(fant.id);
    console.log('  • fantasma (pid 1147399) desativado');
  }
}

console.log('✓ Migração 445 concluída');

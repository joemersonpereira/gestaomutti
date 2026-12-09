// ownerSeed.js — Joe 2026-12-09: garante que o DONO entre como DIRETOR GERAL.
// O registro do Joe no banco estava como "Operador de Loja" (provável duplicidade: um veio do ERP),
// então a Supervisão (e o Painel da Gestão) não apareciam no menu — o gating é por cargo. Este seed roda
// UMA vez por empresa (flag em configuracoes) e seta funcao_id='func-diretor' no(s) colaborador(es) cujo
// LOGIN é o e-mail do dono. É idempotente e não sobrescreve nada além do cargo desse usuário específico.
//
// v2.0 (Postgres): mesmo UPDATE (colaboradores SET funcao_id='func-diretor' WHERE lower(email)=$dono),
// guardando o "já rodou" em configuracoes(empresa,chave). Dono por variável de ambiente, não fixo no código.
const db = require('../db/connection');

const FLAG = 'owner_diretor_v1';
// Dono: por LOGIN (e-mail) E pelo NOME (o registro do ERP tem e-mail erp-xxxxx@grupomutti.local, não o gmail —
// cobre os dois pra qualquer um que ele use virar Diretor). Preferir env; cair no padrão do Joe.
const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'joemerson2016@gmail.com').trim().toLowerCase();
const OWNER_NOME = (process.env.OWNER_NOME || 'JOEMERSON DA SILVA PEREIRA').trim().toUpperCase();
const DIRETOR = 'func-diretor';

function garantirDonoDiretor(empresaId) {
  try {
    if (db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG)) return { pulou: 'ja-feito' };
    // confere que a função existe (senão não mexe)
    const temFunc = db.prepare('SELECT 1 FROM funcoes WHERE id=?').get(DIRETOR);
    if (!temFunc) return { erro: 'funcao-diretor-ausente' };
    const r = db.prepare(`UPDATE colaboradores SET funcao_id=?
      WHERE empresa_id=? AND (lower(email)=? OR upper(nome)=?) AND (funcao_id IS NULL OR funcao_id<>?)`)
      .run(DIRETOR, empresaId, OWNER_EMAIL, OWNER_NOME, DIRETOR);
    // marca como feito só depois (se falhar, tenta no próximo boot)
    db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?)
      ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG, `alterados=${r.changes};${new Date().toISOString().slice(0, 10)}`);
    if (r.changes) console.log(`✅ owner-seed: ${r.changes} registro(s) de ${OWNER_EMAIL} → Diretor Geral.`);
    else console.log(`ℹ️ owner-seed: nenhum colaborador com e-mail ${OWNER_EMAIL} (ou já era Diretor) nesta empresa.`);
    return { alterados: r.changes };
  } catch (e) { console.error('owner-seed falhou —', e.message); return { erro: e.message }; }
}

module.exports = { garantirDonoDiretor, FLAG, OWNER_EMAIL };

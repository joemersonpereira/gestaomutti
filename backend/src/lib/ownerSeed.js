// ownerSeed.js — Joe 2026-12-09/10: garante que o DONO entre como DIRETOR GERAL.
// O registro do Joe no banco estava como "Operador de Loja" (provável duplicidade: um veio do ERP),
// então a Supervisão (e o Painel da Gestão) não apareciam no menu — o gating é por cargo.
//
// Duas garantias (cinto + suspensório):
//   1) garantirDonoDiretor(empresa): roda TODO boot, promove o(s) registro(s) do dono.
//   2) promoverSeDono(colab): roda NO LOGIN, sobre o EXATO registro que o dono usou pra entrar —
//      à prova de erro (não depende de casar o registro certo no boot).
// Casamento por NOME NORMALIZADO (tira acento/espaço duplo/caixa) OU e-mail — robusto a variação.
//
// v2.0 (Postgres): mesmo UPDATE (colaboradores SET funcao_id='func-diretor') no login quando o
// colaborador autenticado é o dono; dono por variável de ambiente, não fixo no código.
const db = require('../db/connection');

const FLAG = 'owner_diretor_v1';
const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'joemerson2016@gmail.com').trim().toLowerCase();
const OWNER_NOME = (process.env.OWNER_NOME || 'JOEMERSON DA SILVA PEREIRA');
const DIRETOR = 'func-diretor';

// normaliza nome: sem acento, espaços colapsados, maiúsculo
function norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
}
const OWNER_NOME_N = norm(OWNER_NOME);

function ehDono(colab) {
  if (!colab) return false;
  const n = norm(colab.nome);
  const em = String(colab.email || '').trim().toLowerCase();
  if (n === OWNER_NOME_N || em === OWNER_EMAIL) return true;
  // Robustez (Joe 2026-12-10): o dono LOGA com e-mail @grupomutti.com.br (≠ do gmail do cadastro
  // que era o default) e tem registro duplicado do ERP com grafia variável — por isso o match exato
  // falhava e ele nunca virava Diretor Geral (Supervisão sumia). Casa pelo NOME distintivo dele
  // (Joemerson + um sobrenome) OU e-mail que começa com "joemerson". Específico o bastante.
  if (n.includes('JOEMERSON') && (n.includes('PEREIRA') || n.includes('SILVA'))) return true;
  if (/^joemerson/.test(em)) return true;
  return false;
}

// NO LOGIN: se o colaborador autenticado é o dono e não é Diretor, promove e devolve o novo cargo.
// Devolve 'Diretor Geral' se promoveu, null se nada mudou. À prova de erro: age no registro exato do login.
function promoverSeDono(colab) {
  try {
    if (!ehDono(colab) || colab.funcao_id === DIRETOR) return null;
    if (!db.prepare('SELECT 1 FROM funcoes WHERE id=?').get(DIRETOR)) return null;
    const r = db.prepare('UPDATE colaboradores SET funcao_id=? WHERE id=?').run(DIRETOR, colab.id);
    if (r.changes) {
      console.log(`✅ owner-login: ${colab.nome} (${colab.email}) → Diretor Geral.`);
      return 'Diretor Geral';
    }
    return null;
  } catch (e) { console.error('owner-login falhou —', e.message); return null; }
}

// NO BOOT: varre a empresa e promove qualquer registro do dono (nome normalizado OU e-mail).
function garantirDonoDiretor(empresaId) {
  try {
    if (!db.prepare('SELECT 1 FROM funcoes WHERE id=?').get(DIRETOR)) return { erro: 'funcao-diretor-ausente' };
    const cands = db.prepare('SELECT id, nome, email, funcao_id FROM colaboradores WHERE empresa_id=?').all(empresaId);
    const alvos = cands.filter(c => ehDono(c) && c.funcao_id !== DIRETOR);
    let changes = 0;
    const up = db.prepare('UPDATE colaboradores SET funcao_id=? WHERE id=?');
    for (const c of alvos) changes += up.run(DIRETOR, c.id).changes;
    if (changes) console.log(`✅ owner-seed: ${changes} registro(s) do dono (${OWNER_NOME}) → Diretor Geral.`);
    return { alterados: changes };
  } catch (e) { console.error('owner-seed falhou —', e.message); return { erro: e.message }; }
}

module.exports = { garantirDonoDiretor, promoverSeDono, ehDono, FLAG, OWNER_EMAIL };

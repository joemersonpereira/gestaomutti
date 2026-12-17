const jwt = require('jsonwebtoken');
const db = require('../db/connection');

// Presença online: grava last_seen no máximo 1x/min por usuário (evita escrita a cada request).
const _presenca = new Map();
function marcarPresenca(colabId) {
  const agora = Date.now();
  if (agora - (_presenca.get(colabId) || 0) < 60 * 1000) return;
  _presenca.set(colabId, agora);
  try { db.prepare(`UPDATE colaboradores SET last_seen=datetime('now') WHERE id=?`).run(colabId); } catch { /* ignora */ }
}

async function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ erro: 'Token não informado.' });
  }
  const token = header.split(' ')[1];
  let colab;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // Busca colaborador ativo
    colab = db.prepare(`
      SELECT c.*, f.nome as funcao_nome, f.escritorio as escritorio, l.nome as loja_nome
      FROM colaboradores c
      JOIN funcoes f ON f.id = c.funcao_id
      JOIN lojas l ON l.id = c.loja_id
      WHERE c.id = ? AND c.ativo = 1
    `).get(payload.id);
    if (!colab) return res.status(401).json({ erro: 'Usuário inativo ou não encontrado.' });
    req.usuario = colab;
  } catch (e) {
    return res.status(401).json({ erro: 'Token inválido ou expirado.' });
  }
  // Trava de ponto TAMBÉM no acesso pelo computador (Joe 2026-12-10): loja (vendedor/caixa/gerente)
  // só acessa com o ponto aberto; ESCRITÓRIO e o DONO são isentos. Fail-closed p/ loja; nunca derruba
  // o acesso por erro interno da própria trava (fail-open só no bug, não no "ponto fechado"). HTTP 423.
  try {
    const dono = (() => { try { return require('../lib/ownerSeed').ehDono(colab); } catch (_) { return false; } })();
    const chk = await require('../lib/pontoTrava').checarPonto({
      colaboradorId: colab.id, cpf: String(colab.cpf || ''), isentoExtra: dono, chaveConfig: 'app_trava_ponto',
    });
    if (!chk.ok) return res.status(423).json({ ponto_bloqueado: true, erro: chk.msg });
  } catch (e) { /* erro interno da trava não bloqueia o sistema */ }
  marcarPresenca(colab.id); // presença online (throttled)
  next();
}

function exigePerfil(...perfis) {
  return (req, res, next) => {
    // O DONO passa em qualquer gate de perfil (Joe 2026-12-16: entrava como "Financeiro" e tomava 403
    // ao editar colaborador). Mesma isenção que a trava de ponto já usa (ehDono por nome/e-mail).
    const dono = (() => { try { return require('../lib/ownerSeed').ehDono(req.usuario); } catch (_) { return false; } })();
    if (!dono && !perfis.includes(req.usuario.funcao_nome)) {
      return res.status(403).json({ erro: 'Sem permissão para esta ação.' });
    }
    next();
  };
}

// Igual ao exigePerfil, mas também libera quem está marcado como Liderança no cadastro
// (usado para o substituto cobrir o checklist do gerente quando gerente e subgerente folgam).
function exigePerfilOuLideranca(...perfis) {
  return (req, res, next) => {
    if (!perfis.includes(req.usuario.funcao_nome) && !req.usuario.lideranca) {
      return res.status(403).json({ erro: 'Sem permissão para esta ação.' });
    }
    next();
  };
}

module.exports = { auth, exigePerfil, exigePerfilOuLideranca };

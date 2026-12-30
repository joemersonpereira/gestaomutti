// gestaoPessoas.js — Joe 2026-12-30 (correção supervisão, itens 5 e 7).
// "Gestão de pessoas" = o DONO + uma allowlist editável (e-mail/CPF) guardada em
// configuracoes(chave='gestao_pessoas'). Quem está aqui pode EDITAR colaborador e
// DECIDIR quais indicadores valem por colaborador no Acompanhamento.
const db = require('../db/connection');
let ownerSeed; try { ownerSeed = require('./ownerSeed'); } catch (_) { ownerSeed = { ehDono: () => false }; }

const EMP = 'empresa-mutti-001';
const soDig = s => String(s || '').replace(/\D/g, '');

// Lista bruta configurada (e-mails em minúsculo e/ou CPFs só dígitos).
function lista(empresaId = EMP) {
  try {
    const r = db.prepare(`SELECT valor FROM configuracoes WHERE empresa_id=? AND chave='gestao_pessoas'`).get(empresaId);
    const arr = r && r.valor ? JSON.parse(r.valor) : [];
    return Array.isArray(arr) ? arr.map(x => String(x || '').trim()).filter(Boolean) : [];
  } catch (_) { return []; }
}

// É gestão de pessoas? Dono sempre; senão casa por e-mail OU CPF na allowlist.
function ehGestaoPessoas(usuario) {
  if (!usuario) return false;
  try { if (ownerSeed.ehDono(usuario)) return true; } catch (_) { /* ignore */ }
  const email = String(usuario.email || '').trim().toLowerCase();
  const cpf = soDig(usuario.cpf);
  for (const item of lista(usuario.empresa_id || EMP)) {
    const it = item.toLowerCase();
    if (it.includes('@') && email && it === email) return true;
    if (!it.includes('@') && cpf && soDig(item) === cpf) return true;
  }
  return false;
}

// Middleware: passa se for RH/Gestão por cargo OU gestão de pessoas (dono/allowlist).
function exigeGestaoPessoas(req, res, next) {
  const porCargo = ['RH', 'Gestor Geral', 'Diretor Geral'].includes(req.usuario && req.usuario.funcao_nome);
  if (porCargo || ehGestaoPessoas(req.usuario)) return next();
  return res.status(403).json({ erro: 'Sem permissão (gestão de pessoas).' });
}

function setLista(empresaId, arr) {
  const limpo = (Array.isArray(arr) ? arr : []).map(x => String(x || '').trim()).filter(Boolean);
  db.prepare(`INSERT INTO configuracoes (empresa_id, chave, valor) VALUES (?, 'gestao_pessoas', ?)
     ON CONFLICT(empresa_id, chave) DO UPDATE SET valor=excluded.valor`).run(empresaId || EMP, JSON.stringify(limpo));
  return limpo;
}

module.exports = { ehGestaoPessoas, exigeGestaoPessoas, lista, setLista };

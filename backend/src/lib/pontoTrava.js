// pontoTrava.js — Joe 2026-12-10: trava de ponto reutilizável (portal E acesso pelo computador).
// Mesma regra do portal: quem é de LOJA (vendedor/caixa/gerente) só acessa com o ponto ABERTO
// (fail-closed: se o Tangerino não confirmar, bloqueia). ISENTOS: o ESCRITÓRIO (loja base =
// 'loja-escritorio', automático), a lista manual de CPFs e o DONO (via isentoExtra). Reversível
// por config, sem deploy. Cache de 2,5 min p/ não martelar a API do Tangerino a cada request.
const db = require('../db/connection');
const tang = require('./tangerino');

const EMP = process.env.EMPRESA_ID || 'empresa-mutti-001';
const soDig = s => String(s || '').replace(/\D/g, '');
const pontoCache = new Map(); // colaborador_id -> { r, ts }
const PONTO_TTL = 150000;     // 2,5 min

// Liga/desliga a trava por config (default LIGADA). `chave` separa portal x app. Reversível sem deploy.
function travaLigada(chave = 'portal_trava_ponto') {
  try {
    const r = db.prepare('SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave=?').get(EMP, chave);
    return !(r && String(r.valor) === '0');
  } catch (e) { return true; }
}
// Lista manual de CPFs isentos (config 'portal_ponto_isento_cpfs').
function pontoIsento(cpf) {
  try {
    const r = db.prepare("SELECT valor FROM tesouraria_config WHERE empresa_id=? AND chave='portal_ponto_isento_cpfs'").get(EMP);
    return !!(r && String(r.valor || '').split(',').map(soDig).includes(soDig(cpf)));
  } catch (e) { return false; }
}
// ESCRITÓRIO é isento AUTOMATICAMENTE: loja base = Escritório. NÃO usamos funcao.escritorio porque
// o GERENTE também é escritorio=1 e trabalha NA loja (bate ponto).
function ehEscritorio(colaboradorId) {
  try {
    const r = db.prepare(`SELECT c.loja_id AS lid, l.nome AS lnome FROM colaboradores c
      LEFT JOIN lojas l ON l.id = c.loja_id WHERE c.id = ?`).get(colaboradorId);
    if (!r) return false;
    return r.lid === 'loja-escritorio' || String(r.lnome || '').trim().toLowerCase() === 'escritório';
  } catch (e) { return false; }
}
async function statusPonto(colaboradorId, tangerinoId) {
  const c = pontoCache.get(colaboradorId);
  if (c && Date.now() - c.ts < PONTO_TTL) return c.r;
  const r = await tang.pontoAberto(tangerinoId); // lança se a API falhar (→ fail-closed no chamador)
  pontoCache.set(colaboradorId, { r, ts: Date.now() });
  return r;
}

// Decisão unificada. Devolve { ok:true } ou { ok:false, msg } (bloqueio = HTTP 423 no chamador).
// isentoExtra: isenção adicional já calculada pelo chamador (ex.: o DONO no acesso pelo computador).
// chaveConfig: qual flag de config liga/desliga esta trava (portal x app).
async function checarPonto({ colaboradorId, cpf, isentoExtra = false, chaveConfig = 'portal_trava_ponto' }) {
  if (!travaLigada(chaveConfig)) return { ok: true };
  if (isentoExtra || pontoIsento(cpf) || ehEscritorio(colaboradorId)) return { ok: true };
  if (!tang.habilitado()) return { ok: false, msg: 'Controle de ponto indisponível no momento. Tente novamente em instantes.' };
  const colab = db.prepare('SELECT tangerino_id FROM colaboradores WHERE id=?').get(colaboradorId);
  if (!colab || !colab.tangerino_id) return { ok: false, msg: 'Seu cadastro não está vinculado ao ponto. Procure o RH.' };
  try {
    const r = await statusPonto(colaboradorId, colab.tangerino_id);
    if (!r.aberto) {
      const msg = r.motivo === 'fora'
        ? 'Seu ponto está fechado (almoço/saída). Bata a entrada para acessar o sistema.'
        : 'Você precisa estar com o ponto aberto (bater a entrada) para acessar o sistema.';
      return { ok: false, msg };
    }
  } catch (e) {
    return { ok: false, msg: 'Não foi possível validar seu ponto agora. Tente novamente em instantes.' };
  }
  return { ok: true };
}

module.exports = { travaLigada, pontoIsento, ehEscritorio, statusPonto, checarPonto };

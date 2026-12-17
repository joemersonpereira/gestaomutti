// trivioIdent.js — ÍNDICE DE IDENTIFICAÇÃO do cliente vindo da TRIVIO (não do CPF no cupom do ERP).
// Joe 2026-12-05: "deixar o índice de identificação pelo Trivio". O ERP só enxerga o CPF digitado no
// cupom (~48%); a Trivio identifica o cliente por outros meios (telefone, app, PDV+) e chega a ~74%.
//
// Fonte: trivioCrm.identificacaoVendedores → /api/v1/operationsmonitoring/sales/identifieds/sellers/analysis.
// Cada linha traz `userErpId`, que é o ERP `usuario.login` (ex.: Trivio 311 = usuario.login '311').
// Resolvemos login → usuario.pessoaid (ERP) e agregamos por PESSOA, p/ casar com o colaborador do app
// (colaboradores.erp_pessoa_id). Tudo com fallback gracioso: Trivio off/erro → devolve null e o indicador
// volta ao cálculo do ERP (com_cliente/vendas).
//
// v2.0 (Postgres): idêntico. Guardar {pessoaid → {sold, ident, pct}} por competência num cache (ou tabela
// identificacao_trivio_mes se quiser persistir), e sobrescrever a identificação do ERP quando houver.
const db = require('../db/connection');
const { erpQuery } = require('../db/erp');
const crm = require('./trivioCrm');

const TTL = (parseInt(process.env.TRIVIO_IDENT_TTL, 10) || 1800) * 1000;
const cache = new Map(); // `${ano}-${mes}` → { at, byPessoa:{pessoaid:{sold,ident,pct}}, grupoPct, disponivel }
function chave(mes, ano) { return `${ano}-${String(mes).padStart(2, '0')}`; }
function habilitado() { return crm.habilitado(); }

// Pré-aquece o mapa {pessoaid → identificação%} do mês (1 chamada Trivio + 1 SELECT no ERP).
async function prewarmIdent(mes, ano) {
  if (!habilitado()) return;
  const k = chave(mes, ano); const hit = cache.get(k);
  if (hit && hit.disponivel && Date.now() - hit.at < TTL) return;
  try {
    const mm = String(mes).padStart(2, '0');
    const ini = `${ano}-${mm}-01`;
    const fimD = String(new Date(ano, mes, 0).getDate()).padStart(2, '0');
    const fim = `${ano}-${mm}-${fimD}`;
    const r = await crm.identificacaoVendedores({ ini, fim, size: 1000 });
    const rows = (r && r.data) || [];
    // userErpId (Trivio) = usuario.login (ERP) → pessoaid
    const logins = [...new Set(rows.map(x => String(x.userErpId)).filter(Boolean))];
    const loginPessoa = {};
    if (logins.length) {
      const urows = await erpQuery(`SELECT login, pessoaid FROM usuario WHERE login = ANY($1::text[]) AND pessoaid IS NOT NULL`, [logins]);
      urows.forEach(u => { loginPessoa[String(u.login)] = Number(u.pessoaid); });
    }
    const byPessoa = {};
    for (const x of rows) {
      const pid = loginPessoa[String(x.userErpId)];
      if (!pid) continue;
      const sold = Number(x.quantitySold) || 0, ident = Number(x.quantityIdentified) || 0;
      const cur = byPessoa[pid] || { sold: 0, ident: 0 }; // mesmo pessoaid em 2 logins → soma
      cur.sold += sold; cur.ident += ident; byPessoa[pid] = cur;
    }
    Object.values(byPessoa).forEach(v => { v.pct = v.sold ? Math.round((v.ident / v.sold) * 1000) / 10 : null; });
    const grupoPct = (r && r.summary && r.summary.totalPercentIdentified != null) ? Number(r.summary.totalPercentIdentified) : null;
    console.log(`[trivioIdent] ${k}: ${rows.length} vendedores Trivio, ${Object.keys(byPessoa).length} casados por pessoa (grupo ${grupoPct}%)`);
    cache.set(k, { at: Date.now(), byPessoa, grupoPct, disponivel: true });
  } catch (e) {
    console.error(`[trivioIdent] falha ${k}:`, e.message);
    cache.set(k, { at: Date.now() - TTL + 60000, byPessoa: (hit && hit.byPessoa) || {}, grupoPct: (hit && hit.grupoPct) || null, disponivel: false, erro: e.message });
  }
}

// Identificação% (Trivio) de 1 PESSOA (ERP pessoaid) no mês, ou null se indisponível/sem dado.
function identPorPessoaSync(pessoaid, mes, ano) {
  const hit = cache.get(chave(mes, ano));
  if (!hit || !hit.disponivel || pessoaid == null) return null;
  const v = hit.byPessoa[Number(pessoaid)];
  return v && v.pct != null ? v.pct : null;
}

// Identificação% (Trivio) AGREGADA de um conjunto de pessoaids (ex.: a loja) — Σident/Σsold — ou null.
function identAgregadoSync(pessoaids, mes, ano) {
  const hit = cache.get(chave(mes, ano));
  if (!hit || !hit.disponivel || !Array.isArray(pessoaids)) return null;
  let sold = 0, ident = 0, any = false;
  for (const pid of pessoaids) { const v = hit.byPessoa[Number(pid)]; if (v) { sold += v.sold; ident += v.ident; any = true; } }
  if (!any || !sold) return null;
  return Math.round((ident / sold) * 1000) / 10;
}

// ===== Identificação Trivio POR LOJA (merchant), casada por CNPJ — Joe 2026-12-17 =====
// O índice do Trivio é POR LOJA (merchant). Pegar o vendedor "no grupo todo" (prewarmIdent acima)
// mistura as lojas e infla (ex.: Esplanada 85,6% no grupo × 83% só na Esplanada). Aqui chamamos o
// endpoint do Trivio COM MerchantId (a loja, casada pelo CNPJ) → número idêntico ao painel do Trivio,
// total e por vendedor. v2.0: guardar {loja,competência → {pct,byPessoa}} numa tabela identificacao_trivio.
let _merchMap = null, _merchAt = 0;
async function mapaMerchants() {
  if (_merchMap && Date.now() - _merchAt < 6 * 3600 * 1000) return _merchMap;
  try {
    const r = await crm.merchants();
    const m = {};
    (r.lojas || []).forEach(x => { if (x.cnpj) m[x.cnpj] = x.id; }); // cnpj (só dígitos) → merchantId
    _merchMap = m; _merchAt = Date.now();
  } catch (_) { _merchMap = _merchMap || {}; }
  return _merchMap;
}
function cnpjDaLoja(lojaId) {
  try { const r = db.prepare('SELECT cnpj FROM lojas WHERE id=?').get(lojaId); return r && r.cnpj ? String(r.cnpj).replace(/\D/g, '') : ''; } catch (_) { return ''; }
}
const cacheLoja = new Map(); // `${lojaId}|${ini}|${fim}` → { at, byPessoa:{pid:{sold,ident,pct}}, pct, sold, ident, disponivel }
function chaveLoja(lojaId, ini, fim) { return `${lojaId}|${String(ini).slice(0, 10)}|${String(fim).slice(0, 10)}`; }

// Pré-aquece a identificação da LOJA no período (1 chamada Trivio com MerchantId + 1 SELECT no ERP).
async function prewarmLojaIdent(lojaId, ini, fim) {
  if (!habilitado() || !lojaId) return;
  const i = String(ini).slice(0, 10), f = String(fim).slice(0, 10);
  const k = chaveLoja(lojaId, i, f); const hit = cacheLoja.get(k);
  if (hit && hit.disponivel && Date.now() - hit.at < TTL) return;
  try {
    const cnpj = cnpjDaLoja(lojaId);
    const merchantId = cnpj ? (await mapaMerchants())[cnpj] : null;
    if (!merchantId) { cacheLoja.set(k, { at: Date.now(), byPessoa: {}, pct: null, disponivel: false, semMerchant: true }); return; }
    const r = await crm.identificacaoVendedores({ ini: i, fim: f, merchantId, size: 1000 });
    const rows = (r && r.data) || [];
    const logins = [...new Set(rows.map(x => String(x.userErpId)).filter(Boolean))];
    const loginPessoa = {};
    if (logins.length) {
      const urows = await erpQuery(`SELECT login, pessoaid FROM usuario WHERE login = ANY($1::text[]) AND pessoaid IS NOT NULL`, [logins]);
      urows.forEach(u => { loginPessoa[String(u.login)] = Number(u.pessoaid); });
    }
    const byPessoa = {};
    for (const x of rows) {
      const pid = loginPessoa[String(x.userErpId)]; if (!pid) continue;
      const sold = Number(x.quantitySold) || 0, ident = Number(x.quantityIdentified) || 0;
      const cur = byPessoa[pid] || { sold: 0, ident: 0 }; cur.sold += sold; cur.ident += ident; byPessoa[pid] = cur;
    }
    Object.values(byPessoa).forEach(v => { v.pct = v.sold ? Math.round((v.ident / v.sold) * 1000) / 10 : null; });
    const s = r.summary || {};
    const pct = s.totalPercentIdentified != null ? Number(s.totalPercentIdentified) : null;
    console.log(`[trivioIdent] loja ${lojaId} ${i}..${f}: ${rows.length} vendedores (loja ${pct}%)`);
    cacheLoja.set(k, { at: Date.now(), byPessoa, pct, sold: Number(s.totalQuantitySold) || 0, ident: Number(s.totalQuantityIdentified) || 0, disponivel: true });
  } catch (e) {
    console.error(`[trivioIdent] loja ${lojaId} ${i}..${f}:`, e.message);
    cacheLoja.set(k, { at: Date.now() - TTL + 60000, byPessoa: (hit && hit.byPessoa) || {}, pct: (hit && hit.pct != null) ? hit.pct : null, disponivel: false });
  }
}
// Snapshot da loja (ou null se indisponível): { pct, sold, ident, byPessoa }.
function lojaIdentSync(lojaId, ini, fim) {
  const hit = cacheLoja.get(chaveLoja(lojaId, ini, fim));
  return (hit && hit.disponivel) ? hit : null;
}
// Identificação% (Trivio) de 1 PESSOA naquela LOJA/período, ou null.
function identLojaPessoaSync(lojaId, pessoaid, ini, fim) {
  const hit = lojaIdentSync(lojaId, ini, fim);
  if (!hit || pessoaid == null) return null;
  const v = hit.byPessoa[Number(pessoaid)];
  return v && v.pct != null ? v.pct : null;
}

module.exports = { habilitado, prewarmIdent, identPorPessoaSync, identAgregadoSync, prewarmLojaIdent, lojaIdentSync, identLojaPessoaSync };

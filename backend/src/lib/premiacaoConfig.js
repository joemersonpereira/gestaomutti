// lib/premiacaoConfig.js — percentuais de premiação configuráveis por empresa.
// Antes eram fixos no código (fonte). Agora vêm da tabela `configuracoes` (JSON), com
// fallback para os valores históricos, para não mudar o comportamento de quem não editou.
const db = require('../db/connection');
const { GRUPO_KEYS } = require('./gruposVenda');

// Vendedor: % sobre as vendas conforme a meta. Regra (Joe 2026-12-05):
//   <100% da meta de venda → parcial (3%);
//   bateu a meta MAS falhou na trava de indicadores → parcial (3%);
//   bateu a meta + indicadores → meta (4%); bateu a super + indicadores → super (5%).
// `tol` = tolerância (%) de cada indicador da trava (identificação, vitaminas, PBM, campanhas):
//   o indicador precisa chegar a `tol`% da própria meta p/ contar como batido (padrão 90%).
// `limiar` fica mantido só para exibição da nota ponderada (não decide mais o pagamento).
const VEND_DEF = { parcial: 3, meta: 4, sup: 5, limiar: 95, tol: 90 };
// Gerente: % conforme a nota geral dos pilares (faixa min→pct, ordem decrescente).
const GER_DEF = [{ min: 95, pct: 10 }, { min: 90, pct: 8 }, { min: 80, pct: 5 }, { min: 70, pct: 3 }, { min: 0, pct: 0 }];
// Perfumista (Joe 2026-12-05): % sobre as vendas DOS GRUPOS de foco dela, conforme a meta
// desses grupos (apurada com a mesma premissa dos indicadores: meta/tolerância/faixa).
//   <100% da meta dos grupos → piso (1%); bateu a meta dos grupos + trava de indicadores → meta (1,5%);
//   bateu a super meta dos grupos + indicadores → super (2%).
// `premiacao_fixa` = % do plano "Premiação" (sobre o LÍQUIDO), TRAVADA (não escala p/ 4/5%),
//   para direcionar o foco de vendas dela aos grupos dela. `tol` = tolerância da trava (%).
// `grupos` = grupos de foco PADRÃO (CSV de chaves de lib/gruposVenda.js). Vale para TODO
//   colaborador marcado "💄 É perfumista" que não tenha grupos próprios no cadastro
//   (colaboradores.perfumista_grupos). Joe 2026-12-05: "o seletor perfumista padrão serve
//   pra todos que tiver marcado". Cadeia: cadastro da pessoa → este padrão → meta antiga → [perfumaria,vitaminas].
const PERF_DEF = { piso: 1, meta: 1.5, sup: 2, premiacao_fixa: 3, tol: 90, grupos: ['perfumaria', 'vitaminas'] };

function lerJson(emp, chave, def) {
  const r = db.prepare('SELECT valor FROM configuracoes WHERE empresa_id=? AND chave=?').get(emp, chave);
  if (!r) return def;
  try { const v = JSON.parse(r.valor); return v ?? def; } catch { return def; }
}
function gravarJson(emp, chave, valor) {
  db.prepare(`INSERT INTO configuracoes (empresa_id, chave, valor) VALUES (?,?,?)
    ON CONFLICT(empresa_id, chave) DO UPDATE SET valor=excluded.valor`).run(emp, chave, JSON.stringify(valor));
}

function getVendedor(emp) { return { ...VEND_DEF, ...lerJson(emp, 'premiacao_vend', {}) }; }
function setVendedor(emp, cfg) {
  const v = {
    parcial: Number(cfg.parcial) || 0, meta: Number(cfg.meta) || 0,
    sup: Number(cfg.sup) || 0, limiar: Math.max(0, Math.min(100, Number(cfg.limiar) || VEND_DEF.limiar)),
    tol: Math.max(0, Math.min(100, Number(cfg.tol) || VEND_DEF.tol)),
  };
  gravarJson(emp, 'premiacao_vend', v); return v;
}

function getGerente(emp) {
  const f = lerJson(emp, 'premiacao_ger', GER_DEF);
  return Array.isArray(f) && f.length ? f : GER_DEF;
}
function setGerente(emp, faixas) {
  const limpa = (Array.isArray(faixas) ? faixas : [])
    .map(x => ({ min: Number(x.min) || 0, pct: Number(x.pct) || 0 }))
    .sort((a, b) => b.min - a.min);
  const v = limpa.length ? limpa : GER_DEF;
  gravarJson(emp, 'premiacao_ger', v); return v;
}

// Perfumista: faixas (piso/meta/sup) + premiação fixa + tolerância.
function getPerfumista(emp) { return { ...PERF_DEF, ...lerJson(emp, 'premiacao_perfumista', {}) }; }
function setPerfumista(emp, cfg) {
  const brutos = Array.isArray(cfg.grupos) ? cfg.grupos
    : (typeof cfg.grupos === 'string' ? cfg.grupos.split(',') : null);
  const grupos = brutos
    ? [...new Set(brutos.map(g => String(g || '').trim().toLowerCase()).filter(g => GRUPO_KEYS.includes(g)))]
    : PERF_DEF.grupos;
  const v = {
    piso: Number(cfg.piso) || 0, meta: Number(cfg.meta) || 0, sup: Number(cfg.sup) || 0,
    premiacao_fixa: Number(cfg.premiacao_fixa) || 0,
    tol: Math.max(0, Math.min(100, Number(cfg.tol) || PERF_DEF.tol)),
    grupos: grupos.length ? grupos : PERF_DEF.grupos,
  };
  gravarJson(emp, 'premiacao_perfumista', v); return v;
}
module.exports = {
  VEND_DEF, GER_DEF, PERF_DEF, getVendedor, setVendedor, getGerente, setGerente,
  getPerfumista, setPerfumista,
};

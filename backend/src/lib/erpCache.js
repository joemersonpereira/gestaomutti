// erpCache.js — cache GENÉRICO de relatórios que leem o ERP (Alpha). Reutilizável por qualquer rota.
// Política: período FECHADO (termina antes do mês atual) → guarda pra sempre. Período que inclui o
// mês atual (ou sem marco de data) → vale no máximo TTL_MIN minutos. ?forcar=1 ignora o cache.
// Tabela: erp_cache (migração 302). Chave = base|empresa|querystring ordenada (sem 'forcar').
const db = require('../db/connection');

const TTL_MIN = 60; // mês atual recalcula no máximo 1x por hora
const mesAtual = () => new Date().toISOString().slice(0, 7);
const agoraUtc = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

// o período pedido ainda pode mudar? Olha os params de data mais comuns; se o "fim" do período já
// passou (mês anterior ao atual), o dado está fechado e não muda mais → pode guardar pra sempre.
function periodoVolatil(q) {
  q = q || {};
  const marcos = [];
  for (const k of ['fim', 'ate', 'rfim', 'dataFinal', 'posicao', 'competencia', 'mesAno', 'data']) {
    const v = q[k]; if (v && /^\d{4}-\d{2}/.test(String(v))) marcos.push(String(v).slice(0, 7));
  }
  if (q.ano && q.mes) marcos.push(`${q.ano}-${String(q.mes).padStart(2, '0')}`);
  if (!marcos.length) return true;            // sem marco de data → trata como volátil (TTL)
  return marcos.sort().slice(-1)[0] >= mesAtual(); // inclui o mês atual (ou futuro) → volátil
}

function chaveDe(base, empresaId, q) {
  const qs = Object.keys(q || {}).filter(k => k !== 'forcar').sort().map(k => `${k}=${q[k]}`).join('&');
  return `${base}|${empresaId}|${qs}`;
}

// Política (igual ao cabeçalho): período FECHADO (mês passado) → serve o salvo pra sempre, abre na
// hora. Período VOLÁTIL (inclui o mês atual, ou sem marco de data) → o salvo vale no máximo TTL_MIN;
// depois disso recalcula (devolve null), para o mês corrente NÃO ficar congelado no dia em que foi
// calculado pela 1ª vez. ?forcar=1 ignora o cache sempre. (Projeção do mês muda todo dia: não pode servir velha.)
function ler(base, empresaId, q) {
  if ((q || {}).forcar === '1') return null;
  const row = db.prepare('SELECT payload, atualizado_em FROM erp_cache WHERE chave=?').get(chaveDe(base, empresaId, q));
  if (!row) return null;
  if (periodoVolatil(q)) {
    const idadeMin = (Date.now() - new Date(row.atualizado_em.replace(' ', 'T') + 'Z').getTime()) / 60000;
    if (idadeMin > TTL_MIN) return null; // volátil e vencido (> TTL): recalcula em vez de servir velho
  }
  try { return { payload: JSON.parse(row.payload), atualizado_em: row.atualizado_em, stale: false }; } catch { return null; }
}

// Params de DATA (janela do período): mudam a chave todo dia. Pra ter um "último bom" por filtro que
// NÃO depende da data, a gente ignora esses na chave estável. (Joe 2026-12-10)
const PARAMS_DATA = new Set(['ini', 'fim', 'ate', 'rini', 'rfim', 'data', 'dataInicial', 'dataFinal', 'dataInicio',
  'posicao', 'competencia', 'comp', 'mesAno', 'ano', 'mes', 'meses', 'dias', 'dia', 'desde', 'ini1', 'fim1', 'ini2', 'fim2']);
// Chave "último bom" do filtro: mesma base/empresa/filtros, SEM a janela de data. Um só snapshot por
// combinação de filtros, sempre o mais recente — pra nunca deixar a tela cega quando a data muda.
function chaveEstavel(base, empresaId, q) {
  const qs = Object.keys(q || {}).filter(k => k !== 'forcar' && !PARAMS_DATA.has(k)).sort().map(k => `${k}=${q[k]}`).join('&');
  return `${base}|${empresaId}|__ultimo__|${qs}`;
}

// Lê o ÚLTIMO snapshot salvo IGNORANDO o TTL e o ?forcar — p/ servir quando a busca ao vivo FALHA
// (ERP/VPS fora). Melhor mostrar o dado da última conexão (defasado, avisado) do que tela cega. Tenta
// a chave EXATA; se não houver (ex.: filtro de data diferente), cai no "último bom" do filtro. (Joe 2026-12-10)
function lerStale(base, empresaId, q) {
  let row = db.prepare('SELECT payload, atualizado_em FROM erp_cache WHERE chave=?').get(chaveDe(base, empresaId, q));
  if (!row) row = db.prepare('SELECT payload, atualizado_em FROM erp_cache WHERE chave=?').get(chaveEstavel(base, empresaId, q));
  if (!row) return null;
  try { return { payload: JSON.parse(row.payload), atualizado_em: row.atualizado_em }; } catch { return null; }
}

function gravar(base, empresaId, q, payload) {
  const at = agoraUtc();
  const up = db.prepare(`INSERT INTO erp_cache (chave, empresa_id, payload, atualizado_em) VALUES (?,?,?,?)
    ON CONFLICT(chave) DO UPDATE SET payload=excluded.payload, atualizado_em=excluded.atualizado_em`);
  up.run(chaveDe(base, empresaId, q), empresaId, JSON.stringify(payload), at);
  // guarda também o "último bom" do filtro (sem a data), pra servir quando a janela mudar e o ERP cair
  try { up.run(chaveEstavel(base, empresaId, q), empresaId, JSON.stringify(payload), at); } catch (_) {}
  return at;
}

// junta o meta do cache ao payload (objeto → spread; array/escalar → não mexe, só cacheia).
function comMeta(payload, cache) {
  return (payload && typeof payload === 'object' && !Array.isArray(payload)) ? { ...payload, cache } : payload;
}

// Invalida o cache de uma empresa cujas bases começam com `prefixo` (ex.: 'cc-' limpa a Conciliação).
// Chamar depois de QUALQUER escrita que mude o que o relatório mostra (import, correção, remanejo…).
function invalidar(empresaId, prefixo) {
  db.prepare(`DELETE FROM erp_cache WHERE empresa_id=? AND chave LIKE ?`).run(empresaId, (prefixo || '') + '%');
}

// Helper p/ rotas no estilo wrap: router.get(path, wrapCache('base')(req => computePayload))
// Requer req.usuario.empresa_id. Mantém o 502 em erro, igual ao wrap original.
// opts.deadlineMs: TETO de tempo da busca ao vivo. Se o ERP não responder nesse prazo, PARA de esperar
// e serve o último snapshot salvo (ou 502 limpo) — NUNCA deixa a requisição pendurada tempo suficiente
// p/ o proxy/navegador derrubar a conexão ("Network Error"). O ERP oscilando tenta 3 usuários em
// sequência e pode levar 60–80s (ver erp.js): sem teto, a conexão cai antes da resposta. (Joe 2026-12-10)
// opts.swr: stale-while-revalidate. Se há QUALQUER snapshot salvo (mesmo vencido pelo TTL), serve ele NA
// HORA e revalida por baixo. Assim, depois que a lista carrega uma vez, ela aparece SEMPRE instantânea —
// não importa o estado do ERP. Mata a assimetria "numa tela aparece, na outra dá Network Error". (Joe 2026-12-10)
function wrapCache(base, opts) {
  const deadlineMs = opts && opts.deadlineMs;
  const swr = opts && opts.swr;
  return fn => async (req, res) => {
    const emp = req.usuario.empresa_id;
    const revalidar = () => { fn(req).then(p => { try { gravar(base, emp, req.query, p); } catch (_) { /* noop */ } }).catch(() => {}); };
    try {
      const hit = ler(base, emp, req.query);
      if (hit) return res.json(comMeta(hit.payload, { atualizado_em: hit.atualizado_em, deCache: true, stale: hit.stale }));
      // SWR: tem snapshot salvo (mesmo vencido)? serve agora e atualiza por baixo — resposta instantânea.
      if (swr) {
        const st = lerStale(base, emp, req.query);
        if (st) { revalidar(); return res.json(comMeta(st.payload, { atualizado_em: st.atualizado_em, deCache: true, stale: true })); }
      }
      let payload;
      if (deadlineMs) {
        const live = fn(req);
        // Se a query terminar DEPOIS do teto, ainda assim aquece o cache pra próxima vez (sem travar esta resposta).
        live.then(p => { try { gravar(base, emp, req.query, p); } catch (_) { /* noop */ } }).catch(() => {});
        payload = await Promise.race([
          live,
          new Promise((_, rej) => setTimeout(() => rej(new Error(`ERP demorou mais de ${Math.round(deadlineMs / 1000)}s`)), deadlineMs)),
        ]);
      } else {
        payload = await fn(req);
      }
      const at = gravar(base, emp, req.query, payload);
      res.json(comMeta(payload, { atualizado_em: at, deCache: false }));
    } catch (e) {
      // busca ao vivo falhou OU estourou o teto (ERP fora/lento): serve o último snapshot salvo em vez de erro/tela cega.
      try { const st = lerStale(base, emp, req.query); if (st) return res.json(comMeta(st.payload, { atualizado_em: st.atualizado_em, deCache: true, stale: true, erro: e.message })); } catch (_) { /* sem snapshot */ }
      res.status(502).json({ erro: e.message });
    }
  };
}

// Helper p/ rotas que ESCREVEM: roda o fn e invalida o cache do módulo (prefixo). Mantém o 502.
function wrapInvalidar(prefixo) {
  return fn => async (req, res) => {
    try { const out = await fn(req); invalidar(req.usuario.empresa_id, prefixo); res.json(out); }
    catch (e) { res.status(502).json({ erro: e.message }); }
  };
}

// Middleware de router: cacheia os GET que respondem via res.json, keyando por path + query.
// Cobre inclusive rotas com :id (a chave usa req.path). Pula GETs listados em `skip(req)`.
// Base da chave = `${modulo}:${req.path}` → invalidar com o prefixo `${modulo}:`.
// Respostas de erro (status >= 400 ou body.erro) não são cacheadas.
// keyUser=true inclui o id do usuário na CHAVE (cache por-usuário): seguro p/ módulos cujos GET dependem
// do usuário (ex.: `req.usuario.loja_id` como fallback, ou guarda de perfil por rota). Cada usuário aquece
// o próprio cache uma vez; respostas de erro (403 etc.) não são cacheadas, então a guarda continua valendo.
function cacheMiddleware(modulo, { skip, keyUser } = {}) {
  return (req, res, next) => {
    if (req.method !== 'GET') return next();
    const emp = req.usuario && req.usuario.empresa_id;
    if (!emp) return next();
    if (skip && skip(req)) return next();
    const base = keyUser ? `${modulo}:u${(req.usuario && req.usuario.id) || '?'}:${req.path}` : `${modulo}:${req.path}`;
    const hit = ler(base, emp, req.query);
    if (hit) return res.json(comMeta(hit.payload, { atualizado_em: hit.atualizado_em, deCache: true, stale: hit.stale }));
    const orig = res.json.bind(res);
    res.json = (body) => {
      // erp:false (ERP fora, status 200) conta como erro p/ NÃO guardar o vazio e servir o último salvo. (Joe 2026-12-10)
      const ehErro = res.statusCode >= 400 || (body && typeof body === 'object' && (body.erro || body.erp === false));
      if (!ehErro) {
        try { const at = gravar(base, emp, req.query, body); return orig(comMeta(body, { atualizado_em: at, deCache: false })); }
        catch (e) { /* cache falhou: responde normal */ }
        return orig(body);
      }
      // ERP fora / erro: serve o último snapshot salvo (defasado, avisado) em vez de tela cega. (Joe 2026-12-10)
      try { const st = lerStale(base, emp, req.query); if (st) { res.statusCode = 200; return orig(comMeta(st.payload, { atualizado_em: st.atualizado_em, deCache: true, stale: true, erro: (body && body.erro) || 'ERP indisponível' })); } } catch (_) { /* sem snapshot */ }
      return orig(body);
    };
    next();
  };
}

// Middleware de router: invalida o cache do módulo após qualquer escrita (não-GET) bem-sucedida.
function invalidarMiddleware(prefixo) {
  return (req, res, next) => {
    if (req.method !== 'GET') res.on('finish', () => { if (res.statusCode < 400) { try { invalidar(req.usuario.empresa_id, prefixo); } catch (e) { /* ignore */ } } });
    next();
  };
}

module.exports = { ler, lerStale, gravar, chaveDe, periodoVolatil, comMeta, wrapCache, wrapInvalidar, invalidar, cacheMiddleware, invalidarMiddleware };

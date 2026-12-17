// src/db/erp.js — Conexão SOMENTE LEITURA com o ERP (Postgres A7/Trier).
// O nome do banco muda (snapshot: multimais_esc_AAAAMMDD). Auto-detecta o mais
// recente na primeira conexão e mantém um Pool. Degrada com elegância: se o ERP
// estiver fora do ar, erpQuery lança e quem chama decide o fallback.
require('dotenv').config();
const { Pool, Client } = require('pg');

// Usuários de leitura (o 1º é o principal; os demais são FALLBACK usados quando o
// principal estoura o limite de conexões — "too many connections for role ...").
const USUARIOS = [
  { user: process.env.ERP_USER, password: process.env.ERP_PASSWORD },
  { user: process.env.ERP_USER2, password: process.env.ERP_PASSWORD2 },
  { user: process.env.ERP_USER3, password: process.env.ERP_PASSWORD3 },
].filter(u => u.user && u.password);

const CFG = {
  host: process.env.ERP_HOST,
  port: parseInt(process.env.ERP_PORT || '5432', 10),
  bootstrap: process.env.ERP_DB_BOOTSTRAP || 'postgres',
  explicitDb: (process.env.ERP_DB || '').trim(),
  enabled: String(process.env.ERP_ENABLED || 'true').toLowerCase() === 'true',
};

let pool = null;
let dbName = null;
let iniciando = null; // promise de inicialização em andamento (evita corrida)
let ativo = 0;        // índice do usuário em uso em USUARIOS
let desdeTroca = 0;   // quando saímos do usuário principal (0 = estamos no principal)
// Depois de cair para um reserva, o pico que derrubou o principal ("too many
// connections") quase sempre passa em segundos. Sem isto, a troca é só-pra-frente e
// NUNCA volta: se o reserva da vez é inválido a partir da VPS (ex.: leitura_cmc, que o
// pg_hba do A7 não libera pro IP da VPS) e não há um 3º reserva válido, TODA leitura
// seguinte fica presa no reserva quebrado — o erro aparecia "o tempo todo" na tela.
// Com isto, após RECUPERA_MS o próximo erpQuery tenta de novo o principal primeiro.
const RECUPERA_MS = Number(process.env.ERP_RECUPERA_MS) || 90000;

const usuarioAtual = () => USUARIOS[ativo] || {};
// Erros que indicam "problema com esse usuário/conexão" → vale tentar o fallback.
const ehErroConexao = m => /too many connections|connection|timeout|ECONNREFUSED|terminating|role|authentication|password|pg_hba|encryption|not allowed/i.test(m || '');

function habilitado() {
  return CFG.enabled && !!CFG.host && USUARIOS.length > 0;
}

// Descobre o banco alvo: usa ERP_DB se informado; senão o multimais_esc_* mais recente.
async function descobrirBanco() {
  if (CFG.explicitDb) return CFG.explicitDb;
  const u = usuarioAtual();
  const cli = new Client({
    host: CFG.host, port: CFG.port, user: u.user, password: u.password,
    database: CFG.bootstrap, connectionTimeoutMillis: 20000,
  });
  await cli.connect();
  try {
    const r = await cli.query(
      "SELECT datname FROM pg_database WHERE datname LIKE 'multimais_esc_%' ORDER BY datname DESC LIMIT 1"
    );
    return r.rows[0] ? r.rows[0].datname : CFG.bootstrap;
  } finally {
    await cli.end().catch(() => {});
  }
}

async function garantirPool() {
  if (pool) return pool;
  if (iniciando) return iniciando;
  iniciando = (async () => {
    dbName = dbName || await descobrirBanco();
    const u = usuarioAtual();
    // LIMITE DE CONEXÕES DO ERP (Joe 2026-12-17): a role leitura_inteligente tem CONNECTION LIMIT=5
    // (visto no pg_roles). Com pool max=4 sobrava só 1 conexão — qualquer pico/2º consumidor estourava
    // ("too many connections for role"), o app caía no fallback (reservas barrados por pg_hba) e o
    // disjuntor abria: tela de Faturamento mostrava "ERP indisponível (tentando reconectar)".
    // Mitigação: pool menor (folga sob o limite) e conexão ociosa liberada rápido. Configurável por env
    // p/ subir quando o provedor (Trier) aumentar o CONNECTION LIMIT da role. v2.0 Postgres: idem +
    // idealmente um pgbouncer/limite de role folgado. A CURA DEFINITIVA é subir o limite da role no A7.
    pool = new Pool({
      host: CFG.host, port: CFG.port, user: u.user, password: u.password,
      database: dbName, max: Number(process.env.ERP_POOL_MAX) || 3,
      idleTimeoutMillis: Number(process.env.ERP_POOL_IDLE_MS) || 8000,
      connectionTimeoutMillis: 8000, statement_timeout: 25000,
    });
    pool.on('error', (e) => { console.error('[ERP] erro no pool:', e.message); });
    console.log(`[ERP] conectado ao banco ${dbName} (${CFG.host}) como ${u.user}`);
    return pool;
  })();
  try {
    return await iniciando;
  } catch (e) {
    iniciando = null; // permite nova tentativa depois
    throw e;
  }
}

// Fecha o pool atual e passa a usar o próximo usuário (fallback). Retorna false se não há outro.
async function trocarUsuario() {
  if (ativo >= USUARIOS.length - 1) return false;
  const antigo = usuarioAtual().user;
  if (ativo === 0) desdeTroca = Date.now(); // começamos a usar reserva agora
  ativo++;
  const velho = pool; pool = null; iniciando = null;
  if (velho) velho.end().catch(() => {});
  console.warn(`[ERP] usuário "${antigo}" indisponível → trocando para "${usuarioAtual().user}"`);
  return true;
}

// Volta a tentar o usuário principal (depois que o pico de conexões já deve ter passado).
async function voltarAoPrincipal() {
  if (ativo === 0) return;
  console.warn(`[ERP] cooldown venceu → voltando a tentar o principal "${USUARIOS[0].user}"`);
  ativo = 0; desdeTroca = 0;
  const velho = pool; pool = null; iniciando = null;
  if (velho) velho.end().catch(() => {});
}

// Disjuntor (circuit breaker): quando o ERP cai, a PRIMEIRA consulta falha devagar (conexão+fallbacks),
// mas as SEGUINTES precisam falhar NA HORA — senão uma tela com 5 consultas soma 5×18s e estoura o proxy
// ("Network Error", tela cega). Enquanto Date.now() < indisponivelAte, erpQuery falha instantâneo. Uma
// consulta bem-sucedida fecha o disjuntor. (Joe 2026-12-10)
let indisponivelAte = 0;

// Executa a query de verdade no Postgres (sem cache). Mesma lógica de fallback de usuário de antes.
async function erpQueryDireto(sql, params = []) {
  if (!habilitado()) throw new Error('ERP desabilitado (ERP_ENABLED=false).');
  // Disjuntor aberto: ERP acabou de falhar → falha rápido sem pendurar (cache serve o último salvo).
  if (indisponivelAte && Date.now() < indisponivelAte) throw new Error('ERP indisponível no momento (tentando reconectar).');
  // Auto-cura: se estamos num reserva há mais que o cooldown, tenta o principal de novo.
  if (ativo > 0 && desdeTroca && (Date.now() - desdeTroca) > RECUPERA_MS) {
    await voltarAoPrincipal();
  }
  let ultimoErro;
  // Teto TOTAL da consulta (conexão+fallbacks): se o ERP está fora, falha rápido em vez de pendurar
  // ~60-80s (3 usuários × timeout). Cabível por env (ERP_DEADLINE_MS). (Joe 2026-12-10)
  const prazoFinal = Date.now() + (Number(process.env.ERP_DEADLINE_MS) || 18000);
  // +1 tentativa para o caso de outra query concorrente já ter trocado de usuário.
  for (let tentativa = 0; tentativa <= USUARIOS.length; tentativa++) {
    if (Date.now() > prazoFinal) { ultimoErro = ultimoErro || new Error('ERP sem resposta (teto de tempo atingido)'); break; }
    const idxAntes = ativo;
    try {
      const p = await garantirPool();
      const r = await p.query(sql, params);
      indisponivelAte = 0; // voltou a responder → fecha o disjuntor
      return r.rows;
    } catch (e) {
      ultimoErro = e;
      if (!ehErroConexao(e.message)) throw e; // erro de SQL (não é queda): não abre o disjuntor
      // Se uma query concorrente já avançou o usuário, apenas retenta no novo pool.
      if (ativo > idxAntes) continue;
      // Senão, tenta avançar para o próximo usuário nós mesmos.
      if (await trocarUsuario()) continue;
      break;
    }
  }
  // Saiu do laço por falha de conexão/sem resposta → abre o disjuntor p/ as próximas falharem rápido.
  indisponivelAte = Date.now() + (Number(process.env.ERP_BREAKER_MS) || 15000);
  throw ultimoErro || new Error('ERP sem resposta.');
}

// ── Cache em memória ─────────────────────────────────────────────────────
// O ERP é só-leitura e as telas do sistema repetem a MESMA consulta várias vezes em poucos
// segundos (troca de aba, volta pro mesmo período, o Painel e a aba Divergências pedindo os
// mesmos títulos). Guardar o resultado por um tempo curto evita gastar conexão/consulta à toa
// sem deixar os dados velhos: 60s é pouco pra notar diferença no uso do dia a dia, mas corta a
// maior parte da repetição. CACHE_TTL_MS=0 desliga o cache (útil pra depurar dado "preso").
const CACHE_TTL_MS = Number(process.env.ERP_CACHE_TTL_MS) || 60000;
const CACHE_MAX_ENTRADAS = 300; // teto de memória — a mais antiga sai quando estoura
const cache = new Map(); // chave → { ate, promessa }

function limparCache() { cache.clear(); }

async function erpQuery(sql, params = []) {
  if (!CACHE_TTL_MS) return erpQueryDireto(sql, params);
  const chave = sql + '\x00' + JSON.stringify(params);
  const agora = Date.now();
  const achado = cache.get(chave);
  if (achado && achado.ate > agora) return achado.promessa;

  const promessa = erpQueryDireto(sql, params);
  promessa.catch(() => cache.delete(chave)); // erro não fica em cache
  cache.set(chave, { ate: agora + CACHE_TTL_MS, promessa });
  if (cache.size > CACHE_MAX_ENTRADAS) cache.delete(cache.keys().next().value); // FIFO
  return promessa;
}

// Testa a conexão sem lançar. Retorna {ok, banco, erro}.
async function erpPing() {
  try {
    await garantirPool();
    await erpQuery('SELECT 1');
    return { ok: true, banco: dbName };
  } catch (e) {
    return { ok: false, erro: e.message };
  }
}

module.exports = { erpQuery, erpPing, habilitado, limparCache, get bancoAtual() { return dbName; } };

// tangerino.js — integração com a API do Tangerino/Sólides (ponto eletrônico).
// Autenticação: header "Authorization: Basic <TANGERINO_TOKEN>" (o token vem do .env, nunca no código).
const https = require('https');

const TOKEN = () => process.env.TANGERINO_TOKEN || '';
const habilitado = () => !!TOKEN();

// Hosts da API (conforme docs.tangerino.com.br)
const HOST_EMPLOYER = 'employer.tangerino.com.br'; // cadastro/gestão (colaboradores)
const HOST_API = 'api.tangerino.com.br';           // /api/punch (batidas), /api/report (relatórios)

function req(host, path, query) {
  return new Promise((resolve, reject) => {
    const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
    const options = {
      hostname: host, path: path + qs, method: 'GET',
      headers: { 'Authorization': 'Basic ' + TOKEN(), 'Accept': 'application/json' },
    };
    const r = https.request(options, res => {
      let data = ''; res.on('data', d => data += d);
      res.on('end', () => {
        if (res.statusCode >= 400) return reject(new Error(`Tangerino ${res.statusCode}: ${data.slice(0, 300)}`));
        try { resolve(data ? JSON.parse(data) : null); } catch (e) { resolve(data); }
      });
    });
    r.on('error', reject); r.setTimeout(20000, () => r.destroy(new Error('Tangerino: timeout'))); r.end();
  });
}

// POST JSON (escrita: inserir batida, lançar ajuste)
function post(host, path, bodyObj) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(bodyObj || {});
    const r = https.request({
      hostname: host, path, method: 'POST',
      headers: { 'Authorization': 'Basic ' + TOKEN(), 'Content-Type': 'application/json', 'Accept': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, res => {
      let data = ''; res.on('data', d => data += d);
      res.on('end', () => {
        if (res.statusCode >= 400) return reject(new Error(`Tangerino ${res.statusCode}: ${(data || '').slice(0, 400)}`));
        try { resolve(data ? JSON.parse(data) : { ok: true }); } catch (e) { resolve({ ok: true }); }
      });
    });
    r.on('error', reject); r.setTimeout(20000, () => r.destroy(new Error('Tangerino: timeout'))); r.write(body); r.end();
  });
}

// Colaboradores (paginado)
function colaboradores(page = 0, size = 100) {
  return req(HOST_EMPLOYER, '/employee/find-all', { page, size });
}

// A API do Tangerino mapeia datas em MILISSEGUNDOS (epoch). Converte 'yyyy-MM-dd'.
const ms = (d, fimDoDia) => {
  if (d == null || d === '') return undefined;
  if (/^\d+$/.test(String(d))) return Number(d); // já é epoch
  const dt = new Date(String(d) + 'T' + (fimDoDia ? '23:59:59.999' : '00:00:00.000'));
  return isNaN(dt) ? undefined : dt.getTime();
};

// Batidas/marcações de ponto por período (e opcionalmente por colaborador)
// Batidas por colaborador. A antiga API (api.tangerino.com.br/api/punch) SAIU DO AR (404); agora é
// GET employer.tangerino.com.br/external/api/v1/payssego/punches/{employeeId} com initialDate/finalDate (ms).
// Retorna 1 item por DIA trabalhado: { employeeId, dateWorked, startDateTimestamp (entrada), workedTimeInSeconds, status }.
function batidasColaborador(employeeId, { startDate, endDate, pageSize = 500 } = {}) {
  return req(HOST_EMPLOYER, '/external/api/v1/payssego/punches/' + encodeURIComponent(employeeId),
    { initialDate: ms(startDate), finalDate: ms(endDate, true), pageSize });
}
// Compat (shape antigo): aceita {employeeId} e devolve a lista do content.
async function batidas({ startDate, endDate, employeeId } = {}) {
  if (!employeeId) return [];
  const r = await batidasColaborador(employeeId, { startDate, endDate });
  return Array.isArray(r) ? r : (r && r.content) || [];
}

// Espelho de ponto (relatório PDF em base64)
function espelho({ startDate, endDate, employeeId } = {}) {
  return req(HOST_API, '/api/report/time-sheet', { startDate: ms(startDate), endDate: ms(endDate, true), employeeId });
}

// Todas as batidas do período (pagina até acabar; teto de segurança em maxRegistros).
// Devolve as batidas de VÁRIOS colaboradores no período, achatadas no shape antigo
// { employeeId, dateIn (entrada), dateOut (entrada + trabalhado/12h), dateWorked }.
// Como o endpoint novo é POR colaborador, precisa da lista de employeeIds (tangerino_id).
const TURNO_MS = 12 * 3600 * 1000;
async function todasBatidas({ startDate, endDate, employeeIds = [], employeeId } = {}) {
  const ids = employeeIds.length ? employeeIds : (employeeId ? [employeeId] : []);
  const out = [];
  for (const eid of ids) {
    try {
      const r = await batidasColaborador(eid, { startDate, endDate });
      const arr = Array.isArray(r) ? r : (r && r.content) || [];
      for (const d of arr) {
        if (!d.startDateTimestamp) continue;
        const inTs = Number(d.startDateTimestamp);
        const dur = (Number(d.workedTimeInSeconds) || 0) * 1000;
        out.push({ employeeId: d.employeeId || eid, dateIn: inTs, dateOut: inTs + (dur > 0 ? dur : TURNO_MS), dateWorked: d.dateWorked });
      }
    } catch (e) { /* um colaborador pode falhar; segue */ }
  }
  return out;
}

// Ponto ABERTO AGORA? (Joe 2026-12-05; revisto 2026-12-17 com resposta real da API)
// A API /payssego/punches devolve 1 registro por SEGMENTO (par entrada/saída). Confirmado nos dados
// reais: o segmento ABERTO (a pessoa está DENTRO) vem SEM endDateTimestamp (workedTimeInSeconds:0);
// o almoço parte o dia em 2 segmentos (manhã fechada + tarde). Então o sinal correto e RÍGIDO é:
//   • aberto  = existe segmento cuja ENTRADA é de HOJE e que NÃO tem saída (startDateTimestamp sem end)
//   • almoço/fim de expediente = último segmento FECHADO → NÃO aberto (bloqueia, como o Joe quer)
//   • sem bater = nenhuma entrada hoje → NÃO aberto
// ATENÇÃO (armadilha real): há quem ESQUECE de bater a saída e fica com um segmento aberto de um dia
// ANTERIOR — por isso a entrada aberta precisa ser de HOJE (senão um esquecimento liberaria pra sempre).
// Fuso FIXO da Bahia (−03:00, sem horário de verão) — não depende do fuso do container (UTC em prod).
// Lança erro se a API falhar (o chamador decide fail-closed). `employeeId` = colaboradores.tangerino_id.
// v2.0 Postgres: mesma regra (segmento de entrada de hoje, sem saída = ponto aberto).
async function pontoAberto(employeeId, agora = new Date()) {
  if (!habilitado()) throw new Error('Tangerino não configurado.');
  if (!employeeId) return { aberto: false, motivo: 'sem_vinculo' };
  const hojeISO = new Date(agora.getTime() - 3 * 3600000).toISOString().slice(0, 10); // data na Bahia (−3h)
  const hojeMeiaNoite = Date.parse(hojeISO + 'T00:00:00-03:00'); // meia-noite da Bahia em epoch
  const fimHoje = hojeMeiaNoite + 86400000;
  let arr;
  try {
    // passa epoch direto (ms aceita número) p/ a janela não depender do fuso do servidor
    arr = await batidas({ employeeId, startDate: hojeMeiaNoite, endDate: hojeMeiaNoite + 86399999 });
  } catch (e) {
    // 404 "Cant find punches" = colaborador sem batidas → não está dentro (não é falha da API).
    if (/404|find punches/i.test(String(e.message || ''))) return { aberto: false, motivo: 'sem_batida' };
    throw e; // falha real (timeout/500/token) → o chamador bloqueia (fail-closed)
  }
  const entradaHoje = r => { const i = Number(r.startDateTimestamp) || 0; return i >= hojeMeiaNoite && i < fimHoje; };
  // ABERTO = entrada de HOJE ainda sem saída (a pessoa está dentro agora).
  const aberto = (arr || []).find(r => r.startDateTimestamp && !r.endDateTimestamp && entradaHoje(r));
  if (aberto) return { aberto: true, entrada: Number(aberto.startDateTimestamp) || null };
  // Fechado: distingue "bateu e saiu hoje" (almoço/fim) de "não bateu entrada hoje".
  const bateuHoje = (arr || []).some(entradaHoje);
  return { aberto: false, motivo: bateuHoje ? 'fora' : 'sem_batida' };
}

// Todos os colaboradores (pagina).
async function todosColaboradores() {
  const out = []; const size = 200;
  for (let page = 0; page < 30; page++) {
    const r = await colaboradores(page, size);
    const arr = Array.isArray(r) ? r : (r && r.content) || [];
    out.push(...arr);
    if (arr.length < size) break;
  }
  return out;
}

// ── Escrita: correções de ponto ───────────────────────────────────────────
// Justificativas de edição manual (p/ inserir batida em atraso) e motivos de ajuste (p/ abono).
const justificativas = () => req(HOST_API, '/api/punch/manual-editing-justification-punch', { page: 0, size: 100 });
const motivosAjuste = () => req(HOST_EMPLOYER, '/adjustment-reason/find-all', { page: 0, size: 100 });

// Data 'yyyy-MM-dd' + hora 'HH:MM' → ISO com timezone da Bahia (-03:00).
const isoBahia = (data, hora) => `${data}T${(hora || '00:00')}:00.000-0300`;

// Insere uma batida faltante (ex.: esqueceu de bater entrada/saída).
function inserirBatida({ employeeId, data, hora, justificationId }) {
  return post(HOST_API, '/api/punch/register/late/1.1', {
    employeeId: String(employeeId), date: isoBahia(data, hora), manualEditingJustificationId: justificationId,
  });
}

// Lança um ajuste/abono (ex.: abonar uma falta). Datas em milissegundos, dia inteiro.
function lancarAjuste({ employeeId, dataIni, dataFim, reasonId, status = 'APROVADO', fullDay = true }) {
  const ms0 = new Date(`${dataIni}T00:00:00.000-0300`).getTime();
  const ms1 = new Date(`${(dataFim || dataIni)}T23:59:59.000-0300`).getTime();
  return post(HOST_EMPLOYER, '/adjustment/register', {
    adjustmentReasonDTO: { id: reasonId }, employeeDTO: { id: String(employeeId) },
    startDate: ms0, endDate: ms1, fullDay, origem: 'Mutti', status,
  });
}

module.exports = { habilitado, colaboradores, batidas, espelho, todasBatidas, pontoAberto, todosColaboradores, justificativas, motivosAjuste, inserirBatida, lancarAjuste };

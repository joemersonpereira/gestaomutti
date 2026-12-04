// pesquisaEnvios.js — CONTROLE de envios da Pesquisa de Preço (Joe 2026-11-23). Registra a planilha
// enviada p/ a Pricemet (status "pesquisando"), guarda os bytes, e ao subir a DEVOLUTIVA roda o
// cruzamento (cruzarPricemet), guarda a devolutiva + resumo e fecha (status "devolvido"). SQLite do app.
const db = require('../db/connection');
const { cruzar } = require('./pesquisaPrecoErp');
const { randomUUID } = require('crypto');

// Persiste os itens "mais caro" do cruzamento como TAREFAS DE CORREÇÃO do envio (pendente). Idempotente
// por (envio, ean, cidade) — reimportar o mesmo retorno atualiza os valores sem duplicar.
function salvarCorrecoes(empresaId, envioId, cruz) {
  const itens = ((cruz && cruz.itens) || []).filter(i => i.status === 'mais_caro' && (i.ean || i.descricao));
  const up = db.prepare(`INSERT INTO pesquisa_correcao (id,empresa_id,envio_id,ean,produto,cidade,nosso_preco,nosso_cheio,desc_pct,menor_conc,concorrente,sugerido,gap)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(empresa_id,envio_id,ean,cidade) DO UPDATE SET produto=excluded.produto, nosso_preco=excluded.nosso_preco,
      nosso_cheio=excluded.nosso_cheio, desc_pct=excluded.desc_pct,
      menor_conc=excluded.menor_conc, concorrente=excluded.concorrente, sugerido=excluded.sugerido, gap=excluded.gap`);
  const tx = db.transaction(() => { for (const i of itens) up.run(randomUUID(), empresaId, envioId, String(i.ean || ''), i.descricao || '', i.cidade || '', i.nossoPreco, i.nossoCheio != null ? i.nossoCheio : null, i.descPct != null ? i.descPct : null, i.menorConc, i.menorConcNome || '', i.sugerido, i.gap); });
  tx();
  return itens.length;
}
// Lista as correções de um envio + o progresso (quanto já foi corrigido).
function correcoes(empresaId, envioId) {
  const rows = db.prepare(`SELECT id, ean, produto, cidade, nosso_preco, nosso_cheio, desc_pct, menor_conc, concorrente, sugerido, gap, status, confirmado_erp, corrigido_por, corrigido_em
    FROM pesquisa_correcao WHERE empresa_id=? AND envio_id=? ORDER BY (status='pendente') DESC, gap DESC`).all(empresaId, Number(envioId));
  const total = rows.length, corrigidos = rows.filter(r => r.status === 'corrigido').length;
  return { itens: rows, resumo: { total, corrigidos, pendentes: total - corrigidos, confirmados: rows.filter(r => r.confirmado_erp).length, pct: total ? Math.round(corrigidos / total * 100) : 0 } };
}
// Responsável marca um item como corrigido (ou desfaz).
function marcarCorrecao(empresaId, id, { corrigido, usuario } = {}) {
  const c = db.prepare('SELECT id FROM pesquisa_correcao WHERE id=? AND empresa_id=?').get(id, empresaId);
  if (!c) throw new Error('Item de correção não encontrado.');
  if (corrigido) db.prepare("UPDATE pesquisa_correcao SET status='corrigido', corrigido_por=?, corrigido_em=datetime('now') WHERE id=?").run(usuario || null, id);
  else db.prepare("UPDATE pesquisa_correcao SET status='pendente', confirmado_erp=0, corrigido_por=NULL, corrigido_em=NULL WHERE id=?").run(id);
  return { ok: true };
}
// Confere no ERP: recruza a devolutiva × preço ATUAL e marca como corrigido+confirmado os itens que já
// NÃO estão mais "mais caro" (o preço foi ajustado de fato no Alpha). Acompanhamento objetivo.
async function atualizarCorrecoesErp(empresaId, envioId) {
  const cruz = await recruzar(empresaId, envioId);
  const aindaCaro = new Set(((cruz && cruz.itens) || []).filter(i => i.status === 'mais_caro').map(i => (i.ean || '') + '|' + (i.cidade || '')));
  const mapa = {}; ((cruz && cruz.itens) || []).forEach(i => { mapa[(i.ean || '') + '|' + (i.cidade || '')] = i; });
  const rows = db.prepare('SELECT id, ean, cidade FROM pesquisa_correcao WHERE empresa_id=? AND envio_id=?').all(empresaId, Number(envioId));
  const upd = db.prepare('UPDATE pesquisa_correcao SET nosso_preco=?, nosso_cheio=?, desc_pct=?, menor_conc=?, concorrente=?, sugerido=?, gap=? WHERE id=?');
  const confirmar = db.prepare("UPDATE pesquisa_correcao SET status='corrigido', confirmado_erp=1, corrigido_em=COALESCE(corrigido_em,datetime('now')), corrigido_por=COALESCE(NULLIF(corrigido_por,''),'ERP') WHERE id=? AND confirmado_erp=0");
  let confirmados = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      const it = mapa[(r.ean || '') + '|' + (r.cidade || '')];
      if (it) upd.run(it.nossoPreco, it.nossoCheio != null ? it.nossoCheio : null, it.descPct != null ? it.descPct : null, it.menorConc, it.menorConcNome || '', it.sugerido, it.gap, r.id);  // reatualiza os preços (último de venda)
      if (!aindaCaro.has((r.ean || '') + '|' + (r.cidade || ''))) { confirmados += confirmar.run(r.id).changes; }
    }
  });
  tx();
  return { ok: true, confirmados, ...correcoes(empresaId, envioId).resumo };
}

const hoje = () => new Date().toISOString().slice(0, 10);
const linha = r => r ? ({
  id: r.id, titulo: r.titulo, cidades: r.cidades || '', qtdProdutos: r.qtd_produtos || 0,
  enviadoEm: r.enviado_em, prazo: r.prazo || null, status: r.status, devolvidoEm: r.devolvido_em || null,
  obs: r.obs || '', arquivoNome: r.arquivo_nome || null, temArquivo: !!r.arquivo_b64,
  devolutivaNome: r.devolutiva_nome || null, temDevolutiva: !!r.devolutiva_b64,
  resumo: r.resumo_json ? JSON.parse(r.resumo_json) : null, criadoPor: r.criado_por || null, criadoEm: r.criado_em,
}) : null;

// Conta produtos da planilha enviada (aba Produtos, formato do sistema) — p/ mostrar "50 produtos".
function contarProdutos(b64) {
  try {
    const XLSX = require('xlsx');
    const wb = XLSX.read(Buffer.from(b64, 'base64'), { type: 'buffer' });
    const ws = wb.Sheets['Produtos'] || wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false });
    return Math.max(0, aoa.length - 1); // menos o cabeçalho
  } catch { return 0; }
}

function listar(empresaId) {
  const rows = db.prepare(`SELECT id, titulo, cidades, qtd_produtos, enviado_em, prazo, status, devolvido_em, obs,
    arquivo_nome, arquivo_b64, devolutiva_nome, devolutiva_b64, resumo_json, criado_por, criado_em
    FROM pesquisa_envio WHERE empresa_id=? ORDER BY (status='pesquisando') DESC, enviado_em DESC, id DESC`).all(empresaId);
  const itens = rows.map(linha);
  const resumo = {
    total: itens.length,
    pesquisando: itens.filter(i => i.status === 'pesquisando').length,
    devolvido: itens.filter(i => i.status === 'devolvido').length,
    atrasados: itens.filter(i => i.status === 'pesquisando' && i.prazo && i.prazo < hoje()).length,
  };
  return { itens, resumo };
}

function criar(empresaId, { titulo, cidades = '', enviado_em = '', prazo = '', obs = '', arquivo_nome = '', arquivo_b64 = '', usuario = '' } = {}) {
  const t = String(titulo || '').trim();
  if (!t) throw new Error('Informe um título para o envio.');
  const qtd = arquivo_b64 ? contarProdutos(arquivo_b64) : 0;
  const info = db.prepare(`INSERT INTO pesquisa_envio
    (empresa_id, titulo, cidades, qtd_produtos, enviado_em, prazo, status, obs, arquivo_nome, arquivo_b64, criado_por)
    VALUES (?,?,?,?,?,?,'pesquisando',?,?,?,?)`).run(
    empresaId, t, String(cidades || '').trim(), qtd, (enviado_em || hoje()).slice(0, 10),
    (prazo || '').slice(0, 10) || null, String(obs || '').trim(), String(arquivo_nome || '').trim() || null,
    arquivo_b64 || null, usuario || null);
  return buscar(empresaId, info.lastInsertRowid);
}

function buscar(empresaId, id) {
  return linha(db.prepare(`SELECT * FROM pesquisa_envio WHERE empresa_id=? AND id=?`).get(empresaId, Number(id)));
}

// Sobe a DEVOLUTIVA: roda o cruzamento (Pricemet), guarda o resumo + a devolutiva e marca devolvido.
// Devolve o resultado COMPLETO do cruzamento (p/ a tela já mostrar o alerta).
async function devolver(empresaId, id, { devolutiva_nome = '', devolutiva_b64 = '', devolvido_em = '' } = {}) {
  const atual = db.prepare(`SELECT id FROM pesquisa_envio WHERE empresa_id=? AND id=?`).get(empresaId, Number(id));
  if (!atual) throw new Error('Envio não encontrado.');
  if (!devolutiva_b64) throw new Error('Envie a planilha devolvida pela empresa.');
  const cruz = await cruzar(empresaId, { base64: devolutiva_b64 });
  const resumo = cruz && cruz.resumo ? cruz.resumo : {};
  db.prepare(`UPDATE pesquisa_envio SET status='devolvido', devolvido_em=?, devolutiva_nome=?, devolutiva_b64=?, resumo_json=?
    WHERE empresa_id=? AND id=?`).run((devolvido_em || hoje()).slice(0, 10), String(devolutiva_nome || '').trim() || null,
    devolutiva_b64, JSON.stringify(resumo), empresaId, Number(id));
  const nCorr = salvarCorrecoes(empresaId, id, cruz); // tarefas de correção dos "mais caro" (sem isso, a aba 📋 correções abre vazia)
  return { ok: true, envio: buscar(empresaId, id), cruzamento: cruz, correcoes: nCorr };
}

// Lista as correções, populando-as a partir da devolutiva guardada se ainda não existirem (envios
// antigos, salvos antes de o devolver() gravar as correções). Reroda o cruzamento só quando preciso.
async function correcoesAuto(empresaId, envioId) {
  const atual = correcoes(empresaId, envioId);
  if (atual.resumo.total > 0) return atual;
  const r = db.prepare('SELECT devolutiva_b64 FROM pesquisa_envio WHERE empresa_id=? AND id=?').get(empresaId, Number(envioId));
  if (!r || !r.devolutiva_b64) return atual;
  try { const cruz = await cruzar(empresaId, { base64: r.devolutiva_b64 }); salvarCorrecoes(empresaId, envioId, cruz); } catch (e) { console.error('[correcoesAuto]', e.message); }
  return correcoes(empresaId, envioId);
}

// Cria um registro JÁ DEVOLVIDO direto do RETORNO (quando o Joe sobe a devolutiva na aba Cruzamento
// sem ter registrado o envio antes) — o sistema "entende" que a pesquisa voltou e guarda tudo.
async function criarDoRetorno(empresaId, { titulo = '', cidades = '', devolutiva_nome = '', devolutiva_b64 = '', usuario = '' } = {}) {
  if (!devolutiva_b64) throw new Error('Envie a planilha de retorno.');
  const cruz = await cruzar(empresaId, { base64: devolutiva_b64 });
  const resumo = cruz && cruz.resumo ? cruz.resumo : {};
  const cid = String(cidades || '').trim() || (cruz.cidades || []).join(', ');
  const t = String(titulo || '').trim() || ('Retorno de pesquisa ' + hoje());
  const info = db.prepare(`INSERT INTO pesquisa_envio
    (empresa_id, titulo, cidades, qtd_produtos, enviado_em, status, devolvido_em, devolutiva_nome, devolutiva_b64, resumo_json, criado_por)
    VALUES (?,?,?,?,?,'devolvido',?,?,?,?,?)`).run(
    empresaId, t, cid, resumo.total || 0, hoje(), hoje(),
    String(devolutiva_nome || '').trim() || null, devolutiva_b64, JSON.stringify(resumo), usuario || null);
  const nCorr = salvarCorrecoes(empresaId, info.lastInsertRowid, cruz); // tarefas de correção dos "mais caro"
  return { ok: true, envio: buscar(empresaId, info.lastInsertRowid), cruzamento: cruz, correcoes: nCorr };
}

// Reroda o cruzamento de um envio já devolvido (p/ reabrir o alerta sem subir de novo).
async function recruzar(empresaId, id) {
  const r = db.prepare(`SELECT devolutiva_b64 FROM pesquisa_envio WHERE empresa_id=? AND id=?`).get(empresaId, Number(id));
  if (!r || !r.devolutiva_b64) throw new Error('Esse envio não tem devolutiva guardada.');
  return cruzar(empresaId, { base64: r.devolutiva_b64 });
}

// Reprocessa um envio devolvido: reroda o cruzamento com o parser ATUAL e REGRAVA as correções do zero
// (apaga as antigas). Serve p/ consertar envios salvos antes de uma melhoria no parser — ex.: cidade ou
// nome do concorrente que ficaram vazios porque a devolutiva foi lida por uma versão anterior. ATENÇÃO:
// reseta as marcações de "corrigido" do envio, porque a base estava errada mesmo (o item muda de chave
// quando a cidade passa a vir preenchida). Idempotente: rodar de novo num envio já certo não muda nada.
async function reprocessar(empresaId, id) {
  const r = db.prepare(`SELECT devolutiva_b64 FROM pesquisa_envio WHERE empresa_id=? AND id=?`).get(empresaId, Number(id));
  if (!r || !r.devolutiva_b64) throw new Error('Esse envio não tem devolutiva guardada.');
  const cruz = await cruzar(empresaId, { base64: r.devolutiva_b64 });
  const resumo = cruz && cruz.resumo ? cruz.resumo : {};
  db.transaction(() => {
    db.prepare('DELETE FROM pesquisa_correcao WHERE empresa_id=? AND envio_id=?').run(empresaId, Number(id));
    db.prepare('UPDATE pesquisa_envio SET resumo_json=? WHERE empresa_id=? AND id=?').run(JSON.stringify(resumo), empresaId, Number(id));
  })();
  const nCorr = salvarCorrecoes(empresaId, id, cruz); // transação própria — fora do tx acima (better-sqlite3 não aninha)
  return { ok: true, envio: buscar(empresaId, id), cruzamento: cruz, correcoes: nCorr, resumo };
}

function setStatus(empresaId, id, status) {
  if (!['pesquisando', 'devolvido', 'cancelado'].includes(status)) throw new Error('Status inválido.');
  db.prepare(`UPDATE pesquisa_envio SET status=? WHERE empresa_id=? AND id=?`).run(status, empresaId, Number(id));
  return buscar(empresaId, id);
}

function excluir(empresaId, id) {
  db.prepare(`DELETE FROM pesquisa_envio WHERE empresa_id=? AND id=?`).run(empresaId, Number(id));
  return { ok: true };
}

// Bytes de um arquivo guardado (qual = 'enviado' | 'devolutiva') p/ re-baixar.
function arquivo(empresaId, id, qual) {
  const r = db.prepare(`SELECT arquivo_nome, arquivo_b64, devolutiva_nome, devolutiva_b64 FROM pesquisa_envio WHERE empresa_id=? AND id=?`).get(empresaId, Number(id));
  if (!r) throw new Error('Envio não encontrado.');
  const dev = qual === 'devolutiva';
  const b64 = dev ? r.devolutiva_b64 : r.arquivo_b64;
  if (!b64) throw new Error('Arquivo não guardado.');
  return { nome: (dev ? r.devolutiva_nome : r.arquivo_nome) || (dev ? 'devolutiva.xlsx' : 'enviado.xlsx'), b64 };
}

module.exports = { listar, criar, buscar, devolver, criarDoRetorno, recruzar, reprocessar, setStatus, excluir, arquivo, correcoes, correcoesAuto, marcarCorrecao, atualizarCorrecoesErp };

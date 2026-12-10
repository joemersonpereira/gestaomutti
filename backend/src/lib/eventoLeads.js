// eventoLeads.js — Captação de leads em eventos (crediário). Fila simples: cria, lista, filtra,
// muda status (novo→contato→fechado/descartado) e exporta. SQLite do app. Joe 2026-11-23.
const db = require('../db/connection');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

const soDig = s => String(s == null ? '' : s).replace(/\D/g, '');
const STATUS = ['novo', 'contato', 'ficha', 'fechado', 'descartado'];
const agora = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const novoToken = () => crypto.randomBytes(18).toString('base64url');

const linha = r => r ? ({
  id: r.id, evento: r.evento || '', nome: r.nome, cpf: r.cpf || '', telefone: r.telefone || '', email: r.email || '',
  servico: r.servico || 'crediario', obs: r.obs || '', status: r.status, token: r.token || null,
  temFicha: !!r.ficha_em, fichaEm: r.ficha_em || null,
  qtdDocs: Number(db.prepare('SELECT count(*) n FROM evento_lead_doc WHERE lead_id=?').get(r.id).n) || 0,
  criadoPor: r.criado_por || null, criadoEm: r.criado_em, contatadoPor: r.contatado_por || null, contatadoEm: r.contatado_em || null,
}) : null;

function listar(empresaId, { evento = '', status = '', busca = '' } = {}) {
  const cond = ['empresa_id=?']; const p = [empresaId];
  if (evento) { cond.push('evento=?'); p.push(evento); }
  if (status && STATUS.includes(status)) { cond.push('status=?'); p.push(status); }
  if (busca) { const b = '%' + String(busca).trim().toLowerCase() + '%'; const d = soDig(busca); cond.push('(lower(nome) LIKE ? OR cpf LIKE ? OR telefone LIKE ? OR lower(email) LIKE ?)'); p.push(b, '%' + d + '%', '%' + d + '%', b); }
  const rows = db.prepare(`SELECT * FROM evento_lead WHERE ${cond.join(' AND ')} ORDER BY (status='novo') DESC, id DESC`).all(...p);
  const itens = rows.map(linha);
  const resumo = {
    total: itens.length,
    novo: itens.filter(i => i.status === 'novo').length,
    contato: itens.filter(i => i.status === 'contato').length,
    ficha: itens.filter(i => i.temFicha).length,
    fechado: itens.filter(i => i.status === 'fechado').length,
    descartado: itens.filter(i => i.status === 'descartado').length,
  };
  return { itens, resumo };
}

function buscar(empresaId, id) { return linha(db.prepare('SELECT * FROM evento_lead WHERE empresa_id=? AND id=?').get(empresaId, Number(id))); }

function criar(empresaId, { evento = '', nome = '', cpf = '', telefone = '', email = '', servico = 'crediario', obs = '', usuario = '' } = {}) {
  const n = String(nome || '').trim();
  if (!n) throw new Error('Informe o nome.');
  const cpfD = soDig(cpf), telD = soDig(telefone), em = String(email || '').trim();
  if (!cpfD && !telD && !em) throw new Error('Informe ao menos um contato (telefone, CPF ou e-mail).');
  if (cpfD && cpfD.length !== 11) throw new Error('CPF deve ter 11 dígitos.');
  const info = db.prepare(`INSERT INTO evento_lead (empresa_id, evento, nome, cpf, telefone, email, servico, obs, status, token, criado_por)
    VALUES (?,?,?,?,?,?,?,?,'novo',?,?)`).run(empresaId, String(evento || '').trim(), n, cpfD || null, telD || null, em || null,
    String(servico || 'crediario').trim() || 'crediario', String(obs || '').trim() || null, novoToken(), usuario || null);
  return buscar(empresaId, info.lastInsertRowid);
}

function atualizar(empresaId, id, { evento, nome, cpf, telefone, email, obs } = {}) {
  const atual = db.prepare('SELECT * FROM evento_lead WHERE empresa_id=? AND id=?').get(empresaId, Number(id));
  if (!atual) throw new Error('Lead não encontrado.');
  const n = nome != null ? String(nome).trim() : atual.nome;
  if (!n) throw new Error('Informe o nome.');
  const cpfD = cpf != null ? soDig(cpf) : atual.cpf;
  if (cpfD && cpfD.length !== 11) throw new Error('CPF deve ter 11 dígitos.');
  db.prepare(`UPDATE evento_lead SET evento=?, nome=?, cpf=?, telefone=?, email=?, obs=? WHERE empresa_id=? AND id=?`).run(
    evento != null ? String(evento).trim() : atual.evento, n, cpfD || null,
    telefone != null ? (soDig(telefone) || null) : atual.telefone,
    email != null ? (String(email).trim() || null) : atual.email,
    obs != null ? (String(obs).trim() || null) : atual.obs, empresaId, Number(id));
  return buscar(empresaId, id);
}

function setStatus(empresaId, id, status, usuario = '') {
  if (!STATUS.includes(status)) throw new Error('Status inválido.');
  const marcaContato = (status === 'contato' || status === 'fechado');
  db.prepare(`UPDATE evento_lead SET status=?, contatado_por=COALESCE(?,contatado_por), contatado_em=COALESCE(?,contatado_em) WHERE empresa_id=? AND id=?`)
    .run(status, marcaContato ? (usuario || null) : null, marcaContato ? agora() : null, empresaId, Number(id));
  return buscar(empresaId, id);
}

function excluir(empresaId, id) { db.prepare('DELETE FROM evento_lead WHERE empresa_id=? AND id=?').run(empresaId, Number(id)); return { ok: true }; }

function eventos(empresaId) {
  return db.prepare(`SELECT evento, count(*) n FROM evento_lead WHERE empresa_id=? AND evento IS NOT NULL AND evento<>'' GROUP BY evento ORDER BY max(id) DESC`).all(empresaId).map(r => ({ evento: r.evento, n: r.n }));
}

// CSV (pt-BR, ;) dos leads filtrados — p/ a equipe trabalhar a lista fora do sistema.
function csv(empresaId, filtros) {
  const stLabel = { novo: 'Novo', contato: 'Em contato', fechado: 'Fechado', descartado: 'Descartado' };
  const fmtCpf = c => c && c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : (c || '');
  const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const head = ['Evento', 'Nome', 'CPF', 'Telefone', 'E-mail', 'Serviço', 'Status', 'Observação', 'Captado em', 'Contatado em'];
  const { itens } = listar(empresaId, filtros || {});
  const linhas = itens.map(i => [i.evento, i.nome, fmtCpf(i.cpf), i.telefone, i.email, i.servico, stLabel[i.status] || i.status, i.obs, i.criadoEm, i.contatadoEm || ''].map(esc).join(';'));
  return '﻿' + [head.map(esc).join(';'), ...linhas].join('\r\n');
}

// ── Portal público (o lead preenche a ficha do crediário e anexa documentos pelo link/token) ──
function publico(token) {
  const r = db.prepare('SELECT nome, evento, servico, ficha_em FROM evento_lead WHERE token=?').get(String(token || ''));
  if (!r) return null;
  return { nome: r.nome, evento: r.evento || '', servico: r.servico || 'crediario', jaEnviado: !!r.ficha_em };
}

function salvarFicha(token, { ficha = {}, documentos = [] } = {}) {
  const r = db.prepare('SELECT id, empresa_id, status FROM evento_lead WHERE token=?').get(String(token || ''));
  if (!r) throw new Error('Link inválido.');
  const f = ficha || {};
  const nome = String(f.nome || '').trim();
  if (!nome) throw new Error('Informe seu nome completo.');
  const cpfD = soDig(f.cpf);
  if (cpfD && cpfD.length !== 11) throw new Error('CPF deve ter 11 dígitos.');
  const docs = Array.isArray(documentos) ? documentos.slice(0, 12) : [];
  const tx = db.transaction(() => {
    const novoStatus = (r.status === 'novo' || r.status === 'contato') ? 'ficha' : r.status;
    db.prepare(`UPDATE evento_lead SET nome=?, cpf=COALESCE(?,cpf), telefone=COALESCE(?,telefone), email=COALESCE(?,email),
        ficha_json=?, ficha_em=?, status=? WHERE id=?`)
      .run(nome, cpfD || null, soDig(f.telefone) || null, (String(f.email || '').trim() || null),
        JSON.stringify(f).slice(0, 2_000_000), agora(), novoStatus, r.id);
    db.prepare('DELETE FROM evento_lead_doc WHERE lead_id=?').run(r.id);
    const ins = db.prepare(`INSERT INTO evento_lead_doc (id, lead_id, empresa_id, tipo, nome, mime, dados, criado_em) VALUES (?,?,?,?,?,?,?,datetime('now'))`);
    docs.forEach(d => { if (d && d.dados) ins.run(uuidv4(), r.id, r.empresa_id, String(d.tipo || '').slice(0, 60) || null, String(d.nome || 'documento').slice(0, 160), String(d.mime || '').slice(0, 80), String(d.dados).slice(0, 8_000_000)); });
  });
  tx();
  return { ok: true, mensagem: 'Cadastro enviado! Em breve entraremos em contato. 💚' };
}

// Detalhe p/ a gestão: lead + ficha preenchida + lista de documentos (sem os bytes).
function detalhe(empresaId, id) {
  const r = db.prepare('SELECT * FROM evento_lead WHERE empresa_id=? AND id=?').get(empresaId, Number(id));
  if (!r) throw new Error('Lead não encontrado.');
  let ficha = null; try { ficha = r.ficha_json ? JSON.parse(r.ficha_json) : null; } catch { ficha = null; }
  const docs = db.prepare('SELECT id, tipo, nome, mime FROM evento_lead_doc WHERE lead_id=? ORDER BY criado_em').all(r.id);
  return { ...linha(r), ficha, documentos: docs };
}

// Bytes de um documento anexado (p/ download pela gestão).
function doc(empresaId, leadId, docId) {
  const r = db.prepare('SELECT id FROM evento_lead WHERE empresa_id=? AND id=?').get(empresaId, Number(leadId));
  if (!r) throw new Error('Não encontrado.');
  const d = db.prepare('SELECT nome, mime, dados FROM evento_lead_doc WHERE id=? AND lead_id=?').get(String(docId), Number(leadId));
  if (!d || !d.dados) throw new Error('Documento não encontrado.');
  return d;
}

// ── Link de captação PÚBLICO (sem login) por evento ──
function linkCaptacao(empresaId, { evento = '', assunto = '', usuario = '' } = {}) {
  const ev = String(evento || '').trim();
  if (!ev) throw new Error('Informe o nome do evento.');
  const asn = String(assunto || '').trim() || null; // assunto/título que a pessoa vê na página pública (opcional)
  const ja = db.prepare('SELECT * FROM evento_captacao WHERE empresa_id=? AND evento=? AND ativo=1').get(empresaId, ev);
  if (ja) { // link já existe: atualiza o assunto se veio um novo (permite corrigir o título sem recriar o link)
    if (asn !== null && asn !== (ja.assunto || null)) db.prepare('UPDATE evento_captacao SET assunto=? WHERE id=?').run(asn, ja.id);
    return linkRow(db.prepare('SELECT * FROM evento_captacao WHERE id=?').get(ja.id));
  }
  const token = novoToken();
  const info = db.prepare(`INSERT INTO evento_captacao (empresa_id, evento, assunto, token, criado_por) VALUES (?,?,?,?,?)`).run(empresaId, ev, asn, token, usuario || null);
  return linkRow(db.prepare('SELECT * FROM evento_captacao WHERE id=?').get(info.lastInsertRowid));
}
const linkRow = r => r ? ({ id: r.id, evento: r.evento, assunto: r.assunto || '', token: r.token, ativo: !!r.ativo, total: r.total || 0, criadoEm: r.criado_em }) : null;
function listarLinks(empresaId) { return db.prepare('SELECT * FROM evento_captacao WHERE empresa_id=? ORDER BY ativo DESC, id DESC').all(empresaId).map(linkRow); }
function desativarLink(empresaId, id) { db.prepare('UPDATE evento_captacao SET ativo=0 WHERE empresa_id=? AND id=?').run(empresaId, Number(id)); return { ok: true }; }

function captacaoInfo(token) {
  const r = db.prepare('SELECT evento, assunto, ativo FROM evento_captacao WHERE token=?').get(String(token || ''));
  if (!r) return null;
  return { evento: r.evento, assunto: r.assunto || '', ativo: !!r.ativo };
}

// Cria um lead a partir do link público (balcão do evento). Sem auth: valida só o token ativo.
function captarPublico(token, { nome = '', cpf = '', telefone = '', email = '', obs = '' } = {}) {
  const r = db.prepare('SELECT * FROM evento_captacao WHERE token=?').get(String(token || ''));
  if (!r) throw new Error('Link inválido.');
  if (!r.ativo) throw new Error('Este link de captação foi encerrado.');
  const lead = criar(r.empresa_id, { evento: r.evento, nome, cpf, telefone, email, obs, usuario: 'captação (link)' });
  db.prepare('UPDATE evento_captacao SET total=total+1 WHERE id=?').run(r.id);
  return { ok: true, nome: lead.nome };
}

module.exports = { listar, buscar, criar, atualizar, setStatus, excluir, eventos, csv, publico, salvarFicha, detalhe, doc, linkCaptacao, listarLinks, desativarLink, captacaoInfo, captarPublico };

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner, { bannerBtn } from '../components/Banner';
import { useOrdenavel, ThOrd } from '../components/Ordenavel';
import { MetasCards } from './Tesouraria';
import SetorObservacoes from '../components/SetorObservacoes';

const brl = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dBR = d => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '';
function useWide(min = 1120) {
  const [w, setW] = useState(typeof window !== 'undefined' ? window.innerWidth >= min : true);
  useEffect(() => { const f = () => setW(window.innerWidth >= min); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, [min]);
  return w;
}
const COLS = [
  { id: 'rascunho', nome: '🧲 Prospecção', cor: '#6D4AA8' },
  { id: 'negociacao', nome: 'Negociação', cor: '#D6409F' },
  { id: 'confirmado', nome: 'Confirmado', cor: '#2E5C9E' },
  { id: 'briefing', nome: 'Briefing / material', cor: '#B45309' },
  { id: 'aguardando', nome: 'Aguardando aceite do fornecedor', cor: '#8A6D3B' },
  { id: 'vigente', nome: 'Em veiculação', cor: '#1E874B' },
  { id: 'comprovacao', nome: 'Comprovação', cor: '#2E5C9E' },
  { id: 'encerrado', nome: 'Encerrado', cor: '#555' },
];
// status legados/entrada do portal → coluna do Kanban (pedido do portal cai em Negociação)
const COL_DE = { pedido: 'negociacao', vendido: 'confirmado', concluido: 'aguardando' };
const colDe = st => COL_DE[st] || (COLS.some(c => c.id === st) ? st : 'rascunho');
// motivos padrão de perda (p/ selecionar e depois filtrar); "Outro" abre texto livre
const MOTIVOS_PERDA = ['Produto sem demanda', 'Sem verba do fornecedor', 'Fornecedor desistiu', 'Fora de época / sazonalidade', 'Preço não fechou', 'Espaço indisponível', 'Sem retorno do fornecedor', 'Outro'];
// "próximo a vencer": em veiculação e faltando ≤ 15 dias p/ o fim
function proxVencer(v) {
  if (colDe(v.status) !== 'vigente' || !v.vigencia_fim) return false;
  const dias = Math.ceil((new Date(v.vigencia_fim) - new Date()) / 864e5);
  return dias >= 0 && dias <= 15;
}

// Busca de NF do fornecedor no Alpha (para a bonificação)
function BuscaNota({ API, fornecedorId, onPick }) {
  const [q, setQ] = useState(''); const [itens, setItens] = useState([]);
  const buscar = v => { setQ(v); if (fornecedorId && v.length >= 1) API.get('/trademkt/erp/notas', { params: { fornecedor_id: fornecedorId, q: v } }).then(r => setItens(r.data.notas || [])).catch(() => setItens([])); else setItens([]); };
  return <div style={{ position: 'relative' }}>
    <input value={q} onChange={e => buscar(e.target.value)} placeholder={fornecedorId ? 'nº da NF…' : 'vincule o fornecedor'} disabled={!fornecedorId} style={{ ...s.inp, width: '100%' }} />
    {itens.length > 0 && <div style={{ position: 'absolute', zIndex: 9, background: '#fff', border: '1px solid #eee', borderRadius: 8, maxHeight: 160, overflowY: 'auto', width: '100%', boxShadow: '0 6px 18px rgba(0,0,0,.12)' }}>{itens.map(n => <div key={n.id} onMouseDown={() => { onPick(n); setQ(''); setItens([]); }} style={{ padding: '6px 10px', fontSize: 12, cursor: 'pointer', borderBottom: '1px solid #f5f5f5' }}>NF {n.numero} · {dBR(n.data)}</div>)}</div>}
  </div>;
}
// Busca de escopo do Alpha (produto/fornecedor/laboratório/classificação/caderno/pessoa/grupos)
function EscopoBusca({ API, tipo, onPick }) {
  const [q, setQ] = useState(''); const [itens, setItens] = useState([]);
  const buscar = v => { setQ(v); API.get('/trademkt/erp/escopo', { params: { tipo, q: v } }).then(r => setItens(r.data.itens || [])).catch(() => setItens([])); };
  return <div style={{ position: 'relative' }}>
    <input value={q} onChange={e => buscar(e.target.value)} placeholder={`buscar ${tipo}…`} style={{ ...s.inp, width: '100%' }} />
    {itens.length > 0 && <div style={{ position: 'absolute', zIndex: 9, background: '#fff', border: '1px solid #eee', borderRadius: 8, maxHeight: 170, overflowY: 'auto', width: '100%', boxShadow: '0 6px 18px rgba(0,0,0,.12)' }}>{itens.map(x => <div key={x.id + (x.ean || '')} onMouseDown={() => { onPick(x); setQ(''); setItens([]); }} style={{ padding: '6px 10px', fontSize: 12, cursor: 'pointer', borderBottom: '1px solid #f5f5f5' }}>{x.nome}{x.ean ? ` · ${x.ean}` : ''}</div>)}</div>}
  </div>;
}
// Busca genérica no ERP (fornecedor/produto).
function BuscaERP({ API, rota, campo, onPick, placeholder }) {
  const [q, setQ] = useState(''); const [itens, setItens] = useState([]);
  const buscar = v => { setQ(v); if (v.length >= 2) API.get(rota, { params: { q: v } }).then(r => setItens(r.data[campo] || [])).catch(() => setItens([])); else setItens([]); };
  return (
    <div style={{ position: 'relative' }}>
      <input value={q} onChange={e => buscar(e.target.value)} placeholder={placeholder} style={{ ...s.inp, width: '100%' }} />
      {q.length >= 2 && itens.length > 0 && <div style={{ position: 'absolute', zIndex: 6, background: '#fff', border: '1px solid #eee', borderRadius: 8, maxHeight: 170, overflowY: 'auto', width: '100%', boxShadow: '0 6px 18px rgba(0,0,0,.12)' }}>{itens.map(it => <div key={it.id + (it.ean || '')} onMouseDown={() => { onPick(it); setQ(''); setItens([]); }} style={{ padding: '7px 10px', fontSize: 12.5, cursor: 'pointer', borderBottom: '1px solid #f5f5f5' }}>{it.nome}{it.ean ? <span style={{ color: '#999' }}> · {it.ean}</span> : ''}</div>)}</div>}
    </div>
  );
}

export default function TradeMarketing() {
  const { API, usuario } = useAuth();
  const gestao = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Controladoria', 'Comprador Beleza', 'Comprador Bem-estar', 'Marketing'].includes(usuario.funcao);
  const [aba, setAba] = useState('vendas');
  const [modelo, setModelo] = useState(false);
  const [lateral, setLateral] = useState(true);
  const wide = useWide(1120);
  const shift = lateral && wide ? 320 : 0;
  return (
    <div style={{ ...s.wrap, paddingRight: shift, transition: 'padding-right .18s' }}>
      <Banner emoji="📣" titulo="Retail & Ads" cor="roxo" sub="Aluguel de espaços da loja (pontos extras, ilhas, gôndolas) para fornecedores — contrato, financeiro e sell-out no ERP.">
        {gestao && <button onClick={() => setModelo(true)} style={bannerBtn}>📄 Modelo de contrato</button>}
      </Banner>
      <div style={{ display: 'flex', gap: 6, margin: '12px 0 16px', flexWrap: 'wrap', padding: 6, background: '#fff', border: '1px solid #ecefee', borderRadius: 14, boxShadow: '0 1px 3px rgba(16,40,45,.05)' }}>
        {[['dashboard', '📊 Dashboard'], ['portal', '🌐 Portal do fornecedor'], ['vendas', '🗂️ Negociações'], ['meusetor', '📈 Meu Setor'], ['metas', '🎯 Metas'], ['leads', '📇 Leads (fornecedores)'], ['cobranca', '💰 Cobrança'], ['porloja', '🏬 Espaços por loja'], ['capacidade', '🧮 Capacidade'], ['espacos', '🗂️ Áreas & Espaços'], ['associacoes', '🤝 Associações'], ['grupos', '🏢 Grupos econômicos']].map(([v, l]) =>
          <button key={v} onClick={() => setAba(v)} style={{ ...s.chip, border: 'none', ...(aba === v ? s.chipOn : { background: 'transparent', color: '#51607a' }) }}>{l}</button>)}
      </div>
      <PainelMeta API={API} aba={aba} onNav={setAba} aberto={lateral} setAberto={setLateral} />
      {modelo && <ModeloContrato API={API} onClose={() => setModelo(false)} />}
      {aba === 'portal' && <Portal API={API} gestao={gestao} />}
      {aba === 'cobranca' && <Cobranca API={API} gestao={gestao} />}
      {aba === 'dashboard' && <Dashboard API={API} onAba={setAba} />}
      {aba === 'vendas' && <Vendas API={API} gestao={gestao} />}
      {aba === 'meusetor' && <MeuSetorRetail API={API} />}
      {aba === 'metas' && <PremiacaoVendedor API={API} gestao={gestao} />}
      {aba === 'leads' && <LeadsFornecedor API={API} gestao={gestao} onFunil={() => setAba('vendas')} />}
      {aba === 'porloja' && <EspacoLoja API={API} gestao={gestao} />}
      {aba === 'capacidade' && <Capacidade API={API} />}
      {aba === 'espacos' && <Espacos API={API} gestao={gestao} />}
      {aba === 'associacoes' && <Associacoes API={API} gestao={gestao} />}
      {aba === 'grupos' && <GruposEconomicos API={API} gestao={gestao} />}
    </div>
  );
}

// ══════ MEU SETOR (Retail) ══════ metas do trade do usuário em pilares (mesmo painel da Tesouraria) + observações
function MeuSetorRetail({ API }) {
  return (
    <div>
      <MetasCards API={API} endpoint="/trademkt/meu-setor" />
      <div style={{ fontSize: 12.5, color: '#64748b', background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 12px', marginTop: 10 }}>💡 Suas metas de <b>trade</b> do mês, agrupadas em pilares. Clique num pilar pra ver os indicadores e num card pra entender o que compõe.</div>
      <SetorObservacoes API={API} base="/trademkt/observacoes" />
    </div>
  );
}

// ══════ PORTAL DO FORNECEDOR (gestão) ══════
function Portal({ API, gestao }) {
  const [sub, setSub] = useState('planos');
  return (
    <div>
      <div style={{ ...s.card, background: '#F7FAFF', border: '1px solid #E3ECF7', fontSize: 12.5, color: '#334', marginBottom: 12 }}>
        📥 Os <b>pedidos do fornecedor</b> agora entram direto no Kanban da aba <b>🗂️ Negociações</b> (coluna <b>Negociação</b>, com a etiqueta 🌐 portal). Abra o card para ver tudo: espaços, material/arte, briefing, contrato, financeiro e comprovação.
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['editor', '🖼️ Editor visual'], ['planos', '📦 Planos comerciais'], ['calendario', '🗓️ Calendário geral'], ['acesso', '🔑 Liberados & Interessados']].map(([k, l]) =>
          <button key={k} onClick={() => setSub(k)} style={{ ...s.chip, ...(sub === k ? s.chipOn : {}) }}>{l}</button>)}
      </div>
      {sub === 'editor' && <EditorVisual API={API} />}
      {sub === 'planos' && <PortalPlanos API={API} gestao={gestao} />}
      {sub === 'calendario' && <PortalCalendario API={API} gestao={gestao} />}
      {sub === 'acesso' && <PortalAcesso API={API} gestao={gestao} />}
    </div>
  );
}

// ══════ EDITOR VISUAL (WYSIWYG) — embute o mock REAL do portal (iframe ?edit=1) e, ao clicar
// num espaço, abre o cadastro já com a área certa. Salvou → o mock recarrega. ══════
const ED_LABEL = {
  ecommerce: { Topo: 'Faixa do topo', Home: 'Banner da Home', Categoria: 'Banner de categoria', Vitrine: 'Card do carrossel', Busca: 'Banner da busca', Depto: 'Ícone de departamento' },
};
const ED_TAM = { Topo: 'ex.: 1200×120 px', Home: 'ex.: 1080×720 px', Categoria: 'ex.: 1080×300 px', Vitrine: 'ex.: 600×600 px', Busca: 'ex.: 970×250 px', Depto: 'ex.: ícone 200×200 px' };
const ED_SURFACES = [['ecommerce', '🛒 E-commerce'], ['encarte', '📰 Tabloide'], ['social', '📱 Redes']];
function EditorVisual({ API }) {
  const [token, setToken] = useState(null);
  const [surface, setSurface] = useState('ecommerce');
  const [edit, setEdit] = useState(null);
  const [frameKey, setFrameKey] = useState(0);
  useEffect(() => { API.get('/trademkt/portal/preview-token').then(r => setToken(r.data.token)).catch(() => setToken('')); }, [API]);
  useEffect(() => {
    const onMsg = e => { const d = e.data; if (d && d.tmkt === 'edit') setEdit({ segmento: d.segmento, area: d.area, espacoId: d.espacoId || null }); };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  const anchor = { ecommerce: 'ecommerce', encarte: 'encarte', social: 'redes' }[surface];
  const src = token ? `/trade.html?acesso=${encodeURIComponent(token)}&edit=1#${anchor}` : null;
  const nome = surface === 'encarte' ? 'tabloide' : surface === 'social' ? 'grade de redes' : 'vitrine do e-commerce';
  return (
    <div>
      <div style={{ ...s.card, background: '#EFF6FF', border: '1px solid #DBEAFE', fontSize: 12.5, color: '#1e3a5f' }}>
        🖼️ <b>Editor visual.</b> Abaixo é a <b>{nome} REAL</b> como o fornecedor vê. Clique num espaço para <b>criar</b> ou <b>editar</b> — preço, vagas e tamanho. Ao salvar, atualiza na hora. <span style={{ color: '#64748b' }}>Redes entra na próxima fase.</span>
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {ED_SURFACES.map(([k, l]) => <button key={k} onClick={() => setSurface(k)} style={{ ...s.chip, ...(surface === k ? s.chipOn : {}) }}>{l}</button>)}
      </div>
      {src
        ? <iframe key={frameKey} title="Editor visual do portal" src={src} style={{ width: '100%', height: '74vh', border: '1px solid #e5e7eb', borderRadius: 12, background: '#fff' }} />
        : <div style={s.card}>Carregando a prévia…</div>}
      {edit && <EditorEspacoModal API={API} ed={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setFrameKey(k => k + 1); }} />}
    </div>
  );
}
function EditorEspacoModal({ API, ed, onClose, onSaved }) {
  const [f, setF] = useState(null);
  const [salv, setSalv] = useState(false);
  const ehEncarte = ed.segmento === 'encarte';
  const ehSocial = ed.segmento === 'social';
  const nomeLivre = ehEncarte || ehSocial; // o usuário nomeia a posição/formato
  const lbl = ehEncarte ? ('Tabloide · ' + ed.area) : ehSocial ? ('Redes · ' + ed.area) : ((ED_LABEL[ed.segmento] || {})[ed.area] || ed.area);
  const nomeDefault = nomeLivre ? '' : lbl;
  const tamPH = ehEncarte ? 'ex.: 1/4 de página · 1 página' : ehSocial ? 'ex.: 1080×1350 (4:5) ou 1080×1920 (9:16)' : (ED_TAM[ed.area] || 'ex.: 1080×720 px');
  useEffect(() => {
    let live = true;
    if (ed.espacoId) {
      API.get('/trademkt/portal/posicoes').then(r => { if (!live) return; const p = (r.data.posicoes || []).find(x => x.id === ed.espacoId) || {}; setF({ espaco: p.espaco || nomeDefault, tamanho: p.tamanho || '', preco_unit: p.preco_unit != null ? p.preco_unit : '', quantidade: p.quantidade || 1 }); }).catch(() => { if (live) setF({ espaco: nomeDefault, tamanho: '', preco_unit: '', quantidade: 1 }); });
    } else setF({ espaco: nomeDefault, tamanho: '', preco_unit: '', quantidade: 1 });
    return () => { live = false; };
  }, [ed]); // eslint-disable-line
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));
  const salvar = () => {
    if (!f.espaco.trim()) { alert('Dê um nome ao espaço.'); return; }
    setSalv(true);
    const body = { espaco: f.espaco.trim(), tamanho: f.tamanho, preco_unit: Number(f.preco_unit) || 0, quantidade: Math.max(1, Number(f.quantidade) || 1) };
    const req = ed.espacoId
      ? API.patch(`/trademkt/portal/espaco/${ed.espacoId}`, body)
      : API.post('/trademkt/portal/espaco', { ...body, segmento: ed.segmento, area: ed.area });
    req.then(onSaved).catch(e => { alert(e.response?.data?.erro || 'Erro ao salvar.'); setSalv(false); });
  };
  const excluir = () => { if (!window.confirm('Remover este espaço da vitrine?')) return; setSalv(true); API.delete(`/trademkt/portal/espaco/${ed.espacoId}`).then(onSaved).catch(e => { alert(e.response?.data?.erro || 'Erro ao remover.'); setSalv(false); }); };
  if (!f) return null;
  return (
    <div style={s.overlay} onClick={onClose}>
      <div style={{ ...s.modal, maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>{ed.espacoId ? '✎ Editar espaço' : '➕ Criar espaço'} · {lbl}</div>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>{ehEncarte ? 'Tabloide · página' : ehSocial ? 'Redes · plataforma' : 'E-commerce · área'} <b>{ed.area}</b></div>
        <label style={s.lbl}>Nome do espaço{ehEncarte ? <span style={{ fontWeight: 400, color: '#94a3b8' }}> (ex.: Faixa de Marca, Produto em Oferta)</span> : ehSocial ? <span style={{ fontWeight: 400, color: '#94a3b8' }}> (ex.: Feed, Reels, Stories, Grupo VIP)</span> : ''}<input value={f.espaco} onChange={e => set('espaco', e.target.value)} placeholder={ehEncarte ? 'ex.: Faixa de Marca' : ehSocial ? 'ex.: Reels' : ''} style={s.inp} /></label>
        <label style={s.lbl}>Tamanho / especificação da arte <span style={{ fontWeight: 400, color: '#94a3b8' }}>(o que o fornecedor entrega)</span><input value={f.tamanho} onChange={e => set('tamanho', e.target.value)} placeholder={tamPH} style={s.inp} /></label>
        <div style={{ display: 'flex', gap: 10 }}>
          <label style={{ ...s.lbl, flex: 1 }}>Preço (R$/mês)<input type="number" value={f.preco_unit} onChange={e => set('preco_unit', e.target.value)} placeholder="0,00" style={s.inp} /></label>
          <label style={{ ...s.lbl, flex: 1 }}>Nº de vagas<input type="number" min="1" value={f.quantidade} onChange={e => set('quantidade', e.target.value)} style={s.inp} /></label>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', marginTop: 14 }}>
          <div>{ed.espacoId && <button onClick={excluir} disabled={salv} style={{ ...s.btnMini, borderColor: '#C0392B', color: '#C0392B' }}>🗑 remover</button>}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={onClose} style={s.btnMini}>cancelar</button>
            <button onClick={salvar} disabled={salv} style={{ ...s.btn, opacity: salv ? 0.5 : 1 }}>{salv ? 'salvando…' : 'Salvar'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
const ARTE_BADGE = { pendente: { t: '⏳ aguardando material', c: '#8A6D3B', b: '#FBF0DA' }, enviada: { t: '📎 material p/ aprovar', c: '#2E5C9E', b: '#E7F0FB' }, aprovada: { t: '✅ arte aprovada', c: '#1E874B', b: '#E6F4EC' }, reprovada: { t: '✖ reprovada', c: '#B91C1C', b: '#FBEAEA' } };
const CRIA_ROT = { anexo: 'arte/spot anexado', texto: 'texto p/ leitura ao vivo', producao: 'produção pela Mutti' };
// preview da arte de um item (baixa com auth e mostra miniatura)
function ArtePreview({ API, iid }) {
  const [u, setU] = useState(null);
  useEffect(() => { let live = true; API.get(`/trademkt/portal/item/${iid}/arte`, { responseType: 'blob' }).then(r => { if (live) setU(URL.createObjectURL(r.data)); }).catch(() => { }); return () => { live = false; }; }, [API, iid]);
  if (!u) return null;
  return <a href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt="arte" style={{ maxHeight: 64, maxWidth: 120, borderRadius: 8, border: '1px solid #eee', verticalAlign: 'middle' }} /></a>;
}

// anexo que respeita auth (gestão baixa como blob; portal usa URL pública direta)
function Anexo({ API, direct, url, mime, nome }) {
  const [src, setSrc] = useState(direct ? url : null);
  useEffect(() => { if (direct) return; let live = true; API.get(url, { responseType: 'blob' }).then(r => { if (live) setSrc(URL.createObjectURL(r.data)); }).catch(() => { }); return () => { live = false; }; }, [API, direct, url]);
  const img = /^image\//.test(mime || '');
  if (!src) return <span style={{ fontSize: 11, color: '#aaa' }}>…</span>;
  return img ? <a href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt="anexo" style={{ maxHeight: 120, borderRadius: 8, marginTop: 4, border: '1px solid #eee' }} /></a>
    : <a href={src} target="_blank" rel="noopener noreferrer" download={nome || undefined} style={{ fontSize: 12, color: '#2563eb' }}>📎 {nome || 'anexo'}</a>;
}
// briefing da negociação: chat (observações) + anexos + comprovação (gestão anexa fotos)
function BriefingThread({ API, listUrl, postUrl, anexoUrl, podeComprovar }) {
  const [msgs, setMsgs] = useState(null); const [txt, setTxt] = useState(''); const [file, setFile] = useState(null); const [tipo, setTipo] = useState('msg');
  const carregar = useCallback(() => API.get(listUrl).then(r => setMsgs(r.data.mensagens)).catch(() => setMsgs([])), [API, listUrl]);
  useEffect(() => { carregar(); }, [carregar]);
  const enviar = () => {
    if (!txt.trim() && !file) return;
    const base = { texto: txt || undefined, tipo };
    const send = b => API.post(postUrl, b).then(() => { setTxt(''); setFile(null); setTipo('msg'); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro.'));
    if (file) { const r = new FileReader(); r.onload = () => send({ ...base, anexo: r.result, mime: file.type, nome: file.name }); r.readAsDataURL(file); } else send(base);
  };
  if (!msgs) return <div style={{ fontSize: 12, color: '#999' }}>Carregando briefing…</div>;
  return <div>
    <div style={{ display: 'grid', gap: 8, maxHeight: 320, overflowY: 'auto', padding: '4px 0' }}>
      {msgs.map(m => { const gest = m.autor === 'gestao';
        return <div key={m.id} style={{ justifySelf: gest ? 'start' : 'end', background: m.tipo === 'comprovacao' ? '#E6F4EC' : (gest ? '#F3F7F4' : '#EFF6FF'), borderRadius: 10, padding: '7px 10px', maxWidth: '88%' }}>
          <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 700 }}>{gest ? '🏢 ' : '🏷️ '}{m.autor_nome || (gest ? 'Gestão' : 'Fornecedor')}{m.tipo === 'comprovacao' ? ' · ✅ comprovação' : ''}{m.espaco_desc ? ` · 📍 ${m.espaco_desc}${m.espaco_loja ? ' (' + m.espaco_loja + ')' : ''}` : ''} <span style={{ fontWeight: 400 }}>· {dBR(m.criado_em)}</span></div>
          {m.texto && <div style={{ fontSize: 13, marginTop: 2, whiteSpace: 'pre-wrap' }}>{m.texto}</div>}
          {m.tem_anexo && <Anexo API={API} direct={false} url={anexoUrl(m.id)} mime={m.anexo_mime} nome={m.anexo_nome} />}
        </div>; })}
      {!msgs.length && <div style={{ fontSize: 12, color: '#aaa' }}>Sem mensagens ainda — escreva o briefing ou anexe um arquivo.</div>}
    </div>
    <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <input value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), enviar())} placeholder={tipo === 'comprovacao' ? 'comprovação da ação (anexe a foto)…' : 'escreva uma observação…'} style={{ ...s.inp, flex: 1, minWidth: 160 }} />
      <label style={{ ...s.mv, cursor: 'pointer' }}>📎{file ? ' ✓' : ''}<input type="file" accept="image/*,application/pdf,video/*" style={{ display: 'none' }} onChange={e => setFile(e.target.files[0])} /></label>
      {podeComprovar && <label style={{ fontSize: 11, display: 'flex', gap: 3, alignItems: 'center' }} title="marcar como comprovação da ação (foto p/ o fornecedor)"><input type="checkbox" checked={tipo === 'comprovacao'} onChange={e => setTipo(e.target.checked ? 'comprovacao' : 'msg')} />✅ comprovação</label>}
      <button onClick={enviar} style={s.btn}>Enviar</button>
    </div>
  </div>;
}
// material/arte de cada posição de uma negociação (usado no editor e no portal de pedidos)
function MaterialEspacos({ API, venda, onChange }) {
  const itemAcao = (iid, rota, body) => API.post(`/trademkt/portal/item/${iid}/${rota}`, body || {}).then(onChange).catch(e => alert(e.response?.data?.erro || 'Erro.'));
  const reprovar = iid => { const m = window.prompt('Motivo da reprovação (o fornecedor vê e reenvia):', ''); if (m !== null) itemAcao(iid, 'arte-reprovar', { motivo: m }); };
  const subirArte = (iid, file) => { if (!file) return; const r = new FileReader(); r.onload = () => itemAcao(iid, 'arte', { arte: r.result, mime: file.type }); r.readAsDataURL(file); };
  const comprovarEspaco = (espId, file) => { if (!file) return; const r = new FileReader(); r.onload = () => API.post(`/trademkt/portal/venda/${venda.id}/briefing`, { tipo: 'comprovacao', espaco_id: espId, anexo: r.result, mime: file.type, texto: 'Comprovação da execução desta posição' }).then(onChange).catch(e => alert(e.response?.data?.erro || 'Erro ao comprovar.')); r.readAsDataURL(file); };
  const esp = venda.espacos || [];
  if (!esp.length) return <div style={s.vazio}>Esta negociação ainda não tem posições.</div>;
  return <div style={{ display: 'grid', gap: 8 }}>
    <div style={{ fontSize: 12, color: '#666' }}>Material de cada posição — aprove, reprove (com motivo), insira a peça ou isente a produção (−R$150).</div>
    {esp.map(e => { const bd = ARTE_BADGE[e.arte_status] || ARTE_BADGE.pendente; const temMaterial = e.tem_arte || e.criativo_tipo === 'texto';
      return <div key={e.id} style={{ borderTop: '1px solid #f3f3f3', paddingTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontWeight: 600 }}>{e.quantidade > 1 ? e.quantidade + '× ' : ''}{e.espaco_desc} <span style={{ color: '#999', fontWeight: 400, fontSize: 12 }}>· {e.loja_nome}</span></div>
            <div style={{ fontSize: 11.5, color: '#666', marginTop: 2 }}>
              {e.modo_venda === 'insercao' ? `Inserção${e.insercoes ? ' · ' + e.insercoes + '×' : ''}${e.agenda ? ' · ' + e.agenda : ''}` : 'Período fechado'}
              {e.criativo_tipo ? ` · ${CRIA_ROT[e.criativo_tipo] || e.criativo_tipo}` : ''}
              {e.producao ? (e.producao_isenta ? ' · 🎁 arte isenta' : ' · +R$150 arte') : ''}
            </div>
            {e.criativo_texto && <div style={{ fontSize: 12, color: '#334', marginTop: 3, background: '#F8FAFC', borderRadius: 6, padding: '4px 8px' }}>🗣️ "{e.criativo_texto}"</div>}
            {e.briefing && <div style={{ fontSize: 12, color: '#555', marginTop: 3 }}>📝 {e.briefing}</div>}
            {e.arte_obs && <div style={{ fontSize: 12, color: '#B91C1C', marginTop: 3 }}>↩ {e.arte_obs}</div>}
          </div>
          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <b>{brl(e.valor)}</b>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: bd.c, background: bd.b, padding: '2px 7px', borderRadius: 999 }}>{bd.t}</span>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: e.comprovacoes > 0 ? '#16a34a' : '#94a3b8', background: e.comprovacoes > 0 ? '#E6F4EC' : '#f1f5f7', padding: '2px 7px', borderRadius: 999 }}>{e.comprovacoes > 0 ? `✅ ${e.comprovacoes} comprovação(ões)` : '📸 sem comprovação'}</span>
            {e.tem_arte && <ArtePreview API={API} iid={e.id} />}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
          {temMaterial && e.arte_status !== 'aprovada' && <button onClick={() => itemAcao(e.id, 'arte-aprovar')} style={{ ...s.mv, color: '#1E874B', fontWeight: 700 }}>✓ Aprovar arte</button>}
          {temMaterial && e.arte_status !== 'reprovada' && <button onClick={() => reprovar(e.id)} style={{ ...s.mv, color: '#B91C1C' }}>✖ Reprovar</button>}
          {!e.tem_arte && <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>⬆ {e.producao ? 'Subir arte produzida' : 'Inserir material'}<input type="file" accept="image/*,video/*,audio/*,application/pdf" style={{ display: 'none' }} onChange={ev => subirArte(e.id, ev.target.files[0])} /></label>}
          {e.producao && <button onClick={() => itemAcao(e.id, 'isentar', { isenta: !e.producao_isenta })} style={{ ...s.mv, color: '#B45309' }}>{e.producao_isenta ? 'voltar a cobrar arte' : '🎁 isentar arte (−R$150)'}</button>}
          <label style={{ ...s.mv, cursor: 'pointer', color: '#1E874B' }} title="Foto da execução desta posição (o fornecedor vê como comprovação)">📸 Comprovar execução<input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={ev => comprovarEspaco(e.id, ev.target.files[0])} /></label>
        </div>
      </div>; })}
  </div>;
}

function PortalPedidos({ API, gestao }) {
  const [d, setD] = useState(null);
  const [status, setStatus] = useState('pedido');
  const carregar = useCallback(() => API.get('/trademkt/portal/pedidos', { params: { status } }).then(r => setD(r.data)).catch(() => setD({ pedidos: [] })), [API, status]);
  useEffect(() => { carregar(); }, [carregar]);
  const acao = (id, rota) => API.post(`/trademkt/portal/pedido/${id}/${rota}`).then(() => carregar());
  const itemAcao = (iid, rota, body) => API.post(`/trademkt/portal/item/${iid}/${rota}`, body || {}).then(carregar).catch(e => alert(e.response?.data?.erro || 'Erro.'));
  const reprovar = iid => { const m = window.prompt('Motivo da reprovação (o fornecedor vê e reenvia):', ''); if (m !== null) itemAcao(iid, 'arte-reprovar', { motivo: m }); };
  const subirArte = (iid, file) => { if (!file) return; const r = new FileReader(); r.onload = () => itemAcao(iid, 'arte', { arte: r.result, mime: file.type }); r.readAsDataURL(file); };
  const ABAS = [['pedido', '🕓 Pendentes'], ['vigente', '📡 Em veiculação'], ['vendido', '✅ Confirmados']];

  return <div style={{ display: 'grid', gap: 12 }}>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {ABAS.map(([v, l]) => <button key={v} onClick={() => setStatus(v)} style={{ ...s.chip, ...(status === v ? s.chipOn : {}) }}>{l}</button>)}
    </div>
    {!d ? <div style={s.card}>Carregando…</div> : !d.pedidos.length ? <div style={s.card}>Nenhum pedido aqui. 🎉</div> : d.pedidos.map(p =>
      <div key={p.id} style={s.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div><b>{p.codigo}</b> · {p.fornecedor_nome} <span style={{ color: '#888', fontSize: 12 }}>({p.fornecedor_cnpj})</span>
            <div style={{ fontSize: 12, color: '#666' }}>{p.contato_nome} · {p.contato_email} · {p.contato_fone || ''}{p.origem === 'recompra' ? ' · 🔄 recompra' : ''}</div></div>
          <div style={{ textAlign: 'right' }}><b style={{ fontSize: 16 }}>{brl(p.valor)}</b><div style={{ fontSize: 12, color: '#666' }}>{p.vigencia_ini ? `${dBR(p.vigencia_ini)} a ${dBR(p.vigencia_fim)}` : 'sem período'}</div></div>
        </div>
        <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
          {p.espacos.map((e) => { const bd = ARTE_BADGE[e.arte_status] || ARTE_BADGE.pendente; const temMaterial = e.tem_arte || e.criativo_tipo === 'texto';
            return <div key={e.id} style={{ borderTop: '1px solid #f3f3f3', paddingTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ fontWeight: 600 }}>{e.quantidade > 1 ? e.quantidade + '× ' : ''}{e.espaco_desc} <span style={{ color: '#999', fontWeight: 400, fontSize: 12 }}>· {e.loja_nome}</span></div>
                  <div style={{ fontSize: 11.5, color: '#666', marginTop: 2 }}>
                    {e.modo_venda === 'insercao' ? `Inserção${e.insercoes ? ' · ' + e.insercoes + '×' : ''}${e.agenda ? ' · ' + e.agenda : ''}` : 'Período fechado'}
                    {e.criativo_tipo ? ` · ${CRIA_ROT[e.criativo_tipo] || e.criativo_tipo}` : ''}
                    {e.producao ? (e.producao_isenta ? ' · 🎁 arte isenta' : ' · +R$150 arte') : ''}
                  </div>
                  {e.criativo_texto && <div style={{ fontSize: 12, color: '#334', marginTop: 3, background: '#F8FAFC', borderRadius: 6, padding: '4px 8px' }}>🗣️ "{e.criativo_texto}"</div>}
                  {e.briefing && <div style={{ fontSize: 12, color: '#555', marginTop: 3 }}>📝 {e.briefing}</div>}
                  {e.arte_obs && <div style={{ fontSize: 12, color: '#B91C1C', marginTop: 3 }}>↩ {e.arte_obs}</div>}
                </div>
                <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <b>{brl(e.valor)}</b>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: bd.c, background: bd.b, padding: '2px 7px', borderRadius: 999 }}>{bd.t}</span>
                  {e.tem_arte && <ArtePreview API={API} iid={e.id} />}
                </div>
              </div>
              {gestao && <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                {temMaterial && e.arte_status !== 'aprovada' && <button onClick={() => itemAcao(e.id, 'arte-aprovar')} style={{ ...s.mv, color: '#1E874B', fontWeight: 700 }}>✓ Aprovar arte</button>}
                {temMaterial && e.arte_status !== 'reprovada' && <button onClick={() => reprovar(e.id)} style={{ ...s.mv, color: '#B91C1C' }}>✖ Reprovar</button>}
                {!e.tem_arte && <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>⬆ {e.producao ? 'Subir arte produzida' : 'Inserir material'}<input type="file" accept="image/*,video/*,audio/*,application/pdf" style={{ display: 'none' }} onChange={ev => subirArte(e.id, ev.target.files[0])} /></label>}
                {e.producao && <button onClick={() => itemAcao(e.id, 'isentar', { isenta: !e.producao_isenta })} style={{ ...s.mv, color: '#B45309' }}>{e.producao_isenta ? 'voltar a cobrar arte' : '🎁 isentar arte (−R$150)'}</button>}
              </div>}
            </div>; })}
        </div>
        {p.escopo && p.escopo.length > 0 && <div style={{ fontSize: 12, color: '#555', marginTop: 6 }}>Produtos: {p.escopo.map(x => x.nome).join(', ')}</div>}
        {p.observacao && <div style={{ fontSize: 12, color: '#555', marginTop: 4 }}>Obs: {p.observacao}</div>}
        {gestao && status === 'pedido' && <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button onClick={() => acao(p.id, 'aprovar')} style={{ ...s.btn, background: '#1E874B' }}>✓ Aprovar pedido</button>
          <button onClick={() => { if (window.confirm('Recusar este pedido?')) acao(p.id, 'recusar'); }} style={{ ...s.btn, background: '#fff', color: '#B91C1C', border: '1px solid #B91C1C' }}>Recusar</button>
        </div>}
      </div>)}
  </div>;
}
function PortalAcesso({ API, gestao }) {
  const [lib, setLib] = useState(null); const [intr, setIntr] = useState(null); const [doc, setDoc] = useState(''); const [nome, setNome] = useState('');
  const carregar = useCallback(() => { API.get('/trademkt/portal/liberados').then(r => setLib(r.data.liberados)).catch(() => setLib([])); API.get('/trademkt/portal/interesse').then(r => setIntr(r.data.interessados)).catch(() => setIntr([])); }, [API]);
  useEffect(() => { carregar(); }, [carregar]);
  const add = () => { if (!doc) return; API.post('/trademkt/portal/liberados', { documento: doc, nome }).then(() => { setDoc(''); setNome(''); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const del = dd => API.delete('/trademkt/portal/liberados/' + dd).then(carregar);
  const liberar = id => API.post('/trademkt/portal/interesse/' + id + '/liberar').then(carregar);
  if (!lib || !intr) return <div style={s.card}>Carregando…</div>;
  return <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
    <div style={s.card}><h4 style={{ marginTop: 0 }}>🔑 Fornecedores liberados ({lib.length})</h4>
      {gestao && <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}><input value={doc} onChange={e => setDoc(e.target.value)} placeholder="CNPJ" style={{ ...s.inp, flex: 1 }} /><input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome (opcional)" style={{ ...s.inp, flex: 1 }} /><button onClick={add} style={s.btn}>+ Liberar</button></div>}
      {lib.map(l => <div key={l.documento} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f3f3f3', fontSize: 13 }}><span>{l.nome || '—'} <span style={{ color: '#999' }}>{l.documento}</span></span>{gestao && <button onClick={() => del(l.documento)} style={{ border: 'none', background: 'none', color: '#B91C1C', cursor: 'pointer' }}>remover</button>}</div>)}
      {!lib.length && <div style={{ color: '#888', fontSize: 13 }}>Ninguém liberado ainda.</div>}
    </div>
    <div style={s.card}><h4 style={{ marginTop: 0 }}>🙋 Interessados ({intr.filter(i => !i.liberado).length})</h4>
      {intr.map(i => <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f3f3f3', fontSize: 13, opacity: i.liberado ? .5 : 1 }}><span>{i.nome || '—'} <span style={{ color: '#999' }}>{i.cnpj}</span> <span style={{ fontSize: 11, color: '#B45309' }}>{i.motivo}</span></span>{gestao && !i.liberado && <button onClick={() => liberar(i.id)} style={{ border: 'none', background: 'none', color: '#1E874B', cursor: 'pointer', fontWeight: 700 }}>liberar</button>}</div>)}
      {!intr.length && <div style={{ color: '#888', fontSize: 13 }}>Nenhum interessado.</div>}
    </div>
  </div>;
}
// agrupa cada posição numa "família" (físicos entram todos juntos; rádio divide externa/interna)
function familiaDe(p) {
  if (['off', 'allline', 'digital'].includes(p.segmento)) return 'fisico';
  if (p.segmento === 'radio') return /interna/i.test(p.area || '') ? 'radio_int' : 'radio_ext';
  if (p.segmento === 'crm') return /pdv/i.test((p.area || '') + ' ' + (p.espaco || '')) ? 'crm_pdv' : 'crm_filipeta';
  return p.segmento; // encarte, ecommerce, social
}
const FAMN = {
  fisico: '🏬 Espaços físicos (por loja)',
  encarte: '📰 Tabloide (rede · por edição)',
  ecommerce: '🛒 E-commerce (rede)',
  social: '📱 Digital — Redes sociais (rede)',
  crm_filipeta: '🧾 Filipeta (rede)',
  crm_pdv: '🖥️ PDV+ (rede)',
  crm: '🧾 CRM (rede)',
  radio_ext: '📻 Rádio externa (por cidade)',
  radio_int: '📻 Rádio interna (rede)',
  endomarketing: '🎉 Endomarketing (rede)'
};
const FAM_ORDEM = ['fisico', 'encarte', 'ecommerce', 'social', 'crm_filipeta', 'crm_pdv', 'crm', 'radio_ext', 'radio_int', 'endomarketing'];
const UNID = { mes: '/mês', dia: '/dia', semana: '/sem', edicao: '/edição', periodo: 'período' };
const UNID_OPTS = [['mes', 'por mês'], ['dia', 'por dia'], ['semana', 'por semana'], ['edicao', 'por edição'], ['periodo', 'por período']];
const MIDIA_OPTS = [['off', 'OFF (loja física)'], ['on', 'ON (digital no ponto)'], ['ambos', 'Ambos (all-line)']];
const MIDIA_BADGE = { off: { t: 'OFF', c: '#8A6D3B', b: '#FBF0DA' }, on: { t: 'ON', c: '#2E5C9E', b: '#E7F0FB' }, ambos: { t: 'AMBOS', c: '#1E874B', b: '#E6F4EC' } };

// cadastro de uma nova posição comercializável
function NovaPosicao({ API, lojas, onClose, onSaved }) {
  const MODS = [['off', '🏬 Espaço físico'], ['encarte', '📰 Tabloide'], ['ecommerce', '🛒 E-commerce'], ['social', '📱 Digital / Redes'], ['crm_filipeta', '🧾 Filipeta'], ['crm_pdv', '🖥️ PDV+'], ['radio_ext', '📻 Rádio externa (cidade)'], ['radio_int', '📻 Rádio interna'], ['endomarketing', '🎉 Endomarketing']];
  const REDES = ['Instagram', 'TikTok', 'Facebook', 'YouTube', 'WhatsApp', 'Kwai', 'Outra'];
  const BANDEIRAS = ['ESCRITÓRIO', 'Farmácia Mutti', 'Ultra Popular', 'Farma Rocha'];
  const [f, setF] = useState({ mod: 'off', espaco: '', tamanho: '', descricao: '', loja_nome: '', rede: 'Instagram', bandeiras: ['ESCRITÓRIO'], bandMode: 'cada', midia: 'ambos', modo_venda: 'periodo', unidade: 'periodo', quantidade: 1, preco_unit: '', preco_min: '' });
  const [foto, setFoto] = useState(null);
  const ehRede = ['social', 'ecommerce', 'encarte', 'crm_filipeta', 'crm_pdv'].includes(f.mod);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const ehFis = f.mod === 'off';
  const ehRadioExt = f.mod === 'radio_ext';
  const precisaLocal = ehFis || ehRadioExt;
  const salvar = () => {
    if (!f.espaco.trim()) return alert('Dê um nome à posição.');
    const segMap = { radio_ext: 'radio', radio_int: 'radio', crm_filipeta: 'crm', crm_pdv: 'crm' };
    const segmento = segMap[f.mod] || f.mod;
    const areaMap = { radio_ext: 'Rádio Externa', radio_int: 'Rádio Interna', crm_filipeta: 'Filipeta', crm_pdv: 'PDV+', social: f.rede };
    const area = areaMap[f.mod] || null;
    // alvos de loja_nome: rede toda (ESCRITÓRIO), uma por bandeira, ou um grupo compartilhado
    let alvos;
    if (ehRede) {
      const bs = (f.bandeiras && f.bandeiras.length) ? f.bandeiras : ['ESCRITÓRIO'];
      if (bs.includes('ESCRITÓRIO')) alvos = ['ESCRITÓRIO'];
      else if (f.bandMode === 'cada') alvos = bs;        // uma posição por bandeira
      else alvos = [bs.join(' + ')];                     // grupo: cota compartilhada entre as bandeiras
    } else if (precisaLocal) alvos = [(f.loja_nome || '').trim()];
    else alvos = [''];
    const base = {
      segmento, area, espaco: f.espaco.trim(), tamanho: f.tamanho, descricao: f.descricao,
      midia: ehFis ? f.midia : undefined, modo_venda: f.modo_venda, unidade: f.unidade,
      quantidade: f.quantidade, preco_unit: f.preco_unit, preco_min: f.preco_min,
      foto: foto ? foto.b64 : undefined, foto_mime: foto ? foto.mime : undefined
    };
    Promise.all(alvos.map(ln => API.post('/trademkt/portal/espaco', { ...base, loja_nome: ln })))
      .then(onSaved).catch(e => alert(e.response?.data?.erro || 'Erro ao criar.'));
  };
  const pegarFoto = file => { if (!file) return; const r = new FileReader(); r.onload = () => setFoto({ b64: r.result, mime: file.type }); r.readAsDataURL(file); };
  return <div onClick={onClose} style={s.overlay}><div onClick={e => e.stopPropagation()} style={{ ...s.modal, maxWidth: 560 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
      <b style={{ fontSize: 15 }}>➕ Nova posição comercializável</b><button onClick={onClose} style={s.btnMini}>✕</button>
    </div>
    <div style={{ display: 'grid', gap: 10 }}>
      <label style={s.lbl}>Módulo<select value={f.mod} onChange={e => { const m = e.target.value; const fis = m === 'off'; set('mod', m); set('modo_venda', ['social', 'radio_ext', 'radio_int'].includes(m) ? 'insercao' : 'periodo'); set('unidade', m === 'encarte' ? 'edicao' : fis ? 'periodo' : 'mes'); }} style={s.inp}>{MODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label style={s.lbl}>Nome da posição<input value={f.espaco} onChange={e => set('espaco', e.target.value)} placeholder={ehRadioExt ? 'ex.: Conde FM — Spot Gravado (30s)' : f.mod === 'social' ? 'ex.: Stories, Reels, Feed…' : 'ex.: Ponta de Gôndola'} style={s.inp} /></label>
      {f.mod === 'social' && <label style={s.lbl}>Rede social<select value={f.rede} onChange={e => set('rede', e.target.value)} style={s.inp}>{REDES.map(r => <option key={r} value={r}>{r}</option>)}</select></label>}
      <label style={s.lbl}>Tamanho / especificação <span style={{ fontWeight: 400, color: '#94a3b8' }}>(opcional)</span><input value={f.tamanho} onChange={e => set('tamanho', e.target.value)} placeholder={f.mod === 'ecommerce' ? 'ex.: banner 1080×720 px' : ehRadioExt || f.mod === 'radio_int' ? 'ex.: spot 30s' : f.mod === 'encarte' ? 'ex.: 1/4 de página' : 'ex.: 1,0 × 0,5 m'} style={s.inp} /></label>
      <label style={s.lbl}>O que é / descrição <span style={{ fontWeight: 400, color: '#94a3b8' }}>(opcional)</span><input value={f.descricao} onChange={e => set('descricao', e.target.value)} placeholder="aparece pro fornecedor no portal" style={s.inp} /></label>
      <div style={s.lbl}><span>Foto da posição <span style={{ fontWeight: 400, color: '#94a3b8' }}>(opcional — aparece no card do portal)</span></span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
          {foto ? <><img src={foto.b64} alt="prévia" style={{ height: 44, borderRadius: 6, border: '1px solid #eee' }} /><button type="button" onClick={() => setFoto(null)} style={{ ...s.mv, color: '#B91C1C' }}>remover</button></>
            : <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>🖼️ + foto<input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => pegarFoto(e.target.files[0])} /></label>}
        </div>
      </div>
      {precisaLocal && <label style={s.lbl}>{ehRadioExt ? 'Cidade' : 'Loja'}<input value={f.loja_nome} onChange={e => set('loja_nome', e.target.value)} list="lojas-fis" placeholder={ehRadioExt ? 'ex.: Conde' : 'ex.: Mutti - Rio Real'} style={s.inp} /><datalist id="lojas-fis">{lojas.map(l => <option key={l} value={l} />)}</datalist></label>}
      {ehRede && <div style={s.lbl}><span>Bandeiras <span style={{ fontWeight: 400, color: '#94a3b8' }}>(quantidade por grupo ou por bandeira)</span></span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
          {BANDEIRAS.map(x => { const on = f.bandeiras.includes(x);
            const toggle = () => { let b; if (x === 'ESCRITÓRIO') b = ['ESCRITÓRIO']; else { b = f.bandeiras.filter(y => y !== 'ESCRITÓRIO'); b = on ? b.filter(y => y !== x) : [...b, x]; if (!b.length) b = ['ESCRITÓRIO']; } set('bandeiras', b); };
            return <label key={x} style={{ fontSize: 12.5, display: 'flex', gap: 4, alignItems: 'center', background: on ? '#E6F4EC' : '#f8fafc', padding: '4px 8px', borderRadius: 8, cursor: 'pointer' }}><input type="checkbox" checked={on} onChange={toggle} />{x === 'ESCRITÓRIO' ? 'Rede toda' : x}</label>; })}
        </div>
        {!f.bandeiras.includes('ESCRITÓRIO') && f.bandeiras.length > 1 && <div style={{ marginTop: 6, fontSize: 12, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="radio" name="bm" checked={f.bandMode === 'cada'} onChange={() => set('bandMode', 'cada')} /> {f.quantidade || 1} para CADA bandeira (cria {f.bandeiras.length})</label>
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="radio" name="bm" checked={f.bandMode === 'grupo'} onChange={() => set('bandMode', 'grupo')} /> {f.quantidade || 1} compartilhado entre as {f.bandeiras.length}</label>
        </div>}
      </div>}
      {!precisaLocal && !ehRede && <div style={{ fontSize: 11.5, color: '#1E874B', fontWeight: 700 }}>Padrão da rede · ESCRITÓRIO</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {ehFis && <label style={s.lbl}>Mídia<select value={f.midia} onChange={e => set('midia', e.target.value)} style={s.inp}>{MIDIA_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
        <label style={s.lbl}>Modo de venda<select value={f.modo_venda} onChange={e => set('modo_venda', e.target.value)} style={s.inp}><option value="periodo">Período fechado</option><option value="insercao">Inserção (qtd)</option></select></label>
        <label style={s.lbl}>Unidade da vaga<select value={f.unidade} onChange={e => set('unidade', e.target.value)} style={s.inp}>{UNID_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={s.lbl}>Vagas<input type="number" value={f.quantidade} onChange={e => set('quantidade', e.target.value)} style={{ ...s.inp, width: 90 }} /></label>
        <label style={s.lbl}>Preço de venda R$<input type="number" step="0.01" value={f.preco_unit} onChange={e => set('preco_unit', e.target.value)} placeholder="99,90" style={{ ...s.inp, width: 120 }} /></label>
        <label style={s.lbl}><span>Piso de negociação R$ <span style={{ fontWeight: 400, color: '#B7791F' }}>🔒 só interno</span></span><input type="number" step="0.01" value={f.preco_min} onChange={e => set('preco_min', e.target.value)} placeholder="até onde pode descer" style={{ ...s.inp, width: 150 }} /></label>
      </div>
      <div style={{ position: 'sticky', bottom: -18, background: '#fff', borderTop: '1px solid #eef0f4', margin: '2px -18px -18px', padding: '10px 18px 12px', display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={salvar} style={s.btn}>💾 Criar posição</button>
      </div>
    </div>
  </div></div>;
}

// ── PLANOS COMERCIAIS (gestão) ──────────────────────────────────────────────
const PLANO_CAPA = id => `/api/publico/trade/plano/${id}/capa`;
// Ajustador de enquadramento: a "caixa" é o formato do card do portal; arraste a imagem p/ escolher o que aparece.
function FocoImagem({ src, pos, onChange }) {
  const ref = useRef(); const [drag, setDrag] = useState(null);
  const parse = p => { const m = /(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%/.exec(p || '50% 50%'); return m ? { x: +m[1], y: +m[2] } : { x: 50, y: 50 }; };
  const cur = parse(pos);
  const onDown = e => { e.preventDefault(); const r = ref.current.getBoundingClientRect(); setDrag({ r, start: cur, px: e.clientX, py: e.clientY }); };
  useEffect(() => {
    if (!drag) return;
    const move = e => {
      const dx = (e.clientX - drag.px) / drag.r.width * 100, dy = (e.clientY - drag.py) / drag.r.height * 100;
      const x = Math.max(0, Math.min(100, Math.round(drag.start.x - dx))), y = Math.max(0, Math.min(100, Math.round(drag.start.y - dy)));
      onChange(`${x}% ${y}%`);
    };
    const up = () => setDrag(null);
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, [drag, onChange]);
  return (
    <div style={{ display: 'grid', gap: 3 }}>
      <div ref={ref} onMouseDown={onDown} title="arraste pra escolher o que aparece no card do portal"
        style={{ width: 150, height: 150, borderRadius: 12, border: '1px solid #ddd', cursor: drag ? 'grabbing' : 'grab', backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: pos || '50% 50%', position: 'relative' }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 12, boxShadow: 'inset 0 0 0 2px rgba(255,255,255,.65)', pointerEvents: 'none' }} />
      </div>
      <span style={{ fontSize: 10, color: '#94a3b8' }}>Enquadramento · arraste</span>
    </div>
  );
}
function PortalPlanos({ API, gestao }) {
  const [d, setD] = useState(null); const [edit, setEdit] = useState(null);
  const carregar = useCallback(() => API.get('/trademkt/portal/planos').then(r => setD(r.data.planos)).catch(() => setD([])), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  if (!d) return <div style={s.card}>Carregando…</div>;
  const novo = () => { const nome = window.prompt('Nome do novo plano comercial:', ''); if (nome) API.post('/trademkt/portal/plano', { nome }).then(r => { carregar(); setEdit(r.data.id); }); };
  const del = id => { if (window.confirm('Excluir este plano?')) API.delete('/trademkt/portal/plano/' + id).then(carregar); };
  const STBADGE = { rascunho: { t: 'rascunho', c: '#64748b', b: '#f1f5f9' }, publicado: { t: 'publicado', c: '#1E874B', b: '#E6F4EC' }, vigente: { t: 'publicado', c: '#1E874B', b: '#E6F4EC' }, encerrado: { t: 'encerrado', c: '#94a3b8', b: '#f1f5f9' } };
  return <div style={{ display: 'grid', gap: 12 }}>
    <div style={{ ...s.card, background: '#f0f7ff', border: '1px solid #cfe3fb', fontSize: 12.5, color: '#334', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <div>Planos que o fornecedor vê no portal. Amarre as <b>posições reais</b> e as <b>lojas de veiculação</b> — comprar o plano <b>reserva</b> essas posições. Só aparece no portal quando o status é <b>publicado</b>.</div>
      {gestao && <button onClick={novo} style={s.btn}>+ Novo plano</button>}
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 12 }}>
      {d.map(p => { const st = STBADGE[p.status] || STBADGE.rascunho;
        return <div key={p.id} style={{ ...s.card, padding: 0, overflow: 'hidden' }}>
          <div style={{ height: 96, background: p.tem_capa ? `center/cover no-repeat url(${PLANO_CAPA(p.id)})` : 'linear-gradient(135deg,#6d28d9,#2563eb)', position: 'relative' }}>
            {p.destaque ? <span style={{ position: 'absolute', top: 6, left: 6, fontSize: 10.5, fontWeight: 700, background: '#fff', color: '#B45309', padding: '2px 7px', borderRadius: 999 }}>⭐ destaque</span> : null}
          </div>
          <div style={{ padding: 10 }}>
            <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{p.periodo || p.ano || ''}</div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{p.nome}</div>
            <div style={{ fontSize: 11.5, color: '#666', margin: '4px 0' }}>{p.posicoes} posição(ões) · {p.vagas} vaga(s){p.investimento ? ' · ' + brl(p.investimento) : ''}</div>
            <span style={{ fontSize: 10, fontWeight: 700, color: st.c, background: st.b, padding: '2px 7px', borderRadius: 999 }}>{st.t}</span>
            {gestao && <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button onClick={() => setEdit(p.id)} style={{ ...s.mv, flex: 1 }}>✏️ Editar</button>
              <button onClick={() => del(p.id)} style={{ ...s.mv, color: '#B91C1C' }}>excluir</button>
            </div>}
          </div>
        </div>; })}
      {!d.length && <div style={{ ...s.card, gridColumn: '1/-1' }}>Nenhum plano ainda. Clique em <b>+ Novo plano</b>.</div>}
    </div>
    {edit && <PlanoEditor API={API} id={edit} onClose={() => setEdit(null)} onSaved={carregar} />}
  </div>;
}

function PlanoEditor({ API, id, onClose, onSaved }) {
  const [p, setP] = useState(null); const [espacos, setEspacos] = useState([]); const [fotos, setFotos] = useState([]); const [cotas, setCotas] = useState([]);
  const [lojas, setLojas] = useState([]); const [posicoes, setPosicoes] = useState([]);
  const [novoFmt, setNovoFmt] = useState(''); const [buscaPos, setBuscaPos] = useState(''); const [addCota, setAddCota] = useState('');
  const carregar = useCallback(() => API.get('/trademkt/portal/plano/' + id).then(r => { setP(r.data.plano); setEspacos(r.data.espacos); setFotos(r.data.fotos || []); setCotas(r.data.cotas || []); }), [API, id]);
  useEffect(() => {
    carregar();
    API.get('/compras/lojas').then(r => setLojas(r.data.lojas || [])).catch(() => { });
    API.get('/trademkt/portal/posicoes').then(r => setPosicoes(r.data.posicoes || [])).catch(() => { });
  }, [API, id, carregar]);
  if (!p) return <div onClick={onClose} style={s.overlay}><div style={s.modal}>Carregando…</div></div>;
  const set = (k, v) => setP(x => ({ ...x, [k]: v }));
  const salvar = () => API.put('/trademkt/portal/plano/' + id, {
    nome: p.nome, tema: p.tema, ano: p.ano, periodo: p.periodo, chamada: p.chamada, contexto: p.contexto,
    mercado: p.mercado, pracas: p.pracas, frequencia: p.frequencia, formato: p.formato,
    cota_tipo: p.cota_tipo, cota_qtd: p.cota_qtd, cota_prazo: p.cota_prazo, investimento: p.investimento, investimento_obs: p.investimento_obs,
    observacoes: p.observacoes, destaque: p.destaque, status: p.status, ordem: p.ordem,
    veic_ini: p.veic_ini, veic_fim: p.veic_fim, por_que: p.por_que, o_que_mostrar: p.o_que_mostrar, publico: p.publico,
    produtos_foco: p.produtos_foco, sellout_potencial: p.sellout_potencial, oportunidades: p.oportunidades,
    conteudo_redes: p.conteudo_redes, midias_on: p.midias_on, midias_off: p.midias_off, midias_online: p.midias_online,
    capa_pos: p.capa_pos || null,
    formatos: p.formatos || [], lojas: p.lojas || [], faq: p.faq || []
  }).then(() => { onSaved(); onClose(); });
  const subirCapa = file => { if (!file) return; const r = new FileReader(); r.onload = () => API.post('/trademkt/portal/plano/' + id + '/capa', { foto: r.result, mime: file.type }).then(carregar); r.readAsDataURL(file); };
  const subirFoto = (file, secao) => { if (!file) return; const r = new FileReader(); r.onload = () => API.post('/trademkt/portal/plano/' + id + '/foto', { foto: r.result, mime: file.type, secao }).then(carregar); r.readAsDataURL(file); };
  const rmFoto = fid => API.delete('/trademkt/portal/plano/' + id + '/foto/' + fid).then(carregar);
  const fotoSec = sec => fotos.find(f => f.secao === sec);
  const faqSet = (i, k, v) => { const f = [...(p.faq || [])]; f[i] = { ...f[i], [k]: v }; set('faq', f); };
  const faqAdd = () => set('faq', [...(p.faq || []), { q: '', a: '' }]);
  const faqRm = i => set('faq', (p.faq || []).filter((_, k) => k !== i));
  const TA = (campo, rot, ph) => { const fs = fotoSec(campo);
    return <div style={{ display: 'grid', gap: 3 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>{rot}</span>
      <textarea value={p[campo] || ''} onChange={e => set(campo, e.target.value)} rows={2} placeholder={ph} style={{ ...s.inp, resize: 'vertical' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {fs ? <><img src={`/api/publico/trade/plano/${id}/foto/${fs.id}?v=${Date.now()}`} alt="banner" style={{ height: 40, borderRadius: 6, border: '1px solid #eee' }} /><button onClick={() => rmFoto(fs.id)} style={{ ...s.mv, color: '#B91C1C' }}>remover banner</button></>
          : <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>🖼️ + banner deste bloco<input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => subirFoto(e.target.files[0], campo)} /></label>}
      </div>
    </div>; };
  const addFmt = () => { if (!novoFmt.trim()) return; set('formatos', [...(p.formatos || []), novoFmt.trim()]); setNovoFmt(''); };
  const rmFmt = i => set('formatos', (p.formatos || []).filter((_, k) => k !== i));
  const toggleLoja = lid => set('lojas', (p.lojas || []).includes(lid) ? p.lojas.filter(x => x !== lid) : [...(p.lojas || []), lid]);
  const addEspaco = pid => { const q = window.prompt('Quantidade desta posição POR COTA:', '1'); if (q === null) return; API.post('/trademkt/portal/plano/' + id + '/espacos', { espaco_id: pid, quantidade: Math.max(1, Number(q) || 1), cota_id: addCota || null }).then(carregar); };
  const rmEspaco = linkId => API.delete('/trademkt/portal/plano/' + id + '/espacos/' + linkId).then(carregar);
  const qtdEspaco = (linkId, q) => API.put('/trademkt/portal/plano/' + id + '/espacos/' + linkId, { quantidade: Math.max(1, Number(q) || 1) }).then(carregar);
  // cotas (Ouro/Prata/Bronze)
  const addCotaNivel = () => { const nome = window.prompt('Nome da cota (ex.: Ouro, Prata, Bronze):', ''); if (nome) API.post('/trademkt/portal/plano/' + id + '/cotas', { nome, quantidade: 1 }).then(carregar); };
  const updCota = (cid, campo, val) => API.put('/trademkt/portal/plano/' + id + '/cotas/' + cid, { [campo]: val }).then(carregar);
  const rmCota = cid => { if (window.confirm('Excluir esta cota e desamarrar as posições dela?')) API.delete('/trademkt/portal/plano/' + id + '/cotas/' + cid).then(carregar); };
  const cotaNome = cid => { const c = cotas.find(x => x.id === cid); return c ? c.nome : 'Comum a todas'; };
  return <div onClick={onClose} style={s.overlay}><div onClick={e => e.stopPropagation()} style={{ ...s.modal, maxWidth: 740 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
      <b style={{ fontSize: 15 }}>📦 Plano comercial</b><button onClick={onClose} style={s.btnMini}>✕</button>
    </div>
    <div style={{ display: 'grid', gap: 10, maxHeight: '72vh', overflowY: 'auto', paddingRight: 4 }}>
      {/* capa + enquadramento */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {p.tem_capa
          ? <FocoImagem src={`${PLANO_CAPA(id)}?v=${p.capa_pos || ''}`} pos={p.capa_pos} onChange={v => set('capa_pos', v)} />
          : <div style={{ width: 150, height: 150, borderRadius: 12, background: 'linear-gradient(135deg,#6d28d9,#2563eb)', flex: '0 0 auto' }} />}
        <div style={{ display: 'grid', gap: 6 }}>
          <label style={{ ...s.mv, cursor: 'pointer' }}>🖼️ {p.tem_capa ? 'trocar capa' : 'subir capa'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => subirCapa(e.target.files[0])} /></label>
          {p.tem_capa && <span style={{ fontSize: 11, color: '#94a3b8', maxWidth: 200 }}>Arraste a imagem na caixa pra escolher a área que aparece no card do portal. Salve o plano pra aplicar.</span>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={{ ...s.lbl, flex: 2, minWidth: 200 }}>Nome *<input value={p.nome || ''} onChange={e => set('nome', e.target.value)} style={s.inp} /></label>
        <label style={s.lbl}>Período<input value={p.periodo || ''} onChange={e => set('periodo', e.target.value)} placeholder="ex.: Verão 2027" style={s.inp} /></label>
        <label style={s.lbl}>Ano<input value={p.ano || ''} onChange={e => set('ano', e.target.value)} style={{ ...s.inp, width: 80 }} /></label>
      </div>
      <label style={s.lbl}>Chamada<input value={p.chamada || ''} onChange={e => set('chamada', e.target.value)} placeholder="frase de impacto" style={s.inp} /></label>
      <label style={s.lbl}>Contexto<textarea value={p.contexto || ''} onChange={e => set('contexto', e.target.value)} rows={2} style={{ ...s.inp, resize: 'vertical' }} /></label>

      {/* período de veiculação — TRAVA as posições amarradas no período */}
      <div style={{ background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 10, padding: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>🗓️ Período de veiculação da campanha</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label style={s.lbl}>Início<input type="date" value={(p.veic_ini || '').slice(0, 10)} onChange={e => set('veic_ini', e.target.value)} style={s.inp} /></label>
          <label style={s.lbl}>Fim<input type="date" value={(p.veic_fim || '').slice(0, 10)} onChange={e => set('veic_fim', e.target.value)} style={s.inp} /></label>
        </div>
        <div style={{ fontSize: 11.5, color: '#9A3412', marginTop: 4 }}>Quando publicado, as <b>posições amarradas</b> ficam <b>reservadas</b> neste período (não vendem pra outro fornecedor).</div>
      </div>

      {/* PROPOSTA COMERCIAL — tudo que o fornecedor perguntaria (base: upfront Globo/Fenamilho) */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>📣 Proposta comercial <span style={{ fontWeight: 400, color: '#94a3b8' }}>— o fornecedor precisa sair com tudo respondido</span></div>
        <div style={{ display: 'grid', gap: 8 }}>
          {TA('por_que', 'Por que essa ação existe / importância da data pra região', 'ex.: o Arraiá é a maior data do interused... o que ela representa')}
          {TA('o_que_mostrar', 'O que vamos mostrar / como a campanha aparece', 'ex.: tabloide temático, vitrines, rádio interna, stories diários…')}
          {TA('oportunidades', 'Ao participar, a marca ganha', 'ex.: associação à data, conexão com público engajado, presença multiplataforma…')}
          {TA('publico', 'Público / perfil / audiência', 'ex.: famílias da região, 70% das vendas identificadas, ticket R$58,60…')}
          {TA('produtos_foco', 'Produtos / categorias foco', 'ex.: protetor solar, repelente, hidratação…')}
          {TA('sellout_potencial', 'Sell-out possível / expectativa de giro', 'ex.: categoria cresce +X% no período; base histórica do ERP')}
          {TA('conteudo_redes', 'Ideia de conteúdo nas redes sociais', 'ex.: reels de receita, stories com oferta do dia, live com farmacêutico…')}
        </div>
      </div>

      {/* MÍDIAS on/off/online */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>📺 Mídias da campanha</div>
        <div style={{ display: 'grid', gap: 8 }}>
          {TA('midias_on', 'Mídia ON (dentro da loja)', 'ex.: ponta de gôndola, TV interna, rádio interna, filipeta…')}
          {TA('midias_off', 'Mídia OFF (fora da loja)', 'ex.: rádio da cidade, fachada, panfletagem…')}
          {TA('midias_online', 'Mídia ONLINE', 'ex.: banner no e-commerce, Instagram, TikTok, grupo VIP…')}
        </div>
      </div>

      {/* GALERIA de fotos */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>🖼️ Galeria de fotos <span style={{ fontWeight: 400, color: '#94a3b8' }}>— fotos da ação/edições anteriores</span></div>
          <label style={{ ...s.mv, cursor: 'pointer' }}>+ foto<input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => subirFoto(e.target.files[0])} /></label>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {fotos.filter(f => !f.secao).map(f => <div key={f.id} style={{ position: 'relative' }}><img src={`/api/publico/trade/plano/${id}/foto/${f.id}`} alt="" style={{ height: 70, borderRadius: 8, border: '1px solid #eee' }} /><button onClick={() => rmFoto(f.id)} title="remover" style={{ position: 'absolute', top: -6, right: -6, border: 'none', background: '#B91C1C', color: '#fff', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', fontSize: 11 }}>×</button></div>)}
          {!fotos.filter(f => !f.secao).length && <div style={{ fontSize: 11.5, color: '#aaa' }}>Nenhuma foto ainda.</div>}
        </div>
      </div>

      {/* FAQ — perguntas e respostas */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>❓ Perguntas & respostas</div>
          <button onClick={faqAdd} style={s.btnMini}>+ pergunta</button>
        </div>
        {(p.faq || []).map((fq, i) => <div key={i} style={{ display: 'grid', gap: 4, marginBottom: 8, borderLeft: '3px solid #E3ECF7', paddingLeft: 8 }}>
          <div style={{ display: 'flex', gap: 6 }}><input value={fq.q || ''} onChange={e => faqSet(i, 'q', e.target.value)} placeholder="pergunta" style={{ ...s.inp, flex: 1 }} /><button onClick={() => faqRm(i)} style={s.mv}>✕</button></div>
          <textarea value={fq.a || ''} onChange={e => faqSet(i, 'a', e.target.value)} rows={2} placeholder="resposta" style={{ ...s.inp, resize: 'vertical' }} />
        </div>)}
        {!(p.faq || []).length && <div style={{ fontSize: 11.5, color: '#aaa' }}>Sem perguntas ainda — adicione as dúvidas comuns do fornecedor.</div>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={s.lbl}>Mercado<input value={p.mercado || ''} onChange={e => set('mercado', e.target.value)} style={s.inp} /></label>
        <label style={s.lbl}>Praças<input value={p.pracas || ''} onChange={e => set('pracas', e.target.value)} style={s.inp} /></label>
        <label style={s.lbl}>Frequência<input value={p.frequencia || ''} onChange={e => set('frequencia', e.target.value)} style={s.inp} /></label>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={s.lbl}>Tipo de cota<input value={p.cota_tipo || ''} onChange={e => set('cota_tipo', e.target.value)} style={s.inp} /></label>
        <label style={s.lbl}>Qtd cotas<input type="number" value={p.cota_qtd || ''} onChange={e => set('cota_qtd', e.target.value)} style={{ ...s.inp, width: 90 }} /></label>
        <label style={s.lbl}>Prazo<input value={p.cota_prazo || ''} onChange={e => set('cota_prazo', e.target.value)} style={s.inp} /></label>
        <label style={s.lbl}>Investimento R$<input type="number" value={p.investimento || ''} onChange={e => set('investimento', e.target.value)} style={{ ...s.inp, width: 120 }} /></label>
      </div>
      {/* formatos inclusos */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>Formatos / benefícios extras <span style={{ fontWeight: 400, color: '#94a3b8' }}>(texto livre)</span></div>
        <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 6 }}>O que de fato está incluso vem das <b>Posições reais amarradas</b> abaixo (aparecem no portal como "O que está incluso"). Use aqui só o que não é uma posição — ex.: "Selo de patrocínio", "Citação no release".</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>{(p.formatos || []).map((f, i) => <span key={i} style={{ ...s.chip }}>{f} <span onClick={() => rmFmt(i)} style={{ cursor: 'pointer', color: '#B91C1C' }}>×</span></span>)}</div>
        <div style={{ display: 'flex', gap: 6 }}><input value={novoFmt} onChange={e => setNovoFmt(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addFmt())} placeholder="ex.: 1 banner no e-commerce / mês" style={{ ...s.inp, flex: 1 }} /><button onClick={addFmt} style={s.btnMini}>+ incluir</button></div>
      </div>
      {/* COTAS (Ouro/Prata/Bronze) */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>🏅 Cotas <span style={{ fontWeight: 400, color: '#94a3b8' }}>— níveis (Ouro/Prata/Bronze), cada um com valor, nº de cotas e posições</span></div>
          <button onClick={addCotaNivel} style={s.btnMini}>+ cota</button>
        </div>
        {cotas.map(c => <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '5px 0', borderTop: '1px solid #f5f5f5' }}>
          <input defaultValue={c.nome} onBlur={ev => ev.target.value !== c.nome && updCota(c.id, 'nome', ev.target.value)} style={{ ...s.inp, width: 110 }} />
          <label style={{ fontSize: 11, color: '#64748b' }}>R$ <input type="number" step="0.01" defaultValue={c.preco || ''} onBlur={ev => Number(ev.target.value) !== c.preco && updCota(c.id, 'preco', ev.target.value)} style={{ ...s.inp, width: 90 }} /></label>
          <label style={{ fontSize: 11, color: '#64748b' }}>nº cotas <input type="number" min="1" defaultValue={c.quantidade} onBlur={ev => Number(ev.target.value) !== c.quantidade && updCota(c.id, 'quantidade', ev.target.value)} style={{ ...s.inp, width: 56 }} /></label>
          <span style={{ fontSize: 11, color: '#94a3b8' }}>{espacos.filter(e => e.cota_id === c.id).length} posição(ões)</span>
          <button onClick={() => rmCota(c.id)} style={{ ...s.mv, color: '#B91C1C', marginLeft: 'auto' }}>✕</button>
        </div>)}
        {!cotas.length && <div style={{ fontSize: 11.5, color: '#aaa' }}>Sem cotas — use "+ cota" (ex.: Ouro, Prata, Bronze). Sem cotas, o plano usa o investimento único.</div>}
      </div>

      {/* posições reais amarradas (por cota) */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>🔗 Posições amarradas <span style={{ fontWeight: 400, color: '#94a3b8' }}>— o que cada cota inclui (comprar reserva as vagas)</span></div>
        {espacos.map(e => { const pos = posicoes.find(x => x.id === e.espaco_id); const c = cotas.find(x => x.id === e.cota_id); const nCot = c ? c.quantidade : (cotas.length ? cotas.reduce((a, x) => a + (x.quantidade || 1), 0) : (Number(p.cota_qtd) || 1)); const totCota = (Number(e.quantidade) || 1) * nCot;
          return <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, padding: '4px 0', borderTop: '1px solid #f5f5f5' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="number" min="1" defaultValue={e.quantidade} onBlur={ev => Number(ev.target.value) !== e.quantidade && qtdEspaco(e.id, ev.target.value)} style={{ ...s.inp, width: 44, padding: '3px 4px' }} title="quantidade por cota" /><span>{e.espaco || '(posição removida)'} <span style={{ color: '#999' }}>· {e.loja_nome || '—'}</span> <span style={{ fontSize: 10.5, fontWeight: 700, color: c ? '#B45309' : '#64748b', background: c ? '#FEF3C7' : '#f1f5f9', padding: '1px 7px', borderRadius: 999 }}>{c ? c.nome : 'comum'}</span></span></span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 11, color: '#64748b' }} title="total reservado = qtd/cota × nº de cotas">reserva {totCota}{pos ? `/${pos.quantidade}` : ''}</span><button onClick={() => rmEspaco(e.id)} style={s.mv}>✕</button></span>
          </div>; })}
        {!espacos.length && <div style={{ fontSize: 11.5, color: '#aaa' }}>Nenhuma posição amarrada ainda.</div>}
        <div style={{ marginTop: 8, background: '#F7FAFF', border: '1px solid #E3ECF7', borderRadius: 10, padding: 8 }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334' }}>Vincular à cota:</span>
            <select value={addCota} onChange={e => setAddCota(e.target.value)} style={{ ...s.inp, width: 160 }}><option value="">Comum a todas</option>{cotas.map(c => <option key={c.id} value={c.id}>{c.nome} ({c.quantidade})</option>)}</select>
          </div>
          <input value={buscaPos} onChange={e => setBuscaPos(e.target.value)} placeholder="🔎 buscar posição por nome, espaço ou loja…" style={{ ...s.inp, width: '100%', marginBottom: 6 }} />
          {(() => {
            const jaTem = new Set(espacos.filter(e => e.cota_id === (addCota || null)).map(e => e.espaco_id));
            const q = buscaPos.trim().toLowerCase();
            const cSel = cotas.find(c => c.id === addCota); const need = cSel ? (cSel.quantidade || 1) : 1; // capacidade mínima = nº de cotas
            const livreR = x => (x.livre_real != null ? x.livre_real : x.livres) || 0;
            const filtro = x => !jaTem.has(x.id) && livreR(x) >= need && (!q || (`${x.espaco} ${x.local} ${x.segmento} ${x.area || ''}`).toLowerCase().includes(q));
            const fams = FAM_ORDEM.filter(f => posicoes.some(x => familiaDe(x) === f && filtro(x)));
            if (!fams.length) return <div style={{ fontSize: 12, color: '#aaa', padding: 6 }}>Nenhuma posição com {need}+ vaga(s) livre(s){addCota ? ` p/ a cota ${cotaNome(addCota)}` : ''}.</div>;
            return <div style={{ maxHeight: 200, overflowY: 'auto', display: 'grid', gap: 6 }}>
              {fams.map(f => <div key={f}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#2E5C9E', margin: '2px 0' }}>{FAMN[f] || f}</div>
                {posicoes.filter(x => familiaDe(x) === f && filtro(x)).map(x => <button key={x.id} onClick={() => addEspaco(x.id)} style={{ ...s.mv, width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 3 }}>
                  <span>➕ <b>{x.espaco}</b> · {x.local}</span>
                  <span style={{ color: '#666', whiteSpace: 'nowrap' }}>{brl(x.preco_unit)}{x.modo_venda === 'insercao' ? '/ins.' : ''} · <b style={{ color: livreR(x) > 0 ? '#1E874B' : '#B91C1C' }}>{livreR(x)}/{x.quantidade}</b> livres</span>
                </button>)}
              </div>)}
            </div>;
          })()}
        </div>
      </div>
      {/* veiculação nas lojas */}
      <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Veiculação nas lojas</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{lojas.map(l => <label key={l.id} style={{ fontSize: 12.5, display: 'flex', gap: 4, alignItems: 'center', background: (p.lojas || []).includes(l.id) ? '#E6F4EC' : '#f8fafc', padding: '4px 8px', borderRadius: 8, cursor: 'pointer' }}><input type="checkbox" checked={(p.lojas || []).includes(l.id)} onChange={() => toggleLoja(l.id)} />{l.nome}</label>)}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid #eee', paddingTop: 8 }}>
        <label style={s.lbl}>Status<select value={p.status || 'rascunho'} onChange={e => set('status', e.target.value)} style={s.inp}><option value="rascunho">Rascunho</option><option value="publicado">Publicado (aparece no portal)</option><option value="encerrado">Encerrado</option></select></label>
        <label style={{ ...s.lbl, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18 }}><input type="checkbox" checked={!!p.destaque} onChange={e => set('destaque', e.target.checked)} />⭐ Destaque</label>
        <label style={s.lbl}>Ordem<input type="number" value={p.ordem || 0} onChange={e => set('ordem', e.target.value)} style={{ ...s.inp, width: 70 }} /></label>
      </div>
      <CrmClassif API={API} tipo="plano" id={id} />
      <CrmOutreach API={API} tipo="plano" id={id} />
      <div style={{ position: 'sticky', bottom: -18, background: '#fff', borderTop: '1px solid #eef0f4', margin: '2px -18px -18px', padding: '10px 18px 12px', display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={salvar} style={s.btn}>💾 Salvar plano</button>
      </div>
    </div>
  </div></div>;
}

// ── CALENDÁRIO DE TRADE (gestão) ────────────────────────────────────────────
const DOW = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const CAL_TIPON = { acao: '🎯 Ações da rede', tematico: '🔁 Dias temáticos', campanha: '📣 Campanhas' };
const CAL_TIPORDEM = ['tematico', 'acao', 'campanha'];
function quandoTxt(e) {
  if (e.recorrencia === 'semanal') return 'Toda ' + (DOW[e.dia_semana] || '—');
  if (e.recorrencia === 'quinzenal') return 'Quinzenal · ' + (DOW[e.dia_semana] || '—');
  if (e.recorrencia === 'mensal') return 'Dia ' + (e.dia_mes || '?') + ' de cada mês';
  return e.data ? dBR(e.data) : (e.data_ini ? `${dBR(e.data_ini)}–${dBR(e.data_fim)}` : '—');
}
// expande recorrências de eventos num mês (espelha o backend, p/ a grade na gestão)
function expandirMesCal(eventos, ano, mes) {
  const nd = new Date(ano, mes, 0).getDate(); const out = []; const pad = n => String(n).padStart(2, '0');
  (eventos || []).forEach(e => {
    const puladas = Array.isArray(e.excecoes) ? e.excecoes : [];
    const push = dia => { const data = `${ano}-${pad(mes)}-${pad(dia)}`; if (e.data_ini && data < String(e.data_ini).slice(0, 10)) return; if (e.data_fim && data > String(e.data_fim).slice(0, 10)) return; if (puladas.includes(data)) return; out.push({ ...e, dia, _data: data }); };
    if (e.recorrencia === 'semanal' || e.recorrencia === 'quinzenal') { for (let dd = 1; dd <= nd; dd++) { if (new Date(ano, mes - 1, dd).getDay() === Number(e.dia_semana)) { if (e.recorrencia === 'quinzenal' && Math.floor((dd - 1) / 7) % 2 !== 0) continue; push(dd); } } }
    else if (e.recorrencia === 'mensal') { if (e.dia_mes >= 1 && e.dia_mes <= nd) push(e.dia_mes); }
    else { const ref = String(e.data || e.data_ini || '').slice(0, 10); if (ref) { const [y, m] = ref.split('-').map(Number); if (y === ano && m === mes) push(Number(ref.slice(8, 10))); } }
  });
  return out;
}
const MESNOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function PortalCalendario({ API, gestao }) {
  const [d, setD] = useState(null); const [edit, setEdit] = useState(null);
  const [vista, setVista] = useState('grade'); const hoje = new Date();
  const [mref, setMref] = useState({ ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 });
  const carregar = useCallback(() => API.get('/trademkt/portal/calendario').then(r => setD(r.data.eventos)).catch(() => setD([])), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  if (!d) return <div style={s.card}>Carregando…</div>;
  const navMes = dir => setMref(p => { let m = p.mes + dir, a = p.ano; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } return { ano: a, mes: m }; });
  const del = id => { if (window.confirm('Excluir este evento?')) API.delete('/trademkt/portal/calendario/' + id).then(carregar); };
  const suspender = e => API.put('/trademkt/portal/calendario/' + e.id, { status: e.status === 'inativo' ? 'ativo' : 'inativo' }).then(carregar).catch(() => {});
  const pularData = (id, data) => { if (!window.confirm(`Marcar que NÃO ocorre em ${String(data).split('-').reverse().join('/')}?\nA recorrência continua nos outros dias.`)) return; API.post(`/trademkt/portal/calendario/${id}/pular`, { data, pular: true }).then(carregar).catch(() => {}); };
  const subirComprov = (id, file) => { if (!file) return; const r = new FileReader(); r.onload = () => API.post(`/trademkt/portal/calendario/${id}/comprovacao`, { foto: r.result, mime: file.type }).then(carregar); r.readAsDataURL(file); };
  const verComprov = id => API.get(`/trademkt/portal/calendario/${id}/comprovacao`, { responseType: 'blob' }).then(r => window.open(URL.createObjectURL(r.data), '_blank')).catch(() => { });
  const grupos = {}; d.forEach(e => { (grupos[e.tipo] = grupos[e.tipo] || []).push(e); });
  const tipos = Object.keys(grupos).sort((a, b) => CAL_TIPORDEM.indexOf(a) - CAL_TIPORDEM.indexOf(b));
  return <div style={{ display: 'grid', gap: 14 }}>
    <div style={{ ...s.card, background: '#f0f7ff', border: '1px solid #cfe3fb', fontSize: 12.5, color: '#334', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <div><b>Calendário geral</b> da rede — todas as programações (ações, dias temáticos, campanhas). Marque <b>“aparece no Trade”</b> nas comercializáveis (o fornecedor vê e pode <b>patrocinar o dia</b>); depois anexe a <b>comprovação</b>. As não marcadas ficam só internas.</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button onClick={() => setVista(vista === 'grade' ? 'lista' : 'grade')} style={s.chip}>{vista === 'grade' ? '☰ Lista' : '📅 Grade'}</button>
        {gestao && <button onClick={() => setEdit('novo')} style={s.btn}>+ Novo evento</button>}
      </div>
    </div>
    {vista === 'grade' ? <div style={s.card}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 10 }}>
        <button onClick={() => navMes(-1)} style={s.mv}>‹</button>
        <b style={{ fontSize: 15, textTransform: 'capitalize', minWidth: 170, textAlign: 'center' }}>{MESNOMES[mref.mes - 1]} {mref.ano}</b>
        <button onClick={() => navMes(1)} style={s.mv}>›</button>
      </div>
      {(() => {
        const nd = new Date(mref.ano, mref.mes, 0).getDate(); const first = new Date(mref.ano, mref.mes - 1, 1).getDay();
        const occ = expandirMesCal(d, mref.ano, mref.mes); const porDia = {}; occ.forEach(x => { (porDia[x.dia] = porDia[x.dia] || []).push(x); });
        const dow = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']; const cells = [];
        for (let i = 0; i < first; i++) cells.push(<div key={'e' + i} />);
        for (let dia = 1; dia <= nd; dia++) { const evs = porDia[dia] || []; const isHoje = (mref.ano === hoje.getFullYear() && mref.mes === hoje.getMonth() + 1 && dia === hoje.getDate());
          cells.push(<div key={dia} style={{ minHeight: 76, border: '1px solid #eef2f7', borderRadius: 8, padding: '3px 4px', overflow: 'hidden', background: isHoje ? '#eff6ff' : '#fff' }}>
            <div style={{ fontSize: 11, fontWeight: isHoje ? 800 : 700, color: isHoje ? '#2563eb' : '#334' }}>{dia}</div>
            {evs.map((e, i) => { const off = e.status === 'inativo'; const recorrente = ['semanal', 'quinzenal', 'mensal'].includes(e.recorrencia); return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 2 }}>
                <div onClick={() => setEdit(e.id)} title={e.nome + (off ? ' (suspenso)' : '') + (e.descricao ? ' — ' + e.descricao : '')} style={{ flex: 1, minWidth: 0, fontSize: 10, fontWeight: 700, color: off ? '#64748b' : '#fff', background: off ? '#e5e7eb' : (e.cor || '#2563eb'), borderRadius: 5, padding: '1px 5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer', textDecoration: off ? 'line-through' : 'none' }}>{off ? '⏸ ' : (e.no_trade ? '🛒 ' : '')}{e.nome}</div>
                {gestao && recorrente && e._data && <button onClick={ev => { ev.stopPropagation(); pularData(e.id, e._data); }} title="Não ocorre neste dia (pular)" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#cbd5e1', fontSize: 11, lineHeight: 1, padding: '0 1px' }}>✕</button>}
              </div>
            ); })}
          </div>);
        }
        return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4 }}>{dow.map(w => <div key={w} style={{ textAlign: 'center', fontSize: 10.5, fontWeight: 800, color: '#94a3b8' }}>{w}</div>)}{cells}</div>;
      })()}
      <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 8 }}>🛒 = aparece no Trade · clique num evento para editar.</div>
    </div> : tipos.map(t => <div key={t} style={s.card}>
      <h4 style={{ marginTop: 0 }}>{CAL_TIPON[t] || t} <span style={{ fontWeight: 400, color: '#aaa', fontSize: 12 }}>· {grupos[t].length}</span></h4>
      <div style={{ display: 'grid', gap: 8 }}>
        {grupos[t].map(e => <div key={e.id} style={{ borderTop: '1px solid #f3f3f3', paddingTop: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', opacity: e.status === 'inativo' ? .55 : 1 }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div><b>{e.cor ? <span style={{ color: e.cor }}>● </span> : ''}{e.nome}</b> {e.status === 'inativo' ? <span style={{ fontSize: 10.5, fontWeight: 700, color: '#64748b', background: '#e5e7eb', padding: '1px 7px', borderRadius: 999 }}>⏸ suspenso</span> : ''} {e.categoria ? <span style={{ fontSize: 11, color: '#64748b', background: '#f1f5f9', padding: '1px 7px', borderRadius: 999 }}>{e.categoria}</span> : ''} {e.no_trade ? <span style={{ fontSize: 10.5, fontWeight: 700, color: '#1E874B', background: '#E6F4EC', padding: '1px 7px', borderRadius: 999 }}>🛒 Trade</span> : <span style={{ fontSize: 10.5, color: '#94a3b8', background: '#f1f5f9', padding: '1px 7px', borderRadius: 999 }}>interno</span>}</div>
            <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>🗓️ {quandoTxt(e)}{e.patrocinavel ? ` · 💰 patrocinável${e.preco ? ' ' + brl(e.preco) : ''}` : ' · não patrocinável'}{e.patrocinador_nome ? ` · 🏷️ ${e.patrocinador_nome}` : ''}</div>
            {e.descricao && <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>{e.descricao}</div>}
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {e.tem_comprov ? <button onClick={() => verComprov(e.id)} style={{ ...s.mv, color: '#1E874B' }}>✅ ver comprovação</button> : null}
            {gestao && <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>📷 {e.tem_comprov ? 'trocar' : 'comprovação'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={ev => subirComprov(e.id, ev.target.files[0])} /></label>}
            {gestao && <button onClick={() => suspender(e)} style={{ ...s.mv, color: e.status === 'inativo' ? '#1E874B' : '#B7791F' }} title={e.status === 'inativo' ? 'reativar (volta pro portal)' : 'suspender a ação toda (sai do portal)'}>{e.status === 'inativo' ? '▶ reativar' : '⏸ suspender'}</button>}
            {gestao && <button onClick={() => setEdit(e.id)} style={s.mv}>✏️</button>}
            {gestao && <button onClick={() => del(e.id)} style={{ ...s.mv, color: '#B91C1C' }}>✕</button>}
          </div>
        </div>)}
      </div>
    </div>)}
    {!d.length && <div style={s.card}>Nenhum evento ainda. Clique em <b>+ Novo evento</b> (ex.: "Segunda do Suplemento", semanal).</div>}
    {edit && <CalEditor API={API} id={edit === 'novo' ? null : edit} evento={edit === 'novo' ? null : d.find(x => x.id === edit)} onClose={() => { setEdit(null); carregar(); }} onSaved={carregar} />}
  </div>;
}
// CRM proativo: vincula classificação(ões) do Alpha → mostra as marcas-alvo + status do contato (cadastrável).
// Genérico: tipo = 'evento' | 'plano' | 'espaco'. Auto-persiste (precisa do id do alvo salvo).
function CrmClassif({ API, tipo, id }) {
  const [value, setValue] = useState(null);
  const [q, setQ] = useState(''); const [res, setRes] = useState([]); const [buscando, setBuscando] = useState(false);
  const [aberta, setAberta] = useState(null); const [marcas, setMarcas] = useState({}); const [edit, setEdit] = useState(null);
  useEffect(() => { API.get(`/trademkt/crm/${tipo}/${id}/classificacoes`).then(r => setValue(r.data.classificacoes || [])).catch(() => setValue([])); }, [API, tipo, id]);
  const persist = next => { setValue(next); API.put(`/trademkt/crm/${tipo}/${id}/classificacoes`, { classificacoes: next }).catch(() => { }); };
  const buscar = () => { if (q.trim().length < 2) { setRes([]); return; } setBuscando(true); API.get('/trademkt/erp/escopo?tipo=classificacao&q=' + encodeURIComponent(q.trim())).then(r => setRes(r.data.itens || [])).catch(() => setRes([])).finally(() => setBuscando(false)); };
  const add = c => { if (!(value || []).some(x => String(x.classificacao_id) === String(c.id))) persist([...(value || []), { classificacao_id: String(c.id), nome: c.nome }]); setQ(''); setRes([]); };
  const rm = cid => persist((value || []).filter(x => String(x.classificacao_id) !== String(cid)));
  const verMarcas = cid => { if (aberta === cid) { setAberta(null); return; } setAberta(cid); if (!marcas[cid]) API.get(`/trademkt/erp/classificacao/${cid}/marcas`).then(r => setMarcas(m => ({ ...m, [cid]: r.data.marcas || [] }))).catch(() => setMarcas(m => ({ ...m, [cid]: [] }))); };
  const salvarContato = () => { const f = edit; API.put('/trademkt/marcas/contato/' + f.fabricante_id, { marca_nome: f.marca, email: f.email, whatsapp: f.whatsapp, responsavel: f.responsavel }).then(() => { setMarcas(m => { const c = { ...m }; Object.keys(c).forEach(k => c[k] = c[k].map(x => String(x.fabricante_id) === String(f.fabricante_id) ? { ...x, email: f.email, whatsapp: f.whatsapp, responsavel: f.responsavel, tem_contato: !!(f.email || f.whatsapp) } : x)); return c; }); setEdit(null); }).catch(er => alert(er.response?.data?.erro || 'Erro.')); };
  return (
    <div style={{ border: '1px solid #eef0f4', borderRadius: 10, padding: '10px 12px', background: '#FBFDFB' }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0D9488' }}>📨 Avisar marcas por classificação <span style={{ fontWeight: 400, color: '#94a3b8' }}>(CRM proativo)</span></div>
      <div style={{ fontSize: 11, color: '#94a3b8', margin: '2px 0 6px' }}>Vincule classificações do Alpha. O sistema acha as <b>marcas</b> que vendem aquela classificação pra oferecer a oportunidade (e-mail). Marcas sem contato aparecem com ⚠️ — cadastre o e-mail de trade.</div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } }} placeholder="buscar classificação (ex.: suplemento, protetor solar)…" style={{ ...s.inp, flex: 1 }} />
        <button onClick={buscar} style={s.btnMini}>{buscando ? '…' : '🔎'}</button>
      </div>
      {res.length > 0 && <div style={{ border: '1px solid #eee', borderRadius: 8, maxHeight: 140, overflowY: 'auto', marginBottom: 6 }}>
        {res.map(c => <div key={c.id} onClick={() => add(c)} style={{ padding: '5px 8px', fontSize: 12.5, cursor: 'pointer', borderBottom: '1px solid #f4f4f4' }}>+ {c.nome}</div>)}
      </div>}
      {value !== null && value.length === 0 && <div style={{ fontSize: 12, color: '#bbb' }}>Nenhuma classificação vinculada.</div>}
      {(value || []).map(c => (
        <div key={c.classificacao_id} style={{ borderTop: '1px solid #f2f2f2', padding: '6px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <b>{c.nome}</b>
            <button onClick={() => verMarcas(c.classificacao_id)} style={{ ...s.mv, padding: '2px 7px' }}>{aberta === c.classificacao_id ? 'ocultar marcas' : 'ver marcas'}</button>
            <button onClick={() => rm(c.classificacao_id)} style={{ ...s.mv, padding: '2px 7px', marginLeft: 'auto' }}>✕</button>
          </div>
          {aberta === c.classificacao_id && <div style={{ marginTop: 6, paddingLeft: 8 }}>
            {!marcas[c.classificacao_id] ? <span style={{ fontSize: 11, color: '#aaa' }}>carregando marcas…</span>
              : marcas[c.classificacao_id].length === 0 ? <span style={{ fontSize: 11, color: '#aaa' }}>nenhuma marca encontrada (ERP sem compras nessa classificação).</span>
                : marcas[c.classificacao_id].map(mk => (
                  <div key={mk.fabricante_id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '3px 0' }}>
                    <span>{mk.tem_contato ? '✅' : '⚠️'}</span>
                    <span style={{ flex: 1 }}>{mk.marca} <span style={{ color: '#bbb' }}>· {mk.produtos} prod.</span>{mk.email ? <span style={{ color: '#64748b' }}> · {mk.email}</span> : <span style={{ color: '#B7791F' }}> · sem contato</span>}</span>
                    <button onClick={() => setEdit({ fabricante_id: mk.fabricante_id, marca: mk.marca, email: mk.email || '', whatsapp: mk.whatsapp || '', responsavel: mk.responsavel || '' })} style={{ ...s.mv, padding: '2px 7px' }}>{mk.tem_contato ? '✎' : '+ contato'}</button>
                  </div>
                ))}
          </div>}
        </div>
      ))}
      {edit && <div style={s.overlay} onClick={() => setEdit(null)}><div style={{ ...s.modal, maxWidth: 420 }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Contato de trade · {edit.marca}</div>
        <div style={{ display: 'grid', gap: 8 }}>
          <label style={s.lbl}>E-mail<input value={edit.email} onChange={e => setEdit({ ...edit, email: e.target.value })} placeholder="trade@marca.com" style={s.inp} /></label>
          <label style={s.lbl}>WhatsApp <span style={{ fontWeight: 400, color: '#94a3b8' }}>(fase futura)</span><input value={edit.whatsapp} onChange={e => setEdit({ ...edit, whatsapp: e.target.value })} placeholder="(75) 9…." style={s.inp} /></label>
          <label style={s.lbl}>Responsável<input value={edit.responsavel} onChange={e => setEdit({ ...edit, responsavel: e.target.value })} placeholder="nome do contato" style={s.inp} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button onClick={() => setEdit(null)} style={s.btnMini}>Cancelar</button><button onClick={salvarContato} style={s.btn}>Salvar contato</button></div>
        </div>
      </div></div>}
    </div>
  );
}

// Gerenciador do banco de frases de efeito (adicionar / remover as suas)
function FrasesModal({ API, onClose }) {
  const [lista, setLista] = useState([]); const [nova, setNova] = useState({ texto: '', sub: '' });
  const carregar = useCallback(() => API.get('/trademkt/crm/frases').then(r => setLista(r.data.frases || [])).catch(() => { }), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  const add = () => { if (!nova.texto.trim()) return; API.post('/trademkt/crm/frases', nova).then(() => { setNova({ texto: '', sub: '' }); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro.')); };
  const del = fid => { if (window.confirm('Remover esta frase do banco?')) API.delete('/trademkt/crm/frases/' + fid).then(carregar); };
  return <div style={s.overlay} onClick={onClose}><div style={{ ...s.modal, maxWidth: 560 }} onClick={e => e.stopPropagation()}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}><b style={{ fontSize: 15 }}>🗂️ Banco de frases de efeito</b><button onClick={onClose} style={s.btnMini}>✕</button></div>
    <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 8 }}>Use <b>{'{marca}'}</b> onde entra o nome da marca. O <b>título</b> é a frase grande; a <b>intro</b> é a linha de apoio.</div>
    <div style={{ border: '1px solid #eef0f4', borderRadius: 10, padding: 10, marginBottom: 10, display: 'grid', gap: 6 }}>
      <input value={nova.texto} onChange={e => setNova(x => ({ ...x, texto: e.target.value }))} placeholder="Título (ex.: A {marca} na trend que o cliente já segue)" style={s.inp} />
      <input value={nova.sub} onChange={e => setNova(x => ({ ...x, sub: e.target.value }))} placeholder="Intro (opcional)" style={s.inp} />
      <div style={{ textAlign: 'right' }}><button onClick={add} style={s.btn}>+ Adicionar frase</button></div>
    </div>
    <div style={{ maxHeight: '48vh', overflowY: 'auto' }}>
      {lista.map(f => <div key={f.id} style={{ borderTop: '1px solid #f2f2f2', padding: '7px 0', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 13 }}><b>{f.texto}</b>{f.sub ? <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{f.sub}</div> : null}</div>
        <button onClick={() => del(f.id)} style={{ ...s.mv, color: '#B91C1C', alignSelf: 'start' }}>✕</button>
      </div>)}
      {lista.length === 0 && <div style={s.vazio}>Nenhuma frase ainda.</div>}
    </div>
  </div></div>;
}

// Disparo do CRM (e-mail): config de agendamento + envio manual + log. Genérico (tipo/id); só quando o alvo já existe.
function CrmOutreach({ API, tipo, id }) {
  const [cfg, setCfg] = useState(null); const [alvos, setAlvos] = useState([]); const [agendavel, setAgendavel] = useState(false); const [livres, setLivres] = useState(null); const [frases, setFrases] = useState([]);
  const [res, setRes] = useState(null); const [enviando, setEnviando] = useState(false); const [log, setLog] = useState([]);
  const [prev, setPrev] = useState(null); const [gerir, setGerir] = useState(false);  // html da prévia (modal) / gerir banco
  const carregar = useCallback(() => {
    API.get(`/trademkt/crm/${tipo}/${id}/outreach`).then(r => { setCfg(r.data.config || { ativo: 0, dias_antes: 15, recorrente: 1, intervalo_dias: 15, so_com_estoque: 1 }); setAlvos(r.data.alvos || []); setAgendavel(!!r.data.agendavel); setLivres(r.data.livres != null ? r.data.livres : null); setFrases(r.data.frases || []); }).catch(() => setCfg({ ativo: 0, dias_antes: 15, recorrente: 1, intervalo_dias: 15, so_com_estoque: 1 }));
    API.get(`/trademkt/crm/${tipo}/${id}/outreach/log`).then(r => setLog(r.data.log || [])).catch(() => { });
  }, [API, tipo, id]);
  useEffect(() => { carregar(); }, [carregar]);
  if (!cfg) return null;
  const save = patch => { const n = { ...cfg, ...patch }; setCfg(n); API.put(`/trademkt/crm/${tipo}/${id}/outreach`, n).catch(() => { }); };
  const enviar = () => { setEnviando(true); API.post(`/trademkt/crm/${tipo}/${id}/outreach/enviar`, {}).then(r => { setRes(r.data); carregar(); }).catch(e => setRes({ erro: e.response?.data?.erro || 'Erro.' })).finally(() => setEnviando(false)); };
  const verPrevia = () => API.get(`/trademkt/crm/${tipo}/${id}/outreach/preview`).then(r => setPrev(r.data.html || '')).catch(() => setPrev('<div style="padding:24px;font-family:Arial">Erro ao gerar prévia.</div>'));
  const rotulo = tipo === 'plano' ? 'plano' : tipo === 'espaco' ? 'espaço' : 'evento';
  return (
    <div style={{ border: '1px solid #eef0f4', borderRadius: 10, padding: '10px 12px', background: '#FBFDFB' }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0D9488' }}>📧 Disparo de oportunidade (e-mail)</div>
      <div style={{ fontSize: 11, color: '#94a3b8', margin: '2px 0 6px' }}><b>{alvos.length}</b> marca(s) com e-mail cadastrado seriam avisadas (das classificações salvas). Cadastre contatos em “ver marcas” acima e <b>salve o {rotulo}</b> pra atualizar.</div>
      {tipo === 'espaco' ? <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={!!cfg.ativo} onChange={e => save({ ativo: e.target.checked ? 1 : 0 })} /> Avisar recorrente</label>
        <label style={s.lbl}>A cada (dias)<input type="number" min="1" value={cfg.intervalo_dias || 15} onChange={e => save({ intervalo_dias: Number(e.target.value) || 15 })} style={{ ...s.inp, width: 72 }} /></label>
        <label style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={cfg.so_com_estoque !== 0} onChange={e => save({ so_com_estoque: e.target.checked ? 1 : 0 })} /> só com vaga livre</label>
        {livres != null && <span style={{ fontSize: 11, color: livres > 0 ? '#1E874B' : '#B91C1C', fontWeight: 600 }}>{livres} vaga(s) livre(s) agora</span>}
      </div> : agendavel ? <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={!!cfg.ativo} onChange={e => save({ ativo: e.target.checked ? 1 : 0 })} /> Avisar automaticamente</label>
        <label style={s.lbl}>Dias antes<input type="number" min="1" value={cfg.dias_antes || 15} onChange={e => save({ dias_antes: Number(e.target.value) || 15 })} style={{ ...s.inp, width: 72 }} /></label>
        <span style={{ fontSize: 11, color: '#94a3b8' }}>{cfg.ativo ? `o robô avisa ${cfg.dias_antes || 15} dia(s) antes` : 'automático desligado'}</span>
      </div> : <div style={{ fontSize: 11, color: '#94a3b8' }}>Sem data fixa — o aviso é por <b>disparo manual</b> (botão abaixo).</div>}
      <div style={{ ...s.lbl, marginTop: 6 }}>Frase de efeito <span style={{ fontWeight: 400, color: '#94a3b8' }}>(título do e-mail)</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <select value={cfg.frase_id || ''} onChange={e => save({ frase_id: e.target.value || null })} style={{ ...s.inp, flex: 1 }}>
            <option value="">🎲 Aleatória (varia a cada envio)</option>
            {frases.map(f => <option key={f.id} value={f.id}>{f.texto.replace('{marca}', 'sua marca')}</option>)}
          </select>
          <button onClick={() => setGerir(true)} style={s.btnMini} title="gerenciar banco de frases">🗂️ banco</button>
        </div>
      </div>
      <label style={{ ...s.lbl, marginTop: 6 }}>Mensagem extra <span style={{ fontWeight: 400, color: '#94a3b8' }}>(opcional, entra no e-mail)</span><textarea value={cfg.mensagem || ''} onChange={e => setCfg({ ...cfg, mensagem: e.target.value })} onBlur={e => save({ mensagem: e.target.value })} rows={2} placeholder="algo a mais pro e-mail…" style={{ ...s.inp, resize: 'vertical' }} /></label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
        <button onClick={enviar} disabled={enviando || !alvos.length} style={{ ...s.btn, opacity: (enviando || !alvos.length) ? .5 : 1 }}>{enviando ? 'enviando…' : '📧 Enviar oportunidade agora'}</button>
        <button onClick={verPrevia} style={s.btnMini}>👁️ Prévia do e-mail</button>
        {res && !res.erro && <span style={{ fontSize: 12, color: '#1E874B' }}>✅ {res.enviados} enviado(s){res.pulados ? ` · ${res.pulados} já avisado(s)` : ''}{res.semContato ? ' · nenhuma marca com e-mail' : ''}</span>}
        {res && res.erro && <span style={{ fontSize: 12, color: '#B91C1C' }}>{res.erro}</span>}
      </div>
      {log.length > 0 && <div style={{ marginTop: 8, fontSize: 11.5, color: '#64748b' }}>Últimos envios: {log.slice(0, 6).map((l, i) => <span key={i}>{i ? ' · ' : ''}{l.marca_nome} <span style={{ color: l.status === 'ok' ? '#1E874B' : '#B91C1C' }}>{l.status === 'ok' ? '✓' : '✗'}</span></span>)}</div>}
      {gerir && <FrasesModal API={API} onClose={() => { setGerir(false); carregar(); }} />}
      {prev != null && <div style={s.overlay} onClick={() => setPrev(null)}><div style={{ ...s.modal, maxWidth: 640, padding: 0, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #eef0f4' }}><b style={{ fontSize: 14 }}>👁️ Prévia do e-mail</b><button onClick={() => setPrev(null)} style={s.btnMini}>✕</button></div>
        <iframe title="prévia" srcDoc={prev} style={{ width: '100%', height: '70vh', border: 'none', display: 'block' }} />
      </div></div>}
    </div>
  );
}

function CalEditor({ API, id: idInicial, evento, onClose, onSaved }) {
  const [id, setId] = useState(idInicial);
  const [e, setE] = useState(evento || { nome: '', tipo: 'tematico', categoria: '', recorrencia: 'semanal', dia_semana: 1, dia_mes: 1, data: '', data_ini: '', data_fim: '', descricao: '', cor: '#2E5C9E', no_trade: 1, patrocinavel: 1, preco: '', status: 'ativo', excecoes: [], lojas: (evento && evento.lojas) || [] });
  const [novaExc, setNovaExc] = useState('');
  const [espacos, setEspacos] = useState([]); const [posicoes, setPosicoes] = useState([]); const [buscaPos, setBuscaPos] = useState('');
  const [lojasAll, setLojasAll] = useState([]); // lojas p/ escolher quais participam da ação
  const [acoes, setAcoes] = useState([]); // ações de marketing penduradas neste tema (programacao_id)
  const [soTema, setSoTema] = useState(null); // sell-out consolidado do tema
  const set = (k, v) => setE(x => ({ ...x, [k]: v }));
  const carregarLinks = useCallback(aid => API.get(`/trademkt/portal/calendario/${aid}/espacos`).then(r => setEspacos(r.data.espacos)).catch(() => { }), [API]);
  useEffect(() => { API.get('/trademkt/portal/posicoes').then(r => setPosicoes(r.data.posicoes || [])).catch(() => { }); API.get('/compras/lojas').then(r => setLojasAll(r.data.lojas || [])).catch(() => { }); if (id) carregarLinks(id); }, [API, id, carregarLinks]);
  useEffect(() => { if (id) { API.get('/mkt/agenda', { params: { programacao_id: id } }).then(r => setAcoes(r.data.itens || [])).catch(() => {}); API.get(`/mkt/programacao/${id}/sellout`).then(r => setSoTema(r.data)).catch(() => setSoTema(null)); } }, [API, id]);
  // Abriu por id (clique numa programação do calendário) sem o objeto: carrega os campos pra não salvar em branco.
  useEffect(() => {
    if (idInicial && !evento) API.get('/trademkt/portal/calendario').then(r => {
      const f = (r.data.eventos || []).find(x => x.id === idInicial);
      if (f) setE({ nome: f.nome || '', tipo: f.tipo || 'tematico', categoria: f.categoria || '', recorrencia: f.recorrencia || 'semanal', dia_semana: f.dia_semana ?? 1, dia_mes: f.dia_mes ?? 1, data: f.data || '', data_ini: f.data_ini || '', data_fim: f.data_fim || '', descricao: f.descricao || '', cor: f.cor || '#2E5C9E', no_trade: f.no_trade ? 1 : 0, patrocinavel: f.patrocinavel ? 1 : 0, preco: f.preco ?? '', status: f.status || 'ativo', excecoes: f.excecoes || [], lojas: f.lojas || [] });
    }).catch(() => {});
  }, [API, idInicial, evento]);
  const salvar = () => {
    if (!e.nome.trim()) return alert('Dê um nome ao evento.');
    const body = { ...e, patrocinavel: e.patrocinavel ? 1 : 0, no_trade: e.no_trade ? 1 : 0 };
    if (id) return API.put('/trademkt/portal/calendario/' + id, body).then(onSaved).catch(er => alert(er.response?.data?.erro || 'Erro.'));
    return API.post('/trademkt/portal/calendario', body).then(r => { setId(r.data.id); onSaved(); }).catch(er => alert(er.response?.data?.erro || 'Erro.'));
  };
  const excluirEvento = () => {
    if (!id) return;
    if (!window.confirm(`Excluir o evento "${e.nome}"?\nRemove a recorrência e os vínculos. Não dá pra desfazer.\n\n(Para só suspender, use o Status Inativo. Para pular um dia, use "Datas em que não ocorre".)`)) return;
    API.delete('/trademkt/portal/calendario/' + id).then(() => { onSaved(); onClose(); }).catch(er => alert(er.response?.data?.erro || 'Erro ao excluir.'));
  };
  const togglePular = (data, pular) => { if (!id || !data) return; API.post(`/trademkt/portal/calendario/${id}/pular`, { data: String(data).slice(0, 10), pular }).then(r => { set('excecoes', r.data.excecoes || []); if (pular) setNovaExc(''); onSaved && onSaved(); }).catch(er => alert(er.response?.data?.erro || 'Erro.')); };
  const addEspaco = pid => { const q = window.prompt('Quantidade desta posição:', '1'); if (q === null) return; API.post(`/trademkt/portal/calendario/${id}/espacos`, { espaco_id: pid, quantidade: Math.max(1, Number(q) || 1) }).then(() => carregarLinks(id)); };
  const rmEspaco = lid => API.delete(`/trademkt/portal/calendario/${id}/espacos/${lid}`).then(() => carregarLinks(id));
  const qtdEspaco = (lid, q) => API.put(`/trademkt/portal/calendario/${id}/espacos/${lid}`, { quantidade: Math.max(1, Number(q) || 1) }).then(() => carregarLinks(id));
  const [sell, setSell] = useState(null);
  const [slogTem, setSlogTem] = useState(!!(evento && evento.tem_slogan)); const [slogVer, setSlogVer] = useState(0);
  const subirSlogan = file => { if (!file) return; const r = new FileReader(); r.onload = () => API.post(`/trademkt/portal/calendario/${id}/slogan`, { foto: r.result, mime: file.type }).then(() => { setSlogTem(true); setSlogVer(v => v + 1); onSaved(); }); r.readAsDataURL(file); };
  const apurar = () => { setSell('...'); API.get(`/trademkt/portal/calendario/${id}/sellout`).then(r => setSell(r.data)).catch(() => setSell({ erro: true })); };
  const addRef = x => { if (!(e.escopo_ref || []).some(r => String(r.id) === String(x.id))) set('escopo_ref', [...(e.escopo_ref || []), x]); };
  const rmRef = i => set('escopo_ref', (e.escopo_ref || []).filter((_, k) => k !== i));
  const toggleLojaPart = lid => set('lojas', (e.lojas || []).includes(lid) ? (e.lojas || []).filter(x => x !== lid) : [...(e.lojas || []), lid]);
  const rec = e.recorrencia;
  return <div onClick={onClose} style={s.overlay}><div onClick={ev => ev.stopPropagation()} style={{ ...s.modal, maxWidth: 560, overflowX: 'hidden' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}><b style={{ fontSize: 15 }}>🗓️ {id ? 'Editar' : 'Novo'} evento</b><button onClick={onClose} style={s.btnMini}>✕</button></div>
    <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
      <label style={s.lbl}>Nome<input value={e.nome} onChange={ev => set('nome', ev.target.value)} placeholder="ex.: Segunda do Suplemento" style={s.inp} /></label>
      {id && <div style={s.lbl}><span>🎨 Arte / slogan da ação <span style={{ fontWeight: 400, color: '#94a3b8' }}>(aparece no topo do mês no portal)</span></span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
          {slogTem ? <Anexo key={slogVer} API={API} direct={false} url={`/trademkt/portal/calendario/${id}/slogan`} mime="image/jpeg" /> : null}
          <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>🖼️ {slogTem ? 'trocar' : 'subir'} slogan<input type="file" accept="image/*" style={{ display: 'none' }} onChange={ev => subirSlogan(ev.target.files[0])} /></label>
        </div></div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={s.lbl}>Tipo<select value={e.tipo} onChange={ev => set('tipo', ev.target.value)} style={s.inp}><option value="tematico">Dia temático (recorrente)</option><option value="acao">Ação da rede (data)</option><option value="campanha">Campanha (período)</option></select></label>
        <label style={s.lbl}>Categoria<select value={e.categoria || ''} onChange={ev => set('categoria', ev.target.value)} style={s.inp}>
          <option value="">— selecione —</option>
          {[['postagem', '📱 Postagem'], ['acao', '🎯 Ação'], ['evento', '🎪 Evento'], ['campanha', '📢 Campanha'], ['acao_fornecedor', '🤝 Ação c/ fornecedor'], ['execucao', '🏠 Execução (uso interno)']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          {e.categoria && !['postagem', 'acao', 'evento', 'campanha', 'acao_fornecedor', 'execucao'].includes(e.categoria) && <option value={e.categoria}>{e.categoria} (antigo)</option>}
        </select></label>
        <label style={s.lbl}>Cor<input type="color" value={e.cor || '#2E5C9E'} onChange={ev => set('cor', ev.target.value)} style={{ ...s.inp, width: 54, padding: 2 }} /></label>
      </div>
      {e.tipo === 'tematico' ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={s.lbl}>Recorrência<select value={rec} onChange={ev => set('recorrencia', ev.target.value)} style={s.inp}><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option></select></label>
        {(rec === 'semanal' || rec === 'quinzenal') && <label style={s.lbl}>Dia da semana<select value={e.dia_semana} onChange={ev => set('dia_semana', Number(ev.target.value))} style={s.inp}>{DOW.map((d, i) => <option key={i} value={i}>{d}</option>)}</select></label>}
        {rec === 'mensal' && <label style={s.lbl}>Dia do mês<input type="number" min="1" max="31" value={e.dia_mes} onChange={ev => set('dia_mes', Number(ev.target.value))} style={{ ...s.inp, width: 80 }} /></label>}
      </div> : e.tipo === 'acao' ? <label style={s.lbl}>Data<input type="date" value={(e.data || '').slice(0, 10)} onChange={ev => set('data', ev.target.value)} style={s.inp} /></label>
        : <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><label style={{ ...s.lbl, flex: '1 1 150px' }}>Início<input type="date" value={(e.data_ini || '').slice(0, 10)} onChange={ev => set('data_ini', ev.target.value)} style={s.inp} /></label><label style={{ ...s.lbl, flex: '1 1 150px' }}>Fim<input type="date" value={(e.data_fim || '').slice(0, 10)} onChange={ev => set('data_fim', ev.target.value)} style={s.inp} /></label></div>}
      {e.tipo === 'tematico' && <div><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><label style={{ ...s.lbl, flex: '1 1 150px' }}>Começa em <span style={{ fontWeight: 400, color: '#94a3b8' }}>(opcional)</span><input type="date" value={(e.data_ini || '').slice(0, 10)} onChange={ev => set('data_ini', ev.target.value)} style={s.inp} /></label><label style={{ ...s.lbl, flex: '1 1 150px' }}>Termina em <span style={{ fontWeight: 400, color: '#94a3b8' }}>(opcional)</span><input type="date" value={(e.data_fim || '').slice(0, 10)} onChange={ev => set('data_fim', ev.target.value)} style={s.inp} /></label></div>
        <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 3 }}>Vazio = recorre sem data de fim. Preencha <b>Termina em</b> pra <b>encerrar a recorrência</b> nessa data (mantém o histórico).</div></div>}
      {e.tipo === 'tematico' && (id ? <div style={{ background: '#FFFBEB', border: '1px solid #FDE8B8', borderRadius: 8, padding: '8px 10px' }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#92400e' }}>📅 Datas em que NÃO ocorre <span style={{ fontWeight: 400, color: '#b08440' }}>(pula só esse dia, a recorrência segue)</span></div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
          <input type="date" value={novaExc} onChange={ev => setNovaExc(ev.target.value)} style={{ ...s.inp, width: 170 }} />
          <button type="button" disabled={!novaExc} onClick={() => togglePular(novaExc, true)} style={{ ...s.mv, borderColor: '#E8730C', color: '#B45309', opacity: novaExc ? 1 : .5 }}>+ pular esta data</button>
        </div>
        {(e.excecoes || []).length ? <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {[...(e.excecoes || [])].sort().map(dx => <span key={dx} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, background: '#fff', border: '1px solid #FDE8B8', borderRadius: 999, padding: '2px 8px', color: '#92400e' }}>{String(dx).split('-').reverse().join('/')}<button type="button" title="retomar (volta a ocorrer)" onClick={() => togglePular(dx, false)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#c0392b', fontSize: 12, lineHeight: 1 }}>✕</button></span>)}
        </div> : <div style={{ fontSize: 11, color: '#b08440', marginTop: 6 }}>Nenhuma data pulada. Dica: no calendário, clique no dia e use <b>⊘ pular este dia</b> no evento — ou adicione a data acima.</div>}
      </div> : <div style={{ fontSize: 11.5, color: '#94a3b8' }}>💡 Salve o evento pra poder pular datas específicas da recorrência.</div>)}
      <label style={s.lbl}>Descrição<textarea value={e.descricao || ''} onChange={ev => set('descricao', ev.target.value)} rows={2} placeholder="o que é, o que a marca ganha patrocinando esse dia…" style={{ ...s.inp, resize: 'vertical' }} /></label>
      <div style={s.lbl}>
        <span>🏬 Lojas que participam <span style={{ fontWeight: 400, color: '#94a3b8' }}>(vazio = todas)</span></span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
          {lojasAll.map(l => { const on = (e.lojas || []).includes(l.id); return (
            <button type="button" key={l.id} onClick={() => toggleLojaPart(l.id)} style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 9px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${on ? '#0E7C5A' : '#d7e3dd'}`, background: on ? '#E6F4EC' : '#fff', color: on ? '#0E7C5A' : '#64748b' }}>{on ? '✓ ' : ''}{l.nome}</button>); })}
        </div>
        {(e.lojas || []).length > 0 && <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 3 }}>Só essas lojas aparecem pra avaliar no Supervisão. Deixe vazio pra incluir todas.</div>}
      </div>
      <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', background: e.no_trade ? '#E6F4EC' : '#f1f5f9', padding: '8px 10px', borderRadius: 8 }}><input type="checkbox" checked={!!e.no_trade} onChange={ev => set('no_trade', ev.target.checked)} /><b>Aparece no Trade</b> — pode ser comercializado (o fornecedor vê e patrocina)</label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {e.no_trade && <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={!!e.patrocinavel} onChange={ev => set('patrocinavel', ev.target.checked)} />Patrocinável</label>}
        {e.no_trade && e.patrocinavel ? <label style={s.lbl}>Investimento sugerido R$<input type="number" step="0.01" value={e.preco || ''} onChange={ev => set('preco', ev.target.value)} placeholder="99,90" style={{ ...s.inp, width: 120 }} /></label> : null}
        <label style={s.lbl}>Status<select value={e.status || 'ativo'} onChange={ev => set('status', ev.target.value)} style={s.inp}><option value="ativo">✅ Ativo</option><option value="inativo">⏸ Inativo (suspenso)</option></select></label>
      </div>
      <div style={{ fontSize: 11, color: '#64748b', background: '#FBFBFD', border: '1px solid #eef0f4', borderRadius: 8, padding: '7px 10px' }}>
        ⏸ <b>Para suspender a ação toda agora</b> (ex.: parar o "{e.nome || 'Oferta Delivery'}" de todas as semanas), mude o <b>Status para Inativo</b> — sai do portal na hora, sem precisar mexer dia a dia. Para <b>encerrar só a partir de uma data</b>, preencha <b>Termina em</b> acima.
      </div>
      {e.no_trade && id ? <CrmClassif API={API} tipo="evento" id={id} /> : (e.no_trade ? <div style={{ fontSize: 11.5, color: '#94a3b8' }}>💡 Salve o evento pra vincular classificações e avisar as marcas (CRM).</div> : null)}
      {e.no_trade && id ? <CrmOutreach API={API} tipo="evento" id={id} /> : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button onClick={salvar} style={{ ...s.btn, flex: 1 }}>💾 Salvar evento</button>
        {id && <button onClick={excluirEvento} title="Excluir o evento inteiro" style={{ ...s.btn, flex: '0 0 auto', background: '#fff', color: '#C0392B', border: '1px solid #C0392B' }}>🗑 Excluir</button>}
      </div>

      {/* Ações de marketing deste tema — a execução pendurada no tema (programacao_id). Não encosta no Trade. */}
      {id ? <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>📣 Ações de marketing deste tema {acoes.length ? <span style={{ fontWeight: 400, color: '#94a3b8' }}>({acoes.length})</span> : null}</div>
          <button type="button" onClick={() => {
            const atipo = ['postagem', 'acao', 'evento', 'campanha', 'acao_fornecedor', 'execucao'].includes(e.categoria) ? e.categoria : 'acao';
            const pf = { titulo: e.nome || '', tipo: atipo, data_ini: (e.data || e.data_ini || '').slice(0, 10) || new Date().toISOString().slice(0, 10), programacao_id: id };
            try { sessionStorage.setItem('mkt_nova_acao', JSON.stringify(pf)); } catch (err) {}
            window.dispatchEvent(new CustomEvent('mutti-nav', { detail: 'mkt-calendario' }));
          }} style={{ ...s.btn, background: '#E8730C', padding: '6px 10px', fontSize: 12 }}>+ Nova ação</button>
        </div>
        {soTema && soTema.temCaderno && soTema.erp && <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', background: '#F0FDF4', border: '1px solid #c7ead6', borderRadius: 10, padding: '8px 12px', marginBottom: 8 }}>
          <div><div style={{ fontSize: 10.5, color: '#64748b' }}>📈 Sell-out do tema</div><div style={{ fontSize: 15, fontWeight: 800, color: '#15803d' }}>{brl(soTema.venda || 0)}</div></div>
          <div><div style={{ fontSize: 10.5, color: '#64748b' }}>Unidades</div><div style={{ fontSize: 15, fontWeight: 800, color: '#0E7C5A' }}>{(soTema.unidades || 0).toLocaleString('pt-BR')}</div></div>
          <div style={{ fontSize: 10.5, color: '#94a3b8', alignSelf: 'center' }}>soma das {(soTema.acoes || []).length} ação(ões) com caderno vinculado</div>
        </div>}
        {acoes.map(ac => <div key={ac.id} onClick={() => { try { sessionStorage.setItem('mkt_abrir_acao', ac.id); } catch (err) {} window.dispatchEvent(new CustomEvent('mutti-nav', { detail: 'mkt-calendario' })); }}
          style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 0', borderTop: '1px solid #f5f5f5', cursor: 'pointer', fontSize: 12.5 }}>
          <span>📣 <b>{ac.titulo}</b></span><span style={{ color: '#92400e' }}>{(ac.data_ini || '').split('-').reverse().join('/')} · {ac.status}</span>
        </div>)}
        {!acoes.length && <div style={{ fontSize: 11.5, color: '#aaa' }}>Nenhuma ação vinculada ainda. Crie com "+ Nova ação" — a execução (material, briefing, sell-out) fica no Marketing, ligada a este tema.</div>}
      </div> : <div style={{ fontSize: 11.5, color: '#94a3b8', borderTop: '1px solid #eee', paddingTop: 8 }}>💡 Salve o tema pra criar e ver as ações de marketing dele.</div>}

      {/* posições vinculadas (o que é comercializável nessa ação) — só depois de salvar e se for de Trade */}
      {e.no_trade && (id ? <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>🔗 O que é vinculado (comercializável) <span style={{ fontWeight: 400, color: '#94a3b8' }}>— ex.: Stories, TikTok, Tabloide, E-commerce</span></div>
        {espacos.map(x => <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, padding: '4px 0', borderTop: '1px solid #f5f5f5' }}><span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="number" min="1" defaultValue={x.quantidade} onBlur={ev => Number(ev.target.value) !== x.quantidade && qtdEspaco(x.id, ev.target.value)} style={{ ...s.inp, width: 44, padding: '3px 4px' }} title="quantidade" /><span>× {x.espaco || '(removida)'} <span style={{ color: '#999' }}>· {x.loja_nome || '—'}</span></span></span><button onClick={() => rmEspaco(x.id)} style={s.mv}>✕</button></div>)}
        {!espacos.length && <div style={{ fontSize: 11.5, color: '#aaa' }}>Nada vinculado ainda.</div>}
        <div style={{ marginTop: 6, background: '#F7FAFF', border: '1px solid #E3ECF7', borderRadius: 8, padding: 8 }}>
          <input value={buscaPos} onChange={ev => setBuscaPos(ev.target.value)} placeholder="🔎 buscar posição por nome, espaço ou loja…" style={{ ...s.inp, width: '100%', marginBottom: 6 }} />
          {(() => {
            const jaTem = new Set(espacos.map(x => x.espaco_id));
            const q = buscaPos.trim().toLowerCase();
            const livreR = x => (x.livre_real != null ? x.livre_real : x.livres) || 0;
            const filtro = x => !jaTem.has(x.id) && livreR(x) > 0 && (!q || (`${x.espaco} ${x.local} ${x.segmento} ${x.area || ''}`).toLowerCase().includes(q));
            const fams = FAM_ORDEM.filter(fm => posicoes.some(x => familiaDe(x) === fm && filtro(x)));
            if (!fams.length) return <div style={{ fontSize: 12, color: '#aaa', padding: 6 }}>Nenhuma posição encontrada.</div>;
            return <div style={{ maxHeight: 180, overflowY: 'auto', display: 'grid', gap: 6 }}>
              {fams.map(fm => <div key={fm}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#2E5C9E', margin: '2px 0' }}>{FAMN[fm] || fm}</div>
                {posicoes.filter(x => familiaDe(x) === fm && filtro(x)).map(x => <button key={x.id} onClick={() => addEspaco(x.id)} style={{ ...s.mv, width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 3 }}>
                  <span>➕ <b>{x.espaco}</b> · {x.local}</span><span style={{ color: '#666', whiteSpace: 'nowrap' }}>{brl(x.preco_unit)} · <b style={{ color: livreR(x) > 0 ? '#1E874B' : '#B91C1C' }}>{livreR(x)}/{x.quantidade}</b> livres</span>
                </button>)}
              </div>)}
            </div>;
          })()}
        </div>
      </div> : <div style={{ fontSize: 11.5, color: '#94a3b8', borderTop: '1px solid #eee', paddingTop: 8 }}>💡 Salve o evento para vincular as posições comercializáveis (Stories, TikTok, Tabloide, E-commerce…).</div>)}

      {/* escopo do Alpha + sell-out da ação */}
      {id && <div style={{ borderTop: '1px solid #eee', paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>📈 Produtos da ação (escopo) + sell-out</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={s.lbl}>Escopo<select value={e.escopo_tipo || ''} onChange={ev => { set('escopo_tipo', ev.target.value); set('escopo_ref', []); }} style={s.inp}><option value="">—</option><option value="produto">Produto</option><option value="laboratorio">Laboratório</option><option value="classificacao">Classificação</option><option value="fornecedor">Fornecedor</option><option value="caderno">Caderno de oferta</option><option value="pessoa">Pessoa</option><option value="grupo_preco">Grupo de preço</option><option value="grupo_remarcacao">Grupo de remarcação</option></select></label>
          {e.escopo_tipo && <div style={{ flex: 1, minWidth: 200 }}><EscopoBusca API={API} tipo={e.escopo_tipo} onPick={addRef} /></div>}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{(e.escopo_ref || []).map((x, i) => <span key={i} style={{ ...s.chip }}>{x.nome}{x.ean ? ` · ${x.ean}` : ''} <span onClick={() => rmRef(i)} style={{ cursor: 'pointer', color: '#B91C1C' }}>×</span></span>)}</div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>Salve o evento após escolher o escopo. Sell-out disponível para <b>produto / laboratório / classificação</b>.</div>
        <button onClick={apurar} style={{ ...s.btnMini, marginTop: 6 }}>🔄 Apurar sell-out no período</button>
        {sell === '...' && <div style={{ fontSize: 12, color: '#999', marginTop: 6 }}>Apurando…</div>}
        {sell && sell !== '...' && sell.ok && !sell.semEscopo && !sell.naoSuportado && <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 110, background: '#f8fafc', borderRadius: 10, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>ANTES ({dBR(sell.anterior.ini)}–{dBR(sell.anterior.fim)})</div><div style={{ fontWeight: 700, fontSize: 16 }}>{brl(sell.antes.valor)}</div><div style={{ fontSize: 11, color: '#94a3b8' }}>{sell.antes.qtd} un</div></div>
          <div style={{ flex: 1, minWidth: 110, background: (sell.variacao > 0 ? '#eafaf1' : '#f8fafc'), borderRadius: 10, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>AÇÃO ({dBR(sell.periodo.ini)}–{dBR(sell.periodo.fim)})</div><div style={{ fontWeight: 700, fontSize: 16 }}>{brl(sell.atual.valor)}</div><div style={{ fontSize: 11, color: '#94a3b8' }}>{sell.atual.qtd} un</div></div>
          <div style={{ flex: 1, minWidth: 90, background: '#f8fafc', borderRadius: 10, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>VARIAÇÃO</div><div style={{ fontWeight: 800, fontSize: 18, color: sell.variacao > 0 ? '#1E874B' : sell.variacao < 0 ? '#C0392B' : '#999' }}>{sell.variacao == null ? '—' : (sell.variacao > 0 ? '+' : '') + sell.variacao + '%'}</div></div>
        </div>}
        {sell && sell !== '...' && (sell.semEscopo || sell.naoSuportado) && <div style={{ fontSize: 12, color: '#B45309', marginTop: 6 }}>{sell.semEscopo ? 'Defina o escopo e salve para apurar.' : 'Sell-out ainda não suportado para este tipo de escopo.'}</div>}
      </div>}

      {id && <button onClick={onClose} style={{ ...s.btn, background: '#fff', color: '#334', border: '1px solid #ddd' }}>Fechar</button>}
    </div>
  </div></div>;
}

function Vendas({ API, gestao }) {
  const { usuario } = useAuth();
  const diretor = ['Diretor Geral', 'Gestor Geral'].includes(usuario.funcao);
  const [d, setD] = useState(null); const [busca, setBusca] = useState(''); const [edit, setEdit] = useState(null);
  const [perdendo, setPerdendo] = useState(null); const [motivoSel, setMotivoSel] = useState(''); const [motivoOutro, setMotivoOutro] = useState(''); const [filtroPerda, setFiltroPerda] = useState('');
  const [prosp, setProsp] = useState([]); const [prospSel, setProspSel] = useState(null); const [novaProsp, setNovaProsp] = useState(false); const [colabs, setColabs] = useState([]);
  const carregar = useCallback((b = '') => API.get('/trademkt/vendas', { params: { busca: b || undefined } }).then(r => setD(r.data)).catch(() => setD({ vendas: [] })), [API]);
  const carregarProsp = useCallback(() => API.get('/trademkt/prospeccoes').then(r => setProsp(r.data.itens || [])).catch(() => setProsp([])), [API]);
  useEffect(() => { carregar(); carregarProsp(); API.get('/colaboradores').then(r => setColabs((r.data.colaboradores || r.data || []).filter(c => c.trade))).catch(() => {}); }, [carregar, carregarProsp, API]);
  const converterProsp = (p) => API.post(`/trademkt/prospeccoes/${p.id}/converter`).then(r => { carregarProsp(); carregar(busca); if (r.data.venda_id) setEdit(r.data.venda_id); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const [sincP, setSincP] = useState(false);
  const sincronizarProsp = () => { setSincP(true); API.post('/trademkt/prospeccoes/sincronizar').then(r => { setSincP(false); carregarProsp(); if (r.data && r.data.ok) alert(r.data.criadas ? `${r.data.criadas} fornecedor(es) ≥ R$100 mil trazido(s) para a Prospecção.` : 'Nenhum novo fornecedor para trazer (já estão no funil).'); else alert('ERP indisponível agora, tente de novo.'); }).catch(() => { setSincP(false); alert('Erro ao sincronizar.'); }); };
  const toggleNaoPremia = (v) => {
    if (v.nao_premia) { if (!window.confirm(`Voltar a CONTAR "${v.fornecedor_nome}" na premiação/meta?`)) return; API.post(`/trademkt/vendas/${v.id}/nao-premia`, { nao_premia: 0 }).then(() => carregar(busca)).catch(e => alert(e.response?.data?.erro || 'Erro')); return; }
    const motivo = window.prompt(`Tirar "${v.fornecedor_nome}" da contagem de premiação/meta.\nMotivo (ex.: campanha de fim de ano):`, '');
    if (motivo === null) return;
    API.post(`/trademkt/vendas/${v.id}/nao-premia`, { nao_premia: 1, motivo }).then(() => carregar(busca)).catch(e => alert(e.response?.data?.erro || 'Erro'));
  };
  if (!d) return <div style={s.card}>Carregando…</div>;
  const prospAbertas = prosp.filter(p => !['ganho', 'perdido'].includes(p.etapa));
  const prospPerdidas = prosp.filter(p => p.etapa === 'perdido');
  const reabrirProsp = (p) => API.post(`/trademkt/prospeccoes/${p.id}/reabrir`).then(() => carregarProsp()).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const mover = (v, dir) => { const ids = COLS.map(c => c.id); const novo = ids[ids.indexOf(colDe(v.status)) + dir]; if (novo) API.post(`/trademkt/vendas/${v.id}/mover`, { status: novo }).then(() => carregar(busca)).catch(e => alert(e.response?.data?.erro || 'Não foi possível mover.')); };
  const marcarPerdido = (v) => { setPerdendo(v); setMotivoSel(''); setMotivoOutro(''); };
  const confirmarPerda = () => { if (!perdendo) return; const motivo = motivoSel === 'Outro' ? (motivoOutro.trim() || 'Outro') : motivoSel; if (!motivo) return alert('Escolha o motivo.'); API.put(`/trademkt/vendas/${perdendo.id}`, { status: 'perdido', motivo_perda: motivo }).then(() => { setPerdendo(null); carregar(busca); }).catch(e => alert(e.response?.data?.erro || 'Erro ao marcar como perdido')); };
  const excluir = (v) => { if (!window.confirm(`Excluir a negociação ${v.codigo} (${v.fornecedor_nome})?\nIsso remove os espaços e as parcelas. Não dá pra desfazer.`)) return; API.delete(`/trademkt/vendas/${v.id}`).then(() => carregar(busca)).catch(e => alert(e.response?.data?.erro || 'Erro ao excluir.')); };
  const total = d.vendas.reduce((x, v) => x + (v.valor || 0), 0);
  const aReceber = d.vendas.reduce((x, v) => x + (v.aReceber || 0), 0);
  const assinados = d.vendas.filter(v => v.contrato_status === 'assinado').length;
  const aAssinar = d.vendas.filter(v => v.contrato_status === 'aguardando').length;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <div style={{ fontSize: 12.5, color: '#666' }}>{d.vendas.length} negociação(ões) · vendido {brl(total)} · a receber <b style={{ color: '#B7791F' }}>{brl(aReceber)}</b>
          {' · '}<span title="contratos assinados" style={{ ...s.tag, background: '#E6F4EC', color: '#1E874B' }}>✅ {assinados} assinado(s)</span>
          {aAssinar > 0 && <span title="aguardando assinatura do contrato" style={{ ...s.tag, background: '#FBF0DA', color: '#B45309', marginLeft: 4 }}>✍️ {aAssinar} p/ assinar</span>}</div>
        {gestao && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button onClick={sincronizarProsp} disabled={sincP} style={{ ...s.btnMini, borderColor: '#6D4AA8', color: '#6D4AA8' }} title="Traz do Alpha 7 os fornecedores com ≥ R$100 mil comprados (12 meses) para a coluna Prospecção">{sincP ? '⟳ puxando…' : '⟳ Puxar ≥100k'}</button><button onClick={() => setNovaProsp(true)} style={{ ...s.btn, background: '#6D4AA8' }}>+ Prospecção</button><button onClick={() => setEdit('novo')} style={s.btn}>+ Nova negociação</button></div>}
      </div>
      <form onSubmit={e => { e.preventDefault(); carregar(busca); }} style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔎 fornecedor ou código…" style={{ ...s.inp, flex: 1, maxWidth: 380 }} /><button style={s.btnMini}>Buscar</button>
      </form>
      <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 8, alignItems: 'flex-start' }}>
        {COLS.map(col => {
          const itens = d.vendas.filter(v => colDe(v.status) === col.id && v.status !== 'cancelado' && v.status !== 'recusado' && v.status !== 'perdido');
          return (
            <div key={col.id} style={{ minWidth: 250, flex: '1 1 250px', maxHeight: 'calc(100vh - 250px)', minHeight: 240, overflowY: 'auto', overflowX: 'hidden' }}>
              <div style={{ ...s.colHead, background: col.cor }}>{col.nome} <span style={s.colN}>{itens.length + (col.id === 'rascunho' ? prospAbertas.length : 0)}</span></div>
              <div style={s.colBody}>
                {col.id === 'rascunho' && prospAbertas.map(p => (
                  <div key={'p' + p.id} style={{ ...s.cardA, borderLeft: '3px solid #6D4AA8', background: p.vencido ? '#fff7f5' : '#faf7ff' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: '#6D4AA8' }}>🧲 prospecção</span>
                      {p.origem === 'automatica' && <span style={{ fontSize: 9, background: '#eef2ff', color: '#4f46e5', borderRadius: 6, padding: '1px 5px', fontWeight: 700 }}>auto ≥100k</span>}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 4 }}>{p.fornecedor_nome || 'Fornecedor'}</div>
                    {p.gatilho_valor > 0 && <div style={{ fontSize: 10.5, color: '#94a3b8' }}>compra acum. {brl(p.gatilho_valor)}</div>}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, marginTop: 4 }}>
                      {p.responsavel_nome ? <span style={{ color: '#475569' }}>👤 {p.responsavel_nome}</span> : <span style={{ color: '#f59e0b' }}>⚠ sem responsável</span>}
                      {p.proximo_contato && <span style={{ fontWeight: 700, color: p.vencido ? '#b91c1c' : (p.hoje ? '#B45309' : '#475569') }}>📅 {dBR(p.proximo_contato)}{p.vencido ? ' (venceu)' : p.hoje ? ' (hoje)' : ''}</span>}
                      {p.periodicidade && <span style={{ color: '#6D4AA8' }}>🔁 {p.periodicidade}</span>}
                      {p.contatos > 0 && <span style={{ color: '#94a3b8' }}>💬 {p.contatos}</span>}
                      {(p.proposta || p.tem_proposta_arquivo) && <span style={{ color: '#1E874B' }} title={p.proposta || 'Proposta anexada'}>📑 proposta{p.tem_proposta_arquivo ? ' 📎' : ''}</span>}
                    </div>
                    {gestao && <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                      <button onClick={() => setProspSel(p)} style={{ ...s.mv, flex: 1 }}>Abrir contato</button>
                      <button onClick={() => converterProsp(p)} title="Virar negociação" style={{ ...s.mv, color: '#1E874B', fontWeight: 700 }}>→ negociação</button>
                    </div>}
                  </div>
                ))}
                {itens.map(v => (
                  <div key={v.id} style={s.cardA}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}><span style={{ fontSize: 11.5, fontWeight: 700, color: col.cor }}>📐 {v.codigo}</span><span style={{ display: 'flex', gap: 3 }}>{(v.origem === 'portal' || v.origem === 'recompra') ? <span style={{ ...s.tag, background: '#E7F0FB', color: '#2E5C9E' }}>🌐 {v.origem === 'recompra' ? 'recompra' : 'portal'}</span> : null}{proxVencer(v) ? <span style={{ ...s.tag, background: '#FEF3C7', color: '#B45309' }}>⏰ vence</span> : null}{v.atrasado ? <span style={{ ...s.tag, background: '#FBEAEA', color: '#C0392B' }}>atraso</span> : null}{col.id === 'comprovacao' ? <span style={{ ...s.tag, background: v.tem_comprovacao ? '#E6F4EC' : '#FBF0DA', color: v.tem_comprovacao ? '#1E874B' : '#B45309' }}>{v.tem_comprovacao ? '✅ comprovado' : '⚠️ comprovar'}</span> : null}{v.nao_ocupa ? <span style={{ ...s.tag, background: '#EEF2FF', color: '#6D4AA8' }}>📸 não ocupa</span> : null}{v.uso_interno ? <span style={{ ...s.tag, background: '#FBF0DA', color: '#8A6D3B' }}>🏠 uso interno</span> : null}{v.nao_premia ? <span title={v.nao_premia_motivo || ''} style={{ ...s.tag, background: '#FBEAEA', color: '#B45309' }}>🚫 fora da premiação</span> : null}{v.contrato_status === 'assinado' ? <span title="contrato assinado" style={{ ...s.tag, background: '#E6F4EC', color: '#1E874B' }}>✅ contrato</span> : v.contrato_status === 'aguardando' ? <span title="aguardando assinatura do contrato" style={{ ...s.tag, background: '#FBF0DA', color: '#B45309' }}>✍️ assinar</span> : null}{v.veic_status === 'assinado' ? <span title="veiculação autorizada (assinada)" style={{ ...s.tag, background: '#E6F4EC', color: '#1E874B' }}>📡 autorizada</span> : v.veic_status === 'aguardando' ? <span title="aguardando assinatura da veiculação" style={{ ...s.tag, background: '#FBF0DA', color: '#B45309' }}>📡 assinar</span> : null}</span></div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 4 }}>{v.fornecedor_nome}</div>
                    <div style={{ fontSize: 11.5, color: '#666' }}>{v.espacos} espaço(s){v.tema_desc ? ` · ${v.tema_desc}` : ''}</div>
                    {v.plano_nome && <div style={{ fontSize: 10.5, color: '#6D4AA8', marginTop: 2 }}>📋 {v.plano_nome}</div>}
                    {(v.vigencia_ini || v.vigencia_fim) && <div style={{ fontSize: 11, color: '#999', marginTop: 2 }}>🗓️ {dBR(v.vigencia_ini)}–{dBR(v.vigencia_fim)}</div>}
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#1E874B', marginTop: 4 }}>{brl(v.valor)}</div>
                    {v.aReceber > 0 && <div style={{ fontSize: 11, color: '#B7791F' }}>a receber {brl(v.aReceber)}</div>}
                    {gestao && <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                      <button onClick={() => mover(v, -1)} disabled={colDe(v.status) === COLS[0].id} style={s.mv}>◀</button>
                      <button onClick={() => setEdit(v.id)} style={{ ...s.mv, flex: 1 }}>Abrir</button>
                      <button onClick={() => mover(v, 1)} disabled={colDe(v.status) === 'encerrado'} style={s.mv}>▶</button>
                      <button onClick={() => marcarPerdido(v)} title="Finalizar como perdido (com motivo)" style={{ ...s.mv, color: '#B45309' }}>✖ perdido</button>
                      {diretor && <button onClick={() => toggleNaoPremia(v)} title={v.nao_premia ? 'Voltar a contar na premiação/meta' : 'Tirar da premiação/meta (diretor)'} style={{ ...s.mv, color: v.nao_premia ? '#1E874B' : '#8A6D3B' }}>{v.nao_premia ? '✓ premiar' : '🚫 premiação'}</button>}
                      <button onClick={() => excluir(v)} title="Excluir negociação" style={{ ...s.mv, color: '#C0392B' }}>🗑</button>
                    </div>}
                  </div>
                ))}
                {itens.length === 0 && <div style={{ fontSize: 12, color: '#bbb', textAlign: 'center', padding: 16 }}>—</div>}
              </div>
            </div>
          );
        })}
      </div>
      {(() => {
        const perdidos = d.vendas.filter(v => v.status === 'perdido'); if (!perdidos.length) return null;
        const motivos = [...new Set(perdidos.map(v => v.motivo_perda || 'sem motivo'))].sort();
        const lista = filtroPerda ? perdidos.filter(v => (v.motivo_perda || 'sem motivo') === filtroPerda) : perdidos;
        return (
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#B45309' }}>✖ Perdidos ({perdidos.length})</summary>
            <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: '#7a8a8c' }}>Filtrar por motivo:</span>
              <select value={filtroPerda} onChange={e => setFiltroPerda(e.target.value)} style={{ ...s.inp, width: 'auto' }}><option value="">Todos ({perdidos.length})</option>{motivos.map(m => <option key={m} value={m}>{m} ({perdidos.filter(v => (v.motivo_perda || 'sem motivo') === m).length})</option>)}</select>
            </div>
            <div style={{ marginTop: 8 }}>{lista.map(v => (
              <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '7px 0', borderTop: '1px solid #f3f3f3', flexWrap: 'wrap', alignItems: 'center' }}>
                <span><b>{v.fornecedor_nome}</b> <span style={{ color: '#999' }}>{v.codigo}</span>{v.valor ? ` · ${brl(v.valor)}` : ''} — <span style={{ color: '#B45309' }}>{v.motivo_perda || 'sem motivo'}</span></span>
                {gestao && <span style={{ display: 'flex', gap: 6 }}><button onClick={() => API.post(`/trademkt/vendas/${v.id}/mover`, { status: 'negociacao' }).then(() => carregar(busca))} style={s.mv}>reabrir</button><button onClick={() => excluir(v)} style={{ ...s.mv, color: '#C0392B' }}>🗑</button></span>}
              </div>
            ))}</div>
          </details>
        );
      })()}
      {prospPerdidas.length > 0 && (() => {
        const motivos = [...new Set(prospPerdidas.map(p => p.motivo_perda || 'sem interesse'))].sort();
        const lista = filtroPerda ? prospPerdidas.filter(p => (p.motivo_perda || 'sem interesse') === filtroPerda) : prospPerdidas;
        const retomar = prospPerdidas.filter(p => p.reabordar_vencido).length;
        return (
          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#6D4AA8' }}>💤 Prospecções perdidas / sem interesse ({prospPerdidas.length}){retomar > 0 ? <span style={{ color: '#b91c1c' }}> · {retomar} para retomar</span> : ''}</summary>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 4 }}>Ficam guardadas aqui. Dê <b>Reabrir</b> quando quiser voltar a procurar — quem tem data de retomar vencida aparece em vermelho.</div>
            <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: '#7a8a8c' }}>Filtrar por motivo:</span>
              <select value={filtroPerda} onChange={e => setFiltroPerda(e.target.value)} style={{ ...s.inp, width: 'auto' }}><option value="">Todos ({prospPerdidas.length})</option>{motivos.map(m => <option key={m} value={m}>{m} ({prospPerdidas.filter(p => (p.motivo_perda || 'sem interesse') === m).length})</option>)}</select>
            </div>
            <div style={{ marginTop: 8 }}>{lista.map(p => (
              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '7px 0', borderTop: '1px solid #f3f3f3', flexWrap: 'wrap', alignItems: 'center' }}>
                <span><b>{p.fornecedor_nome}</b> — <span style={{ color: '#6D4AA8' }}>{p.motivo_perda || 'sem interesse'}</span>{p.reabordar_em ? <span style={{ color: p.reabordar_vencido ? '#b91c1c' : '#64748b' }}> · 🔁 voltar {dBR(p.reabordar_em)}{p.reabordar_vencido ? ' (chegou a hora)' : ''}</span> : ''}</span>
                {gestao && <span style={{ display: 'flex', gap: 6 }}><button onClick={() => setProspSel(p)} style={s.mv}>ver</button><button onClick={() => reabrirProsp(p)} style={{ ...s.mv, color: '#1E874B', fontWeight: 700 }}>↩ reabrir</button></span>}
              </div>
            ))}</div>
          </details>
        );
      })()}
      {perdendo && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} onClick={() => setPerdendo(null)}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, padding: 20, width: 'min(420px,92vw)', boxShadow: '0 10px 40px rgba(0,0,0,.2)' }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 2 }}>Finalizar como perdido</div>
          <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 12 }}>{perdendo.fornecedor_nome} · {perdendo.codigo}</div>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Motivo</div>
          <select value={motivoSel} onChange={e => setMotivoSel(e.target.value)} style={{ ...s.inp, width: '100%' }}><option value="">— escolher —</option>{MOTIVOS_PERDA.map(m => <option key={m} value={m}>{m}</option>)}</select>
          {motivoSel === 'Outro' && <input value={motivoOutro} onChange={e => setMotivoOutro(e.target.value)} placeholder="Descreva o motivo" style={{ ...s.inp, width: '100%', marginTop: 8 }} />}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
            <button onClick={() => setPerdendo(null)} style={s.btnMini}>Cancelar</button>
            <button onClick={confirmarPerda} style={{ ...s.btn, background: '#B45309' }}>Marcar como perdido</button>
          </div>
        </div>
      </div>}
      {edit && <EditorVenda API={API} idInicial={edit === 'novo' ? null : edit} onClose={() => setEdit(null)} onSaved={() => carregar(busca)} />}
      {prospSel && <ProspeccaoModal API={API} id={prospSel.id} gestao={gestao} colabs={colabs} onClose={() => setProspSel(null)} onChange={carregarProsp} />}
      {novaProsp && <NovaProspeccao API={API} colabs={colabs} onClose={() => setNovaProsp(false)} onSaved={() => { setNovaProsp(false); carregarProsp(); }} />}
    </div>
  );
}

function EditorVenda({ API, idInicial, onClose, onSaved }) {
  const [id, setId] = useState(idInicial);
  const [aba, setAba] = useState('dados');
  const [v, setV] = useState({ fornecedor_nome: '', status: 'rascunho', valor: '', eans: [], espacos: [], parcelas: [] });
  const [lojas, setLojas] = useState([]); const [espLoja, setEspLoja] = useState([]); const [espLojaSel, setEspLojaSel] = useState(''); const [verContrato, setVerContrato] = useState(false);
  const [sell, setSell] = useState(null);
  const [acoesMkt, setAcoesMkt] = useState([]); // ações de marketing vinculadas a esta venda
  const [assocs, setAssocs] = useState([]);   // associações (ex.: Multmais) p/ marcar a origem da negociação
  const [planos, setPlanos] = useState([]);   // planos comerciais do portal — p/ vincular e apurar depois
  const recarregar = useCallback(aid => API.get(`/trademkt/vendas/${aid}`).then(r => setV(r.data.venda)), [API]);
  useEffect(() => {
    API.get('/compras/lojas').then(r => setLojas(r.data.lojas || [])).catch(() => {});
    API.get('/trademkt/espaco-loja').then(r => setEspLoja(r.data.itens || [])).catch(() => {});
    API.get('/trademkt/associacoes').then(r => setAssocs(r.data.associacoes || [])).catch(() => {});
    API.get('/trademkt/portal/planos').then(r => setPlanos(r.data.planos || [])).catch(() => {});
    if (id) recarregar(id);
    if (id) API.get('/mkt/agenda', { params: { venda_id: id } }).then(r => setAcoesMkt(r.data.itens || [])).catch(() => {});
  }, [API, id, recarregar]);
  const set = (k, val) => setV(x => ({ ...x, [k]: val }));
  const salvarDados = () => {
    if (!v.fornecedor_nome) return;
    if (id) return API.put(`/trademkt/vendas/${id}`, v).then(() => recarregar(id).then(onSaved));
    return API.post('/trademkt/vendas', v).then(r => { setId(r.data.id); recarregar(r.data.id); onSaved(); });
  };
  const recarregarEspLoja = () => API.get('/trademkt/espaco-loja').then(r => setEspLoja(r.data.itens || [])).catch(() => {});
  const addEspacoLoja = p => API.post(`/trademkt/vendas/${id}/espacos`, { espaco_id: p.id, espaco_desc: p.espaco, area_desc: p.area, valor: p.preco_unit, loja_id: p.loja_id, loja_nome: p.loja_nome })
    .then(() => Promise.all([recarregar(id).then(onSaved), recarregarEspLoja()]))
    .catch(err => alert(err.response?.data?.erro || 'Não foi possível adicionar o espaço.'));
  const delEspaco = eid => API.delete(`/trademkt/vendas/${id}/espacos/${eid}`).then(() => recarregar(id).then(onSaved));
  const addEan = p => { if (!v.eans.includes(p.ean)) { const eans = [...v.eans, p.ean]; set('eans', eans); API.put(`/trademkt/vendas/${id}`, { eans }).then(() => recarregar(id)); } };
  const delEan = e => { const eans = v.eans.filter(x => x !== e); set('eans', eans); API.put(`/trademkt/vendas/${id}`, { eans }).then(() => recarregar(id)); };
  const gerarParcelas = (n, prim) => API.post(`/trademkt/vendas/${id}/parcelas`, { parcelas: n, valor: v.valor, primeiro_venc: prim }).then(() => recarregar(id));
  const baixar = pid => API.post(`/trademkt/parcelas/${pid}/baixa`, {}).then(() => recarregar(id).then(onSaved));
  const updParcela = (pid, obj) => API.put(`/trademkt/parcelas/${pid}`, obj).then(() => recarregar(id));
  const anexarParcela = (pid, file) => { if (!file) return; const r = new FileReader(); r.onload = () => API.post(`/trademkt/parcelas/${pid}/comprovante`, { foto: r.result, mime: file.type }).then(() => recarregar(id)); r.readAsDataURL(file); };
  const verSellout = () => API.get(`/trademkt/vendas/${id}/sellout`).then(r => setSell(r.data)).catch(e => setSell({ ok: false, motivo: e.response?.data?.erro || 'Erro' }));
  const gerarLink = (via, tipo) => API.post(`/trademkt/vendas/${id}/gerar-link`).then(r => {
    const url = window.location.origin + r.data.link;
    try { navigator.clipboard.writeText(url); } catch (e) { /* */ }
    const msg = tipo === 'aprovacao'
      ? `✅ Autorize a veiculação do seu trade — Grupo Mutti:\n${url}`
      : `📊 Sell-out e execução do seu trade — Grupo Mutti:\n${url}`;
    if (via === 'whatsapp') window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
    else window.prompt('🔗 Link do fornecedor (já copiado). Sem login — ele vê o sell-out, a comprovação e, quando aguardando, dá ciência e aprova (vai pra veiculação):', url);
  }).catch(e => alert(e.response?.data?.erro || 'Erro ao gerar link'));
  const precisaSalvar = !id;
  const ABAS = [['dados', '📄 Dados & Espaços'], ['material', '🎨 Material & briefing'], ['financeiro', '💳 Financeiro'], ['contrato', '✍️ Contrato'], ['sellout', '📈 Sell-out (ERP)']];
  const COLS_SELL = [
    { k: 'ean', label: 'EAN', tipo: 'txt', get: it => it.ean || '' },
    { k: 'qtd_contrato', label: 'Qtd contrato', tipo: 'num', right: true, get: it => it.qtd_contrato || 0 },
    { k: 'valor_contrato', label: 'R$ contrato', tipo: 'num', right: true, get: it => it.valor_contrato || 0 },
    { k: 'qtd_anterior', label: 'Qtd anterior', tipo: 'num', right: true, get: it => it.qtd_anterior || 0 },
    { k: 'valor_anterior', label: 'R$ anterior', tipo: 'num', right: true, get: it => it.valor_anterior || 0 },
    { k: 'variacao', label: 'Var.', tipo: 'num', right: true, get: it => it.variacao ?? 0 },
  ];
  const { linhas: linhasSell, ordem: ordemSell, clicar: clicarSell, seta: setaSell } = useOrdenavel(sell?.itens, COLS_SELL, { col: 'variacao', dir: 'desc' });

  return (
    <div onClick={onClose} style={s.overlay}><div onClick={e => e.stopPropagation()} style={{ ...s.modal, maxWidth: 780 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <b style={{ fontSize: 15 }}>{id ? `Negociação ${v.codigo || ''}` : 'Nova negociação'} {v.status && <span style={s.tag}>{v.status}</span>}</b>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {id && <button onClick={() => gerarLink('whatsapp', v.status === 'aguardando' ? 'aprovacao' : 'sellout')} style={{ ...s.btnMini, borderColor: '#25D366', color: '#128C7E' }} title={v.status === 'aguardando' ? 'Manda no WhatsApp o link pro fornecedor autorizar a veiculação' : 'Manda no WhatsApp o link do sell-out/execução pro fornecedor'}>📲 WhatsApp</button>}
          {id && <button onClick={() => gerarLink('copiar')} style={{ ...s.btnMini, borderColor: '#2E5C9E', color: '#2E5C9E' }} title="Copia o link do fornecedor (sell-out + comprovação + aprovação)">🔗 Copiar link</button>}
          <button onClick={onClose} style={s.btnMini}>✕ Fechar</button>
        </span>
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12, borderBottom: '1px solid #eee', paddingBottom: 8 }}>
        {ABAS.map(([k, l]) => <button key={k} disabled={precisaSalvar && k !== 'dados'} onClick={() => setAba(k)} style={{ ...s.chip, ...(aba === k ? s.chipOn : {}), opacity: precisaSalvar && k !== 'dados' ? .4 : 1 }}>{l}{precisaSalvar && k !== 'dados' ? ' (salve 1º)' : ''}</button>)}
      </div>

      {aba === 'dados' && <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ ...s.lbl, flex: 1, minWidth: 200 }}>Fornecedor *
            {v.fornecedor_id ? <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, padding: '6px 10px', background: '#F3F7F4', border: '1px solid #DDEBE1', borderRadius: 8 }}>✅ <b>{v.fornecedor_nome}</b><button type="button" onClick={() => { set('fornecedor_id', ''); set('fornecedor_nome', ''); }} style={{ ...s.mv, marginLeft: 'auto' }}>trocar</button></div>
              : <BuscaERP API={API} rota="/trademkt/erp/fornecedores" campo="fornecedores" placeholder="buscar fornecedor no ERP…" onPick={f => { set('fornecedor_id', f.id); set('fornecedor_nome', f.nome); }} />}
          </div>
          <div style={{ ...s.lbl, flex: 1, minWidth: 220 }}>Pessoa de contato <span style={{ fontWeight: 400, color: '#94a3b8' }}>(acesso ao portal — opcional)</span>
            {v.contato_nome
              ? <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, padding: '6px 10px', background: '#F3F7F4', border: '1px solid #DDEBE1', borderRadius: 8 }}>👤 <b>{v.contato_nome}</b>{v.contato_cpf ? <span style={{ color: '#64748b', fontSize: 12 }}>· {v.contato_cpf}</span> : ''}<button type="button" onClick={() => { set('contato_nome', ''); set('contato_cpf', ''); }} style={{ ...s.mv, marginLeft: 'auto' }}>trocar</button></div>
              : <BuscaERP API={API} rota="/trademkt/erp/pessoas" campo="pessoas" placeholder="buscar pessoa no ERP (nome ou CPF)…" onPick={p => { set('contato_nome', p.nome); set('contato_cpf', p.cpf || ''); }} />}
            <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              <input value={v.contato_email || ''} onChange={e => set('contato_email', e.target.value)} placeholder="e-mail p/ cobrança" style={{ ...s.inp, flex: 1, minWidth: 150 }} />
              <input value={v.contato_fone || ''} onChange={e => set('contato_fone', e.target.value)} placeholder="telefone/WhatsApp" style={{ ...s.inp, flex: 1, minWidth: 130 }} />
            </div>
            <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 2 }}>E-mail/telefone informados aqui têm prioridade sobre o ERP (que às vezes está errado) — usados na cobrança.</div>
          </div>
          <label style={{ ...s.lbl, minWidth: 240 }}>Lojas envolvidas <span style={{ fontWeight: 400, color: '#94a3b8' }}>(pode marcar mais de uma)</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              {lojas.map(l => {
                const cur = (v.lojas != null && v.lojas !== '') ? String(v.lojas).split(',').filter(Boolean) : (v.loja_id ? [v.loja_id] : []);
                const on = cur.includes(l.id);
                return <button type="button" key={l.id} onClick={() => { const next = on ? cur.filter(x => x !== l.id) : [...cur, l.id]; set('lojas', next.join(',')); set('loja_id', next[0] || ''); }} style={{ ...s.chip, ...(on ? s.chipOn : {}), fontSize: 11.5 }}>{on ? '✓ ' : ''}{l.nome}</button>;
              })}
            </div>
          </label>
          <label style={{ ...s.lbl, minWidth: 200 }}>Plano comercial <span style={{ fontWeight: 400, color: '#94a3b8' }}>(p/ apurar depois)</span>
            <select value={v.plano_id || ''} onChange={e => { const p = planos.find(x => x.id === e.target.value); set('plano_id', e.target.value); set('plano_nome', p ? p.nome : ''); }} style={s.inp}>
              <option value="">— nenhum —</option>{planos.map(p => <option key={p.id} value={p.id}>{p.nome}{p.periodo ? ` · ${p.periodo}` : ''}</option>)}
            </select></label>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>Origem:</span>
          <button type="button" onClick={() => { set('origem', 'direto'); set('associacao_id', ''); set('associacao_nome', ''); }} style={{ ...s.chip, ...((v.origem || 'direto') === 'direto' ? s.chipOn : {}) }}>Direto (fornecedor)</button>
          <button type="button" onClick={() => set('origem', 'associacao')} style={{ ...s.chip, ...(v.origem === 'associacao' ? s.chipOn : {}) }}>🤝 Via associação</button>
          {v.origem === 'associacao' && <label style={{ ...s.lbl, minWidth: 200 }}>Associação (quem bonifica)
            <select value={v.associacao_id || ''} onChange={e => { const a = assocs.find(x => x.id === e.target.value); set('associacao_id', e.target.value); set('associacao_nome', a ? a.nome : ''); }} style={s.inp}>
              <option value="">— escolher —</option>{assocs.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select></label>}
          {v.origem === 'associacao' && <span style={{ fontSize: 11.5, color: '#7C3AED' }}>o <b>Fornecedor</b> acima é o <b>laboratório exposto</b> (ex.: Cimed); a bonificação vai no <b>Valor</b> e na Cobrança.</span>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label style={s.lbl}>Início vigência<input type="date" value={v.vigencia_ini || ''} onChange={e => set('vigencia_ini', e.target.value)} style={s.inp} /></label>
          <label style={s.lbl}>Fim vigência<input type="date" value={v.vigencia_fim || ''} onChange={e => set('vigencia_fim', e.target.value)} style={s.inp} /></label>
          <label style={s.lbl}>Forma pgto<select value={v.forma_pagamento || ''} onChange={e => set('forma_pagamento', e.target.value)} style={s.inp}><option value="">—</option>{['Boleto', 'Depósito', 'Desconto em boleto', 'Bonificação', 'Brinde'].map(f => <option key={f}>{f}</option>)}</select></label>
          <label style={s.lbl}>Valor total R$<input type="number" value={v.valor} onChange={e => set('valor', e.target.value)} style={{ ...s.inp, width: 120 }} /></label>
          <label style={s.lbl}>Status<select value={v.status} onChange={e => set('status', e.target.value)} style={s.inp}>{COLS.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}<option value="cancelado">Cancelado</option></select></label>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }} title="Trade só pra comprovação/foto — não ocupa a vaga do espaço (continua disponível pra venda real).">
            <input type="checkbox" checked={!!v.nao_ocupa} onChange={e => set('nao_ocupa', e.target.checked)} />
            📸 Não ocupa o espaço <span style={{ color: '#94a3b8' }}>(só comprovação/foto)</span>
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }} title="Espaço usado pela própria farmácia: ocupa a vaga, mas não é venda — conta como oportunidade deixada de ganhar.">
            <input type="checkbox" checked={!!v.uso_interno} onChange={e => set('uso_interno', e.target.checked)} />
            🏠 Uso interno da farmácia <span style={{ color: '#94a3b8' }}>(ocupa, mas conta como deixado de ganhar)</span>
            <span style={{ display: 'block', color: '#8A6D3B', fontSize: 11, marginTop: 2 }}>📣 Gera automaticamente uma ação de <b>enviar para execução</b> pro Marketing (com material e prazo).</span>
          </label>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label style={{ ...s.lbl, flex: 1, minWidth: 200 }}>URL do contrato assinado<input value={v.contrato_url || ''} onChange={e => set('contrato_url', e.target.value)} placeholder="cole a URL" style={s.inp} /></label>
          {id && <button type="button" onClick={() => setVerContrato(true)} style={s.btnMini} title="Preenche o modelo com os dados desta negociação">📄 Gerar contrato do modelo</button>}
        </div>
        <textarea value={v.observacao || ''} onChange={e => set('observacao', e.target.value)} placeholder="Observações" style={{ ...s.inp, minHeight: 46, resize: 'vertical' }} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={salvarDados} style={s.btn}>💾 Salvar</button>
          {id && <button type="button" title="Abre a MESMA ação do Marketing, já ligada a esta venda/fornecedor" onClick={() => {
            const pf = { titulo: '', tipo: 'acao', data_ini: (v.vigencia_ini || '').slice(0, 10) || new Date().toISOString().slice(0, 10), tmkt_venda_id: id,
              envolvidos: v.fornecedor_nome ? [{ tipo: 'fornecedor', ref_id: v.fornecedor_id || null, nome: v.fornecedor_nome, contato: '', email: '' }] : [] };
            try { sessionStorage.setItem('mkt_nova_acao', JSON.stringify(pf)); } catch (e) {}
            window.dispatchEvent(new CustomEvent('mutti-nav', { detail: 'mkt-calendario' }));
          }} style={{ ...s.btn, background: '#E8730C' }}>📣 Nova ação de marketing</button>}
        </div>
        {id && acoesMkt.length > 0 && <div style={{ background: '#FFF7ED', border: '1px solid #fde3c7', borderRadius: 10, padding: '8px 10px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#9A3412', marginBottom: 4 }}>📣 Ações de marketing desta venda ({acoesMkt.length})</div>
          {acoesMkt.map(ac => <div key={ac.id} onClick={() => { try { sessionStorage.setItem('mkt_abrir_acao', ac.id); } catch (e) {} window.dispatchEvent(new CustomEvent('mutti-nav', { detail: 'mkt-calendario' })); }}
            style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 0', borderTop: '1px solid #fde7d3', cursor: 'pointer', fontSize: 12.5 }}>
            <span>{ac.tipo === 'execucao' ? '🏠' : '📣'} <b>{ac.titulo}</b></span>
            <span style={{ color: '#92400e' }}>{(ac.data_ini || '').split('-').reverse().join('/')} · {ac.status}</span>
          </div>)}
        </div>}
        {verContrato && id && <ContratoGerado API={API} vendaId={id} onClose={() => setVerContrato(false)} />}

        {id && (() => {
          const lojasComEspaco = [...new Set(espLoja.map(x => x.loja_nome))];
          const daLoja = espLojaSel ? espLoja.filter(x => x.loja_nome === espLojaSel) : [];
          const totalEsp = (v.espacos || []).reduce((a, e) => a + (e.valor || 0), 0);
          const nLojas = new Set((v.espacos || []).map(e => e.loja_nome).filter(Boolean)).size;
          return (
            <div style={{ borderTop: '1px solid #eee', paddingTop: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>🏬 Áreas e espaços da negociação {totalEsp ? <span style={{ fontWeight: 400, color: '#1E874B' }}>· {brl(totalEsp)}{nLojas > 1 ? ` · ${nLojas} lojas` : ''}</span> : ''}</div>
              {(v.espacos || []).map(e => <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, padding: '5px 0', borderTop: '1px solid #f5f5f5' }}><span>{e.loja_nome ? <b style={{ color: '#2E5C9E' }}>{e.loja_nome}</b> : ''} · {e.area_desc ? e.area_desc + ' · ' : ''}{e.espaco_desc}{e.slot ? <span style={{ color: '#8A6D3B' }}> · vaga {e.slot}</span> : ''} — {brl(e.valor)}</span><button onClick={() => delEspaco(e.id)} style={s.mv}>✕</button></div>)}
              {(v.espacos || []).length === 0 && <div style={{ fontSize: 11.5, color: '#aaa', padding: '4px 0' }}>Nenhum espaço ainda — adicione de uma ou mais lojas abaixo.</div>}
              {totalEsp > 0 && (() => {
                const porLoja = {};
                (v.espacos || []).forEach(e => { const k = e.loja_nome || '— sem loja —'; porLoja[k] = (porLoja[k] || 0) + (e.valor || 0); });
                const rows = Object.entries(porLoja).sort((a, b) => b[1] - a[1]);
                return (
                  <div style={{ marginTop: 10, background: '#F3F8F5', border: '1px solid #DCEAE2', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#0E7C5A', marginBottom: 8 }}>📊 Representatividade por loja</div>
                    {rows.map(([loja, val]) => { const pct = Math.round(val / totalEsp * 100); return (
                      <div key={loja} style={{ marginBottom: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span><b style={{ color: '#2E5C9E' }}>{loja}</b></span><span style={{ color: '#555' }}>{brl(val)} · <b style={{ color: '#0E7C5A' }}>{pct}%</b></span></div>
                        <div style={{ height: 6, background: '#E3ECE7', borderRadius: 4, marginTop: 3, overflow: 'hidden' }}><div style={{ width: pct + '%', height: '100%', background: '#0E7C5A' }} /></div>
                      </div>
                    ); })}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700, borderTop: '1px solid #DCEAE2', marginTop: 6, paddingTop: 6 }}><span>Total da negociação</span><span>{brl(totalEsp)}</span></div>
                  </div>
                );
              })()}
              <div style={{ marginTop: 10, background: '#F7FAFF', border: '1px solid #E3ECF7', borderRadius: 8, padding: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#2E5C9E', marginBottom: 6 }}>➕ Incluir espaço (pode ser de várias lojas)</div>
                <select value={espLojaSel} onChange={e => setEspLojaSel(e.target.value)} style={{ ...s.inp, marginBottom: 6 }}><option value="">Escolha a loja…</option>{lojasComEspaco.map(l => <option key={l} value={l}>{l}</option>)}</select>
                {espLojaSel && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', maxHeight: 150, overflowY: 'auto' }}>
                  {daLoja.map(p => { const cheio = (p.disponiveis != null ? p.disponiveis : p.quantidade) <= 0;
                    return <button key={p.id} disabled={cheio} onClick={() => addEspacoLoja(p)} style={{ ...s.btnMini, opacity: cheio ? 0.45 : 1, cursor: cheio ? 'not-allowed' : 'pointer' }} title={`${p.loja_nome} · ${p.area} · ${p.ocupados || 0}/${p.quantidade} ocupados`}>+ {p.area} · {p.espaco} ({brl(p.preco_unit)}) <b style={{ color: cheio ? '#C0392B' : '#1E874B' }}>{p.ocupados || 0}/{p.quantidade}</b></button>; })}
                  {daLoja.length === 0 && <span style={{ fontSize: 11.5, color: '#aaa' }}>Sem espaços nessa loja.</span>}
                </div>}
              </div>
            </div>
          );
        })()}
        {id && <HistoricoFunil API={API} tipo="venda" id={id} />}
      </div>}

      {aba === 'material' && id && <div style={{ display: 'grid', gap: 12 }}>
        <TermoVeiculacao API={API} vendaId={id} />
        <MaterialEspacos API={API} venda={v} onChange={() => recarregar(id)} />
        <div style={{ borderTop: '1px solid #eee', paddingTop: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>💬 Briefing <span style={{ fontWeight: 400, color: '#94a3b8' }}>— observações, anexos e comprovação da ação (o fornecedor vê e responde)</span></div>
          <BriefingThread API={API} listUrl={`/trademkt/portal/venda/${id}/briefing`} postUrl={`/trademkt/portal/venda/${id}/briefing`} anexoUrl={bid => `/trademkt/portal/briefing/${bid}/anexo`} podeComprovar={true} />
        </div>
      </div>}

      {aba === 'financeiro' && id && <div>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Parcelas / recebimentos</div>
        <GerarParcelas onGerar={gerarParcelas} />
        {(v.parcelas || []).length === 0 && <div style={s.vazio}>Sem parcelas. Gere acima ou o valor é à vista.</div>}
        {(v.parcelas || []).map(p => {
          const atras = !p.recebido && p.vencimento && p.vencimento < new Date().toISOString().slice(0, 10);
          const forma = p.forma || '';
          const precisaNF = forma === 'bonificacao' || forma === 'desconto_boleto';
          const anexoRot = forma === 'deposito' ? 'comprovante do depósito' : (forma === 'abatimento' || forma === 'desconto_boleto') ? 'autorização/comprovante do desconto' : 'comprovante';
          return <div key={p.id} style={{ padding: '8px 0', borderTop: '1px solid #f2f2f2' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5 }}><span style={{ ...s.tag, background: p.recebido ? '#E7F5EC' : atras ? '#FBEAEA' : '#FCF3E2', color: p.recebido ? '#1E874B' : atras ? '#C0392B' : '#B7791F' }}>{p.recebido ? 'recebido' : atras ? 'atrasado' : 'a receber'}</span> parcela {p.numero}</span>
              <button onClick={() => baixar(p.id)} style={s.mv}>{p.recebido ? 'estornar' : 'dar baixa'}</button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'flex-end' }}>
              <label style={s.lbl}>Forma<select value={forma} onChange={e => updParcela(p.id, { forma: e.target.value })} style={s.inp}><option value="">—</option><option value="bonificacao">Bonificação</option><option value="deposito">Depósito</option><option value="desconto_boleto">Desconto em boleto</option><option value="brindes">Brindes</option><option value="outros">Outros</option></select></label>
              <label style={s.lbl}>Vencimento<input type="date" defaultValue={(p.vencimento || '').slice(0, 10)} onBlur={e => e.target.value !== (p.vencimento || '').slice(0, 10) && updParcela(p.id, { vencimento: e.target.value })} style={s.inp} /></label>
              <label style={s.lbl}>Valor R$<input type="number" step="0.01" defaultValue={p.valor} onBlur={e => Number(e.target.value) !== p.valor && updParcela(p.id, { valor: Number(e.target.value) })} style={{ ...s.inp, width: 100 }} /></label>
            </div>
            {precisaNF && <div style={{ marginTop: 6, background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 8, padding: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#9A3412', marginBottom: 4 }}>NF {forma === 'desconto_boleto' ? 'do desconto em boleto' : 'da bonificação'} {forma === 'bonificacao' && !p.nf_numero && <span style={{ color: '#B91C1C' }}>· obrigatória</span>}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div style={{ flex: 1, minWidth: 180 }}><div style={{ fontSize: 11, color: '#64748b' }}>Buscar no Alpha {!v.fornecedor_id && '(vincule o fornecedor)'}</div><BuscaNota API={API} fornecedorId={v.fornecedor_id} onPick={n => updParcela(p.id, { nf_numero: n.numero, nf_data: n.data })} /></div>
                <label style={s.lbl}>Nº NF<input defaultValue={p.nf_numero || ''} onBlur={e => e.target.value !== (p.nf_numero || '') && updParcela(p.id, { nf_numero: e.target.value })} style={{ ...s.inp, width: 110 }} /></label>
                <label style={s.lbl}>Data<input type="date" defaultValue={(p.nf_data || '').slice(0, 10)} onBlur={e => e.target.value !== (p.nf_data || '').slice(0, 10) && updParcela(p.id, { nf_data: e.target.value })} style={s.inp} /></label>
                <label style={s.lbl}>Valor NF<input type="number" step="0.01" defaultValue={p.nf_valor || ''} onBlur={e => Number(e.target.value) !== (p.nf_valor || 0) && updParcela(p.id, { nf_valor: e.target.value })} style={{ ...s.inp, width: 100 }} /></label>
              </div>
            </div>}
            <div style={{ marginTop: 6, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {p.tem_comprovante ? <Anexo API={API} direct={false} url={`/trademkt/parcelas/${p.id}/comprovante`} mime={p.comprovante_mime} nome={anexoRot} /> : null}
              <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>📎 {p.tem_comprovante ? 'trocar' : 'anexar'} {anexoRot}<input type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={e => anexarParcela(p.id, e.target.files[0])} /></label>
            </div>
          </div>;
        })}
      </div>}

      {aba === 'sellout' && id && <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div style={{ fontSize: 12.5, color: '#666' }}>Vendas ao consumidor dos EANs monitorados: período do contrato × período anterior igual (do ERP).</div>
          <button onClick={verSellout} style={s.btnMini}>🔄 Apurar</button>
        </div>
        <div style={{ marginBottom: 8 }}>
          <div style={s.lbl}>EANs monitorados</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>{(v.eans || []).map(e => <span key={e} style={{ fontSize: 12, background: '#EEF2F7', borderRadius: 12, padding: '3px 8px' }}>{e} <b onClick={() => delEan(e)} style={{ cursor: 'pointer', color: '#999' }}>✕</b></span>)}</div>
          <BuscaERP API={API} rota="/trademkt/erp/produtos" campo="produtos" placeholder="buscar produto p/ monitorar (nome ou EAN)…" onPick={addEan} />
        </div>
        {sell && !sell.ok && <div style={{ ...s.card, background: '#FCF7EA', color: '#8A6D3B', fontSize: 12.5 }}>{sell.motivo}</div>}
        {sell && sell.ok && <div style={{ overflowX: 'auto' }}>
          <div style={{ fontSize: 11.5, color: '#999', marginBottom: 4 }}>Contrato {dBR(sell.periodo.ini)}–{dBR(sell.periodo.fim)} ({sell.periodo.dias}d) × anterior desde {dBR(sell.periodo.antIni)} {sell.loja ? '· só a loja da venda' : '· todas as lojas'}</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr>{COLS_SELL.map(c => <ThOrd key={c.k} c={c} ordem={ordemSell} clicar={clicarSell} seta={setaSell} base={s.th} />)}</tr></thead>
            <tbody>{linhasSell.map(it => <tr key={it.ean} style={{ borderTop: '1px solid #f0f0f0' }}>
              <td style={s.td}>{it.ean}</td><td style={s.tdR}>{it.qtd_contrato}</td><td style={s.tdR}>{brl(it.valor_contrato)}</td>
              <td style={s.tdR}>{it.qtd_anterior}</td><td style={s.tdR}>{brl(it.valor_anterior)}</td>
              <td style={{ ...s.tdR, fontWeight: 700, color: it.variacao > 0 ? '#1E874B' : it.variacao < 0 ? '#C0392B' : '#999' }}>{it.variacao == null ? '—' : (it.variacao > 0 ? '+' : '') + it.variacao + '%'}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>}
      {aba === 'contrato' && id && <ContratoTab API={API} vendaId={id} />}
    </div></div>
  );
}

// O que pedir ao assinante na assinatura eletrônica (migr 368). Nome, CPF e aceite da MP são sempre pedidos.
const PROVAS = [
  { k: 'selfie', rotulo: '🤳 Selfie', texto: 'selfie' },
  { k: 'documento', rotulo: '📄 Foto do documento', texto: 'foto do documento' },
  { k: 'assinatura', rotulo: '✍️ Assinatura na tela', texto: 'assinatura na tela' },
];
const EXIGE_TUDO = { selfie: true, documento: true, assinatura: true };
const textoProvas = ex => {
  const l = PROVAS.filter(p => ex && ex[p.k]).map(p => p.texto);
  if (!l.length) return 'nome, CPF e aceite';
  return l.length === 1 ? l[0] : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];
};
function EscolhaProvas({ valor, onChange }) {
  return <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '4px 0 10px' }}>
    {PROVAS.map(p => <label key={p.k} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, cursor: 'pointer' }}>
      <input type="checkbox" checked={!!valor[p.k]} onChange={e => onChange({ ...valor, [p.k]: e.target.checked })} />{p.rotulo}
    </label>)}
  </div>;
}

function ContratoTab({ API, vendaId }) {
  const { usuario } = useAuth();
  const gestao = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Controladoria', 'Comprador Beleza', 'Comprador Bem-estar', 'Marketing'].includes(usuario.funcao);
  const [d, setD] = useState(null); const [objeto, setObjeto] = useState(''); const [linkNovo, setLinkNovo] = useState('');
  const [exige, setExige] = useState(EXIGE_TUDO);
  const [f, setF] = useState({ contratante_nome: '', contratante_cnpj: '', contratante_endereco: '', representante_nome: '', representante_cpf: '' });
  const set = (k, val) => setF(p => ({ ...p, [k]: val }));
  const carregar = useCallback(() => API.get(`/trademkt/vendas/${vendaId}/contrato`).then(r => {
    setD(r.data); setObjeto(r.data.objeto || '');
    setF({ contratante_nome: r.data.contratante_nome || '', contratante_cnpj: r.data.contratante_cnpj || '', contratante_endereco: r.data.contratante_endereco || '', representante_nome: r.data.representante_nome || '', representante_cpf: r.data.representante_cpf || '' });
  }).catch(() => setD({ erro: true })), [API, vendaId]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvar = () => API.put(`/trademkt/vendas/${vendaId}/contrato`, { objeto, ...f }).then(carregar).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const solicitar = () => API.post(`/trademkt/vendas/${vendaId}/contrato/solicitar`, { exige }).then(r => { setLinkNovo(window.location.origin + '/assinar.html?t=' + r.data.token); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const cancelar = () => { if (window.confirm('Cancelar a solicitação de assinatura? O link atual deixa de valer.')) API.post(`/trademkt/vendas/${vendaId}/contrato/cancelar`).then(() => { setLinkNovo(''); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const verEv = tipo => API.get(`/trademkt/vendas/${vendaId}/contrato/evidencia/${tipo}`, { responseType: 'blob' }).then(r => window.open(URL.createObjectURL(r.data), '_blank')).catch(() => alert('Não foi possível abrir.'));
  const imprimir = () => {
    const esc = t => String(t || '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
    const ced = d.cedente || {};
    const foNome = d.contratante_nome || d.fornecedor_nome || '—';
    const rep = d.representante_nome ? esc(d.representante_nome) + (d.representante_cpf ? ' — CPF ' + esc(d.representante_cpf) : '') : '';
    const assinInfo = d.status === 'assinado' ? `<div class="assn">Assinado eletronicamente por ${esc(d.assinante_nome)} (CPF ${esc(d.assinante_doc)}) em ${esc((d.assinado_em || '').replace('T', ' ').slice(0, 16))} · IP ${esc(d.ip)} · nos termos da MP nº 2.200-2/2001.</div>` : '';
    const w = window.open('', '_blank'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Contrato ${esc(d.codigo)}</title><style>
      @page { size:A4; margin:22mm 20mm; }
      body { font:13px/1.65 Georgia,'Times New Roman',serif; color:#1a1a1a; }
      .lh { border-bottom:2px solid #0E7C5A; padding-bottom:10px; margin-bottom:18px; }
      .lh .nm { font-size:16px; font-weight:bold; color:#0E7C5A; letter-spacing:.3px; }
      .lh .sub { font-size:11px; color:#555; margin-top:2px; }
      pre { white-space:pre-wrap; font:inherit; margin:0; text-align:justify; }
      .assn { margin-top:22px; font-size:11.5px; color:#0b6147; background:#eef7f2; border:1px solid #cfe7dc; border-radius:6px; padding:8px 10px; }
      .sign { margin-top:52px; display:flex; gap:40px; }
      .sign div { flex:1; text-align:center; border-top:1px solid #333; padding-top:6px; font-size:12px; }
      .rep { font-size:10.5px; color:#555; }
      @media print { button { display:none; } }
    </style></head><body>
      <div class="lh"><div class="nm">${esc(ced.nome || 'FARMÁCIA MUTTI LTDA')}</div><div class="sub">CNPJ ${esc(ced.cnpj || '')} · ${esc(ced.endereco || '')}</div></div>
      <pre>${esc(d.texto)}</pre>
      ${assinInfo}
      <div class="sign"><div>CEDENTE<br>${esc(ced.nome || 'Farmácia Mutti Ltda')}</div><div>CESSIONÁRIO<br>${esc(foNome)}${rep ? '<div class="rep">Rep.: ' + rep + '</div>' : ''}</div></div>
    </body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };
  if (!d) return <div style={s.vazio}>Carregando…</div>;
  if (d.erro) return <div style={s.vazio}>Erro ao carregar o contrato.</div>;
  const assinado = d.status === 'assinado', aguardando = d.status === 'aguardando';
  const link = linkNovo || (d.token ? window.location.origin + '/assinar.html?t=' + d.token : '');
  const copiar = () => { navigator.clipboard?.writeText(link); alert('Link copiado.'); };
  const whats = () => window.open('https://wa.me/?text=' + encodeURIComponent(`Contrato ${d.codigo} — Grupo Mutti. Assine aqui (precisa de ${textoProvas(d.exige)}):\n${link}`), '_blank');
  return <div style={{ display: 'grid', gap: 12 }}>
    <div style={{ ...s.card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', background: assinado ? '#E7F5EC' : aguardando ? '#FFF7ED' : '#F6F8FA' }}>
      <b style={{ fontSize: 13 }}>{assinado ? '✅ Contrato assinado' : aguardando ? '⏳ Aguardando assinatura' : '📝 Contrato (rascunho)'}</b>
      <span style={{ fontSize: 11.5, color: '#64748b' }}>{assinado ? `por ${d.assinante_nome || '—'} em ${(d.assinado_em || '').replace('T', ' ').slice(0, 16)}` : aguardando ? 'link de assinatura gerado — envie ao fornecedor' : 'edite o objeto e solicite a assinatura'}</span>
      <button onClick={imprimir} style={{ ...s.btnMini, marginLeft: 'auto' }}>🖨 Imprimir / PDF</button>
    </div>

    <div style={s.card}>
      <div style={s.lbl}>Contratante (fornecedor) <span style={{ color: '#94a3b8', fontWeight: 400 }}>— ajuste se o ERP estiver incorreto</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 8 }}>
        <input value={f.contratante_nome} onChange={e => set('contratante_nome', e.target.value)} disabled={assinado} placeholder={`Nome (padrão: ${d.fornecedor_nome || '—'})`} style={s.inp} />
        <input value={f.contratante_cnpj} onChange={e => set('contratante_cnpj', e.target.value)} disabled={assinado} placeholder="CNPJ" style={s.inp} />
        <input value={f.contratante_endereco} onChange={e => set('contratante_endereco', e.target.value)} disabled={assinado} placeholder="Endereço" style={s.inp} />
      </div>
      <div style={{ ...s.lbl, marginTop: 10 }}>Quem assina pela empresa <span style={{ color: '#B91C1C', fontWeight: 400 }}>— obrigatório; o CPF precisa bater na hora de assinar</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 8 }}>
        <input value={f.representante_nome} onChange={e => set('representante_nome', e.target.value)} disabled={assinado} placeholder="Nome do representante" style={s.inp} />
        <input value={f.representante_cpf} onChange={e => set('representante_cpf', e.target.value)} disabled={assinado} placeholder="CPF do representante" style={s.inp} />
      </div>
      <div style={{ ...s.lbl, marginTop: 10 }}>Objeto do contrato <span style={{ color: '#94a3b8', fontWeight: 400 }}>(editável — entra no texto)</span></div>
      <textarea value={objeto} onChange={e => setObjeto(e.target.value)} disabled={assinado} placeholder="Descreva o objeto do contrato…" style={{ ...s.inp, width: '100%', minHeight: 64, resize: 'vertical' }} />
      {!assinado && gestao && <button onClick={salvar} style={{ ...s.btn, marginTop: 8 }}>💾 Salvar dados do contrato</button>}
    </div>

    <div style={s.card}>
      <div style={s.lbl}>Contrato gerado</div>
      <pre style={{ background: '#FAFBFC', border: '1px solid #eee', borderRadius: 8, padding: 12, fontSize: 12.5, whiteSpace: 'pre-wrap', maxHeight: '38vh', overflow: 'auto', margin: 0 }}>{d.texto}</pre>
    </div>

    {gestao && !assinado && <div style={s.card}>
      <div style={s.lbl}>Assinatura eletrônica</div>
      {!aguardando ? <>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>Gera um link para o fornecedor assinar. Marque o que ele precisa enviar — nome, CPF e o aceite da MP são sempre pedidos; o IP e a data/hora ficam registrados.</div>
        <EscolhaProvas valor={exige} onChange={setExige} />
        <button onClick={solicitar} style={s.btn}>✍️ Solicitar assinatura</button>
      </> : <>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>Link de assinatura (envie ao fornecedor) · pede: <b>{textoProvas(d.exige)}</b></div>
        <input readOnly value={link} onFocus={e => e.target.select()} style={{ ...s.inp, width: '100%', fontSize: 12 }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button onClick={copiar} style={{ ...s.btnMini, borderColor: '#2E5C9E', color: '#2E5C9E' }}>🔗 Copiar link</button>
          <button onClick={whats} style={{ ...s.btnMini, borderColor: '#25D366', color: '#128C7E' }}>📲 WhatsApp</button>
          <button onClick={cancelar} style={{ ...s.mv, color: '#C0392B', marginLeft: 'auto' }}>cancelar solicitação</button>
        </div>
      </>}
    </div>}

    {assinado && <div style={s.card}>
      <div style={s.lbl}>Comprovação da assinatura</div>
      <div style={{ fontSize: 12.5, color: '#334', display: 'grid', gap: 3, marginBottom: 8 }}>
        <div>👤 <b>{d.assinante_nome || '—'}</b>{d.assinante_doc ? ` · ${d.assinante_doc}` : ''}</div>
        <div>🕓 {(d.assinado_em || '').replace('T', ' ').slice(0, 16)}</div>
        <div>🌐 IP: {d.ip || '—'}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {d.tem_selfie && <button onClick={() => verEv('selfie')} style={s.btnMini}>🤳 Selfie</button>}
        {d.tem_documento && <button onClick={() => verEv('documento')} style={s.btnMini}>📄 Documento</button>}
        {d.tem_assinatura && <button onClick={() => verEv('assinatura')} style={s.btnMini}>✍️ Assinatura</button>}
        {d.tem_pdf && <button onClick={() => API.get(`/trademkt/vendas/${vendaId}/contrato/pdf`, { responseType: 'blob' }).then(r => window.open(URL.createObjectURL(r.data), '_blank')).catch(() => alert('PDF indisponível.'))} style={{ ...s.btn }}>📄 PDF do contrato assinado</button>}
      </div>
    </div>}
  </div>;
}

function TermoVeiculacao({ API, vendaId }) {
  const { usuario } = useAuth();
  const gestao = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Controladoria', 'Comprador Beleza', 'Comprador Bem-estar', 'Marketing'].includes(usuario.funcao);
  const [d, setD] = useState(null); const [linkNovo, setLinkNovo] = useState('');
  const [exige, setExige] = useState(EXIGE_TUDO);
  const carregar = useCallback(() => API.get(`/trademkt/vendas/${vendaId}/veiculacao`).then(r => setD(r.data)).catch(() => setD({ erro: true })), [API, vendaId]);
  useEffect(() => { carregar(); }, [carregar]);
  const solicitar = () => API.post(`/trademkt/vendas/${vendaId}/veiculacao/solicitar`, { exige }).then(r => { setLinkNovo(window.location.origin + '/assinar.html?k=veiculacao&t=' + r.data.token); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const cancelar = () => { if (window.confirm('Cancelar a solicitação de assinatura do termo?')) API.post(`/trademkt/vendas/${vendaId}/veiculacao/cancelar`).then(() => { setLinkNovo(''); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const verEv = tipo => API.get(`/trademkt/vendas/${vendaId}/veiculacao/evidencia/${tipo}`, { responseType: 'blob' }).then(r => window.open(URL.createObjectURL(r.data), '_blank')).catch(() => alert('Não foi possível abrir.'));
  if (!d) return <div style={s.vazio}>Carregando termo…</div>;
  if (d.erro) return null;
  const assinado = d.status === 'assinado', aguardando = d.status === 'aguardando';
  const link = linkNovo || (d.token ? window.location.origin + '/assinar.html?k=veiculacao&t=' + d.token : '');
  const copiar = () => { navigator.clipboard?.writeText(link); alert('Link copiado.'); };
  const whats = () => window.open('https://wa.me/?text=' + encodeURIComponent(`Autorização de veiculação ${d.codigo} — Grupo Mutti. Assine aqui (precisa de ${textoProvas(d.exige)}):\n${link}`), '_blank');
  return <div style={{ ...s.card, border: '1px solid #DDEBE1' }}>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <b style={{ fontSize: 13 }}>📡 Termo de autorização de veiculação</b>
      <span style={{ ...s.tag, ...(assinado ? { background: '#E7F5EC', color: '#1E874B' } : aguardando ? { background: '#FFF7ED', color: '#B45309' } : {}) }}>{assinado ? '✅ assinado' : aguardando ? '⏳ aguardando' : 'rascunho'}</span>
      {!d.tem_comprovacao && <span style={{ fontSize: 11, color: '#B45309' }}>⚠ sem comprovação da execução ainda</span>}
    </div>
    <div style={{ fontSize: 11.5, color: '#64748b', margin: '4px 0 8px' }}>O fornecedor autoriza a veiculação da campanha conforme a comprovação. Mesma estrutura do contrato: você marca o que pedir (selfie, documento e/ou assinatura) e o aceite da MP é sempre pedido. Ao assinar, a negociação vai para <b>Em veiculação</b>.</div>
    <pre style={{ background: '#FAFBFC', border: '1px solid #eee', borderRadius: 8, padding: 10, fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: '26vh', overflow: 'auto', margin: '0 0 8px' }}>{d.texto}</pre>
    {gestao && !assinado && (!aguardando
      ? <div><EscolhaProvas valor={exige} onChange={setExige} /><button onClick={solicitar} style={s.btn}>✍️ Solicitar assinatura da veiculação</button></div>
      : <div>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>Link de assinatura · pede: <b>{textoProvas(d.exige)}</b></div>
        <input readOnly value={link} onFocus={e => e.target.select()} style={{ ...s.inp, width: '100%', fontSize: 12 }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button onClick={copiar} style={{ ...s.btnMini, borderColor: '#2E5C9E', color: '#2E5C9E' }}>🔗 Copiar</button>
          <button onClick={whats} style={{ ...s.btnMini, borderColor: '#25D366', color: '#128C7E' }}>📲 WhatsApp</button>
          <button onClick={cancelar} style={{ ...s.mv, color: '#C0392B', marginLeft: 'auto' }}>cancelar</button>
        </div>
      </div>)}
    {assinado && <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12.5, color: '#334', marginBottom: 6 }}>👤 <b>{d.assinante_nome}</b>{d.assinante_doc ? ` · ${d.assinante_doc}` : ''} · 🕓 {(d.assinado_em || '').replace('T', ' ').slice(0, 16)} · 🌐 {d.ip || '—'}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {d.tem_selfie && <button onClick={() => verEv('selfie')} style={s.btnMini}>🤳 Selfie</button>}
        {d.tem_documento && <button onClick={() => verEv('documento')} style={s.btnMini}>📄 Documento</button>}
        {d.tem_assinatura && <button onClick={() => verEv('assinatura')} style={s.btnMini}>✍️ Assinatura</button>}
        {d.tem_pdf && <button onClick={() => API.get(`/trademkt/vendas/${vendaId}/veiculacao/pdf`, { responseType: 'blob' }).then(r => window.open(URL.createObjectURL(r.data), '_blank')).catch(() => alert('PDF indisponível.'))} style={s.btn}>📄 PDF do termo</button>}
      </div>
    </div>}
  </div>;
}

function GerarParcelas({ onGerar }) {
  const [n, setN] = useState(1); const [prim, setPrim] = useState('');
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 10 }}>
      <label style={s.lbl}>Nº parcelas<input type="number" min="1" value={n} onChange={e => setN(Number(e.target.value))} style={{ ...s.inp, width: 80 }} /></label>
      <label style={s.lbl}>1º vencimento<input type="date" value={prim} onChange={e => setPrim(e.target.value)} style={s.inp} /></label>
      <button onClick={() => onGerar(n, prim)} style={s.btnMini}>Gerar parcelas</button>
    </div>
  );
}

function Cobranca({ API, gestao }) {
  const { usuario } = useAuth();
  const financeiro = ['Financeiro', 'Controladoria', 'Diretor Geral', 'Gestor Geral'].includes(usuario.funcao); // quem pode dar baixa
  const trade = gestao; // quem anexa o comprovante (perfis de trade)
  const [d, setD] = useState(null);
  const [cfg, setCfg] = useState(null);
  const carregar = useCallback(() => API.get('/trademkt/cobranca').then(r => setD(r.data)).catch(() => setD({ parcelas: [], resumo: {} })), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if (gestao) API.get('/trademkt/cobranca/config').then(r => setCfg(r.data)).catch(() => {}); }, [API, gestao]);
  const salvarCfg = patch => { const novo = { ...cfg, ...patch }; setCfg(novo); API.post('/trademkt/cobranca/config', { auto: novo.auto, dias: novo.dias }).catch(() => {}); };
  if (!d) return <div style={s.card}>Carregando…</div>;
  const baixar = pid => API.post('/trademkt/parcelas/' + pid + '/baixa', {}).then(carregar).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const anexar = (pid, file) => { if (!file) return; const r = new FileReader(); r.onload = () => API.post(`/trademkt/parcelas/${pid}/comprovante`, { foto: r.result, mime: file.type }).then(carregar).catch(e => alert(e.response?.data?.erro || 'Erro')); r.readAsDataURL(file); };
  const verComprov = pid => API.get(`/trademkt/parcelas/${pid}/comprovante`, { responseType: 'blob' }).then(r => window.open(URL.createObjectURL(r.data), '_blank')).catch(() => alert('Não foi possível abrir.'));
  const cobrar = vid => API.post('/trademkt/cobranca/email', { venda_id: vid }).then(r => alert('E-mail de cobrança enviado para ' + r.data.enviado_para)).catch(e => alert(e.response?.data?.erro || 'Erro ao enviar.'));
  const abertas = (d.parcelas || []).filter(p => !p.recebido);
  const porVenda = {}; abertas.forEach(p => { (porVenda[p.venda_id] = porVenda[p.venda_id] || { codigo: p.codigo, fornecedor: p.fornecedor_nome, email: p.contato_email, parcelas: [] }).parcelas.push(p); });
  const r = d.resumo || {};
  return <div style={{ display: 'grid', gap: 12 }}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
      {[['Total a receber', brl(r.total_aberto), '#B7791F'], ['Vencidas', r.vencido || 0, '#C0392B'], ['Valor vencido', brl(r.valor_vencido), '#C0392B'], ['Comprov. p/ conferir', r.com_comprovante_pendente || 0, '#2E5C9E']].map(([lab, val, cor]) =>
        <div key={lab} style={{ ...s.card, marginBottom: 0 }}><div style={{ fontSize: 20, fontWeight: 800, color: cor }}>{val}</div><div style={{ fontSize: 11.5, color: '#888' }}>{lab}</div></div>)}
    </div>
    {!d.smtp && <div style={{ ...s.card, background: '#FCF7EA', color: '#8A6D3B', fontSize: 12.5 }}>⚠️ SMTP não configurado no servidor — o e-mail de cobrança só funciona depois de preencher SMTP_* no .env.</div>}
    {gestao && cfg && <div style={{ ...s.card, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: cfg.auto ? '#EEF7F0' : undefined }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>
        <input type="checkbox" checked={!!cfg.auto} disabled={!d.smtp} onChange={e => salvarCfg({ auto: e.target.checked })} />
        🤖 Cobrança automática por e-mail
      </label>
      <span style={{ fontSize: 12.5, color: '#666' }}>reenviar a cada
        <input type="number" min="1" max="60" value={cfg.dias} onChange={e => salvarCfg({ dias: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })} style={{ ...s.inp, width: 56, padding: '3px 6px', margin: '0 6px' }} />
        dia(s) enquanto a parcela estiver vencida em aberto</span>
      {cfg.auto && <span style={{ ...s.tag, background: '#D7EBDD', color: '#1E874B' }}>ligada</span>}
    </div>}
    {Object.keys(porVenda).length === 0 && <div style={s.card}>Nada a receber em aberto. 🎉</div>}
    {Object.entries(porVenda).map(([vid, v]) => { const tot = v.parcelas.reduce((a, p) => a + (Number(p.valor) || 0), 0);
      return <div key={vid} style={s.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div><b>{v.codigo}</b> · {v.fornecedor} <span style={{ color: '#888', fontSize: 12 }}>{v.email || '(sem e-mail)'}</span></div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><b style={{ color: '#B7791F' }}>{brl(tot)}</b>{gestao && <button onClick={() => cobrar(vid)} disabled={!v.email} style={{ ...s.btn, ...(v.email ? {} : { opacity: .5, cursor: 'not-allowed' }) }}>📧 Cobrar por e-mail</button>}</div>
        </div>
        <table style={{ width: '100%', fontSize: 12.5, marginTop: 8, borderCollapse: 'collapse' }}><tbody>
          {v.parcelas.map(p => <tr key={p.id} style={{ borderTop: '1px solid #f3f3f3' }}>
            <td style={{ padding: '4px 0' }}>Parcela {p.numero} · {dBR(p.vencimento)} · {p.forma || '—'}</td>
            <td>{p.situacao === 'vencido' ? <span style={{ ...s.tag, background: '#FBEAEA', color: '#C0392B' }}>vencida {p.dias_atraso}d</span> : <span style={s.tag}>a vencer</span>}
              {p.tem_comprovante ? <span onClick={() => verComprov(p.id)} title="ver comprovante" style={{ ...s.tag, background: '#E7F0FB', color: '#2E5C9E', marginLeft: 4, cursor: 'pointer' }}>📎 comprovante</span>
                : <span style={{ ...s.tag, background: '#FBEAEA', color: '#C0392B', marginLeft: 4 }}>⚠ sem comprovante</span>}</td>
            <td style={{ textAlign: 'right' }}>{brl(p.valor)}</td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              {trade && <label style={{ ...s.mv, cursor: 'pointer', color: '#2E5C9E' }}>📎 {p.tem_comprovante ? 'trocar' : 'anexar'}<input type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={e => anexar(p.id, e.target.files[0])} /></label>}
              {financeiro && <button onClick={() => baixar(p.id)} disabled={!p.tem_comprovante} title={p.tem_comprovante ? 'Dar baixa' : 'Precisa do comprovante (anexado pelo Trade)'} style={{ ...s.mv, marginLeft: 8, ...(p.tem_comprovante ? { color: '#1E874B' } : { opacity: .45, cursor: 'not-allowed' }) }}>dar baixa</button>}
            </td>
          </tr>)}
        </tbody></table>
      </div>;
    })}
  </div>;
}

function Dashboard({ API, onAba }) {
  const [d, setD] = useState(null); const [loja, setLoja] = useState(''); const [lojas, setLojas] = useState([]);
  const [espItens, setEspItens] = useState([]); const [lojaAberta, setLojaAberta] = useState('');  // clicar na loja → ver os espaços
  const [apur, setApur] = useState([]);
  const [fil, setFil] = useState({ plano: '', espaco: '', fornecedor: '', de: '', ate: '', uso: '' }); const [filD, setFilD] = useState(null);
  const carregar = useCallback(() => API.get('/trademkt/dashboard', { params: { loja: loja || undefined } }).then(r => setD(r.data)).catch(() => {}), [API, loja]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { API.get('/trademkt/planos-apuracao').then(r => setApur(r.data.planos || [])).catch(() => {}); }, [API]);
  useEffect(() => { API.get('/trademkt/dashboard-filtro', { params: { plano: fil.plano || undefined, espaco: fil.espaco || undefined, fornecedor: fil.fornecedor || undefined, de: fil.de || undefined, ate: fil.ate || undefined, uso: fil.uso || undefined } }).then(r => setFilD(r.data)).catch(() => {}); }, [API, fil]);
  useEffect(() => { API.get('/trademkt/espaco-loja').then(r => { const it = r.data.itens || []; setEspItens(it); setLojas([...new Set(it.map(i => i.loja_nome))]); }).catch(() => {}); }, [API]);
  const k = d?.kpis;
  const cards = k ? [
    ['Total de Espaços', k.total, '#2E5C9E'], ['Espaços Vendidos', k.vendidos, '#1E874B'],
    ['Disponíveis', k.disponiveis, '#B7791F'], ['Taxa de Ocupação', k.ocupacao + '%', '#7A4FB0'],
    ['Potencial (mês)', brl(k.potencial), '#1E874B'], ['Potencial Perdido', brl(k.potencialPerdido), '#C0392B'],
    ['Produtos Monitorados', k.monitorados, '#555'],
  ] : [];
  const COLS_L = [
    { k: 'loja', label: 'Loja', tipo: 'txt', get: l => l.loja || '' },
    { k: 'total', label: 'Total', tipo: 'num', right: true, get: l => l.total || 0 },
    { k: 'vendidos', label: 'Vendidos', tipo: 'num', right: true, get: l => l.vendidos || 0 },
    { k: 'disponiveis', label: 'Disponíveis', tipo: 'num', right: true, get: l => l.disponiveis || 0 },
    { k: 'ocupacao', label: 'Ocupação', tipo: 'num', right: true, get: l => l.ocupacao || 0 },
    { k: 'receita', label: 'Receita', tipo: 'num', right: true, get: l => l.receita || 0 },
    { k: 'potencial', label: 'Potencial', tipo: 'num', right: true, get: l => l.potencial || 0 },
  ];
  const { linhas: linhasL, ordem: ordemL, clicar: clicarL, seta: setaL } = useOrdenavel(d?.lojas, COLS_L, { col: 'potencial', dir: 'desc' });
  return (
    <div>
      <div style={{ ...s.card, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 13 }}>📊 Visão geral de espaços e vendas</b>
        <select value={loja} onChange={e => setLoja(e.target.value)} style={{ ...s.inp, marginLeft: 'auto' }}><option value="">Todas as lojas</option>{lojas.map(l => <option key={l} value={l}>{l}</option>)}</select>
      </div>
      <div style={{ ...s.card }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'nowrap', overflowX: 'auto' }}>
          <b style={{ fontSize: 12.5, flexShrink: 0 }}>🔎 Filtrar:</b>
          <select value={fil.plano} onChange={e => setFil(f => ({ ...f, plano: e.target.value }))} style={{ ...s.inp, flex: '1 1 120px', minWidth: 110 }}><option value="">Todos os planos</option>{(filD?.planos || []).map(p => <option key={p} value={p}>{p}</option>)}</select>
          <select value={fil.espaco} onChange={e => setFil(f => ({ ...f, espaco: e.target.value }))} style={{ ...s.inp, flex: '1 1 120px', minWidth: 110 }}><option value="">Todos os espaços</option>{(filD?.espacos || []).map(x => <option key={x} value={x}>{x}</option>)}</select>
          <select value={fil.fornecedor} onChange={e => setFil(f => ({ ...f, fornecedor: e.target.value }))} style={{ ...s.inp, flex: '1 1 140px', minWidth: 120 }}><option value="">Todos os fornecedores</option>{(filD?.fornecedores || []).map(x => <option key={x} value={x}>{x}</option>)}</select>
          <select value={fil.uso} onChange={e => setFil(f => ({ ...f, uso: e.target.value }))} style={{ ...s.inp, flex: '1 1 130px', minWidth: 120 }} title="Espaço usado pela própria empresa"><option value="">Venda + uso interno</option><option value="0">Só venda real</option><option value="1">Só uso interno (própria empresa)</option></select>
          <label style={{ fontSize: 11.5, color: '#7a8a8c', flexShrink: 0 }}>de <input type="date" value={fil.de} onChange={e => setFil(f => ({ ...f, de: e.target.value }))} style={{ ...s.inp, padding: '5px 7px' }} /></label>
          <label style={{ fontSize: 11.5, color: '#7a8a8c', flexShrink: 0 }}>até <input type="date" value={fil.ate} onChange={e => setFil(f => ({ ...f, ate: e.target.value }))} style={{ ...s.inp, padding: '5px 7px' }} /></label>
          {(fil.plano || fil.espaco || fil.fornecedor || fil.de || fil.ate || fil.uso) && <button style={{ ...s.btnMini, flexShrink: 0 }} onClick={() => setFil({ plano: '', espaco: '', fornecedor: '', de: '', ate: '', uso: '' })}>limpar</button>}
        </div>
        {filD && <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13, marginTop: 10, paddingTop: 8, borderTop: '1px solid #f1f5f9' }}>
          <span><span style={{ color: '#7a8a8c' }}>Negociações:</span> <b>{filD.n}</b></span>
          <span><span style={{ color: '#7a8a8c' }}>Fechado:</span> <b style={{ color: '#1E874B' }}>{brl(filD.fechado)}</b></span>
          <span><span style={{ color: '#7a8a8c' }}>Pendente:</span> <b style={{ color: '#6D4AA8' }}>{brl(filD.pendente)}</b></span>
          <span><span style={{ color: '#7a8a8c' }}>Deixado de ganhar:</span> <b style={{ color: '#8A6D3B' }}>{brl(filD.deixado)}</b></span>
        </div>}
      </div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 12, overflowX: 'auto', paddingBottom: 2 }}>
        {cards.map(([lab, val, cor]) => (
          <div key={lab} style={{ ...s.card, marginBottom: 0, flex: '1 1 0', minWidth: 118 }}>
            <div style={{ fontSize: 19, fontWeight: 800, color: cor, whiteSpace: 'nowrap' }}>{val}</div>
            <div style={{ fontSize: 11.5, color: '#888' }}>{lab}</div>
          </div>
        ))}
      </div>
      {k && k.vendidoTotal != null && <div style={{ display: 'flex', gap: 10, marginBottom: 12, overflowX: 'auto', paddingBottom: 2 }}>
        {[['A receber', brl(k.aReceber), '#B7791F'], ['Recebido', brl(k.recebido), '#2E5C9E'], ['Deixado de ganhar', brl(k.deixadoGanhar || 0), '#8A6D3B', k.usoInternoQtd ? `${k.usoInternoQtd} espaço(s) em uso interno` : null]].map(([lab, val, cor, sub]) =>
          <div key={lab} style={{ ...s.card, marginBottom: 0, flex: '1 1 0', minWidth: 140 }}><div style={{ fontSize: 19, fontWeight: 800, color: cor, whiteSpace: 'nowrap' }}>{val}</div><div style={{ fontSize: 11.5, color: '#888' }}>{lab}</div>{sub && <div style={{ fontSize: 10.5, color: '#aaa', marginTop: 1 }}>{sub}</div>}</div>)}
      </div>}
      {d?.pipeline && <div style={{ ...s.card }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Funil de negociações</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {[['pedido', 'Pedido'], ['negociacao', 'Negociação'], ['confirmado', 'Confirmado'], ['briefing', 'Briefing'], ['aguardando', 'Aguardando'], ['vigente', 'Em veiculação'], ['encerrado', 'Encerrado']].map(([st, lab]) => { const p = d.pipeline[st] || { n: 0, valor: 0 }; return <div key={st} onClick={() => onAba && onAba('vendas')} title="Ver no funil (Negociações)" style={{ flex: '1 1 120px', minWidth: 110, background: '#f8fafc', borderRadius: 10, padding: 10, cursor: onAba ? 'pointer' : 'default' }}><div style={{ fontSize: 11, color: '#64748b' }}>{lab}</div><div style={{ fontWeight: 800, fontSize: 18 }}>{p.n}</div><div style={{ fontSize: 11, color: '#1E874B' }}>{brl(p.valor)}</div></div>; })}
        </div>
      </div>}
      {apur.length > 0 && <div style={s.card}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>📋 Apuração por plano comercial</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ textAlign: 'left', color: '#7a8a8c', borderBottom: '2px solid #eef1f4' }}>
              {['Plano', 'Negociações', 'Fechadas', 'R$ fechado', 'Em aberto', 'R$ total'].map(h => <th key={h} style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{h}</th>)}
            </tr></thead>
            <tbody>{apur.map(p => (
              <tr key={p.plano} style={{ borderBottom: '1px solid #f3f5f7' }}>
                <td style={{ padding: '6px 8px', fontWeight: 600, color: '#6D4AA8' }}>📋 {p.plano}</td>
                <td style={{ padding: '6px 8px' }}>{p.n}</td>
                <td style={{ padding: '6px 8px' }}>{p.n_fechado}</td>
                <td style={{ padding: '6px 8px', fontWeight: 700, color: '#1E874B' }}>{brl(p.valor_fechado)}</td>
                <td style={{ padding: '6px 8px', color: '#B7791F' }}>{p.n_aberto}</td>
                <td style={{ padding: '6px 8px' }}>{brl(p.valor)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 12, marginBottom: 12 }}>
        <div style={s.card}><div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Negociações recentes</div>
          {(d?.recentes || []).map(r => <div key={r.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, padding: '5px 0', borderTop: '1px solid #f3f3f3' }}><span><b>{r.codigo}</b> · {r.fornecedor_nome} {r.origem === 'portal' ? '🌐' : ''}</span><span style={{ color: '#1E874B', fontWeight: 700 }}>{brl(r.valor)}</span></div>)}
          {!(d?.recentes || []).length && <div style={{ fontSize: 12, color: '#aaa' }}>Sem negociações.</div>}
        </div>
        <div style={s.card}><div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Top fornecedores <span style={{ fontWeight: 400, color: '#999' }}>· por valor fechado</span></div>
          {(d?.topForn || []).map(f => <div key={f.nome} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, padding: '5px 0', borderTop: '1px solid #f3f3f3' }}><span>{f.nome} <span style={{ color: '#999' }}>· {f.n}</span></span><span style={{ color: '#1E874B', fontWeight: 700 }}>{brl(f.valor)}</span></div>)}
          {!(d?.topForn || []).length && <div style={{ fontSize: 12, color: '#aaa' }}>Sem dados.</div>}
        </div>
      </div>
      <div style={s.card}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Performance por loja <span style={{ fontWeight: 400, color: '#999' }}>· ordenado por potencial</span></div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr>{COLS_L.map(c => <ThOrd key={c.k} c={c} ordem={ordemL} clicar={clicarL} seta={setaL} base={s.th} />)}</tr></thead>
            <tbody>{linhasL.map(l => {
              const aberta = lojaAberta === l.loja;
              const esp = espItens.filter(i => i.loja_nome === l.loja);
              return (
                <React.Fragment key={l.loja}>
                  <tr onClick={() => setLojaAberta(aberta ? '' : l.loja)} style={{ borderTop: '1px solid #f2f2f2', cursor: 'pointer', background: aberta ? '#F7F5FC' : 'transparent' }} title="clique para ver os espaços desta loja">
                    <td style={s.td}><span style={{ color: '#999', marginRight: 4 }}>{aberta ? '▾' : '▸'}</span><b>{l.loja}</b></td>
                    <td style={s.tdR}>{l.total}</td>
                    <td style={{ ...s.tdR, color: '#1E874B' }}>{l.vendidos}</td>
                    <td style={{ ...s.tdR, color: '#B7791F' }}>{l.disponiveis}</td>
                    <td style={s.tdR}>{l.ocupacao}%</td>
                    <td style={s.tdR}>{brl(l.receita)}</td>
                    <td style={{ ...s.tdR, color: '#888' }}>{brl(l.potencial)}</td>
                  </tr>
                  {aberta && <tr><td colSpan={7} style={{ padding: '4px 10px 12px', background: '#FAFAFE' }}>
                    {esp.length ? <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead><tr>{['Espaço', 'Vagas', 'Ocupadas', 'Livres', 'Preço'].map((h, i) => <th key={h} style={{ ...s.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                      <tbody>{esp.map(e => (
                        <tr key={e.id} style={{ borderTop: '1px solid #eee' }}>
                          <td style={s.td}>{e.area ? e.area + ' · ' : ''}{e.espaco}</td>
                          <td style={s.tdR}>{e.quantidade || 0}</td>
                          <td style={{ ...s.tdR, color: '#1E874B' }}>{e.ocupados || 0}</td>
                          <td style={{ ...s.tdR, color: (e.disponiveis || 0) > 0 ? '#B7791F' : '#C0392B' }}>{e.disponiveis || 0}</td>
                          <td style={s.tdR}>{brl(e.preco_unit)}</td>
                        </tr>))}</tbody>
                    </table> : <div style={{ fontSize: 12, color: '#aaa' }}>Nenhum espaço cadastrado nesta loja.</div>}
                  </td></tr>}
                </React.Fragment>
              );
            })}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const PLACEHOLDERS = ['@Codigo', '@Fornecedor', '@FornecedorCnpj', '@Tema', '@VigenciaInicio', '@VigenciaFim', '@FormaPagamento', '@Valor', '@Lojas', '@Espacos', '@DataHoje'];
function ModeloContrato({ API, onClose }) {
  const [txt, setTxt] = useState(''); const [padrao, setPadrao] = useState(''); const [msg, setMsg] = useState(''); const ref = useRef();
  useEffect(() => { API.get('/trademkt/contrato-template').then(r => { setTxt(r.data.template || ''); setPadrao(r.data.padrao || ''); }).catch(() => {}); }, [API]);
  const inserir = ph => { const el = ref.current; if (!el) { setTxt(t => t + ph); return; } const s0 = el.selectionStart, e0 = el.selectionEnd; setTxt(t => t.slice(0, s0) + ph + t.slice(e0)); };
  const salvar = () => API.post('/trademkt/contrato-template', { template: txt }).then(() => { setMsg('✅ Modelo salvo.'); setTimeout(() => setMsg(''), 2500); }).catch(() => setMsg('Erro.'));
  return (
    <div onClick={onClose} style={s.overlay}><div onClick={e => e.stopPropagation()} style={{ ...s.modal, maxWidth: 720 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}><b>📄 Modelo de contrato</b><button onClick={onClose} style={s.btnMini}>✕ Fechar</button></div>
      <div style={{ fontSize: 11.5, color: '#888', marginBottom: 6 }}>Use os campos abaixo — eles são preenchidos automaticamente ao gerar o contrato de cada negociação. Clique p/ inserir:</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>{PLACEHOLDERS.map(p => <button key={p} onClick={() => inserir(p)} style={{ ...s.mv, fontFamily: 'monospace' }}>{p}</button>)}</div>
      <textarea ref={ref} value={txt} onChange={e => setTxt(e.target.value)} style={{ ...s.inp, width: '100%', minHeight: 260, fontFamily: 'monospace', fontSize: 12.5, resize: 'vertical' }} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
        <button onClick={salvar} style={s.btn}>💾 Salvar modelo</button>
        <button onClick={() => setTxt(padrao)} style={s.btnMini}>restaurar padrão</button>
        {msg && <span style={{ fontSize: 12, color: '#1E874B' }}>{msg}</span>}
      </div>
    </div></div>
  );
}
function ContratoGerado({ API, vendaId, onClose }) {
  const [txt, setTxt] = useState(null);
  useEffect(() => { API.get(`/trademkt/vendas/${vendaId}/contrato`).then(r => setTxt(r.data.texto || '')).catch(() => setTxt('Erro ao gerar.')); }, [API, vendaId]);
  const copiar = () => { navigator.clipboard?.writeText(txt || ''); };
  const imprimir = () => { const w = window.open('', '_blank'); if (w) { w.document.write('<pre style="font:13px/1.5 system-ui;white-space:pre-wrap;padding:24px">' + (txt || '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])) + '</pre>'); w.document.close(); w.print(); } };
  return (
    <div onClick={onClose} style={s.overlay}><div onClick={e => e.stopPropagation()} style={{ ...s.modal, maxWidth: 640 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}><b>📄 Contrato gerado</b><button onClick={onClose} style={s.btnMini}>✕ Fechar</button></div>
      {txt == null ? <div style={s.vazio}>gerando…</div> : <pre style={{ background: '#FAFBFC', border: '1px solid #eee', borderRadius: 8, padding: 12, fontSize: 12.5, whiteSpace: 'pre-wrap', maxHeight: '60vh', overflow: 'auto' }}>{txt}</pre>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><button onClick={copiar} style={s.btnMini}>📋 Copiar</button><button onClick={imprimir} style={s.btn}>🖨 Imprimir / PDF</button></div>
    </div></div>
  );
}

function GruposEconomicos({ API, gestao }) {
  const [grupos, setGrupos] = useState([]); const [nome, setNome] = useState('');
  const carregar = useCallback(() => API.get('/trademkt/grupos-economicos').then(r => setGrupos(r.data.grupos || [])).catch(() => {}), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  const criar = () => { if (!nome.trim()) return; API.post('/trademkt/grupos-economicos', { nome: nome.trim() }).then(() => { setNome(''); carregar(); }); };
  const del = id => { if (window.confirm('Excluir este grupo econômico?')) API.delete(`/trademkt/grupos-economicos/${id}`).then(carregar); };
  const addForn = (gid, f) => API.post(`/trademkt/grupos-economicos/${gid}/fornecedor`, { fornecedor_id: f.id, fornecedor_nome: f.nome }).then(carregar);
  const delForn = fid => API.delete(`/trademkt/grupos-economicos/fornecedor/${fid}`).then(carregar);
  return (
    <div>
      {gestao && <div style={{ ...s.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome do grupo (ex.: Grupo Hypera, Grupo EMS)…" style={{ ...s.inp, flex: 1, minWidth: 220 }} onKeyDown={e => e.key === 'Enter' && criar()} />
        <button onClick={criar} style={s.btn}>+ Criar grupo</button>
      </div>}
      <div style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>Agrupe fornecedores da mesma matriz/econômico. Útil p/ visão consolidada e apuração de acordos por grupo.</div>
      {grupos.length === 0 && <div style={s.card}>Nenhum grupo econômico ainda.</div>}
      {grupos.map(g => (
        <div key={g.id} style={s.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>🏢 {g.nome} <span style={{ fontWeight: 400, color: '#999', fontSize: 12 }}>· {(g.fornecedores || []).length} fornecedor(es)</span></div>
            {gestao && <button onClick={() => del(g.id)} style={s.mv}>excluir</button>}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: gestao ? 8 : 0 }}>
            {(g.fornecedores || []).map(f => <span key={f.id} style={{ fontSize: 12, background: '#F1F5FA', border: '1px solid #DDE7F0', borderRadius: 20, padding: '3px 10px', display: 'inline-flex', gap: 6, alignItems: 'center' }}>{f.fornecedor_nome}{gestao && <button onClick={() => delForn(f.id)} style={{ border: 'none', background: 'none', color: '#C0392B', cursor: 'pointer', fontSize: 13, padding: 0 }}>✕</button>}</span>)}
            {(g.fornecedores || []).length === 0 && <span style={{ fontSize: 11.5, color: '#aaa' }}>Sem fornecedores.</span>}
          </div>
          {gestao && <BuscaERP API={API} rota="/trademkt/erp/fornecedores" campo="fornecedores" placeholder="+ adicionar fornecedor do ERP…" onPick={f => addForn(g.id, f)} />}
        </div>
      ))}
    </div>
  );
}

function FotoPonto({ API, item, gestao, onChange }) {
  const [src, setSrc] = useState(null); const [aberta, setAberta] = useState(false); const inputRef = useRef();
  useEffect(() => { let vivo = true; if (item.tem_foto) API.get(`/trademkt/espaco-loja/${item.id}/foto`).then(r => { if (vivo) setSrc(r.data.foto); }).catch(() => {}); else setSrc(null); return () => { vivo = false; }; }, [API, item.id, item.tem_foto]);
  const enviar = e => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 3 * 1024 * 1024) { alert('Foto muito grande (máx 3MB).'); return; }
    const rd = new FileReader(); rd.onload = () => API.put(`/trademkt/espaco-loja/${item.id}/foto`, { foto: rd.result }).then(() => onChange && onChange()).catch(err => alert(err.response?.data?.erro || 'Erro ao enviar foto.')); rd.readAsDataURL(f);
  };
  const remover = () => API.put(`/trademkt/espaco-loja/${item.id}/foto`, { foto: null }).then(() => { setSrc(null); onChange && onChange(); });
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      {src ? <img src={src} alt="ponto" onClick={() => setAberta(true)} style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 6, cursor: 'zoom-in', border: '1px solid #ddd' }} />
        : <span style={{ fontSize: 16, opacity: .35 }}>🏷️</span>}
      {gestao && <button onClick={() => inputRef.current?.click()} style={{ ...s.mv, padding: '2px 6px' }} title={src ? 'trocar foto' : 'adicionar foto do ponto'}>📷</button>}
      {gestao && src && <button onClick={remover} style={{ ...s.mv, padding: '2px 6px' }} title="remover foto">✕</button>}
      <input ref={inputRef} type="file" accept="image/*" onChange={enviar} style={{ display: 'none' }} />
      {aberta && src && <div onClick={() => setAberta(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', display: 'grid', placeItems: 'center', zIndex: 1000, cursor: 'zoom-out' }}>
        <img src={src} alt="ponto" style={{ maxWidth: '90vw', maxHeight: '90vh', borderRadius: 10 }} />
      </div>}
    </div>
  );
}

// Unidades de um espaço-loja (Monitor 3 → C1, C2, C3): cada vaga com rótulo + foto própria.
function UnidadesEspaco({ API, p, gestao }) {
  const [uns, setUns] = useState(null);
  const carregar = useCallback(() => API.get(`/trademkt/espaco-loja/${p.id}/unidades`).then(r => setUns(r.data.unidades || [])).catch(() => setUns([])), [API, p.id]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvarRotulo = (numero, rotulo) => API.put(`/trademkt/espaco-loja/${p.id}/unidades/${numero}`, { rotulo }).then(carregar).catch(() => {});
  if (!uns) return <div style={{ padding: 8, fontSize: 12, color: '#888' }}>carregando unidades…</div>;
  return (
    <div style={{ padding: '8px 4px', background: '#fafcff' }}>
      <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 6 }}>🏷️ Identifique cada uma das <b>{p.quantidade}</b> vagas com um nome (ex.: C1, C2, C3) e uma foto — pra saber qual gôndola/monitor é qual na loja.</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {uns.map(u => <UnidadeCard key={u.numero} API={API} p={p} u={u} gestao={gestao} onChange={carregar} salvarRotulo={salvarRotulo} />)}
      </div>
    </div>
  );
}
function UnidadeCard({ API, p, u, gestao, onChange, salvarRotulo }) {
  const [src, setSrc] = useState(null); const [rot, setRot] = useState(u.rotulo); const inputRef = useRef();
  useEffect(() => { let v = true; if (u.tem_foto) API.get(`/trademkt/espaco-loja/${p.id}/unidades/${u.numero}/foto`).then(r => { if (v) setSrc(r.data.foto); }).catch(() => {}); else setSrc(null); return () => { v = false; }; }, [API, p.id, u.numero, u.tem_foto]);
  const enviar = e => { const f = e.target.files && e.target.files[0]; if (!f) return; if (f.size > 3 * 1024 * 1024) { alert('Foto muito grande (máx 3MB).'); return; } const rd = new FileReader(); rd.onload = () => API.put(`/trademkt/espaco-loja/${p.id}/unidades/${u.numero}`, { foto: rd.result }).then(onChange).catch(err => alert(err.response?.data?.erro || 'Erro ao enviar foto.')); rd.readAsDataURL(f); };
  const remover = () => API.put(`/trademkt/espaco-loja/${p.id}/unidades/${u.numero}`, { foto: null }).then(() => { setSrc(null); onChange(); });
  return (
    <div style={{ width: 118, border: '1px solid #e5eaf0', borderRadius: 10, padding: 8, background: '#fff', textAlign: 'center' }}>
      <div style={{ width: '100%', height: 82, borderRadius: 8, background: '#f1f5f9', overflow: 'hidden', display: 'grid', placeItems: 'center', cursor: src ? 'zoom-in' : 'default' }} onClick={() => src && window.open(src, '_blank')}>
        {src ? <img src={src} alt={rot} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 22, opacity: .3 }}>📷</span>}
      </div>
      {gestao ? <input value={rot} onChange={e => setRot(e.target.value)} onBlur={() => rot !== u.rotulo && salvarRotulo(u.numero, rot)} placeholder={'C' + u.numero} style={{ width: '100%', textAlign: 'center', border: '1px solid #e3e8ea', borderRadius: 6, padding: '4px', fontSize: 12.5, fontWeight: 700, marginTop: 6, boxSizing: 'border-box' }} />
        : <div style={{ fontWeight: 700, marginTop: 6 }}>{rot}</div>}
      {gestao && <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginTop: 5 }}>
        <button onClick={() => inputRef.current && inputRef.current.click()} style={{ ...s.mv, padding: '2px 7px' }}>{src ? '📷 trocar' : '📷 foto'}</button>
        {src && <button onClick={remover} style={{ ...s.mv, padding: '2px 6px', color: '#B91C1C' }}>✕</button>}
      </div>}
      <input ref={inputRef} type="file" accept="image/*" capture="environment" onChange={enviar} style={{ display: 'none' }} />
    </div>
  );
}

// Edição completa de uma posição comercializável (tmkt_espaco_loja) — PATCH /portal/espaco/:id
function PosicaoEditModal({ API, p, onClose, onSaved }) {
  const fam = familiaDe(p);
  const ehFis = fam === 'fisico';
  const [f, setF] = useState({
    area: p.area || '', espaco: p.espaco || '', tamanho: p.tamanho || '', descricao: p.descricao || '',
    midia: p.midia || 'ambos', modo_venda: p.modo_venda || 'periodo', unidade: p.unidade || 'mes',
    quantidade: p.quantidade || 1, preco_unit: p.preco_unit ?? '', preco_min: p.preco_min ?? '',
    limite_dia: p.limite_dia ?? '', limite_mes: p.limite_mes ?? '',
    disponivel: !!p.disponivel, destaque: !!p.destaque,
  });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const salvar = () => {
    if (!String(f.espaco).trim()) return alert('Dê um nome à posição.');
    const body = {
      area: f.area, espaco: f.espaco, tamanho: f.tamanho, descricao: f.descricao,
      modo_venda: f.modo_venda, unidade: f.unidade, quantidade: f.quantidade, preco_unit: f.preco_unit, preco_min: f.preco_min,
      disponivel: f.disponivel, destaque: f.destaque,
    };
    if (ehFis) body.midia = f.midia;
    body.limite_dia = f.limite_dia; body.limite_mes = f.limite_mes;
    API.patch(`/trademkt/portal/espaco/${p.id}`, body).then(() => { onSaved(); onClose(); }).catch(e => alert(e.response?.data?.erro || 'Erro ao salvar.'));
  };
  return <div style={s.overlay} onClick={onClose}><div style={{ ...s.modal, maxWidth: 520 }} onClick={e => e.stopPropagation()}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
      <b style={{ fontSize: 15 }}>✎ Editar posição</b><button onClick={onClose} style={s.btnMini}>✕</button>
    </div>
    <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 10 }}>{FAMN[fam] || fam} · {p.local}</div>
    <div style={{ display: 'grid', gap: 10 }}>
      <label style={s.lbl}>Área<input value={f.area} onChange={e => set('area', e.target.value)} style={s.inp} /></label>
      <label style={s.lbl}>Posição (espaço)<input value={f.espaco} onChange={e => set('espaco', e.target.value)} style={s.inp} /></label>
      <label style={s.lbl}>Tamanho / especificação<input value={f.tamanho} onChange={e => set('tamanho', e.target.value)} placeholder="ex.: 1/4 de página, 1,20m, 1080×1080" style={s.inp} /></label>
      <label style={s.lbl}>O que é / descrição <span style={{ fontWeight: 400, color: '#94a3b8' }}>(aparece no portal)</span><input value={f.descricao} onChange={e => set('descricao', e.target.value)} style={s.inp} /></label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {ehFis && <label style={s.lbl}>Mídia<select value={f.midia} onChange={e => set('midia', e.target.value)} style={s.inp}>{MIDIA_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
        <label style={s.lbl}>Modo de venda<select value={f.modo_venda} onChange={e => set('modo_venda', e.target.value)} style={s.inp}><option value="periodo">Período fechado</option><option value="insercao">Inserção (qtd)</option></select></label>
        <label style={s.lbl}>Cobrança (unidade)<select value={f.unidade} onChange={e => set('unidade', e.target.value)} style={s.inp}>{UNID_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div style={{ background: '#FBFBFD', border: '1px solid #eef0f4', borderRadius: 10, padding: '8px 10px' }}>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 2 }}>🧮 Capacidade de entrega <span style={{ fontWeight: 400, color: '#94a3b8' }}>(trava anti-oversell — o portal só vende até isso)</span></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={s.lbl}>Limite por dia<input type="number" value={f.limite_dia} onChange={e => set('limite_dia', e.target.value)} placeholder="sem teto" style={{ ...s.inp, width: 100 }} /></label>
          <label style={s.lbl}>Teto por mês <span style={{ fontWeight: 400, color: '#94a3b8' }}>(opcional)</span><input type="number" value={f.limite_mes} onChange={e => set('limite_mes', e.target.value)} placeholder={f.limite_dia ? `≈ ${Number(f.limite_dia) * 30}` : 'sem teto'} style={{ ...s.inp, width: 110 }} /></label>
          {f.limite_dia ? <span style={{ fontSize: 11, color: '#1E874B', paddingBottom: 7 }}>≈ <b>{Number(f.limite_dia) * 30}</b>/mês a partir do diário</span> : null}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={s.lbl}>Vagas<input type="number" value={f.quantidade} onChange={e => set('quantidade', e.target.value)} style={{ ...s.inp, width: 90 }} /></label>
        <label style={s.lbl}>Preço de venda R$<input type="number" step="0.01" value={f.preco_unit} onChange={e => set('preco_unit', e.target.value)} placeholder="99,90" style={{ ...s.inp, width: 110 }} /></label>
        <label style={s.lbl}><span>Piso negociação R$ <span style={{ fontWeight: 400, color: '#B7791F' }}>🔒 só interno</span></span><input type="number" step="0.01" value={f.preco_min} onChange={e => set('preco_min', e.target.value)} placeholder="até onde pode descer" style={{ ...s.inp, width: 140 }} /></label>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
        <label style={{ display: 'flex', gap: 5, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={f.disponivel} onChange={e => set('disponivel', e.target.checked)} /> Disponível no portal</label>
        <label style={{ display: 'flex', gap: 5, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={f.destaque} onChange={e => set('destaque', e.target.checked)} /> ★ Destaque</label>
      </div>
      <CrmClassif API={API} tipo="espaco" id={p.id} />
      <CrmOutreach API={API} tipo="espaco" id={p.id} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, position: 'sticky', bottom: -18, background: '#fff', borderTop: '1px solid #eef0f4', margin: '2px -18px -18px', padding: '10px 18px 12px' }}>
        <button onClick={onClose} style={s.btnMini}>Cancelar</button>
        <button onClick={salvar} style={s.btn}>Salvar</button>
      </div>
    </div>
  </div></div>;
}

function LinhaPosicao({ p, API, gestao, carregar, onEdit }) {
  const ehFis = familiaDe(p) === 'fisico';
  const [unAberto, setUnAberto] = useState(false);
  const temUnidades = (p.quantidade || 0) > 1;   // qualquer posição com +1 vaga pode nomear cada unidade (C1, C2…)
  const patch = campo => API.patch(`/trademkt/portal/espaco/${p.id}`, campo).then(carregar).catch(() => {});
  const replicar = () => { if (window.confirm(`Aplicar preço, vagas e mídia de "${p.espaco}" a TODAS as lojas que têm essa posição?`)) API.post(`/trademkt/portal/espaco/${p.id}/replicar`).then(r => { alert(`${r.data.atualizadas} loja(s) atualizada(s).`); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro.')); };
  const del = () => { if (window.confirm(`Remover a posição "${p.espaco}"?`)) API.delete(`/trademkt/portal/espaco/${p.id}`).then(carregar); };
  return (<>
    <tr style={{ borderTop: '1px solid #f2f2f2', opacity: p.disponivel ? 1 : .5 }}>
      <td style={s.td}><FotoPonto API={API} item={p} gestao={gestao} onChange={carregar} /></td>
      <td style={s.td}>{p.area}</td>
      <td style={s.td}>{p.espaco}{p.tamanho ? <span style={s.tag}>{p.tamanho}</span> : null}</td>
      <td style={s.td}><span style={{ fontSize: 11, color: '#777' }}>{UNID[p.unidade] || p.unidade}{p.modo_venda === 'insercao' ? ' · inserção' : ''}{p.limite_dia ? <span style={{ color: '#B7791F' }}> · máx {p.limite_dia}/dia</span> : (p.limite_mes ? <span style={{ color: '#B7791F' }}> · máx {p.limite_mes}/mês</span> : null)}</span></td>
      <td style={s.tdR}><span style={{ color: p.livres > 0 ? '#1E874B' : '#B91C1C', fontWeight: 600 }}>{p.ocupadas || 0}/{p.quantidade}</span></td>
      <td style={s.tdR}>{brl(p.preco_unit)}{p.preco_min != null ? <div style={{ fontSize: 10.5, color: '#B7791F' }} title="piso de negociação (interno)">🔒 piso {brl(p.preco_min)}</div> : null}</td>
      <td style={{ ...s.tdR, color: '#1E874B' }}>{brl((p.quantidade || 0) * (p.preco_unit || 0))}</td>
      {gestao && <td style={s.tdR}><div style={{ display: 'flex', gap: 3, justifyContent: 'flex-end', alignItems: 'center' }}>
        <button onClick={() => patch({ disponivel: !p.disponivel })} title={p.disponivel ? 'no portal (clique p/ ocultar)' : 'oculto (clique p/ publicar)'} style={{ ...s.mv, padding: '3px 7px', color: p.disponivel ? '#1E874B' : '#bbb' }}>{p.disponivel ? '●' : '○'}</button>
        <button onClick={() => patch({ destaque: !p.destaque })} title="destaque no portal" style={{ ...s.mv, padding: '3px 7px', color: p.destaque ? '#B7791F' : '#ccc' }}>★</button>
        {temUnidades && <button onClick={() => setUnAberto(v => !v)} title="identificar cada vaga (C1, C2…) com foto" style={{ ...s.mv, color: unAberto ? '#0E7C5A' : undefined }}>🏷️</button>}
        <button onClick={() => onEdit(p)} title="editar" style={s.mv}>✎</button>
        {ehFis && <button onClick={replicar} title="replicar a todas as lojas" style={s.mv}>⇊</button>}
        <button onClick={del} title="remover" style={s.mv}>✕</button>
      </div></td>}
    </tr>
    {unAberto && temUnidades && <tr><td colSpan={gestao ? 8 : 7} style={{ padding: 0 }}><UnidadesEspaco API={API} p={p} gestao={gestao} /></td></tr>}
  </>);
}

function GrupoLojaPosicoes({ local, arr, API, gestao, carregar, onEdit, aberto, toggle }) {
  const COLS = [
    { k: 'area', label: 'Área', tipo: 'txt', get: p => p.area || '' },
    { k: 'espaco', label: 'Posição', tipo: 'txt', get: p => p.espaco || '' },
    { k: 'un', label: 'Un.', tipo: 'txt', get: p => p.unidade || '' },
    { k: 'vagas', label: 'Vagas', tipo: 'num', right: true, get: p => p.quantidade || 0 },
    { k: 'preco', label: 'Preço', tipo: 'num', right: true, get: p => p.preco_unit || 0 },
    { k: 'potencial', label: 'Potencial', tipo: 'num', right: true, get: p => (p.quantidade || 0) * (p.preco_unit || 0) },
  ];
  const { linhas, ordem, clicar, seta } = useOrdenavel(arr, COLS, { col: 'potencial', dir: 'desc' });
  const vagas = arr.reduce((a, p) => a + (p.quantidade || 0), 0);
  const pot = arr.reduce((a, p) => a + (p.quantidade || 0) * (p.preco_unit || 0), 0);
  const escopo = arr[0] && arr[0].escopo;
  const icone = escopo === 'rede' ? '🌐' : escopo === 'cidade' ? '📍' : '🏬';
  return (
    <div style={{ ...s.card, padding: aberto ? '10px 12px' : '8px 12px' }}>
      <div onClick={toggle} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' }}>
        <span style={{ fontSize: 12, color: '#999', width: 12 }}>{aberto ? '▾' : '▸'}</span>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{icone} {local}</span>
        <span style={{ fontWeight: 400, color: '#999', fontSize: 12 }}>· {arr.length} posição(ões) · {vagas} vagas</span>
        <span style={{ marginLeft: 'auto', fontSize: 12.5, color: '#1E874B', fontWeight: 600 }}>{brl(pot)}</span>
      </div>
      {aberto && <div style={{ overflowX: 'auto', marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr>
            <th style={{ ...s.th, textAlign: 'left' }}>Foto</th>
            {COLS.map(c => <ThOrd key={c.k} c={c} ordem={ordem} clicar={clicar} seta={seta} base={s.th} />)}
            <th style={s.th}></th>
          </tr></thead>
          <tbody>{linhas.map(p => <LinhaPosicao key={p.id} p={p} API={API} gestao={gestao} carregar={carregar} onEdit={onEdit} />)}</tbody>
        </table>
      </div>}
    </div>
  );
}

// "Espaços por loja" = a seção ÚNICA de posições & preços (tudo o que é comercializável).
function EspacoLoja({ API, gestao }) {
  const [itens, setItens] = useState(null);
  const [lojaSel, setLojaSel] = useState(''); const [busca, setBusca] = useState('');
  const [canalSel, setCanalSel] = useState(''); const [areaSel, setAreaSel] = useState('');
  const [abertas, setAbertas] = useState({});
  const [editP, setEditP] = useState(null); const [novo, setNovo] = useState(false);
  const [todasLojas, setTodasLojas] = useState([]);   // todas as lojas (mesmo as sem posição ainda)
  const carregar = useCallback(() => API.get('/trademkt/portal/posicoes').then(r => setItens(r.data.posicoes || [])).catch(() => setItens([])), [API]);
  useEffect(() => { carregar(); API.get('/compras/lojas').then(r => setTodasLojas(r.data.lojas || [])).catch(() => { }); }, [carregar, API]);
  if (!itens) return <div style={s.card}>Carregando…</div>;
  const locais = [...new Set(itens.map(i => i.local))].sort();
  const canaisPresentes = FAM_ORDEM.filter(f => itens.some(i => familiaDe(i) === f));
  const areasPresentes = [...new Set(itens.filter(i => !canalSel || familiaDe(i) === canalSel).map(i => i.area).filter(Boolean))].sort();
  const q = busca.trim().toLowerCase();
  const filtrados = itens.filter(i => (!lojaSel || i.local === lojaSel)
    && (!canalSel || familiaDe(i) === canalSel)
    && (!areaSel || i.area === areaSel)
    && (!q || `${i.area || ''} ${i.espaco || ''} ${i.tamanho || ''} ${i.descricao || ''}`.toLowerCase().includes(q)));
  const grupos = {}; filtrados.forEach(i => { (grupos[i.local] = grupos[i.local] || []).push(i); });
  const nomes = Object.keys(grupos).sort((a, b) => (a === 'ESCRITÓRIO' ? -1 : b === 'ESCRITÓRIO' ? 1 : a.localeCompare(b)));
  const totV = filtrados.reduce((a, i) => a + (i.quantidade || 0), 0);
  const pot = filtrados.reduce((a, i) => a + (i.quantidade || 0) * (i.preco_unit || 0), 0);
  const autoOpen = !!lojaSel || !!q || !!canalSel || !!areaSel || nomes.length <= 1;
  const estaAberto = n => abertas[n] != null ? abertas[n] : autoOpen;
  const toggle = n => setAbertas(a => ({ ...a, [n]: !estaAberto(n) }));
  // datalist de lojas: as que já têm posição + TODAS as cadastradas (pra poder criar a 1ª posição
  // numa loja ainda sem nada — ex.: Ultra Entre Rios, que não aparecia por não ter posição).
  const lojasFis = [...new Set([...itens.filter(i => i.escopo !== 'rede').map(i => i.local), ...todasLojas.map(l => l.nome)])].filter(Boolean).sort();
  return (
    <div>
      {novo && <NovaPosicao API={API} lojas={lojasFis} onClose={() => setNovo(false)} onSaved={() => { setNovo(false); carregar(); }} />}
      {editP && <PosicaoEditModal API={API} p={editP} onClose={() => setEditP(null)} onSaved={carregar} />}
      <div style={{ ...s.card, background: '#f0f7ff', border: '1px solid #cfe3fb', fontSize: 12, color: '#334' }}>
        Tudo o que é <b>comercializável</b> vive aqui: espaços físicos <b>por loja</b> e os itens <b>padrão da rede</b> (tabloide, e-commerce, redes, rádio) sob <b>🌐 ESCRITÓRIO</b>. Cada posição tem <b>preço, vagas e unidade de cobrança</b> e aparece no portal do fornecedor.
      </div>
      <div style={{ ...s.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={lojaSel} onChange={e => setLojaSel(e.target.value)} style={s.inp}><option value="">Todas · rede + lojas</option>{locais.map(l => <option key={l} value={l}>{l}</option>)}</select>
        <select value={canalSel} onChange={e => { setCanalSel(e.target.value); setAreaSel(''); }} style={s.inp}><option value="">Todos os canais</option>{canaisPresentes.map(f => <option key={f} value={f}>{(FAMN[f] || f).replace(/\s*\(.*\)$/, '')}</option>)}</select>
        <select value={areaSel} onChange={e => setAreaSel(e.target.value)} style={s.inp}><option value="">Todas as áreas</option>{areasPresentes.map(a => <option key={a} value={a}>{a}</option>)}</select>
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔎 buscar espaço…" style={{ ...s.inp, flex: 1, minWidth: 130 }} />
        {nomes.length > 1 && <button onClick={() => { const abrir = !nomes.every(estaAberto); const m = {}; nomes.forEach(n => m[n] = abrir); setAbertas(m); }} style={s.btnMini}>{nomes.every(estaAberto) ? 'Recolher tudo' : 'Expandir tudo'}</button>}
        <span style={{ fontSize: 12.5, color: '#666' }}>{filtrados.length} posição(ões) · <b>{totV}</b> vagas · potencial <b style={{ color: '#1E874B' }}>{brl(pot)}</b></span>
        {gestao && <button onClick={() => setNovo(true)} style={s.btn}>➕ Nova posição</button>}
      </div>
      {nomes.map(local => (
        <GrupoLojaPosicoes key={local} local={local} arr={grupos[local]} API={API} gestao={gestao} carregar={carregar} onEdit={setEditP} aberto={estaAberto(local)} toggle={() => toggle(local)} />
      ))}
      {itens.length === 0 && <div style={s.card}>Nenhuma posição cadastrada. Clique em <b>➕ Nova posição</b>.</div>}
      {itens.length > 0 && filtrados.length === 0 && <div style={s.card}>Nada encontrado para o filtro.</div>}
    </div>
  );
}

// Monitor de ocupação por mês das posições com teto de capacidade (anti-oversell)
function Capacidade({ API }) {
  const [mes, setMes] = useState(() => new Date().toISOString().slice(0, 7));
  const [d, setD] = useState(null);
  const carregar = useCallback(() => API.get('/trademkt/portal/capacidade?mes=' + mes).then(r => setD(r.data)).catch(() => setD({ itens: [], dias_mes: 30 })), [API, mes]);
  useEffect(() => { carregar(); }, [carregar]);
  const shift = n => { const [a, m] = mes.split('-').map(Number); setMes(new Date(a, m - 1 + n, 1).toISOString().slice(0, 7)); };
  const nomeMes = (() => { const [a, m] = mes.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); })();
  if (!d) return <div style={s.card}>Carregando…</div>;
  const itens = d.itens || [];
  const grupos = {}; itens.forEach(i => { (grupos[i.local] = grupos[i.local] || []).push(i); });
  const nomes = Object.keys(grupos).sort((a, b) => (a === 'ESCRITÓRIO' ? -1 : b === 'ESCRITÓRIO' ? 1 : a.localeCompare(b)));
  const cheio = itens.filter(i => i.pct >= 100).length, perto = itens.filter(i => i.pct >= 80 && i.pct < 100).length;
  const cor = p => p >= 100 ? '#C0392B' : p >= 80 ? '#B7791F' : '#1E874B';
  return (
    <div>
      <div style={{ ...s.card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button onClick={() => shift(-1)} style={s.btnMini}>‹</button>
        <b style={{ textTransform: 'capitalize', minWidth: 150, textAlign: 'center' }}>{nomeMes}</b>
        <button onClick={() => shift(1)} style={s.btnMini}>›</button>
        <span style={{ fontSize: 12.5, color: '#666', marginLeft: 8 }}>{itens.length} posição(ões) com teto · {d.dias_mes} dias no mês</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 10, fontSize: 12, flexWrap: 'wrap' }}>
          {cheio > 0 && <span style={{ color: '#C0392B', fontWeight: 700 }}>⛔ {cheio} esgotada(s)</span>}
          {perto > 0 && <span style={{ color: '#B7791F', fontWeight: 700 }}>⚠️ {perto} perto do limite</span>}
          {cheio === 0 && perto === 0 && itens.length > 0 && <span style={{ color: '#1E874B' }}>✓ tudo dentro da capacidade</span>}
        </span>
      </div>
      <div style={{ ...s.card, background: '#FBFBFD', fontSize: 12, color: '#475569' }}>
        🧮 A capacidade sai do <b>limite por dia × dias do mês</b> (ou do teto mensal, se definido). O comprometido são pedidos ativos e planos publicados que cruzam o mês. Defina os tetos em <b>🏬 Espaços por loja → ✎ editar</b>.
      </div>
      {nomes.map(loc => (
        <div key={loc} style={s.card}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{loc === 'ESCRITÓRIO' ? '🌐' : '🏬'} {loc}</div>
          {grupos[loc].map(i => (
            <div key={i.id} style={{ padding: '7px 0', borderTop: '1px solid #f2f2f2' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, marginBottom: 4, flexWrap: 'wrap' }}>
                <span><b>{i.espaco}</b> <span style={{ color: '#999' }}>{i.area ? ('· ' + i.area) : ''}{i.cap_dia ? (' · máx ' + i.cap_dia + '/dia') : ''}{!i.disponivel ? ' · (oculto)' : ''}</span></span>
                <span style={{ color: cor(i.pct), fontWeight: 700 }}>{i.usado}/{i.cap_mes} no mês · {i.livres} livre(s)</span>
              </div>
              <div style={{ height: 8, background: '#eef0f4', borderRadius: 6, overflow: 'hidden' }}>
                <div style={{ width: Math.min(100, i.pct) + '%', height: '100%', background: cor(i.pct) }} />
              </div>
            </div>
          ))}
        </div>
      ))}
      {itens.length === 0 && <div style={s.card}>Nenhuma posição com teto de capacidade definido. Defina em <b>🏬 Espaços por loja → ✎ editar</b> (limite por dia) pra o sistema monitorar e travar o oversell.</div>}
    </div>
  );
}

const CANAIS_META = [
  { k: 'fisico', label: 'Espaço físico', icon: '🏬', cor: '#1E874B', dica: 'Ponto na loja (gôndola, ilha, frente de caixa, vitrine…)' },
  { k: 'encarte', label: 'Tabloide', icon: '📰', cor: '#B45309', dica: 'Encarte/tabloide de ofertas (impresso e digital)' },
  { k: 'ecommerce', label: 'E-commerce', icon: '🛒', cor: '#2E5C9E', dica: 'Banner/posição no site e no delivery' },
  { k: 'social', label: 'Digital / Redes', icon: '📱', cor: '#C026D3', dica: 'Instagram, TikTok, WhatsApp — conteúdo nas redes' },
  { k: 'crm_filipeta', label: 'Filipeta', icon: '🧾', cor: '#0D9488', dica: 'Filipeta personalizada por perfil (Trivio/CRM)' },
  { k: 'crm_pdv', label: 'PDV+', icon: '🖥️', cor: '#0369A1', dica: 'Tela do PDV+ no caixa (Trivio)' },
  { k: 'radio_ext', label: 'Rádio externa', icon: '📻', cor: '#DC2626', dica: 'Rádio da cidade (spot/inserção)' },
  { k: 'radio_int', label: 'Rádio interna', icon: '📻', cor: '#EA580C', dica: 'Rádio interna da loja' },
  { k: 'endomarketing', label: 'Endomarketing', icon: '🎉', cor: '#B7791F', dica: 'Comunicação interna (mural, comunidade, treinamento)' },
];
const canalMeta = k => CANAIS_META.find(c => c.k === k) || CANAIS_META[0];
const COBRANCAS_META = [
  { k: 'mensal', label: 'Mensal', abbr: '/mês' },
  { k: 'insercao', label: 'Por inserção', abbr: '/inserção' },
  { k: 'diario', label: 'Diário', abbr: '/dia' },
  { k: 'unidade', label: 'Por unidade', abbr: '/un' },
  { k: 'hora', label: 'Por hora', abbr: '/h' },
];
const cobrancaAbbr = k => (COBRANCAS_META.find(c => c.k === k) || {}).abbr || '';

function lerImagem(file, cb) {
  if (!file) return;
  if (file.size > 3 * 1024 * 1024) { alert('Foto muito grande (máx 3MB).'); return; }
  const r = new FileReader(); r.onload = () => cb(r.result); r.readAsDataURL(file);
}

function AreaFormModal({ API, area, onClose, onSaved }) {
  const edit = !!area;
  const [f, setF] = useState(area || { descricao: '', canal: 'fisico', tamanho: '', detalhe: '', cobranca: '' });
  const [fotos, setFotos] = useState([]);        // fotos já salvas (modo edição)
  const [pend, setPend] = useState([]);           // base64 pendentes (modo criação)
  const [salvando, setSalvando] = useState(false);
  const inputRef = useRef();
  const carregarFotos = useCallback(() => { if (edit) API.get(`/trademkt/areas/${area.id}/fotos`).then(r => setFotos(r.data.fotos || [])).catch(() => {}); }, [API, edit, area]);
  useEffect(() => { carregarFotos(); }, [carregarFotos]);
  const addFoto = file => lerImagem(file, b64 => {
    if (edit) API.post(`/trademkt/areas/${area.id}/fotos`, { foto: b64 }).then(carregarFotos).catch(e => alert(e.response?.data?.erro || 'Erro.'));
    else setPend(p => [...p, b64]);
  });
  const rmFoto = id => API.delete(`/trademkt/areas/fotos/${id}`).then(carregarFotos);
  const salvar = async () => {
    if (!f.descricao.trim()) return alert('Dê um nome à área.');
    setSalvando(true);
    try {
      if (edit) { await API.put(`/trademkt/areas/${area.id}`, f); }
      else {
        const r = await API.post('/trademkt/areas', f);
        for (const b64 of pend) { try { await API.post(`/trademkt/areas/${r.data.id}/fotos`, { foto: b64 }); } catch { /* segue */ } }
      }
      onSaved(); onClose();
    } catch (e) { alert(e.response?.data?.erro || 'Erro ao salvar.'); } finally { setSalvando(false); }
  };
  const thumbs = edit ? fotos.map(x => ({ id: x.id, src: x.foto })) : pend.map((src, i) => ({ id: i, src }));
  return (
    <div style={s.overlay} onClick={onClose}>
      <div style={{ ...s.modal, maxWidth: 520 }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{edit ? '✎ Editar área' : '➕ Nova área'}</div>
          <button onClick={onClose} style={s.mv}>✕</button>
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          <label style={s.lbl}>Nome da área
            <input value={f.descricao} onChange={e => setF(x => ({ ...x, descricao: e.target.value }))} placeholder="ex.: Tabloide, Ponta de gôndola, Instagram…" style={s.inp} autoFocus />
          </label>
          <div style={s.lbl}>Onde fica vinculada (canal)
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
              {CANAIS_META.map(c => <button key={c.k} type="button" onClick={() => setF(x => ({ ...x, canal: c.k }))}
                style={{ ...s.chip, ...(f.canal === c.k ? { background: c.cor, color: '#fff', borderColor: c.cor } : {}) }} title={c.dica}>{c.icon} {c.label}</button>)}
            </div>
            <span style={{ fontSize: 10.5, color: '#aaa', marginTop: 3 }}>{canalMeta(f.canal).dica}</span>
          </div>
          <label style={s.lbl}>Tamanho / formato
            <input value={f.tamanho || ''} onChange={e => setF(x => ({ ...x, tamanho: e.target.value }))} placeholder='ex.: "1/4 de página" no tabloide, "1,20m" na gôndola, "feed 1080×1080"' style={s.inp} />
          </label>
          <div style={s.lbl}>Como é comercializado (cobrança)
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
              {COBRANCAS_META.map(c => <button key={c.k} type="button" onClick={() => setF(x => ({ ...x, cobranca: x.cobranca === c.k ? '' : c.k }))}
                style={{ ...s.chip, ...(f.cobranca === c.k ? s.chipOn : {}) }}>{c.label}</button>)}
            </div>
          </div>
          <label style={s.lbl}>Descrição
            <textarea value={f.detalhe || ''} onChange={e => setF(x => ({ ...x, detalhe: e.target.value }))} rows={3} placeholder="O que é, como funciona, o que o fornecedor recebe…" style={{ ...s.inp, resize: 'vertical' }} />
          </label>
          <div style={s.lbl}>Fotos {thumbs.length > 0 && <span style={{ color: '#aaa' }}>({thumbs.length})</span>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }}>
              {thumbs.map(t => <div key={t.id} style={{ position: 'relative' }}>
                <img src={t.src} alt="foto" style={{ width: 62, height: 62, objectFit: 'cover', borderRadius: 8, border: '1px solid #ddd' }} />
                <button onClick={() => edit ? rmFoto(t.id) : setPend(p => p.filter((_, i) => i !== t.id))} style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: '1px solid #ddd', background: '#fff', cursor: 'pointer', fontSize: 11, lineHeight: '18px', padding: 0 }}>✕</button>
              </div>)}
              <button onClick={() => inputRef.current?.click()} style={{ width: 62, height: 62, borderRadius: 8, border: '1.5px dashed #ccc', background: '#fafafa', cursor: 'pointer', fontSize: 20, color: '#999' }}>+</button>
              <input ref={inputRef} type="file" accept="image/*" onChange={e => { addFoto(e.target.files?.[0]); e.target.value = ''; }} style={{ display: 'none' }} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button onClick={onClose} style={s.btnMini}>Cancelar</button>
            <button onClick={salvar} disabled={salvando} style={s.btn}>{salvando ? 'Salvando…' : (edit ? 'Salvar' : 'Criar área')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EspacoLinha({ API, e, gestao, onChange }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState(e);
  useEffect(() => { setF(e); }, [e]);
  const salvar = () => API.put(`/trademkt/espacos/${e.id}`, { descricao: f.descricao, tamanho: f.tamanho, valor_ref: Number(f.valor_ref) || 0, cobranca: f.cobranca || '' })
    .then(() => { setEdit(false); onChange(); }).catch(err => alert(err.response?.data?.erro || 'Erro.'));
  if (edit) return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'center', padding: '5px 0', borderTop: '1px solid #f2f2f2', flexWrap: 'wrap' }}>
      <input value={f.descricao || ''} onChange={ev => setF(x => ({ ...x, descricao: ev.target.value }))} placeholder="espaço" style={{ ...s.inp, padding: '4px 6px', fontSize: 12, flex: 1, minWidth: 100 }} />
      <input value={f.tamanho || ''} onChange={ev => setF(x => ({ ...x, tamanho: ev.target.value }))} placeholder="tamanho" style={{ ...s.inp, padding: '4px 6px', fontSize: 12, width: 90 }} />
      <input type="number" value={f.valor_ref ?? ''} onChange={ev => setF(x => ({ ...x, valor_ref: ev.target.value }))} placeholder="R$" style={{ ...s.inp, padding: '4px 6px', fontSize: 12, width: 72 }} />
      <select value={f.cobranca || ''} onChange={ev => setF(x => ({ ...x, cobranca: ev.target.value }))} style={{ ...s.inp, padding: '4px 6px', fontSize: 12, width: 92 }}><option value="">cobrança…</option>{COBRANCAS_META.map(c => <option key={c.k} value={c.k}>{c.label}</option>)}</select>
      <button onClick={salvar} style={{ ...s.mv, color: '#1E874B', borderColor: '#A6D9BE' }}>✓</button>
      <button onClick={() => { setF(e); setEdit(false); }} style={s.mv}>✕</button>
    </div>
  );
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, fontSize: 12.5, padding: '5px 0', borderTop: '1px solid #f2f2f2' }}>
      <span>{e.descricao}{e.tamanho ? <span style={s.tag}>{e.tamanho}</span> : null} <b style={{ color: '#1E874B' }}>{brl(e.valor_ref)}</b>{e.cobranca ? <small style={{ color: '#999' }}> {cobrancaAbbr(e.cobranca)}</small> : null}</span>
      {gestao && <span style={{ display: 'flex', gap: 4 }}>
        <button onClick={() => setEdit(true)} style={s.mv} title="editar">✎</button>
        <button onClick={() => API.delete(`/trademkt/espacos/${e.id}`).then(onChange)} style={s.mv} title="remover">✕</button>
      </span>}
    </div>
  );
}

function AreaCard({ API, a, espacos, gestao, onChange, onEdit }) {
  const [aberto, setAberto] = useState(false);
  const [fotos, setFotos] = useState([]);
  const [novo, setNovo] = useState({ descricao: '', tamanho: '', valor_ref: '', cobranca: a.cobranca || '' });
  const m = canalMeta(a.canal);
  useEffect(() => { if (aberto && a.nfotos) API.get(`/trademkt/areas/${a.id}/fotos`).then(r => setFotos(r.data.fotos || [])).catch(() => {}); }, [aberto, API, a.id, a.nfotos]);
  const addEsp = () => { if (!novo.descricao.trim()) return; API.post('/trademkt/espacos', { ...novo, area_id: a.id, valor_ref: Number(novo.valor_ref) || 0 }).then(() => { setNovo({ descricao: '', tamanho: '', valor_ref: '', cobranca: a.cobranca || '' }); onChange(); }); };
  return (
    <div style={{ ...s.card, marginBottom: 8, borderLeft: `3px solid ${m.cor}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span onClick={() => setAberto(o => !o)} style={{ cursor: 'pointer', fontSize: 12, color: '#999', width: 12 }}>{aberto ? '▾' : '▸'}</span>
        <span onClick={() => setAberto(o => !o)} style={{ cursor: 'pointer', fontSize: 13.5, fontWeight: 700 }}>{a.descricao}</span>
        {a.tamanho && <span style={s.tag}>{a.tamanho}</span>}
        {a.cobranca && <span style={{ ...s.tag, background: '#EAF5EF', color: '#1E874B' }}>{cobrancaAbbr(a.cobranca)}</span>}
        <span style={{ fontSize: 10.5, color: '#999' }}>· {espacos.length} espaço(s){a.nfotos ? ` · 📷${a.nfotos}` : ''}</span>
        {gestao && <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          <button onClick={() => onEdit(a)} style={s.mv} title="editar área">✎</button>
          <button onClick={() => { if (window.confirm(`Remover a área "${a.descricao}"? (os espaços dela ficam sem área)`)) API.delete(`/trademkt/areas/${a.id}`).then(onChange); }} style={s.mv} title="remover área">✕</button>
        </span>}
      </div>
      {aberto && <div style={{ marginTop: 8, paddingLeft: 20 }}>
        {a.detalhe && <div style={{ fontSize: 12, color: '#555', marginBottom: 6 }}>{a.detalhe}</div>}
        {fotos.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {fotos.map(ft => <img key={ft.id} src={ft.foto} alt="" style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: 7, border: '1px solid #ddd' }} />)}
        </div>}
        <div style={{ fontSize: 11, fontWeight: 700, color: '#888', marginBottom: 2 }}>Espaços vendáveis</div>
        {espacos.map(e => <EspacoLinha key={e.id} API={API} e={e} gestao={gestao} onChange={onChange} />)}
        {espacos.length === 0 && <div style={{ fontSize: 12, color: '#bbb', padding: '4px 0' }}>Nenhum espaço nesta área ainda.</div>}
        {gestao && <div style={{ display: 'flex', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
          <input value={novo.descricao} onChange={e => setNovo(x => ({ ...x, descricao: e.target.value }))} placeholder="+ novo espaço" style={{ ...s.inp, padding: '5px 7px', fontSize: 12, flex: 1, minWidth: 110 }} />
          <input value={novo.tamanho} onChange={e => setNovo(x => ({ ...x, tamanho: e.target.value }))} placeholder="tamanho" style={{ ...s.inp, padding: '5px 7px', fontSize: 12, width: 90 }} />
          <input type="number" value={novo.valor_ref} onChange={e => setNovo(x => ({ ...x, valor_ref: e.target.value }))} placeholder="R$" style={{ ...s.inp, padding: '5px 7px', fontSize: 12, width: 72 }} />
          <button onClick={addEsp} style={s.btnMini}>+ Add</button>
        </div>}
      </div>}
    </div>
  );
}

function Espacos({ API, gestao }) {
  const [d, setD] = useState({ areas: [], espacos: [], temas: [] });
  const [modal, setModal] = useState(null);   // null | {} (nova) | area (editar)
  const [canalSel, setCanalSel] = useState('');
  const [busca, setBusca] = useState('');
  const carregar = useCallback(() => API.get('/trademkt/cadastros').then(r => setD(r.data)).catch(() => {}), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  const seed = () => API.post('/trademkt/seed-padrao').then(carregar);
  const vazio = d.areas.length === 0 && d.espacos.length === 0;
  const espPorArea = id => d.espacos.filter(e => e.area_id === id);
  const q = busca.trim().toLowerCase();
  const areasFiltradas = d.areas.filter(a => (!canalSel || (a.canal || 'fisico') === canalSel)
    && (!q || `${a.descricao} ${a.tamanho || ''} ${a.detalhe || ''}`.toLowerCase().includes(q)));
  const semArea = d.espacos.filter(e => !e.area_id || !d.areas.some(a => a.id === e.area_id));
  const porCanal = {}; areasFiltradas.forEach(a => { const c = a.canal || 'fisico'; (porCanal[c] = porCanal[c] || []).push(a); });
  return (
    <>
      {modal && <AreaFormModal API={API} area={modal.id ? modal : null} onClose={() => setModal(null)} onSaved={carregar} />}
      {gestao && vazio && <div style={{ ...s.card, background: '#F6FAFF', borderColor: '#CFE0F5', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12.5, color: '#2E5C9E' }}>Comece rápido: crie um <b>catálogo padrão de farmácia</b> (ponta de gôndola, ilha, frente de caixa, perfumaria…) com valores de referência.</span>
        <button onClick={seed} style={s.btn}>✨ Criar catálogo padrão</button>
      </div>}
      <div style={{ ...s.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" onClick={() => setCanalSel('')} style={{ ...s.chip, ...(canalSel === '' ? s.chipOn : {}) }}>Todos</button>
        {CANAIS_META.map(c => <button key={c.k} type="button" onClick={() => setCanalSel(canalSel === c.k ? '' : c.k)} style={{ ...s.chip, ...(canalSel === c.k ? { background: c.cor, color: '#fff', borderColor: c.cor } : {}) }}>{c.icon} {c.label}</button>)}
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔎 buscar área…" style={{ ...s.inp, flex: 1, minWidth: 140 }} />
        {gestao && <button onClick={() => setModal({})} style={s.btn}>➕ Nova área</button>}
      </div>
      {CANAIS_META.filter(c => porCanal[c.k]?.length).map(c => (
        <div key={c.k} style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: c.cor, margin: '10px 2px 6px' }}>{c.icon} {c.label} <span style={{ color: '#bbb', fontWeight: 400 }}>· {porCanal[c.k].length}</span></div>
          {porCanal[c.k].map(a => <AreaCard key={a.id} API={API} a={a} espacos={espPorArea(a.id)} gestao={gestao} onChange={carregar} onEdit={setModal} />)}
        </div>
      ))}
      {areasFiltradas.length === 0 && !vazio && <div style={s.card}>Nenhuma área para o filtro.</div>}
      {semArea.length > 0 && (
        <div style={{ ...s.card, marginTop: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#888', marginBottom: 4 }}>📦 Espaços sem área</div>
          {semArea.map(e => <EspacoLinha key={e.id} API={API} e={e} gestao={gestao} onChange={carregar} />)}
        </div>
      )}
    </>
  );
}

// ── Associações (ex.: Multmais): cadastro + ação de bonificação por expor a marca ──────────────
function Associacoes({ API, gestao }) {
  const [assocs, setAssocs] = useState([]);
  const [fa, setFa] = useState({ nome: '', cnpj: '' });
  const [editAid, setEditAid] = useState(null);
  const [msg, setMsg] = useState('');
  const carregar = useCallback(() => API.get('/trademkt/associacoes').then(r => setAssocs(r.data.associacoes || [])).catch(() => { }), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvar = () => { if (!fa.nome.trim()) return setMsg('⚠️ Informe o nome.'); API.post('/trademkt/associacoes', { ...fa, id: editAid || undefined }).then(() => { setFa({ nome: '', cnpj: '' }); setEditAid(null); setMsg('✅ Associação salva'); carregar(); }).catch(e => setMsg('⚠️ ' + (e.response?.data?.erro || 'Erro'))); };
  const remover = id => { if (window.confirm('Remover associação?')) API.delete('/trademkt/associacoes/' + id).then(carregar); };
  const lab = { fontSize: 11, color: '#64748b', display: 'flex', flexDirection: 'column', gap: 3 };
  return (
    <div>
      <div style={{ ...s.card, background: '#F5F3FF', borderLeft: '4px solid #7C3AED' }}>
        🤝 <b>Associações</b> (ex.: <b>Multmais</b>) que bonificam a farmácia por <b>expor</b> a marca de um laboratório. Cadastre aqui; depois, na aba <b>🗂️ Negociações</b>, ao criar a negociação marque <b>Origem: Via associação</b> e escolha a associação — o <b>fornecedor</b> é o laboratório exposto, os <b>espaços</b> são os já cadastrados, e a bonificação entra na <b>Cobrança</b> com a comprovação.
      </div>
      <div style={s.card}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>🏢 Associações cadastradas</div>
        {gestao && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
          <label style={{ ...lab, minWidth: 200 }}>Nome<input style={s.inp} value={fa.nome} onChange={e => setFa(x => ({ ...x, nome: e.target.value }))} placeholder="ex.: Multmais" /></label>
          <label style={{ ...lab, minWidth: 180 }}>CNPJ<input style={s.inp} value={fa.cnpj || ''} onChange={e => setFa(x => ({ ...x, cnpj: e.target.value }))} placeholder="(opcional)" /></label>
          <button onClick={salvar} style={s.btn}>{editAid ? 'Salvar' : '+ Cadastrar'}</button>
          {editAid && <button onClick={() => { setEditAid(null); setFa({ nome: '', cnpj: '' }); }} style={s.btnMini}>cancelar</button>}
          {msg && <span style={{ ...s.tag, background: '#eef2ff', color: '#3730a3' }}>{msg}</span>}
        </div>}
        {assocs.map(a => <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderTop: '1px solid #f2f2f2', fontSize: 13 }}>
          <span><b>{a.nome}</b>{a.cnpj ? <span style={{ color: '#999' }}> · {a.cnpj}</span> : null}</span>
          {gestao && <span style={{ display: 'flex', gap: 4 }}>
            <button onClick={() => { setEditAid(a.id); setFa({ nome: a.nome, cnpj: a.cnpj || '' }); }} style={s.mv}>✎</button>
            <button onClick={() => remover(a.id)} style={s.mv}>✕</button>
          </span>}
        </div>)}
        {!assocs.length && <div style={s.vazio}>Nenhuma associação cadastrada ainda.</div>}
      </div>
    </div>
  );
}


// ── Premiação do vendedor de trade (regra por espaço, apuração mensal) ──
// ══════ FUNIL DE PROSPECÇÃO (CRM) ══════
const PR_ETAPA = { novo: { l: '🆕 Novo', c: '#64748b' }, em_contato: { l: '📞 Em contato', c: '#2563eb' }, negociando: { l: '🤝 Negociando', c: '#B45309' }, ganho: { l: '✅ Ganho', c: '#1E874B' }, perdido: { l: '✖ Perdido', c: '#b91c1c' } };
const PR_ORDEM = ['novo', 'em_contato', 'negociando', 'ganho', 'perdido'];
const CONTATO_TIPO = [['ligacao', '📞 Ligação'], ['whatsapp', '💬 WhatsApp'], ['email', '✉️ E-mail'], ['visita', '🚗 Visita'], ['reuniao', '👥 Reunião'], ['outro', '• Outro']];
const CONTATO_RESULT = [['sem_resposta', 'Sem resposta'], ['retornar', 'Pediu p/ retornar'], ['agendou', 'Agendou'], ['avancou', 'Avançou'], ['sem_interesse', 'Sem interesse'], ['fechou', 'Fechou 🎉']];
const dBRc = v => v ? String(v).slice(0, 10).split('-').reverse().join('/') : '';
// Linha do tempo + tempo em cada fase (cronômetro do funil). tipo = 'prospeccao' | 'venda'.
const FASE_ROT = { novo: 'Novo', em_contato: 'Em contato', negociando: 'Negociando', ganho: 'Ganho', perdido: 'Perdido', rascunho: 'Prospecção/Rascunho', pedido: 'Pedido', negociacao: 'Negociação', confirmado: 'Confirmado', briefing: 'Briefing', aguardando: 'Aguardando aceite', vigente: 'Em veiculação', comprovacao: 'Comprovação', encerrado: 'Encerrado', cancelado: 'Cancelado' };
function fmtDur(seg) { seg = Number(seg) || 0; const d = Math.floor(seg / 86400), h = Math.floor((seg % 86400) / 3600), m = Math.floor((seg % 3600) / 60); if (d > 0) return `${d}d ${h}h`; if (h > 0) return `${h}h ${m}min`; return `${m}min`; }
function fmtDT(t) { try { return new Date(String(t).replace(' ', 'T') + 'Z').toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return String(t || '').slice(0, 16); } }
function HistoricoFunil({ API, tipo, id }) {
  const [d, setD] = useState(null);
  useEffect(() => { if (!id) return; API.get(`/trademkt/funil/${tipo}/${id}/historico`).then(r => setD(r.data)).catch(() => setD({ historico: [] })); }, [API, tipo, id]);
  if (!d || !d.historico || !d.historico.length) return null;
  return <div style={{ ...s.card, background: '#FBFCFE' }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <b style={{ fontSize: 13 }}>⏱ Histórico de fases</b>
      <span style={{ ...s.tag, background: '#EEF2FF', color: '#4338ca' }}>tempo total: {fmtDur(d.total_seg)}</span>
    </div>
    <div style={{ marginTop: 10 }}>
      {d.historico.map((h, i) => <div key={i} style={{ display: 'flex', gap: 10 }}>
        <span style={{ width: 9, height: 9, borderRadius: '50%', background: h.saiu_em ? '#cbd5e1' : '#1E874B', marginTop: 5, flexShrink: 0 }} />
        <div style={{ flex: 1, borderBottom: i < d.historico.length - 1 ? '1px solid #f1f5f9' : 'none', paddingBottom: 8, marginBottom: 2 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{h.fase_de ? <span style={{ color: '#94a3b8', fontWeight: 400 }}>{FASE_ROT[h.fase_de] || h.fase_de} → </span> : 'Entrou · '}{FASE_ROT[h.fase] || h.fase}</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>{fmtDT(h.entrou_em)}{h.por ? ' · ' + h.por : ''} · {h.saiu_em ? 'ficou ' + fmtDur(h.seg) : <b style={{ color: '#1E874B' }}>fase atual · há {fmtDur(h.seg)}</b>}</div>
        </div>
      </div>)}
    </div>
  </div>;
}
function NovaProspeccao({ API, colabs, onClose, onSaved }) {
  const [f, setF] = useState({ fornecedor_nome: '', responsavel_id: '', contato_nome: '', contato_fone: '', proximo_contato: '', periodicidade: '', proposta: '', obs: '' });
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const salvar = () => { if (!f.fornecedor_nome) return alert('Informe o fornecedor.'); API.post('/trademkt/prospeccoes', f).then(onSaved).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  return <div style={modalBg} onClick={onClose}><div style={modalCard} onClick={e => e.stopPropagation()}>
    <b style={{ fontSize: 15 }}>Nova prospecção</b>
    <L lab="Fornecedor"><input style={s.inp} value={f.fornecedor_nome} onChange={e => set('fornecedor_nome', e.target.value)} placeholder="Nome do fornecedor" /></L>
    <L lab="Responsável pelo contato"><select style={s.inp} value={f.responsavel_id} onChange={e => set('responsavel_id', e.target.value)}><option value="">—</option>{colabs.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></L>
    <div style={{ display: 'flex', gap: 8 }}>
      <L lab="Contato (nome)" flex><input style={s.inp} value={f.contato_nome} onChange={e => set('contato_nome', e.target.value)} /></L>
      <L lab="Telefone/WhatsApp" flex><input style={s.inp} value={f.contato_fone} onChange={e => set('contato_fone', e.target.value)} /></L>
    </div>
    <div style={{ display: 'flex', gap: 8 }}>
      <L lab="Cadência" flex><select style={s.inp} value={f.periodicidade} onChange={e => set('periodicidade', e.target.value)}><option value="">— sem cadência</option><option value="diario">Diário</option><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option></select></L>
      <L lab="Próximo contato" flex><input type="date" style={s.inp} value={f.proximo_contato} onChange={e => set('proximo_contato', e.target.value)} /></L>
    </div>
    <L lab="📑 Proposta — o que vamos oferecer (apresentação/estudo)"><textarea style={{ ...s.inp, minHeight: 54 }} value={f.proposta} onChange={e => set('proposta', e.target.value)} placeholder="Opcional — pode anexar a apresentação depois, ao abrir o card" /></L>
    <L lab="Observação"><textarea style={{ ...s.inp, minHeight: 44 }} value={f.obs} onChange={e => set('obs', e.target.value)} /></L>
    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}><button style={s.btn} onClick={salvar}>Criar</button><button style={s.btnMini} onClick={onClose}>cancelar</button></div>
  </div></div>;
}
function ProspeccaoModal({ API, id, gestao, colabs, onClose, onChange }) {
  const [d, setD] = useState(null); const [c, setC] = useState({ tipo: 'ligacao', resultado: 'sem_resposta', anotacao: '', proximo: '' });
  const carregar = useCallback(() => API.get(`/trademkt/prospeccoes/${id}/contatos`).then(r => setD(r.data)).catch(() => {}), [API, id]);
  useEffect(() => { carregar(); }, [carregar]);
  const p = d?.prospeccao;
  const upd = (patch) => API.put(`/trademkt/prospeccoes/${id}`, patch).then(() => { carregar(); onChange && onChange(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const registrar = () => { if (!c.anotacao && !c.resultado) return alert('Descreva o contato.'); API.post(`/trademkt/prospeccoes/${id}/contatos`, c).then(() => { setC({ tipo: 'ligacao', resultado: 'sem_resposta', anotacao: '', proximo: '' }); carregar(); onChange && onChange(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const excluir = () => { if (window.confirm('Excluir esta prospecção e seu histórico?')) API.delete(`/trademkt/prospeccoes/${id}`).then(() => { onClose(); onChange && onChange(); }); };
  const waLink = p && p.contato_fone ? `https://wa.me/55${String(p.contato_fone).replace(/\D/g, '')}` : null;
  const enviarProposta = (file) => { if (!file) return; if (file.size > 10 * 1024 * 1024) return alert('Arquivo muito grande (máx. 10 MB).'); const rd = new FileReader(); rd.onload = () => API.post(`/trademkt/prospeccoes/${id}/proposta-arquivo`, { arquivo: rd.result, mime: file.type, nome: file.name }).then(() => { carregar(); onChange && onChange(); }).catch(e => alert(e.response?.data?.erro || 'Erro ao enviar.')); rd.readAsDataURL(file); };
  const removerProposta = () => { if (window.confirm('Remover o arquivo da proposta?')) API.post(`/trademkt/prospeccoes/${id}/proposta-arquivo`, { arquivo: '' }).then(() => { carregar(); onChange && onChange(); }); };
  const verProposta = () => API.get(`/trademkt/prospeccoes/${id}/proposta-arquivo`, { responseType: 'blob' }).then(r => window.open(URL.createObjectURL(r.data), '_blank')).catch(() => alert('Não foi possível abrir.'));
  const reabrir = () => API.post(`/trademkt/prospeccoes/${id}/reabrir`).then(() => { carregar(); onChange && onChange(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  return <div style={modalBg} onClick={onClose}><div style={{ ...modalCard, maxWidth: 560 }} onClick={e => e.stopPropagation()}>
    {!p && <div style={{ color: '#999', fontSize: 13 }}>Carregando…</div>}
    {p && <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div><b style={{ fontSize: 16 }}>{p.fornecedor_nome || 'Fornecedor'}</b>
          {p.gatilho_valor > 0 && <div style={{ fontSize: 11, color: '#94a3b8' }}>compra acumulada {brl(p.gatilho_valor)} · {p.origem === 'automatica' ? 'aberta automaticamente' : 'manual'}</div>}</div>
        <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16, color: '#94a3b8' }}>✕</button>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
        {PR_ORDEM.map(et => <button key={et} onClick={() => upd({ etapa: et })} style={{ ...s.chip, cursor: 'pointer', ...(p.etapa === et ? { background: PR_ETAPA[et].c, color: '#fff', fontWeight: 700 } : { background: '#f1f5f7', color: '#51607a' }) }}>{PR_ETAPA[et].l}</button>)}
      </div>
      {p.etapa === 'perdido' && <div style={{ background: '#faf7ff', border: '1px solid #e6def7', borderRadius: 10, padding: '8px 10px', marginBottom: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#6D4AA8' }}>💤 Sem interesse / perdida — fica guardada para retomar depois</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <L lab="Motivo" flex><select style={s.inp} value={p.motivo_perda || ''} onChange={e => upd({ motivo_perda: e.target.value })}><option value="">— sem interesse —</option>{MOTIVOS_PERDA.map(m => <option key={m} value={m}>{m}</option>)}</select></L>
          <L lab="Voltar a procurar em" flex><input type="date" style={s.inp} value={p.reabordar_em ? String(p.reabordar_em).slice(0, 10) : ''} onChange={e => upd({ reabordar_em: e.target.value })} /></L>
        </div>
        {gestao && <button onClick={reabrir} style={{ ...s.btnMini, marginTop: 8, borderColor: '#1E874B', color: '#1E874B', fontWeight: 700 }}>↩ Reabrir agora (volta pro funil)</button>}
      </div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <L lab="Responsável" flex><select style={s.inp} value={p.responsavel_id || ''} onChange={e => upd({ responsavel_id: e.target.value })}><option value="">—</option>{colabs.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></L>
        <L lab="Cadência" flex><select style={s.inp} value={p.periodicidade || ''} onChange={e => upd({ periodicidade: e.target.value })}><option value="">— sem cadência</option><option value="diario">Diário</option><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option></select></L>
        <L lab="Próximo contato" flex><input type="date" style={s.inp} value={p.proximo_contato ? String(p.proximo_contato).slice(0, 10) : ''} onChange={e => upd({ proximo_contato: e.target.value })} /></L>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <L lab="Contato (nome)" flex><input style={s.inp} defaultValue={p.contato_nome || ''} onBlur={e => e.target.value !== (p.contato_nome || '') && upd({ contato_nome: e.target.value })} /></L>
        <L lab="Telefone/WhatsApp" flex><input style={s.inp} defaultValue={p.contato_fone || ''} onBlur={e => e.target.value !== (p.contato_fone || '') && upd({ contato_fone: e.target.value })} /></L>
      </div>
      {waLink && <a href={waLink} target="_blank" rel="noreferrer" style={{ display: 'inline-block', margin: '2px 0 6px', fontSize: 12, color: '#1E874B', fontWeight: 700 }}>💬 Abrir WhatsApp do contato</a>}
      <div style={{ borderTop: '1px solid #eef1f4', margin: '8px 0', paddingTop: 10 }}>
        <b style={{ fontSize: 13 }}>📑 Proposta — o que foi oferecido</b>
        <span style={{ fontSize: 11.5, color: '#7a8a8c', marginLeft: 6 }}>a apresentação de oportunidades / estudo</span>
        <textarea style={{ ...s.inp, minHeight: 56, marginTop: 6 }} placeholder="Ex.: ponta de gôndola na entrada + 2 inserções no tabloide do mês + ativação com degustação. Estudo: a categoria vende R$X na rede…" defaultValue={p.proposta || ''} onBlur={e => e.target.value !== (p.proposta || '') && upd({ proposta: e.target.value })} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
          {p.tem_proposta_arquivo
            ? <><button onClick={verProposta} style={{ ...s.btnMini, borderColor: '#1E874B', color: '#1E874B' }}>📎 ver apresentação{p.proposta_nome ? ` (${p.proposta_nome})` : ''}</button>{gestao && <button onClick={removerProposta} style={{ ...s.mv, color: '#C0392B' }}>remover</button>}</>
            : <span style={{ fontSize: 12, color: '#94a3b8' }}>Sem arquivo anexado.</span>}
          {gestao && <label style={{ ...s.btnMini, cursor: 'pointer', margin: 0 }}>{p.tem_proposta_arquivo ? '↻ trocar arquivo' : '📎 anexar apresentação/estudo'}<input type="file" accept=".pdf,.ppt,.pptx,.doc,.docx,image/*" style={{ display: 'none' }} onChange={e => { enviarProposta(e.target.files[0]); e.target.value = ''; }} /></label>}
        </div>
      </div>
      <div style={{ borderTop: '1px solid #eef1f4', margin: '8px 0', paddingTop: 10 }}>
        <b style={{ fontSize: 13 }}>Registrar contato</b>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
          <select style={{ ...s.inp, flex: 1 }} value={c.tipo} onChange={e => setC(v => ({ ...v, tipo: e.target.value }))}>{CONTATO_TIPO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select style={{ ...s.inp, flex: 1 }} value={c.resultado} onChange={e => setC(v => ({ ...v, resultado: e.target.value }))}>{CONTATO_RESULT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
        <textarea style={{ ...s.inp, minHeight: 46, marginTop: 8 }} placeholder="O que foi conversado…" value={c.anotacao} onChange={e => setC(v => ({ ...v, anotacao: e.target.value }))} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: '#51607a' }}>Próximo contato:</span>
          <input type="date" style={{ ...s.inp, width: 150 }} value={c.proximo} onChange={e => setC(v => ({ ...v, proximo: e.target.value }))} />
          <button style={s.btn} onClick={registrar}>Registrar</button>
        </div>
      </div>
      <div style={{ marginTop: 6 }}>
        <b style={{ fontSize: 12.5, color: '#334' }}>Histórico ({(d.contatos || []).length})</b>
        {(d.contatos || []).length === 0 && <div style={{ fontSize: 12, color: '#999', marginTop: 4 }}>Nenhum contato registrado ainda.</div>}
        {(d.contatos || []).map(ct => <div key={ct.id} style={{ fontSize: 12, padding: '7px 0', borderTop: '1px solid #f3f3f3' }}>
          <div><b>{(CONTATO_TIPO.find(t => t[0] === ct.tipo) || [, ct.tipo])[1]}</b> · {(CONTATO_RESULT.find(r => r[0] === ct.resultado) || [, ct.resultado || '—'])[1]} <span style={{ color: '#94a3b8' }}>· {dBRc(ct.quando)} {ct.autor ? '· ' + ct.autor : ''}</span></div>
          {ct.anotacao && <div style={{ color: '#475569', marginTop: 2 }}>{ct.anotacao}</div>}
          {ct.proximo && <div style={{ color: '#B45309', marginTop: 2 }}>→ próximo: {dBRc(ct.proximo)}</div>}
        </div>)}
      </div>
      <div style={{ marginTop: 10 }}><HistoricoFunil API={API} tipo="prospeccao" id={id} /></div>
      {gestao && <button onClick={excluir} style={{ ...s.mv, color: '#C0392B', marginTop: 10 }}>🗑 excluir prospecção</button>}
    </>}
  </div></div>;
}
const modalBg = { position: 'fixed', inset: 0, background: 'rgba(16,40,45,.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16, overflowY: 'auto', zIndex: 60 };
const modalCard = { background: '#fff', borderRadius: 16, maxWidth: 440, width: '100%', padding: 18, marginTop: 30, boxShadow: '0 20px 60px rgba(16,40,45,.3)' };
function L({ lab, children, flex }) { return <label style={{ display: 'block', fontSize: 11.5, color: '#51607a', fontWeight: 600, margin: '8px 0 0', ...(flex ? { flex: 1 } : {}) }}>{lab}<div style={{ marginTop: 3 }}>{children}</div></label>; }

// Cadastro das metas de ATIVIDADE (prospecções/mês, contatos/dia, fechamentos/mês) — geral + por colaborador de trade.
// Célula de acompanhamento: feito / meta efetiva (com banco de excedente) + ✓ quando bateu.
function CelMeta({ m, sufixo }) {
  if (!m || m.base <= 0) return <span style={{ color: '#cbd5e1' }}>—</span>;
  return <span>
    <b style={{ color: m.bateu ? '#1E874B' : '#334' }}>{m.feito}</b>
    <span style={{ color: '#94a3b8' }}> / {m.efetiva}{sufixo || ''}{m.bateu ? ' ✓' : ''}</span>
    {m.banco > 0 && <div style={{ fontSize: 9.5, color: '#6D4AA8' }}>−{m.banco} do banco (base {m.base})</div>}
  </span>;
}
function MetasAtividade({ API, gestao, mes, ano, setMes, setAno }) {
  const hoje = new Date();
  const [mon, setMon] = useState(null); const [colabs, setColabs] = useState([]);
  const [f, setF] = useState({ escopo: 'geral', prospeccoes_mes: '', contatos_dia: '', fechamentos_mes: '', mes_ini: hoje.getMonth() + 1, ano_ini: hoje.getFullYear(), mes_fim: 12, ano_fim: hoje.getFullYear() });
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const carregar = useCallback(() => API.get('/trademkt/trade-metas/monitor', { params: { ano, mes } }).then(r => setMon(r.data)).catch(() => setMon({ linhas: [], cadastro: [] })), [API, ano, mes]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if (gestao) API.get('/colaboradores').then(r => setColabs((r.data.colaboradores || r.data || []).filter(c => c.trade))).catch(() => {}); }, [API, gestao]);
  const navMes = dir => { let m = mes + dir, a = ano; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } setMes(m); setAno(a); };
  const aplicar = () => API.post('/trademkt/trade-metas/periodo', f).then(r => { carregar(); alert(`Meta aplicada em ${r.data.meses} mês(es).`); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const removerMes = (escopo) => API.delete(`/trademkt/trade-metas/mes/${escopo}/${ano}/${mes}`).then(carregar).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const editarMes = (c) => { setF({ escopo: c.escopo, prospeccoes_mes: c.prospeccoes_mes, contatos_dia: c.contatos_dia, fechamentos_mes: c.fechamentos_mes, mes_ini: mes, ano_ini: ano, mes_fim: mes, ano_fim: ano }); };
  const selMes = (val, on) => <select value={val} onChange={e => on(Number(e.target.value))} style={{ ...s.inp, width: 64 }}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}</select>;
  const selAno = (val, on) => <input type="number" value={val} onChange={e => on(Number(e.target.value))} style={{ ...s.inp, width: 82 }} />;
  const linhas = mon?.linhas || [];
  return <div style={s.card}>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <b style={{ fontSize: 13 }}>📊 Monitor de metas</b>
      <span style={{ fontSize: 11.5, color: '#7a8a8c' }}>realizado × meta do mês · excedente de um mês abate o seguinte</span>
      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
        <button onClick={() => navMes(-1)} style={s.btnMini}>◀</button>
        <b style={{ fontSize: 12.5, minWidth: 92, textAlign: 'center' }}>{MESES[mes - 1]} {ano}</b>
        <button onClick={() => navMes(1)} style={s.btnMini}>▶</button>
      </div>
    </div>
    <div style={{ overflowX: 'auto', marginTop: 10 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ textAlign: 'left', color: '#7a8a8c', borderBottom: '2px solid #eef1f4' }}>{['Colaborador', 'Prospecções', 'Fechamentos', 'Contatos (mês)'].map(h => <th key={h} style={{ padding: '6px 8px' }}>{h}</th>)}</tr></thead>
        <tbody>
          {linhas.map(l => <tr key={l.id} style={{ borderBottom: '1px solid #f3f5f7' }}>
            <td style={{ padding: '6px 8px', fontWeight: 600 }}>{l.nome}</td>
            <td style={{ padding: '6px 8px' }}><CelMeta m={l.prospeccoes} /></td>
            <td style={{ padding: '6px 8px' }}><CelMeta m={l.fechamentos} /></td>
            <td style={{ padding: '6px 8px' }}>{l.contatos.meta > 0 ? <span><b>{l.contatos.feito}</b> <span style={{ color: '#94a3b8' }}>/ {l.contatos.meta}/dia</span></span> : <span><b>{l.contatos.feito}</b></span>}</td>
          </tr>)}
          {linhas.length === 0 && <tr><td colSpan={4} style={{ padding: '8px', color: '#999', fontSize: 12 }}>Ninguém de trade com meta ou atividade neste mês. Marque colaboradores em "📣 É de Trade" no cadastro, ou cadastre a meta abaixo.</td></tr>}
        </tbody>
      </table>
    </div>
    {gestao && <div style={{ marginTop: 12, borderTop: '1px solid #eef1f4', paddingTop: 10 }}>
      <b style={{ fontSize: 12.5 }}>Cadastrar meta por período</b>
      <div style={{ fontSize: 11, color: '#94a3b8', margin: '2px 0 6px' }}>Aplica o mesmo valor em cada mês do período. Para ajustar só um mês, ponha o mesmo mês em "De" e "Até".</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <L lab="Para"><select style={{ ...s.inp, minWidth: 150 }} value={f.escopo} onChange={e => set('escopo', e.target.value)}><option value="geral">Todos (geral)</option>{colabs.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></L>
        <L lab="De (mês/ano)"><div style={{ display: 'flex', gap: 4 }}>{selMes(f.mes_ini, v => set('mes_ini', v))}{selAno(f.ano_ini, v => set('ano_ini', v))}</div></L>
        <L lab="Até (mês/ano)"><div style={{ display: 'flex', gap: 4 }}>{selMes(f.mes_fim, v => set('mes_fim', v))}{selAno(f.ano_fim, v => set('ano_fim', v))}</div></L>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 6 }}>
        <L lab="Prospecções/mês"><input type="number" style={{ ...s.inp, width: 110 }} value={f.prospeccoes_mes} onChange={e => set('prospeccoes_mes', e.target.value)} /></L>
        <L lab="Contatos/dia"><input type="number" style={{ ...s.inp, width: 95 }} value={f.contatos_dia} onChange={e => set('contatos_dia', e.target.value)} /></L>
        <L lab="Fechamentos/mês"><input type="number" style={{ ...s.inp, width: 110 }} value={f.fechamentos_mes} onChange={e => set('fechamentos_mes', e.target.value)} /></L>
        <button style={s.btn} onClick={aplicar}>Aplicar no período</button>
      </div>
      <div style={{ marginTop: 10 }}>
        <b style={{ fontSize: 11.5, color: '#51607a' }}>Metas cadastradas em {MESES[mes - 1]} {ano}</b>
        {(mon?.cadastro || []).length === 0 && <div style={{ fontSize: 11.5, color: '#94a3b8', padding: '5px 0' }}>Nenhuma meta cadastrada neste mês — use o formulário acima (◀ ▶ troca o mês).</div>}
        {(mon?.cadastro || []).map(c => <div key={c.escopo} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '5px 0', borderTop: '1px solid #f3f3f3', flexWrap: 'wrap', alignItems: 'center' }}>
          <span><b>{c.escopo_nome}</b> — {c.prospeccoes_mes} prosp · {c.contatos_dia} cont/dia · {c.fechamentos_mes} fech</span>
          <span style={{ display: 'flex', gap: 12 }}>
            <button onClick={() => editarMes(c)} style={s.mv}>✎ editar este mês</button>
            <button onClick={() => removerMes(c.escopo)} style={{ ...s.mv, color: '#C0392B' }}>remover</button>
          </span>
        </div>)}
      </div>
    </div>}
  </div>;
}
function PremiacaoVendedor({ API, gestao }) {
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.getMonth() + 1); const [ano, setAno] = useState(hoje.getFullYear());
  const [d, setD] = useState(null); const [faixas, setFaixas] = useState([]); const [editReg, setEditReg] = useState(false);
  const carregar = useCallback(() => { setD(null); API.get('/trademkt/premiacao-vendedor', { params: { mes, ano } }).then(r => { setD(r.data); setFaixas(r.data.faixas || []); }).catch(() => setD({ linhas: [], erro: true })); }, [API, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvarRegra = () => API.post('/trademkt/premiacao-vendedor/regra', { faixas }).then(() => { setEditReg(false); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const fechar = (reabrir) => API.post('/trademkt/premiacao-vendedor/fechar', { mes, ano, reabrir }).then(carregar).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const setFaixa = (i, k, val) => setFaixas(fs => fs.map((f, j) => j === i ? { ...f, [k]: val } : f));
  return (
    <div>
      <div style={{ ...s.card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 13 }}>🎯 Metas do trade</b>
        <span style={{ fontSize: 11.5, color: '#7a8a8c' }}>% de premiação por espaço — só conta <b>com o contrato assinado</b> — + metas de atividade (prospecção, contatos, fechamentos)</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          <select value={mes} onChange={e => setMes(Number(e.target.value))} style={{ ...s.inp, width: 70 }}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}</select>
          <input type="number" value={ano} onChange={e => setAno(Number(e.target.value))} style={{ ...s.inp, width: 90 }} />
        </div>
      </div>
      <MetasAtividade API={API} gestao={gestao} mes={mes} ano={ano} setMes={setMes} setAno={setAno} />
      <div style={s.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <b style={{ fontSize: 13 }}>Regra (% por faixa de espaços)</b>
          {gestao && <button style={s.btnMini} onClick={() => setEditReg(e => !e)}>{editReg ? 'cancelar' : '✎ editar regra'}</button>}
        </div>
        {!editReg && <div style={{ fontSize: 12.5, color: '#444', marginTop: 6 }}>{faixas.map((f, i) => <span key={i} style={{ marginRight: 12 }}>{f.ate == null ? `acima de ${i > 0 && faixas[i - 1].ate != null ? faixas[i - 1].ate : 0}` : `até ${f.ate}`} espaço(s): <b>{f.pct}%</b></span>)}</div>}
        {editReg && <div style={{ marginTop: 8 }}>
          {faixas.map((f, i) => <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12 }}>Até</span>
            <input type="number" value={f.ate == null ? '' : f.ate} placeholder="(acima)" onChange={e => setFaixa(i, 'ate', e.target.value)} style={{ ...s.inp, width: 90 }} />
            <span style={{ fontSize: 12 }}>espaços →</span>
            <input type="number" step="0.1" value={f.pct} onChange={e => setFaixa(i, 'pct', e.target.value)} style={{ ...s.inp, width: 70 }} /><span style={{ fontSize: 12 }}>%</span>
            <button onClick={() => setFaixas(fs => fs.filter((_, j) => j !== i))} style={{ ...s.mv, color: '#C0392B' }}>✕</button>
          </div>)}
          <button onClick={() => setFaixas(fs => [...fs, { ate: null, pct: 0 }])} style={s.btnMini}>+ faixa</button>
          <button onClick={salvarRegra} style={{ ...s.btn, marginLeft: 8 }}>Salvar regra</button>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>Última faixa com "Até" vazio = "acima". Ex.: até 10 → 1%, (acima) → 2%.</div>
        </div>}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
        <div style={{ ...s.card, marginBottom: 0, minWidth: 140 }}><div style={{ fontSize: 11, color: '#7a8a8c', fontWeight: 600 }}>Vendedores</div><div style={{ fontSize: 18, fontWeight: 800 }}>{(d?.linhas || []).length}</div></div>
        <div style={{ ...s.card, marginBottom: 0, minWidth: 160 }}><div style={{ fontSize: 11, color: '#7a8a8c', fontWeight: 600 }}>Prêmio total</div><div style={{ fontSize: 18, fontWeight: 800, color: '#1E874B' }}>{brl(d?.total || 0)}</div></div>
        {d?.fechado && <span style={{ ...s.chip, background: '#FBE7E2', color: '#A3372A', fontWeight: 700 }}>🔒 Fechado{d.fechado_por ? ' · ' + d.fechado_por : ''}</span>}
        {gestao && <button style={s.btnMini} onClick={() => fechar(d?.fechado)}>{d?.fechado ? 'Reabrir mês' : '🔒 Fechar mês'}</button>}
      </div>
      <div style={s.card}>
        {!d && <div style={{ fontSize: 13, color: '#999', padding: 10 }}>Carregando…</div>}
        {d && d.linhas.length === 0 && <div style={s.vazio}>Nenhuma venda fechada neste mês.</div>}
        {d && d.linhas.length > 0 && <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ textAlign: 'left', color: '#7a8a8c', borderBottom: '2px solid #eef1f4' }}>{['Vendedor', 'Espaços', 'Valor vendido', '%', 'Premiação'].map(h => <th key={h} style={{ padding: '7px 8px' }}>{h}</th>)}</tr></thead>
            <tbody>{d.linhas.map((l, i) => <tr key={i} style={{ borderBottom: '1px solid #f3f5f7' }}>
              <td style={{ padding: '7px 8px', fontWeight: 600 }}>{l.vendedor_nome}</td>
              <td style={{ padding: '7px 8px' }}>{l.espacos}</td>
              <td style={{ padding: '7px 8px' }}>{brl(l.valor)}</td>
              <td style={{ padding: '7px 8px', fontWeight: 700, color: '#6D4AA8' }}>{l.pct}%</td>
              <td style={{ padding: '7px 8px', fontWeight: 700, color: '#1E874B' }}>{brl(l.premiacao)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>
    </div>
  );
}

// Lateral da área de trabalho do colaborador: navegação entre as páginas de trade + as pendências
// dele sempre à vista (premiação/meta do mês, metas de atividade, cobranças de prospecção, atividades
// e agenda dos próximos contatos). Fica fixa em altura cheia; o conteúdo se ajusta ao lado.
// key com prefixo "@" = navega pra outro MENU do sistema (evento global mutti-nav), não troca de aba interna.
const LAT_NAV = [['vendas', '🗂️', 'Negociações'], ['dashboard', '📊', 'Dashboard'], ['metas', '🎯', 'Metas'], ['leads', '📇', 'Leads'], ['porloja', '🏬', 'Espaços'], ['@agenda', '📅', 'Calendário']];

// ── Calendário da empresa: eventos "empresa" todos veem; "pessoais" só o dono. ──
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS_SEM = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const EV_CORES = ['#0E7C5A', '#2563eb', '#6D4AA8', '#B45309', '#C0392B', '#0891b2'];
const isoDia = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
function Calendario({ API, gestao, onNav, onEvento, botaoExtra }) {
  const hoje = new Date(); const hojeISO = isoDia(hoje);
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth()); // 0-11
  const [eventos, setEventos] = useState([]);
  const [verEmpresa, setVerEmpresa] = useState(true); const [verMeus, setVerMeus] = useState(true); const [verProg, setVerProg] = useState(true);
  const [diaSel, setDiaSel] = useState(null); const [editEv, setEditEv] = useState(null); // objeto de evento ou {data} p/ novo
  const [editProg, setEditProg] = useState(null); // 'novo' ou id da programação (tmkt_calendario)
  // grade de 6 semanas começando no domingo
  const primeiro = new Date(ano, mes, 1);
  const gridIni = new Date(ano, mes, 1 - primeiro.getDay());
  const dias = Array.from({ length: 42 }, (_, i) => { const d = new Date(gridIni); d.setDate(gridIni.getDate() + i); return d; });
  const iniISO = isoDia(dias[0]); const fimISO = isoDia(dias[41]);
  const carregar = useCallback(() => API.get('/trademkt/agenda', { params: { ini: iniISO, fim: fimISO } }).then(r => setEventos(r.data.eventos || [])).catch(() => setEventos([])), [API, iniISO, fimISO]);
  useEffect(() => { carregar(); }, [carregar]);
  const visivel = e => (e.origem === 'programacao' || e.origem === 'feriado') ? verProg : (e.visibilidade === 'empresa' ? verEmpresa : verMeus);
  const doDia = iso => eventos.filter(visivel).filter(e => e.data <= iso && (e.fim || e.data) >= iso);
  const navMes = dir => { let m = mes + dir, a = ano; if (m < 0) { m = 11; a--; } if (m > 11) { m = 0; a++; } setMes(m); setAno(a); };
  const abrirEvento = e => {
    if (e.origem === 'marketing' && e.ref_id) {
      if (onEvento) return onEvento(e.ref_id);
      return window.dispatchEvent(new CustomEvent('mutti-nav', { detail: 'mkt-calendario' })); // calendário global → abre o módulo Marketing
    }
    if (e.origem === 'programacao' && e.ref_id && gestao) return setEditProg(e.ref_id); // abre a programação (tmkt_calendario) pra editar
    if (e.editavel) setEditEv(e); else if (e.aba && onNav) onNav(e.aba);
  };
  // pular UM dia de uma programação recorrente (a recorrência segue nos outros dias)
  const pularProg = (refId, data) => { if (!window.confirm(`Marcar que NÃO ocorre em ${dBRc(data)}?\nA recorrência continua nos outros dias (dá pra retomar no evento).`)) return; API.post(`/trademkt/portal/calendario/${refId}/pular`, { data, pular: true }).then(() => { carregar(); setDiaSel(null); }).catch(er => alert(er.response?.data?.erro || 'Erro.')); };
  return <div>
    <div style={{ ...s.card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <b style={{ fontSize: 14 }}>📅 Calendário</b>
      <span style={{ fontSize: 11.5, color: '#7a8a8c' }}>da empresa (todos veem) + seus compromissos (só você vê). Contatos de prospecção e tarefas entram sozinhos.</span>
      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
        <button onClick={() => navMes(-1)} style={s.btnMini}>◀</button>
        <b style={{ fontSize: 13, minWidth: 128, textAlign: 'center' }}>{MESES[mes]} {ano}</b>
        <button onClick={() => navMes(1)} style={s.btnMini}>▶</button>
        <button onClick={() => { setMes(hoje.getMonth()); setAno(hoje.getFullYear()); }} style={s.btnMini}>hoje</button>
        <button onClick={() => setEditEv({ data: hojeISO })} style={{ ...s.btn, marginLeft: 4 }}>+ Agendar</button>
        {gestao && <button onClick={() => setEditProg('novo')} style={{ ...s.btn, background: '#6D4AA8' }}>+ Programação</button>}
        {botaoExtra || null}
      </div>
    </div>
    <div style={{ ...s.card, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
      <label style={{ display: 'flex', gap: 5, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={verEmpresa} onChange={e => setVerEmpresa(e.target.checked)} /><span style={{ width: 11, height: 11, borderRadius: 3, background: '#0E7C5A', display: 'inline-block' }} /> Empresa</label>
      <label style={{ display: 'flex', gap: 5, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={verMeus} onChange={e => setVerMeus(e.target.checked)} /><span style={{ width: 11, height: 11, borderRadius: 3, background: '#2563eb', display: 'inline-block' }} /> Meus compromissos</label>
      <label style={{ display: 'flex', gap: 5, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={verProg} onChange={e => setVerProg(e.target.checked)} /><span style={{ width: 11, height: 11, borderRadius: 3, background: '#6D4AA8', display: 'inline-block' }} /> Programações & feriados</label>
      <span style={{ color: '#94a3b8' }}>Clique num dia para ver/agendar.</span>
    </div>
    <div style={{ ...s.card, padding: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4 }}>
        {DIAS_SEM.map(d => <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#7a8a8c', padding: '4px 0' }}>{d}</div>)}
        {dias.map((dt, i) => { const iso = isoDia(dt); const foraMes = dt.getMonth() !== mes; const evs = doDia(iso); const ehHoje = iso === hojeISO;
          return <div key={i} onClick={() => setDiaSel(iso)} style={{ minHeight: 78, border: '1px solid ' + (ehHoje ? '#0E7C5A' : '#eef1f4'), borderRadius: 8, padding: 4, background: foraMes ? '#fafbfc' : '#fff', cursor: 'pointer', opacity: foraMes ? .55 : 1, overflow: 'hidden' }}>
            <div style={{ fontSize: 11, fontWeight: ehHoje ? 800 : 600, color: ehHoje ? '#0E7C5A' : '#51607a', textAlign: 'right' }}>{dt.getDate()}</div>
            {evs.slice(0, 3).map(e => <div key={e.id} onClick={ev => { ev.stopPropagation(); abrirEvento(e); }} title={e.titulo} style={{ fontSize: 10, marginTop: 2, padding: '1px 4px', borderRadius: 4, background: (e.cor || (e.visibilidade === 'empresa' ? '#0E7C5A' : '#2563eb')) + '22', color: e.cor || (e.visibilidade === 'empresa' ? '#0E7C5A' : '#2563eb'), fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.hora ? e.hora + ' ' : ''}{e.titulo}</div>)}
            {evs.length > 3 && <div style={{ fontSize: 9.5, color: '#94a3b8', marginTop: 1 }}>+{evs.length - 3} mais</div>}
          </div>;
        })}
      </div>
    </div>
    {diaSel && <div style={modalBg} onClick={() => setDiaSel(null)}><div style={{ ...modalCard, maxWidth: 440 }} onClick={e => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b style={{ fontSize: 15 }}>{dBRc(diaSel)}</b>
        <button onClick={() => setDiaSel(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16, color: '#94a3b8' }}>✕</button>
      </div>
      <div style={{ marginTop: 10 }}>
        {doDia(diaSel).length === 0 && <div style={{ fontSize: 12.5, color: '#999' }}>Nada agendado nesse dia.</div>}
        {doDia(diaSel).map(e => <div key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0', borderTop: '1px solid #f3f3f3' }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: e.cor || (e.visibilidade === 'empresa' ? '#0E7C5A' : '#2563eb'), flexShrink: 0 }} />
          <div onClick={() => abrirEvento(e)} style={{ flex: 1, cursor: (e.editavel || e.aba || e.origem === 'marketing' || (e.origem === 'programacao' && gestao)) ? 'pointer' : 'default' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{e.hora ? <span style={{ color: '#51607a' }}>{e.hora} · </span> : ''}{e.titulo}</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>{e.visibilidade === 'empresa' ? '🏢 empresa' : '🔒 só você'}{e.local ? ' · ' + e.local : ''}{e.origem !== 'manual' ? ' · automático' : ''}{e.editavel ? ' · toque p/ editar' : ((e.aba || e.origem === 'marketing' || (e.origem === 'programacao' && gestao)) ? ' · toque p/ abrir' : '')}</div>
          </div>
          {gestao && e.origem === 'programacao' && e.rec && e.ref_id && <button onClick={ev => { ev.stopPropagation(); pularProg(e.ref_id, diaSel); }} title="Não ocorre neste dia (pular, mantém a recorrência)" style={{ ...s.btnMini, borderColor: '#E8730C', color: '#B45309', fontSize: 11, whiteSpace: 'nowrap' }}>⊘ pular este dia</button>}
        </div>)}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button onClick={() => { setEditEv({ data: diaSel }); setDiaSel(null); }} style={s.btn}>+ Agendar nesse dia</button>
        {gestao && <button onClick={() => { setEditProg('novo'); setDiaSel(null); }} style={{ ...s.btn, background: '#6D4AA8' }}>+ Programação</button>}
      </div>
    </div></div>}
    {editEv && <EventoModal API={API} gestao={gestao} ev={editEv} onClose={() => setEditEv(null)} onSaved={() => { setEditEv(null); carregar(); }} />}
    {editProg && <CalEditor API={API} id={editProg === 'novo' ? null : editProg} evento={null} onClose={() => setEditProg(null)} onSaved={() => { setEditProg(null); carregar(); }} />}
  </div>;
}
function EventoModal({ API, gestao, ev, onClose, onSaved }) {
  const novo = !ev.id;
  const [f, setF] = useState({ titulo: ev.titulo || '', data: ev.data || '', hora: ev.hora || '', fim: ev.fim || '', local: ev.local || '', descricao: ev.descricao || '', visibilidade: ev.visibilidade || 'pessoal', cor: ev.cor || '' });
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const salvar = () => {
    if (!f.titulo.trim()) return alert('Informe o título.');
    if (!f.data) return alert('Informe a data.');
    const req = novo ? API.post('/trademkt/agenda', f) : API.put(`/trademkt/agenda/${ev.id}`, f);
    req.then(onSaved).catch(e => alert(e.response?.data?.erro || 'Erro'));
  };
  const excluir = () => { if (window.confirm('Excluir este evento?')) API.delete(`/trademkt/agenda/${ev.id}`).then(onSaved).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  return <div style={modalBg} onClick={onClose}><div style={modalCard} onClick={e => e.stopPropagation()}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b style={{ fontSize: 15 }}>{novo ? 'Novo agendamento' : 'Editar evento'}</b><button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16, color: '#94a3b8' }}>✕</button></div>
    <L lab="Título"><input style={s.inp} value={f.titulo} onChange={e => set('titulo', e.target.value)} placeholder="Ex.: Feira ABCFarma, reunião com lab, visita…" autoFocus /></L>
    <div style={{ display: 'flex', gap: 8 }}>
      <L lab="Data" flex><input type="date" style={s.inp} value={f.data} onChange={e => set('data', e.target.value)} /></L>
      <L lab="Hora (opcional)" flex><input type="time" style={s.inp} value={f.hora} onChange={e => set('hora', e.target.value)} /></L>
    </div>
    <div style={{ display: 'flex', gap: 8 }}>
      <L lab="Termina em (opcional, p/ vários dias)" flex><input type="date" style={s.inp} value={f.fim} onChange={e => set('fim', e.target.value)} /></L>
      <L lab="Local (opcional)" flex><input style={s.inp} value={f.local} onChange={e => set('local', e.target.value)} /></L>
    </div>
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 11.5, color: '#51607a', fontWeight: 600, marginBottom: 4 }}>Quem vê este compromisso?</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={() => set('visibilidade', 'pessoal')} style={{ ...s.chip, cursor: 'pointer', ...(f.visibilidade === 'pessoal' ? { background: '#2563eb', color: '#fff', fontWeight: 700 } : { background: '#f1f5f7', color: '#51607a' }) }}>🔒 Só eu</button>
        <button onClick={() => gestao ? set('visibilidade', 'empresa') : alert('Só a gestão pode criar eventos para toda a empresa.')} disabled={!gestao} title={gestao ? '' : 'Só a gestão'} style={{ ...s.chip, cursor: gestao ? 'pointer' : 'not-allowed', opacity: gestao ? 1 : .5, ...(f.visibilidade === 'empresa' ? { background: '#0E7C5A', color: '#fff', fontWeight: 700 } : { background: '#f1f5f7', color: '#51607a' }) }}>🏢 Geral da empresa</button>
      </div>
    </div>
    <L lab="Observação (opcional)"><textarea style={{ ...s.inp, minHeight: 46 }} value={f.descricao} onChange={e => set('descricao', e.target.value)} /></L>
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 11.5, color: '#51607a', fontWeight: 600, marginBottom: 4 }}>Cor</div>
      <div style={{ display: 'flex', gap: 6 }}>{EV_CORES.map(c => <button key={c} onClick={() => set('cor', c)} style={{ width: 24, height: 24, borderRadius: 6, background: c, border: f.cor === c ? '3px solid #334' : '2px solid #fff', boxShadow: '0 0 0 1px #e3e8ea', cursor: 'pointer' }} />)}<button onClick={() => set('cor', '')} title="padrão" style={{ width: 24, height: 24, borderRadius: 6, background: '#fff', border: f.cor === '' ? '3px solid #334' : '2px solid #fff', boxShadow: '0 0 0 1px #e3e8ea', cursor: 'pointer', fontSize: 10 }}>auto</button></div>
    </div>
    <div style={{ display: 'flex', gap: 8, marginTop: 14, alignItems: 'center' }}>
      <button style={s.btn} onClick={salvar}>{novo ? 'Agendar' : 'Salvar'}</button>
      <button style={s.btnMini} onClick={onClose}>cancelar</button>
      {!novo && <button onClick={excluir} style={{ ...s.mv, color: '#C0392B', marginLeft: 'auto' }}>🗑 excluir</button>}
    </div>
  </div></div>;
}
function Barra({ lab, feito, meta, cor }) {
  const pct = meta > 0 ? Math.min(100, Math.round((feito / meta) * 100)) : 0;
  const ok = meta > 0 && feito >= meta;
  return <div style={{ marginTop: 7 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#51607a' }}><span>{lab}</span><span style={{ fontWeight: 700, color: ok ? '#1E874B' : '#334' }}>{feito}{meta > 0 ? `/${meta}` : ''}{ok ? ' ✓' : ''}</span></div>
    <div style={{ height: 6, background: '#eef1f4', borderRadius: 4, marginTop: 3, overflow: 'hidden' }}><div style={{ width: (meta > 0 ? pct : (feito > 0 ? 100 : 0)) + '%', height: '100%', background: ok ? '#1E874B' : cor }} /></div>
  </div>;
}
function PainelMeta({ API, aba, onNav, aberto, setAberto }) {
  const [d, setD] = useState(null);
  const carregar = useCallback(() => API.get('/trademkt/minha-meta').then(r => setD(r.data)).catch(() => {}), [API]);
  useEffect(() => { carregar(); const t = setInterval(carregar, 5 * 60 * 1000); return () => clearInterval(t); }, [carregar]);
  const dBRl = s2 => s2 ? String(s2).slice(0, 10).split('-').reverse().join('/') : '';
  const nAlerta = d ? (d.atrasadas || 0) + (d.cobrancas_n || 0) : 0;
  if (!aberto) return <button onClick={() => setAberto(true)} style={{ position: 'fixed', right: 14, bottom: 18, zIndex: 41, ...s.btn, borderRadius: 999, boxShadow: '0 6px 18px rgba(0,0,0,.25)' }}>📣 Minha área{nAlerta > 0 ? ` · ${nAlerta}⚠️` : ''}</button>;
  const at = d?.atividade;
  return (
    <div style={{ position: 'fixed', right: 0, top: 0, bottom: 0, width: 312, maxWidth: '92vw', overflowY: 'auto', zIndex: 41, background: '#fff', borderLeft: '1px solid #e3e8ea', boxShadow: '-6px 0 26px rgba(16,40,45,.10)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b style={{ fontSize: 13 }}>📣 Minha área</b><button onClick={() => setAberto(false)} title="recolher" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: 16 }}>⟩</button></div>
      {/* Navegação para as páginas da ferramenta */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {LAT_NAV.map(([k, ic, l]) => { const ext = k[0] === '@'; const on = !ext && aba === k; return <button key={k} onClick={() => ext ? window.dispatchEvent(new CustomEvent('mutti-nav', { detail: k.slice(1) })) : (onNav && onNav(k))} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 9px', borderRadius: 10, border: '1px solid ' + (on ? 'transparent' : '#e8edf0'), background: on ? BRAND_GRAD : '#f7f9fa', color: on ? '#fff' : '#334', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}><span>{ic}</span>{l}</button>; })}
      </div>
      {!d && <div style={{ fontSize: 12, color: '#999' }}>Carregando…</div>}
      {d && <>
        <div style={{ background: BRAND_GRAD, color: '#fff', borderRadius: 12, padding: 12 }}>
          <div style={{ fontSize: 11, opacity: .85 }}>Premiação do mês</div>
          <div style={{ fontSize: 24, fontWeight: 800 }}>{brl(d.premiacao)}</div>
          <div style={{ fontSize: 11.5, marginTop: 2 }}>{d.espacos} espaço(s) com contrato assinado · {d.pct}% · {brl(d.valor)}</div>
          <div style={{ fontSize: 9.5, opacity: .8, marginTop: 1 }}>só conta com o contrato assinado</div>
          {d.proxima && <div style={{ fontSize: 11, marginTop: 6, background: 'rgba(255,255,255,.18)', borderRadius: 8, padding: '5px 8px' }}>🎯 Faltam <b>{d.proxima.faltam}</b> espaço(s) pra <b>{d.proxima.pct}%</b></div>}
        </div>
        {at && (at.prospeccoes.meta > 0 || at.contatos.meta > 0 || at.fechamentos.meta > 0) && <div style={{ border: '1px solid #eef1f4', borderRadius: 12, padding: '10px 12px' }}>
          <b style={{ fontSize: 12, color: '#334' }}>Metas de atividade</b>
          {at.contatos.meta > 0 && <Barra lab="Contatos hoje" feito={at.contatos.feito} meta={at.contatos.meta} cor="#2563eb" />}
          {at.prospeccoes.meta > 0 && <Barra lab="Prospecções no mês" feito={at.prospeccoes.feito} meta={at.prospeccoes.meta} cor="#6D4AA8" />}
          {at.fechamentos.meta > 0 && <Barra lab="Fechamentos no mês" feito={at.fechamentos.feito} meta={at.fechamentos.meta} cor="#1E874B" />}
        </div>}
        {/* Cobranças: próximos contatos vencidos/hoje */}
        {(d.cobrancas || []).length > 0 && <div style={{ border: '1px solid #f1b4ab', background: '#fff7f5', borderRadius: 12, padding: '10px 12px' }}>
          <b style={{ fontSize: 12, color: '#A3372A' }}>⚠️ Contatos a fazer ({d.cobrancas.length})</b>
          {d.cobrancas.map(c => <div key={c.id} onClick={() => onNav && onNav('vendas')} style={{ fontSize: 12, padding: '6px 0', borderTop: '1px solid #f6ddd6', cursor: 'pointer' }}>
            <b>{c.fornecedor || 'Fornecedor'}</b> <span style={{ color: c.quando === 'vencido' ? '#b91c1c' : '#B45309', fontWeight: 700 }}>{c.quando === 'vencido' ? 'venceu ' : 'hoje '}{dBRl(c.data)}</span>
          </div>)}
        </div>}
        {/* Agenda dos próximos contatos (futuros) */}
        {(d.prospeccoes || []).filter(p => p.quando === 'futuro').length > 0 && <div style={{ border: '1px solid #eef1f4', borderRadius: 12, padding: '10px 12px' }}>
          <b style={{ fontSize: 12, color: '#334' }}>📅 Agenda de contatos</b>
          {d.prospeccoes.filter(p => p.quando === 'futuro').slice(0, 6).map(p => <div key={p.id} onClick={() => onNav && onNav('vendas')} style={{ fontSize: 12, padding: '5px 0', borderTop: '1px solid #f3f3f3', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
            <span>{p.fornecedor}</span><span style={{ color: '#51607a', whiteSpace: 'nowrap' }}>{dBRl(p.data)}</span>
          </div>)}
        </div>}
        {/* Atividades (tarefas de trade) */}
        <div style={{ border: '1px solid #eef1f4', borderRadius: 12, padding: '10px 12px' }}>
          <b style={{ fontSize: 12, color: '#334' }}>Atividades{d.atrasadas > 0 ? <span style={{ color: '#C0392B' }}> · {d.atrasadas} atrasada(s)</span> : ''}</b>
          {(d.tarefas || []).length === 0 && <div style={{ fontSize: 12, color: '#999', marginTop: 4 }}>Nada pendente. 🎉</div>}
          {(d.tarefas || []).map(t => <div key={t.id} style={{ fontSize: 12, padding: '6px 0', borderTop: '1px solid #f3f3f3' }}>
            <span>{t.atrasada ? '🔴' : '🟢'}</span> {t.titulo}
            {t.prazo && <div style={{ fontSize: 10.5, color: t.atrasada ? '#C0392B' : '#94a3b8', marginLeft: 16 }}>prazo {dBRl(t.prazo)}</div>}
          </div>)}
        </div>
        <Anotacoes API={API} />
      </>}
    </div>
  );
}
// Bloco de notas pessoal da lateral de trade.
function Anotacoes({ API }) {
  const [itens, setItens] = useState([]); const [txt, setTxt] = useState('');
  const carregar = useCallback(() => API.get('/trademkt/anotacoes').then(r => setItens(r.data.itens || [])).catch(() => {}), [API]);
  useEffect(() => { carregar(); }, [carregar]);
  const add = () => { const t = txt.trim(); if (!t) return; API.post('/trademkt/anotacoes', { texto: t }).then(() => { setTxt(''); carregar(); }); };
  const toggle = (i) => API.put(`/trademkt/anotacoes/${i.id}`, { feito: !i.feito }).then(carregar);
  const del = (i) => API.delete(`/trademkt/anotacoes/${i.id}`).then(carregar);
  return <div style={{ border: '1px solid #eef1f4', borderRadius: 12, padding: '10px 12px' }}>
    <b style={{ fontSize: 12, color: '#334' }}>📝 Anotações</b>
    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
      <input value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="nova nota…" style={{ ...s.inp, padding: '6px 8px', fontSize: 12 }} />
      <button onClick={add} style={{ ...s.btnMini }}>+</button>
    </div>
    {itens.length === 0 && <div style={{ fontSize: 11.5, color: '#999', marginTop: 6 }}>Sem anotações.</div>}
    {itens.map(i => <div key={i.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 12, padding: '5px 0', borderTop: '1px solid #f3f3f3' }}>
      <input type="checkbox" checked={i.feito} onChange={() => toggle(i)} style={{ marginTop: 2 }} />
      <span style={{ flex: 1, textDecoration: i.feito ? 'line-through' : 'none', color: i.feito ? '#94a3b8' : '#334' }}>{i.texto}</span>
      <button onClick={() => del(i)} title="excluir" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#c0c7cf', fontSize: 13 }}>✕</button>
    </div>)}
  </div>;
}

// ── CRM / Leads: fornecedores que mais compramos (Alpha 7) + rastreio de contato/visita ──
const LEAD_STATUS = [['novo', '🆕 Novo'], ['a_contatar', '📞 A contatar'], ['contatado', '✅ Contatado'], ['visita_agendada', '📅 Visita agendada'], ['parceiro', '🤝 Parceiro'], ['sem_interesse', '✖ Sem interesse']];
function LeadsFornecedor({ API, gestao, onFunil }) {
  const [dias, setDias] = useState(90); const [d, setD] = useState(null); const [edit, setEdit] = useState({});
  const abrirProspeccao = (it) => API.post('/trademkt/prospeccoes', { fornecedor_id: it.fornecedor_id, fornecedor_nome: it.fornecedor }).then(() => { if (window.confirm('Prospecção criada no funil. Ir para o funil agora?')) onFunil && onFunil(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const carregar = useCallback(() => { setD(null); API.get('/trademkt/leads', { params: { dias } }).then(r => setD(r.data)).catch(() => setD({ itens: [], erro: true })); }, [API, dias]);
  useEffect(() => { carregar(); }, [carregar]);
  const setF = (fid, k, v) => setEdit(e => ({ ...e, [fid]: { ...e[fid], [k]: v } }));
  const val = (it, k) => (edit[it.fornecedor_id] && edit[it.fornecedor_id][k] != null) ? edit[it.fornecedor_id][k] : it[k];
  const salvar = (it) => API.post(`/trademkt/leads/${it.fornecedor_id}`, { fornecedor_nome: it.fornecedor, status: val(it, 'status'), periodicidade: val(it, 'periodicidade'), proximo_contato: val(it, 'proximo_contato'), responsavel: val(it, 'responsavel'), contato: val(it, 'contato'), obs: val(it, 'obs') }).then(() => { setEdit(e => { const n = { ...e }; delete n[it.fornecedor_id]; return n; }); carregar(); }).catch(er => alert(er.response?.data?.erro || 'Erro'));
  return (
    <div>
      <div style={{ ...s.card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 13 }}>🎯 Leads — fornecedores que mais compramos</b>
        <span style={{ fontSize: 11.5, color: '#7a8a8c' }}>do Alpha 7 · pra contato, visita e cadência de trade</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>período
          <select value={dias} onChange={e => setDias(Number(e.target.value))} style={s.inp}><option value={30}>30 dias</option><option value={90}>90 dias</option><option value={180}>180 dias</option><option value={365}>12 meses</option></select>
        </div>
      </div>
      <div style={s.card}>
        {!d && <div style={{ fontSize: 13, color: '#999', padding: 10 }}>Carregando do ERP…</div>}
        {d?.erro && <div style={{ fontSize: 13, color: '#A3372A', padding: 10 }}>ERP indisponível agora.</div>}
        {d && !d.erro && d.itens.length === 0 && <div style={s.vazio}>Nenhuma compra no período.</div>}
        {d && d.itens.length > 0 && <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ textAlign: 'left', color: '#7a8a8c', borderBottom: '2px solid #eef1f4' }}>{['Fornecedor', 'Compra (período)', 'Status', 'Cadência', 'Próx. contato', 'Responsável', 'Contato', 'Obs', ''].map(h => <th key={h} style={{ padding: '7px 8px', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>{d.itens.map(it => <tr key={it.fornecedor_id} style={{ borderBottom: '1px solid #f3f5f7' }}>
              <td style={{ padding: '6px 8px', fontWeight: 600 }}>{it.fornecedor}<div style={{ fontSize: 10.5, color: '#94a3b8' }}>{it.notas} nota(s)</div></td>
              <td style={{ padding: '6px 8px', fontWeight: 700, color: '#1E874B', whiteSpace: 'nowrap' }}>{brl(it.compra)}</td>
              <td style={{ padding: '6px 8px' }}><select value={val(it, 'status')} onChange={e => setF(it.fornecedor_id, 'status', e.target.value)} style={{ ...s.inp, padding: '4px 6px' }} disabled={!gestao}>{LEAD_STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
              <td style={{ padding: '6px 8px' }}><select value={val(it, 'periodicidade')} onChange={e => setF(it.fornecedor_id, 'periodicidade', e.target.value)} style={{ ...s.inp, padding: '4px 6px' }} disabled={!gestao}><option value="">—</option><option value="diario">Diário</option><option value="semanal">Semanal</option><option value="mensal">Mensal</option></select></td>
              <td style={{ padding: '6px 8px' }}><input type="date" value={val(it, 'proximo_contato') || ''} onChange={e => setF(it.fornecedor_id, 'proximo_contato', e.target.value)} style={{ ...s.inp, padding: '4px 6px' }} disabled={!gestao} /></td>
              <td style={{ padding: '6px 8px' }}><input value={val(it, 'responsavel') || ''} onChange={e => setF(it.fornecedor_id, 'responsavel', e.target.value)} placeholder="—" style={{ ...s.inp, padding: '4px 6px', width: 100 }} disabled={!gestao} /></td>
              <td style={{ padding: '6px 8px' }}><input value={val(it, 'contato') || ''} onChange={e => setF(it.fornecedor_id, 'contato', e.target.value)} placeholder="tel/e-mail" style={{ ...s.inp, padding: '4px 6px', width: 120 }} disabled={!gestao} /></td>
              <td style={{ padding: '6px 8px' }}><input value={val(it, 'obs') || ''} onChange={e => setF(it.fornecedor_id, 'obs', e.target.value)} placeholder="—" style={{ ...s.inp, padding: '4px 6px', width: 140 }} disabled={!gestao} /></td>
              <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{gestao && edit[it.fornecedor_id] && <button onClick={() => salvar(it)} style={s.btnMini}>salvar</button>}{gestao && <button onClick={() => abrirProspeccao(it)} title="abrir prospecção no funil" style={{ ...s.btnMini, marginLeft: 4 }}>🧲 funil</button>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>
    </div>
  );
}

const BRAND = '#0E7C5A', BRAND_GRAD = 'linear-gradient(135deg,#0E7C5A,#0C6A7E)';
const s = {
  wrap: { padding: '1.1rem', maxWidth: 1500, margin: '0 auto', fontFamily: 'system-ui, sans-serif' },
  titulo: { fontSize: 20, fontWeight: 800, letterSpacing: '-.01em' }, sub: { fontSize: 12, color: '#667085' },
  card: { background: '#fff', border: '1px solid #ecefee', borderRadius: 16, boxShadow: '0 1px 3px rgba(16,40,45,.05)', padding: '15px 17px', marginBottom: 12 },
  inp: { border: '1.5px solid #e2e8f0', borderRadius: 10, padding: '8px 11px', fontSize: 13, background: '#fff', boxSizing: 'border-box', maxWidth: '100%' },
  btn: { fontSize: 13, padding: '9px 16px', background: BRAND_GRAD, color: '#fff', border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 700, boxShadow: '0 6px 14px -6px rgba(14,124,90,.5)' },
  btnMini: { fontSize: 12, padding: '6px 11px', background: '#fff', color: '#334155', border: '1px solid #e2e8f0', borderRadius: 9, cursor: 'pointer', fontWeight: 500 },
  colHead: { color: '#fff', fontWeight: 700, fontSize: 13, padding: '9px 12px', borderRadius: '12px 12px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 2 },
  colN: { background: 'rgba(255,255,255,.3)', borderRadius: 999, padding: '1px 9px', fontSize: 12 },
  colBody: { background: '#F7F9F8', border: '1px solid #eef1f0', borderTop: 'none', borderRadius: '0 0 12px 12px', padding: 8, minHeight: 180 },
  cardA: { background: '#fff', border: '1px solid #eef1f0', borderRadius: 12, padding: 11, marginBottom: 8, boxShadow: '0 1px 2px rgba(16,40,45,.04)' },
  tag: { fontSize: 10, background: '#EAF4F0', color: BRAND, borderRadius: 999, padding: '2px 8px', fontWeight: 700, marginLeft: 6 },
  mv: { fontSize: 12, padding: '5px 9px', background: '#fff', color: '#475569', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer' },
  lbl: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#64748b', fontWeight: 600 },
  vazio: { fontSize: 12.5, color: '#9aa6b2', textAlign: 'center', padding: 18 },
  chip: { fontSize: 12.5, padding: '7px 13px', borderRadius: 999, border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer', color: '#51607a', fontWeight: 600 },
  chipOn: { background: BRAND_GRAD, color: '#fff', borderColor: 'transparent', boxShadow: '0 4px 12px -5px rgba(14,124,90,.55)' },
  overlay: { position: 'fixed', inset: 0, background: 'rgba(16,30,28,.45)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 },
  modal: { background: '#fff', borderRadius: 16, padding: 18, width: '100%', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 60px -20px rgba(16,40,45,.35)' },
  th: { textAlign: 'right', fontSize: 11, color: '#8a97a5', padding: '6px 8px', borderBottom: '1px solid #eef1f0', whiteSpace: 'nowrap', fontWeight: 700 },
  td: { textAlign: 'left', padding: '6px 8px' }, tdR: { textAlign: 'right', padding: '6px 8px' },
};

// Calendário/agenda da empresa reaproveitado como página geral (menu "📅 Agenda").
export { Calendario as CalendarioEmpresa };
// Cobrança do trade reaproveitada como menu próprio (Financeiro dá baixa; Trade anexa comprovante).
export { Cobranca as CobrancaTradeView };

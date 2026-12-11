import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import MetasEquipe from '../components/MetasEquipe';

const hoje = new Date();
const APROV_COR = { aprovado: ['#EAF3DE', '#3B6D11'], pendente: ['#FAEEDA', '#854F0B'], correcao: ['#FCEBEB', '#993C1D'], auto: ['#EAF3DE', '#3B6D11'] };
const APROV_LBL = { aprovado: 'aprovada', pendente: 'aguardando diretor', correcao: 'em reanálise', auto: 'aprovada' };
const MESES = ['', 'jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const GRUPOS_VENDA = [
  { key: 'generico', label: 'Genérico' }, { key: 'similar', label: 'Similar' },
  { key: 'perfumaria', label: 'Perfumaria' }, { key: 'varejo', label: 'Varejo' },
  { key: 'conveniencia', label: 'Conveniência' }, { key: 'propagado', label: 'Propagado' },
  { key: 'vitaminas', label: 'Vitaminas e Suplementos' },
];

export default function Premiacao() {
  const { API, usuario } = useAuth();
  const ehDiretor = ['Diretor Geral', 'Gestor Geral'].includes(usuario.funcao);
  const ehLanca = ['Supervisor', 'Gestor Geral', 'Diretor Geral'].includes(usuario.funcao);
  const [lojas, setLojas] = useState([]);
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano, setAno] = useState(hoje.getFullYear());
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState({ nome: '', loja_id: '', valor_meta: '', valor_super_meta: '', modo: 'geral', escopo: 'uma', grupos: {}, lojasMeta: {}, cadernos: [] });
  const [msg, setMsg] = useState('');
  const [aceiteAlvo, setAceiteAlvo] = useState(null);
  const [aba, setAba] = useState('equipe');
  const [perfStatus, setPerfStatus] = useState({ temPerfumista: false, todasLancadas: false }); // fluxo perfumista → equipe
  const [liberarEquipe, setLiberarEquipe] = useState(false); // escape manual do Passo 2
  const [lojaEquipe, setLojaEquipe] = useState(''); // loja escolhida na perfumista → espelha na equipe
  const [nivelEquipe, setNivelEquipe] = useState('loja'); // sub-aba do Passo 2 (loja/equipe/rede) — p/ mostrar Passo 1 só na Equipe
  const [sugerindo, setSugerindo] = useState(false);
  const [cadernosDisp, setCadernosDisp] = useState(null); // cadernos de oferta do ERP (p/ meta de campanha)

  // Sugerir a meta de TODAS as lojas pelo histórico do ERP (mesma base do modo "uma loja").
  async function sugerirTodas() {
    setSugerindo(true); setMsg('');
    const novo = {};
    await Promise.all(lojas.map(l => API.get('/metas/analise-vendas', { params: { loja_id: l.id, mes, ano } })
      .then(r => { const rec = r.data?.recomendada; if (rec?.valor) novo[l.id] = { valor_meta: String(rec.valor), valor_super_meta: rec.super ? String(rec.super) : '' }; })
      .catch(() => { /* loja sem histórico/ERP ocupado — deixa em branco */ })));
    setForm(f => ({ ...f, lojasMeta: { ...f.lojasMeta, ...novo } }));
    setSugerindo(false);
    setMsg(Object.keys(novo).length ? `✅ Metas sugeridas para ${Object.keys(novo).length} loja(s) pelo histórico. Ajuste o que quiser antes de lançar.` : '⚠️ Não foi possível sugerir (ERP indisponível).');
  }

  const carregar = useCallback(() => {
    API.get('/metas', { params: { mes, ano } }).then(r => setLista((r.data.metas || []).filter(m => !m.colaborador_id)));
  }, [API, mes, ano]);
  useEffect(() => { API.get('/referencias/lojas').then(r => setLojas(r.data.lojas || [])); }, [API]);
  useEffect(() => { carregar(); }, [carregar]);
  // Carrega os cadernos de oferta do ERP só quando o modo "campanha por cadernos" for escolhido.
  useEffect(() => {
    if (form.modo === 'cadernos' && cadernosDisp === null) {
      API.get('/vendas/cadernos-oferta').then(r => setCadernosDisp(r.data.cadernos || [])).catch(() => setCadernosDisp([]));
    }
  }, [form.modo, cadernosDisp, API]);

  async function lancar() {
    setMsg('');
    if (!form.nome.trim()) { setMsg('Dê um nome à campanha (ex.: "Campanha Junho – Premiado").'); return; }
    if (form.escopo === 'todas') {
      const lojasMeta = lojas.map(l => ({ loja_id: l.id, valor_meta: Number(form.lojasMeta?.[l.id]?.valor_meta) || 0, valor_super_meta: Number(form.lojasMeta?.[l.id]?.valor_super_meta) || 0 })).filter(l => l.valor_meta > 0);
      if (!lojasMeta.length) { setMsg('Preencha a meta de ao menos uma loja.'); return; }
      try {
        const r = await API.post('/metas/lote', { nome: form.nome, mes, ano, lojas: lojasMeta });
        setMsg('✅ ' + r.data.mensagem);
        setForm({ nome: '', loja_id: '', valor_meta: '', valor_super_meta: '', modo: 'geral', escopo: 'uma', grupos: {}, lojasMeta: {}, cadernos: [] });
        carregar();
      } catch (e) { setMsg(e.response?.data?.erro || 'Erro ao lançar campanha.'); }
      return;
    }
    if (!form.loja_id) { setMsg('Selecione a loja.'); return; }
    let payload = { nome: form.nome, loja_id: form.loja_id, mes, ano, modo: form.modo };
    if (form.modo === 'grupo') {
      const grupos = GRUPOS_VENDA.map(g => ({ grupo: g.key, valor_meta: Number(form.grupos?.[g.key]?.valor_meta) || 0, valor_super: Number(form.grupos?.[g.key]?.valor_super) || 0 })).filter(g => g.valor_meta || g.valor_super);
      if (!grupos.length) { setMsg('Informe a meta de ao menos um grupo.'); return; }
      payload.grupos = grupos;
    } else if (form.modo === 'cadernos') {
      if (!(form.cadernos || []).length) { setMsg('Selecione ao menos um caderno de oferta.'); return; }
      if (!form.valor_meta) { setMsg('Informe a meta em unidades.'); return; }
      payload.cadernos = form.cadernos;
      payload.valor_meta = Number(form.valor_meta);
      payload.valor_super_meta = form.valor_super_meta ? Number(form.valor_super_meta) : undefined;
    } else {
      if (!form.valor_meta) { setMsg('Informe o valor da meta.'); return; }
      payload.valor_meta = Number(form.valor_meta);
      payload.valor_super_meta = form.valor_super_meta ? Number(form.valor_super_meta) : undefined;
    }
    try {
      const r = await API.post('/metas', payload);
      setMsg('✅ ' + r.data.mensagem);
      setForm({ nome: '', loja_id: '', valor_meta: '', valor_super_meta: '', modo: 'geral', escopo: 'uma', grupos: {}, lojasMeta: {}, cadernos: [] });
      carregar();
    } catch (e) { setMsg(e.response?.data?.erro || 'Erro ao lançar campanha.'); }
  }
  async function decidir(id, decisao) {
    let comentario = '';
    if (decisao === 'correcao') { comentario = window.prompt('Comentário da reanálise (o que precisa ajustar?):') || ''; if (!comentario) return; }
    await API.post(`/metas/${id}/aprovar`, { decisao, comentario }); carregar();
  }
  async function replicar(id) {
    const m = window.prompt('Replicar para qual mês? (1-12)', String(hoje.getMonth() + 1)); if (!m) return;
    const a = window.prompt('Qual ano?', String(hoje.getFullYear())); if (!a) return;
    await API.post(`/metas/${id}/replicar`, { mes: Number(m), ano: Number(a) }); setMsg('✅ Campanha replicada.'); carregar();
  }

  return (
    <div style={s.wrap}>
      <Banner emoji="🏆" titulo="Campanhas" cor="verde" sub="Campanhas de premiação — toda meta que paga é uma campanha (nome + período)" />

      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        <button onClick={() => setAba('equipe')} style={{ ...s.tab, ...(aba === 'equipe' ? s.tabAtiva : {}) }}>Premiação</button>
        <button onClick={() => setAba('campanhas')} style={{ ...s.tab, ...(aba === 'campanhas' ? s.tabAtiva : {}) }}>Gamificação</button>
        <button onClick={() => setAba('indicadores')} style={{ ...s.tab, ...(aba === 'indicadores' ? s.tabAtiva : {}) }}>Indicadores</button>
        <button onClick={() => setAba('vitaminas')} style={{ ...s.tab, ...(aba === 'vitaminas' ? s.tabAtiva : {}) }}>Premiação vitaminas</button>
      </div>

      {aba === 'indicadores' && <MetasIndicadores API={API} usuario={usuario} lojas={lojas} mes={mes} ano={ano} setMes={setMes} />}
      {aba === 'vitaminas' && <PremiacaoVitaminas API={API} />}

      {aba === 'equipe' && (() => {
        const equipeLiberada = liberarEquipe || !perfStatus.temPerfumista || perfStatus.todasLancadas;
        // A perfumista (Passo 1) só interessa ao rateio da EQUIPE. Mostra só quando a sub-aba Equipe
        // está ativa — ou quando ainda falta lançar a perfumista (pra não travar o fluxo). (Joe 2026-12-10)
        const mostrarPerfumista = !equipeLiberada || nivelEquipe === 'equipe';
        return (
          <>
            {mostrarPerfumista && <>
              <div style={{ background: '#FAF5FD', border: '1px solid #ECD9F5', borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>
                <div style={{ fontWeight: 800, color: '#8E44AD', fontSize: 14, marginBottom: 2 }}>💄 Passo 1 — a perfumista</div>
                <div style={{ fontSize: 11.5, color: '#8a6a9c' }}>Defina a regra e lance a meta das perfumistas aqui; depois rateie a meta da equipe logo abaixo. A venda dos grupos da perfumista é medida à parte e já fica reservada.</div>
              </div>
              <PerfumistaPainel API={API} usuario={usuario} lojas={lojas} mes={mes} ano={ano} setMes={setMes} setAno={setAno} onStatus={setPerfStatus} onLoja={setLojaEquipe} />
              <div style={{ borderTop: '2px dashed #e5e7eb', margin: '20px 0 14px' }} />
              <div style={{ fontWeight: 800, color: '#0E7C5A', fontSize: 14, marginBottom: 8 }}>🧑‍💼 Passo 2 — a meta da equipe</div>
            </>}
            {equipeLiberada ? (
              <MetasEquipe lojaInicial={lojaEquipe} onNivel={setNivelEquipe} />
            ) : (
              <div style={{ background: '#FFF8E6', border: '1px solid #F2D98A', borderRadius: 10, padding: '14px 16px' }}>
                <div style={{ fontWeight: 700, color: '#8a6d00', fontSize: 13, marginBottom: 6 }}>⏳ Lance a meta das perfumistas acima primeiro</div>
                <div style={{ fontSize: 11.5, color: '#9a7b1a', marginBottom: 10 }}>Assim o rateio da equipe já reserva a venda dos grupos delas. (Loja sem perfumista libera sozinha.)</div>
                <button onClick={() => setLiberarEquipe(true)} style={{ ...s.btn, background: '#8a6d00' }}>Liberar meta da equipe mesmo assim</button>
              </div>
            )}
          </>
        );
      })()}

      {aba === 'campanhas' && (<>
      <Competicoes API={API} usuario={usuario} lojas={lojas} ehLanca={ehLanca} />
      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: 'pointer', fontSize: 12, color: '#8a8f98', padding: '6px 2px' }}>▸ Campanha de meta (modelo antigo — meta de venda por loja/grupo/cadernos)</summary>
        <div style={{ marginTop: 8 }}>
      {ehLanca && (
        <div style={s.card}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Nova campanha</div>
          <input style={s.campo} placeholder='Nome da campanha (ex.: "Campanha Junho – Premiado") *' value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
            {[['uma', 'Uma loja'], ['todas', 'Várias lojas']].map(([v, l]) => (
              <button key={v} onClick={() => setForm({ ...form, escopo: v })}
                style={{ fontSize: 11, fontWeight: 600, padding: '5px 12px', borderRadius: 12, cursor: 'pointer', border: `1px solid ${form.escopo === v ? '#185FA5' : '#ddd'}`, background: form.escopo === v ? '#E6F1FB' : '#fff', color: form.escopo === v ? '#185FA5' : '#666' }}>
                {l}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <select style={s.campo} value={mes} onChange={e => setMes(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}
            </select>
            <input style={s.campo} type="number" value={ano} onChange={e => setAno(Number(e.target.value))} />
          </div>

          {form.escopo === 'todas' ? (
            <div style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 11, color: '#666' }}>Preencha a meta de cada loja (deixe em branco as que não entram). Super em branco = meta +5%.</div>
                <button type="button" onClick={sugerirTodas} disabled={sugerindo} style={{ fontSize: 11.5, fontWeight: 600, padding: '5px 11px', borderRadius: 8, border: '1px solid #185FA5', background: '#fff', color: '#185FA5', cursor: sugerindo ? 'default' : 'pointer', whiteSpace: 'nowrap' }}>
                  {sugerindo ? 'analisando o histórico…' : '📊 Sugerir metas pelo histórico'}
                </button>
              </div>
              <div style={{ display: 'flex', fontSize: 10, color: '#999', fontWeight: 600, padding: '0 4px 4px' }}>
                <span style={{ flex: 1 }}>Loja</span><span style={{ width: 110 }}>Meta (R$)</span><span style={{ width: 110 }}>Super (R$)</span>
              </div>
              {lojas.map(l => (
                <div key={l.id} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ flex: 1, fontSize: 12, color: '#333' }}>{l.nome}</span>
                  <input style={{ ...s.campo, marginBottom: 0, width: 104 }} type="number" placeholder="Meta" value={form.lojasMeta?.[l.id]?.valor_meta ?? ''} onChange={e => setForm({ ...form, lojasMeta: { ...form.lojasMeta, [l.id]: { ...form.lojasMeta?.[l.id], valor_meta: e.target.value } } })} />
                  <input style={{ ...s.campo, marginBottom: 0, width: 104 }} type="number" placeholder="Super" value={form.lojasMeta?.[l.id]?.valor_super_meta ?? ''} onChange={e => setForm({ ...form, lojasMeta: { ...form.lojasMeta, [l.id]: { ...form.lojasMeta?.[l.id], valor_super_meta: e.target.value } } })} />
                </div>
              ))}
            </div>
          ) : (<>
          <select style={s.campo} value={form.loja_id} onChange={e => setForm({ ...form, loja_id: e.target.value })}>
            <option value="">Loja *</option>
            {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>
          <AnaliseVendas API={API} lojaId={form.loja_id} mes={mes} ano={ano}
            onUsar={(meta, superM) => setForm(f => ({ ...f, modo: 'geral', valor_meta: String(meta), valor_super_meta: superM ? String(superM) : f.valor_super_meta }))}
            onUsarGrupos={(grupos) => setForm(f => ({ ...f, modo: 'grupo', grupos: Object.fromEntries(grupos.map(g => [g.grupo, { valor_meta: String(g.sugestao), valor_super: String(g.super) }])) }))} />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
            {[['geral', 'Meta geral'], ['grupo', 'Por grupo'], ['cadernos', 'Campanha por cadernos']].map(([mo, lbl]) => (
              <button key={mo} onClick={() => setForm({ ...form, modo: mo })}
                style={{ fontSize: 11, padding: '4px 12px', borderRadius: 12, cursor: 'pointer', border: `1px solid ${form.modo === mo ? '#111' : '#ddd'}`, background: form.modo === mo ? '#111' : '#fff', color: form.modo === mo ? '#fff' : '#666' }}>
                {lbl}
              </button>
            ))}
          </div>
          {form.modo === 'grupo' ? (
            <div style={{ marginBottom: 8 }}>
              {GRUPOS_VENDA.map(g => {
                const un = g.key === 'vitaminas'; // vitaminas é meta por UNIDADE
                return (
                  <div key={g.key} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 11, width: 130, color: '#444' }}>{g.label}{un ? ' 🔢' : ''}</span>
                    <input style={{ ...s.campo, marginBottom: 0 }} type="number" placeholder={un ? 'Meta (un)' : 'Meta (R$)'} value={form.grupos?.[g.key]?.valor_meta ?? ''} onChange={e => setForm({ ...form, grupos: { ...form.grupos, [g.key]: { ...form.grupos?.[g.key], valor_meta: e.target.value } } })} />
                    <input style={{ ...s.campo, marginBottom: 0 }} type="number" placeholder={un ? 'Super (un)' : 'Super (R$)'} value={form.grupos?.[g.key]?.valor_super ?? ''} onChange={e => setForm({ ...form, grupos: { ...form.grupos, [g.key]: { ...form.grupos?.[g.key], valor_super: e.target.value } } })} />
                  </div>
                );
              })}
            </div>
          ) : form.modo === 'cadernos' ? (
            <div style={{ marginBottom: 8, border: '1px solid #f0e2f0', background: '#fdf7fd', borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 11, color: '#7a2e7a', fontWeight: 600, marginBottom: 6 }}>Cadernos de oferta que entram na campanha (apuração em UNIDADES vendidas dos itens):</div>
              {cadernosDisp === null ? <div style={{ fontSize: 12, color: '#999' }}>carregando cadernos do ERP…</div>
                : !cadernosDisp.length ? <div style={{ fontSize: 12, color: '#999' }}>Nenhum caderno de oferta vigente no ERP.</div>
                : (
                  <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 8 }}>
                    {cadernosDisp.map(c => {
                      const sel = (form.cadernos || []).some(x => String(x.id) === String(c.id));
                      return (
                        <label key={c.id} style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '3px 6px', borderRadius: 6, background: sel ? '#f3e2f3' : 'transparent' }}>
                          <input type="checkbox" checked={sel} onChange={e => {
                            const cur = (form.cadernos || []).filter(x => String(x.id) !== String(c.id));
                            if (e.target.checked) cur.push({ id: c.id, nome: c.nome });
                            setForm({ ...form, cadernos: cur });
                          }} />
                          <span style={{ flex: 1 }}>{c.nome}</span>
                          <span style={{ fontSize: 10, color: '#999' }}>{c.ini}→{c.fim} · {c.itens} itens</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              <div style={{ fontSize: 10.5, color: '#888', marginBottom: 6 }}>A meta é em <b>unidades</b>: a loja (e cada vendedor, na aba Metas da equipe) precisa vender essa quantidade de itens dos cadernos marcados.</div>
              <input style={s.campo} type="number" placeholder="Meta da loja (unidades) *" value={form.valor_meta} onChange={e => setForm({ ...form, valor_meta: e.target.value })} />
              <input style={s.campo} type="number" placeholder="Super meta (unidades) — opcional, padrão +5%" value={form.valor_super_meta} onChange={e => setForm({ ...form, valor_super_meta: e.target.value })} />
            </div>
          ) : (
            <>
              <input style={s.campo} type="number" placeholder="Meta (R$) *" value={form.valor_meta} onChange={e => setForm({ ...form, valor_meta: e.target.value })} />
              <input style={s.campo} type="number" placeholder="Super meta (R$) — opcional, padrão +5%" value={form.valor_super_meta} onChange={e => setForm({ ...form, valor_super_meta: e.target.value })} />
            </>
          )}
          </>)}
          {msg && <div style={{ fontSize: 12, color: msg.startsWith('✅') ? '#3B6D11' : '#993C1D', marginBottom: 8 }}>{msg}</div>}
          <button style={s.btn} onClick={lancar}>{ehDiretor ? 'Lançar e liberar' : 'Lançar (vai p/ aprovação do Diretor)'}</button>
        </div>
      )}

      <div style={s.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Campanhas de {String(mes).padStart(2, '0')}/{ano} ({lista.length})</span>
          {!ehLanca && (
            <select style={{ ...s.campo, width: 'auto', marginBottom: 0 }} value={mes} onChange={e => setMes(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}
            </select>
          )}
        </div>
        {lista.length === 0 && <div style={{ fontSize: 12, color: '#999' }}>Nenhuma campanha neste período.</div>}
        {lista.map(m => {
          const ac = APROV_COR[m.status_aprovacao] || ['#f0f0f0', '#666'];
          const aprovada = m.status_aprovacao === 'aprovado' || m.status_aprovacao === 'auto';
          return (
            <div key={m.id} style={s.item}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{m.nome_campanha || 'Campanha'}{m.modo === 'cadernos' ? ' 📒' : ''}</div>
                  <div style={{ fontSize: 11, color: '#999' }}>{m.loja_nome} · {m.modo === 'cadernos'
                    ? `Meta ${Number(m.valor_meta).toLocaleString('pt-BR')} un · Super ${Number(m.valor_super_meta).toLocaleString('pt-BR')} un`
                    : `Meta R$ ${Number(m.valor_meta).toLocaleString('pt-BR')} · Super R$ ${Number(m.valor_super_meta).toLocaleString('pt-BR')}`}</div>
                  {m.comentario_diretor ? <div style={{ fontSize: 11, color: '#993C1D' }}>Diretor: {m.comentario_diretor}</div> : null}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 6, background: ac[0], color: ac[1], display: 'block', marginBottom: 4 }}>{APROV_LBL[m.status_aprovacao] || m.status_aprovacao}</span>
                  {aprovada && <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 6, background: m.status_aceite === 'aceito' ? '#EAF3DE' : '#E6F1FB', color: m.status_aceite === 'aceito' ? '#3B6D11' : '#185FA5' }}>{m.status_aceite === 'aceito' ? 'aceita ✓' : 'aguarda aceite'}</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                {ehDiretor && m.status_aprovacao === 'pendente' && (
                  <>
                    <button style={s.btnMini} onClick={() => decidir(m.id, 'aprovado')}>Aprovar</button>
                    <button style={{ ...s.btnMini, ...s.btnMiniBad }} onClick={() => decidir(m.id, 'correcao')}>Reanalisar</button>
                  </>
                )}
                {aprovada && m.status_aceite !== 'aceito' && (
                  <button style={{ ...s.btnMini, ...s.btnMiniOk }} onClick={() => setAceiteAlvo(m)}>Aceitar participação</button>
                )}
                {ehLanca && aprovada && <button style={s.btnMini} onClick={() => replicar(m.id)}>Replicar p/ outro mês</button>}
              </div>
            </div>
          );
        })}
      </div>

      <div style={s.info}>
        💡 Toda premiação é uma <strong>campanha</strong> com nome e período (enquadramento legal). Quem lança é
        <strong> Supervisor ou Direção</strong>. O Diretor <strong>aprova</strong> ou pede <strong>reanálise</strong>.
        O responsável só passa a <strong>acompanhar depois de aceitar</strong> — e o aceite registra IP, selfie e gera o
        <strong> termo</strong> (prova de ciência de que é campanha, não comissão).
      </div>
        </div>
      </details>
      </>)}

      {aceiteAlvo && <ModalAceite API={API} usuario={usuario} meta={aceiteAlvo} onFechar={() => setAceiteAlvo(null)} onAceito={() => { setAceiteAlvo(null); carregar(); }} />}
    </div>
  );
}

export function ModalAceite({ API, usuario, meta, onFechar, onAceito }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [selfie, setSelfie] = useState(null);
  const [concordo, setConcordo] = useState(false);
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState(null);
  const [camOk, setCamOk] = useState(false);

  const declaracao = `Declaro estar ciente de que "${meta.nome_campanha || 'esta campanha'}" é uma CAMPANHA DE PREMIAÇÃO de caráter eventual e por tempo determinado (período ${String(meta.mes).padStart(2, '0')}/${meta.ano}), que NÃO constitui comissão, salário ou verba de natureza salarial. Aceito participar voluntariamente.`;

  useEffect(() => {
    let ativo = true;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user' } })
      .then(stream => { if (!ativo) { stream.getTracks().forEach(t => t.stop()); return; } streamRef.current = stream; if (videoRef.current) videoRef.current.srcObject = stream; setCamOk(true); })
      .catch(() => setErro('Não consegui acessar a câmera. Você pode aceitar sem a selfie, mas o ideal é permitir a câmera.'));
    return () => { ativo = false; streamRef.current?.getTracks().forEach(t => t.stop()); };
  }, []);

  function tirarSelfie() {
    const v = videoRef.current; if (!v) return;
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    c.getContext('2d').drawImage(v, 0, 0, 320, 240);
    setSelfie(c.toDataURL('image/jpeg', 0.6));
  }

  async function confirmar() {
    setErro('');
    if (!concordo) { setErro('Marque que leu e concorda com o termo.'); return; }
    try {
      const r = await API.post(`/metas/${meta.id}/aceitar`, { selfie, user_agent: navigator.userAgent });
      streamRef.current?.getTracks().forEach(t => t.stop());
      setResultado({ ...r.data, selfie });
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao registrar aceite.'); }
  }

  return (
    <div style={s.overlay} onClick={onFechar}>
      <div style={s.modal} onClick={e => e.stopPropagation()}>
        {!resultado ? (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>Aceitar participação</div>
            <div style={{ fontSize: 12, color: '#444', background: '#f4f4f4', padding: 10, borderRadius: 8, marginBottom: 10, lineHeight: 1.5 }}>{declaracao}</div>

            <div style={{ textAlign: 'center', marginBottom: 8 }}>
              {selfie ? <img src={selfie} alt="selfie" style={{ width: 200, borderRadius: 8 }} />
                : <video ref={videoRef} autoPlay playsInline muted style={{ width: 200, borderRadius: 8, background: '#000' }} />}
            </div>
            {camOk && !selfie && <button style={s.btnMini} onClick={tirarSelfie}>📸 Tirar selfie</button>}
            {selfie && <button style={s.btnMini} onClick={() => setSelfie(null)}>↺ Refazer selfie</button>}

            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '12px 0', fontSize: 12 }}>
              <input type="checkbox" checked={concordo} onChange={e => setConcordo(e.target.checked)} />
              Li e concordo: entendo que é uma campanha de premiação (não comissão) e aceito participar.
            </label>
            {erro && <div style={{ fontSize: 12, color: '#993C1D', marginBottom: 8 }}>{erro}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={{ ...s.btn, opacity: concordo ? 1 : 0.5 }} onClick={confirmar} disabled={!concordo}>Confirmar aceite</button>
              <button style={s.btnSec} onClick={onFechar}>Cancelar</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#3B6D11', marginBottom: 8 }}>✅ Aceite registrado!</div>
            <div style={{ fontSize: 12, color: '#444', lineHeight: 1.7, marginBottom: 12 }}>
              <strong>Campanha:</strong> {meta.nome_campanha}<br />
              <strong>Data:</strong> {new Date(resultado.aceito_em).toLocaleString('pt-BR')}<br />
              <strong>IP:</strong> {resultado.ip || '—'}<br />
              {selfie && <img src={selfie} alt="selfie" style={{ width: 120, borderRadius: 8, marginTop: 6 }} />}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={s.btn} onClick={onAceito}>Fechar</button>
            </div>
            <div style={{ fontSize: 11, color: '#999', marginTop: 8 }}>✓ Assinado. O termo fica registrado no seu cadastro.</div>
          </>
        )}
      </div>
    </div>
  );
}

// 📈 Análise de vendas + sugestão de meta (loja). Puxa histórico do ERP.
function AnaliseVendas({ API, lojaId, mes, ano, onUsar, onUsarGrupos }) {
  const [aberto, setAberto] = useState(true);
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [periodo, setPeriodo] = useState(null);
  const [incMeta, setIncMeta] = useState(5);   // % acrescido à média p/ a META
  const [incSuper, setIncSuper] = useState(10); // % acrescido à média p/ a SUPER
  const carregar = useCallback(() => {
    if (!lojaId) return;
    setD(null); setErro('');
    API.get('/metas/analise-vendas', { params: { loja_id: lojaId, mes, ano } })
      .then(r => setD(r.data)).catch(() => setErro('Não foi possível analisar (ERP indisponível).'));
  }, [API, lojaId, mes, ano]);
  useEffect(() => { if (aberto) carregar(); }, [aberto, carregar]);

  async function calcPeriodo() {
    if (!de || !ate) return;
    const r = await API.get('/metas/analise-vendas', { params: { loja_id: lojaId, mes, ano, de, ate } });
    setPeriodo(r.data.periodo);
  }
  const brl = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR');
  const nomeMes = m => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][m - 1];
  if (!lojaId) return null;
  const serie = d?.serie || [];
  const maxV = Math.max(1, ...serie.map(s => s.total));

  return (
    <div style={{ border: '1px solid #E6F1FB', background: '#F7FBFF', borderRadius: 10, padding: 10, marginBottom: 8 }}>
      <button type="button" onClick={() => setAberto(a => !a)}
        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#185FA5', padding: 0 }}>
        📈 Análise de vendas e sugestão de meta {aberto ? '▲' : '▼'}
      </button>
      {aberto && (
        <div style={{ marginTop: 8 }}>
          {erro && <div style={{ fontSize: 12, color: '#993C1D' }}>{erro}</div>}
          {!d && !erro && <div style={{ fontSize: 12, color: '#999' }}>Analisando o histórico do ERP…</div>}
          {d && (<>
            {/* Histórico mensal (barras) */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 90, marginBottom: 6 }}>
              {serie.slice(-12).map(s => (
                <div key={`${s.ano}-${s.mes}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }} title={brl(s.total)}>
                  <div style={{ width: '80%', background: '#3E7BB6', borderRadius: '3px 3px 0 0', height: `${Math.round((s.total / maxV) * 70)}px` }} />
                  <div style={{ fontSize: 8, color: '#888', marginTop: 2 }}>{nomeMes(s.mes)}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11, color: '#555', marginBottom: 8, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span>Média 3m: <strong>{brl(d.media3)}</strong></span>
              <span>Mês anterior: <strong>{brl(d.mes_passado)}</strong></span>
              <span>Tendência: <strong>{d.crescimento_mensal}%/mês</strong></span>
              {d.mes_alvo_parcial ? <span>{String(mes).padStart(2, '0')}/{ano} até agora: <strong>{brl(d.mes_alvo_parcial)}</strong></span> : null}
            </div>

            {/* Média do histórico + acréscimo editável (meta e super). Joe: média +5% meta / +10% super. */}
            {d.media3 > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: '#EAF3E0', border: '1px solid #CBE0B4', borderRadius: 8, padding: '7px 10px', marginBottom: 8 }}>
                <span style={{ fontSize: 11, color: '#3B6D11', fontWeight: 600 }}>Média do histórico + acréscimo:</span>
                <label style={{ fontSize: 11, color: '#444', display: 'flex', alignItems: 'center', gap: 3 }}>
                  meta +<input type="number" value={incMeta} onChange={e => setIncMeta(Number(e.target.value))} style={{ width: 46, padding: '2px 4px', fontSize: 11, border: '1px solid #bbb', borderRadius: 4 }} />%
                </label>
                <label style={{ fontSize: 11, color: '#444', display: 'flex', alignItems: 'center', gap: 3 }}>
                  super +<input type="number" value={incSuper} onChange={e => setIncSuper(Number(e.target.value))} style={{ width: 46, padding: '2px 4px', fontSize: 11, border: '1px solid #bbb', borderRadius: 4 }} />%
                </label>
                {(() => {
                  const m = Math.round((d.media3 * (1 + (incMeta || 0) / 100)) / 1000) * 1000;
                  const sp = Math.round((d.media3 * (1 + (incSuper || 0) / 100)) / 1000) * 1000;
                  return (
                    <button type="button" onClick={() => onUsar(m, sp)}
                      style={{ fontSize: 11.5, fontWeight: 700, padding: '5px 11px', borderRadius: 8, cursor: 'pointer', border: '1px solid #3B6D11', background: '#3B6D11', color: '#fff', marginLeft: 'auto' }}>
                      Usar {brl(m)} <span style={{ fontWeight: 400 }}>/ super {brl(sp)}</span>
                    </button>
                  );
                })()}
              </div>
            )}

            {/* Sugestões (meta + super) */}
            <div style={{ fontSize: 11, fontWeight: 600, color: '#444', marginBottom: 4 }}>Sugestões de meta — clique para preencher meta + super (a super é o alvo de esforço maior):</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {d.recomendada && (
                <button type="button" onClick={() => onUsar(d.recomendada.valor, d.recomendada.super)}
                  style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', border: '1px solid #3B6D11', background: '#EAF3E0', color: '#3B6D11', fontWeight: 700, textAlign: 'left' }}>
                  ⭐ Recomendada: {brl(d.recomendada.valor)}<br /><span style={{ fontSize: 10, fontWeight: 400 }}>super {brl(d.recomendada.super)}</span>
                </button>
              )}
              {d.sugestoes.map(sg => (
                <button key={sg.chave} type="button" onClick={() => onUsar(sg.valor, sg.super)}
                  style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', border: '1px solid #ccd', background: '#fff', color: '#333', textAlign: 'left' }}
                  title={`${sg.label} · super ${brl(sg.super)}`}>
                  {sg.label}: <strong>{brl(sg.valor)}</strong><br /><span style={{ fontSize: 10, color: '#999' }}>super {brl(sg.super)}</span>
                </button>
              ))}
            </div>

            {/* Sugestão por grupo de produto */}
            {d.por_grupo && d.por_grupo.length > 0 && (
              <div style={{ borderTop: '1px dashed #cddbe8', paddingTop: 8, marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#444' }}>Sugestão por grupo (média dos últimos 3 meses):</span>
                  <button type="button" onClick={() => onUsarGrupos(d.por_grupo)}
                    style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, cursor: 'pointer', border: '1px solid #185FA5', background: '#fff', color: '#185FA5', fontWeight: 600 }}>
                    Usar metas por grupo →
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {d.por_grupo.map(g => {
                    const fmt = g.unidade ? (v => Number(v || 0).toLocaleString('pt-BR') + ' un') : brl;
                    return (
                      <span key={g.grupo} style={{ fontSize: 11, background: '#fff', border: '1px solid #e5e5e5', borderRadius: 6, padding: '4px 8px' }}>
                        {g.label}: <strong>{fmt(g.sugestao)}</strong> <span style={{ color: '#999' }}>· super {fmt(g.super)}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Análise por período livre */}
            <div style={{ borderTop: '1px dashed #cddbe8', paddingTop: 8, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: '#666' }}>Vendas entre</span>
              <input type="date" value={de} onChange={e => setDe(e.target.value)} style={{ fontSize: 12, padding: 4, border: '1px solid #ddd', borderRadius: 6 }} />
              <span style={{ fontSize: 11, color: '#666' }}>e</span>
              <input type="date" value={ate} onChange={e => setAte(e.target.value)} style={{ fontSize: 12, padding: 4, border: '1px solid #ddd', borderRadius: 6 }} />
              <button type="button" onClick={calcPeriodo} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, cursor: 'pointer', border: '1px solid #185FA5', background: '#fff', color: '#185FA5' }}>Calcular</button>
              {periodo && <span style={{ fontSize: 12, color: '#111' }}>= <strong>{brl(periodo.total)}</strong>{periodo.clientes ? ` · ${periodo.clientes.toLocaleString('pt-BR')} clientes` : ''}</span>}
            </div>
          </>)}
        </div>
      )}
    </div>
  );
}

// Cadastro das faixas de premiação de VITAMINAS (R$/unidade por faixa de quantidade).
function PremiacaoVitaminas({ API }) {
  const [faixas, setFaixas] = useState([]);
  const [msg, setMsg] = useState('');
  const carregar = useCallback(() => { API.get('/regras/vitaminas').then(r => setFaixas(r.data.faixas || [])); }, [API]);
  useEffect(() => { carregar(); }, [carregar]);

  const set = (i, campo, v) => setFaixas(fs => fs.map((f, j) => j === i ? { ...f, [campo]: v } : f));
  const add = () => setFaixas(fs => [...fs, { min_un: '', valor: '' }]);
  const rem = i => setFaixas(fs => fs.filter((_, j) => j !== i));
  async function salvar() {
    const lista = faixas.map(f => ({ min_un: parseInt(f.min_un, 10) || 0, valor: Number(f.valor) || 0 }));
    const r = await API.post('/regras/vitaminas', { faixas: lista });
    setFaixas(r.data.faixas || []); setMsg('✅ Faixas salvas.'); setTimeout(() => setMsg(''), 3000);
  }
  const fmtFaixa = (f, i, arr) => {
    const min = parseInt(f.min_un, 10) || 0;
    const prox = arr[i + 1] ? (parseInt(arr[i + 1].min_un, 10) || 0) : null;
    if (min === 0) return prox ? `Até ${prox - 1} un` : 'Qualquer quantidade';
    return prox ? `De ${min} a ${prox - 1} un` : `Acima de ${min} un (${min}+)`;
  };
  const ordenadas = [...faixas].sort((a, b) => (parseInt(a.min_un, 10) || 0) - (parseInt(b.min_un, 10) || 0));

  return (
    <div style={s.card}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>💊 Premiação de vitaminas por faixa</div>
      <div style={{ fontSize: 11, color: '#999', marginBottom: 12 }}>Defina o R$ <strong>por unidade</strong> vendida conforme a quantidade de vitaminas no mês. "A partir de" = vale daquela quantidade até a próxima faixa.</div>
      <div style={{ display: 'flex', fontSize: 10, color: '#999', fontWeight: 600, padding: '0 4px 6px' }}>
        <span style={{ width: 150 }}>A partir de (un)</span><span style={{ width: 130 }}>R$ / unidade</span><span style={{ flex: 1 }}>Faixa</span>
      </div>
      {ordenadas.map((f, i, arr) => (
        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <input type="number" style={{ ...s.campo, marginBottom: 0, width: 140 }} value={f.min_un} onChange={e => set(faixas.indexOf(f), 'min_un', e.target.value)} placeholder="ex.: 10" />
          <input type="number" step="0.01" style={{ ...s.campo, marginBottom: 0, width: 120 }} value={f.valor} onChange={e => set(faixas.indexOf(f), 'valor', e.target.value)} placeholder="ex.: 5,00" />
          <span style={{ flex: 1, fontSize: 12, color: '#555' }}>{fmtFaixa(f, i, arr)} → <strong>R$ {(Number(f.valor) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/un</strong></span>
          <button onClick={() => rem(faixas.indexOf(f))} style={{ border: 'none', background: 'none', color: '#993C1D', cursor: 'pointer', fontSize: 16 }} title="Remover">✕</button>
        </div>
      ))}
      <button onClick={add} style={{ ...s.btnMini, marginTop: 6 }}>+ adicionar faixa</button>
      <div style={{ marginTop: 12 }}>
        <button style={s.btn} onClick={salvar}>Salvar faixas</button>
        {msg && <span style={{ marginLeft: 10, fontSize: 12, color: '#3B6D11' }}>{msg}</span>}
      </div>
      <div style={{ ...s.info, marginTop: 12 }}>💡 A premiação de vitaminas é <strong>R$ por unidade</strong>: se o vendedor fez 35 unidades e a faixa "30+" paga R$7/un, ele ganha 35 × R$7 = R$245. As unidades vêm automáticas do ERP.</div>
    </div>
  );
}

// Seletor dos cadernos de oferta que alimentam o indicador "Campanhas".
function CadernosCampanha({ API }) {
  const [lista, setLista] = useState([]);
  const [sel, setSel] = useState({}); // caderno_id -> nome
  const [autoIds, setAutoIds] = useState(() => new Set()); // cadernos incluídos automaticamente (do mês)
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [periodo, setPeriodo] = useState('mes'); // 'mes' (vigência no mês atual) | 'outro'
  const [msg, setMsg] = useState('');
  useEffect(() => {
    API.get('/vendas/campanha-cadernos').then(r => { const s = {}, a = new Set(); (r.data.selecionados || []).forEach(c => { s[c.caderno_id] = c.nome; if (c.auto) a.add(String(c.caderno_id)); }); setSel(s); setAutoIds(a); });
  }, [API]);
  // Referência: mês atual. Um caderno é "deste mês" se a vigência [ini,fim] cruza o mês (datas ISO → compara string).
  const _h = new Date(), _mesRef = `${_h.getFullYear()}-${String(_h.getMonth() + 1).padStart(2, '0')}`;
  const noMes = c => (c.ini || '') <= `${_mesRef}-31` && (c.fim || '9999') >= `${_mesRef}-01`;
  function abrir() {
    setAberto(a => !a);
    if (!lista.length) API.get('/vendas/cadernos-oferta').then(r => setLista(r.data.cadernos || []));
  }
  function toggle(c) { setSel(s => { const n = { ...s }; if (n[c.id]) delete n[c.id]; else n[c.id] = c.nome; return n; }); }
  async function salvar() {
    const cadernos = Object.entries(sel).map(([id, nome]) => ({ id, nome }));
    await API.post('/vendas/campanha-cadernos', { cadernos });
    setMsg(`✅ ${cadernos.length} caderno(s) salvos.`); setTimeout(() => setMsg(''), 3000);
  }
  const selCount = Object.keys(sel).length;
  const filtrados = lista.filter(c => {
    if (!(c.nome || '').toLowerCase().includes(busca.toLowerCase())) return false;
    if (sel[c.id]) return true; // já selecionado: sempre visível (pra poder desmarcar)
    return periodo === 'mes' ? noMes(c) : !noMes(c);
  });
  return (
    <div style={{ ...s.card, borderLeft: '3px solid #185FA5' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>📕 Cadernos de oferta do indicador “Campanhas”</div>
          <div style={{ fontSize: 11, color: '#999' }}>O realizado de Campanhas por vendedor = <strong>unidades vendidas dos itens destes cadernos</strong> (automático do ERP). {selCount} selecionado(s). <span style={{ color: '#185FA5' }}>✨ Os cadernos criados no mês entram sozinhos — desmarque e salve pra tirar (não voltam).</span></div>
        </div>
        <button style={s.btnMini} onClick={abrir}>{aberto ? 'Fechar' : 'Selecionar cadernos'}</button>
      </div>
      {selCount > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {Object.entries(sel).map(([id, nome]) => <span key={id} title={autoIds.has(String(id)) ? 'Incluído automaticamente (caderno do mês)' : ''} style={{ fontSize: 11, background: '#EAF3DE', border: '1px solid #CFE3B8', borderRadius: 6, padding: '3px 8px', color: '#3B6D11' }}>{autoIds.has(String(id)) ? '✨ ' : ''}{nome || id}</span>)}
        </div>
      )}
      {aberto && (
        <div style={{ marginTop: 10, borderTop: '1px solid #eee', paddingTop: 10 }}>
          <input style={s.campo} placeholder="Buscar caderno pelo nome…" value={busca} onChange={e => setBusca(e.target.value)} />
          <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
            {[['mes', '📅 Deste mês'], ['outro', '🗓️ Outro período']].map(([k, lbl]) => (
              <button key={k} onClick={() => setPeriodo(k)} style={{
                fontSize: 11.5, fontWeight: 600, padding: '5px 11px', borderRadius: 8, cursor: 'pointer',
                border: '1px solid ' + (periodo === k ? '#185FA5' : '#dfe3ea'),
                background: periodo === k ? '#EAF2FB' : '#fff', color: periodo === k ? '#185FA5' : '#64748b',
              }}>{lbl}</button>
            ))}
          </div>
          <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid #eee', borderRadius: 8 }}>
            {lista.length === 0 && <div style={{ fontSize: 12, color: '#999', padding: 10 }}>Carregando cadernos do ERP…</div>}
            {filtrados.map(c => (
              <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderBottom: '1px solid #f5f5f5', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!sel[c.id]} onChange={() => toggle(c)} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{c.nome}</div>
                  <div style={{ fontSize: 10, color: '#999' }}>{c.ini} a {c.fim} · {c.itens} itens</div>
                </div>
              </label>
            ))}
          </div>
          <button style={{ ...s.btn, marginTop: 10 }} onClick={salvar}>Salvar cadernos</button>
          {msg && <span style={{ marginLeft: 10, fontSize: 12, color: '#3B6D11' }}>{msg}</span>}
        </div>
      )}
    </div>
  );
}

function MetasIndicadores({ API, usuario, lojas, mes, ano, setMes }) {
  const ehGestao = ['Supervisor', 'Gestor Geral', 'Diretor Geral'].includes(usuario.funcao);
  const [lojaId, setLojaId] = useState(usuario.loja_id || '');
  const [inds, setInds] = useState([]);
  const [edits, setEdits] = useState({});
  const [msg, setMsg] = useState('');
  const [temFp, setTemFp] = useState(true);

  useEffect(() => { if (ehGestao && !lojaId && lojas.length) setLojaId(lojas[0].id); }, [ehGestao, lojas, lojaId]);
  const carregar = useCallback(() => {
    if (!lojaId) return;
    API.get('/vendas/indicador-metas', { params: { loja_id: lojaId, mes, ano } }).then(r => {
      setInds(r.data.indicadores || []);
      const e = {}; (r.data.indicadores || []).forEach(i => { e[i.indicador] = { meta_loja: i.meta_loja ?? '', meta_colaborador: i.meta_colaborador ?? '', unidade: i.unidade || 'percentual' }; });
      setEdits(e);
    });
    API.get('/vendas/loja-config', { params: { loja_id: lojaId } }).then(r => setTemFp(!!r.data.tem_farmacia_popular));
  }, [API, lojaId, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  async function toggleFp(v) { setTemFp(v); await API.post('/vendas/loja-config', { loja_id: lojaId, tem_farmacia_popular: v }); setMsg('✅ Farmácia Popular da loja atualizada — o PBM já reflete.'); }

  async function salvar(ind) {
    const ed = edits[ind] || {};
    await API.post('/vendas/indicador-metas', { loja_id: lojaId, mes, ano, indicador: ind, unidade: ed.unidade, meta_loja: ed.meta_loja === '' ? undefined : ed.meta_loja, meta_colaborador: ed.meta_colaborador === '' ? undefined : ed.meta_colaborador });
    setMsg('✅ Meta do indicador salva.'); carregar();
  }
  async function salvarTodas() {
    for (const i of inds) {
      const ed = edits[i.indicador] || {};
      if (ed.meta_loja === '' && ed.meta_colaborador === '') continue;
      await API.post('/vendas/indicador-metas', { loja_id: lojaId, mes, ano, indicador: i.indicador, unidade: ed.unidade, meta_loja: ed.meta_loja === '' ? undefined : ed.meta_loja, meta_colaborador: ed.meta_colaborador === '' ? undefined : ed.meta_colaborador });
    }
    setMsg('✅ Metas dos indicadores salvas.'); carregar();
  }
  // Repetir as metas de indicadores da loja atual para TODAS as outras lojas (padrão, ajustável depois).
  async function repetirTodasLojas() {
    const outras = (lojas || []).filter(l => l.id !== lojaId);
    if (!outras.length) { setMsg('Só há uma loja — nada a repetir.'); return; }
    const temAlgo = inds.some(i => { const ed = edits[i.indicador] || {}; return ed.meta_loja !== '' || ed.meta_colaborador !== ''; });
    if (!temAlgo) { setMsg('Preencha ao menos uma meta antes de repetir.'); return; }
    if (!window.confirm(`Repetir estas metas de indicadores para as outras ${outras.length} loja(s) em ${String(mes).padStart(2, '0')}/${ano}? Isso sobrescreve as metas de indicadores dessas lojas (você pode ajustar cada uma depois).`)) return;
    setMsg('⏳ Aplicando às demais lojas…');
    for (const l of outras) {
      for (const i of inds) {
        const ed = edits[i.indicador] || {};
        if (ed.meta_loja === '' && ed.meta_colaborador === '') continue;
        await API.post('/vendas/indicador-metas', { loja_id: l.id, mes, ano, indicador: i.indicador, unidade: ed.unidade, meta_loja: ed.meta_loja === '' ? undefined : ed.meta_loja, meta_colaborador: ed.meta_colaborador === '' ? undefined : ed.meta_colaborador });
      }
    }
    setMsg(`✅ Metas repetidas para ${outras.length} loja(s).`);
  }
  function set(ind, campo, v) { setEdits({ ...edits, [ind]: { ...edits[ind], [campo]: v } }); }

  return (
    <>
      <div style={s.card}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {ehGestao && (
            <select style={{ ...s.campo, width: 'auto', marginBottom: 0 }} value={lojaId} onChange={e => setLojaId(e.target.value)}>
              {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          )}
          <select style={{ ...s.campo, width: 'auto', marginBottom: 0 }} value={mes} onChange={e => setMes(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#444', cursor: 'pointer', marginLeft: 'auto' }} title="Se a loja não tem Farmácia Popular, os itens de Farmácia Popular não entram no cálculo do PBM.">
            <input type="checkbox" checked={temFp} onChange={e => toggleFp(e.target.checked)} /> Loja tem Farmácia Popular
          </label>
        </div>
      </div>

      <CadernosCampanha API={API} />

      <div style={s.card}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>Metas dos indicadores comerciais</div>
        <div style={{ fontSize: 11, color: '#999', marginBottom: 10 }}>Defina a meta da loja e a meta de cada colaborador (igual para todos). A unidade pode ser % , unidade ou R$. Ao lançar o realizado em Vendas, o sistema avalia automaticamente (realizado ÷ meta do colaborador).</div>
        {inds.length === 0 && <div style={{ fontSize: 12, color: '#999' }}>Nenhum indicador comercial ativo.</div>}
        {inds.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: '#666' }}>
                  <th style={{ padding: '6px 8px' }}>Indicador</th>
                  <th style={{ padding: '6px 8px' }}>Unidade</th>
                  <th style={{ padding: '6px 8px', textAlign: 'right' }}>Meta da loja</th>
                  <th style={{ padding: '6px 8px', textAlign: 'right' }}>Meta do colaborador</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {inds.map(i => {
                  const ed = edits[i.indicador] || {};
                  return (
                    <tr key={i.indicador} style={{ borderTop: '1px solid #f0f0f0' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 600 }}>{i.label} <span style={{ fontSize: 10, color: '#aaa', fontWeight: 400 }}>· peso {i.peso}</span></td>
                      <td style={{ padding: '4px 8px' }}>
                        <select style={{ fontSize: 11, padding: '4px 6px', border: '1px solid #ddd', borderRadius: 6 }} value={ed.unidade || 'percentual'} onChange={e => set(i.indicador, 'unidade', e.target.value)}>
                          <option value="percentual">%</option>
                          <option value="unidade">Unidade</option>
                          <option value="reais">R$</option>
                        </select>
                      </td>
                      <td style={{ padding: '4px 8px', textAlign: 'right' }}><input style={{ ...s.campo, marginBottom: 0, width: 100 }} type="number" placeholder="—" value={ed.meta_loja ?? ''} onChange={e => set(i.indicador, 'meta_loja', e.target.value)} /></td>
                      <td style={{ padding: '4px 8px', textAlign: 'right' }}><input style={{ ...s.campo, marginBottom: 0, width: 100 }} type="number" placeholder="—" value={ed.meta_colaborador ?? ''} onChange={e => set(i.indicador, 'meta_colaborador', e.target.value)} /></td>
                      <td style={{ padding: '4px 8px' }}><button style={s.btnMini} onClick={() => salvar(i.indicador)}>Salvar</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {inds.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button style={s.btn} onClick={salvarTodas}>Salvar todas</button>
          {ehGestao && (lojas || []).length > 1 && <button style={{ ...s.btn, background: '#fff', color: '#3B6D11', border: '1px solid #3B6D11' }} onClick={repetirTodasLojas} title="Aplica estas metas de indicadores a todas as outras lojas (você pode ajustar cada uma depois)">🏬 Repetir para as demais lojas</button>}
        </div>}
        {msg && <div style={{ fontSize: 12, color: msg.startsWith('✅') ? '#3B6D11' : '#993C1D', marginTop: 8 }}>{msg}</div>}
      </div>
    </>
  );
}

function EquipeMetas({ API, usuario, lojas, mes, ano, setMes, setAno }) {
  const ehGestao = ['Supervisor', 'Gestor Geral', 'Diretor Geral'].includes(usuario.funcao);
  const [lojaId, setLojaId] = useState(usuario.loja_id || '');
  const [dados, setDados] = useState({ equipe: [], roster: [], loja_meta: null, loja_super: null, pct: 0, atingiram: 0, total_com_meta: 0, positiva_gerente: false });
  const [lista, setLista] = useState([]);
  const [edits, setEdits] = useState({});
  const [incluirId, setIncluirId] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => { if (ehGestao && !lojaId && lojas.length) setLojaId(lojas[0].id); }, [ehGestao, lojas, lojaId]);

  const carregar = useCallback(() => {
    if (!lojaId) return;
    API.get('/metas/equipe', { params: { loja_id: lojaId, mes, ano } }).then(r => {
      setDados(r.data);
      setLista(r.data.equipe || []);
      const e = {}; (r.data.equipe || []).forEach(v => {
        const gmap = {}; (v.grupos || []).forEach(g => { gmap[g.grupo] = { valor_meta: g.valor_meta ?? '', valor_super: g.valor_super ?? '' }; });
        e[v.colaborador_id] = { modo: v.modo || 'geral', valor_meta: v.valor_meta ?? '', valor_super_meta: v.valor_super_meta ?? '', grupos: gmap, grupos_sel: v.grupos_sel ? v.grupos_sel.split(',') : [] };
      });
      setEdits(e);
    });
  }, [API, lojaId, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);

  function payloadMeta(colaborador_id) {
    const ed = edits[colaborador_id] || {};
    if (ed.modo === 'grupo') {
      const grupos = (dados.grupos_disponiveis || []).map(g => ({ grupo: g.key, valor_meta: Number(ed.grupos?.[g.key]?.valor_meta) || 0, valor_super: Number(ed.grupos?.[g.key]?.valor_super) || 0 })).filter(g => g.valor_meta || g.valor_super);
      if (!grupos.length) return null;
      return { colaborador_id, mes, ano, modo: 'grupo', grupos };
    }
    if (ed.modo === 'perfumista') {
      const grupos_sel = ed.grupos_sel || [];
      if (!grupos_sel.length || !ed.valor_meta) return null;
      return { colaborador_id, mes, ano, modo: 'perfumista', grupos_sel, valor_meta: Number(ed.valor_meta), valor_super_meta: ed.valor_super_meta ? Number(ed.valor_super_meta) : undefined };
    }
    if (ed.modo === 'cadernos') {
      if (!ed.valor_meta) return null; // cadernos herdados da campanha da loja (vínculo no servidor)
      return { colaborador_id, mes, ano, modo: 'cadernos', valor_meta: Number(ed.valor_meta), valor_super_meta: ed.valor_super_meta ? Number(ed.valor_super_meta) : undefined };
    }
    if (!ed.valor_meta) return null;
    return { colaborador_id, mes, ano, modo: 'geral', valor_meta: Number(ed.valor_meta), valor_super_meta: ed.valor_super_meta ? Number(ed.valor_super_meta) : undefined };
  }
  async function salvar(colaborador_id) {
    const p = payloadMeta(colaborador_id);
    if (!p) { setMsg('Informe a meta (geral ou de ao menos um grupo).'); return; }
    await API.post('/metas/colaborador', p);
    setMsg('✅ Meta salva.'); carregar();
  }
  async function salvarTodos() {
    const payloads = lista.map(v => payloadMeta(v.colaborador_id)).filter(Boolean);
    if (!payloads.length) { setMsg('Nenhuma meta preenchida para salvar.'); return; }
    for (const p of payloads) await API.post('/metas/colaborador', p);
    setMsg(`✅ ${payloads.length} meta(s) salva(s).`); carregar();
  }
  async function copiarAnterior() {
    const deMes = mes === 1 ? 12 : mes - 1, deAno = mes === 1 ? ano - 1 : ano;
    await API.post('/metas/replicar-equipe', { loja_id: lojaId, de_mes: deMes, de_ano: deAno, mes, ano });
    setMsg(`✅ Copiado de ${String(deMes).padStart(2, '0')}/${deAno}.`); carregar();
  }
  // perfumista = tem meta própria nos grupos dela; fica FORA do rateio geral (a venda dos grupos
  // dela já conta na meta dela). Senão, a fatia dos grupos dela contaria 2x (nela + nos demais).
  const ehPerf = v => (edits[v.colaborador_id]?.modo || v.modo) === 'perfumista';
  function dividir() {
    if (!lista.length) { setMsg('Inclua pessoas primeiro.'); return; }
    const metaL = Number(dados.loja_meta) || 0, superL = Number(dados.loja_super) || 0;
    if (!metaL) { setMsg('Esta loja não tem meta cadastrada no período (lance na aba Campanhas).'); return; }
    // Fixa as perfumistas na meta já lançada e tira esse valor do bolo antes de ratear.
    const perfs = lista.filter(ehPerf);
    const demais = lista.filter(v => !ehPerf(v));
    if (!demais.length) { setMsg('Só há perfumista(s) na lista — a meta delas já está lançada, nada a ratear entre os demais.'); return; }
    const somaPerfMeta = perfs.reduce((s, v) => s + (Number(edits[v.colaborador_id]?.valor_meta) || 0), 0);
    const somaPerfSuper = perfs.reduce((s, v) => s + (Number(edits[v.colaborador_id]?.valor_super_meta) || 0), 0);
    const restMeta = Math.max(0, metaL - somaPerfMeta);
    const restSuper = Math.max(0, superL - somaPerfSuper);
    const n = demais.length;
    const m = Math.round(restMeta / n), su = Math.round(restSuper / n);
    const e = { ...edits };
    demais.forEach(v => { const prev = e[v.colaborador_id] || {}; e[v.colaborador_id] = { ...prev, modo: prev.modo || 'geral', valor_meta: String(m), valor_super_meta: restSuper ? String(su) : (prev.valor_super_meta ?? '') }; });
    setEdits(e);
    const extra = perfs.length ? ` · ${perfs.length} perfumista(s) fixada(s) (R$ ${somaPerfMeta.toLocaleString('pt-BR')} fora do bolo)` : '';
    setMsg(`Rateado R$ ${restMeta.toLocaleString('pt-BR')} entre ${n}${extra}. Ajuste à vontade e salve (não precisa bater com o total). A meta da perfumista não é sobrescrita.`);
  }
  async function sugerirHistorico() {
    if (!lista.length) { setMsg('Inclua pessoas primeiro.'); return; }
    try {
      const r = await API.get('/metas/analise-vendedores', { params: { loja_id: lojaId, mes, ano } });
      const map = {}; (r.data.vendedores || []).forEach(v => { map[v.colaborador_id] = v; });
      const e = { ...edits }; let n = 0;
      lista.forEach(v => {
        if (ehPerf(v)) return; // perfumista fica com a meta própria já lançada
        const sug = map[v.colaborador_id];
        if (sug && sug.sugestao > 0) {
          const prev = e[v.colaborador_id] || {};
          e[v.colaborador_id] = { ...prev, modo: prev.modo || 'geral', valor_meta: String(sug.sugestao), valor_super_meta: prev.valor_super_meta || String(Math.round(sug.sugestao * 1.05)) };
          n++;
        }
      });
      setEdits(e);
      setMsg(n ? `📈 Sugeri metas de ${n} vendedor(es) pela média dos últimos meses (ERP). Ajuste e salve.` : 'Sem histórico suficiente para sugerir.');
    } catch { setMsg('Não foi possível analisar (ERP indisponível).'); }
  }
  function incluir() {
    if (!incluirId) return;
    const p = (dados.roster || []).find(r => r.id === incluirId);
    if (!p || lista.some(v => v.colaborador_id === p.id)) { setIncluirId(''); return; }
    setLista([...lista, { colaborador_id: p.id, nome: p.nome, funcao: p.funcao, tem_meta: false, atingida: 0, status_aceite: null, meta_id: null, modo: 'geral', grupos: [] }].sort((a, b) => a.nome.localeCompare(b.nome)));
    setEdits({ ...edits, [p.id]: { modo: 'geral', valor_meta: '', valor_super_meta: '', grupos: {} } });
    setIncluirId('');
  }
  async function remover(v) {
    if (v.tem_meta) {
      if (!window.confirm(`Remover a meta de ${v.nome}?`)) return;
      await API.delete(`/metas/colaborador/${v.colaborador_id}`, { params: { mes, ano } });
    }
    setLista(lista.filter(x => x.colaborador_id !== v.colaborador_id));
  }

  const rosterDisp = (dados.roster || []).filter(r => !lista.some(v => v.colaborador_id === r.id));

  return (
    <>
      <div style={s.card}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {ehGestao && (
            <select style={{ ...s.campo, width: 'auto', marginBottom: 0 }} value={lojaId} onChange={e => setLojaId(e.target.value)}>
              {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          )}
          <select style={{ ...s.campo, width: 'auto', marginBottom: 0 }} value={mes} onChange={e => setMes(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}
          </select>
          <button style={s.btnMini} onClick={copiarAnterior}>Copiar metas do mês anterior</button>
        </div>
      </div>

      <div style={{ ...s.card, ...(dados.positiva_gerente ? { borderLeft: '4px solid #3B6D11' } : dados.total_com_meta ? { borderLeft: '4px solid #BA7517' } : {}) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Regra dos 90%</div>
            <div style={{ fontSize: 11, color: '#999' }}>{dados.atingiram}/{dados.total_com_meta} bateram a meta</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: dados.positiva_gerente ? '#3B6D11' : '#BA7517' }}>{dados.pct}%</div>
            <div style={{ fontSize: 10, color: dados.positiva_gerente ? '#3B6D11' : '#993C1D' }}>{dados.total_com_meta === 0 ? 'sem metas' : dados.positiva_gerente ? 'gerente positivado ✓' : 'abaixo de 90%'}</div>
          </div>
        </div>
      </div>

      <div style={s.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Meta da loja no período <span style={{ fontWeight: 400, color: '#999', fontSize: 11 }}>(responsável: gerente)</span></div>
            <div style={{ fontSize: 11, color: '#999' }}>
              {!dados.loja_meta ? 'Nenhuma meta de loja cadastrada (lance na aba Campanhas).'
                : dados.loja_unidade ? <>Meta {Number(dados.loja_meta).toLocaleString('pt-BR')} un{dados.loja_super ? ` · Super ${Number(dados.loja_super).toLocaleString('pt-BR')} un` : ''}{dados.loja_vendido != null ? ` · vendido ${Number(dados.loja_vendido).toLocaleString('pt-BR')} un` : ''}{dados.loja_cadernos?.length ? ` · 📒 ${dados.loja_cadernos.length} caderno(s)` : ''}</>
                : <>Meta R$ {Number(dados.loja_meta).toLocaleString('pt-BR')}{dados.loja_super ? ` · Super R$ ${Number(dados.loja_super).toLocaleString('pt-BR')}` : ''}</>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button style={s.btnMini} onClick={sugerirHistorico}>📈 Sugerir pelo histórico</button>
            <button style={s.btnMini} onClick={dividir}>Dividir entre a equipe</button>
          </div>
        </div>
      </div>

      <div style={s.card}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Metas dos colaboradores</div>
        {rosterDisp.length > 0 && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <select style={{ ...s.campo, marginBottom: 0, flex: 1 }} value={incluirId} onChange={e => setIncluirId(e.target.value)}>
              <option value="">+ incluir colaborador…</option>
              {rosterDisp.map(r => <option key={r.id} value={r.id}>{r.nome} · {r.funcao}{r.loja_nome ? ` · ${r.loja_nome}` : ''}</option>)}
            </select>
            <button style={s.btnMini} onClick={incluir} disabled={!incluirId}>Incluir</button>
          </div>
        )}
        {lista.length === 0 && <div style={{ fontSize: 12, color: '#999' }}>Nenhum colaborador. Inclua alguém acima.</div>}
        {lista.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: '#666' }}>
                  <th style={{ padding: '6px 8px' }}>Colaborador</th>
                  <th style={{ padding: '6px 8px', textAlign: 'right' }}>Meta (R$)</th>
                  <th style={{ padding: '6px 8px', textAlign: 'right' }}>Super (R$)</th>
                  <th style={{ padding: '6px 8px' }}>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lista.map(v => {
                  const ed = edits[v.colaborador_id] || {};
                  const modo = ed.modo || 'geral';
                  return (
                    <React.Fragment key={v.colaborador_id}>
                      <tr style={{ borderTop: '1px solid #f0f0f0' }}>
                        <td style={{ padding: '6px 8px' }}>
                          <div style={{ fontWeight: 600 }}>{v.nome} <span style={{ fontSize: 10, color: '#aaa', fontWeight: 400 }}>· {v.funcao}</span></div>
                          <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                            {[['geral', 'Geral'], ['grupo', 'Por grupo'], ['perfumista', 'Perfumista'], ['cadernos', 'Cadernos']].map(([mo, lbl]) => (
                              <button key={mo} onClick={() => setEdits({ ...edits, [v.colaborador_id]: { ...ed, modo: mo } })}
                                style={{ fontSize: 9, padding: '2px 8px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${modo === mo ? '#111' : '#ddd'}`, background: modo === mo ? '#111' : '#fff', color: modo === mo ? '#fff' : '#666' }}>{lbl}</button>
                            ))}
                          </div>
                        </td>
                        {modo === 'grupo' ? (
                          <td colSpan={2} style={{ padding: '4px 8px', color: '#999', fontStyle: 'italic' }}>por grupo (abaixo)</td>
                        ) : (<>
                          <td style={{ padding: '4px 8px', textAlign: 'right' }}><input style={{ ...s.campo, marginBottom: 0, width: 100 }} type="number" placeholder={modo === 'cadernos' ? 'Meta (un)' : 'Meta'} value={ed.valor_meta ?? ''} onChange={e => setEdits({ ...edits, [v.colaborador_id]: { ...ed, valor_meta: e.target.value } })} /></td>
                          <td style={{ padding: '4px 8px', textAlign: 'right' }}><input style={{ ...s.campo, marginBottom: 0, width: 100 }} type="number" placeholder={modo === 'cadernos' ? 'Super (un)' : 'Super'} value={ed.valor_super_meta ?? ''} onChange={e => setEdits({ ...edits, [v.colaborador_id]: { ...ed, valor_super_meta: e.target.value } })} /></td>
                        </>)}
                        <td style={{ padding: '4px 8px' }}>
                          {v.tem_meta && v.status_aceite !== 'aceito' && <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 5, background: '#E6F1FB', color: '#185FA5' }}>aguarda aceite</span>}
                          {v.tem_meta && v.status_aceite === 'aceito' && <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 5, background: '#EAF3DE', color: '#3B6D11' }}>aceita ✓</span>}
                          {v.tem_meta && <span title={`Vendido R$ ${Number(v.vendido || 0).toLocaleString('pt-BR')} / Meta R$ ${Number(v.valor_meta || 0).toLocaleString('pt-BR')}`} style={{ fontSize: 10, padding: '2px 6px', borderRadius: 5, marginLeft: 4, background: v.atingida ? '#EAF3DE' : '#FAEEDA', color: v.atingida ? '#3B6D11' : '#854F0B' }}>{v.atingida ? '✓ bateu' : 'abaixo'}</span>}
                        </td>
                        <td style={{ padding: '4px 8px', whiteSpace: 'nowrap' }}>
                          <button style={s.btnMini} onClick={() => salvar(v.colaborador_id)}>Salvar</button>
                          <button onClick={() => remover(v)} title="Remover" style={{ marginLeft: 6, border: 'none', background: 'none', color: '#993C1D', cursor: 'pointer' }}>✕</button>
                        </td>
                      </tr>
                      {modo === 'grupo' && (
                        <tr><td colSpan={5} style={{ padding: '4px 8px 10px', background: '#fafafa' }}>
                          {(dados.grupos_disponiveis || []).map(g => {
                            const un = g.key === 'vitaminas'; // vitaminas é meta por UNIDADE, não R$
                            return (
                            <div key={g.key} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                              <span style={{ fontSize: 11, width: 130, color: '#444' }}>{g.label}{un ? ' 🔢' : ''}</span>
                              <input style={{ ...s.campo, marginBottom: 0, width: 110 }} type="number" placeholder={un ? 'Meta (un)' : 'Meta (R$)'} value={ed.grupos?.[g.key]?.valor_meta ?? ''} onChange={e => setEdits({ ...edits, [v.colaborador_id]: { ...ed, grupos: { ...ed.grupos, [g.key]: { ...ed.grupos?.[g.key], valor_meta: e.target.value } } } })} />
                              <input style={{ ...s.campo, marginBottom: 0, width: 110 }} type="number" placeholder={un ? 'Super (un)' : 'Super (R$)'} value={ed.grupos?.[g.key]?.valor_super ?? ''} onChange={e => setEdits({ ...edits, [v.colaborador_id]: { ...ed, grupos: { ...ed.grupos, [g.key]: { ...ed.grupos?.[g.key], valor_super: e.target.value } } } })} />
                            </div>
                          ); })}
                        </td></tr>
                      )}
                      {modo === 'perfumista' && (
                        <tr><td colSpan={5} style={{ padding: '4px 8px 10px', background: '#fbf4fb' }}>
                          <div style={{ fontSize: 11, color: '#7a2e7a', fontWeight: 600, marginBottom: 4 }}>Grupos que compõem a meta da perfumista (a meta/super acima vale sobre a soma deles):</div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            {(dados.grupos_disponiveis || []).map(g => {
                              const sel = (ed.grupos_sel || []).includes(g.key);
                              return (
                                <label key={g.key} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', border: `1px solid ${sel ? '#9c489c' : '#ddd'}`, background: sel ? '#f3e2f3' : '#fff', borderRadius: 8, padding: '3px 8px', color: sel ? '#7a2e7a' : '#555' }}>
                                  <input type="checkbox" checked={sel} onChange={e => {
                                    const cur = new Set(ed.grupos_sel || []);
                                    if (e.target.checked) cur.add(g.key); else cur.delete(g.key);
                                    setEdits({ ...edits, [v.colaborador_id]: { ...ed, grupos_sel: [...cur] } });
                                  }} />
                                  {g.label}
                                </label>
                              );
                            })}
                          </div>
                          <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <button style={{ ...s.btnMini, background: '#8E44AD', color: '#fff' }} onClick={async () => {
                              const gs = ed.grupos_sel || [];
                              if (!gs.length) { setMsg('Selecione os grupos da perfumista primeiro.'); return; }
                              try {
                                const r = await API.get('/metas/perfumista-sugestao', { params: { colaborador_id: v.colaborador_id, mes, ano, grupos: gs.join(',') } });
                                setEdits(prev => ({ ...prev, [v.colaborador_id]: { ...prev[v.colaborador_id], valor_meta: String(r.data.meta_sugerida), valor_super_meta: String(r.data.super_sugerida), _sug: r.data } }));
                              } catch (e) { setMsg('Não consegui calcular a sugestão (ERP indisponível?).'); }
                            }}>✨ Sugerir meta justa</button>
                            {ed._sug && (
                              <span style={{ fontSize: 11, color: '#7a2e7a' }}>
                                {ed._sug.qtd_perfumistas >= 2 ? <>
                                  👥 <b>{ed._sug.qtd_perfumistas} perfumistas</b> na loja — bolo delas (~<b>R$ {Number(ed._sug.venda_perfs_grupos_mes).toLocaleString('pt-BR')}</b>/mês) <b>dividido por igual</b> → meta justa <b>R$ {Number(ed._sug.meta_sugerida).toLocaleString('pt-BR')}</b> cada. Ajuste se quiser.
                                </> : <>
                                  Participação real dela: <b>{ed._sug.share_pct}%</b> dos grupos da loja (últ. 3 meses) · a loja vende ~<b>R$ {Number(ed._sug.venda_loja_grupos_mes).toLocaleString('pt-BR')}</b>/mês nesses grupos → meta justa <b>R$ {Number(ed._sug.meta_sugerida).toLocaleString('pt-BR')}</b>. Ajuste se quiser.
                                </>}
                              </span>
                            )}
                          </div>
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {lista.length > 0 && <button style={{ ...s.btn, marginTop: 10 }} onClick={salvarTodos}>Salvar todas as metas</button>}
        {msg && <div style={{ fontSize: 12, color: msg.startsWith('✅') ? '#3B6D11' : '#993C1D', marginTop: 8 }}>{msg}</div>}
      </div>
      <div style={s.info}>💡 A lista traz os colaboradores ativos da loja; você pode incluir ou remover quem quiser (e qualquer função precisa dar o aceite da meta). Use "Dividir entre a equipe" para repartir a meta/super da loja igualmente — depois ajuste cada valor (não precisa bater com o total da loja). O <strong>"bateu a meta" é automático</strong>: marca sozinho quando o vendido do mês alcança a meta. Se <strong>≥90%</strong> baterem, o indicador <strong>"Metas da equipe"</strong> do gerente fica positivo. O colaborador vê só a % de atingimento, nunca o valor.</div>
    </>
  );
}

// Gera o termo de aceite de campanha (janela de impressão/PDF) a partir dos dados salvos.
export function abrirTermoCampanha(a) {
  const declaracao = `Declaro estar ciente de que "${a.campanha_nome || 'esta campanha'}" é uma CAMPANHA DE PREMIAÇÃO de caráter eventual e por tempo determinado (período ${String(a.mes || '').padStart(2, '0')}/${a.ano || ''}), que NÃO constitui comissão, salário ou verba de natureza salarial. Aceito participar voluntariamente.`;
  const w = window.open('', '_blank'); if (!w) return;
  w.document.write(`<html><head><title>Termo de Aceite — ${a.campanha_nome || ''}</title></head>
    <body style="font-family:system-ui;max-width:600px;margin:24px auto;color:#222;line-height:1.6">
    <h2>Termo de Aceite de Campanha de Premiação</h2>
    <p><strong>Campanha:</strong> ${a.campanha_nome || ''}<br>
    <strong>Período:</strong> ${String(a.mes || '').padStart(2, '0')}/${a.ano || ''} · <strong>Loja:</strong> ${a.loja_nome || ''}<br>
    <strong>Colaborador:</strong> ${a.colaborador_nome || ''}<br>
    <strong>Data/hora do aceite:</strong> ${a.aceito_em ? new Date(a.aceito_em.replace(' ', 'T') + 'Z').toLocaleString('pt-BR') : '—'}<br>
    <strong>IP de origem:</strong> ${a.ip || '—'}</p>
    <p style="background:#f4f4f4;padding:12px;border-radius:8px">${declaracao}</p>
    ${a.selfie ? `<p><strong>Registro fotográfico:</strong><br><img src="${a.selfie}" width="240" style="border-radius:8px;margin-top:6px"></p>` : '<p><em>Sem registro fotográfico.</em></p>'}
    <p style="margin-top:24px;font-size:12px;color:#666">Documento gerado eletronicamente pelo Sistema Mutti como comprovação de ciência e aceite voluntário.</p>
    </body></html>`);
  w.document.close(); setTimeout(() => w.print(), 300);
}

// ───────────────────────────────────────────────────────────────────────────
// 💄 Painel da PERFUMISTA (Premiações › Campanhas) — config (grupos padrão + faixas)
// e lançamento da meta em R$ de cada perfumista da loja. Tudo num lugar só (Joe 2026-12-05).
// ───────────────────────────────────────────────────────────────────────────
function PerfumistaPainel({ API, usuario, lojas, mes, ano, setMes, setAno, onStatus, onLoja }) {
  const gestao = ['Gerente', 'Subgerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'].includes(usuario.funcao);
  const [perf, setPerf] = useState(null);
  const [cfgMsg, setCfgMsg] = useState('');
  const [lojaId, setLojaId] = useState(usuario.loja_id || '');
  const [linhas, setLinhas] = useState([]);
  const [edits, setEdits] = useState({});   // colaborador_id -> {valor_meta, valor_super_meta, _sug}
  const [msg, setMsg] = useState('');
  const [carregando, setCarregando] = useState(false);
  const flash = (setter, t, ms = 4000) => { setter(t); setTimeout(() => setter(''), ms); };

  useEffect(() => { API.get('/regras/premiacao-pct').then(r => setPerf(r.data.perfumista || null)).catch(() => {}); }, [API]);
  useEffect(() => { if (!lojaId && lojas.length) setLojaId(lojas[0].id); }, [lojas, lojaId]);
  // avisa o pai da loja escolhida, p/ a seção da equipe (Passo 2) já abrir na MESMA loja (Joe 2026-12-10)
  useEffect(() => { if (onLoja && lojaId) onLoja(lojaId); }, [lojaId, onLoja]);

  const carregar = useCallback(() => {
    if (!lojaId) return;
    setCarregando(true);
    API.get('/metas/perfumistas', { params: { loja_id: lojaId, mes, ano } }).then(r => {
      const ps = r.data.perfumistas || [];
      setLinhas(ps);
      const e = {}; ps.forEach(p => { e[p.colaborador_id] = { valor_meta: p.valor_meta ?? '', valor_super_meta: p.valor_super_meta ?? '' }; });
      setEdits(e);
    }).catch(() => setLinhas([])).finally(() => setCarregando(false));
  }, [API, lojaId, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  // avisa o pai (fluxo Metas de Equipe) se há perfumista nesta loja e se todas já têm meta lançada,
  // pra liberar o Passo 2 (rateio da equipe) — se não há perfumista, libera direto. (Joe 2026-12-09)
  useEffect(() => {
    if (!onStatus) return;
    onStatus({ temPerfumista: linhas.length > 0, todasLancadas: linhas.length > 0 && linhas.every(p => p.valor_meta != null) });
  }, [linhas, onStatus]);

  const salvarCfg = async () => {
    try { const r = await API.put('/regras/premiacao-pct', { perfumista: perf }); setPerf(r.data.perfumista || perf); flash(setCfgMsg, '✅ Configuração salva.'); }
    catch { flash(setCfgMsg, '⚠️ erro ao salvar.'); }
  };
  const sugerir = async (cid) => {
    try {
      const r = await API.get('/metas/perfumista-sugestao', { params: { colaborador_id: cid, mes, ano } });
      setEdits(prev => ({ ...prev, [cid]: { ...prev[cid], valor_meta: String(r.data.meta_sugerida), valor_super_meta: String(r.data.super_sugerida), _sug: r.data } }));
    } catch { flash(setMsg, '⚠️ não consegui sugerir (sem histórico?).'); }
  };
  const salvarMeta = async (cid) => {
    const ed = edits[cid] || {};
    const vm = Number(ed.valor_meta) || 0;
    if (!vm) { flash(setMsg, 'Informe a meta (R$) da perfumista.'); return; }
    try {
      await API.post('/metas/colaborador', { colaborador_id: cid, mes, ano, modo: 'perfumista', valor_meta: vm, valor_super_meta: ed.valor_super_meta ? Number(ed.valor_super_meta) : undefined });
      flash(setMsg, '✅ Meta da perfumista lançada.'); carregar();
    } catch (e) { flash(setMsg, '⚠️ ' + (e.response?.data?.erro || 'erro ao salvar.')); }
  };

  const lojaNome = lojas.find(l => l.id === lojaId)?.nome;
  return (
    <>
      {/* Configuração (padrão da empresa) */}
      {perf && gestao && (
        <div style={{ ...s.card, borderTop: '3px solid #8E44AD' }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: '#8E44AD', marginBottom: 2 }}>💄 Como a perfumista é premiada (padrão da empresa)</div>
          <div style={{ fontSize: 11.5, color: '#888', marginBottom: 10 }}>Vale pra toda colaboradora marcada "É perfumista" no cadastro. Se alguma tiver grupos diferentes, dá pra escolher os dela no cadastro.</div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#8E44AD', marginBottom: 4 }}>Grupos de foco — PADRÃO</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {GRUPOS_VENDA.map(({ key, label }) => {
                const on = (perf.grupos || []).includes(key);
                return (
                  <button key={key} type="button"
                    onClick={() => setPerf({ ...perf, grupos: on ? (perf.grupos || []).filter(x => x !== key) : [...(perf.grupos || []), key] })}
                    style={{ fontSize: 11, fontWeight: 600, padding: '5px 10px', borderRadius: 16, cursor: 'pointer', border: `1px solid ${on ? '#8E44AD' : '#ddd'}`, background: on ? '#F3E8FA' : '#fff', color: on ? '#8E44AD' : '#888' }}>
                    {on ? '✓ ' : '+ '}{label}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
            {[['sup', 'Bateu super', '#3B6D11'], ['meta', 'Bateu meta', '#8E44AD'], ['piso', 'Abaixo da meta', '#BA7517']].map(([k, lbl, cor]) => (
              <div key={k}>
                <div style={{ fontSize: 10.5, color: cor, fontWeight: 600 }}>{lbl} (dos grupos)</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <input type="number" min="0" step="0.5" value={perf[k]} onChange={e => setPerf({ ...perf, [k]: Number(e.target.value) || 0 })} style={{ width: 66, padding: '6px 8px', border: '1px solid #ddd', borderRadius: 7, fontWeight: 700 }} /><span style={{ fontSize: 12, color: '#999' }}>%</span>
                </div>
              </div>
            ))}
            <div>
              <div style={{ fontSize: 10.5, color: '#666', fontWeight: 600 }}>Plano "Premiação" (travado)</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                <input type="number" min="0" step="0.5" value={perf.premiacao_fixa} onChange={e => setPerf({ ...perf, premiacao_fixa: Number(e.target.value) || 0 })} style={{ width: 66, padding: '6px 8px', border: '1px solid #ddd', borderRadius: 7 }} /><span style={{ fontSize: 12, color: '#999' }}>%</span>
              </div>
            </div>
          </div>
          <div style={{ fontSize: 10.5, color: '#999', marginBottom: 8 }}>A perfumista ganha essa escala sobre a venda dos <b>grupos de foco</b> acima; o plano <b>Premiação</b> geral dela fica <b>travado em {perf.premiacao_fixa}%</b> (não escala pra 4/5), pra direcionar o foco dela aos grupos dela.</div>
          <button onClick={salvarCfg} style={{ ...s.btn, background: '#8E44AD' }}>Salvar configuração</button>
          {cfgMsg && <span style={{ marginLeft: 10, fontSize: 12, fontWeight: 600, color: cfgMsg.startsWith('⚠️') ? '#b45309' : '#15803d' }}>{cfgMsg}</span>}
        </div>
      )}

      {/* Lançamento da meta de cada perfumista */}
      <div style={s.card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>💄 Meta da perfumista</div>
          <select value={lojaId} onChange={e => setLojaId(e.target.value)} style={{ padding: '7px 9px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13 }}>
            <option value="">Loja…</option>
            {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>
          <select value={mes} onChange={e => setMes(Number(e.target.value))} style={{ padding: '7px 9px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13 }}>
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{MESES[i + 1]}</option>)}
          </select>
          <input type="number" value={ano} onChange={e => setAno(Number(e.target.value))} style={{ width: 80, padding: '7px 9px', border: '1px solid #ddd', borderRadius: 8, fontSize: 13 }} />
        </div>
        {msg && <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8, color: msg.startsWith('⚠️') || msg.startsWith('Informe') ? '#b45309' : '#15803d' }}>{msg}</div>}
        {carregando ? <div style={{ color: '#999', fontSize: 13 }}>carregando…</div>
          : linhas.length === 0 ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Nenhuma perfumista ativa nesta loja. Marque "💄 É perfumista" no cadastro da colaboradora.</div>
            : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {linhas.map(p => {
                  const ed = edits[p.colaborador_id] || {};
                  return (
                    <div key={p.colaborador_id} style={{ border: '1px solid #f0e6f6', borderRadius: 10, padding: '10px 12px', background: '#FDFBFE' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 13.5 }}>{p.nome}</span>
                        {p.valor_meta != null && <span style={{ fontSize: 10.5, background: '#EAF3DE', color: '#3B6D11', borderRadius: 10, padding: '2px 8px', fontWeight: 600 }}>meta lançada</span>}
                        <span style={{ fontSize: 10.5, color: '#9B7BB0' }}>grupos: {p.grupos.map(g => (GRUPOS_VENDA.find(x => x.key === g) || {}).label || g).join(', ')} {p.grupos_proprios ? '(próprios)' : '(padrão)'}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <label style={{ fontSize: 11, color: '#666' }}>Meta (R$)
                          <input type="number" value={ed.valor_meta ?? ''} onChange={e => setEdits({ ...edits, [p.colaborador_id]: { ...ed, valor_meta: e.target.value } })}
                            style={{ display: 'block', width: 120, padding: '6px 8px', border: '1px solid #ddd', borderRadius: 7, fontWeight: 700 }} /></label>
                        <label style={{ fontSize: 11, color: '#666' }}>Super (R$)
                          <input type="number" placeholder="meta +5%" value={ed.valor_super_meta ?? ''} onChange={e => setEdits({ ...edits, [p.colaborador_id]: { ...ed, valor_super_meta: e.target.value } })}
                            style={{ display: 'block', width: 120, padding: '6px 8px', border: '1px solid #ddd', borderRadius: 7 }} /></label>
                        {gestao && <button type="button" onClick={() => sugerir(p.colaborador_id)} style={{ ...s.btnMini, alignSelf: 'flex-end', borderColor: '#8E44AD', color: '#8E44AD' }}>✨ Sugerir meta justa</button>}
                        {gestao && <button type="button" onClick={() => salvarMeta(p.colaborador_id)} style={{ ...s.btn, background: '#8E44AD', alignSelf: 'flex-end', padding: '7px 12px' }}>Salvar</button>}
                      </div>
                      {ed._sug && (
                        <div style={{ fontSize: 10.5, color: '#7a2e7a', marginTop: 6 }}>
                          {ed._sug.qtd_perfumistas >= 2 ? <>
                            👥 <b>{ed._sug.qtd_perfumistas} perfumistas</b> na loja — o bolo das perfumistas (~<b>R$ {Number(ed._sug.venda_perfs_grupos_mes).toLocaleString('pt-BR')}</b>/mês nos grupos) é <b>dividido por igual</b> → meta justa <b>R$ {Number(ed._sug.meta_sugerida).toLocaleString('pt-BR')}</b> cada (não pesa só numa). Ajuste se quiser.
                          </> : <>
                            Participação real dela: <b>{ed._sug.share_pct}%</b> dos grupos da loja (últ. 3 meses) · a loja vende ~<b>R$ {Number(ed._sug.venda_loja_grupos_mes).toLocaleString('pt-BR')}</b>/mês nesses grupos → meta justa <b>R$ {Number(ed._sug.meta_sugerida).toLocaleString('pt-BR')}</b>. Ajuste se quiser.
                          </>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
      </div>
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 🏁 GAMIFICAÇÃO FASE 2 — Competição / ranking (Joe 2026-12-05). FATIA 1: cadastro.
// Vínculo a lab/fornecedor/marca/caderno, período livre, escopo loja/rede, público
// vendedor/gerente/ambos, medida un/R$, e um modelo de prêmio cadastrável (JSON).
// A apuração ao vivo do ERP + pódio visual vêm na FATIA 2.
// ───────────────────────────────────────────────────────────────────────────
const COMP_VINC = [['laboratorio', 'Laboratório'], ['marca', 'Marca'], ['produto', 'Produto'], ['grupo_remarcacao', 'Grupo de remarcação'], ['caderno', 'Caderno de oferta'], ['fornecedor', 'Fornecedor'], ['livre', 'Livre (toda a venda)']];
// vínculo → endpoint de busca no ERP (autocomplete). caderno/fornecedor/livre tratados à parte.
const COMP_VINC_AUX = { laboratorio: '/competicoes/aux/fabricantes', marca: '/competicoes/aux/fabricantes', produto: '/competicoes/aux/produtos', grupo_remarcacao: '/competicoes/aux/grupos-remarcacao' };
const COMP_MODELOS = [
  ['podio', '🥇 Pódio (1º/2º/3º)', 'Quem mais vender ganha. Defina o prêmio de cada colocação.'],
  ['por_unidade', '📦 R$ por unidade', 'Cada unidade vendida do vínculo vale X reais.'],
  ['meta_un_valor', '🎯 Meta de unidades → valor', 'Vendeu X unidades, ganha um valor fechado.'],
  ['pct_valor', '％ sobre o vendido', 'Ganha uma % sobre o R$ vendido do vínculo.'],
  ['meta_rs_valor', '🎯 Meta de R$ → valor', 'Vendeu R$ X do vínculo, ganha um valor fechado.'],
  ['meta_cresc_valor', '📈 Meta de crescimento → valor', 'Cresceu X% ou mais (vs. o período-base), ganha um valor fechado.'],
];
const COMP_VAZIA = { nome: '', vinculo_tipo: 'laboratorio', vinculo_label: '', vinculo_ref: '', escopo: 'loja', publico: 'vendedor', medida: 'unidades', periodo_ini: '', periodo_fim: '', base_ini: '', base_fim: '', premio_modelo: 'podio', premio_config: { posicoes: [{ pos: 1, valor: '' }, { pos: 2, valor: '' }, { pos: 3, valor: '' }] }, lojas_sel: [], min_para_valer: '', vinc_sel: [], status: 'rascunho' };
const COMP_STATUS_COR = { rascunho: ['#eef0f3', '#6b7280'], ativa: ['#E7F5EC', '#15803d'], encerrada: ['#FBEAEA', '#9b2c2c'] };

// autocomplete MULTI de entidade do ERP (fabricante/produto/grupo de remarcação).
// sel = [{id,nome}] selecionados; onChange(novaLista). Permite escolher vários (chips).
function VincBusca({ API, endpoint, sel, onChange }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [aberto, setAberto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const selArr = Array.isArray(sel) ? sel : [];
  useEffect(() => { setQ(''); }, [endpoint]);
  useEffect(() => {
    if (!aberto || q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => {
      setBuscando(true);
      API.get(endpoint, { params: { q: q.trim() } }).then(r => setRes(r.data.itens || [])).catch(() => setRes([])).finally(() => setBuscando(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q, endpoint, aberto, API]);
  const inp = { border: '1px solid #ddd', borderRadius: 8, padding: '7px 9px', fontSize: 13, width: '100%', boxSizing: 'border-box', fontWeight: 400 };
  const add = it => { if (!selArr.some(x => String(x.id) === String(it.id))) onChange([...selArr, { id: String(it.id), nome: it.nome }]); setQ(''); setAberto(false); };
  const rem = id => onChange(selArr.filter(x => String(x.id) !== String(id)));
  return (
    <div style={{ fontWeight: 400 }}>
      {selArr.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          {selArr.map(x => (
            <span key={x.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, background: '#E7F5EC', color: '#0E7C5A', border: '1px solid #bfe4cf', borderRadius: 14, padding: '3px 8px' }}>
              {x.nome}<span onClick={() => rem(x.id)} style={{ cursor: 'pointer', fontWeight: 700 }}>×</span>
            </span>
          ))}
        </div>
      )}
      <div style={{ position: 'relative' }}>
        <input style={inp} value={q} placeholder={selArr.length ? 'adicionar outro…' : 'digite 2+ letras p/ buscar no ERP…'}
          onChange={e => { setQ(e.target.value); setAberto(true); }} onFocus={() => setAberto(true)} />
        {aberto && (q.trim().length >= 2) && (
          <div style={{ position: 'absolute', zIndex: 20, top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid #ddd', borderRadius: 8, maxHeight: 220, overflowY: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,.08)' }}>
            {buscando && <div style={{ padding: 8, fontSize: 12, color: '#999' }}>buscando…</div>}
            {!buscando && res.length === 0 && <div style={{ padding: 8, fontSize: 12, color: '#999' }}>nada encontrado</div>}
            {res.map(it => (
              <div key={it.id} onClick={() => add(it)} onMouseDown={e => e.preventDefault()}
                style={{ padding: '7px 10px', fontSize: 12.5, cursor: 'pointer', borderTop: '1px solid #f4f4f4', color: selArr.some(x => String(x.id) === String(it.id)) ? '#bbb' : '#111' }}>
                {selArr.some(x => String(x.id) === String(it.id)) ? '✓ ' : ''}{it.nome}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// pódio/ranking de uma competição (puxa /competicoes/:id/ranking)
function PodioCompeticao({ API, comp, onFechar }) {
  const [r, setR] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => { API.get(`/competicoes/${comp.id}/ranking`).then(x => setR(x.data)).catch(e => setErro(e.response?.data?.erro || 'falha ao apurar')); }, [API, comp.id]);
  const medalha = p => p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : `${p}º`;
  const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ehCresc = r.medida === 'crescimento';
  const pct = v => (v == null ? '—' : `${v > 0 ? '+' : ''}${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
  const valOf = x => r.medida === 'valor' ? brl(x.rs) : `${Number(x.un).toLocaleString('pt-BR')} un`;
  const Linha = ({ x }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 7, background: x.pos <= 3 ? '#FBF7EC' : 'transparent', opacity: x.qualificou === false ? 0.5 : 1 }}>
      <span style={{ width: 34, fontSize: 14, fontWeight: 700 }}>{medalha(x.pos)}</span>
      <span style={{ flex: 1, fontSize: 12.5 }}>{x.nome}{x.loja_nome && x.loja_nome !== x.nome ? <span style={{ color: '#999' }}> · {x.loja_nome}</span> : ''}</span>
      {ehCresc
        ? <span style={{ width: 150, textAlign: 'right' }} title={`venda ${brl(x.rs)} vs. base ${brl(x.base_rs)}`}>
            <span style={{ fontSize: 13, fontWeight: 700, color: x.cresc == null ? '#bbb' : x.cresc >= 0 ? '#15803d' : '#b91c1c' }}>{pct(x.cresc)}</span>
            <span style={{ fontSize: 10, color: '#94a3b8', display: 'block' }}>{brl(x.rs)} <span style={{ color: '#cbd5e1' }}>←</span> {x.base_rs ? brl(x.base_rs) : 'sem base'}</span>
          </span>
        : <span style={{ fontSize: 12, color: '#555', width: 110, textAlign: 'right' }}>{valOf(x)}</span>}
      <span style={{ fontSize: 12, fontWeight: 700, width: 128, textAlign: 'right' }}>
        <span style={{ color: x.premio > 0 ? '#15803d' : '#bbb' }}>{x.premio > 0 ? brl(x.premio) : (x.premio_brinde ? '' : '—')}</span>
        {x.premio_brinde ? <span style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: '#9a6f12' }} title={x.premio_brinde}>🎁 {x.premio_brinde}</span> : null}
      </span>
    </div>
  );
  return (
    <div style={{ border: '1px solid #e6dcc2', background: '#fffdf8', borderRadius: 10, padding: 12, marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontWeight: 800, fontSize: 13.5 }}>🏆 Pódio — {comp.nome}</span>
        <button onClick={onFechar} style={{ marginLeft: 'auto', ...s.btnMini, borderColor: '#bbb', color: '#888' }}>fechar</button>
      </div>
      {erro && <div style={{ fontSize: 12, color: '#b45309' }}>{erro}</div>}
      {!r && !erro && <div style={{ fontSize: 12, color: '#999' }}>apurando no ERP…</div>}
      {r && r.erro && <div style={{ fontSize: 12, color: '#b45309' }}>{r.erro}</div>}
      {r && !r.erro && (
        <>
          {(r.publico === 'vendedor' || r.publico === 'ambos') && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Vendedores {r.escopo === 'rede' ? '(geral — rede)' : '(por loja)'}</div>
              {r.escopo === 'loja'
                ? (Array.isArray(r.vendedor) && r.vendedor.length ? r.vendedor.map(l => (
                    <div key={l.loja_id} style={{ marginBottom: 6 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#0E7C5A' }}>{l.loja_nome}</div>
                      {l.itens.slice(0, 10).map((x, i) => <Linha key={i} x={x} />)}
                    </div>
                  )) : <div style={{ fontSize: 12, color: '#999' }}>sem venda no período.</div>)
                : (Array.isArray(r.vendedor) && r.vendedor.length ? r.vendedor.slice(0, 15).map((x, i) => <Linha key={i} x={x} />) : <div style={{ fontSize: 12, color: '#999' }}>sem venda no período.</div>)}
            </div>
          )}
          {(r.publico === 'gerente' || r.publico === 'ambos') && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Gerentes (ranking de lojas)</div>
              {Array.isArray(r.gerente) && r.gerente.length ? r.gerente.map((x, i) => <Linha key={i} x={x} />) : <div style={{ fontSize: 12, color: '#999' }}>sem venda no período.</div>}
            </div>
          )}
          {r.min_para_valer ? <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 8 }}>Só recebe o prêmio quem {ehCresc ? `cresceu ≥ ${Number(r.min_para_valer).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : `vendeu ≥ ${r.medida === 'valor' ? brl(r.min_para_valer) : Number(r.min_para_valer).toLocaleString('pt-BR') + ' un'}`} (os demais aparecem no pódio, mas sem prêmio).</div> : null}
          {ehCresc && r.base_ini ? <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 4 }}>📈 Crescimento da venda vs. período-base {String(r.base_ini).slice(0, 10)} → {String(r.base_fim).slice(0, 10)} (média diária).</div> : null}
        </>
      )}
    </div>
  );
}

function Competicoes({ API, usuario, lojas, ehLanca }) {
  const [lista, setLista] = useState(null);
  const [form, setForm] = useState(null);   // null = fechado; objeto = criando/editando
  const [editId, setEditId] = useState(null);
  const [msg, setMsg] = useState('');
  const [podioId, setPodioId] = useState(null);     // competição com pódio aberto
  const [cadList, setCadList] = useState(null);      // cadernos de oferta do ERP (p/ vínculo caderno)
  const flash = (t, ms = 4000) => { setMsg(t); setTimeout(() => setMsg(''), ms); };
  const carregar = useCallback(() => { API.get('/competicoes').then(r => setLista(r.data.competicoes || [])).catch(() => setLista([])); }, [API]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if (form && form.vinculo_tipo === 'caderno' && cadList === null) API.get('/vendas/cadernos-oferta').then(r => setCadList(r.data.cadernos || [])).catch(() => setCadList([])); }, [form, cadList, API]);

  const abrirNova = () => { setEditId(null); setForm(JSON.parse(JSON.stringify(COMP_VAZIA))); setMsg(''); };
  const abrirEdit = (c) => {
    setEditId(c.id);
    const ids = String(c.vinculo_ref || '').split(',').filter(Boolean);
    const labels = String(c.vinculo_label || '').split(', ');
    const vinc_sel = ids.map((id, i) => ({ id, nome: labels[i] || id }));
    setForm({ ...COMP_VAZIA, ...c, vinculo_label: c.vinculo_label || '', vinculo_ref: c.vinculo_ref || '', vinc_sel, periodo_ini: (c.periodo_ini || '').slice(0, 10), periodo_fim: (c.periodo_fim || '').slice(0, 10), base_ini: (c.base_ini || '').slice(0, 10), base_fim: (c.base_fim || '').slice(0, 10), lojas_sel: c.lojas_sel || [], min_para_valer: c.min_para_valer ?? '', premio_config: c.premio_config && Object.keys(c.premio_config).length ? c.premio_config : COMP_VAZIA.premio_config });
    setMsg('');
  };
  const trocarModelo = (m) => {
    const base = { podio: { posicoes: [{ pos: 1, valor: '' }, { pos: 2, valor: '' }, { pos: 3, valor: '' }] }, por_unidade: { valor: '' }, meta_un_valor: { un: '', valor: '' }, pct_valor: { pct: '' }, meta_rs_valor: { rs: '', valor: '' }, meta_cresc_valor: { pct: '', valor: '' } };
    setForm({ ...form, premio_modelo: m, premio_config: base[m] });
  };
  const salvar = async () => {
    if (!form.nome.trim()) return flash('Informe o nome da competição.');
    if (!form.periodo_ini || !form.periodo_fim) return flash('Informe o período (início e fim).');
    if (form.medida === 'crescimento' && (!form.base_ini || !form.base_fim)) return flash('Crescimento %: informe o período-base (retroativo) para comparar.');
    try {
      if (editId) await API.patch(`/competicoes/${editId}`, form);
      else await API.post('/competicoes', form);
      flash('✅ Competição salva.'); setForm(null); setEditId(null); carregar();
    } catch (e) { flash('⚠️ ' + (e.response?.data?.erro || 'erro ao salvar.')); }
  };
  const mudarStatus = async (c, status) => { try { await API.patch(`/competicoes/${c.id}`, { status }); carregar(); } catch { flash('⚠️ erro.'); } };
  const excluir = async (c) => { if (!window.confirm(`Excluir a competição "${c.nome}"?`)) return; try { await API.delete(`/competicoes/${c.id}`); carregar(); } catch { flash('⚠️ erro.'); } };

  const fld = { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5, color: '#64748b', fontWeight: 600 };
  const inp = { border: '1px solid #ddd', borderRadius: 8, padding: '7px 9px', fontSize: 13, fontWeight: 400, color: '#111' };
  const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR');

  return (
    <div style={s.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ fontWeight: 800, fontSize: 16 }}>🏁 Competições</div>
        <span style={{ fontSize: 11.5, color: '#94a3b8' }}>ranking/pódio por laboratório, fornecedor, marca ou caderno — período livre</span>
        {ehLanca && !form && <button onClick={abrirNova} style={{ ...s.btn, marginLeft: 'auto', background: '#0E7C5A' }}>+ Nova competição</button>}
      </div>
      {msg && <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8, color: msg.startsWith('⚠️') || msg.startsWith('Informe') ? '#b45309' : '#15803d' }}>{msg}</div>}

      {form && (
        <div style={{ border: '1px solid #e3e8ea', borderRadius: 12, padding: 14, marginBottom: 12, background: '#fbfdfc' }}>
          <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 10 }}>{editId ? 'Editar competição' : 'Nova competição'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginBottom: 10 }}>
            <label style={{ ...fld, gridColumn: '1 / -1' }}>Nome da competição
              <input style={inp} value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} placeholder='ex.: "CIMED — Semana do Caderno"' /></label>
            <label style={fld}>Vínculo
              <select style={inp} value={form.vinculo_tipo} onChange={e => setForm({ ...form, vinculo_tipo: e.target.value, vinculo_ref: '', vinculo_label: '', vinc_sel: [] })}>
                {COMP_VINC.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <div style={{ ...fld, gridColumn: 'span 2' }}>
              {COMP_VINC_AUX[form.vinculo_tipo] ? COMP_VINC.find(x => x[0] === form.vinculo_tipo)?.[1] : form.vinculo_tipo === 'caderno' ? 'Cadernos de oferta' : form.vinculo_tipo === 'fornecedor' ? 'Fornecedor' : 'Vínculo'}
              {COMP_VINC_AUX[form.vinculo_tipo] ? (
                <VincBusca API={API} endpoint={COMP_VINC_AUX[form.vinculo_tipo]} sel={form.vinc_sel}
                  onChange={arr => setForm({ ...form, vinc_sel: arr, vinculo_ref: arr.map(x => x.id).join(','), vinculo_label: arr.map(x => x.nome).join(', ') })} />
              ) : form.vinculo_tipo === 'caderno' ? (
                <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 8, maxHeight: 150, overflowY: 'auto', fontWeight: 400 }}>
                  {cadList === null ? <span style={{ fontSize: 12, color: '#999' }}>carregando cadernos…</span>
                    : !cadList.length ? <span style={{ fontSize: 12, color: '#999' }}>nenhum caderno vigente no ERP.</span>
                      : cadList.map(cd => {
                        const ids = String(form.vinculo_ref || '').split(',').filter(Boolean);
                        const on = ids.includes(String(cd.id));
                        return (
                          <label key={cd.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, padding: '2px 0', cursor: 'pointer' }}>
                            <input type="checkbox" checked={on} onChange={e => {
                              let n = ids.filter(x => x !== String(cd.id));
                              if (e.target.checked) n.push(String(cd.id));
                              const labels = cadList.filter(c => n.includes(String(c.id))).map(c => c.nome).join(', ');
                              setForm({ ...form, vinculo_ref: n.join(','), vinculo_label: labels });
                            }} />
                            <span style={{ flex: 1 }}>{cd.nome}</span><span style={{ fontSize: 10, color: '#999' }}>{cd.ini}→{cd.fim}</span>
                          </label>
                        );
                      })}
                </div>
              ) : form.vinculo_tipo === 'fornecedor' ? (
                <>
                  <input style={inp} value={form.vinculo_label} onChange={e => setForm({ ...form, vinculo_label: e.target.value })} placeholder="nome do fornecedor" />
                  <span style={{ fontSize: 10, color: '#b45309', fontWeight: 400 }}>⚠️ apuração por fornecedor ainda não disponível — use laboratório/marca, produto, grupo de remarcação ou caderno.</span>
                </>
              ) : (
                <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400, padding: '7px 2px' }}>Sem vínculo: conta <b>toda a venda</b> do período (quem mais vende no geral).</span>
              )}
            </div>
            <label style={fld}>Escopo
              <select style={inp} value={form.escopo} onChange={e => setForm({ ...form, escopo: e.target.value })}>
                <option value="loja">Por loja (pódio por loja)</option><option value="rede">Rede (pódio único)</option></select></label>
            <label style={fld}>Quem compete
              <select style={inp} value={form.publico} onChange={e => setForm({ ...form, publico: e.target.value })}>
                <option value="vendedor">Vendedor</option><option value="gerente">Gerente</option><option value="ambos">Ambos</option></select></label>
            <label style={fld}>Medida
              <select style={inp} value={form.medida} onChange={e => setForm({ ...form, medida: e.target.value })}>
                <option value="unidades">Unidades</option><option value="valor">R$ (valor)</option><option value="crescimento">📈 Crescimento %</option></select></label>
            <label style={fld}>Início
              <input type="date" style={inp} value={form.periodo_ini} onChange={e => setForm({ ...form, periodo_ini: e.target.value })} /></label>
            <label style={fld}>Fim
              <input type="date" style={inp} value={form.periodo_fim} onChange={e => setForm({ ...form, periodo_fim: e.target.value })} /></label>
          </div>

          {form.medida === 'crescimento' && (
            <div style={{ marginBottom: 10, border: '1px solid #cfe6da', background: '#f1f9f5', borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ fontSize: 11.5, color: '#0E7C5A', fontWeight: 700, marginBottom: 2 }}>📈 Período-base (retroativo) — a média de comparação</div>
              <div style={{ fontSize: 10.5, color: '#64748b', fontWeight: 400, marginBottom: 8 }}>Vence quem mais <b>crescer a venda %</b> no período da competição em relação a este período-base. Como é medido pela média diária, lojas grandes e pequenas competem de igual para igual — a loja que vende pouco também pode vencer se crescer mais.</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <label style={fld}>Base — início
                  <input type="date" style={inp} value={form.base_ini} onChange={e => setForm({ ...form, base_ini: e.target.value })} /></label>
                <label style={fld}>Base — fim
                  <input type="date" style={inp} value={form.base_fim} onChange={e => setForm({ ...form, base_fim: e.target.value })} /></label>
              </div>
            </div>
          )}

          {/* Lojas que entram (vazio = todas) */}
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, marginBottom: 4 }}>Lojas que entram <span style={{ color: '#aaa', fontWeight: 400 }}>(nenhuma marcada = todas)</span></div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {lojas.map(l => { const on = (form.lojas_sel || []).includes(l.id); return (
                <button key={l.id} type="button" onClick={() => setForm({ ...form, lojas_sel: on ? form.lojas_sel.filter(x => x !== l.id) : [...(form.lojas_sel || []), l.id] })}
                  style={{ fontSize: 11, fontWeight: 600, padding: '5px 10px', borderRadius: 16, cursor: 'pointer', border: `1px solid ${on ? '#0E7C5A' : '#ddd'}`, background: on ? '#E7F5EC' : '#fff', color: on ? '#0E7C5A' : '#888' }}>
                  {on ? '✓ ' : '+ '}{l.nome}</button>); })}
            </div>
          </div>

          {/* Modelo de prêmio */}
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, marginBottom: 4 }}>Modelo de prêmio</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {COMP_MODELOS.map(([m, lbl]) => (
                <button key={m} type="button" onClick={() => trocarModelo(m)}
                  style={{ fontSize: 11.5, fontWeight: 600, padding: '6px 11px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${form.premio_modelo === m ? '#0E7C5A' : '#ddd'}`, background: form.premio_modelo === m ? '#0E7C5A' : '#fff', color: form.premio_modelo === m ? '#fff' : '#555' }}>{lbl}</button>
              ))}
            </div>
            <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 8 }}>{COMP_MODELOS.find(x => x[0] === form.premio_modelo)?.[2]}</div>
            {form.premio_modelo === 'podio' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(form.premio_config.posicoes || []).map((p, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, width: 60, color: '#444' }}>{p.pos}º lugar</span>
                    <span style={{ fontSize: 12, color: '#888' }}>R$</span>
                    <input type="number" placeholder="valor" style={{ ...inp, width: 100 }} value={p.valor || ''} onChange={e => { const ps = [...form.premio_config.posicoes]; ps[i] = { ...ps[i], valor: e.target.value }; setForm({ ...form, premio_config: { posicoes: ps } }); }} />
                    <span style={{ fontSize: 12, color: '#bbb' }}>e/ou</span>
                    <input type="text" placeholder="🎁 brinde (ex.: smartwatch)" style={{ ...inp, width: 200 }} value={p.brinde || ''} onChange={e => { const ps = [...form.premio_config.posicoes]; ps[i] = { ...ps[i], brinde: e.target.value }; setForm({ ...form, premio_config: { posicoes: ps } }); }} />
                    {(form.premio_config.posicoes.length > 1) && <button type="button" onClick={() => setForm({ ...form, premio_config: { posicoes: form.premio_config.posicoes.filter((_, j) => j !== i) } })} style={{ ...s.btnMini, borderColor: '#bbb', color: '#999' }}>remover</button>}
                  </div>
                ))}
                <div style={{ fontSize: 10.5, color: '#94a3b8' }}>Cada colocação pode ter valor em R$, um brinde, ou os dois.</div>
                <button type="button" onClick={() => { const ps = [...(form.premio_config.posicoes || [])]; ps.push({ pos: ps.length + 1, valor: '' }); setForm({ ...form, premio_config: { posicoes: ps } }); }} style={{ ...s.btnMini, alignSelf: 'flex-start' }}>+ colocação</button>
              </div>
            )}
            {form.premio_modelo === 'por_unidade' && (
              <label style={{ ...fld }}>R$ por unidade vendida
                <input type="number" step="0.01" style={{ ...inp, width: 140 }} value={form.premio_config.valor} onChange={e => setForm({ ...form, premio_config: { valor: e.target.value } })} /></label>
            )}
            {form.premio_modelo === 'meta_un_valor' && (
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <label style={fld}>Meta (unidades)<input type="number" style={{ ...inp, width: 120 }} value={form.premio_config.un} onChange={e => setForm({ ...form, premio_config: { ...form.premio_config, un: e.target.value } })} /></label>
                <label style={fld}>Prêmio (R$)<input type="number" style={{ ...inp, width: 120 }} value={form.premio_config.valor} onChange={e => setForm({ ...form, premio_config: { ...form.premio_config, valor: e.target.value } })} /></label>
              </div>
            )}
            {form.premio_modelo === 'pct_valor' && (
              <label style={fld}>% sobre o R$ vendido do vínculo
                <input type="number" step="0.01" style={{ ...inp, width: 120 }} value={form.premio_config.pct} onChange={e => setForm({ ...form, premio_config: { pct: e.target.value } })} /></label>
            )}
            {form.premio_modelo === 'meta_rs_valor' && (
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <label style={fld}>Meta (R$ vendidos)<input type="number" style={{ ...inp, width: 140 }} value={form.premio_config.rs} onChange={e => setForm({ ...form, premio_config: { ...form.premio_config, rs: e.target.value } })} /></label>
                <label style={fld}>Prêmio (R$)<input type="number" style={{ ...inp, width: 120 }} value={form.premio_config.valor} onChange={e => setForm({ ...form, premio_config: { ...form.premio_config, valor: e.target.value } })} /></label>
              </div>
            )}
            {form.premio_modelo === 'meta_cresc_valor' && (
              <>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <label style={fld}>Crescimento mínimo (%)<input type="number" step="0.1" style={{ ...inp, width: 150 }} value={form.premio_config.pct} onChange={e => setForm({ ...form, premio_config: { ...form.premio_config, pct: e.target.value } })} placeholder="ex.: 10" /></label>
                  <label style={fld}>Prêmio (R$)<input type="number" style={{ ...inp, width: 120 }} value={form.premio_config.valor} onChange={e => setForm({ ...form, premio_config: { ...form.premio_config, valor: e.target.value } })} /></label>
                </div>
                {form.medida !== 'crescimento' && <div style={{ fontSize: 10.5, color: '#b45309', marginTop: 6 }}>⚠️ Este modelo precisa da medida <b>Crescimento %</b> (defina o período-base acima).</div>}
              </>
            )}
          </div>

          <div style={{ marginTop: 10, borderTop: '1px dashed #e3e8ea', paddingTop: 10 }}>
            <label style={{ ...fld, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <span>Pra valer, precisa {form.medida === 'crescimento' ? 'crescer ao menos' : 'vender ao menos'}</span>
              <input type="number" style={{ ...inp, width: 110, fontWeight: 400 }} value={form.min_para_valer ?? ''} onChange={e => setForm({ ...form, min_para_valer: e.target.value })} placeholder="0" />
              <span style={{ fontWeight: 400, color: '#94a3b8' }}>{form.medida === 'crescimento' ? '% (0 = sem piso)' : form.medida === 'valor' ? 'R$ (0 = sem piso)' : 'unidades (0 = sem piso)'}</span>
            </label>
            <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 4 }}>Quem não atingir esse mínimo aparece no pódio, mas não recebe o prêmio. Vale pra qualquer modelo.</div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button onClick={salvar} style={{ ...s.btn, background: '#0E7C5A' }}>{editId ? 'Salvar alterações' : 'Criar competição'}</button>
            <button onClick={() => { setForm(null); setEditId(null); }} style={s.btnSec}>Cancelar</button>
          </div>
        </div>
      )}

      {/* Lista */}
      {lista === null ? <div style={{ color: '#999', fontSize: 13 }}>carregando…</div>
        : lista.length === 0 ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Nenhuma competição criada ainda.{ehLanca ? ' Clique "+ Nova competição".' : ''}</div>
          : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {lista.map(c => {
                const sc = COMP_STATUS_COR[c.status] || ['#eee', '#666'];
                const modeloLbl = COMP_MODELOS.find(x => x[0] === c.premio_modelo)?.[1] || c.premio_modelo;
                return (
                  <div key={c.id} style={{ border: '1px solid #eef1f4', borderRadius: 10, padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>{c.nome}</span>
                      <span style={{ fontSize: 10.5, background: sc[0], color: sc[1], borderRadius: 10, padding: '2px 8px', fontWeight: 700 }}>{c.status}</span>
                      {c.vinculo_label && <span style={{ fontSize: 11, color: '#64748b' }}>{COMP_VINC.find(x => x[0] === c.vinculo_tipo)?.[1]}: <b>{c.vinculo_label}</b></span>}
                      <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                        <button onClick={() => setPodioId(podioId === c.id ? null : c.id)} style={{ ...s.btnMini, borderColor: '#BA8B2E', color: '#9a6f12' }}>🏆 {podioId === c.id ? 'fechar' : 'pódio'}</button>
                        {ehLanca && <>
                          {c.status !== 'ativa' && <button onClick={() => mudarStatus(c, 'ativa')} style={{ ...s.btnMini, ...s.btnMiniOk }}>ativar</button>}
                          {c.status === 'ativa' && <button onClick={() => mudarStatus(c, 'encerrada')} style={{ ...s.btnMini, ...s.btnMiniBad }}>encerrar</button>}
                          <button onClick={() => abrirEdit(c)} style={s.btnMini}>editar</button>
                          <button onClick={() => excluir(c)} style={{ ...s.btnMini, ...s.btnMiniBad }}>excluir</button>
                        </>}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 4 }}>
                      {(c.periodo_ini || '').slice(0, 10)} → {(c.periodo_fim || '').slice(0, 10)} · {c.escopo === 'rede' ? 'rede (pódio único)' : 'por loja'} · {c.publico} · {c.medida === 'crescimento' ? '📈 crescimento %' : c.medida === 'valor' ? 'R$' : 'unidades'} · {modeloLbl}
                      {c.medida === 'crescimento' && c.base_ini ? <span> · base {(c.base_ini || '').slice(0, 10)} → {(c.base_fim || '').slice(0, 10)}</span> : ''}
                      {c.premio_modelo === 'podio' && (c.premio_config.posicoes || []).length ? ' · ' + c.premio_config.posicoes.map(p => `${p.pos}º ${[Number(p.valor) > 0 ? brl(p.valor) : '', p.brinde ? '🎁 ' + p.brinde : ''].filter(Boolean).join(' + ') || '—'}`).join(' / ') : ''}
                      {c.min_para_valer ? ` · pra valer ≥ ${c.medida === 'valor' ? brl(c.min_para_valer) : Number(c.min_para_valer).toLocaleString('pt-BR') + ' un'}` : ''}
                    </div>
                    {podioId === c.id && <PodioCompeticao API={API} comp={c} onFechar={() => setPodioId(null)} />}
                  </div>
                );
              })}
            </div>
          )}
      <div style={{ ...s.info, marginTop: 10 }}>🏁 Cadastre a competição (vínculo, período, prêmio, piso) e clique <strong>🏆 pódio</strong> pra ver o ranking ao vivo do ERP. O pódio aparece em <strong>qualquer modelo</strong> de prêmio.</div>
    </div>
  );
}

const s = {
  wrap: { padding: '1rem', maxWidth: 1200, margin: '0 auto', fontFamily: 'system-ui, sans-serif' },
  titulo: { fontSize: 20, fontWeight: 700 }, sub: { fontSize: 12, color: '#666', marginBottom: 14 },
  card: { background: '#fff', border: '1px solid #edf0f4', borderRadius: 14, boxShadow: '0 1px 2px rgba(16,24,40,.05)', padding: '1rem', marginBottom: 10 },
  campo: { width: '100%', padding: '8px 10px', fontSize: 13, border: '1px solid #ddd', borderRadius: 8, boxSizing: 'border-box', marginBottom: 8 },
  item: { padding: '10px 0', borderBottom: '1px solid #f5f5f5' },
  tab: { fontSize: 12, padding: '6px 14px', border: '1px solid #ddd', borderRadius: 8, background: 'none', cursor: 'pointer', color: '#666' },
  tabAtiva: { background: '#111', color: '#fff', borderColor: '#111' },
  btn: { fontSize: 13, padding: '8px 14px', background: '#111', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' },
  btnSec: { fontSize: 13, padding: '8px 14px', background: 'none', color: '#666', border: '1px solid #ddd', borderRadius: 8, cursor: 'pointer' },
  btnMini: { fontSize: 11, padding: '5px 10px', background: '#fff', color: '#185FA5', border: '1px solid #185FA5', borderRadius: 6, cursor: 'pointer' },
  btnMiniOk: { color: '#3B6D11', borderColor: '#3B6D11' }, btnMiniBad: { color: '#993C1D', borderColor: '#993C1D' },
  info: { background: '#E6F1FB', borderLeft: '3px solid #185FA5', borderRadius: '0 8px 8px 0', padding: '10px 12px', fontSize: 12, color: '#185FA5', lineHeight: 1.6 },
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200, padding: 16 },
  modal: { background: '#fff', borderRadius: 14, padding: '1.25rem', maxWidth: 360, width: '100%', maxHeight: '90vh', overflowY: 'auto' },
};

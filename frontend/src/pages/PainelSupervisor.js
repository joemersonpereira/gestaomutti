import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import PainelGerente from './PainelGerente';
import { usePeriodo, CampoPeriodo } from '../components/Periodo';
import MultiLojaSelect from '../components/MultiLojaSelect';
import { UI } from '../components/ui';
import MeuSetor from './MeuSetor';

const corNota = n => (n == null ? '#999' : n >= 90 ? '#3B6D11' : n >= 75 ? '#BA7517' : '#993C1D');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export default function PainelSupervisor() {
  const { API } = useAuth();
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano] = useState(hoje.getFullYear());
  const [d, setD] = useState(null);
  const [carreg, setCarreg] = useState(false);
  const [aberta, setAberta] = useState(null);
  const [aba, setAba] = useState('rede');
  const carregar = useCallback(() => {
    setCarreg(true);
    API.get('/painel/supervisor', { params: { mes, ano } }).then(r => setD(r.data)).catch(() => setD(false)).finally(() => setCarreg(false));
  }, [API, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const brl = n => 'R$ ' + Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const rede = d && d.resumo_rede;

  if (d === false) return <div style={s.wrap}><div style={s.card}>Sem acesso.</div></div>;
  const criticas = (d?.lojas || []).filter(l => l.nota_geral < 75).length;

  return (
    <div style={s.wrap}>
      <div style={s.banner}>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ fontSize: 22, fontWeight: 800 }}>🌐 Painel de Supervisão</div>
          <div style={{ fontSize: 13, opacity: 0.9, marginTop: 2 }}>Todas as lojas — clique numa loja para abrir o painel completo do gerente.</div>
          {d && d.lojas && <div style={{ display: 'flex', gap: 18, marginTop: 12, flexWrap: 'wrap' }}>
            <div><div style={{ fontSize: 26, fontWeight: 800 }}>{d.media_rede}<span style={{ fontSize: 13, opacity: 0.7 }}>/100</span></div><div style={{ fontSize: 11, opacity: 0.8 }}>Nota média da rede</div></div>
            <div><div style={{ fontSize: 26, fontWeight: 800 }}>{criticas}</div><div style={{ fontSize: 11, opacity: 0.8 }}>Lojas abaixo de 75</div></div>
            <div><div style={{ fontSize: 26, fontWeight: 800 }}>{d.lojas.length}</div><div style={{ fontSize: 11, opacity: 0.8 }}>Lojas ativas</div></div>
            {rede && rede.vendido > 0 && (
              <div style={{ borderLeft: '1px solid rgba(255,255,255,.3)', paddingLeft: 18 }}>
                <div style={{ fontSize: 26, fontWeight: 800 }}>{brl(rede.vendido)}</div>
                <div style={{ fontSize: 11, opacity: 0.85 }}>Vendas do mês · rede{rede.pct != null ? ` · ${rede.pct}% da meta` : ''}{rede.pct_super != null ? ` · ${rede.pct_super}% da super` : ''}</div>
              </div>
            )}
          </div>}
        </div>
        <div style={s.bannerArt}>🏪</div>
        <label style={{ position: 'absolute', top: 16, right: 18, zIndex: 2 }}>
          <select value={mes} onChange={e => setMes(Number(e.target.value))} style={{ background: 'rgba(255,255,255,.2)', color: '#fff', border: '1px solid rgba(255,255,255,.4)', borderRadius: 8, padding: '5px 8px', fontSize: 12 }}>
            {MESES.map((m, i) => <option key={i} value={i + 1} style={{ color: '#333' }}>{m}/{ano}</option>)}
          </select>
        </label>
      </div>

      <div style={s.tabs}>
        {[['rede', '🌐 Rede'], ['metas', '🎯 Metas & alertas'], ['cadernos', '📒 Cadernos'], ['cmv', '📊 CMV'], ['meusetor', '🏆 Meu Setor'], ['checklist', '✅ Checklist'], ['campanhas', '📣 Campanhas'], ['conduta', '🧭 Conduta'], ['fechamento', '🏁 Fechamento']].map(([k, lbl]) => (
          <button key={k} onClick={() => setAba(k)} style={{ ...s.tab, ...(aba === k ? s.tabOn : {}) }}>{lbl}</button>
        ))}
      </div>

      {aba === 'metas' && <AbaMetas API={API} mes={mes} ano={ano} brl={brl} />}
      {aba === 'cadernos' && <AbaCadernos API={API} brl={brl} />}
      {aba === 'checklist' && <AbaChecklist API={API} mes={mes} ano={ano} />}
      {aba === 'campanhas' && <AbaCampanhas API={API} mes={mes} ano={ano} />}
      {aba === 'conduta' && <AbaConduta API={API} mes={mes} ano={ano} />}
      {aba === 'fechamento' && <AbaFechamento API={API} mes={mes} ano={ano} brl={brl} />}
      {aba === 'cmv' && <AbaCmv API={API} brl={brl} />}
      {aba === 'meusetor' && <div style={s.card}><MeuSetor embutido /></div>}

      {aba === 'rede' && <>
      {!d && <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Carregando rede…</div>}
      {d && d.lojas && d.lojas.map((l, i) => {
        const aberto = aberta === l.loja_id;
        return (
          <div key={l.loja_id} style={{ ...s.card, ...(i === 0 ? { borderLeft: '4px solid #FFD700' } : l.nota_geral < 75 ? { borderLeft: '4px solid #C0392B' } : { borderLeft: '4px solid #1E874B' }) }}>
            <div onClick={() => setAberta(aberto ? null : l.loja_id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{i === 0 ? '🥇 ' : ''}{l.loja}</div>
                {l.vendido > 0 && <div style={{ fontSize: 13, fontWeight: 700, color: l.pct == null ? '#334' : l.pct >= 100 ? '#1E874B' : l.pct >= 90 ? '#BA7517' : '#C0392B' }}>💰 {brl(l.vendido)} <span style={{ fontSize: 11, fontWeight: 600, color: '#999' }}>vendido{l.pct != null ? ` · ${l.pct}% da meta` : ''}</span></div>}
                <div style={{ fontSize: 11.5, color: '#999' }}>premiação {l.premio_pct}% {l.indicadores_abaixo > 0 ? `· ${l.indicadores_abaixo} indicador(es) abaixo` : '· tudo ok'}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 28, fontWeight: 800, color: corNota(l.nota_geral) }}>{l.nota_geral}</span>
                <span style={{ fontSize: 12, color: '#2E5C9E', fontWeight: 600 }}>{aberto ? '▲ fechar' : '▼ ver painel do gerente'}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {l.pilares.map(p => (
                <span key={p.id} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 6, background: '#f5f5f5', color: corNota(p.nota) }}>{p.nome}: {p.nota ?? '—'}</span>
              ))}
            </div>
            {aberto && (
              <div style={{ marginTop: 12, borderTop: '1px solid #f0f0f0', paddingTop: 4, background: '#FBFCFD', borderRadius: 10, margin: '12px -6px -6px', padding: '4px 6px 6px' }}>
                <PainelGerente lojaIdInicial={l.loja_id} embutido />
              </div>
            )}
          </div>
        );
      })}
      {carreg && d && <div style={{ fontSize: 12, color: '#999', textAlign: 'center' }}>atualizando…</div>}
      </>}
    </div>
  );
}

function KPI({ n, label, cor }) {
  return <div style={{ ...s.card, marginBottom: 0, minWidth: 150, flex: '1 1 150px', borderTop: '3px solid ' + (cor || '#1E874B') }}>
    <div style={{ fontSize: 26, fontWeight: 800, color: cor || '#13233a' }}>{n}</div>
    <div style={{ fontSize: 11.5, color: '#64748b' }}>{label}</div>
  </div>;
}

// 🎯 Acompanhamento de metas da rede (loja × vendedor), destacando quem está ABAIXO.
function AbaMetas({ API, mes, ano, brl }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(false);
  const [aberta, setAberta] = useState(null);
  useEffect(() => {
    setD(null); setErro(false);
    API.get('/painel/supervisor-metas', { params: { mes, ano } }).then(r => setD(r.data)).catch(() => setErro(true));
  }, [API, mes, ano]);
  const badge = st => {
    const m = { abaixo: ['Abaixo', '#C0392B', '#fdecea'], meta: ['Bateu meta', '#1E874B', '#e9f7ef'], super: ['🏆 Super', '#7c3aed', '#f3edfd'], sem: ['sem meta', '#94a3b8', '#f1f5f9'] }[st] || ['—', '#94a3b8', '#f1f5f9'];
    return <span style={{ background: m[2], color: m[1], borderRadius: 6, padding: '2px 10px', fontSize: 11.5, fontWeight: 800, whiteSpace: 'nowrap' }}>{m[0]}</span>;
  };
  const un = (v, isUn) => v ? (isUn ? v + ' un' : brl(v)) : '—';
  if (erro) return <div style={s.card}>Não foi possível carregar o acompanhamento das metas.</div>;
  if (!d) return <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Carregando metas da rede…</div>;
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <KPI n={d.resumo.lojas_abaixo} label="Lojas abaixo da meta" cor="#C0392B" />
        <KPI n={d.resumo.vendedores_abaixo} label="Vendedores abaixo" cor="#C0392B" />
        <KPI n={d.resumo.lojas_com_meta} label={`Lojas com meta (de ${d.resumo.lojas_total})`} cor="#1E874B" />
      </div>
      {d.lojas.map(l => {
        const aberto = aberta === l.loja_id;
        const cor = l.status === 'abaixo' ? '#C0392B' : l.status === 'super' ? '#7c3aed' : l.status === 'meta' ? '#1E874B' : '#cbd5e1';
        return (
          <div key={l.loja_id} style={{ ...s.card, borderLeft: '4px solid ' + cor }}>
            <div onClick={() => setAberta(aberto ? null : l.loja_id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{l.loja_nome} <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 500 }}>{l.cidade}</span></div>
                <div style={{ fontSize: 12.5, color: '#64748b' }}>💰 {brl(l.vendido)} {l.meta > 0 ? <>· meta {brl(l.meta)}{l.super > 0 ? ` · super ${brl(l.super)}` : ''} · <b style={{ color: cor }}>{l.pct}%</b></> : '· loja sem meta no mês'}{l.abaixo > 0 ? <> · <b style={{ color: '#C0392B' }}>{l.abaixo} vendedor(es) abaixo</b></> : (l.com_meta > 0 ? ' · equipe ok' : '')}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>{badge(l.status)}<span style={{ fontSize: 12, color: '#2E5C9E', fontWeight: 600 }}>{l.com_meta ? (aberto ? '▲ fechar' : '▼ vendedores') : ''}</span></div>
            </div>
            {aberto && l.com_meta > 0 && (
              <div style={{ marginTop: 10, overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead><tr style={{ color: '#7a8a8c' }}>{['Vendedor', 'Vendido', 'Meta', 'Super', '%', 'Status'].map((h, i) => <th key={h} style={{ padding: '4px 8px', textAlign: i ? 'right' : 'left', fontWeight: 700 }}>{h}</th>)}</tr></thead>
                  <tbody>{l.vendedores.map(v => (
                    <tr key={v.colaborador_id} style={{ borderTop: '1px solid #f1f3f5', background: v.status === 'abaixo' ? '#fdf3f2' : 'transparent' }}>
                      <td style={{ padding: '4px 8px', fontWeight: 600 }}>{v.nome}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right', fontWeight: 700 }}>{un(v.vendido, v.unidade)}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right', color: '#64748b' }}>{un(v.meta, v.unidade)}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right', color: '#64748b' }}>{un(v.super, v.unidade)}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right', fontWeight: 700, color: v.status === 'abaixo' ? '#C0392B' : v.status === 'super' ? '#7c3aed' : v.status === 'meta' ? '#1E874B' : '#cbd5e1' }}>{v.pct != null ? v.pct + '%' : '—'}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right' }}>{badge(v.status)}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Mini-ranking de uma dimensão do caderno (loja / vendedor / caixa) com barra.
function Quebra({ titulo, itens, brl, un }) {
  const max = itens && itens.length ? Math.max(...itens.map(i => i.valor), 1) : 1;
  return (
    <div style={{ background: '#fff', border: '1px solid #e8efec', borderRadius: 8, padding: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 6, color: '#334155' }}>{titulo}</div>
      {(!itens || !itens.length) ? <div style={{ fontSize: 12, color: '#94a3b8' }}>Sem venda no período.</div> :
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {itens.slice(0, 12).map((i, k) => (
            <div key={k}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, gap: 8 }}>
                <span title={i.rotulo} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.rotulo}</span>
                <span style={{ fontWeight: 700, whiteSpace: 'nowrap', color: '#334155' }}>{brl(i.valor)} · {un(i.unidades)} un</span>
              </div>
              <div style={{ height: 5, borderRadius: 4, background: '#eef2f0', marginTop: 2 }}><div style={{ height: 5, borderRadius: 4, width: `${Math.round(i.valor / max * 100)}%`, background: '#2E5C9E' }} /></div>
            </div>
          ))}
        </div>}
    </div>
  );
}

// 📒 Venda por CADERNO de oferta (curado pelo supervisor) — R$ + unidades, loja/rede + período.
// Clique numa linha abre a quebra por loja / vendedor / caixa (drill-down ao vivo do ERP).
function AbaCadernos({ API, brl }) {
  const per = usePeriodo('mes_atual');
  const [lojas, setLojas] = useState(''); // CSV ('' = todas)
  const [sel, setSel] = useState(null);       // cadernos selecionados: null=carregando, []=nenhum
  const [dados, setDados] = useState(null);   // resultado da apuração (null = ainda NÃO apurado)
  const [apurando, setApurando] = useState(false);
  const [erro, setErro] = useState(false);
  const [gerindo, setGerindo] = useState(false);
  const [aberto, setAberto] = useState(null);   // caderno_id expandido (drill-down loja/vendedor/caixa)
  const [det, setDet] = useState({});            // caderno_id -> {porLoja,porVendedor,porCaixa} | 'load' | 'erro'

  const paramsAtuais = useCallback(() => {
    const p = per.params.ini ? { de: per.params.ini, ate: per.params.fim } : { dias: per.params.dias };
    if (lojas) p.lojas = lojas;
    return p;
  }, [per.params, lojas]);

  // Abrir a aba (ou trocar período/loja) carrega SÓ a seleção (banco local, sem ERP) e NÃO apura.
  // A apuração só roda quando o usuário manda — botão Apurar ou ao salvar a seleção. (Joe 2026-12-10)
  const carregarSel = useCallback(() => {
    setSel(null); setDados(null); setErro(false); setApurando(false); setAberto(null); setDet({});
    API.get('/painel/sup-cadernos', { params: { so_selecao: 1 }, timeout: 12000 })
      .then(r => setSel((r.data && r.data.selecionados) || []))
      .catch(() => setSel([]));
  }, [API]);
  useEffect(() => { carregarSel(); }, [carregarSel, per.params, lojas]);

  const apurar = useCallback(() => {
    if (!per.params) return;
    setDados(null); setErro(false); setApurando(true); setAberto(null); setDet({});
    API.get('/painel/sup-cadernos/venda', { params: paramsAtuais(), timeout: 30000 })
      .then(r => setDados(r.data)).catch(() => setErro(true)).then(() => setApurando(false));
  }, [API, per.params, paramsAtuais]);

  const abrir = (cadId) => {
    if (aberto === cadId) { setAberto(null); return; }
    setAberto(cadId);
    if (!det[cadId]) {
      setDet(s => ({ ...s, [cadId]: 'load' }));
      API.get('/painel/sup-cadernos/detalhe', { params: { ...paramsAtuais(), caderno: cadId }, timeout: 30000 })
        .then(r => setDet(s => ({ ...s, [cadId]: r.data }))).catch(() => setDet(s => ({ ...s, [cadId]: 'erro' })));
    }
  };

  const maxVal = dados && dados.cadernos && dados.cadernos.length ? Math.max(...dados.cadernos.map(c => c.valor), 1) : 1;
  const un = n => Number(n || 0).toLocaleString('pt-BR');

  return (
    <div>
      <div style={{ ...s.card, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <CampoPeriodo {...per} diasOpc={[7, 15, 30, 60]} />
        <label style={UI.fld}>Lojas<MultiLojaSelect value={lojas} onChange={setLojas} compact /></label>
        <button onClick={() => setGerindo(true)} style={{ ...s.tab, marginLeft: 'auto' }}>⚙️ Selecionar cadernos</button>
      </div>

      {gerindo && <GerirCadernos API={API} onFechar={salvou => { setGerindo(false); if (salvou) { carregarSel(); apurar(); } }} />}

      {erro && <div style={{ ...s.card, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ color: '#b45309' }}>⚠️ Não consegui apurar a venda por caderno agora (ERP fora ou lento).</span>
        <button onClick={apurar} style={{ ...s.tab, marginLeft: 'auto' }}>🔄 Tentar de novo</button>
      </div>}
      {!erro && apurando && <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Apurando venda por caderno…</div>}
      {!erro && !apurando && !dados && (!sel || !sel.length) && (
        <div style={{ ...s.card, textAlign: 'center', color: '#64748b', padding: '28px 1rem' }}>
          <div style={{ fontSize: 24, marginBottom: 6 }}>📒</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>Escolha o caderno de oferta</div>
          <div style={{ fontSize: 12.5, marginTop: 4, marginBottom: 14 }}>Selecione 1 ou mais cadernos ativos do ERP para apurar a venda por loja/vendedor/caixa.</div>
          <button onClick={() => setGerindo(true)} style={{ ...s.tab, ...s.tabOn, fontSize: 14, padding: '9px 20px' }}>⚙️ Selecionar cadernos</button>
        </div>
      )}
      {!erro && !apurando && !dados && sel && sel.length > 0 && (
        <div style={{ ...s.card, padding: '18px 1rem' }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>{sel.length} caderno{sel.length > 1 ? 's' : ''} selecionado{sel.length > 1 ? 's' : ''}:</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {sel.map(c => <span key={c.id} style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 14, background: '#f1f9f5', border: '1px solid #cdeadd', color: '#1E874B' }}>{c.nome}</span>)}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button onClick={apurar} style={{ ...s.tab, ...s.tabOn, fontSize: 14, padding: '9px 18px' }}>📊 Apurar venda</button>
            <button onClick={() => setGerindo(true)} style={{ ...s.tab }}>⚙️ Mudar cadernos</button>
            <span style={{ fontSize: 11.5, color: '#94a3b8' }}>só apura quando você clicar — não roda sozinho.</span>
          </div>
        </div>
      )}
      {!erro && !apurando && dados && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <KPI n={brl(dados.total.valor)} label={`Venda dos cadernos${dados.periodo ? ` · ${dados.periodo.de} → ${dados.periodo.ate}` : ''}`} />
            <KPI n={un(dados.total.unidades)} label="Unidades vendidas" cor="#2E5C9E" />
            <KPI n={dados.cadernos.length} label="Cadernos acompanhados" cor="#7c3aed" />
          </div>
          <div style={s.card}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr style={{ color: '#7a8a8c' }}>{['Caderno de oferta', 'Venda (R$)', 'Unidades', ''].map((h, i) => <th key={i} style={{ padding: '6px 8px', textAlign: i === 0 ? 'left' : i === 3 ? 'left' : 'right', fontWeight: 700 }}>{h}</th>)}</tr></thead>
                <tbody>{dados.cadernos.map(c => {
                  const ab = aberto === c.caderno_id; const d = det[c.caderno_id];
                  return (<React.Fragment key={c.caderno_id}>
                    <tr onClick={() => abrir(c.caderno_id)} style={{ borderTop: '1px solid #f1f3f5', cursor: 'pointer', background: ab ? '#f6faf8' : 'transparent' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 600 }}><span style={{ color: '#1E874B', marginRight: 6 }}>{ab ? '▾' : '▸'}</span>{c.nome}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>{brl(c.valor)}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: '#64748b' }}>{un(c.unidades)} un</td>
                      <td style={{ padding: '6px 8px', width: 120 }}><div style={{ height: 8, borderRadius: 5, background: '#eef2f0' }}><div style={{ height: 8, borderRadius: 5, width: `${Math.round(c.valor / maxVal * 100)}%`, background: '#1E874B' }} /></div></td>
                    </tr>
                    {ab && <tr><td colSpan={4} style={{ padding: '2px 8px 14px', background: '#f6faf8' }}>
                      {d === 'load' && <div style={{ color: '#888', padding: '8px 2px' }}>Apurando loja / vendedor / caixa…</div>}
                      {d === 'erro' && <div style={{ color: '#b45309', padding: '8px 2px' }}>Não foi possível detalhar este caderno agora.</div>}
                      {d && d !== 'load' && d !== 'erro' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                        <Quebra titulo="🏪 Por loja" itens={d.porLoja} brl={brl} un={un} />
                        <Quebra titulo="🧑‍⚕️ Por vendedor" itens={d.porVendedor} brl={brl} un={un} />
                        <Quebra titulo="🧾 Por caixa" itens={d.porCaixa} brl={brl} un={un} />
                      </div>}
                    </td></tr>}
                  </React.Fragment>);
                })}</tbody>
              </table>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>Venda dos itens de cada caderno (pela embalagem) no período e nas lojas selecionadas — ao vivo do ERP. <b>Clique num caderno</b> para ver a quebra por loja, vendedor e caixa.</div>
          </div>
        </>
      )}
    </div>
  );
}

// Modal p/ o supervisor escolher QUAIS cadernos de oferta aparecem (seleção separada, migr 453).
function GerirCadernos({ API, onFechar }) {
  const [disp, setDisp] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [nomes, setNomes] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState('');
  const [fonte, setFonte] = useState(null); // {stale, atualizado_em, erro} — estado do ERP p/ explicar na tela
  useEffect(() => {
    // Lista do ERP: chamada PURA a /vendas/cadernos-oferta — EXATAMENTE como a tela de Competições
    // (Gamificação), que funciona. SEM timeout (ERP lento não corta) e DESACOPLADA da seleção: a lista
    // aparece assim que chega, não espera o resto. ERP fora → o cache serve o último salvo. (Joe 2026-12-10)
    API.get('/vendas/cadernos-oferta')
      .then(r => { setDisp(r.data.cadernos || []); setFonte({ stale: !!(r.data.cache && r.data.cache.stale), atualizado_em: r.data.cache && r.data.cache.atualizado_em, erro: false }); setNomes(nm => { const m = { ...nm }; (r.data.cadernos || []).forEach(x => { m[String(x.id)] = x.nome; }); return m; }); })
      // Guarda a causa REAL (status + mensagem). Só é "ERP fora" quando o backend devolve 502/ERP indisponível;
      // qualquer outro erro (403, 404 de versão não publicada, timeout, rede) aparece como ele é. (Joe 2026-12-10)
      .catch(e => { const st = e && e.response && e.response.status; const bodyErro = e && e.response && e.response.data && e.response.data.erro; const ehErp = st === 502 || /erp/i.test(String(bodyErro || '')); setDisp([]); setFonte({ erro: true, ehErp, status: st || null, msg: bodyErro || (e && e.code === 'ECONNABORTED' ? 'a busca demorou demais (timeout)' : (e && e.message)) || 'falha desconhecida' }); });
    // Seleção (banco local) — independente; só marca os já escolhidos.
    API.get('/painel/sup-cadernos', { params: { so_selecao: 1 } })
      .then(r => { const selec = r.data.selecionados || []; setSel(new Set(selec.map(x => String(x.id)))); setNomes(nm => { const m = { ...nm }; selec.forEach(x => { m[String(x.id)] = x.nome; }); return m; }); })
      .catch(() => {});
  }, [API]);
  const qdo = s => { s = String(s || ''); return s.length >= 16 ? `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}` : s; };
  const toggle = id => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  // A seleção já salva (banco local) aparece MESMO com o ERP fora — pega os ids escolhidos que não vieram
  // na lista viva do ERP e mostra pelo nome guardado. Assim o supervisor nunca "perde" o que já marcou. (Joe 2026-12-10)
  const extras = disp ? [...sel].filter(id => !disp.some(c => String(c.id) === id)).map(id => ({ id, nome: nomes[id] || ('Caderno ' + id), _salvo: true })) : [];
  const linhas = [...(disp || []), ...extras];
  const salvar = () => {
    setSalvando(true); setMsg('');
    const cadernos = [...sel].map(id => ({ id, nome: nomes[id] || '' }));
    // salvar é só banco local (rápido) — teto de 15s só por segurança; mostra o erro em vez de travar calado.
    API.post('/painel/sup-cadernos', { cadernos }, { timeout: 15000 })
      .then(() => onFechar(true))
      .catch(e => { setSalvando(false); setMsg(e?.response?.data?.erro || (e?.code === 'ECONNABORTED' ? 'Demorou demais para salvar — tente de novo.' : 'Não consegui salvar a seleção. Tente de novo.')); });
  };
  return (
    <div onClick={() => onFechar(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,30,25,.45)', zIndex: 60, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '6vh 1rem', overflowY: 'auto' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, maxWidth: 560, width: '100%', padding: 18, boxShadow: '0 12px 40px rgba(0,0,0,.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>📒 Selecionar cadernos de oferta</div>
          <button onClick={() => onFechar(false)} style={{ marginLeft: 'auto', border: 'none', background: 'transparent', fontSize: 20, cursor: 'pointer', color: '#94a3b8' }}>×</button>
        </div>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>Escolha quais cadernos ativos do ERP aparecem na venda por caderno. ({sel.size} selecionado{sel.size === 1 ? '' : 's'})</div>
        {/* UM aviso só. Stale (lista servida do cache) = ERP fora com dados antigos; erro real = mostra a causa. */}
        {fonte && fonte.stale && !fonte.erro && <div style={{ fontSize: 12, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8, padding: '7px 10px', marginBottom: 8 }}>📴 ERP fora agora{fonte.atualizado_em ? ` (última conexão ${qdo(fonte.atualizado_em)})` : ''} — mostrando a última lista salva. Reabra quando voltar pra atualizar.</div>}
        {fonte && fonte.erro && linhas.length > 0 && <div style={{ fontSize: 12, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8, padding: '7px 10px', marginBottom: 8 }}>⚠️ Não atualizei a lista agora ({fonte.ehErp ? 'ERP fora' : fonte.msg}) — mostrando a sua seleção já salva.</div>}
        {disp === null ? <div style={{ color: '#888', fontSize: 13 }}>carregando cadernos do ERP…</div>
          : !linhas.length ? <div style={{ fontSize: 13, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8, padding: '10px 12px' }}>{(fonte && fonte.erro) ? (fonte.ehErp ? <>📴 <b>ERP fora agora</b> — não consegui trazer os cadernos{fonte.atualizado_em ? ` (última conexão: ${qdo(fonte.atualizado_em)})` : ''}. Assim que o ERP voltar, reabra esta janela.</> : <>⚠️ <b>Não consegui listar os cadernos</b>{fonte.status ? ` (erro ${fonte.status})` : ''}: {fonte.msg}. {fonte.status === 404 ? 'Parece versão desatualizada — atualize a página (Ctrl+Shift+R).' : 'Tente reabrir em instantes.'}</>) : 'Nenhum caderno ativo encontrado no ERP.'}</div>
            : <div style={{ maxHeight: '48vh', overflowY: 'auto', border: '1px solid #eef0f4', borderRadius: 10 }}>
              {linhas.map(c => { const id = String(c.id); const on = sel.has(id); return (
                <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderBottom: '1px solid #f4f6f8', cursor: 'pointer', background: on ? '#f1f9f5' : '#fff' }}>
                  <input type="checkbox" checked={on} onChange={() => toggle(id)} />
                  <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{c.nome}</span>
                  <span style={{ fontSize: 10.5, color: '#94a3b8' }}>{c._salvo ? 'salvo · ERP fora' : `${c.ini}→${c.fim} · ${c.itens} itens`}</span>
                </label>); })}
            </div>}
        {msg && <div style={{ fontSize: 12.5, color: '#C0392B', background: '#fdecea', border: '1px solid #f0c4c0', borderRadius: 8, padding: '7px 10px', marginTop: 10 }}>⚠️ {msg}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
          <button onClick={() => onFechar(false)} style={{ ...s.tab }}>cancelar</button>
          <button onClick={salvar} disabled={salvando} style={{ ...s.tab, ...s.tabOn, opacity: salvando ? 0.6 : 1 }}>{salvando ? 'salvando…' : 'Salvar seleção'}</button>
        </div>
      </div>
    </div>
  );
}

// Grade DIÁRIA reutilizável (loja × dias do mês). Clique cicla vazio→✓→✗. `tipo` define o
// indicador alimentado; `icoOk/icoRuim/legenda/rotuloPct` ajustam o sentido (checklist feito/
// não feito; tarefas sem atraso/com atraso).
// refId/refNome: quando a validação é de um ITEM específico (ex.: cada ação de loja = sup_acao.id),
// a grade filtra e grava só as marcas daquele item. Sem refId, é a validação única do tipo (checklist).
function GradeDiaria({ API, mes, ano, tipo, titulo, legenda, icoOk, icoRuim, rotuloPct, refId = null, refNome = null }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(false);
  const [ov, setOv] = useState({});
  const carregar = useCallback(() => {
    setD(null); setErro(false); setOv({});
    API.get('/painel/sup-validacao', { params: { tipo, mes, ano } }).then(r => setD(r.data)).catch(() => setErro(true));
  }, [API, tipo, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const pad = n => String(n).padStart(2, '0');
  const dias = new Date(ano, mes, 0).getDate();
  const hojeISO = new Date().toISOString().slice(0, 10);
  const marcas = useMemo(() => { const m = {}; (d && d.marcas || [])
    .filter(x => refId == null || String(x.ref_id) === String(refId))
    .forEach(x => { m[`${x.loja_id}|${x.data}`] = x.valor; }); return m; }, [d, refId]);
  const valorDe = (loja, data) => { const k = `${loja}|${data}`; return k in ov ? ov[k] : marcas[k]; };
  const ciclar = (loja, data) => {
    if (data > hojeISO) return;
    const atual = valorDe(loja, data);
    const prox = atual === undefined ? 100 : atual === 100 ? 0 : undefined;
    setOv(o => ({ ...o, [`${loja}|${data}`]: prox }));
    const corpo = { loja_id: loja, tipo, data };
    if (refId != null) { corpo.ref_id = refId; corpo.ref_nome = refNome; }
    if (prox === undefined) API.post('/painel/sup-validacao', { ...corpo, remover: true }).catch(() => {});
    else API.post('/painel/sup-validacao', { ...corpo, valor: prox }).catch(() => {});
  };
  if (erro) return <div style={s.card}>Não foi possível carregar o validador.</div>;
  if (!d) return <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Carregando calendário…</div>;
  const diasArr = Array.from({ length: dias }, (_, i) => i + 1);
  const cel = { width: 26, minWidth: 26, textAlign: 'center', fontSize: 11, padding: '3px 0', cursor: 'pointer', borderRight: '1px solid #f3f5f7', userSelect: 'none' };
  return (
    <div style={s.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>{titulo}</div>
        <span style={{ fontSize: 11.5, color: '#94a3b8' }}>{legenda}</span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 11.5 }}>
          <thead><tr style={{ color: '#7a8a8c' }}>
            <th style={{ position: 'sticky', left: 0, background: '#fff', textAlign: 'left', padding: '4px 8px', minWidth: 150 }}>Loja</th>
            {diasArr.map(dia => { const dow = new Date(ano, mes - 1, dia).getDay(); return <th key={dia} style={{ ...cel, fontWeight: 600, color: dow === 0 || dow === 6 ? '#b06a2e' : '#7a8a8c' }}>{dia}</th>; })}
            <th style={{ padding: '4px 8px', textAlign: 'right', minWidth: 54 }}>{rotuloPct}</th>
          </tr></thead>
          <tbody>{d.lojas.map(l => {
            let bons = 0, marcados = 0;
            const cells = diasArr.map(dia => {
              const data = `${ano}-${pad(mes)}-${pad(dia)}`;
              const v = valorDe(l.id, data);
              if (v !== undefined) { marcados++; if (v >= 100) bons++; }
              const futuro = data > hojeISO;
              const ic = v === undefined ? '·' : v >= 100 ? icoOk : icoRuim;
              const cor = v === undefined ? '#cbd5e1' : v >= 100 ? '#1E874B' : '#C0392B';
              return <td key={dia} onClick={() => ciclar(l.id, data)} style={{ ...cel, color: cor, fontWeight: v !== undefined ? 800 : 400, cursor: futuro ? 'default' : 'pointer', opacity: futuro ? 0.35 : 1, background: v === 0 ? '#fdf3f2' : v >= 100 ? '#f1f9f5' : 'transparent' }}>{ic}</td>;
            });
            const pct = marcados ? Math.round(bons / marcados * 100) : null;
            return <tr key={l.id} style={{ borderTop: '1px solid #f1f3f5' }}>
              <td style={{ position: 'sticky', left: 0, background: '#fff', padding: '4px 8px', fontWeight: 600, whiteSpace: 'nowrap' }}>{l.nome}</td>
              {cells}
              <td style={{ padding: '4px 8px', textAlign: 'right', fontWeight: 800, color: pct == null ? '#cbd5e1' : pct >= 95 ? '#1E874B' : pct >= 80 ? '#BA7517' : '#C0392B' }}>{pct == null ? '—' : pct + '%'}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

// ✅ Aba Checklist — duas grades diárias: checklist executado + tarefas/avisos atrasados.
function AbaChecklist({ API, mes, ano }) {
  return (
    <div>
      <GradeDiaria API={API} mes={mes} ano={ano} tipo="checklist"
        titulo="✅ Validador de checklist" icoOk="✓" icoRuim="✗" rotuloPct="% feito"
        legenda={<>clique no dia: vazio → ✓ feito → ✗ não feito. Alimenta o indicador <b>Checklist</b> do gerente.</>} />
      <GradeDiaria API={API} mes={mes} ano={ano} tipo="tarefas"
        titulo="📋 Tarefas e avisos atrasados" icoOk="✓" icoRuim="⚠" rotuloPct="% em dia"
        legenda={<>clique no dia: vazio → ✓ tudo em dia → ⚠ tem tarefa/aviso atrasado. Alimenta o indicador <b>Tarefas no prazo</b>.</>} />
    </div>
  );
}

// 📣 Validador de CAMPANHAS + ENGAJAMENTO, tudo a partir do CALENDÁRIO de Marketing (Joe 2026-12-10).
// Para cada campanha/data que vem do calendário, por loja marca-se EXECUÇÃO (sim/não) e ENGAJAMENTO
// (sim/não), de uma vez só. Execução → indicador "campanhas_cumpridas"; Engajamento → "acoes_sup"
// (Organização). Não há mais lista separada de "ações de loja": é tudo pelo calendário.
function AbaCampanhas({ API, mes, ano }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(false);
  const [engMarks, setEngMarks] = useState([]); // marcas de ENGAJAMENTO (tipo='acao', ref_id=evento, data=ocorrência)
  const [ov, setOv] = useState({}); // overlay otimista: `${campo}|${loja}|${ev}|${data}` -> valor|undefined
  const pad = n => String(n).padStart(2, '0');
  const carregar = useCallback(() => {
    setD(null); setErro(false); setOv({});
    API.get('/painel/sup-validacao', { params: { tipo: 'campanha', mes, ano } }).then(r => setD(r.data)).catch(() => setErro(true));
    API.get('/painel/sup-validacao', { params: { tipo: 'acao', mes, ano } }).then(r => setEngMarks(r.data.marcas || [])).catch(() => setEngMarks([]));
  }, [API, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  // chaves por loja + evento + DATA da ocorrência (cada semana/data é uma marca própria)
  const marcasCamp = useMemo(() => { const m = {}; (d && d.marcas || []).forEach(x => { m[`${x.loja_id}|${x.ref_id}|${x.data}`] = x.valor; }); return m; }, [d]);
  const marcasEng = useMemo(() => { const m = {}; engMarks.forEach(x => { m[`${x.loja_id}|${x.ref_id}|${x.data}`] = x.valor; }); return m; }, [engMarks]);
  const gruposCamp = useMemo(() => {
    const g = [], idx = {};
    (d && d.eventos || []).forEach(o => {
      if (!(o.id in idx)) { idx[o.id] = g.length; g.push({ id: o.id, nome: o.nome, tipo: o.tipo, recorrencia: o.recorrencia, lojas: o.lojas || [], ocorr: [] }); }
      g[idx[o.id]].ocorr.push(o);
    });
    g.forEach(x => x.ocorr.sort((a, b) => String(a.data).localeCompare(String(b.data))));
    return g;
  }, [d]);
  // valor efetivo (overlay otimista > marca salva). campo: 'camp' (execução) | 'eng' (engajamento)
  const valDe = (campo, base, loja, ev, data) => { const k = `${campo}|${loja}|${ev}|${data}`; return k in ov ? ov[k] : base[`${loja}|${ev}|${data}`]; };
  // vazio → ✓ Sim (100) → ✗ Não (0) → vazio. tipo='campanha' (execução) ou 'acao' (engajamento).
  const toggle = (campo, tipo, loja, ev, data, nome) => {
    const base = campo === 'camp' ? marcasCamp : marcasEng;
    const atual = valDe(campo, base, loja, ev, data);
    const prox = atual === undefined ? 100 : atual === 100 ? 0 : undefined;
    setOv(o => ({ ...o, [`${campo}|${loja}|${ev}|${data}`]: prox }));
    const corpo = { loja_id: loja, tipo, data, ref_id: ev };
    if (prox === undefined) API.post('/painel/sup-validacao', { ...corpo, remover: true }).catch(() => {});
    else API.post('/painel/sup-validacao', { ...corpo, ref_nome: nome, valor: prox }).catch(() => {});
  };
  if (erro) return <div style={s.card}>Não foi possível carregar o calendário de campanhas.</div>;
  if (!d) return <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Carregando campanhas do mês…</div>;
  const lojaChip = (on, cor) => ({ fontSize: 11, fontWeight: 700, padding: '4px 9px', borderRadius: 14, cursor: 'pointer', border: `1px solid ${on === undefined ? '#d7e3dd' : cor}`, background: on === undefined ? '#fff' : on >= 100 ? '#e9f7ef' : '#fdecea', color: on === undefined ? '#8aa' : cor });
  const rotulo = { fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 3 };
  const linhaChips = (campo, tipo, ev, oc, lojasPart, base) => (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {lojasPart.map(l => { const on = valDe(campo, base, l.id, ev.id, oc.data); return (
        <button key={l.id} onClick={() => toggle(campo, tipo, l.id, ev.id, oc.data, campo === 'eng' ? `Engajamento: ${ev.nome}` : ev.nome)} style={lojaChip(on, on >= 100 ? '#1E874B' : '#C0392B')}>
          {on === undefined ? '' : on >= 100 ? '✓ ' : '✗ '}{l.nome}</button>); })}
    </div>
  );
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const fmtDia = sdata => { if (!sdata) return ''; const [y, m, dd] = sdata.split('-').map(Number); return `${WD[new Date(y, m - 1, dd).getDay()]} ${pad(dd)}/${pad(m)}`; };
  return (
    <div>
      <div style={s.card}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 2 }}>📣 Execução & engajamento <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 500 }}>· do calendário de Marketing — por campanha/data, marque em cada loja a <b>Execução</b> e o <b>Engajamento</b> (Sim/Não)</span></div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>toque na loja: vazio → <b style={{ color: '#1E874B' }}>✓ Sim</b> → <b style={{ color: '#C0392B' }}>✗ Não</b> → vazio. Execução alimenta <b>Campanhas</b>; Engajamento alimenta <b>Organização</b>.</div>
        {!gruposCamp.length && <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 8 }}>Nenhuma campanha/evento no calendário deste mês.</div>}
        {gruposCamp.map(ev => {
          const lojasPart = ev.lojas.length ? d.lojas.filter(l => ev.lojas.includes(l.id)) : d.lojas;
          return (
            <div key={ev.id} style={{ borderTop: '1px solid #f1f3f5', padding: '10px 0' }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{ev.nome}
                <span style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 500 }}> · {ev.tipo}{ev.recorrencia && ev.recorrencia !== 'unico' ? ` · ${ev.recorrencia}` : ''}</span>
                {ev.lojas.length > 0 && <span style={{ fontSize: 10.5, color: '#0E7C5A', fontWeight: 600 }}> · só {lojasPart.length} loja{lojasPart.length > 1 ? 's' : ''}</span>}
              </div>
              {ev.ocorr.map(oc => (
                <div key={oc.data} style={{ marginTop: 8, paddingLeft: 8, borderLeft: '2px solid #eef2f0' }}>
                  <div style={{ fontSize: 11.5, color: '#334155', fontWeight: 700, marginBottom: 5 }}>🗓️ {fmtDia(oc.data)}</div>
                  <div style={{ marginBottom: 7 }}><div style={rotulo}>Execução</div>{linhaChips('camp', 'campanha', ev, oc, lojasPart, marcasCamp)}</div>
                  <div><div style={rotulo}>Engajamento</div>{linhaChips('eng', 'acao', ev, oc, lojasPart, marcasEng)}</div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 📲 Link público do colaborador (acesso por CPF, sem senha) — o gestor copia e envia.
// O colaborador abre, digita o CPF e vê metas/indicadores/premiação do mês.
function LinkColaborador() {
  const url = (typeof window !== 'undefined' ? window.location.origin : '') + '/meus-alvos.html';
  const [ok, setOk] = useState(false);
  const copiar = () => {
    const done = () => { setOk(true); setTimeout(() => setOk(false), 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(done);
    else { try { const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); document.body.removeChild(t); } catch (e) { /* noop */ } done(); }
  };
  return (
    <div style={{ ...s.card, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderLeft: '4px solid #0E7C5A' }}>
      <div style={{ flex: 1, minWidth: 200 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>📲 Meus Alvos — link do colaborador</div>
        <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Envie este link. O colaborador abre, digita o CPF (sem senha, só com o ponto aberto) e vê a meta, os indicadores (inclusive conduta) e a premiação prevista dele.</div>
        <code style={{ fontSize: 11.5, color: '#0b6349', wordBreak: 'break-all' }}>{url}</code>
      </div>
      <button onClick={copiar} style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: ok ? '#1E874B' : '#0E7C5A', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>{ok ? '✓ Copiado' : 'Copiar link'}</button>
    </div>
  );
}

// 🧭 Conduta — o SUPERVISOR lança as ocorrências (atraso/horário, tarefa atrasada, etc.).
// Conduta começa em 100 no mês e cada lançamento baixa pela dedução do motivo; é o 5º
// indicador da trava dos 5% do vendedor. Já conta na hora (sem ciência, sem RH);
// excluir um lançamento = deixa de contar. Motivos e deduções são cadastráveis.
function AbaConduta({ API, mes, ano }) {
  const pad = n => String(n).padStart(2, '0');
  const hoje = new Date();
  const ehMesAtual = hoje.getFullYear() === ano && hoje.getMonth() + 1 === mes;
  const [loja, setLoja] = useState('');
  const [data, setData] = useState(`${ano}-${pad(mes)}-${pad(ehMesAtual ? hoje.getDate() : 1)}`);
  const [motivo, setMotivo] = useState('');
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(false);
  const [cad, setCad] = useState(false);
  const [novo, setNovo] = useState({ motivo: '', deducao: 10 });
  useEffect(() => { setData(`${ano}-${pad(mes)}-${pad(ehMesAtual ? hoje.getDate() : 1)}`); }, [mes, ano]); // eslint-disable-line
  const carregar = useCallback(() => {
    setErro(false);
    API.get('/painel/sup-conduta', { params: { mes, ano, loja } })
      .then(r => { setD(r.data); setMotivo(m => m || (r.data.motivos[0] ? String(r.data.motivos[0].id) : '')); })
      .catch(() => setErro(true));
  }, [API, mes, ano, loja]);
  useEffect(() => { carregar(); }, [carregar]);
  const lancar = colab => {
    if (!motivo) return alert('Selecione um motivo.');
    API.post('/painel/sup-conduta', { loja_id: loja, colaborador_id: colab, motivo_id: Number(motivo), data })
      .then(() => carregar()).catch(e => alert(e.response?.data?.erro || 'Falha ao lançar.'));
  };
  const excluir = id => { if (!window.confirm('Excluir este lançamento? A partir daí ele deixa de contar na conduta.')) return; API.delete('/painel/sup-conduta/' + id).then(() => carregar()).catch(() => {}); };
  const salvarMotivo = () => {
    if (!novo.motivo.trim()) return;
    API.post('/painel/sup-conduta/motivos', novo).then(r => { setD(x => ({ ...x, motivos: r.data.motivos })); setNovo({ motivo: '', deducao: 10 }); }).catch(e => alert(e.response?.data?.erro || 'Falha.'));
  };
  const removerMotivo = id => { if (!window.confirm('Remover este motivo? Os lançamentos já feitos continuam contando.')) return; API.delete('/painel/sup-conduta/motivos/' + id).then(r => setD(x => ({ ...x, motivos: r.data.motivos }))).catch(() => {}); };
  if (erro) return <div style={s.card}>Não foi possível carregar a conduta.</div>;
  if (!d) return <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Carregando conduta…</div>;
  const inp = { padding: '6px 9px', borderRadius: 8, border: '1px solid #d7e3dd', fontSize: 12.5 };
  // nota prévia de conduta no mês por colaborador (100 − Σ deduções lançadas)
  const notaDe = {}; (d.lancamentos || []).forEach(l => { notaDe[l.colaborador_id] = (notaDe[l.colaborador_id] || 100) - (l.deducao || 0); });
  return (
    <div>
      <LinkColaborador />
      <div style={s.card}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 2 }}>🧭 Lançar conduta
          <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 500 }}> · conduta começa em 100 e cada ocorrência baixa — é o 5º indicador dos 5%. Já conta na hora; excluir = deixa de contar.</span></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end', marginTop: 10 }}>
          <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Loja<br />
            <select value={loja} onChange={e => setLoja(e.target.value)} style={{ ...inp, marginTop: 3 }}>
              <option value="">— selecione a loja —</option>
              {(d.lojas || []).map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select></label>
          <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Dia<br />
            <input type="date" value={data} onChange={e => setData(e.target.value)} style={{ ...inp, marginTop: 3 }} /></label>
          <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Motivo<br />
            <select value={motivo} onChange={e => setMotivo(e.target.value)} style={{ ...inp, marginTop: 3, minWidth: 220 }}>
              {(d.motivos || []).map(m => <option key={m.id} value={m.id}>{m.motivo} (−{m.deducao})</option>)}
            </select></label>
          <button onClick={() => setCad(c => !c)} style={{ ...inp, cursor: 'pointer', background: '#f1f5f9', fontWeight: 700, color: '#475569' }}>⚙ Motivos</button>
        </div>

        {cad && (
          <div style={{ marginTop: 10, background: '#f8fafc', borderRadius: 10, padding: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 6 }}>Motivos e deduções (cadastráveis)</div>
            {(d.motivos || []).map(m => (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, padding: '3px 0' }}>
                <span style={{ flex: 1 }}>{m.motivo}</span>
                <span style={{ fontWeight: 700, color: '#C0392B' }}>−{m.deducao}</span>
                <button onClick={() => removerMotivo(m.id)} style={{ border: 'none', background: 'none', color: '#C0392B', cursor: 'pointer', fontSize: 14 }}>✕</button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'end' }}>
              <input placeholder="Novo motivo" value={novo.motivo} onChange={e => setNovo(n => ({ ...n, motivo: e.target.value }))} style={{ ...inp, flex: 1 }} />
              <input type="number" min="0" max="100" value={novo.deducao} onChange={e => setNovo(n => ({ ...n, deducao: e.target.value }))} style={{ ...inp, width: 70 }} title="Dedução" />
              <button onClick={salvarMotivo} style={{ ...inp, cursor: 'pointer', background: '#0E7C5A', color: '#fff', fontWeight: 700, border: 'none' }}>Adicionar</button>
            </div>
          </div>
        )}

        {!loja && <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 12 }}>Selecione uma loja para lançar.</div>}
        {loja && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
            {(d.colaboradores || []).map(c => (
              <button key={c.id} onClick={() => lancar(c.id)} title="Lançar o motivo selecionado"
                style={{ fontSize: 11.5, fontWeight: 600, padding: '6px 10px', borderRadius: 10, cursor: 'pointer', border: '1px solid #d7e3dd', background: '#fff', color: '#334155' }}>
                ＋ {c.nome}{notaDe[c.id] != null ? <span style={{ color: corNota(notaDe[c.id]), fontWeight: 800 }}> · {notaDe[c.id]}</span> : ''}
              </button>
            ))}
            {!d.colaboradores.length && <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Nenhum colaborador ativo nesta loja.</div>}
          </div>
        )}
      </div>

      <div style={s.card}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>📒 Lançamentos de {MESES[mes - 1]}/{ano} <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 500 }}>· {(d.lancamentos || []).length} ocorrência(s)</span></div>
        {!(d.lancamentos || []).length && <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Nenhuma ocorrência lançada neste mês.</div>}
        {!!(d.lancamentos || []).length && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ color: '#7a8a8c' }}>{['Dia', 'Colaborador', 'Motivo', 'Dedução', 'Obs', ''].map((h, i) => <th key={i} style={{ textAlign: i === 3 ? 'center' : 'left', padding: '4px 8px', fontWeight: 700 }}>{h}</th>)}</tr></thead>
              <tbody>{d.lancamentos.map(l => (
                <tr key={l.id} style={{ borderTop: '1px solid #f1f3f5' }}>
                  <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{l.data.slice(8, 10)}/{l.data.slice(5, 7)}</td>
                  <td style={{ padding: '6px 8px', fontWeight: 600 }}>{l.colaborador_nome || l.colaborador_id}</td>
                  <td style={{ padding: '6px 8px' }}>{l.motivo_txt}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 700, color: '#C0392B' }}>−{l.deducao}</td>
                  <td style={{ padding: '6px 8px', color: '#94a3b8' }}>{l.obs || ''}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right' }}><button onClick={() => excluir(l.id)} style={{ border: 'none', background: 'none', color: '#C0392B', cursor: 'pointer', fontSize: 14 }} title="Excluir (deixa de contar)">🗑</button></td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 🏁 Fechamento do Supervisor — consolida por loja (LEITURA): meta/super + nota dos pilares +
// indicadores alimentados pelos validadores + equipe na meta. Diário; fecha o mês sozinho.
function AbaFechamento({ API, mes, ano, brl }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(false);
  const [aberta, setAberta] = useState(null);
  useEffect(() => {
    setD(null); setErro(false);
    API.get('/painel/supervisor-fechamento', { params: { mes, ano } }).then(r => setD(r.data)).catch(() => setErro(true));
  }, [API, mes, ano]);
  const chip = it => {
    const cor = it.ok == null ? ['#f1f5f9', '#94a3b8'] : it.ok ? ['#e9f7ef', '#1E874B'] : ['#fdecea', '#C0392B'];
    const v = it.texto != null ? it.texto : (it.valor != null ? it.valor + (it.sufixo || '') : '—');
    return <span key={it.k} style={{ background: cor[0], color: cor[1], borderRadius: 7, padding: '3px 9px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{it.ok == null ? '·' : it.ok ? '✓' : '✗'} {it.nome}: {v}</span>;
  };
  if (erro) return <div style={s.card}>Não foi possível montar o fechamento.</div>;
  if (!d) return <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Montando fechamento da rede…</div>;
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <KPI n={d.resumo.fechadas} label="Lojas fechadas (ok)" cor="#1E874B" />
        <KPI n={d.resumo.pendentes} label="Lojas com pendência" cor="#C0392B" />
        <KPI n={`${d.resumo.media_nota}/100`} label="Nota média da rede" cor="#185FA5" />
      </div>
      {d.lojas.map(l => {
        const aberto = aberta === l.loja_id;
        const cor = l.fechado ? '#1E874B' : '#C0392B';
        return (
          <div key={l.loja_id} style={{ ...s.card, borderLeft: '4px solid ' + cor }}>
            <div onClick={() => setAberta(aberto ? null : l.loja_id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{l.fechado ? '✅ ' : '⚠️ '}{l.loja} <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 500 }}>{l.cidade}</span></div>
                <div style={{ fontSize: 12.5, color: '#64748b' }}>💰 {brl(l.vendido)}{l.meta > 0 ? <> · {l.pct}% da meta</> : ' · sem meta'} · premiação {l.premio_pct}%{l.pendencias.length ? <> · <b style={{ color: '#C0392B' }}>{l.pendencias.length} pendência(s)</b></> : ' · tudo ok'}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 26, fontWeight: 800, color: corNota(l.nota_geral) }}>{l.nota_geral}</span>
                <span style={{ fontSize: 12, color: '#2E5C9E', fontWeight: 600 }}>{aberto ? '▲' : '▼'}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>{l.itens.map(chip)}</div>
            {aberto && (
              <div style={{ marginTop: 10, borderTop: '1px solid #f0f0f0', paddingTop: 8 }}>
                {l.pendencias.length
                  ? <div style={{ fontSize: 12.5, color: '#C0392B' }}><b>Pendências:</b> {l.pendencias.join(' · ')}</div>
                  : <div style={{ fontSize: 12.5, color: '#1E874B' }}>Loja fechada sem pendências. 🎉</div>}
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>Indicadores alimentados pelos validadores (checklist, campanhas, ações) + metas da loja/equipe. Mesmo dado da visão do gerente.</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// 📊 CMV por grupo principal (leitura) — reaproveita o painel de CMV do Compras.
const FAROL = { verde: '#1E874B', amarelo: '#BA7517', vermelho: '#C0392B', cinza: '#cbd5e1' };
function AbaCmv({ API, brl }) {
  const [lojas, setLojas] = useState('');
  const [meses, setMeses] = useState('3');
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    setD(null); setErro(false);
    API.get('/painel/sup-cmv', { params: { lojas, meses } }).then(r => setD(r.data)).catch(() => setErro(true));
  }, [API, lojas, meses]);
  const pct = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const grupos = (d && d.grupos) || [];
  const totVenda = grupos.reduce((a, g) => a + (g.venda || 0), 0);
  const totCusto = grupos.reduce((a, g) => a + (g.custo || 0), 0);
  const cmvGeral = totVenda ? Math.round(totCusto / totVenda * 1000) / 10 : null;
  return (
    <div>
      <div style={{ ...s.card, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={UI.fld}>Lojas<MultiLojaSelect value={lojas} onChange={setLojas} compact /></label>
        <label style={UI.fld}>Base histórica<select style={UI.inp} value={meses} onChange={e => setMeses(e.target.value)}>
          {[['1', 'mês atual'], ['3', 'últimos 3 meses'], ['6', 'últimos 6 meses'], ['12', 'últimos 12 meses']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select></label>
      </div>
      {erro && <div style={s.card}>Não foi possível apurar o CMV.</div>}
      {!erro && !d && <div style={{ ...s.card, textAlign: 'center', color: '#888' }}>Apurando CMV…</div>}
      {d && d.erp === false && <div style={s.card}>ERP indisponível para apurar o CMV agora.</div>}
      {d && d.erp !== false && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <KPI n={pct(cmvGeral)} label={`CMV geral · ${d.meses} ${d.meses > 1 ? 'meses' : 'mês'}`} cor="#856404" />
            <KPI n={brl(totVenda)} label="Venda no período" cor="#185FA5" />
            <KPI n={grupos.length} label="Grupos" cor="#3C3489" />
          </div>
          <div style={s.card}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr style={{ color: '#7a8a8c' }}>{['Grupo', 'Venda', 'CMV', 'Meta', ''].map((h, i) => <th key={i} style={{ padding: '6px 8px', textAlign: i === 0 ? 'left' : i === 4 ? 'center' : 'right', fontWeight: 700 }}>{h}</th>)}</tr></thead>
                <tbody>{grupos.map(g => (
                  <tr key={g.grupo} style={{ borderTop: '1px solid #f1f3f5' }}>
                    <td style={{ padding: '6px 8px', fontWeight: 600 }}>{g.grupo}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', color: '#64748b' }}>{brl(g.venda)}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: FAROL[g.farol] || '#13233a' }}>{pct(g.cmvPond)}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', color: '#94a3b8' }}>{g.salvo ? pct(g.meta) : '—'}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: FAROL[g.farol] || '#cbd5e1' }} title={g.farol} /></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>CMV ponderado por grupo principal (ao vivo do ERP). As metas por grupo são cadastradas no Painel de Compras; aqui é só acompanhamento.</div>
          </div>
        </>
      )}
    </div>
  );
}

const s = {
  wrap: { padding: '1rem', maxWidth: 1200, margin: '0 auto', fontFamily: 'system-ui, sans-serif' },
  banner: { background: 'linear-gradient(120deg,#2FA36B 0%,#1E874B 45%,#0E5C33 100%)', color: '#fff', borderRadius: 18, padding: '22px 24px', marginBottom: 16, position: 'relative', overflow: 'hidden', boxShadow: '0 6px 22px rgba(14,92,51,.26)' },
  bannerArt: { position: 'absolute', right: 22, bottom: -14, fontSize: 120, opacity: 0.14, lineHeight: 1 },
  card: { background: '#fff', border: '1px solid #edf0f4', borderRadius: 14, boxShadow: '0 1px 2px rgba(16,24,40,.05)', padding: '1rem', marginBottom: 10 },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 },
  tab: { border: '1px solid #d7e3dd', background: '#fff', color: '#375c4e', borderRadius: 9, padding: '7px 13px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' },
  tabOn: { background: '#e7f4ef', borderColor: '#0E7C5A', color: '#0E7C5A' },
};

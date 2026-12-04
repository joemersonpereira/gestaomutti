import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import { UI, Kpi, KpiGrid, Tabs, FiltroBar, thR, tdR, CORES } from '../components/ui';
import MeuSetorArea, { fontePrecificacao } from './MeuSetorArea';
import { usePeriodo, CampoPeriodo } from '../components/Periodo';

const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl0 = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const num = v => (Number(v) || 0).toLocaleString('pt-BR');
const GESTAO = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Controladoria', 'Comprador Beleza', 'Comprador Bem-estar'];
// aba → { label, endpoint, tipo (p/ marcar corrigido) }
const ABAS = {
  motor: { label: '🧮 Motor de Precificação' },
  abaixo_custo: { label: '🔴 Vendido abaixo do custo', ep: 'abaixo-custo', tipo: 'abaixo_custo' },
  abaixo_margem: { label: '🟠 Vendido abaixo da margem', ep: 'abaixo-margem', tipo: 'abaixo_margem' },
  comprado: { label: '📈 Comprado mais caro', ep: 'comprado', tipo: 'comprado_caro' },
  pesquisa: { label: '📋 Pesquisa de Preço' },
  cadernos: { label: '📒 Cadernos de Oferta' },
  cruzamento: { label: '🔀 Cruzamento' },
  envios: { label: '📨 Envios' },
  meu_setor: { label: '🎯 Meu Setor' },
  metas: { label: '⚙️ Metas & Premiações' },
};

// Seletor de cadernos (ocultar/mostrar) — popover com busca, "todos/nenhum" e "só este".
// Troca a parede de chips: pra focar em 1-2 cadernos não precisa mais ocultar os outros um a um.
function CadernoFiltro({ cadernos, ocultos, setOcultos }) {
  const [aberto, setAberto] = useState(false);
  const [q, setQ] = useState('');
  const visiveis = cadernos.length - ocultos.size;
  const filtrados = cadernos.filter(c => c.toLowerCase().includes(q.toLowerCase()));
  const toggle = c => setOcultos(s => { const n = new Set(s); n.has(c) ? n.delete(c) : n.add(c); return n; });
  const soEste = c => setOcultos(new Set(cadernos.filter(x => x !== c)));
  return (
    <div style={{ position: 'relative' }}>
      <button onClick={() => setAberto(a => !a)} style={{ ...UI.btn, cursor: 'pointer', fontSize: 12, padding: '5px 11px', background: '#fef7e8', color: '#8a5a00', borderColor: '#f0ddb0', fontWeight: 600 }}>
        📒 Cadernos: <b>{visiveis}</b> de {cadernos.length} {aberto ? '▲' : '▼'}
      </button>
      {aberto && <>
        <div onClick={() => setAberto(false)} style={{ position: 'fixed', inset: 0, zIndex: 20 }} />
        <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: 4, zIndex: 21, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.14)', width: 340, maxWidth: '92vw', padding: 10 }}>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar caderno…" style={{ ...UI.inp, width: '100%', fontSize: 12, marginBottom: 8, boxSizing: 'border-box' }} />
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <button onClick={() => setOcultos(new Set())} style={{ ...UI.btn, cursor: 'pointer', fontSize: 11, padding: '4px 8px', flex: 1 }}>✓ Mostrar todos</button>
            <button onClick={() => setOcultos(new Set(cadernos))} style={{ ...UI.btn, cursor: 'pointer', fontSize: 11, padding: '4px 8px', flex: 1 }}>Ocultar todos</button>
          </div>
          <div style={{ maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 1 }}>
            {filtrados.length === 0 && <div style={{ fontSize: 12, color: CORES.suave, padding: 6 }}>Nenhum caderno encontrado.</div>}
            {filtrados.map(c => { const vis = !ocultos.has(c); return (
              <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, padding: '5px 6px', borderRadius: 6, cursor: 'pointer', background: vis ? '#fffdf7' : '#fff' }}>
                <input type="checkbox" checked={vis} onChange={() => toggle(c)} />
                <span style={{ flex: 1, color: vis ? '#1e293b' : '#94a3b8', textDecoration: vis ? 'none' : 'line-through', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>📒 {c}</span>
                <button onClick={e => { e.preventDefault(); soEste(c); }} title="Mostrar só este caderno" style={{ ...UI.btn, cursor: 'pointer', fontSize: 10, padding: '1px 7px', flexShrink: 0 }}>só este</button>
              </label>
            ); })}
          </div>
        </div>
      </>}
    </div>
  );
}

export default function Precificacao() {
  const { API, usuario } = useAuth();
  const gestao = GESTAO.includes(usuario?.funcao);
  const diretoria = ['Diretor Geral', 'Gestor Geral'].includes(usuario?.funcao); // só Diretoria edita meta
  const [lojas, setLojas] = useState([]); const [comps, setComps] = useState([]); const [classifs, setClassifs] = useState([]);
  const [loja, setLoja] = useState(''); const [comp, setComp] = useState(''); const [classif, setClassif] = useState('');
  const per = usePeriodo('30'); const [margem, setMargem] = useState(20); const [dir, setDir] = useState('caro');
  const [aba, setAba] = useState('abaixo_custo');
  const [d, setD] = useState(null); const [carreg, setCarreg] = useState(false);
  const [sel, setSel] = useState(() => new Set()); const [cadsOcultos, setCadsOcultos] = useState(() => new Set());
  const [ocultarPbm, setOcultarPbm] = useState(false); // esconder itens de PBM (preço baixo esperado, não erro)
  const [verErroEmb, setVerErroEmb] = useState(false); // revelar itens com erro de embalagem mãe-filha (custo da caixa na unidade)
  const [mostrarCorr, setMostrarCorr] = useState(false); // por padrão a tela mostra só o PENDENTE; liga p/ rever/desfazer os já corrigidos
  useEffect(() => { setSel(new Set()); setCadsOcultos(new Set()); setOcultarPbm(false); setVerErroEmb(false); setMostrarCorr(false); }, [aba]);  // troca de aba zera filtros
  useEffect(() => { setSel(new Set()); }, [d]);                                          // recarregou dados → limpa seleção
  useEffect(() => {
    API.get('/precificacao/lojas').then(r => setLojas(r.data.lojas || [])).catch(() => {});
    API.get('/compras/compradores').then(r => setComps(r.data.compradores || [])).catch(() => {});
    API.get('/compras/classificacoes-erp').then(r => setClassifs(r.data.classificacoes || [])).catch(() => {});
  }, [API]);
  const cfg = ABAS[aba];
  const ehMS = aba === 'meu_setor' || aba === 'metas';
  const ehPesquisa = aba === 'pesquisa'; const ehCadernos = aba === 'cadernos'; const ehCruz = aba === 'cruzamento'; const ehEnvios = aba === 'envios'; const ehMotor = aba === 'motor';
  const carregar = useCallback(() => {
    if (!ABAS[aba].ep) return; // abas Meu Setor / Metas têm render próprio
    setCarreg(true);
    const params = { loja, comprador: comp || undefined, classificacao: classif || undefined, ...(per.params || {}) };
    if (aba === 'abaixo_margem') params.margem = margem;
    if (aba === 'comprado') params.dir = dir;
    API.get('/precificacao/' + ABAS[aba].ep, { params }).then(r => setD(r.data)).catch(() => setD(null)).finally(() => setCarreg(false));
  }, [API, loja, comp, classif, per.periodo, per.ini, per.fim, aba, margem, dir]); // eslint-disable-line
  useEffect(() => { carregar(); }, [carregar]);
  const corrigidos = d?.corrigidos || {};
  const itens = d?.itens || [];
  // Correção é por PRODUTO + LOJA (uni). uni=0 = "todas as lojas" (legado). Casa a linha pela sua loja,
  // caindo pro 0 se houver uma correção geral. "corrigido" só vale se feito DEPOIS da última ocorrência.
  const corrOf = (it) => corrigidos[it.produtoId + ':' + (it.uni || 0)] || corrigidos[it.produtoId + ':0'];
  const efetivo = (it) => { const c = corrOf(it); return !!c && (!it.dataISO || String(c.corrigido_em || '').slice(0, 10) >= it.dataISO); };
  const voltou = (it) => !!corrOf(it) && !efetivo(it);
  const pendentes = itens.filter(i => !efetivo(i));
  const marcar = (it) => API.put('/precificacao/corrigir', { tipo: cfg.tipo, produto_id: it.produtoId, uni: it.uni || 0 }).then(carregar).catch(() => {});
  const desmarcar = (it) => { const c = corrOf(it); API.delete('/precificacao/corrigir', { params: { tipo: cfg.tipo, produto_id: it.produtoId, uni: (c && c.uni) || 0 } }).then(carregar).catch(() => {}); };
  // Filtro de caderno (ocultar) + seleção múltipla p/ marcar corrigido em lote (abas abaixo custo/margem).
  const ehLista = aba === 'abaixo_custo' || aba === 'abaixo_margem';
  const keyIt = (it) => it.produtoId + ':' + (it.uni || 0);
  const cadernos = ehLista ? [...new Set(itens.map(i => i.caderno).filter(Boolean))].sort() : [];
  const temPbm = ehLista && itens.some(i => i.pbm);
  const temErroEmb = (ehLista || aba === 'comprado') && itens.some(i => i.erroEmbalagem); // vale p/ abaixo custo/margem e comprado mais caro
  // erro de embalagem (custo/entrada da caixa na unidade) sai da lista por padrão — Joe: "validar mãe-filha antes de aparecer".
  const itensVis = ehLista
    ? itens.filter(i => !cadsOcultos.has(i.caderno) && !(ocultarPbm && i.pbm) && (verErroEmb || !i.erroEmbalagem))
    : aba === 'comprado'
      ? itens.filter(i => verErroEmb || !i.erroEmbalagem)
      : itens;
  const visPendentes = itensVis.filter(i => !efetivo(i));
  const nCorrigVis = itensVis.length - visPendentes.length;              // corrigidos que estão à mostra no recorte atual
  const itensExib = mostrarCorr ? itensVis : visPendentes;              // a tela mostra só o PENDENTE por padrão
  const toggleSel = (it) => setSel(s => { const n = new Set(s); const k = keyIt(it); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const allSel = visPendentes.length > 0 && visPendentes.every(i => sel.has(keyIt(i)));
  const toggleAll = () => setSel(allSel ? new Set() : new Set(visPendentes.map(keyIt)));
  const marcarLote = () => { const alvos = visPendentes.filter(i => sel.has(keyIt(i))); if (!alvos.length) return; Promise.all(alvos.map(i => API.put('/precificacao/corrigir', { tipo: cfg.tipo, produto_id: i.produtoId, uni: i.uni || 0 }).catch(() => {}))).then(() => { setSel(new Set()); carregar(); }); };

  return (
    <div style={UI.page}>
      <Banner emoji="🏷️" titulo="Precificação" cor="verde" sub="Produtos vendendo abaixo do custo ou da margem e comprados mais caro que a última entrada — do espelho do ERP. Marque como corrigido conforme ajusta; a meta é zerar os pendentes." />

      {!ehMS && !ehPesquisa && !ehCadernos && !ehCruz && !ehEnvios && !ehMotor && <FiltroBar>
        <label style={UI.fld}>Loja<select value={loja} onChange={e => setLoja(e.target.value)} style={{ ...UI.inp, minWidth: 170 }}><option value="">Rede (todas)</option>{lojas.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label style={UI.fld}>Comprador<select value={comp} onChange={e => setComp(e.target.value)} style={UI.inp}><option value="">Todos</option>{comps.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
        <label style={UI.fld}>Classificação<select value={classif} onChange={e => setClassif(e.target.value)} style={{ ...UI.inp, minWidth: 180 }}><option value="">Todas</option>{classifs.map(x => <option key={x.id} value={x.id}>{x.principal ? x.nome : '— ' + x.nome}</option>)}</select></label>
        <CampoPeriodo {...per} diasOpc={[7, 15, 30, 60, 90, 120]} />
        {aba === 'abaixo_margem' && <label style={UI.fld}>Margem mín. %<input type="number" value={margem} onChange={e => setMargem(e.target.value)} style={{ ...UI.inp, width: 80 }} /></label>}
        {aba === 'comprado' && <label style={UI.fld}>Variação<select value={dir} onChange={e => setDir(e.target.value)} style={UI.inp}><option value="caro">mais caro</option><option value="barato">mais barato</option></select></label>}
        <button onClick={carregar} style={{ ...UI.btn, cursor: 'pointer' }}>🔄 Atualizar</button>
      </FiltroBar>}

      <Tabs itens={Object.entries(ABAS).filter(([k]) => k !== 'metas' || diretoria).map(([k, v]) => [k, v.label])} ativa={aba} onChange={setAba} />

      {ehMotor ? <MotorPrecificacao API={API} lojas={lojas} comps={comps} classifs={classifs} gestao={gestao} /> :
      ehMS ? <MeuSetorArea fonte={fontePrecificacao()} embutido abaFixa={aba === 'metas' ? 'metas' : 'setor'} /> :
      ehPesquisa ? <PesquisaPreco API={API} comps={comps} classifs={classifs} gestao={gestao} /> :
      ehCadernos ? <Cadernos API={API} gestao={gestao} comps={comps} /> :
      ehCruz ? <Cruzamento API={API} comps={comps} classifs={classifs} /> :
      ehEnvios ? <Envios API={API} gestao={gestao} /> :
      carreg && !d ? <div style={UI.card}>⏳ Carregando…</div> : !d ? <div style={UI.card}>⚠️ Não foi possível carregar (ERP indisponível ou erro). Tente Atualizar.</div> : d.erro ? <div style={UI.card}>⚠️ {d.erro}</div> : d.semComprador ? <div style={UI.card}>O comprador selecionado não tem grupos/classificações vinculados.</div> : <>
        <KpiGrid>
          <Kpi label="Pendentes (meta: zerar)" valor={pendentes.length} cor={pendentes.length ? CORES.alerta : CORES.ok} />
          <Kpi label="Corrigidos" valor={itens.length - pendentes.length} cor={CORES.ok} />
          {aba === 'abaixo_custo' && <Kpi label="Perda total (abaixo do custo)" valor={brl0(d.perdaTotal)} cor={CORES.alerta} />}
          {aba === 'abaixo_custo' && d.perdaErro != null && <Kpi label="⚠️ Perda por ERRO de preço" valor={brl0(d.perdaErro)} cor={CORES.alerta} sub="fora PBM/caderno" />}
          <Kpi label="Itens no período" valor={num(itens.length)} sub={d.margemMin != null ? `margem < ${d.margemMin}%` : (cfg.label)} />
        </KpiGrid>

        {(ehLista || aba === 'comprado') && (cadernos.length > 0 || temPbm || temErroEmb || nCorrigVis > 0 || (ehLista && gestao && sel.size > 0)) && <div style={{ ...UI.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {cadernos.length > 0 && <>
            <b style={{ fontSize: 12.5 }}>Cadernos:</b>
            <CadernoFiltro cadernos={cadernos} ocultos={cadsOcultos} setOcultos={setCadsOcultos} />
          </>}
          {temPbm && <button onClick={() => setOcultarPbm(v => !v)} title="PBM tem preço baixo por natureza (não é erro) — oculte pra focar nos erros de preço" style={{ ...UI.btn, cursor: 'pointer', fontSize: 12, padding: '5px 11px', fontWeight: 600, ...(ocultarPbm ? { background: '#2c5577', color: '#fff', borderColor: 'transparent' } : { background: '#eef2fb', color: '#2c5577', borderColor: '#d6e0f0' }) }}>💊 {ocultarPbm ? 'PBM ocultos' : 'Ocultar PBM'}</button>}
          {temErroEmb && <button onClick={() => setVerErroEmb(v => !v)} title={aba === 'comprado' ? 'Variação > 100% quase sempre é troca de embalagem na entrada (caixa × unidade), não aumento de preço — fora da lista por padrão; clique p/ revisar' : 'Custo da CAIXA lançado na venda da UNIDADE (erro de cadastro mãe-filha) — saem da lista por padrão; clique p/ revisar o cadastro'} style={{ ...UI.btn, cursor: 'pointer', fontSize: 12, padding: '5px 11px', fontWeight: 600, ...(verErroEmb ? { background: '#b45309', color: '#fff', borderColor: 'transparent' } : { background: '#fef3e2', color: '#b45309', borderColor: '#f5d9a8' }) }}>📦 {verErroEmb ? 'Ocultar erros de embalagem' : `Erros de embalagem (${itens.filter(i => i.erroEmbalagem).length})`}</button>}
          {(cadsOcultos.size > 0 || ocultarPbm || verErroEmb) && <span style={{ fontSize: 11, color: CORES.suave }}>{itensVis.length} à mostra · {itens.length - itensVis.length} ocultos</span>}
          {nCorrigVis > 0 && <button onClick={() => setMostrarCorr(v => !v)} title="A tela mostra só o que falta resolver; ligue para rever/desfazer os já corrigidos" style={{ ...UI.btn, cursor: 'pointer', fontSize: 12, padding: '5px 11px', fontWeight: 600, ...(mostrarCorr ? { background: CORES.ok, color: '#fff', borderColor: 'transparent' } : { background: '#ecfdf5', color: '#0d6b5e', borderColor: '#bbf7d0' }) }}>{mostrarCorr ? `Ocultar corrigidos (${nCorrigVis})` : `✓ Mostrar corrigidos (${nCorrigVis})`}</button>}
          {gestao && sel.size > 0 && <button onClick={marcarLote} style={{ ...UI.btn, cursor: 'pointer', marginLeft: 'auto', background: CORES.marcaEsc, color: '#fff', borderColor: 'transparent', fontWeight: 700 }}>✓ Marcar {sel.size} selecionado(s) como corrigido</button>}
        </div>}

        <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
          <table style={UI.tabela}>
            <thead><tr>
              {ehLista && gestao && <th style={{ ...UI.th, width: 28 }}><input type="checkbox" checked={allSel} onChange={toggleAll} title="Selecionar todos os pendentes visíveis" /></th>}
              {(aba === 'comprado'
                ? ['Produto', 'Entrada anterior', 'Entrada atual', 'Variação', '']
                : ['Produto', 'Venda un.', 'Custo un.', aba === 'abaixo_custo' ? 'Perda (total)' : 'Margem', 'Origem (PBM/caderno)', '']).map((h, i) => <th key={h + i} style={i && i < 4 ? thR : UI.th}>{h}</th>)}
            </tr></thead>
            <tbody>
              {itensExib.length === 0 && <tr><td colSpan={(aba === 'comprado' ? 5 : 6) + (ehLista && gestao ? 1 : 0)} style={{ ...UI.td, padding: 16, color: CORES.ok, fontWeight: 600 }}>✅ {nCorrigVis > 0 && !mostrarCorr ? `Tudo resolvido no período — ${nCorrigVis} já corrigido(s). Clique "Mostrar corrigidos" para revê-los.` : `Nenhum produto ${aba === 'comprado' ? (dir === 'caro' ? 'comprado mais caro' : 'comprado mais barato') : aba === 'abaixo_custo' ? 'abaixo do custo' : 'abaixo da margem'} no período.`}</td></tr>}
              {itensExib.map(it => { const cor = corrOf(it); const ok = efetivo(it); const volt = voltou(it); return (
                <tr key={it.produtoId + ':' + (it.uni || 0)} style={{ background: it.erroEmbalagem ? '#fef6ec' : ok ? '#f0fdf4' : volt ? '#fff7ed' : '#fff', opacity: ok ? .75 : 1 }}>
                  {ehLista && gestao && <td style={{ ...UI.td, textAlign: 'center' }}>{!ok && <input type="checkbox" checked={sel.has(keyIt(it))} onChange={() => toggleSel(it)} />}</td>}
                  <td style={{ ...UI.td, fontWeight: 600 }}>{ok && '✓ '}{it.produto}
                    {(it.ean || it.loja || it.ultima || it.fornecedor) && <div style={{ fontSize: 10, color: CORES.fraco, fontWeight: 400 }}>{it.ean ? '🔖 ' + it.ean : ''}{it.loja ? ' · ' + it.loja : ''}{it.fornecedor ? ' · 🏭 ' + it.fornecedor : ''}{it.ultima ? ' · últ. ' + it.ultima : ''}</div>}
                    {ok && <div style={{ fontSize: 10.5, color: CORES.ok }}>corrigido por {cor.corrigido_por || '—'}</div>}
                    {volt && <div style={{ fontSize: 10.5, color: '#b45309', fontWeight: 700 }}>⚠️ voltou a ocorrer após a correção ({cor.corrigido_em ? String(cor.corrigido_em).slice(0, 10).split('-').reverse().join('/') : ''})</div>}
                    {it.erroEmbalagem && <div style={{ fontSize: 10.5, color: '#b45309', fontWeight: 700 }}>📦 {aba === 'comprado' ? 'provável troca de embalagem na entrada (caixa × unidade) — não é aumento de preço' : 'provável erro de embalagem (custo da caixa na unidade) — revisar cadastro mãe-filha'}</div>}</td>
                  {aba === 'comprado' ? <>
                    <td style={{ ...tdR, color: CORES.suave }}>{brl(it.anterior)}</td>
                    <td style={{ ...tdR, fontWeight: 700 }}>{brl(it.atual)} <span style={{ fontSize: 10, color: '#cbd5e1' }}>{it.emDia}</span></td>
                    <td style={{ ...tdR, fontWeight: 800, color: it.variacao >= 0 ? CORES.alerta : CORES.ok }}>{it.variacao > 0 ? '+' : ''}{it.variacao}%</td>
                  </> : <>
                    <td style={tdR}>{brl(it.vendaUnit != null ? it.vendaUnit : it.venda)}
                      <div style={{ fontSize: 10, color: CORES.fraco, fontWeight: 400 }}>tot. {brl0(it.venda)} · {num(it.qtd)} un</div></td>
                    <td style={tdR}>{brl(it.custoUnit != null ? it.custoUnit : it.custo)}
                      <div style={{ fontSize: 10, color: CORES.fraco, fontWeight: 400 }}>tot. {brl0(it.custo)}</div></td>
                    <td style={{ ...tdR, fontWeight: 800, color: CORES.alerta }}>{aba === 'abaixo_custo' ? brl(it.perda) : (it.margem != null ? it.margem + '%' : '—')}</td>
                    <td style={{ ...UI.td, fontSize: 11.5 }}>{it.pbm && <span style={{ background: '#eef2fb', color: '#2c5577', borderRadius: 6, padding: '1px 6px', marginRight: 4 }}>💊 {it.pbm}{it.pbmPct ? ' ' + it.pbmPct + '%' : ''}</span>}{it.caderno && <span style={{ background: '#fef7e8', color: '#8a5a00', borderRadius: 6, padding: '1px 6px' }}>📒 {it.caderno}</span>}{!it.pbm && !it.caderno && <span style={{ color: CORES.alerta, fontWeight: 700 }}>⚠️ erro de preço</span>}</td>
                  </>}
                  <td style={tdR}>{gestao && (ok
                    ? <button onClick={() => desmarcar(it)} style={{ border: 'none', background: 'none', color: CORES.fraco, cursor: 'pointer', fontSize: 11.5 }}>desfazer</button>
                    : <button onClick={() => marcar(it)} style={{ background: CORES.marcaEsc, color: '#fff', border: 'none', borderRadius: 7, padding: '4px 10px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>✓ corrigido</button>)}</td>
                </tr>); })}
            </tbody>
          </table>
        </div>
        <p style={{ fontSize: 11.5, color: CORES.suave }}>💡 A <b>meta de correção</b> é o <b>nº de pendentes</b> (quanto menor melhor). "Comprado mais caro" compara a <b>última entrada com a anterior da mesma embalagem</b>. Valores por <b>unidade</b>; o total do período fica embaixo.</p>
      </>}
    </div>
  );
}

// ── Fase 1: seleção de produtos do ERP + geração da planilha de pesquisa (formato da empresa) ──────
function PesquisaPreco({ API, comps, classifs, gestao }) {
  const [comprador, setComprador] = useState(''); const [classif, setClassif] = useState(''); const [busca, setBusca] = useState('');
  const [curvaF, setCurvaF] = useState(''); const [tagF, setTagF] = useState(''); const [itens, setItens] = useState([]); const [filiais, setFiliais] = useState([]); const [tags, setTags] = useState([]); const [tagAplicar, setTagAplicar] = useState('');
  const [sel, setSel] = useState(() => new Set()); const [filialRef, setFilialRef] = useState('entrerios');
  const [carreg, setCarreg] = useState(false); const [baixando, setBaixando] = useState(false); const [proxEnvio, setProxEnvio] = useState('');
  useEffect(() => { API.get('/precificacao/pesquisa/filiais').then(r => setFiliais(r.data.filiais || [])).catch(() => {}); API.get('/precificacao/pesquisa/tags').then(r => setTags(r.data.tags || [])).catch(() => {}); }, [API]);
  const carregar = () => { setCarreg(true); API.get('/precificacao/pesquisa/produtos', { params: { comprador: comprador || undefined, classificacao: classif || undefined, tag: tagF || undefined, busca: busca || undefined, limite: 500 } }).then(r => { setItens(r.data.itens || []); if (r.data.filiais) setFiliais(r.data.filiais); }).catch(() => setItens([])).finally(() => setCarreg(false)); };
  const aplicarTag = () => { const t = tagAplicar.trim(); if (!t || !sel.size) return; Promise.all([...sel].map(id => API.post('/precificacao/pesquisa/tag', { produto_id: id, tag: t }).catch(() => {}))).then(() => { if (!tags.includes(t)) setTags([...tags, t]); carregar(); }); };
  const visiveis = itens.filter(i => !curvaF || i.curva === curvaF);
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selVisiveis = () => setSel(new Set(visiveis.map(i => i.produtoId)));
  const selCurva = c => setSel(new Set(itens.filter(i => i.curva === c).map(i => i.produtoId)));
  const curvaCor = c => c === 'A' ? CORES.ok : c === 'B' ? '#B45309' : c === 'C' ? CORES.alerta : CORES.fraco;
  const baixar = () => { if (!sel.size) return; setBaixando(true);
    API.post('/precificacao/pesquisa/planilha', { produtoIds: [...sel], filialRef }, { responseType: 'blob' }).then(res => {
      const url = URL.createObjectURL(new Blob([res.data])); const a = document.createElement('a'); a.href = url; a.download = 'PRODUTOS_PESQUISA_PRECO.xlsx'; a.click(); URL.revokeObjectURL(url);
    }).catch(() => {}).finally(() => setBaixando(false)); };
  return (<>
    <FiltroBar>
      <label style={UI.fld}>Comprador<select value={comprador} onChange={e => setComprador(e.target.value)} style={UI.inp}><option value="">Todos</option>{(comps || []).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
      <label style={UI.fld}>Classificação<select value={classif} onChange={e => setClassif(e.target.value)} style={{ ...UI.inp, minWidth: 170 }}><option value="">Todas</option>{(classifs || []).map(x => <option key={x.id} value={x.id}>{x.principal ? x.nome : '— ' + x.nome}</option>)}</select></label>
      <label style={UI.fld}>Tag<select value={tagF} onChange={e => setTagF(e.target.value)} style={UI.inp}><option value="">Todas</option>{tags.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
      <label style={UI.fld}>Busca<input value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={e => e.key === 'Enter' && carregar()} placeholder="nome/EAN" style={UI.inp} /></label>
      <button onClick={carregar} style={{ ...UI.btn, cursor: 'pointer', background: CORES.marca, color: '#fff', borderColor: 'transparent' }}>🔎 Buscar produtos</button>
    </FiltroBar>
    <div style={{ ...UI.card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <b style={{ fontSize: 12.5 }}>Seleção ({sel.size}):</b>
      <button onClick={selVisiveis} style={{ ...UI.btn, cursor: 'pointer' }}>Selecionar todos ({visiveis.length})</button>
      {['A', 'B', 'C'].map(c => <button key={c} onClick={() => selCurva(c)} style={{ ...UI.btn, cursor: 'pointer', color: curvaCor(c) }}>Curva {c}</button>)}
      <button onClick={() => setSel(new Set())} style={{ ...UI.btn, cursor: 'pointer', color: CORES.suave }}>Limpar</button>
      <label style={{ ...UI.fld, marginLeft: 'auto' }}>Filtrar curva<select value={curvaF} onChange={e => setCurvaF(e.target.value)} style={UI.inp}><option value="">Todas</option><option value="A">A</option><option value="B">B</option><option value="C">C</option></select></label>
      <label style={UI.fld}>Filial de referência<select value={filialRef} onChange={e => setFilialRef(e.target.value)} style={UI.inp}>{filiais.map(f => <option key={f.chave} value={f.chave}>{f.nome}</option>)}</select></label>
      <button onClick={baixar} disabled={!sel.size || baixando} style={{ ...UI.btn, cursor: sel.size ? 'pointer' : 'default', background: sel.size ? CORES.marca : '#cbd5e1', color: '#fff', borderColor: 'transparent' }}>⬇️ Baixar planilha ({sel.size})</button>
    </div>
    {gestao && <div style={{ ...UI.card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <b style={{ fontSize: 12.5 }}>🏷️ Tag dos selecionados:</b>
      <input list="tags-sugeridas" value={tagAplicar} onChange={e => setTagAplicar(e.target.value)} placeholder="Formador de opinião…" style={{ ...UI.inp, minWidth: 190 }} />
      <datalist id="tags-sugeridas">{tags.map(t => <option key={t} value={t} />)}</datalist>
      <button onClick={aplicarTag} disabled={!tagAplicar.trim() || !sel.size} style={{ ...UI.btn, cursor: 'pointer', background: tagAplicar.trim() && sel.size ? CORES.marca : '#cbd5e1', color: '#fff', borderColor: 'transparent' }}>Aplicar tag aos {sel.size} selecionados</button>
      <span style={{ fontSize: 11.5, color: CORES.suave }}>Marque "Formador de tráfego/opinião" etc; depois filtre por essa tag na barra de cima.</span>
    </div>}
    <div style={{ ...UI.card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', background: '#f0f9ff', border: '1px solid #bae6fd' }}>
      <b style={{ fontSize: 12.5 }}>🗓️ Cronograma de envio</b>
      <label style={UI.fld}>Próximo envio à empresa<input type="date" value={proxEnvio} onChange={e => setProxEnvio(e.target.value)} style={UI.inp} /></label>
      <span style={{ fontSize: 11.5, color: CORES.suave }}>{proxEnvio ? 'Planilha será enviada em ' + proxEnvio.split('-').reverse().join('/') : 'Defina a data do próximo envio (a frequência vira cadastro na Fase 2).'}</span>
    </div>
    <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
      <table style={UI.tabela}><thead><tr>{['', 'Produto', 'EAN', 'Estrutura', 'Curva', 'Venda und', ...filiais.map(f => f.nome)].map((h, i) => <th key={h + i} style={i > 4 ? thR : UI.th}>{h}</th>)}</tr></thead>
        <tbody>
          {carreg && <tr><td colSpan={6 + filiais.length} style={{ ...UI.td, padding: 16 }}>⏳ Carregando…</td></tr>}
          {!carreg && visiveis.length === 0 && <tr><td colSpan={6 + filiais.length} style={{ ...UI.td, padding: 16, color: CORES.fraco }}>Busque por comprador, classificação ou nome pra listar os produtos.</td></tr>}
          {visiveis.map(i => { const on = sel.has(i.produtoId); return (
            <tr key={i.produtoId} style={{ background: on ? '#ecfdf5' : '#fff', cursor: 'pointer' }} onClick={() => toggle(i.produtoId)}>
              <td style={UI.td}><input type="checkbox" checked={on} readOnly /></td>
              <td style={{ ...UI.td, fontWeight: 600 }}>{i.descricao}<div style={{ fontSize: 10, color: CORES.fraco }}>cód {i.codigo} · {i.laboratorio || ''}</div>
                {(i.tags || []).length > 0 && <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginTop: 2 }}>{i.tags.map(t => <span key={t} style={{ fontSize: 9.5, background: '#eef7f2', color: '#0d6b5e', borderRadius: 999, padding: '1px 6px' }}>🏷️ {t}</span>)}</div>}</td>
              <td style={UI.td}>{i.ean}</td>
              <td style={{ ...UI.td, fontSize: 11 }}>{i.estrutura}</td>
              <td style={UI.td}><b style={{ color: curvaCor(i.curva) }}>{i.curva}</b></td>
              <td style={thR}>{num(i.vendaUnd)}</td>
              {filiais.map(f => <td key={f.chave} style={tdR}>{brl(i.precos[f.chave])}</td>)}
            </tr>); })}
        </tbody></table>
    </div>
    <p style={{ fontSize: 11.5, color: CORES.suave }}>💡 A planilha sai no <b>formato da empresa</b> (Código · EAN · Descrição · Estrutura · Preço de Referência · preço por filial). A <b>curva</b> é calculada pela venda (und) do conjunto. Depois a empresa devolve com os preços dos concorrentes e você cruza na Fase 3.</p>
  </>);
}

// ── Fase 2: cadernos de oferta — frequência de conferência + validador de execução ────────────────
function Cadernos({ API, gestao, comps }) {
  const [cadernos, setCadernos] = useState([]); const [resumo, setResumo] = useState(null); const [cadsErp, setCadsErp] = useState([]);
  const [compF, setCompF] = useState(''); // filtro por comprador responsável
  const vazio = { nome: '', frequencia_dias: 15, responsavel_tipo: 'comprador', responsavel_nome: '', proxima_conferencia: '' };
  const [form, setForm] = useState(null); // null = fechado; objeto = criando/editando
  const carregar = () => API.get('/precificacao/cadernos').then(r => { setCadernos(r.data.cadernos || []); setResumo(r.data.resumo); }).catch(() => {});
  useEffect(() => { carregar(); API.get('/precificacao/cadernos-erp').then(r => setCadsErp(r.data.cadernos || [])).catch(() => {}); }, []); // eslint-disable-line
  const salvar = () => { if (!form.nome.trim()) return; API.post('/precificacao/cadernos', form).then(() => { setForm(null); carregar(); }).catch(() => {}); };
  const conferido = (id) => API.post(`/precificacao/cadernos/${id}/exec`, { ok: true }).then(carregar).catch(() => {});
  const remover = (id) => API.delete('/precificacao/cadernos/' + id).then(carregar).catch(() => {});
  const stChip = s => s === 'atrasado' ? { bg: '#fef2f2', c: CORES.alerta, t: 'Atrasado' } : s === 'proximo' ? { bg: '#fffbeb', c: '#B45309', t: 'Vence em breve' } : s === 'inativo' ? { bg: '#f1f5f9', c: CORES.fraco, t: 'Inativo' } : { bg: '#ecfdf5', c: CORES.ok, t: 'Em dia' };
  const dBR = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—';
  const compNome = (comps || []).find(x => x.id === compF)?.nome || '';
  const cadernosVis = cadernos.filter(c => !compF || (c.responsavel_tipo === 'comprador' && c.responsavel_nome === compNome));
  return (<>
    <KpiGrid>
      <Kpi label="Cadernos ativos" valor={num(resumo?.total || 0)} />
      <Kpi label="Em dia" valor={num(resumo?.emDia || 0)} cor={CORES.ok} />
      <Kpi label="Atrasados" valor={num(resumo?.atrasados || 0)} cor={(resumo?.atrasados || 0) ? CORES.alerta : CORES.ok} />
      <Kpi label="% em dia" valor={resumo?.pctEmDia != null ? resumo.pctEmDia + '%' : '—'} cor={resumo?.pctEmDia >= 90 ? CORES.ok : '#B45309'} />
    </KpiGrid>
    {gestao && <div style={{ ...UI.card, display: 'flex', gap: 10, alignItems: 'center' }}>
      <b style={{ fontSize: 13 }}>📒 Cadernos de oferta</b>
      <button onClick={() => setForm({ ...vazio })} style={{ ...UI.btn, cursor: 'pointer', background: CORES.marca, color: '#fff', borderColor: 'transparent', marginLeft: 'auto' }}>+ Novo caderno</button>
    </div>}
    {form && <div style={UI.card}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <label style={UI.fld}>Caderno (do Alpha)<input list="cadernos-erp" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} placeholder="escolha o caderno do ERP…" style={{ ...UI.inp, minWidth: 220 }} />
          <datalist id="cadernos-erp">{cadsErp.map(c => <option key={c.id} value={c.nome}>{c.fim ? 'vig. até ' + c.fim.split('-').reverse().join('/') : ''}</option>)}</datalist></label>
        <label style={UI.fld}>Frequência (dias)<input type="number" value={form.frequencia_dias} onChange={e => setForm({ ...form, frequencia_dias: e.target.value })} style={UI.inp} /></label>
        <label style={UI.fld}>Responsável por<select value={form.responsavel_tipo} onChange={e => setForm({ ...form, responsavel_tipo: e.target.value })} style={UI.inp}><option value="comprador">Comprador</option><option value="pessoa">Pessoa</option></select></label>
        {form.responsavel_tipo === 'comprador'
          ? <label style={UI.fld}>Comprador<select value={form.responsavel_nome} onChange={e => setForm({ ...form, responsavel_nome: e.target.value })} style={UI.inp}><option value="">—</option>{(comps || []).map(x => <option key={x.id} value={x.nome}>{x.nome}</option>)}</select></label>
          : <label style={UI.fld}>Pessoa<input value={form.responsavel_nome} onChange={e => setForm({ ...form, responsavel_nome: e.target.value })} placeholder="nome" style={UI.inp} /></label>}
        <label style={UI.fld}>Próxima conferência<input type="date" value={form.proxima_conferencia || ''} onChange={e => setForm({ ...form, proxima_conferencia: e.target.value })} style={UI.inp} /></label>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button onClick={salvar} style={{ ...UI.btn, cursor: 'pointer', background: CORES.marca, color: '#fff', borderColor: 'transparent' }}>Salvar</button>
        <button onClick={() => setForm(null)} style={{ ...UI.btn, cursor: 'pointer' }}>Cancelar</button>
        <span style={{ fontSize: 11.5, color: CORES.suave, alignSelf: 'center' }}>Deixe a data em branco pra calcular pela frequência.</span>
      </div>
    </div>}
    <div style={{ ...UI.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <label style={UI.fld}>Comprador (responsável)<select value={compF} onChange={e => setCompF(e.target.value)} style={UI.inp}><option value="">Todos</option>{(comps || []).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
      {compF && <span style={{ fontSize: 11, color: CORES.suave }}>{cadernosVis.length} de {cadernos.length} caderno(s)</span>}
    </div>
    <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
      <table style={UI.tabela}><thead><tr>{['Caderno', 'Frequência', 'Responsável', 'Próxima conferência', 'Status', 'Última', ''].map(h => <th key={h} style={UI.th}>{h}</th>)}</tr></thead>
        <tbody>
          {cadernosVis.length === 0 && <tr><td colSpan={7} style={{ ...UI.td, padding: 16, color: CORES.fraco }}>{cadernos.length === 0 ? `Nenhum caderno cadastrado${gestao ? ' — clique em "Novo caderno".' : '.'}` : 'Nenhum caderno desse comprador.'}</td></tr>}
          {cadernosVis.map(c => { const sc = stChip(c.status); return (
            <tr key={c.id}>
              <td style={{ ...UI.td, fontWeight: 600 }}>{c.nome}</td>
              <td style={UI.td}>{c.frequencia_dias ? c.frequencia_dias + ' dias' : '—'}</td>
              <td style={UI.td}>{c.responsavel_nome || '—'}{c.responsavel_tipo ? <span style={{ fontSize: 10, color: CORES.fraco }}> · {c.responsavel_tipo}</span> : ''}</td>
              <td style={UI.td}>{dBR(c.proxima_conferencia)}{c.diasRestantes != null && <span style={{ fontSize: 10, color: CORES.fraco }}> ({c.diasRestantes < 0 ? Math.abs(c.diasRestantes) + 'd atrás' : c.diasRestantes + 'd'})</span>}</td>
              <td style={UI.td}><span style={{ background: sc.bg, color: sc.c, borderRadius: 999, padding: '2px 9px', fontSize: 11.5, fontWeight: 700 }}>{sc.t}</span></td>
              <td style={UI.td}>{c.ultima ? <span style={{ fontSize: 11.5 }}>{dBR(c.ultima.data)} · {c.ultima.por_nome || '—'} {c.ultima.ok ? '✓' : '✗'}</span> : <span style={{ color: CORES.fraco }}>—</span>}</td>
              <td style={UI.td}><div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => conferido(c.id)} title="marcar conferido hoje" style={{ ...UI.btn, cursor: 'pointer', background: CORES.marca, color: '#fff', borderColor: 'transparent', padding: '4px 10px', fontSize: 11.5 }}>✓ Conferido</button>
                {gestao && <button onClick={() => setForm({ id: c.id, nome: c.nome, frequencia_dias: c.frequencia_dias, responsavel_tipo: c.responsavel_tipo || 'comprador', responsavel_nome: c.responsavel_nome || '', proxima_conferencia: c.proxima_conferencia || '', ativo: c.ativo })} style={{ ...UI.btn, cursor: 'pointer', padding: '4px 8px', fontSize: 11.5 }}>editar</button>}
                {gestao && <button onClick={() => remover(c.id)} style={{ ...UI.btn, cursor: 'pointer', color: CORES.alerta, padding: '4px 8px', fontSize: 11.5 }}>remover</button>}
              </div></td>
            </tr>); })}
        </tbody></table>
    </div>
    <p style={{ fontSize: 11.5, color: CORES.suave }}>💡 Cada caderno tem uma <b>frequência</b> de conferência e um <b>responsável</b> (comprador ou pessoa). Ao marcar <b>✓ Conferido</b>, a próxima data avança pela frequência. O status fica <b style={{ color: CORES.alerta }}>Atrasado</b> quando passa da data.</p>
  </>);
}

// ── Fase 3: cruzamento do retorno da empresa × preço atual do Alpha ────────────────────────────────
function Cruzamento({ API, comps, classifs }) {
  const [filiais, setFiliais] = useState([]); const [filialRef, setFilialRef] = useState('entrerios');
  const [d, setD] = useState(null); const [carregando, setCarregando] = useState(false); const [erro, setErro] = useState(''); const [filtro, setFiltro] = useState('');
  const [b64, setB64] = useState(''); const [arqNome, setArqNome] = useState(''); const [abertos, setAbertos] = useState([]); const [vinc, setVinc] = useState(''); const [salvoMsg, setSalvoMsg] = useState('');
  const [comprador, setComprador] = useState(''); const [classif, setClassif] = useState(''); const [escopoEans, setEscopoEans] = useState(null); // Set de EAN p/ filtrar por comprador/classificação (null = sem escopo)
  useEffect(() => { API.get('/precificacao/pesquisa/filiais').then(r => setFiliais(r.data.filiais || [])).catch(() => {}); }, [API]);
  // Escopo por comprador/classificação: busca os EANs daquele recorte (reusa o endpoint da Pesquisa) e filtra os itens cruzados.
  useEffect(() => {
    if (!comprador && !classif) { setEscopoEans(null); return; }
    let vivo = true;
    API.get('/precificacao/pesquisa/produtos', { params: { comprador: comprador || undefined, classificacao: classif || undefined, limite: 5000 } })
      .then(r => { if (vivo) setEscopoEans(new Set((r.data.itens || []).map(i => String(i.ean)).filter(Boolean))); })
      .catch(() => { if (vivo) setEscopoEans(new Set()); });
    return () => { vivo = false; };
  }, [API, comprador, classif]);
  const onFile = e => { const f = e.target.files && e.target.files[0]; if (!f) return; setErro(''); setCarregando(true); setSalvoMsg(''); setVinc('');
    const fr = new FileReader(); fr.onload = () => { const b = String(fr.result).split(',')[1] || '';
      API.post('/precificacao/pesquisa/cruzar', { base64: b, filialRef }).then(r => {
        setD(r.data); setFiltro(''); setB64(b); setArqNome(f.name);
        if (r.data && r.data.porCidade) API.get('/precificacao/pesquisa/envios').then(rr => setAbertos((rr.data.itens || []).filter(x => x.status === 'pesquisando'))).catch(() => setAbertos([]));
      }).catch(er => { setErro(er.response?.data?.erro || 'Erro ao ler a planilha.'); setD(null); }).finally(() => setCarregando(false));
    }; fr.readAsDataURL(f); e.target.value = ''; };
  const marcarDevolvido = () => { if (!vinc) return; API.post(`/precificacao/pesquisa/envios/${vinc}/devolver`, { devolutiva_nome: arqNome, devolutiva_b64: b64 }).then(() => setSalvoMsg('✅ Vinculado ao envio e marcado como Devolvido no controle.')).catch(er => setSalvoMsg('⚠️ ' + (er.response?.data?.erro || 'erro ao salvar'))); };
  const salvarNovoRetorno = () => { API.post('/precificacao/pesquisa/envios/retorno', { devolutiva_nome: arqNome, devolutiva_b64: b64, cidades: (d.cidades || []).join(', ') }).then(() => setSalvoMsg('✅ Retorno registrado no controle de envios (Devolvido).')).catch(er => setSalvoMsg('⚠️ ' + (er.response?.data?.erro || 'erro ao salvar'))); };
  const stChip = s => s === 'mais_caro' ? { bg: '#fef2f2', c: CORES.alerta, t: 'Mais caro' } : s === 'mais_barato' ? { bg: '#ecfdf5', c: CORES.ok, t: 'Mais barato' } : s === 'igual' ? { bg: '#eff6ff', c: '#2563eb', t: 'Igual' } : { bg: '#f1f5f9', c: CORES.fraco, t: 'Sem concorrente' };
  const pm = !!(d && d.porCidade);
  const noEsc = i => !escopoEans || escopoEans.has(String(i.ean)); // dentro do escopo comprador/classificação?
  const itens = (d?.itens || []).filter(i => (!filtro || i.status === filtro) && noEsc(i));
  const conc = d?.concorrentes || [];
  // resumo recalculado quando há escopo (senão usa o resumo que veio do backend)
  const itensEsc = escopoEans ? (d?.itens || []).filter(noEsc) : null;
  const resumoNP = itensEsc ? { total: itensEsc.length, maisCaro: itensEsc.filter(i => i.status === 'mais_caro').length, maisBarato: itensEsc.filter(i => i.status === 'mais_barato').length, semConc: itensEsc.filter(i => i.status === 'sem_conc' || i.status === 'sem_concorrente').length } : (d?.resumo || {});
  return (<>
    <div style={{ ...UI.card, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
      <b style={{ fontSize: 13 }}>🔀 Cruzar retorno da pesquisa × Alpha</b>
      <label style={UI.fld}>Nosso preço (filial)<select value={filialRef} onChange={e => setFilialRef(e.target.value)} style={UI.inp}>{filiais.map(f => <option key={f.chave} value={f.chave}>{f.nome}</option>)}</select></label>
      <label style={UI.fld}>Comprador<select value={comprador} onChange={e => setComprador(e.target.value)} style={UI.inp}><option value="">Todos</option>{(comps || []).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
      <label style={UI.fld}>Classificação<select value={classif} onChange={e => setClassif(e.target.value)} style={{ ...UI.inp, minWidth: 160 }}><option value="">Todas</option>{(classifs || []).map(x => <option key={x.id} value={x.id}>{x.principal ? x.nome : '— ' + x.nome}</option>)}</select></label>
      {escopoEans && <span style={{ fontSize: 11, color: CORES.suave }}>escopo: {escopoEans.size} EAN</span>}
      <label style={{ ...UI.btn, cursor: 'pointer', background: CORES.marca, color: '#fff', borderColor: 'transparent' }}>⬆️ Subir planilha devolvida<input type="file" accept=".xlsx,.xls" onChange={onFile} style={{ display: 'none' }} /></label>
      {carregando && <span style={{ fontSize: 12, color: CORES.suave }}>⏳ lendo…</span>}
      {erro && <span style={{ fontSize: 12, color: CORES.alerta }}>⚠️ {erro}</span>}
      <span style={{ fontSize: 11.5, color: CORES.suave }}>Suba a planilha devolvida — o sistema detecta sozinho o formato da <b>Pricemet</b> (arquivo único com as cidades) e cruza com o preço atual do Alpha. A "filial" acima só vale pro formato antigo.</span>
    </div>
    {d && pm && <div style={{ ...UI.card, background: '#f0fdf4', border: '1px solid #bbf7d0', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <b style={{ fontSize: 12.5 }}>📨 Retorno de pesquisa recebido.</b>
      {salvoMsg ? <span style={{ fontSize: 12.5, color: salvoMsg[0] === '✅' ? CORES.ok : CORES.alerta, fontWeight: 600 }}>{salvoMsg}</span> : <>
        <span style={{ fontSize: 11.5, color: CORES.suave }}>Salvar no controle de envios?</span>
        {abertos.length > 0 && <>
          <select value={vinc} onChange={e => setVinc(e.target.value)} style={UI.inp}><option value="">— vincular a um envio em aberto —</option>{abertos.map(a => <option key={a.id} value={a.id}>{a.titulo} (enviado {a.enviadoEm})</option>)}</select>
          <button onClick={marcarDevolvido} disabled={!vinc} style={{ ...UI.btn, cursor: vinc ? 'pointer' : 'default', background: vinc ? CORES.marca : '#e5e7eb', color: vinc ? '#fff' : '#9ca3af', borderColor: 'transparent' }}>✅ Marcar este como devolvido</button>
          <span style={{ fontSize: 11, color: CORES.suave }}>ou</span>
        </>}
        <button onClick={salvarNovoRetorno} style={{ ...UI.btn, cursor: 'pointer' }}>➕ Salvar como novo registro</button>
      </>}
    </div>}
    {d && pm && <AlertaPricemet d={d} escopoEans={escopoEans} />}
    {d && !pm && <>
      <KpiGrid>
        <Kpi label="Produtos cruzados" valor={num(resumoNP.total || 0)} />
        <Kpi label="Estamos MAIS CAROS" valor={num(resumoNP.maisCaro || 0)} cor={(resumoNP.maisCaro || 0) ? CORES.alerta : CORES.ok} sub="acima do menor concorrente" />
        <Kpi label="Estamos mais baratos" valor={num(resumoNP.maisBarato || 0)} cor={CORES.ok} />
        <Kpi label="Sem preço de concorrente" valor={num(resumoNP.semConc || 0)} cor={CORES.fraco} />
      </KpiGrid>
      <div style={{ ...UI.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <b style={{ fontSize: 12.5 }}>Filtrar:</b>
        {[['', 'Todos'], ['mais_caro', '🔴 Mais caros'], ['mais_barato', '🟢 Mais baratos'], ['sem_conc', 'Sem concorrente']].map(([k, l]) => <button key={k} onClick={() => setFiltro(k)} style={{ ...UI.btn, cursor: 'pointer', ...(filtro === k ? { background: CORES.marca, color: '#fff', borderColor: 'transparent' } : {}) }}>{l}</button>)}
        <span style={{ marginLeft: 'auto', fontSize: 11.5, color: CORES.suave }}>Concorrentes: {conc.join(' · ') || '—'}</span>
      </div>
      <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
        <table style={UI.tabela}><thead><tr>{['Produto', 'EAN', 'Nosso preço', ...conc, 'Menor conc.', 'Gap', 'Status'].map((h, i) => <th key={h + i} style={i >= 2 ? thR : UI.th}>{h}</th>)}</tr></thead>
          <tbody>
            {itens.length === 0 && <tr><td colSpan={5 + conc.length} style={{ ...UI.td, padding: 16, color: CORES.fraco }}>Nada no filtro.</td></tr>}
            {itens.map((i, k) => { const sc = stChip(i.status); return (
              <tr key={k} style={{ background: i.status === 'mais_caro' ? '#fff7f7' : '#fff' }}>
                <td style={{ ...UI.td, fontWeight: 600 }}>{i.descricao}</td>
                <td style={UI.td}>{i.ean}</td>
                <td style={{ ...tdR, fontWeight: 700 }}>{i.nossoPreco != null ? brl(i.nossoPreco) : '—'}</td>
                {conc.map(c => <td key={c} style={{ ...tdR, color: i.precos[c] != null && i.menorConc === i.precos[c] ? CORES.ok : CORES.suave, fontWeight: i.menorConc === i.precos[c] ? 700 : 400 }}>{i.precos[c] != null ? brl(i.precos[c]) : '—'}</td>)}
                <td style={{ ...tdR, fontWeight: 700 }}>{i.menorConc != null ? brl(i.menorConc) : '—'}</td>
                <td style={{ ...tdR, fontWeight: 800, color: i.gap > 0 ? CORES.alerta : i.gap < 0 ? CORES.ok : CORES.suave }}>{i.gap != null ? (i.gap > 0 ? '+' : '') + brl(i.gap) + (i.gapPct != null ? ' (' + i.gapPct + '%)' : '') : '—'}</td>
                <td style={UI.td}><span style={{ background: sc.bg, color: sc.c, borderRadius: 999, padding: '2px 9px', fontSize: 11.5, fontWeight: 700 }}>{sc.t}</span></td>
              </tr>); })}
          </tbody></table>
      </div>
      <p style={{ fontSize: 11.5, color: CORES.suave }}>💡 "Nosso preço" vem do <b>Alpha ao vivo</b> (filial escolhida), casado por EAN. <b>Gap</b> = nosso − menor concorrente (positivo = estamos mais caros). As colunas de concorrente são detectadas automaticamente na planilha devolvida.</p>
    </>}
  </>);
}

// Alerta da devolutiva Pricemet (por cidade) — usado no Cruzamento e no detalhe de um Envio devolvido.
function AlertaPricemet({ d, escopoEans }) {
  const [filtro, setFiltro] = useState('mais_caro'); const [cidadeF, setCidadeF] = useState('');
  const stChip = s => s === 'mais_caro' ? { bg: '#fef2f2', c: CORES.alerta, t: 'Mais caro' } : s === 'mais_barato' ? { bg: '#ecfdf5', c: CORES.ok, t: 'Mais barato' } : s === 'igual' ? { bg: '#eff6ff', c: '#2563eb', t: 'Igual' } : s === 'sem_nosso' ? { bg: '#fffbeb', c: '#B45309', t: 'Sem preço nosso' } : { bg: '#f1f5f9', c: CORES.fraco, t: 'Sem concorrente' };
  const noEsc = i => !escopoEans || escopoEans.has(String(i.ean)); // escopo comprador/classificação
  const base = (d.itens || []).filter(noEsc);
  const resumo = escopoEans ? { total: base.length, cidades: new Set(base.map(i => i.cidade)).size, maisCaro: base.filter(i => i.status === 'mais_caro').length, maisBarato: base.filter(i => i.status === 'mais_barato').length, igual: base.filter(i => i.status === 'igual').length } : (d.resumo || {});
  const itens = base.filter(i => (!filtro || i.status === filtro) && (!cidadeF || i.cidade === cidadeF));
  const exportar = () => {
    const vn = v => v == null ? '' : String(v).replace('.', ',');       // decimal com vírgula (Excel pt-BR)
    const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Cidade', 'Produto', 'EAN', 'Nosso preço', 'Preço pesquisa', 'Menor concorrente', 'Concorrente', 'Gap R$', 'Gap %', 'Sugerido', 'Status'];
    const linhas = itens.map(i => [i.cidade, i.descricao, i.ean, vn(i.nossoPreco), vn(i.precoPesquisa), vn(i.menorConc), i.menorConcNome, vn(i.gap), vn(i.gapPct), vn(i.sugerido), stChip(i.status).t].map(esc).join(';'));
    const csv = '﻿' + [head.map(esc).join(';'), ...linhas].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'alerta-precificacao.csv'; a.click(); URL.revokeObjectURL(url);
  };
  return (<>
    <KpiGrid>
      <Kpi label="Comparações" valor={num(resumo.total || 0)} sub={(resumo.cidades || 0) + ' cidade(s)'} />
      <Kpi label="⚠️ Precisa ajustar" valor={num(resumo.maisCaro || 0)} cor={(resumo.maisCaro || 0) ? CORES.alerta : CORES.ok} sub="estamos acima do concorrente" />
      <Kpi label="Estamos mais baratos" valor={num(resumo.maisBarato || 0)} cor={CORES.ok} />
      <Kpi label="Preço igual" valor={num(resumo.igual || 0)} cor="#2563eb" />
    </KpiGrid>
    <div style={{ ...UI.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <b style={{ fontSize: 12.5 }}>Filtrar:</b>
      {[['mais_caro', '🔴 Precisa ajustar'], ['', 'Todos'], ['mais_barato', '🟢 Mais baratos'], ['igual', 'Igual']].map(([k, l]) => <button key={k} onClick={() => setFiltro(k)} style={{ ...UI.btn, cursor: 'pointer', ...(filtro === k ? { background: CORES.marca, color: '#fff', borderColor: 'transparent' } : {}) }}>{l}</button>)}
      <label style={UI.fld}>Cidade<select value={cidadeF} onChange={e => setCidadeF(e.target.value)} style={UI.inp}><option value="">Todas</option>{(d.cidades || []).map(c => <option key={c} value={c}>{c}</option>)}</select></label>
      <button onClick={exportar} disabled={!itens.length} style={{ ...UI.btn, cursor: itens.length ? 'pointer' : 'default', marginLeft: 'auto', background: itens.length ? CORES.marca : '#e5e7eb', color: itens.length ? '#fff' : '#9ca3af', borderColor: 'transparent' }}>⬇️ Exportar ({itens.length})</button>
    </div>
    <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
      <table style={UI.tabela}><thead><tr>{['Produto', 'Cidade', 'Nosso preço', 'Pesquisa', 'Menor conc.', 'Concorrente', 'Gap', 'Sugerido', 'Status'].map((h, i) => <th key={h + i} style={(i >= 2 && i <= 4) || i === 6 || i === 7 ? thR : UI.th}>{h}</th>)}</tr></thead>
        <tbody>
          {itens.length === 0 && <tr><td colSpan={9} style={{ ...UI.td, padding: 16, color: CORES.ok, fontWeight: 600 }}>✅ Nada neste filtro.</td></tr>}
          {itens.map((i, k) => { const sc = stChip(i.status); return (
            <tr key={k} style={{ background: i.status === 'mais_caro' ? '#fff7f7' : '#fff' }}>
              <td style={{ ...UI.td, fontWeight: 600 }}>{i.descricao}<div style={{ fontSize: 10.5, color: CORES.suave, fontWeight: 400 }}>EAN {i.ean}</div></td>
              <td style={UI.td}>{i.cidade}</td>
              <td style={{ ...tdR, fontWeight: 700 }}>{i.nossoPreco != null ? brl(i.nossoPreco) : '—'}{i.nossoCheio != null && i.descPct ? <div style={{ fontSize: 9.5, color: CORES.suave, fontWeight: 400 }}>cheio {brl(i.nossoCheio)} · −{Math.round(i.descPct)}%</div> : null}</td>
              <td style={{ ...tdR, color: CORES.suave }}>{i.precoPesquisa != null ? brl(i.precoPesquisa) : '—'}</td>
              <td style={{ ...tdR, fontWeight: 700, color: CORES.ok }}>{i.menorConc != null ? brl(i.menorConc) : '—'}</td>
              <td style={{ ...UI.td, fontSize: 11.5, color: CORES.suave }}>{i.menorConcNome || '—'}</td>
              <td style={{ ...tdR, fontWeight: 800, color: i.gap > 0 ? CORES.alerta : i.gap < 0 ? CORES.ok : CORES.suave }}>{i.gap != null ? (i.gap > 0 ? '+' : '') + brl(i.gap) + (i.gapPct != null ? ' (' + i.gapPct + '%)' : '') : '—'}</td>
              <td style={{ ...tdR, fontWeight: 700, color: i.sugerido != null ? '#0d6b5e' : CORES.suave }}>{i.sugerido != null ? brl(i.sugerido) : '—'}</td>
              <td style={UI.td}><span style={{ background: sc.bg, color: sc.c, borderRadius: 999, padding: '2px 9px', fontSize: 11.5, fontWeight: 700 }}>{sc.t}</span></td>
            </tr>); })}
        </tbody></table>
    </div>
    <p style={{ fontSize: 11.5, color: CORES.suave }}>💡 Cada cidade compara contra a <b>nossa loja daquela cidade</b>. <b>Nosso preço</b> = <b>último preço de venda</b> real praticado (balcão+PEC, PBM externo fora; o "cheio" aparece embaixo) — não o preço cheio. <b>Pesquisa</b> = o preço anotado pelo pesquisador. <b>Precisa ajustar</b> = estamos acima do menor concorrente; <b>Sugerido</b> já com terminação ,90/,99. Use <b>⬇️ Exportar</b> pra levar o alerta pra equipe.</p>
  </>);
}

// ── Controle de ENVIOS da pesquisa: registra a planilha enviada (Pesquisando) e fecha ao subir a devolutiva ──
function Envios({ API, gestao }) {
  const [lista, setLista] = useState(null); const [erro, setErro] = useState(''); const [busy, setBusy] = useState(false);
  const [arq, setArq] = useState(null); const [detalhe, setDetalhe] = useState(null);
  const [corr, setCorr] = useState(null); // { envioId, titulo, data } — painel de acompanhamento de correções
  const abrirCorr = (it) => API.get(`/precificacao/pesquisa/envios/${it.id}/correcoes`).then(r => setCorr({ envioId: it.id, titulo: it.titulo, data: r.data })).catch(() => {});
  const recarCorr = () => corr && API.get(`/precificacao/pesquisa/envios/${corr.envioId}/correcoes`).then(r => setCorr(c => ({ ...c, data: r.data }))).catch(() => {});
  const marcarCorr = (cid, corrigido) => API.put(`/precificacao/pesquisa/correcoes/${cid}`, { corrigido }).then(recarCorr).catch(() => {});
  const conferirErp = () => corr && API.post(`/precificacao/pesquisa/envios/${corr.envioId}/correcoes/atualizar`).then(recarCorr).catch(() => {});
  const vazio = { titulo: '', cidades: '', enviado_em: new Date().toISOString().slice(0, 10), prazo: '', obs: '' };
  const [form, setForm] = useState(vazio);
  const carregar = () => API.get('/precificacao/pesquisa/envios').then(r => setLista(r.data)).catch(() => setLista({ itens: [], resumo: {} }));
  useEffect(() => { carregar(); }, [API]); // eslint-disable-line
  const b64De = (f, cb) => { const fr = new FileReader(); fr.onload = () => cb(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(f); };
  const pegarEnviada = e => { const f = e.target.files && e.target.files[0]; if (!f) return; b64De(f, b64 => setArq({ nome: f.name, b64 })); e.target.value = ''; };
  const salvar = () => {
    if (!form.titulo.trim()) { setErro('Informe um título (ex.: "50 Idosos - Físico").'); return; }
    setBusy(true); setErro('');
    API.post('/precificacao/pesquisa/envios', { ...form, arquivo_nome: arq?.nome || '', arquivo_b64: arq?.b64 || '' })
      .then(() => { setForm(vazio); setArq(null); carregar(); }).catch(er => setErro(er.response?.data?.erro || 'Erro ao salvar.')).finally(() => setBusy(false));
  };
  const subirDevolutiva = (id, e) => { const f = e.target.files && e.target.files[0]; if (!f) return; setBusy(true); setErro('');
    b64De(f, b64 => API.post(`/precificacao/pesquisa/envios/${id}/devolver`, { devolutiva_nome: f.name, devolutiva_b64: b64 })
      .then(r => { setDetalhe(r.data.cruzamento); carregar(); }).catch(er => setErro(er.response?.data?.erro || 'Erro ao ler a devolutiva.')).finally(() => setBusy(false)));
    e.target.value = '';
  };
  const verAlerta = id => { setBusy(true); API.get(`/precificacao/pesquisa/envios/${id}/alerta`).then(r => setDetalhe(r.data)).catch(() => setErro('Não consegui reabrir o alerta.')).finally(() => setBusy(false)); };
  const reprocessar = (it) => { if (!window.confirm('Reprocessar a devolutiva guardada com a leitura atual?\n\nRegrava as correções (cidade/concorrente/sugerido) e RESETA as marcações de "corrigido" deste envio. Use quando a cidade ou o concorrente estiverem vazios/errados.')) return; setBusy(true); setErro(''); API.post(`/precificacao/pesquisa/envios/${it.id}/reprocessar`).then(r => { setDetalhe(r.data.cruzamento); carregar(); if (corr && corr.envioId === it.id) abrirCorr(it); }).catch(er => setErro(er.response?.data?.erro || 'Erro ao reprocessar.')).finally(() => setBusy(false)); };
  const baixar = (id, qual, nome) => API.get(`/precificacao/pesquisa/envios/${id}/arquivo`, { params: { qual }, responseType: 'blob' }).then(res => { const url = URL.createObjectURL(res.data); const a = document.createElement('a'); a.href = url; a.download = nome || qual + '.xlsx'; a.click(); URL.revokeObjectURL(url); }).catch(() => {});
  const mudarStatus = (id, status) => API.post(`/precificacao/pesquisa/envios/${id}/status`, { status }).then(carregar).catch(() => {});
  const excluir = id => { if (!window.confirm('Excluir este envio do controle?')) return; API.delete(`/precificacao/pesquisa/envios/${id}`).then(carregar).catch(() => {}); };
  const hoje = new Date().toISOString().slice(0, 10);
  const stEnvio = s => s === 'pesquisando' ? { bg: '#fffbeb', c: '#B45309', t: '🔎 Pesquisando' } : s === 'devolvido' ? { bg: '#ecfdf5', c: CORES.ok, t: '✅ Devolvido' } : { bg: '#f1f5f9', c: CORES.fraco, t: 'Cancelado' };
  const itens = lista?.itens || []; const R = lista?.resumo || {};
  return (<>
    <KpiGrid>
      <Kpi label="Envios" valor={num(R.total || 0)} />
      <Kpi label="🔎 Pesquisando" valor={num(R.pesquisando || 0)} cor={(R.pesquisando || 0) ? '#B45309' : CORES.ok} sub="aguardando devolução" />
      <Kpi label="✅ Devolvidos" valor={num(R.devolvido || 0)} cor={CORES.ok} />
      <Kpi label="⏰ Atrasados" valor={num(R.atrasados || 0)} cor={(R.atrasados || 0) ? CORES.alerta : CORES.ok} sub="passou do prazo" />
    </KpiGrid>
    {gestao && <div style={{ ...UI.card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
      <b style={{ fontSize: 13, width: '100%' }}>📨 Registrar envio</b>
      <label style={UI.fld}>Título<input value={form.titulo} onChange={e => setForm({ ...form, titulo: e.target.value })} placeholder="ex.: 50 Idosos - Físico" style={{ ...UI.inp, minWidth: 190 }} /></label>
      <label style={UI.fld}>Cidades<input value={form.cidades} onChange={e => setForm({ ...form, cidades: e.target.value })} placeholder="ex.: Esplanada, Rio Real…" style={{ ...UI.inp, minWidth: 180 }} /></label>
      <label style={UI.fld}>Enviado em<input type="date" value={form.enviado_em} onChange={e => setForm({ ...form, enviado_em: e.target.value })} style={UI.inp} /></label>
      <label style={UI.fld}>Previsão retorno<input type="date" value={form.prazo} onChange={e => setForm({ ...form, prazo: e.target.value })} style={UI.inp} /></label>
      <label style={UI.fld}>Obs<input value={form.obs} onChange={e => setForm({ ...form, obs: e.target.value })} style={{ ...UI.inp, minWidth: 140 }} /></label>
      <label style={{ ...UI.btn, cursor: 'pointer' }}>{arq ? '📎 ' + arq.nome.slice(0, 22) : '📎 Anexar planilha enviada'}<input type="file" accept=".xlsx,.xls" onChange={pegarEnviada} style={{ display: 'none' }} /></label>
      <button onClick={salvar} disabled={busy} style={{ ...UI.btn, cursor: 'pointer', background: CORES.marca, color: '#fff', borderColor: 'transparent' }}>{busy ? '…' : 'Salvar envio'}</button>
      {erro && <span style={{ fontSize: 12, color: CORES.alerta, width: '100%' }}>⚠️ {erro}</span>}
    </div>}
    {!gestao && erro && <div style={{ ...UI.card, color: CORES.alerta }}>⚠️ {erro}</div>}
    <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
      <table style={UI.tabela}><thead><tr>{['Título', 'Cidades', 'Enviado em', 'Previsão', 'Status', 'Alerta', 'Ações'].map((h, i) => <th key={h} style={UI.th}>{h}</th>)}</tr></thead>
        <tbody>
          {itens.length === 0 && <tr><td colSpan={7} style={{ ...UI.td, padding: 16, color: CORES.fraco }}>Nenhum envio registrado{gestao ? ' — registre acima.' : '.'}</td></tr>}
          {itens.map(it => { const sc = stEnvio(it.status); const atras = it.status === 'pesquisando' && it.prazo && it.prazo < hoje; return (
            <tr key={it.id} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ ...UI.td, fontWeight: 600 }}>{it.titulo}{it.qtdProdutos ? <span style={{ fontSize: 11, color: CORES.suave, fontWeight: 400 }}> · {it.qtdProdutos} prod.</span> : ''}{it.obs ? <div style={{ fontSize: 10.5, color: CORES.suave, fontWeight: 400 }}>{it.obs}</div> : ''}</td>
              <td style={{ ...UI.td, fontSize: 11.5, color: CORES.suave }}>{it.cidades || '—'}</td>
              <td style={UI.td}>{it.enviadoEm}</td>
              <td style={{ ...UI.td, color: atras ? CORES.alerta : CORES.suave, fontWeight: atras ? 700 : 400 }}>{it.prazo || '—'}{atras ? ' ⏰' : ''}</td>
              <td style={UI.td}><span style={{ background: sc.bg, color: sc.c, borderRadius: 999, padding: '2px 9px', fontSize: 11.5, fontWeight: 700 }}>{sc.t}</span>{it.devolvidoEm ? <div style={{ fontSize: 10.5, color: CORES.suave }}>{it.devolvidoEm}</div> : ''}</td>
              <td style={UI.td}>{it.resumo ? <span style={{ fontSize: 11.5 }}><b style={{ color: (it.resumo.maisCaro || 0) ? CORES.alerta : CORES.ok }}>{num(it.resumo.maisCaro || 0)}</b> ajustar{it.temDevolutiva ? <> · <button onClick={() => verAlerta(it.id)} style={{ ...UI.btn, cursor: 'pointer', padding: '2px 7px', fontSize: 11 }}>ver</button></> : ''}</span> : '—'}</td>
              <td style={UI.td}><div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {it.temArquivo && <button onClick={() => baixar(it.id, 'enviado', it.arquivoNome)} style={{ ...UI.btn, cursor: 'pointer', padding: '3px 7px', fontSize: 11 }}>⬇️ enviada</button>}
                {gestao && it.status === 'pesquisando' && <label style={{ ...UI.btn, cursor: 'pointer', padding: '3px 7px', fontSize: 11, background: CORES.marca, color: '#fff', borderColor: 'transparent' }}>📥 devolutiva<input type="file" accept=".xlsx,.xls" onChange={e => subirDevolutiva(it.id, e)} style={{ display: 'none' }} /></label>}
                {it.status === 'devolvido' && (it.resumo?.maisCaro || 0) > 0 && <button onClick={() => abrirCorr(it)} style={{ ...UI.btn, cursor: 'pointer', padding: '3px 7px', fontSize: 11, background: '#fef7e8', color: '#8a5a00', fontWeight: 700 }}>📋 correções</button>}
                {gestao && it.temDevolutiva && <button onClick={() => baixar(it.id, 'devolutiva', it.devolutivaNome)} style={{ ...UI.btn, cursor: 'pointer', padding: '3px 7px', fontSize: 11 }}>⬇️ devol.</button>}
                {gestao && it.status === 'devolvido' && it.temDevolutiva && <button onClick={() => reprocessar(it)} title="Relê a devolutiva guardada com a versão atual do sistema e regrava as correções (conserta cidade/concorrente vazios de envios antigos). Reseta as marcações de corrigido." style={{ ...UI.btn, cursor: 'pointer', padding: '3px 7px', fontSize: 11 }}>🔄 reprocessar</button>}
                {gestao && it.status !== 'cancelado' && it.status !== 'devolvido' && <button onClick={() => mudarStatus(it.id, 'cancelado')} style={{ ...UI.btn, cursor: 'pointer', padding: '3px 7px', fontSize: 11 }}>cancelar</button>}
                {gestao && <button onClick={() => excluir(it.id)} style={{ ...UI.btn, cursor: 'pointer', padding: '3px 7px', fontSize: 11, color: CORES.alerta }}>🗑️</button>}
              </div></td>
            </tr>); })}
        </tbody></table>
    </div>
    {busy && <div style={{ fontSize: 12, color: CORES.suave }}>⏳ processando…</div>}
    {detalhe && <div style={{ ...UI.card }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}><b style={{ fontSize: 13 }}>🔀 Alerta da devolutiva</b>
        <button onClick={() => setDetalhe(null)} style={{ ...UI.btn, cursor: 'pointer', marginLeft: 'auto', padding: '3px 9px' }}>✕ fechar</button></div>
      {(detalhe.itens || []).length ? <AlertaPricemet d={detalhe} /> : <span style={{ fontSize: 12, color: CORES.suave }}>Sem itens para comparar nesta devolutiva.</span>}
    </div>}
    {corr && (() => { const R = corr.data.resumo || {}; const rR = { ...UI.td, textAlign: 'right', whiteSpace: 'nowrap' }; return <div style={{ ...UI.card }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 13 }}>📋 Acompanhamento de correções — {corr.titulo}</b>
        <span style={{ fontSize: 12 }}><b style={{ color: R.pendentes ? CORES.alerta : CORES.ok }}>{R.corrigidos}/{R.total}</b> corrigidos ({R.pct}%){R.confirmados ? ` · ${R.confirmados} confirmados no ERP` : ''}</span>
        <button onClick={conferirErp} style={{ ...UI.btn, cursor: 'pointer', padding: '3px 9px', fontSize: 11 }} title="Recruza a devolutiva × preço atual do ERP e confirma automático quem já não está mais caro">🔄 Conferir no ERP</button>
        <button onClick={() => setCorr(null)} style={{ ...UI.btn, cursor: 'pointer', marginLeft: 'auto', padding: '3px 9px' }}>✕ fechar</button>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: '#eef1f4', overflow: 'hidden', marginBottom: 10 }}><div style={{ width: (R.pct || 0) + '%', height: '100%', background: (R.pct || 0) >= 100 ? CORES.ok : CORES.marca, transition: 'width .2s' }} /></div>
      <div style={{ overflowX: 'auto' }}>
        <table style={UI.tabela}><thead><tr>{['Produto', 'Cidade', 'Nosso preço', 'Menor conc.', 'Concorrente', 'Sugerido', 'Gap', 'Correção'].map((h, i) => <th key={h} style={i >= 2 && i <= 6 ? { ...UI.th, textAlign: 'right' } : UI.th}>{h}</th>)}</tr></thead>
          <tbody>
            {(corr.data.itens || []).map(c => (
              <tr key={c.id} style={{ borderTop: '1px solid #f3f4f6', background: c.status === 'corrigido' ? '#f0fdf4' : undefined }}>
                <td style={{ ...UI.td, fontWeight: 600 }}>{c.produto}{c.ean ? <div style={{ fontSize: 10, color: CORES.suave, fontWeight: 400 }}>EAN {c.ean}</div> : ''}</td>
                <td style={{ ...UI.td, fontSize: 11.5 }}>{c.cidade || '—'}</td>
                <td style={rR}>{brl(c.nosso_preco)}{c.nosso_cheio != null && c.desc_pct ? <div style={{ fontSize: 9, color: CORES.suave, fontWeight: 400 }}>cheio {brl(c.nosso_cheio)} · −{Math.round(c.desc_pct)}%</div> : null}</td>
                <td style={{ ...rR, color: CORES.ok, fontWeight: 700 }}>{brl(c.menor_conc)}</td>
                <td style={{ ...UI.td, fontSize: 11.5, color: CORES.suave }}>{c.concorrente || '—'}</td>
                <td style={{ ...rR, color: CORES.marca, fontWeight: 800 }}>{brl(c.sugerido)}</td>
                <td style={{ ...rR, color: CORES.alerta }}>{c.gap != null ? '+' + brl(c.gap) : '—'}</td>
                <td style={UI.td}>{c.status === 'corrigido'
                  ? <span style={{ fontSize: 11, color: CORES.ok, fontWeight: 700, whiteSpace: 'nowrap' }}>✅ corrigido{c.confirmado_erp ? ' (ERP)' : ''} <button onClick={() => marcarCorr(c.id, false)} title="desfazer" style={{ border: 'none', background: 'none', cursor: 'pointer', color: CORES.suave }}>↺</button>{c.corrigido_por ? <div style={{ fontSize: 9.5, color: CORES.suave, fontWeight: 400 }}>{c.corrigido_por}</div> : ''}</span>
                  : <button onClick={() => marcarCorr(c.id, true)} style={{ ...UI.btn, cursor: 'pointer', padding: '3px 9px', fontSize: 11, background: CORES.marca, color: '#fff', borderColor: 'transparent' }}>marcar corrigido</button>}</td>
              </tr>
            ))}
            {!(corr.data.itens || []).length && <tr><td colSpan={8} style={{ ...UI.td, padding: 14, color: CORES.ok }}>🎉 Nenhum item pra corrigir neste envio.</td></tr>}
          </tbody></table>
      </div>
      <p style={{ fontSize: 11, color: CORES.suave, marginTop: 6 }}>O <b>responsável</b> marca cada item quando ajusta o preço. <b>🔄 Conferir no ERP</b> recruza a devolutiva × preço atual e confirma sozinho os que já não estão mais caros — assim você vê se as correções estão sendo feitas de verdade.</p>
    </div>; })()}
    <p style={{ fontSize: 11.5, color: CORES.suave }}>💡 Registre a planilha que você enviou pra pesquisa — fica como <b>🔎 Pesquisando</b> até você subir a <b>📥 devolutiva</b>, quando o sistema já roda o cruzamento, mostra quantos <b>precisam ajustar</b> e marca <b>✅ Devolvido</b>.</p>
  </>);
}

// ── Motor de Precificação: simulador item a item (ERP ao vivo) — nível, subgrupo e 3 modos de ajuste
//    (por preço / desconto / markup), com Lucro Bruto Atual × Ajustado e geração da pesquisa de preço.
const CURVAS = ['A', 'B', 'C', 'D'];
const MODOS = { preco: 'Preço R$', desconto: 'Desc %', markup: 'Markup %' };
const pctTxt = v => (v == null ? '—' : v + '%');

function LinhaAjuste({ it, onApply, onLimpar, disabled }) {
  const aj = it.ajuste;
  const valIni = aj ? (aj.modo === 'preco' ? aj.valor : Math.round(aj.valor * 1000) / 10) : '';
  const [modo, setModo] = useState(aj ? aj.modo : '');
  const [valor, setValor] = useState(valIni);
  useEffect(() => { setModo(aj ? aj.modo : ''); setValor(aj ? (aj.modo === 'preco' ? aj.valor : Math.round(aj.valor * 1000) / 10) : ''); }, [aj]); // ressincroniza após recarregar
  const commit = () => { if (valor === '' || valor == null) return; onApply(modo, valor); };
  const trocaModo = (m) => { setModo(m); if (!m) { onLimpar(); } };
  return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
      <select value={modo} onChange={e => trocaModo(e.target.value)} disabled={disabled} style={{ ...UI.inp, padding: '3px 4px', fontSize: 11, width: 82 }}>
        <option value="">— ajustar</option>
        {Object.entries(MODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {modo && <>
        <input type="number" step="0.01" value={valor} onChange={e => setValor(e.target.value)} onKeyDown={e => e.key === 'Enter' && commit()} disabled={disabled}
          placeholder={modo === 'preco' ? 'R$' : '%'} style={{ ...UI.inp, padding: '3px 5px', fontSize: 11.5, width: 62 }} />
        <button onClick={commit} disabled={disabled} title="aplicar" style={{ border: 'none', background: CORES.marcaEsc, color: '#fff', borderRadius: 6, padding: '3px 7px', fontSize: 11, cursor: 'pointer', fontWeight: 700 }}>✓</button>
        {aj && <button onClick={onLimpar} disabled={disabled} title="limpar ajuste" style={{ border: 'none', background: 'none', color: CORES.fraco, cursor: 'pointer', fontSize: 13 }}>×</button>}
      </>}
    </div>
  );
}

function ConfigMotorModal({ API, config, onClose, onSaved }) {
  const [niveis, setNiveis] = useState((config.niveis || []).map(n => ({ ...n })));
  const [curvaSub, setCurvaSub] = useState({ ...(config.subgrupoPorCurva || {}) });
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const salvar = () => { setBusy(true); API.put('/precificacao/motor/config', { niveis, subgrupoPorCurva: curvaSub })
    .then(r => { onSaved(r.data.config); setMsg('✅ Salvo.'); setTimeout(onClose, 500); }).catch(() => setMsg('⚠️ Erro ao salvar.')).finally(() => setBusy(false)); };
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 60, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: 40 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, padding: 18, width: 560, maxWidth: '94vw', maxHeight: '86vh', overflowY: 'auto', boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}><b style={{ fontSize: 15 }}>⚙️ Configuração do Motor</b><button onClick={onClose} style={{ marginLeft: 'auto', border: 'none', background: 'none', fontSize: 20, cursor: 'pointer', color: '#94a3b8' }}>×</button></div>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Faixas de Nível de preço (teto do PMC)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8, marginBottom: 16 }}>
          {niveis.map((n, i) => <label key={n.nivel} style={{ fontSize: 11.5, color: CORES.suave }}>Nível {n.nivel}{n.ate == null ? ' (acima)' : ' (até R$)'}
            <input type="number" step="0.01" value={n.ate == null ? '' : n.ate} disabled={n.ate == null}
              onChange={e => setNiveis(ns => ns.map((x, j) => j === i ? { ...x, ate: e.target.value === '' ? null : Number(e.target.value) } : x))}
              style={{ ...UI.inp, width: '100%', fontSize: 12, marginTop: 2 }} /></label>)}
        </div>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Subgrupo padrão por curva ABC <span style={{ fontWeight: 400, color: CORES.suave, fontSize: 11 }}>(o palpite inicial; você ajusta item a item na tabela)</span></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          {CURVAS.map(c => <label key={c} style={{ fontSize: 11.5, color: CORES.suave }}>Curva {c}
            <select value={curvaSub[c] || ''} onChange={e => setCurvaSub(s => ({ ...s, [c]: e.target.value }))} style={{ ...UI.inp, fontSize: 12, marginTop: 2, display: 'block' }}>
              {['TRÁFEGO', 'RENDA', 'COMBATE'].map(s => <option key={s} value={s}>{s}</option>)}
            </select></label>)}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button onClick={salvar} disabled={busy} style={{ ...UI.btn, cursor: 'pointer', background: CORES.marcaEsc, color: '#fff', borderColor: 'transparent', fontWeight: 700 }}>{busy ? '…' : '💾 Salvar'}</button>
          <button onClick={onClose} style={{ ...UI.btn, cursor: 'pointer' }}>Cancelar</button>
          {msg && <span style={{ fontSize: 12, color: msg[0] === '✅' ? CORES.ok : CORES.alerta, fontWeight: 600 }}>{msg}</span>}
        </div>
      </div>
    </div>
  );
}

function MotorPrecificacao({ API, lojas, comps, classifs, gestao }) {
  const per = usePeriodo('90');
  const [loja, setLoja] = useState(''); const [comp, setComp] = useState(''); const [classif, setClassif] = useState('');
  const [grupo, setGrupo] = useState(''); const [curva, setCurva] = useState(''); const [subF, setSubF] = useState(''); const [alerta, setAlerta] = useState('');
  const [d, setD] = useState(null); const [carreg, setCarreg] = useState(false); const [msg, setMsg] = useState('');
  const [sel, setSel] = useState(() => new Set()); const [cfgAberto, setCfgAberto] = useState(false); const [baixando, setBaixando] = useState(false);
  const [gruposAll, setGruposAll] = useState([]);

  const carregar = useCallback((forcar) => {
    setCarreg(true);
    const params = { loja, comprador: comp || undefined, classificacao: classif || undefined,
      grupo: grupo || undefined, curva: curva || undefined, subgrupo: subF || undefined, alerta: alerta || undefined, ...(per.params || {}) };
    if (forcar) params.forcar = '1';
    API.get('/precificacao/motor', { params }).then(r => {
      setD(r.data);
      if (!grupo) setGruposAll([...new Set((r.data.itens || []).map(i => i.grupo).filter(Boolean))].sort());
    }).catch(() => setD(null)).finally(() => setCarreg(false));
  }, [API, loja, comp, classif, grupo, curva, subF, alerta, per.periodo, per.ini, per.fim]); // eslint-disable-line
  useEffect(() => { carregar(); }, [carregar]);

  const itens = (d && d.itens) || [];
  const lb = (d && d.lucroBruto) || [];
  const subgrupos = (d && d.subgrupos) || ['TRÁFEGO', 'RENDA', 'COMBATE'];
  const totalLB = lb.find(b => b.chave === 'total');
  const nAbaixo = itens.filter(i => i.abaixoCusto).length, nAcima = itens.filter(i => i.acimaPmc).length, nAjust = itens.filter(i => i.ajuste).length;

  const aplicarAjuste = (it, modo, valorRaw) => {
    let valor = Number(valorRaw) || 0;
    if (modo === 'desconto' || modo === 'markup') valor = valor / 100; // % → fração
    API.post('/precificacao/motor/ajuste', { produto_id: it.produtoId, modo, valor }).then(() => carregar()).catch(e => setMsg('⚠️ ' + (e.response?.data?.erro || 'erro')));
  };
  const limparAjuste = (it) => API.post('/precificacao/motor/ajuste', { produto_id: it.produtoId, modo: null, valor: null }).then(() => carregar()).catch(() => {});
  const mudarSubgrupo = (it, sg) => API.post('/precificacao/motor/subgrupo', { produto_id: it.produtoId, subgrupo: sg || null }).then(() => carregar()).catch(() => {});

  const toggleSel = (it) => setSel(s => { const n = new Set(s); n.has(it.produtoId) ? n.delete(it.produtoId) : n.add(it.produtoId); return n; });
  const allSel = itens.length > 0 && itens.every(i => sel.has(i.produtoId));
  const toggleAll = () => setSel(allSel ? new Set() : new Set(itens.map(i => i.produtoId)));
  const gerarPesquisa = () => {
    const ids = [...sel]; if (!ids.length) { setMsg('Selecione ao menos 1 produto.'); return; }
    setBaixando(true);
    API.post('/precificacao/pesquisa/planilha', { produtoIds: ids }, { responseType: 'blob' })
      .then(res => { const url = URL.createObjectURL(new Blob([res.data])); const a = document.createElement('a'); a.href = url; a.download = 'PESQUISA_PRECO_MOTOR.xlsx'; a.click(); URL.revokeObjectURL(url); })
      .catch(() => setMsg('⚠️ Erro ao gerar a planilha.')).finally(() => setBaixando(false));
  };

  const corNivel = n => n == null ? '#e2e8f0' : ['#eef2ff', '#e0e7ff', '#c7d2fe', '#a5b4fc', '#818cf8', '#6366f1', '#4f46e5', '#4338ca', '#3730a3', '#312e81'][Math.max(0, Math.min(9, n - 1))];
  const corGrupo = { 'PRESCRIÇÃO': '#2c5577', 'GENÉRICO': '#15803d', 'SIMILAR': '#b45309', 'PERFUMARIA': '#be185d' };

  return (<>
    <FiltroBar>
      <label style={UI.fld}>Loja<select value={loja} onChange={e => setLoja(e.target.value)} style={{ ...UI.inp, minWidth: 160 }}><option value="">Rede (todas)</option>{(lojas || []).map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
      <label style={UI.fld}>Comprador<select value={comp} onChange={e => setComp(e.target.value)} style={UI.inp}><option value="">Todos</option>{(comps || []).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
      <label style={UI.fld}>Classificação<select value={classif} onChange={e => setClassif(e.target.value)} style={{ ...UI.inp, minWidth: 160 }}><option value="">Todas</option>{(classifs || []).map(x => <option key={x.id} value={x.id}>{x.principal ? x.nome : '— ' + x.nome}</option>)}</select></label>
      <CampoPeriodo {...per} diasOpc={[30, 60, 90, 120, 180]} />
      <label style={UI.fld}>Grupo<select value={grupo} onChange={e => setGrupo(e.target.value)} style={UI.inp}><option value="">Todos</option>{gruposAll.map(g => <option key={g} value={g}>{g}</option>)}</select></label>
      <label style={UI.fld}>Curva<select value={curva} onChange={e => setCurva(e.target.value)} style={{ ...UI.inp, width: 70 }}><option value="">Todas</option>{CURVAS.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
      <label style={UI.fld}>Subgrupo<select value={subF} onChange={e => setSubF(e.target.value)} style={UI.inp}><option value="">Todos</option>{subgrupos.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
      <label style={UI.fld}>Mostrar<select value={alerta} onChange={e => setAlerta(e.target.value)} style={UI.inp}><option value="">Tudo</option><option value="abaixo">⚠️ Abaixo do custo</option><option value="acima">⬆️ Acima do PMC</option><option value="ajustados">✏️ Ajustados</option></select></label>
      {gestao && <button onClick={() => setCfgAberto(true)} style={{ ...UI.btn, cursor: 'pointer' }}>⚙️ Níveis</button>}
      <button onClick={() => carregar(true)} style={{ ...UI.btn, cursor: 'pointer' }}>🔄 Atualizar</button>
    </FiltroBar>

    {cfgAberto && d && <ConfigMotorModal API={API} config={d.config} onClose={() => setCfgAberto(false)} onSaved={() => carregar(true)} />}

    {carreg && !d ? <div style={UI.card}>⏳ Carregando o motor do ERP…</div> :
     !d ? <div style={UI.card}>⚠️ Não foi possível carregar (ERP indisponível). Tente Atualizar.</div> :
     d.erro ? <div style={UI.card}>⚠️ {d.erro}</div> :
     d.semComprador ? <div style={UI.card}>O comprador selecionado não tem grupos/classificações vinculados.</div> : <>

      <KpiGrid>
        <Kpi label="Itens" valor={num(d.total)} sub={d.mostrando < d.total ? `mostrando ${num(d.mostrando)}` : (d.nMeses + ' ' + (d.nMeses > 1 ? 'meses' : 'mês'))} />
        <Kpi label="⚠️ Abaixo do custo" valor={nAbaixo} cor={nAbaixo ? CORES.alerta : CORES.ok} />
        <Kpi label="⬆️ Acima do PMC" valor={nAcima} cor={nAcima ? CORES.alerta : CORES.ok} />
        <Kpi label="✏️ Ajustados" valor={nAjust} cor={nAjust ? CORES.marca : undefined} />
        {totalLB && <Kpi label="💰 Ganho de lucro / mês" valor={brl0(totalLB.ganhoLucroMes)} cor={totalLB.ganhoLucroMes > 0 ? CORES.ok : totalLB.ganhoLucroMes < 0 ? CORES.alerta : undefined} sub="simulação × atual" />}
      </KpiGrid>

      {lb.length > 0 && <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
        <div style={{ padding: '10px 14px 4px', fontWeight: 700, fontSize: 13.5 }}>📊 Lucro Bruto — Atual × Ajustado <span style={{ fontWeight: 400, color: CORES.suave, fontSize: 11.5 }}>(média mensal · sobre o conjunto filtrado)</span></div>
        <table style={UI.tabela}>
          <thead><tr>{['Recorte', 'Itens', 'Venda líq./mês (atual)', 'LB/mês (atual)', 'Margem', 'Venda líq./mês (ajust.)', 'LB/mês (ajust.)', 'Margem', 'Ganho/mês'].map((h, i) => <th key={h} style={i >= 1 ? thR : UI.th}>{h}</th>)}</tr></thead>
          <tbody>{lb.map(b => <tr key={b.chave} style={{ background: b.chave === 'total' ? '#f1f5f9' : b.chave === 'medicamentos' ? '#fafafa' : '#fff', fontWeight: b.chave === 'total' ? 700 : 400 }}>
            <td style={UI.td}>{b.titulo}</td>
            <td style={tdR}>{num(b.itens)}</td>
            <td style={tdR}>{brl0(b.atual.liquidoMes)}</td>
            <td style={tdR}>{brl0(b.atual.lucroBrutoMes)}</td>
            <td style={{ ...tdR, color: b.atual.margem < 0 ? CORES.alerta : CORES.suave }}>{pctTxt(b.atual.margem)}</td>
            <td style={tdR}>{brl0(b.ajustado.liquidoMes)}</td>
            <td style={tdR}>{brl0(b.ajustado.lucroBrutoMes)}</td>
            <td style={{ ...tdR, fontWeight: 700, color: b.ajustado.margem < 0 ? CORES.alerta : CORES.ok }}>{pctTxt(b.ajustado.margem)}</td>
            <td style={{ ...tdR, fontWeight: 800, color: b.ganhoLucroMes > 0 ? CORES.ok : b.ganhoLucroMes < 0 ? CORES.alerta : CORES.suave }}>{b.ganhoLucroMes > 0 ? '+' : ''}{brl0(b.ganhoLucroMes)}</td>
          </tr>)}</tbody>
        </table>
      </div>}

      <div style={{ ...UI.card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, color: CORES.suave }}><b>{sel.size}</b> selecionado(s) p/ pesquisa de preço</span>
        <button onClick={gerarPesquisa} disabled={!sel.size || baixando} style={{ ...UI.btn, cursor: sel.size ? 'pointer' : 'default', background: sel.size ? CORES.marca : '#cbd5e1', color: '#fff', borderColor: 'transparent', fontWeight: 700 }}>{baixando ? '…' : `⬇️ Gerar planilha de pesquisa (${sel.size})`}</button>
        {msg && <span style={{ fontSize: 12, color: msg[0] === '⚠' ? CORES.alerta : CORES.suave, fontWeight: 600 }}>{msg}</span>}
      </div>

      <div style={{ ...UI.card, padding: 0, overflowX: 'auto' }}>
        <table style={{ ...UI.tabela, minWidth: 1050 }}>
          <thead><tr>
            {gestao && <th style={{ ...UI.th, width: 26 }}><input type="checkbox" checked={allSel} onChange={toggleAll} title="selecionar todos" /></th>}
            {['Produto', 'Nv', 'Qtd', 'PMC', 'Custo un.', 'Preço atual', 'Ajuste', 'Preço final', 'Var.', ''].map((h, i) => <th key={h + i} style={(i >= 1 && i <= 5) || i === 7 || i === 8 ? thR : UI.th}>{h}</th>)}
          </tr></thead>
          <tbody>
            {itens.length === 0 && <tr><td colSpan={gestao ? 11 : 10} style={{ ...UI.td, padding: 16, color: CORES.suave }}>Nenhum item no período/filtro.</td></tr>}
            {itens.map(it => (
              <tr key={it.produtoId} style={{ background: it.abaixoCusto ? '#fef2f2' : it.ajuste ? '#f0fdf4' : '#fff' }}>
                {gestao && <td style={{ ...UI.td, textAlign: 'center' }}><input type="checkbox" checked={sel.has(it.produtoId)} onChange={() => toggleSel(it)} /></td>}
                <td style={{ ...UI.td, maxWidth: 260 }}>
                  <div style={{ fontWeight: 600, fontSize: 12.5 }}>{it.produto}</div>
                  <div style={{ fontSize: 10, color: CORES.fraco, display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
                    {it.ean && <span>🔖 {it.ean}</span>}
                    <span style={{ background: (corGrupo[it.grupo] || '#64748b') + '22', color: corGrupo[it.grupo] || '#64748b', borderRadius: 5, padding: '0 5px', fontWeight: 700 }}>{it.grupo}</span>
                    {it.curva && <span style={{ background: '#f1f5f9', borderRadius: 5, padding: '0 5px' }}>curva {it.curva}</span>}
                    {gestao ? <select value={subgrupos.includes(it.subgrupo) ? it.subgrupo : ''} onChange={e => mudarSubgrupo(it, e.target.value)} title={it.subgrupoAuto ? 'auto (por curva) — clique p/ fixar' : 'subgrupo fixado'} style={{ fontSize: 10, border: '1px solid ' + (it.subgrupoAuto ? '#e2e8f0' : '#c7d2fe'), borderRadius: 5, padding: '0 2px', color: it.subgrupoAuto ? '#94a3b8' : '#4338ca', background: it.subgrupoAuto ? '#fff' : '#eef2ff' }}>
                        {subgrupos.map(s => <option key={s} value={s}>{s}{it.subgrupoAuto && s === it.subgrupo ? ' (auto)' : ''}</option>)}
                      </select>
                      : <span style={{ color: it.subgrupoAuto ? '#94a3b8' : '#4338ca' }}>{it.subgrupo}</span>}
                    {it.laboratorio && <span>🏭 {it.laboratorio}</span>}
                  </div>
                </td>
                <td style={{ ...tdR, padding: '4px 6px' }}><span style={{ background: corNivel(it.nivel), color: it.nivel >= 5 ? '#fff' : '#334155', borderRadius: 6, padding: '1px 7px', fontWeight: 700, fontSize: 11.5 }}>{it.nivel == null ? '—' : it.nivel}</span></td>
                <td style={tdR}>{num(it.qtd)}</td>
                <td style={tdR}>{it.pmc == null ? '—' : brl(it.pmc)}</td>
                <td style={tdR}>{it.custoUnit == null ? '—' : brl(it.custoUnit)}</td>
                <td style={tdR}>{it.precoAtual == null ? '—' : brl(it.precoAtual)}
                  <div style={{ fontSize: 9.5, color: CORES.fraco }}>mg {pctTxt(it.margemAtualPct)} · desc {pctTxt(it.descAtualPct)}</div></td>
                <td style={UI.td}><LinhaAjuste it={it} disabled={!gestao} onApply={(m, v) => aplicarAjuste(it, m, v)} onLimpar={() => limparAjuste(it)} /></td>
                <td style={{ ...tdR, fontWeight: 700 }}>{it.precoFinal == null ? '—' : brl(it.precoFinal)}
                  <div style={{ fontSize: 9.5, color: it.margemFinalPct < 0 ? CORES.alerta : CORES.ok }}>mg {pctTxt(it.margemFinalPct)} · mk {pctTxt(it.markupFinalPct)}</div></td>
                <td style={{ ...tdR, fontWeight: 700, color: it.variacaoPct > 0 ? CORES.ok : it.variacaoPct < 0 ? CORES.alerta : CORES.suave }}>{it.variacaoPct == null ? '—' : (it.variacaoPct > 0 ? '+' : '') + it.variacaoPct + '%'}</td>
                <td style={{ ...UI.td, fontSize: 10.5, whiteSpace: 'nowrap' }}>{it.abaixoCusto && <span style={{ color: CORES.alerta, fontWeight: 700 }}>⚠️ abaixo</span>}{it.acimaPmc && <span style={{ color: '#b45309', fontWeight: 700, marginLeft: 4 }}>⬆️ &gt;PMC</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 11.5, color: CORES.suave }}>💡 O <b>motor</b> puxa a venda do período (bruto/desconto/líquido/CMV) do ERP e calcula <b>nível</b> (faixa de PMC), <b>margem/markup/desconto</b> atuais. Ajuste por <b>preço, desconto ou markup</b> e veja o <b>preço final</b>, os alertas (abaixo do custo / acima do PMC) e o impacto no <b>Lucro Bruto</b>. Selecione itens e <b>gere a planilha de pesquisa de preço</b> direto daqui.</p>
    </>}
  </>);
}

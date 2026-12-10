import React, { useState, useEffect, useCallback } from 'react';

// Página PÚBLICA (sem login) — portal do caixa/gerente por CPF. URL: /portal-caixa.
// Backend: /api/portal (acesso por CPF → token). CAIXA vê pontos + diferenças; GERENTE vê os caixas
// do dia e anexa depósito/despesa/recarga da loja. Joe 2026-11-27 (o backend já existia, faltava a tela).
const MARCA = '#0E7C5A';
const soDig = s => String(s || '').replace(/\D/g, '');
const fmtCpf = v => soDig(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
const brl0 = v => 'R$ ' + Math.round(Number(v) || 0).toLocaleString('pt-BR');
const num = v => (Number(v) || 0).toLocaleString('pt-BR');
const dataBr = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
const inp = { width: '100%', border: '1px solid #d7dee0', borderRadius: 10, padding: '11px 12px', fontSize: 15, boxSizing: 'border-box' };
const TK = { get: () => { try { return sessionStorage.getItem('portalcx') || ''; } catch { return ''; } }, set: t => { try { t ? sessionStorage.setItem('portalcx', t) : sessionStorage.removeItem('portalcx'); } catch { /* */ } } };

async function api(path, { method = 'GET', body, token } = {}) {
  const r = await fetch('/api/portal' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'x-portal': token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro || 'Erro'), { status: r.status, erro_acesso: j.erro_acesso, ponto_bloqueado: j.ponto_bloqueado });
  return j;
}

export default function PortalCaixa() {
  const [token, setToken] = useState(TK.get());
  const [sessao, setSessao] = useState(null);
  const [cpf, setCpf] = useState(''); const [erro, setErro] = useState(''); const [entrando, setEntrando] = useState(false);

  const entrar = async () => {
    const c = soDig(cpf); if (c.length !== 11) { setErro('Digite seu CPF (11 dígitos).'); return; }
    setEntrando(true); setErro('');
    try { const r = await api('/acesso', { method: 'POST', body: { cpf: c } }); TK.set(r.token); setToken(r.token); setSessao(r); }
    catch (e) { setErro(e.message); } finally { setEntrando(false); }
  };
  const sair = () => { TK.set(''); setToken(''); setSessao(null); setCpf(''); };

  const wrap = { minHeight: '100vh', background: '#eef3f2', padding: '18px 14px', fontFamily: 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif' };
  const card = { maxWidth: 560, margin: '0 auto 12px', background: '#fff', borderRadius: 16, boxShadow: '0 4px 24px rgba(0,0,0,.06)', overflow: 'hidden' };

  if (!token) return (
    <div style={wrap}><div style={card}>
      <div style={{ background: `linear-gradient(100deg,${MARCA},#0b6e59)`, color: '#fff', padding: '22px' }}>
        <div style={{ fontSize: 13, opacity: .9 }}>Grupo Mutti</div>
        <h1 style={{ fontSize: 22, margin: '4px 0 2px' }}>Portal do Colaborador</h1>
        <p style={{ fontSize: 13.5, margin: 0, opacity: .92 }}>Entre com seu CPF. Você vê suas vendas, metas e premiação; quem é caixa também vê suas diferenças, e o gerente, a loja.</p>
      </div>
      <div style={{ padding: 20, display: 'grid', gap: 13 }}>
        <label><span style={{ fontSize: 12.5, fontWeight: 600 }}>Seu CPF</span><input style={inp} value={cpf} onChange={e => setCpf(fmtCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" onKeyDown={e => e.key === 'Enter' && entrar()} autoFocus /></label>
        {erro && <div style={{ background: '#fdecec', color: '#c0392b', borderRadius: 10, padding: 11, fontSize: 13 }}>⚠️ {erro}</div>}
        <button onClick={entrar} disabled={entrando} style={{ background: entrando ? '#9ccabb' : MARCA, color: '#fff', border: 'none', borderRadius: 12, padding: '14px', fontSize: 16, fontWeight: 800, cursor: 'pointer' }}>{entrando ? 'Entrando…' : 'Entrar'}</button>
      </div>
    </div></div>
  );
  return <PortalLogado token={token} sessao={sessao} setSessao={setSessao} onExpira={sair} onSair={sair} card={card} wrap={wrap} />;
}

function PortalLogado({ token, sessao, setSessao, onExpira, onSair, card, wrap }) {
  const [erro, setErro] = useState('');
  const [bloqueio, setBloqueio] = useState(''); // trava de ponto (HTTP 423)
  const [recarga, setRecarga] = useState(0);     // força as telas a recarregarem ao "Tentar de novo"
  const [aba, setAba] = useState('');             // definida quando sabemos o papel (gerente→operacao, demais→alvos)
  // 423 = ponto fechado/indisponível → bloqueia o portal inteiro (não é expiração de sessão).
  const trata = e => { if (e.ponto_bloqueado || e.status === 423) setBloqueio(e.message || 'Você precisa estar com o ponto aberto para acessar.'); else if (e.erro_acesso || e.status === 401) onExpira(); else setErro(e.message); };
  // se recarregou com token salvo mas sem sessao, puxa o resumo (traz nome/papel)
  const [resumo, setResumo] = useState(null);
  const carregarCaixa = useCallback(() => { api('/meu-resumo', { token }).then(r => { setResumo(r); setBloqueio(''); if (!sessao) setSessao({ papel: r.papel, nome: r.nome, loja_id: r.loja_id }); }).catch(trata); /* eslint-disable-next-line */ }, [token, recarga]);
  const papel = sessao?.papel || resumo?.papel;
  useEffect(() => { carregarCaixa(); /* eslint-disable-next-line */ }, [token, recarga]); // sempre puxa o resumo p/ saber se há caixa/diferença
  const tentarDeNovo = () => { setBloqueio(''); setErro(''); setRecarga(x => x + 1); };
  // "Meu caixa" só aparece se a pessoa for caixa de fato: tem diferença lançada OU está vinculada a um
  // operador do ERP. Vendedor puro não vê caixa — vê o acompanhamento de vendas. (Joe 2026-12-10)
  const temCaixa = !!(resumo && ((resumo.diferencas && resumo.diferencas.length) || resumo.erpVinculado || (resumo.pontosPeriodo != null && resumo.pontosPeriodo !== 0)));
  // aba padrão assim que sabemos o papel: gerente → operação da loja; demais → acompanhamento de vendas.
  useEffect(() => { if (!aba && papel) setAba(papel === 'gerente' ? 'operacao' : 'alvos'); }, [aba, papel]);

  const Topo = ({ children }) => (<div style={{ ...card, marginBottom: 12 }}>
    <div style={{ background: `linear-gradient(100deg,${MARCA},#0b6e59)`, color: '#fff', padding: '16px 20px', display: 'flex', alignItems: 'center' }}>
      <div><div style={{ fontSize: 12, opacity: .9 }}>{papel === 'gerente' ? 'Gerente' : 'Caixa'}{sessao?.loja ? ' · ' + sessao.loja : ''}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{sessao?.nome || resumo?.nome || '—'}</div></div>
      <button onClick={onSair} style={{ marginLeft: 'auto', background: 'rgba(255,255,255,.2)', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 11px', fontSize: 12.5, cursor: 'pointer' }}>sair</button>
    </div>
    <div style={{ padding: 16 }}>{children}</div>
  </div>);

  // Trava de ponto: enquanto não houver batida ABERTA, nada do portal abre (vale p/ caixa e gerente).
  if (bloqueio) return (
    <div style={wrap}>
      <div style={{ ...card }}>
        <div style={{ background: `linear-gradient(100deg,${MARCA},#0b6e59)`, color: '#fff', padding: '16px 20px', display: 'flex', alignItems: 'center' }}>
          <div><div style={{ fontSize: 12, opacity: .9 }}>Portal do Colaborador</div><div style={{ fontSize: 18, fontWeight: 800 }}>{sessao?.nome || resumo?.nome || '—'}</div></div>
          <button onClick={onSair} style={{ marginLeft: 'auto', background: 'rgba(255,255,255,.2)', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 11px', fontSize: 12.5, cursor: 'pointer' }}>sair</button>
        </div>
        <div style={{ padding: '26px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: 44, marginBottom: 6 }}>⏱️</div>
          <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 6 }}>Ponto fechado</div>
          <div style={{ fontSize: 13.5, color: '#475569', maxWidth: 360, margin: '0 auto 16px', lineHeight: 1.45 }}>{bloqueio}</div>
          <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 16 }}>Bata o ponto (entrada) no Tangerino e tente de novo. Se saiu para o almoço, só volta a abrir depois que registrar o retorno.</div>
          <button onClick={tentarDeNovo} style={{ background: MARCA, color: '#fff', border: 'none', borderRadius: 12, padding: '12px 22px', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>Tentar de novo</button>
        </div>
      </div>
    </div>
  );

  // Abas por papel: gerente = Operação da loja + Faturamento; demais = Minhas vendas (padrão) + Meu caixa (só se houver caixa).
  const abas = papel === 'gerente'
    ? [['operacao', '🧾 Operação da loja'], ['faturamento', '📈 Faturamento']]
    : [['alvos', '📊 Minhas vendas'], ...(temCaixa ? [['caixa', '💳 Meu caixa']] : [])];
  const AbaBar = () => (abas.length <= 1 ? null : (
    <div style={{ ...card, marginBottom: 12, padding: 6, display: 'flex', gap: 6 }}>
      {abas.map(([k, rot]) => (
        <button key={k} onClick={() => setAba(k)} style={{ flex: 1, border: 'none', borderRadius: 10, padding: '10px 8px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', background: aba === k ? '#e6f4ee' : 'transparent', color: aba === k ? MARCA : '#64748b', boxShadow: aba === k ? `inset 0 0 0 1px ${MARCA}33` : 'none' }}>{rot}</button>
      ))}
    </div>
  ));

  return (
    <div style={wrap}>
      {erro && <div style={{ ...card, padding: 12, color: '#c0392b' }}>⚠️ {erro}</div>}
      <AbaBar />
      {aba === 'faturamento' ? <FaturamentoView key={'fat' + recarga} token={token} papel={papel} Topo={Topo} trata={trata} card={card} />
        : aba === 'operacao' && papel === 'gerente' ? <GerenteView key={'ger' + recarga} token={token} sessao={sessao} Topo={Topo} trata={trata} card={card} />
        : aba === 'caixa' ? <CaixaView key={'cx' + recarga} resumo={resumo} token={token} Topo={Topo} />
        : aba === 'alvos' ? <AcompanhamentoView key={'alv' + recarga} token={token} Topo={Topo} trata={trata} card={card} />
        : <div style={{ ...card, padding: 18, color: '#94a3b8', fontSize: 13 }}>carregando…</div>}
    </div>
  );
}

// Aba de FATURAMENTO (Joe 2026-12-05): gerente vê a(s) loja(s) dele; vendedor/caixa vê o individual.
// Mesmo acesso por CPF do portal; a trava de ponto já vale (o /faturamento passa pelo exigePortal → 423).
function FaturamentoView({ token, papel, Topo, trata, card }) {
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.toISOString().slice(0, 7)); // YYYY-MM
  const [r, setR] = useState(null); const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true); const [a, m] = mes.split('-');
    api('/faturamento?mes=' + Number(m) + '&ano=' + Number(a), { token }).then(d => { setR(d); setLoading(false); }).catch(e => { setLoading(false); trata(e); });
  }, [token, mes]); // eslint-disable-line
  const lojas = r?.lojas || []; const grupos = r?.grupos || [];
  return <>
    <Topo>
      <label style={{ fontSize: 12.5, fontWeight: 600 }}>Mês <input type="month" value={mes} max={hoje.toISOString().slice(0, 7)} onChange={e => setMes(e.target.value)} style={{ ...inp, width: 'auto', display: 'inline-block', marginLeft: 6 }} /></label>
      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>{papel === 'gerente' ? 'Faturamento das lojas pelas quais você responde — ao vivo do Alpha 7.' : 'Seu faturamento individual no mês — ao vivo do Alpha 7.'}</div>
    </Topo>
    {loading ? <div style={{ ...card, padding: 18, color: '#94a3b8', fontSize: 13 }}>carregando faturamento…</div>
      : !r || r.ok === false ? <div style={{ ...card, padding: 16, color: '#b45309', background: '#fff7ed', fontSize: 13 }}>⚠️ {(r && r.erro) || 'Faturamento indisponível agora.'}</div>
      : papel === 'gerente' ? <>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#64748b' }}>Total da rede ({lojas.length} loja{lojas.length !== 1 ? 's' : ''})</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: MARCA }}>{brl(r.total_rede)}</div>
        </div>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>🏬 Por loja</div>
          {!lojas.length ? <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Sem lojas vinculadas ao seu acesso.</div>
            : <div style={{ display: 'grid', gap: 6 }}>{lojas.map(l => (
              <div key={l.loja_id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '10px 12px' }}>
                <div style={{ flex: 1, fontSize: 13.5, fontWeight: 600 }}>{l.loja}</div>
                <div style={{ fontSize: 15, fontWeight: 800 }}>{brl(l.total)}</div>
              </div>))}</div>}
        </div>
      </> : <>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#64748b' }}>Seu faturamento no mês</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: MARCA }}>{brl(r.total)}</div>
          {!r.total && <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 4 }}>Sem vendas no período, ou seu cadastro ainda não está vinculado ao vendedor do Alpha 7.</div>}
        </div>
        {grupos.length > 0 && <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>🧴 Por grupo</div>
          <div style={{ display: 'grid', gap: 6 }}>{grupos.map(g => (
            <div key={g.grupo} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '9px 12px' }}>
              <div style={{ flex: 1, fontSize: 13, textTransform: 'capitalize' }}>{g.grupo}</div>
              <div style={{ fontSize: 14, fontWeight: 800 }}>{brl(g.valor)}</div>
            </div>))}</div>
        </div>}
      </>}
  </>;
}

// Acompanhamento de vendas do colaborador (Meus Alvos) — tela PADRÃO do portal unificado, mobile-first. (Joe 2026-12-10)
function AcompanhamentoView({ token, Topo, trata, card }) {
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.toISOString().slice(0, 7));
  const [d, setD] = useState(null); const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true); const [a, m] = mes.split('-');
    api('/meu-premio?mes=' + Number(m) + '&ano=' + Number(a), { token })
      .then(r => { setD(r); setLoading(false); }).catch(e => { setLoading(false); trata(e); });
  }, [token, mes]); // eslint-disable-line
  const pf = d && d.perfumista;
  const KPI = ({ lbl, val, sub, cor }) => (
    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '12px 14px', flex: 1, minWidth: 120 }}>
      <div style={{ fontSize: 11.5, color: '#64748b' }}>{lbl}</div>
      <div style={{ fontSize: 19, fontWeight: 800, color: cor || '#0f172a' }}>{val}</div>
      {sub && <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 2 }}>{sub}</div>}
    </div>
  );
  const superPct = (d && d.escada_premiacao && d.escada_premiacao.niveis && d.escada_premiacao.niveis[2] && d.escada_premiacao.niveis[2].pct) || 5;
  return <>
    <Topo>
      <label style={{ fontSize: 12.5, fontWeight: 600 }}>Mês <input type="month" value={mes} max={hoje.toISOString().slice(0, 7)} onChange={e => setMes(e.target.value)} style={{ ...inp, width: 'auto', display: 'inline-block', marginLeft: 6 }} /></label>
      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>Seu acompanhamento de vendas, metas e premiação — ao vivo do Alpha 7.</div>
    </Topo>
    {loading ? <div style={{ ...card, padding: 18, color: '#94a3b8', fontSize: 13 }}>carregando suas vendas…</div>
      : !d || d.ok === false ? <div style={{ ...card, padding: 16, color: '#b45309', background: '#fff7ed', fontSize: 13 }}>⚠️ {(d && d.erro) || 'Acompanhamento indisponível agora.'}</div>
        : d.tem === false ? <div style={{ ...card, padding: 16, color: '#64748b', fontSize: 13 }}>Seu cadastro ainda não está vinculado ao vendedor do Alpha 7, ou não há meta lançada para você neste mês. Fale com o gerente.</div>
          : <>
            <div style={{ ...card, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#64748b' }}>💰 Premiação prevista no mês</div>
              <div style={{ fontSize: 28, fontWeight: 800, color: MARCA }}>{brl(d.total_previsto)}</div>
              {d.deixa_de_ganhar > 0 && <div style={{ fontSize: 11.5, color: '#B7791F', marginTop: 2 }}>Você está deixando {brl(d.deixa_de_ganhar)} na mesa — dá pra subir de faixa.</div>}
            </div>
            {d.meta_rs > 0 ? (
              <div style={{ ...card, padding: 16 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>🎯 Sua meta de venda</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <KPI lbl="Vendido" val={brl0(d.vendido_rs)} sub={d.pct_meta != null ? <b style={{ color: (d.pct_meta >= 100 ? '#15803d' : '#b45309') }}>{d.pct_meta}% da meta</b> : ''} cor={MARCA} />
                  <KPI lbl="Falta p/ meta" val={d.falta_meta_rs > 0 ? brl0(d.falta_meta_rs) : '✓ batida'} sub={d.falta_meta_rs > 0 && d.meta_dia_rs ? `~${brl0(d.meta_dia_rs)}/dia útil` : `meta ${brl0(d.meta_rs)}`} cor={d.falta_meta_rs > 0 ? '#b45309' : '#15803d'} />
                  <KPI lbl="Faixa premiação" val={(d.premiacao_pct || 0) + '%'} sub={d.indicadores_trava_ok ? 'indicadores ok' : 'falta indicador'} cor={(d.premiacao_pct || 0) >= superPct ? '#7c3aed' : '#15803d'} />
                </div>
                {d.falta_meta_rs > 0 && d.meta_dia_rs ? <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>Pra bater, venda <b>~{brl0(d.meta_dia_rs)}/dia útil</b> no que falta do mês. Super meta: {brl0(d.super_rs)}.</div> : null}
              </div>
            ) : (
              <div style={{ ...card, padding: 16 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>🎯 Sua venda no mês</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <KPI lbl="Vendido (todos os grupos)" val={brl0(d.vendido_rs)} cor={MARCA} />
                  <KPI lbl="Faixa premiação" val={(d.premiacao_pct || 0) + '%'} sub={d.indicadores_trava_ok ? 'indicadores ok' : 'falta indicador'} cor={(d.premiacao_pct || 0) >= superPct ? '#7c3aed' : '#15803d'} />
                </div>
                {pf && <div style={{ fontSize: 11.5, color: '#9d174d', marginTop: 8 }}>Sua meta é de <b>perfumaria</b> — é ela que baliza sua premiação. Veja abaixo 👇</div>}
              </div>
            )}
            {pf && <div style={{ ...card, padding: 16, border: '1px solid #fbcfe8' }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 10, color: '#9d174d' }}>💄 Perfumaria (sua meta de perfumista)</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <KPI lbl="Vendido perfumaria" val={brl0(pf.venda_grupos)} sub={pf.pct_meta_grupos != null ? <b style={{ color: (pf.pct_meta_grupos >= 100 ? '#15803d' : '#b45309') }}>{pf.pct_meta_grupos}% da meta</b> : ''} cor="#9d174d" />
                <KPI lbl="Falta p/ meta" val={pf.falta_grupos > 0 ? brl0(pf.falta_grupos) : '✓ batida'} sub={pf.falta_grupos > 0 && pf.ritmo_dia ? `~${brl0(pf.ritmo_dia)}/dia útil` : `meta ${brl0(pf.meta_grupos)}`} cor={pf.falta_grupos > 0 ? '#b45309' : '#15803d'} />
                <KPI lbl="Premiação grupos" val={(pf.premiacao_grupos_pct || 0) + '%'} sub={brl(pf.premiacao_grupos_valor)} cor="#9d174d" />
              </div>
              {pf.tem_meta && pf.falta_grupos > 0 && pf.ritmo_dia ? <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>Pra bater a meta de perfumaria, venda <b>~{brl0(pf.ritmo_dia)}/dia útil</b> de perfumaria no que falta do mês.</div> : null}
              {!pf.tem_meta && <div style={{ fontSize: 11.5, color: '#B7791F', marginTop: 8 }}>Sem meta de perfumista lançada neste mês.</div>}
            </div>}
            {Array.isArray(d.indicadores) && d.indicadores.length > 0 && <div style={{ ...card, padding: 16 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>📋 Seus indicadores</div>
              <div style={{ display: 'grid', gap: 6 }}>{d.indicadores.map(ind => {
                const temMeta = ind.meta != null && ind.meta !== '';
                const ok = ind.indicador === 'conduta' ? (ind.realizado >= 100 ? null : false) : (temMeta ? Number(ind.realizado) >= Number(ind.meta) : null);
                const perc = /identif|pbm|conduta|cadastro/i.test(ind.indicador);
                const fmt = v => v == null ? '—' : (perc ? (Math.round(v * 10) / 10) + '%' : num(v));
                return <div key={ind.indicador} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '9px 12px' }}>
                  <div style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{ind.label}</div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: ok == null ? '#334155' : ok ? '#15803d' : '#C0392B' }}>{fmt(ind.realizado)}{ok != null ? (ok ? ' ✓' : ' ▲') : ''}</div>
                  {temMeta && <div style={{ fontSize: 10, color: '#94a3b8', minWidth: 52, textAlign: 'right' }}>meta {fmt(ind.meta)}</div>}
                </div>;
              })}</div>
              {d.indicadores_trava_ok === false && <div style={{ fontSize: 11.5, color: '#B7791F', marginTop: 8 }}>⚠️ Falta bater algum indicador — a premiação fica no piso até liberar.</div>}
            </div>}
          </>}
  </>;
}

function CaixaView({ resumo: resumo0, token, Topo }) {
  const [r, setR] = useState(resumo0);
  const [de, setDe] = useState(resumo0?.periodo?.ini || '');
  const [ate, setAte] = useState(resumo0?.periodo?.fim || '');
  const [lojasSel, setLojasSel] = useState([]);
  const [pts, setPts] = useState({});
  useEffect(() => { setR(resumo0); if (resumo0?.periodo) { setDe(resumo0.periodo.ini); setAte(resumo0.periodo.fim); } }, [resumo0]);
  const carregar = useCallback(() => {
    const qs = new URLSearchParams(); if (de) qs.set('de', de); if (ate) qs.set('ate', ate); if (lojasSel.length) qs.set('lojas', lojasSel.join(','));
    api('/meu-resumo?' + qs.toString(), { token }).then(setR).catch(() => {}); setPts({});
  }, [token, de, ate, lojasSel]);
  const toggleLoja = (id) => setLojasSel(ls => ls.includes(id) ? ls.filter(x => x !== id) : [...ls, id]);
  const [just, setJust] = useState({}); // { [i]: { open, texto, enviando, enviada } }
  const abrirJust = (i, textoAtual) => setJust(j => ({ ...j, [i]: j[i]?.open ? { ...j[i], open: false } : { open: true, texto: j[i]?.texto || textoAtual || '', enviada: !!textoAtual } }));
  const enviarJust = (i, x) => {
    const texto = String(just[i]?.texto || '').trim(); if (!texto) return;
    setJust(j => ({ ...j, [i]: { ...j[i], enviando: true } }));
    api('/justificar', { method: 'POST', token, body: { data: x.data, loja_id: x.lojaId, valor: x.valor, tipo: x.origem === 'correcao_cartao' ? 'correcao_cartao' : x.tipo, texto, operador: r.opNome || r.nome } })
      .then(() => setJust(j => ({ ...j, [i]: { open: true, texto, enviando: false, enviada: true } })))
      .catch(e => setJust(j => ({ ...j, [i]: { ...j[i], enviando: false, erro: true, erroDetalhe: (e && e.status ? 'HTTP ' + e.status + ' · ' : '') + (e && e.message ? e.message : 'sem conexão') } })));
  };
  const verPontos = (data) => {
    if (pts[data] && !pts[data].erro) { setPts(p => ({ ...p, [data]: { ...p[data], open: !p[data].open } })); return; }
    setPts(p => ({ ...p, [data]: { loading: true, open: true } }));
    api('/meu-pontos-dia?data=' + data, { token }).then(res => setPts(p => ({ ...p, [data]: { loading: false, open: true, total: res.total, criterios: res.criterios || [] } }))).catch(() => setPts(p => ({ ...p, [data]: { loading: false, open: true, erro: true } })));
  };
  if (!r) return <Topo>Carregando…</Topo>;
  const d = r.diferencas || []; const rd = r.resumoDif || {}; const lojas = r.lojasOperou || [];
  const ra = r.regrasAuto; const pontosDif = v => { if (!ra) return null; const a = Math.abs(Number(v) || 0); return a <= ra.limiar ? ra.acerto : a <= 30 ? ra.ate30 : a <= 100 ? ra.de30a100 : ra.acima100; };
  const chip = (on) => ({ fontSize: 12, borderRadius: 999, padding: '4px 11px', cursor: 'pointer', border: '1px solid ' + (on ? MARCA : '#d7dee0'), background: on ? MARCA : '#fff', color: on ? '#fff' : '#334', fontWeight: 600 });
  return <Topo>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
      <div style={{ flex: '1 1 130px', background: '#f5f8f7', borderRadius: 10, padding: 12 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>Meus pontos (período)</div><div style={{ fontSize: 22, fontWeight: 800, color: MARCA }}>{r.pontosPeriodo != null ? r.pontosPeriodo : (r.pontos?.saldo || 0)}</div></div>
      <div style={{ flex: '1 1 150px', background: '#fef2f2', borderRadius: 10, padding: 12 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>Diferença a ser cobrada</div><div style={{ fontSize: 22, fontWeight: 800, color: '#c0392b' }}>{brl(r.diferencaCobrar || 0)}</div><div style={{ fontSize: 10.5, color: '#94a3b8' }}>só diferenças acima de ±5,00</div></div>
    </div>
    {/* filtros: data + loja (múltipla) */}
    <div style={{ background: '#f8fafc', borderRadius: 10, padding: 10, marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>De<br /><input type="date" value={de} min={r?.dataMinima || undefined} onChange={e => setDe(e.target.value)} style={{ ...inp, width: 150, padding: '8px 10px', fontSize: 13.5 }} /></label>
        <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Até<br /><input type="date" value={ate} min={r?.dataMinima || undefined} onChange={e => setAte(e.target.value)} style={{ ...inp, width: 150, padding: '8px 10px', fontSize: 13.5 }} /></label>
        <button onClick={carregar} style={{ background: MARCA, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 14px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>Aplicar</button>
      </div>
      {lojas.length > 1 && <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, marginBottom: 5 }}>Lojas (escolha uma ou mais — vazio = todas)</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{lojas.map(l => <span key={l.id} onClick={() => toggleLoja(l.id)} style={chip(lojasSel.includes(l.id))}>{l.nome}</span>)}</div>
      </div>}
    </div>
    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Minhas diferenças de caixa (todas as lojas)</div>
    {!r.erpVinculado && <div style={{ fontSize: 12, color: '#b45309', background: '#fff7ed', borderRadius: 8, padding: 10, marginBottom: 8 }}>Seu usuário ainda não está vinculado ao caixa do sistema — por isso só os pontos aparecem. Fale com a Tesouraria.</div>}
    {d.length === 0 ? <div style={{ fontSize: 13, color: '#94a3b8' }}>Nenhuma diferença no período. 👏</div>
      : <div style={{ display: 'grid', gap: 6 }}>{d.map((x, i) => {
        const pt = pts[x.data];
        return <div key={i} style={{ background: '#f8fafc', borderRadius: 8, padding: '8px 10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 16 }}>{x.tipo === 'falta' ? '🔻' : '🔺'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: x.tipo === 'falta' ? '#c0392b' : '#15803d' }}>{x.origem === 'correcao_cartao' && <span style={{ color: '#b45309' }}>↩️ Correção · </span>}{x.tipo === 'falta' ? 'Falta' : 'Sobra'} {brl(Math.abs(x.valor))}
                {x.valorApurado != null && <span style={{ fontSize: 11, fontWeight: 700, color: x.valorApurado === 0 ? '#15803d' : '#334', marginLeft: 8 }}>· apuração {brl(x.valorApurado)}{x.valorApurado === 0 ? ' ✓' : ''}</span>}
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>{dataBr(x.data)}{x.loja ? ' · ' + x.loja : ''}{x.observacao ? ' · ' + x.observacao : ''}{x.origem === 'correcao_cartao' ? ' · correção de cartão (−1 pt)' : ''}</div>
            </div>
            {x.cobranca && <span style={{ fontSize: 10.5, background: '#eef2fb', color: '#2c5577', borderRadius: 6, padding: '2px 7px' }}>{x.cobranca}</span>}
            {x.origem !== 'etiqueta' && x.pontosDia != null && <span style={{ fontSize: 12, fontWeight: 800, color: x.pontosDia < 0 ? '#c0392b' : x.pontosDia > 0 ? '#15803d' : '#64748b', whiteSpace: 'nowrap' }} title="pontos do dia (líquido: automático + manual)">{x.pontosDia > 0 ? '+' : ''}{x.pontosDia}pt</span>}
            {x.origem !== 'etiqueta' && <button onClick={() => verPontos(x.data)} style={{ border: '1px solid #e5e7eb', background: '#fff', borderRadius: 6, padding: '3px 8px', fontSize: 11, cursor: 'pointer', fontWeight: 700, color: '#7A4FB0', whiteSpace: 'nowrap' }}>⭐</button>}
            <button onClick={() => abrirJust(i, x.justificativa)} title="justificar esta diferença/pontuação para a gestão" style={{ border: '1px solid ' + ((just[i]?.enviada || x.justificativa) ? '#15803d' : '#e5e7eb'), background: (just[i]?.enviada || x.justificativa) ? '#eafaf0' : '#fff', borderRadius: 6, padding: '3px 8px', fontSize: 11, cursor: 'pointer', fontWeight: 700, color: (just[i]?.enviada || x.justificativa) ? '#15803d' : '#64748b', whiteSpace: 'nowrap' }}>💬{(just[i]?.enviada || x.justificativa) ? ' ✓' : ''}</button>
          </div>
          {just[i]?.open && <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed #e5e7eb' }}>
            <textarea value={just[i].texto} onChange={e => setJust(j => ({ ...j, [i]: { ...j[i], texto: e.target.value, enviada: false } }))} placeholder="Explique o que aconteceu nessa diferença…" rows={2} style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d7dee0', borderRadius: 8, padding: 8, fontSize: 12.5, resize: 'vertical' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <button onClick={() => enviarJust(i, x)} disabled={just[i].enviando || !String(just[i].texto || '').trim()} style={{ background: MARCA, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', opacity: (just[i].enviando || !String(just[i].texto || '').trim()) ? 0.6 : 1 }}>{just[i].enviando ? 'Enviando…' : (just[i].enviada ? 'Reenviar' : 'Enviar para a gestão')}</button>
              {just[i].enviada && <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700 }}>✓ enviada</span>}
              {just[i].erro && <span style={{ fontSize: 11.5, color: '#c0392b' }}>falhou: {just[i].erroDetalhe || 'tente de novo'}</span>}
            </div>
          </div>}
          {pt?.open && <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed #e5e7eb', fontSize: 12 }}>
            {pt.loading ? <span style={{ color: '#94a3b8' }}>calculando…</span> : pt.erro ? <span style={{ color: '#c0392b' }}>indisponível</span> : <>
              <b style={{ color: '#7A4FB0' }}>{pt.total ?? 0} pts</b> no Caixa Destaque neste dia
              {pt.criterios?.length > 0 && <div style={{ marginTop: 4 }}>{pt.criterios.map(c => <div key={c.chave} style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>{c.label}</span><span style={{ fontWeight: 700, color: c.pontos < 0 ? '#c0392b' : '#15803d' }}>{c.pontos > 0 ? '+' : ''}{c.pontos}</span></div>)}</div>}
            </>}
          </div>}
        </div>;
      })}</div>}
  </Topo>;
}

function GerenteView({ token, sessao, Topo, trata, card }) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [data, setData] = useState(hoje); const [dia, setDia] = useState(null); const [ind, setInd] = useState(null); const [orc, setOrc] = useState(null);
  const [orcMes, setOrcMes] = useState(hoje.slice(0, 7)); const [orcAberto, setOrcAberto] = useState(true); // filtro de mês e recolher do orçamento
  const [lojaSel, setLojaSel] = useState(sessao?.loja_id || ''); // loja atual escolhida
  const [tipo, setTipo] = useState('deposito'); const [desc, setDesc] = useState(''); const [valor, setValor] = useState(''); const [arq, setArq] = useState(null);
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [det, setDet] = useState(null); // demanda 9: detalhe do indicador clicado { tipo, loading, itens }
  const verDetalhe = (t) => {
    if (det && det.tipo === t) { setDet(null); return; } // clicar de novo fecha
    setDet({ tipo: t, loading: true });
    api('/indicadores-detalhe?tipo=' + t + '&data=' + data + lojaQS, { token }).then(r => setDet({ tipo: t, loading: false, itens: r.itens || [], erro: r.erro })).catch(() => setDet({ tipo: t, loading: false, itens: [], erro: 'indisponível' }));
  };
  useEffect(() => { setDet(null); }, [data, lojaSel]);
  // lojas que ESTE responsável pode ver: do login (sessao.lojas) ou do /caixas (dia.lojas, sempre presente).
  const lojasAcesso = (dia && dia.lojas && dia.lojas.length) ? dia.lojas : (sessao?.lojas || []);
  const lojaQS = lojaSel ? '&loja=' + encodeURIComponent(lojaSel) : '';
  // na recarga a loja pode vir vazia; assim que o /caixas responde, fixa a loja atual no seletor.
  useEffect(() => { if (!lojaSel && dia?.loja_id) setLojaSel(dia.loja_id); /* eslint-disable-next-line */ }, [dia]);
  const carregar = useCallback(() => { api('/caixas?data=' + data + lojaQS, { token }).then(setDia).catch(trata); api('/indicadores?data=' + data + lojaQS, { token }).then(setInd).catch(() => setInd(null)); /* eslint-disable-next-line */ }, [token, data, lojaQS]);
  // Orçamento tem filtro de mês PRÓPRIO (desacoplado do "Dia"): usa o dia 15 do mês escolhido.
  const carregarOrc = useCallback(() => { api('/orcamento?data=' + orcMes + '-15' + lojaQS, { token }).then(setOrc).catch(() => setOrc(null)); /* eslint-disable-next-line */ }, [token, orcMes, lojaQS]);
  useEffect(() => { carregarOrc(); }, [carregarOrc]);
  // Comprova 1+ anexos de uma vez (envia um por um, em sequência).
  const comprovarOrc = (mov, files) => {
    const list = files ? Array.from(files) : [];
    if (!list.length) return;
    const enviar = (i) => {
      if (i >= list.length) { setMsg('✅ Comprovação anexada.'); carregarOrc(); return; }
      const file = list[i];
      if (file.size > 8 * 1024 * 1024) { setMsg('Arquivo até 8 MB: ' + file.name); return enviar(i + 1); }
      const fr = new FileReader();
      fr.onload = () => api('/orcamento/comprovar', { method: 'POST', token, body: { ref_orcamento: mov.mov_id, data, loja: lojaSel, descricao: mov.descricao, valor: mov.valor, plano_contas: mov.plano_contas, nome: file.name, tipo_mime: file.type, dados: String(fr.result) } }).then(() => enviar(i + 1)).catch(e => setMsg('⚠️ ' + e.message));
      fr.readAsDataURL(file);
    };
    enviar(0);
  };
  const verOrcAnexo = (a) => { window.open('/api/portal/anexo/' + a.id + '/arquivo?portal=' + encodeURIComponent(token), '_blank'); };
  const removerOrcAnexo = (a) => { if (!window.confirm('Remover este anexo?')) return; api('/anexo/' + a.id, { method: 'DELETE', token }).then(() => { setMsg('Anexo removido.'); carregarOrc(); }).catch(e => setMsg('⚠️ ' + e.message)); };
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, [data, lojaSel]);
  const pegarArq = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 8 * 1024 * 1024) { setMsg('Arquivo até 8 MB.'); return; } const fr = new FileReader(); fr.onload = () => setArq({ nome: f.name, mime: f.type, dados: String(fr.result) }); fr.readAsDataURL(f); };
  const anexar = async () => {
    if (!arq) { setMsg('Anexe a foto/arquivo.'); return; }
    setBusy(true); setMsg('');
    try { await api('/anexo', { method: 'POST', token, body: { data, loja: lojaSel, tipo, descricao: desc, valor, nome: arq.nome, tipo_mime: arq.mime, dados: arq.dados } }); setArq(null); setDesc(''); setValor(''); setMsg('✅ Anexado!'); carregar(); }
    catch (e) { setMsg('⚠️ ' + e.message); } finally { setBusy(false); }
  };
  const excluir = async id => { if (!window.confirm('Excluir este anexo?')) return; try { await api('/anexo/' + id, { method: 'DELETE', token }); carregar(); } catch (e) { trata(e); } };
  // Corrigir a DATA de um anexo (lançou no dia errado).
  const [editData, setEditData] = useState(null); // { id, valor }
  const salvarDataAnexo = (id, nova) => { if (!nova) return; api('/anexo/' + id + '/data', { method: 'PUT', token, body: { data: nova } }).then(() => { setEditData(null); setMsg('✅ Data ajustada.'); carregar(); }).catch(e => setMsg('⚠️ ' + e.message)); };
  const R = dia?.resumo; const anexos = dia?.anexos || [];
  const bdark = { background: MARCA, color: '#fff', border: 'none', borderRadius: 9, padding: '10px 13px', fontSize: 14, fontWeight: 700, cursor: 'pointer' };
  const TIPO = { deposito: '🏦 Depósito', despesa: '🧾 Despesa', recarga: '📲 Recarga' };
  return <>
    <Topo>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ fontSize: 12.5, fontWeight: 600 }}>Dia <input type="date" value={data} min={sessao?.dataMinima || dia?.dataMinima || undefined} onChange={e => setData(e.target.value)} style={{ ...inp, width: 'auto', display: 'inline-block', marginLeft: 6 }} /></label>
        {lojasAcesso.length > 1 && <label style={{ fontSize: 12.5, fontWeight: 600 }}>Loja <select value={lojaSel} onChange={e => setLojaSel(e.target.value)} style={{ ...inp, width: 'auto', display: 'inline-block', marginLeft: 6 }}>{lojasAcesso.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>}
      </div>
      {dia?.bloqueado && <div style={{ fontSize: 12, color: '#b45309', background: '#fff7ed', borderRadius: 8, padding: '8px 10px', marginTop: 8 }}>🔒 Consulta disponível só a partir de <b>{(dia.dataMinima || sessao?.dataMinima || '').split('-').reverse().join('/')}</b>. Escolha uma data a partir dessa.</div>}
      {lojasAcesso.length > 1 && dia?.loja_nome && <div style={{ fontSize: 11, color: '#64748b', marginTop: 6 }}>Mostrando <b>{dia.loja_nome}</b> — você responde por {lojasAcesso.length} lojas.</div>}
      {R && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <div style={{ flex: '1 1 110px', background: '#f5f8f7', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Caixas</div><div style={{ fontSize: 18, fontWeight: 800 }}>{R.total ?? R.sessoes ?? (dia.sessoes || []).length}</div></div>
        {R.diferencaTotal != null && <div style={{ flex: '1 1 110px', background: '#fff7ed', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Diferença</div><div style={{ fontSize: 18, fontWeight: 800, color: '#b45309' }}>{brl(R.diferencaTotal)}</div></div>}
      </div>}
    </Topo>

    {dia?.semLoja && <div style={{ ...card }}><div style={{ padding: 14, fontSize: 12.5, color: '#b45309', background: '#fff7ed', borderRadius: 10 }}>Seu acesso ainda não está vinculado a uma loja — por isso as diferenças e os caixas do dia não aparecem. Fale com a Tesouraria.</div></div>}

    {(dia?.pessoal || []).length > 0 && <div style={{ ...card }}><div style={{ padding: 16 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 2 }}>👥 Caixas do dia — diferenças e pontos</div>
      <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 10 }}>Cada operador que rodou caixa em {dataBr(data)}: a diferença (sobra/falta) e os pontos do Caixa Destaque do dia — ao vivo do Alpha 7.</div>
      <div style={{ display: 'grid', gap: 6 }}>{dia.pessoal.map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '8px 10px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{p.operador}</div>
            <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{p.caixas > 0 ? `${p.caixas} caixa${p.caixas > 1 ? 's' : ''}${(p.caixas - p.fechados) > 0 ? ' · ' + (p.caixas - p.fechados) + ' aberto' + ((p.caixas - p.fechados) > 1 ? 's' : '') : ' · fechado' + (p.caixas > 1 ? 's' : '')}` : 'sem sessão de caixa'}</div>
            {p.correcao && <div style={{ fontSize: 10.5, color: '#b45309', fontWeight: 700, marginTop: 2 }} title="Correção de cartão: −1 ponto; sem acerto no dia; se passar da média, a diferença entra.">↩️ correção de cartão{p.correcao.n > 1 ? ' (' + p.correcao.n + ')' : ''} · {p.correcao.entra ? (p.correcao.tipo === 'falta' ? 'falta' : 'sobra') + ' ' + brl(Math.abs(p.correcao.valorApurado != null ? p.correcao.valorApurado : p.correcao.valor)) + ' (entra)' : 'dentro da média'}</div>}
          </div>
          {p.diferenca
            ? <span style={{ fontSize: 12, fontWeight: 700, color: p.diferenca.tipo === 'falta' ? '#c0392b' : '#15803d', whiteSpace: 'nowrap' }} title={p.diferenca.observacao || ''}>{p.diferenca.tipo === 'falta' ? '🔻 falta' : '🔺 sobra'} {brl(Math.abs(p.diferenca.valor))}{p.diferenca.valorApurado != null && <span style={{ fontWeight: 700, color: p.diferenca.valorApurado === 0 ? '#15803d' : '#334', marginLeft: 5 }}>· apur. {brl(p.diferenca.valorApurado)}{p.diferenca.valorApurado === 0 ? ' ✓' : ''}</span>}</span>
            : <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 600, whiteSpace: 'nowrap' }}>✓ sem diferença</span>}
          <span style={{ fontSize: 13, fontWeight: 800, color: p.pontos < 0 ? '#c0392b' : p.pontos > 0 ? '#7A4FB0' : '#64748b', whiteSpace: 'nowrap', minWidth: 46, textAlign: 'right' }} title="pontos do Caixa Destaque neste dia">{p.pontos > 0 ? '+' : ''}{p.pontos} pt</span>
        </div>))}</div>
    </div></div>}

    {ind && (ind.cancelamentos || ind.cartaoErros) && <div style={{ ...card }}><div style={{ padding: 16 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>📊 Indicadores do dia</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
        <div onClick={() => verDetalhe('cancelamentos')} style={{ background: '#fef2f2', borderRadius: 8, padding: 10, cursor: 'pointer', boxShadow: det?.tipo === 'cancelamentos' ? '0 0 0 2px #c0392b' : 'none' }}><div style={{ fontSize: 11.5, color: '#64748b' }}>🚫 Cancelamentos {det?.tipo === 'cancelamentos' ? '▾' : '▸'}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{ind.cancelamentos.qtd}{ind.cancelamentos.taxa != null ? <span style={{ fontSize: 12, color: '#94a3b8' }}> · {ind.cancelamentos.taxa}%</span> : ''}</div>{ind.cancelamentos.fora > 0 && <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 700 }}>⏰ {ind.cancelamentos.fora} fora do horário{ind.cancelamentos.valorFora ? ' · ' + brl(ind.cancelamentos.valorFora) : ''}</div>}</div>
        <div onClick={() => verDetalhe('estornos')} style={{ background: '#eff6ff', borderRadius: 8, padding: 10, cursor: 'pointer', boxShadow: det?.tipo === 'estornos' ? '0 0 0 2px #2563eb' : 'none' }}><div style={{ fontSize: 11.5, color: '#64748b' }}>↩️ Estornos {det?.tipo === 'estornos' ? '▾' : '▸'}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{ind.estornos.qtd}{ind.estornos.taxa != null ? <span style={{ fontSize: 12, color: '#94a3b8' }}> · {ind.estornos.taxa}%</span> : ''}</div></div>
        <div onClick={() => verDetalhe('cartao')} style={{ background: '#fffbeb', borderRadius: 8, padding: 10, cursor: 'pointer', boxShadow: det?.tipo === 'cartao' ? '0 0 0 2px #b45309' : 'none' }}><div style={{ fontSize: 11.5, color: '#64748b' }}>💳 Erros de cartão {det?.tipo === 'cartao' ? '▾' : '▸'}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{ind.cartaoErros.qtd}</div>{ind.cartaoErros.trocaDeForma > 0 && <div style={{ fontSize: 11, color: '#b45309' }}>{ind.cartaoErros.trocaDeForma} troca de forma</div>}</div>
        <div style={{ background: '#f5f8f7', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>🏅 Atendimento (top)</div>{ind.atendimento ? <><div style={{ fontWeight: 700, fontSize: 12.5 }}>{ind.atendimento.operador}</div><div style={{ fontSize: 11, color: '#475569' }}>{ind.atendimento.cupons} cupons · {brl(ind.atendimento.valor)}</div></> : <div style={{ color: '#94a3b8', fontSize: 12 }}>—</div>}</div>
      </div>
      {det && <div style={{ marginTop: 10, background: '#fff', border: '1px solid #eef2f7', borderRadius: 8, padding: 10 }}>
        {det.loading ? <div style={{ fontSize: 12, color: '#94a3b8' }}>carregando detalhe…</div>
          : det.erro ? <div style={{ fontSize: 12, color: '#c0392b' }}>{det.erro}</div>
          : !det.itens.length ? <div style={{ fontSize: 12, color: '#94a3b8' }}>Nenhum lançamento desse tipo no dia. 👏</div>
          : <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ textAlign: 'left', color: '#94a3b8' }}>
                {det.tipo === 'cancelamentos' && ['Valor', 'Operador', 'Autorizou', 'Horário'].map(h => <th key={h} style={{ padding: '3px 6px' }}>{h}</th>)}
                {det.tipo === 'estornos' && ['Valor', 'Operador', 'Motivo'].map(h => <th key={h} style={{ padding: '3px 6px' }}>{h}</th>)}
                {det.tipo === 'cartao' && ['Valor', 'Operador', 'Troca de forma', 'Quem corrigiu'].map(h => <th key={h} style={{ padding: '3px 6px' }}>{h}</th>)}
              </tr></thead>
              <tbody>{det.itens.map((it, j) => <tr key={j} style={{ borderTop: '1px solid #f2f2f2' }}>
                {det.tipo === 'cancelamentos' && <><td style={{ padding: '3px 6px', fontWeight: 700 }}>{brl(it.valor)}</td><td style={{ padding: '3px 6px' }}>{it.caixa}</td><td style={{ padding: '3px 6px', color: '#64748b' }}>{it.autoriz}</td><td style={{ padding: '3px 6px', color: it.situacao === 'fora' ? '#b91c1c' : '#64748b' }}>{it.situacao === 'fora' ? '⏰ fora' : it.situacao === 'dentro' ? 'no horário' : '—'}</td></>}
                {det.tipo === 'estornos' && <><td style={{ padding: '3px 6px', fontWeight: 700 }}>{brl(it.valor)}</td><td style={{ padding: '3px 6px' }}>{it.operador}</td><td style={{ padding: '3px 6px', color: '#64748b' }}>{it.motivo || '—'}</td></>}
                {det.tipo === 'cartao' && <><td style={{ padding: '3px 6px', fontWeight: 700 }}>{brl(it.valor)}</td><td style={{ padding: '3px 6px' }}>{it.operador}</td><td style={{ padding: '3px 6px', color: '#b45309' }}>{it.troca}</td><td style={{ padding: '3px 6px', color: '#64748b' }}>{it.quem || '—'}</td></>}
              </tr>)}</tbody>
            </table>}
      </div>}
      <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 8 }}>Clique no card pra ver o detalhe dos lançamentos do dia.</div>
    </div></div>}

    {orc && orc.erp && <div style={{ ...card }}><div style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>💰 Orçamento da loja</div>
        <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5 }}>Mês
          <input type="month" value={orcMes} min={(sessao?.dataMinima || '').slice(0, 7) || undefined} max={hoje.slice(0, 7)} onChange={e => e.target.value && setOrcMes(e.target.value)} style={{ ...inp, width: 'auto', padding: '6px 8px', fontSize: 13 }} /></label>
      </div>
      {orc.resumo ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8 }}>
        <div style={{ background: orc.resumo.saldo < 0 ? '#fef2f2' : '#ecfdf5', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Verba (saldo no ERP)</div><div style={{ fontSize: 16, fontWeight: 800, color: orc.resumo.saldo < 0 ? '#c0392b' : '#15803d' }}>{brl(orc.resumo.saldo)}</div></div>
        <div style={{ background: '#fff7ed', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Gasto do mês</div><div style={{ fontSize: 16, fontWeight: 800, color: '#b45309' }}>{brl(orc.resumo.gasto)}</div></div>
      </div> : <div style={{ fontSize: 12, color: '#94a3b8' }}>Esta loja não tem conta de orçamento no Alpha 7.</div>}
      {orc.resumo && (!orc.lancamentos || orc.lancamentos.length === 0) && <div style={{ marginTop: 12, fontSize: 12.5, color: '#94a3b8', background: '#f8fafc', borderRadius: 8, padding: '10px 12px' }}>Nenhum lançamento neste mês.</div>}
      {orc.lancamentos && orc.lancamentos.length > 0 && <div style={{ marginTop: 12 }}>
        <button onClick={() => setOrcAberto(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left', border: 'none', background: 'none', cursor: 'pointer', padding: 0, marginBottom: 6, fontSize: 12.5, fontWeight: 700, color: '#334' }}>
          <span style={{ fontSize: 11, color: '#64748b' }}>{orcAberto ? '▾' : '▸'}</span>
          Lançamentos no ERP {orcAberto ? '— comprove cada gasto com uma ou mais fotos' : <span style={{ color: '#94a3b8', fontWeight: 600 }}>({orc.lancamentos.length}) · toque para abrir</span>}
        </button>
        {orcAberto && <>
        {orc.fallback && <div style={{ fontSize: 11.5, color: '#92570c', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '7px 10px', marginBottom: 8 }}>Sem lançamento no mês até {dataBr(orc.mesFim || data)}. Mostrando todos os lançamentos da conta que compõem o saldo.</div>}
        <div style={{ overflowX: 'auto', border: '1px solid #eef1f3', borderRadius: 10 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 620 }}>
            <thead><tr>{['Data', 'Comprovação', 'Valor', 'Plano de contas', 'Documento', 'Descrição', 'Usuário', 'Tipo'].map(h => <th key={h} style={{ textAlign: h === 'Valor' ? 'right' : 'left', padding: '7px 9px', fontSize: 10.5, letterSpacing: .3, textTransform: 'uppercase', color: '#64748b', background: '#f8fafc', borderBottom: '1px solid #eef1f3', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>{orc.lancamentos.map((l, i) => (
              <tr key={l.mov_id} style={{ background: i % 2 ? '#fcfdfe' : '#fff' }}>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>{dataBr(l.data)}</td>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9' }}>
                  {l.credito ? <span style={{ color: '#cbd5e1' }}>—</span> : <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
                    {(l.anexos || []).map(a => (
                      <span key={a.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, background: '#ecfdf5', border: '1px solid #bbf7d0', borderRadius: 999, padding: '1px 4px 1px 7px', fontSize: 11 }}>
                        <button onClick={() => verOrcAnexo(a)} title={a.nome} style={{ border: 'none', background: 'none', color: '#15803d', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 11 }}>📎 ver</button>
                        <button onClick={() => removerOrcAnexo(a)} title="remover" style={{ border: 'none', background: 'none', color: '#b91c1c', cursor: 'pointer', padding: '0 2px', fontSize: 12 }}>×</button>
                      </span>
                    ))}
                    <label style={{ ...bdark, padding: '3px 9px', fontSize: 11.5, borderRadius: 999 }}>{(l.anexos && l.anexos.length) ? '＋ anexo' : '📷 comprovar'}<input type="file" accept="image/*,application/pdf" capture="environment" multiple onChange={e => { comprovarOrc(l, e.target.files); e.target.value = ''; }} style={{ display: 'none' }} /></label>
                  </div>}
                </td>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', color: l.credito ? '#15803d' : '#c0392b' }}>{brl(l.valor)}</td>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9', color: l.plano_contas ? '#334' : '#b0b8c0' }}>{l.plano_contas || '— sem plano —'}</td>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9', color: '#94a3b8' }}>{l.numerodocumento || '—'}</td>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9' }}>{l.descricao || '—'}</td>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9', color: '#64748b', whiteSpace: 'nowrap' }}>{l.usuario || '—'}</td>
                <td style={{ padding: '7px 9px', borderBottom: '1px solid #f1f5f9' }}><span style={{ fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '1px 8px', background: l.credito ? '#ecfdf5' : '#fff7ed', color: l.credito ? '#15803d' : '#b45309' }}>{l.credito ? 'Verba' : 'Gasto'}</span></td>
              </tr>))}</tbody>
          </table>
        </div>
        </>}
      </div>}
      <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 8 }}>Verba = saldo informado no ERP da conta "Orçamento" da loja (não é o caixa do dia). Aparece sempre, mesmo sem gasto no mês.</div>
    </div></div>}

    <div style={{ ...card }}>
      <div style={{ padding: 16 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>📎 Anexar depósito / despesa / recarga</div>
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{Object.entries(TIPO).map(([k, l]) => <button key={k} onClick={() => setTipo(k)} style={{ border: '1px solid ' + (tipo === k ? MARCA : '#e3e8ea'), borderRadius: 9, padding: '8px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', background: tipo === k ? '#ecfdf5' : '#fff', color: tipo === k ? MARCA : '#334' }}>{l}</button>)}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Descrição (opcional)" style={{ ...inp, flex: '2 1 160px' }} />
            <input value={valor} onChange={e => setValor(e.target.value)} placeholder="Valor (opcional)" inputMode="decimal" style={{ ...inp, flex: '1 1 110px' }} />
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ ...bdark, background: '#fff', color: MARCA, border: '1px solid ' + MARCA }}>{arq ? '📎 ' + arq.nome.slice(0, 20) : '📷 Foto / arquivo'}<input type="file" accept="image/*,application/pdf" capture="environment" onChange={pegarArq} style={{ display: 'none' }} /></label>
            <button onClick={anexar} disabled={busy} style={bdark}>{busy ? '…' : 'Anexar'}</button>
            {msg && <span style={{ fontSize: 12.5, color: msg[0] === '✅' ? '#15803d' : '#c0392b', fontWeight: 600 }}>{msg}</span>}
          </div>
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, margin: '16px 0 6px' }}>Anexos do dia ({anexos.length})</div>
        {anexos.length === 0 ? <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Nada anexado ainda neste dia.</div>
          : <div style={{ display: 'grid', gap: 6 }}>{anexos.map(a => (
            <div key={a.id} style={{ background: '#f8fafc', borderRadius: 8, padding: '8px 10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{TIPO[a.tipo] ? TIPO[a.tipo].split(' ')[0] : '📄'}</span>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 600 }}>{(TIPO[a.tipo] || a.tipo).replace(/^\S+\s/, '')}{a.valor != null ? ' · ' + brl(a.valor) : ''}</div>{a.descricao ? <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{a.descricao}</div> : ''}</div>
                <button onClick={() => setEditData(editData && editData.id === a.id ? null : { id: a.id, valor: a.data || data })} title="corrigir a data" style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 14 }}>📅</button>
                {a.tem_foto && <a href={`/api/portal/anexo/${a.id}/arquivo?portal=${token}`} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: MARCA, textDecoration: 'none', fontWeight: 600 }}>ver</a>}
                <button onClick={() => excluir(a.id)} style={{ border: 'none', background: 'none', color: '#c0392b', fontSize: 15, cursor: 'pointer' }}>✕</button>
              </div>
              {editData && editData.id === a.id && <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
                <input type="date" value={editData.valor} min={sessao?.dataMinima || undefined} onChange={e => setEditData({ id: a.id, valor: e.target.value })} style={{ ...inp, flex: 1, padding: '6px 8px', fontSize: 13 }} />
                <button onClick={() => salvarDataAnexo(a.id, editData.valor)} style={{ ...bdark, padding: '6px 12px', fontSize: 12.5 }}>Salvar data</button>
              </div>}
            </div>))}</div>}
      </div>
    </div>
  </>;
}

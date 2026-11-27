import React, { useState, useEffect, useCallback } from 'react';

// Página PÚBLICA (sem login) — portal do caixa/gerente por CPF. URL: /portal-caixa.
// Backend: /api/portal (acesso por CPF → token). CAIXA vê pontos + diferenças; GERENTE vê os caixas
// do dia e anexa depósito/despesa/recarga da loja. Joe 2026-11-27 (o backend já existia, faltava a tela).
const MARCA = '#0E7C5A';
const soDig = s => String(s || '').replace(/\D/g, '');
const fmtCpf = v => soDig(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
const dataBr = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
const inp = { width: '100%', border: '1px solid #d7dee0', borderRadius: 10, padding: '11px 12px', fontSize: 15, boxSizing: 'border-box' };
const TK = { get: () => { try { return sessionStorage.getItem('portalcx') || ''; } catch { return ''; } }, set: t => { try { t ? sessionStorage.setItem('portalcx', t) : sessionStorage.removeItem('portalcx'); } catch { /* */ } } };

async function api(path, { method = 'GET', body, token } = {}) {
  const r = await fetch('/api/portal' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'x-portal': token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro || 'Erro'), { status: r.status, erro_acesso: j.erro_acesso });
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
        <div style={{ fontSize: 13, opacity: .9 }}>Grupo Mutti · Tesouraria</div>
        <h1 style={{ fontSize: 22, margin: '4px 0 2px' }}>Portal do Caixa</h1>
        <p style={{ fontSize: 13.5, margin: 0, opacity: .92 }}>Entre com seu CPF. O caixa vê suas diferenças; o gerente anexa os depósitos e despesas da loja.</p>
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
  const trata = e => { if (e.erro_acesso || e.status === 401) onExpira(); else setErro(e.message); };
  // se recarregou com token salvo mas sem sessao, puxa o resumo (traz nome/papel)
  const [resumo, setResumo] = useState(null);
  const carregarCaixa = useCallback(() => { api('/meu-resumo', { token }).then(r => { setResumo(r); if (!sessao) setSessao({ papel: r.papel, nome: r.nome, loja_id: r.loja_id }); }).catch(trata); /* eslint-disable-next-line */ }, [token]);
  const papel = sessao?.papel || resumo?.papel;
  useEffect(() => { if (!sessao || sessao.papel === 'caixa') carregarCaixa(); /* eslint-disable-next-line */ }, [token]);

  const Topo = ({ children }) => (<div style={{ ...card, marginBottom: 12 }}>
    <div style={{ background: `linear-gradient(100deg,${MARCA},#0b6e59)`, color: '#fff', padding: '16px 20px', display: 'flex', alignItems: 'center' }}>
      <div><div style={{ fontSize: 12, opacity: .9 }}>{papel === 'gerente' ? 'Gerente' : 'Caixa'}{sessao?.loja ? ' · ' + sessao.loja : ''}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{sessao?.nome || resumo?.nome || '—'}</div></div>
      <button onClick={onSair} style={{ marginLeft: 'auto', background: 'rgba(255,255,255,.2)', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 11px', fontSize: 12.5, cursor: 'pointer' }}>sair</button>
    </div>
    <div style={{ padding: 16 }}>{children}</div>
  </div>);

  return (
    <div style={wrap}>
      {erro && <div style={{ ...card, padding: 12, color: '#c0392b' }}>⚠️ {erro}</div>}
      {papel === 'gerente'
        ? <GerenteView token={token} sessao={sessao} Topo={Topo} trata={trata} card={card} />
        : <CaixaView resumo={resumo} Topo={Topo} />}
    </div>
  );
}

function CaixaView({ resumo, Topo }) {
  if (!resumo) return <Topo>Carregando…</Topo>;
  const d = resumo.diferencas || []; const rd = resumo.resumoDif || {};
  return <Topo>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
      <div style={{ flex: '1 1 130px', background: '#f5f8f7', borderRadius: 10, padding: 12 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>Meus pontos</div><div style={{ fontSize: 22, fontWeight: 800, color: MARCA }}>{resumo.pontos?.saldo || 0}</div></div>
      <div style={{ flex: '1 1 130px', background: '#fef2f2', borderRadius: 10, padding: 12 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>Faltas (90d)</div><div style={{ fontSize: 22, fontWeight: 800, color: '#c0392b' }}>{brl(rd.valorFalta || 0)}</div><div style={{ fontSize: 11, color: '#94a3b8' }}>{rd.faltas || 0}x</div></div>
      <div style={{ flex: '1 1 130px', background: '#ecfdf5', borderRadius: 10, padding: 12 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>Sobras (90d)</div><div style={{ fontSize: 22, fontWeight: 800, color: '#15803d' }}>{brl(rd.valorSobra || 0)}</div><div style={{ fontSize: 11, color: '#94a3b8' }}>{rd.sobras || 0}x</div></div>
    </div>
    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Minhas diferenças de caixa</div>
    {!resumo.erpVinculado && <div style={{ fontSize: 12, color: '#b45309', background: '#fff7ed', borderRadius: 8, padding: 10, marginBottom: 8 }}>Seu usuário ainda não está vinculado ao caixa do sistema — por isso só os pontos aparecem. Fale com a Tesouraria.</div>}
    {d.length === 0 ? <div style={{ fontSize: 13, color: '#94a3b8' }}>Nenhuma diferença nos últimos 90 dias. 👏</div>
      : <div style={{ display: 'grid', gap: 6 }}>{d.map((x, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '8px 10px' }}>
          <span style={{ fontSize: 16 }}>{x.tipo === 'falta' ? '🔻' : '🔺'}</span>
          <div style={{ flex: 1 }}><div style={{ fontWeight: 700, fontSize: 13, color: x.tipo === 'falta' ? '#c0392b' : '#15803d' }}>{x.tipo === 'falta' ? 'Falta' : 'Sobra'} {brl(Math.abs(x.valor))}</div><div style={{ fontSize: 11, color: '#94a3b8' }}>{dataBr(x.data)}{x.loja ? ' · ' + x.loja : ''}{x.observacao ? ' · ' + x.observacao : ''}</div></div>
          {x.cobranca && <span style={{ fontSize: 10.5, background: '#eef2fb', color: '#2c5577', borderRadius: 6, padding: '2px 7px' }}>{x.cobranca}</span>}
        </div>))}</div>}
  </Topo>;
}

function GerenteView({ token, sessao, Topo, trata, card }) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [data, setData] = useState(hoje); const [dia, setDia] = useState(null); const [ind, setInd] = useState(null); const [orc, setOrc] = useState(null);
  const [tipo, setTipo] = useState('deposito'); const [desc, setDesc] = useState(''); const [valor, setValor] = useState(''); const [arq, setArq] = useState(null);
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const carregar = useCallback(() => { api('/caixas?data=' + data, { token }).then(setDia).catch(trata); api('/indicadores?data=' + data, { token }).then(setInd).catch(() => setInd(null)); api('/orcamento?data=' + data, { token }).then(setOrc).catch(() => setOrc(null)); /* eslint-disable-next-line */ }, [token, data]);
  const comprovarOrc = (mov, file) => { if (!file) return; if (file.size > 8 * 1024 * 1024) { setMsg('Arquivo até 8 MB.'); return; } const fr = new FileReader(); fr.onload = () => api('/orcamento/comprovar', { method: 'POST', token, body: { ref_orcamento: mov.mov_id, data, descricao: mov.descricao, valor: mov.valor, plano_contas: mov.plano_contas, nome: file.name, tipo_mime: file.type, dados: String(fr.result) } }).then(() => { setMsg('✅ Comprovação anexada.'); carregar(); }).catch(e => setMsg('⚠️ ' + e.message)); fr.readAsDataURL(file); };
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, [data]);
  const pegarArq = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 8 * 1024 * 1024) { setMsg('Arquivo até 8 MB.'); return; } const fr = new FileReader(); fr.onload = () => setArq({ nome: f.name, mime: f.type, dados: String(fr.result) }); fr.readAsDataURL(f); };
  const anexar = async () => {
    if (!arq) { setMsg('Anexe a foto/arquivo.'); return; }
    setBusy(true); setMsg('');
    try { await api('/anexo', { method: 'POST', token, body: { data, tipo, descricao: desc, valor, nome: arq.nome, tipo_mime: arq.mime, dados: arq.dados } }); setArq(null); setDesc(''); setValor(''); setMsg('✅ Anexado!'); carregar(); }
    catch (e) { setMsg('⚠️ ' + e.message); } finally { setBusy(false); }
  };
  const excluir = async id => { if (!window.confirm('Excluir este anexo?')) return; try { await api('/anexo/' + id, { method: 'DELETE', token }); carregar(); } catch (e) { trata(e); } };
  const R = dia?.resumo; const anexos = dia?.anexos || [];
  const bdark = { background: MARCA, color: '#fff', border: 'none', borderRadius: 9, padding: '10px 13px', fontSize: 14, fontWeight: 700, cursor: 'pointer' };
  const TIPO = { deposito: '🏦 Depósito', despesa: '🧾 Despesa', recarga: '📲 Recarga' };
  return <>
    <Topo>
      <label style={{ fontSize: 12.5, fontWeight: 600 }}>Dia <input type="date" value={data} onChange={e => setData(e.target.value)} style={{ ...inp, width: 'auto', display: 'inline-block', marginLeft: 6 }} /></label>
      {R && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <div style={{ flex: '1 1 110px', background: '#f5f8f7', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Caixas</div><div style={{ fontSize: 18, fontWeight: 800 }}>{R.total ?? (dia.sessoes || []).length}</div></div>
        {R.diferencaTotal != null && <div style={{ flex: '1 1 110px', background: '#fff7ed', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Diferença</div><div style={{ fontSize: 18, fontWeight: 800, color: '#b45309' }}>{brl(R.diferencaTotal)}</div></div>}
      </div>}
    </Topo>

    {ind && (ind.cancelamentos || ind.cartaoErros) && <div style={{ ...card }}><div style={{ padding: 16 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>📊 Indicadores do dia</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
        <div style={{ background: '#fef2f2', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>🚫 Cancelamentos</div><div style={{ fontSize: 18, fontWeight: 800 }}>{ind.cancelamentos.qtd}{ind.cancelamentos.taxa != null ? <span style={{ fontSize: 12, color: '#94a3b8' }}> · {ind.cancelamentos.taxa}%</span> : ''}</div>{ind.cancelamentos.fora > 0 && <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 700 }}>⏰ {ind.cancelamentos.fora} fora do horário{ind.cancelamentos.valorFora ? ' · ' + brl(ind.cancelamentos.valorFora) : ''}</div>}</div>
        <div style={{ background: '#eff6ff', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>↩️ Estornos</div><div style={{ fontSize: 18, fontWeight: 800 }}>{ind.estornos.qtd}{ind.estornos.taxa != null ? <span style={{ fontSize: 12, color: '#94a3b8' }}> · {ind.estornos.taxa}%</span> : ''}</div></div>
        <div style={{ background: '#fffbeb', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>💳 Erros de cartão</div><div style={{ fontSize: 18, fontWeight: 800 }}>{ind.cartaoErros.qtd}</div>{ind.cartaoErros.trocaDeForma > 0 && <div style={{ fontSize: 11, color: '#b45309' }}>{ind.cartaoErros.trocaDeForma} troca de forma</div>}</div>
        <div style={{ background: '#f5f8f7', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11.5, color: '#64748b' }}>🏅 Atendimento (top)</div>{ind.atendimento ? <><div style={{ fontWeight: 700, fontSize: 12.5 }}>{ind.atendimento.operador}</div><div style={{ fontSize: 11, color: '#475569' }}>{ind.atendimento.cupons} cupons · {brl(ind.atendimento.valor)}</div></> : <div style={{ color: '#94a3b8', fontSize: 12 }}>—</div>}</div>
      </div>
      <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 8 }}>Cancelamentos, estornos e erros de cartão são para acompanhamento — o detalhe fica com a gestão.</div>
    </div></div>}

    {orc && orc.erp && <div style={{ ...card }}><div style={{ padding: 16 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>💰 Orçamento da loja <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>· mês atual</span></div>
      {orc.resumo ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8 }}>
        <div style={{ background: '#f5f8f7', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Verba (escritório)</div><div style={{ fontSize: 16, fontWeight: 800 }}>{brl(orc.resumo.verba)}</div></div>
        <div style={{ background: '#fff7ed', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Gasto</div><div style={{ fontSize: 16, fontWeight: 800, color: '#b45309' }}>{brl(orc.resumo.gasto)}</div></div>
        <div style={{ background: orc.resumo.saldo < 0 ? '#fef2f2' : '#ecfdf5', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>Saldo</div><div style={{ fontSize: 16, fontWeight: 800, color: orc.resumo.saldo < 0 ? '#c0392b' : '#15803d' }}>{brl(orc.resumo.saldo)}</div></div>
        <div style={{ background: '#f5f8f7', borderRadius: 8, padding: 10 }}><div style={{ fontSize: 11, color: '#64748b' }}>% consumido</div><div style={{ fontSize: 16, fontWeight: 800, color: (orc.resumo.consumido || 0) >= 100 ? '#c0392b' : '#334' }}>{orc.resumo.consumido != null ? orc.resumo.consumido + '%' : '—'}</div></div>
      </div> : <div style={{ fontSize: 12, color: '#94a3b8' }}>Esta loja não tem conta de orçamento no Alpha 7.</div>}
      {orc.despesas && orc.despesas.length > 0 && <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Despesas lançadas no Alpha 7 em {dataBr(data)} — comprove cada uma</div>
        <div style={{ display: 'grid', gap: 6 }}>{orc.despesas.map(d => (
          <div key={d.mov_id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '8px 10px' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 600 }}>{brl(d.valor)} · {d.descricao || d.plano_contas || 'Despesa do orçamento'}</div><div style={{ fontSize: 10.5, color: '#94a3b8' }}>{d.hora}{d.usuario ? ' · ' + d.usuario : ''}</div></div>
            {d.comprovado ? <span style={{ fontSize: 11, color: '#15803d', fontWeight: 700 }}>✅ comprovado</span>
              : <label style={{ ...bdark, padding: '6px 10px', fontSize: 12 }}>📷 comprovar<input type="file" accept="image/*,application/pdf" capture="environment" onChange={e => comprovarOrc(d, e.target.files && e.target.files[0])} style={{ display: 'none' }} /></label>}
          </div>))}</div>
      </div>}
      <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 8 }}>Verba × gasto da conta "Orçamento" no Alpha 7 (não é o caixa do dia). O saldo aparece sempre, mesmo sem gasto.</div>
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
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '8px 10px' }}>
              <span>{TIPO[a.tipo] ? TIPO[a.tipo].split(' ')[0] : '📄'}</span>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 600 }}>{(TIPO[a.tipo] || a.tipo).replace(/^\S+\s/, '')}{a.valor != null ? ' · ' + brl(a.valor) : ''}</div>{a.descricao ? <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{a.descricao}</div> : ''}</div>
              {a.tem_foto && <a href={`/api/portal/anexo/${a.id}/arquivo?portal=${token}`} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: MARCA, textDecoration: 'none', fontWeight: 600 }}>ver</a>}
              <button onClick={() => excluir(a.id)} style={{ border: 'none', background: 'none', color: '#c0392b', fontSize: 15, cursor: 'pointer' }}>✕</button>
            </div>))}</div>}
      </div>
    </div>
  </>;
}

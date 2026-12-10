import React, { useEffect, useState, useRef } from 'react';

// Página PÚBLICA (sem login) — balcão do evento capta contatos rápido. URL: /captar?t=<token>.
// Envia p/ /api/credi/captar/:token (cria um lead do evento). Joe 2026-11-23.
const MARCA = '#0E7C5A';
const soDig = s => String(s || '').replace(/\D/g, '');
const fmtCpf = v => soDig(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const fmtTel = v => { const d = soDig(v).slice(0, 11); return d.length <= 10 ? d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2') : d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2'); };
const inp = { width: '100%', border: '1px solid #d7dee0', borderRadius: 10, padding: '13px 12px', fontSize: 16, boxSizing: 'border-box' };

export default function CaptarLead() {
  const token = new URLSearchParams(window.location.search).get('t') || '';
  const [info, setInfo] = useState(null); const [erroLink, setErroLink] = useState(false);
  const vazio = { nome: '', cpf: '', telefone: '', email: '', obs: '' };
  const [f, setF] = useState(vazio); const [enviando, setEnviando] = useState(false); const [erro, setErro] = useState('');
  const [feito, setFeito] = useState(0); const [ultimo, setUltimo] = useState(''); const nomeRef = useRef(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!token) { setErroLink(true); return; }
    fetch(`/api/credi/captar/${encodeURIComponent(token)}`).then(r => r.ok ? r.json() : Promise.reject()).then(setInfo).catch(() => setErroLink(true));
  }, [token]);

  const enviar = async () => {
    if (!f.nome.trim()) { setErro('Informe o nome.'); return; }
    if (!soDig(f.telefone) && !soDig(f.cpf) && !f.email.trim()) { setErro('Informe ao menos um contato (telefone, CPF ou e-mail).'); return; }
    setEnviando(true); setErro('');
    try {
      const r = await fetch(`/api/credi/captar/${encodeURIComponent(token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...f, cpf: soDig(f.cpf), telefone: soDig(f.telefone) }),
      });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.erro || 'Erro ao salvar.'); }
      setUltimo(f.nome.trim()); setFeito(n => n + 1); setF(vazio); if (nomeRef.current) nomeRef.current.focus();
    } catch (e) { setErro(e.message || 'Erro ao salvar.'); } finally { setEnviando(false); }
  };

  const wrap = { minHeight: '100vh', background: '#eef3f2', padding: '18px 14px', fontFamily: 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif' };
  const card = { maxWidth: 480, margin: '0 auto', background: '#fff', borderRadius: 16, boxShadow: '0 4px 24px rgba(0,0,0,.06)', overflow: 'hidden' };
  if (erroLink) return <div style={wrap}><div style={{ ...card, padding: 28, textAlign: 'center' }}><div style={{ fontSize: 40 }}>🔗</div><h2 style={{ color: MARCA }}>Link inválido</h2><p style={{ color: '#666' }}>Esse link de captação não é válido ou foi encerrado.</p></div></div>;
  if (!info) return <div style={wrap}><div style={{ ...card, padding: 28, textAlign: 'center', color: '#888' }}>Carregando…</div></div>;
  if (!info.ativo) return <div style={wrap}><div style={{ ...card, padding: 28, textAlign: 'center' }}><div style={{ fontSize: 40 }}>⏸️</div><h2 style={{ color: MARCA }}>Captação encerrada</h2><p style={{ color: '#666' }}>Este link foi desativado pela equipe.</p></div></div>;

  return (
    <div style={wrap}>
      <div style={card}>
        <div style={{ background: `linear-gradient(100deg, ${MARCA}, #0b6e59)`, color: '#fff', padding: '20px 22px' }}>
          <div style={{ fontSize: 13, opacity: .9 }}>Grupo Mutti</div>
          <h1 style={{ fontSize: 21, margin: '4px 0 2px' }}>{(info.assunto && info.assunto.trim()) || 'Quero saber mais'}</h1>
          <p style={{ fontSize: 13.5, margin: 0, opacity: .92 }}>{info.evento ? info.evento + ' · ' : ''}Deixe seu contato que a gente te chama. 💚</p>
        </div>
        <div style={{ padding: 20, display: 'grid', gap: 13 }}>
          {feito > 0 && <div style={{ background: '#ecfdf5', color: '#15803d', borderRadius: 10, padding: 11, fontSize: 13.5, fontWeight: 600 }}>✓ {ultimo} cadastrado! {feito > 1 ? `(${feito} no total)` : ''}</div>}
          <label><span style={{ fontSize: 12.5, fontWeight: 600, color: '#334' }}>Nome *</span><input ref={nomeRef} style={inp} value={f.nome} onChange={e => set('nome', e.target.value)} placeholder="Nome da pessoa" autoFocus /></label>
          <label><span style={{ fontSize: 12.5, fontWeight: 600, color: '#334' }}>Telefone / WhatsApp</span><input style={inp} value={f.telefone} onChange={e => set('telefone', fmtTel(e.target.value))} inputMode="tel" placeholder="(00) 00000-0000" /></label>
          <label><span style={{ fontSize: 12.5, fontWeight: 600, color: '#334' }}>CPF</span><input style={inp} value={f.cpf} onChange={e => set('cpf', fmtCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" /></label>
          <label><span style={{ fontSize: 12.5, fontWeight: 600, color: '#334' }}>E-mail</span><input style={inp} type="email" value={f.email} onChange={e => set('email', e.target.value)} placeholder="voce@email.com" /></label>
          {erro && <div style={{ background: '#fdecec', color: '#c0392b', borderRadius: 10, padding: 11, fontSize: 13 }}>⚠️ {erro}</div>}
          <button onClick={enviar} disabled={enviando} style={{ background: enviando ? '#9ccabb' : MARCA, color: '#fff', border: 'none', borderRadius: 12, padding: '15px', fontSize: 17, fontWeight: 800, cursor: enviando ? 'default' : 'pointer' }}>{enviando ? 'Salvando…' : 'Cadastrar'}</button>
        </div>
      </div>
      <p style={{ textAlign: 'center', fontSize: 11, color: '#99a', marginTop: 14 }}>🔒 Seu contato é usado só para o Grupo Mutti falar com você.</p>
    </div>
  );
}

import React, { useEffect, useState } from 'react';

// Página PÚBLICA (sem login) — a pessoa captada no evento preenche a ficha do CREDIÁRIO e anexa os
// documentos. URL: /crediario?t=<token>. Envia p/ /api/credi/publico/:token. Joe 2026-11-23.
const MARCA = '#0E7C5A';
const TIPOS_DOC = ['RG ou CNH', 'CPF', 'Comprovante de residência', 'Comprovante de renda', 'Outro'];
const soDig = s => String(s || '').replace(/\D/g, '');
const fmtCpf = v => { const d = soDig(v).slice(0, 11); return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); };
const fmtTel = v => { const d = soDig(v).slice(0, 11); return d.length <= 10 ? d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2') : d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2'); };

const lab = { fontSize: 12.5, fontWeight: 600, color: '#334', display: 'block', marginBottom: 3 };
const inp = { width: '100%', border: '1px solid #d7dee0', borderRadius: 9, padding: '10px 11px', fontSize: 15, boxSizing: 'border-box' };
const campo = (label, el) => <label style={{ display: 'block' }}><span style={lab}>{label}</span>{el}</label>;

export default function CrediarioPortal() {
  const token = new URLSearchParams(window.location.search).get('t') || '';
  const [info, setInfo] = useState(null); const [erroLink, setErroLink] = useState(false);
  const [f, setF] = useState({ nome: '', cpf: '', rg: '', nascimento: '', telefone: '', email: '', profissao: '', renda: '', cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', lgpd: false });
  const [docs, setDocs] = useState([]); // {tipo, nome, mime, dados}
  const [tipoNovo, setTipoNovo] = useState(TIPOS_DOC[0]);
  const [enviando, setEnviando] = useState(false); const [ok, setOk] = useState(false); const [erro, setErro] = useState('');
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!token) { setErroLink(true); return; }
    fetch(`/api/credi/publico/${encodeURIComponent(token)}`).then(r => r.ok ? r.json() : Promise.reject()).then(d => { setInfo(d); if (d.nome && !f.nome) set('nome', d.nome); }).catch(() => setErroLink(true));
    // eslint-disable-next-line
  }, [token]);

  const buscarCep = async (v) => { const num = soDig(v); if (num.length !== 8) return; try { const r = await fetch(`https://viacep.com.br/ws/${num}/json/`); const d = await r.json(); if (!d.erro) setF(x => ({ ...x, rua: d.logradouro || x.rua, bairro: d.bairro || x.bairro, cidade: d.localidade || x.cidade, uf: d.uf || x.uf })); } catch { /* ignora */ } };
  const lerArq = file => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  const addDoc = async (e) => {
    const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setErro('Cada arquivo deve ter no máximo 8 MB.'); return; }
    if (docs.length >= 12) { setErro('Máximo de 12 documentos.'); return; }
    setErro(''); const dados = await lerArq(file);
    setDocs(d => [...d, { tipo: tipoNovo, nome: file.name, mime: file.type || 'application/octet-stream', dados }]);
  };
  const rmDoc = i => setDocs(d => d.filter((_, k) => k !== i));

  const enviar = async () => {
    if (!f.nome.trim()) { setErro('Informe seu nome completo.'); return; }
    const cpfD = soDig(f.cpf); if (cpfD && cpfD.length !== 11) { setErro('CPF deve ter 11 dígitos.'); return; }
    if (!f.lgpd) { setErro('É preciso aceitar o uso dos dados para o cadastro.'); return; }
    setEnviando(true); setErro('');
    try {
      const r = await fetch(`/api/credi/publico/${encodeURIComponent(token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ficha: { ...f, cpf: cpfD, telefone: soDig(f.telefone) }, documentos: docs }),
      });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.erro || 'Erro ao enviar.'); }
      setOk(true);
    } catch (e) { setErro(e.message || 'Erro ao enviar.'); } finally { setEnviando(false); }
  };

  const wrap = { minHeight: '100vh', background: '#eef3f2', padding: '18px 14px', fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' };
  const card = { maxWidth: 560, margin: '0 auto', background: '#fff', borderRadius: 16, boxShadow: '0 4px 24px rgba(0,0,0,.06)', overflow: 'hidden' };

  if (erroLink) return <div style={wrap}><div style={{ ...card, padding: 28, textAlign: 'center' }}><div style={{ fontSize: 40 }}>🔗</div><h2 style={{ color: MARCA }}>Link inválido</h2><p style={{ color: '#666' }}>Esse link não é válido ou expirou. Fale com a equipe da farmácia.</p></div></div>;
  if (!info) return <div style={wrap}><div style={{ ...card, padding: 28, textAlign: 'center', color: '#888' }}>Carregando…</div></div>;
  if (ok || info.jaEnviado) return <div style={wrap}><div style={{ ...card, padding: 30, textAlign: 'center' }}><div style={{ fontSize: 44 }}>💚</div><h2 style={{ color: MARCA, margin: '6px 0' }}>Cadastro enviado!</h2><p style={{ color: '#555', fontSize: 15 }}>Recebemos seus dados e documentos. Em breve a equipe entra em contato pra concluir seu crediário.</p></div></div>;

  return (
    <div style={wrap}>
      <div style={card}>
        <div style={{ background: `linear-gradient(100deg, ${MARCA}, #0b6e59)`, color: '#fff', padding: '20px 22px' }}>
          <div style={{ fontSize: 13, opacity: .9 }}>Grupo Mutti · Crediário</div>
          <h1 style={{ fontSize: 21, margin: '4px 0 2px' }}>Cadastro do Crediário</h1>
          <p style={{ fontSize: 13.5, margin: 0, opacity: .92 }}>Olá{info.nome ? ', ' + info.nome.split(' ')[0] : ''}! {info.evento ? `(${info.evento}) ` : ''}Preencha seus dados e anexe os documentos — leva poucos minutos.</p>
        </div>
        <div style={{ padding: 20, display: 'grid', gap: 13 }}>
          {campo('Nome completo *', <input style={inp} value={f.nome} onChange={e => set('nome', e.target.value)} placeholder="Seu nome" />)}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 13 }}>
            {campo('CPF', <input style={inp} value={f.cpf} onChange={e => set('cpf', fmtCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" />)}
            {campo('RG', <input style={inp} value={f.rg} onChange={e => set('rg', e.target.value)} />)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 13 }}>
            {campo('Data de nascimento', <input type="date" style={inp} value={f.nascimento} onChange={e => set('nascimento', e.target.value)} />)}
            {campo('Telefone / WhatsApp', <input style={inp} value={f.telefone} onChange={e => set('telefone', fmtTel(e.target.value))} inputMode="tel" placeholder="(00) 00000-0000" />)}
          </div>
          {campo('E-mail', <input style={inp} type="email" value={f.email} onChange={e => set('email', e.target.value)} placeholder="voce@email.com" />)}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 13 }}>
            {campo('Profissão', <input style={inp} value={f.profissao} onChange={e => set('profissao', e.target.value)} />)}
            {campo('Renda mensal (R$)', <input style={inp} value={f.renda} onChange={e => set('renda', e.target.value)} inputMode="decimal" />)}
          </div>
          <div style={{ borderTop: '1px solid #eef1f2', paddingTop: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: MARCA, marginBottom: 8 }}>Endereço</div>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 13 }}>
              {campo('CEP', <input style={inp} value={f.cep} onChange={e => { set('cep', e.target.value); buscarCep(e.target.value); }} inputMode="numeric" placeholder="00000-000" />)}
              {campo('Rua', <input style={inp} value={f.rua} onChange={e => set('rua', e.target.value)} />)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', gap: 13, marginTop: 13 }}>
              {campo('Número', <input style={inp} value={f.numero} onChange={e => set('numero', e.target.value)} />)}
              {campo('Complemento', <input style={inp} value={f.complemento} onChange={e => set('complemento', e.target.value)} />)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 70px', gap: 13, marginTop: 13 }}>
              {campo('Bairro', <input style={inp} value={f.bairro} onChange={e => set('bairro', e.target.value)} />)}
              {campo('Cidade', <input style={inp} value={f.cidade} onChange={e => set('cidade', e.target.value)} />)}
              {campo('UF', <input style={inp} value={f.uf} onChange={e => set('uf', e.target.value.toUpperCase().slice(0, 2))} />)}
            </div>
          </div>

          <div style={{ borderTop: '1px solid #eef1f2', paddingTop: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: MARCA, marginBottom: 6 }}>Documentos</div>
            <p style={{ fontSize: 12, color: '#777', margin: '0 0 8px' }}>Anexe foto/arquivo do RG ou CNH, CPF, comprovante de residência e de renda (até 8 MB cada).</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select value={tipoNovo} onChange={e => setTipoNovo(e.target.value)} style={{ ...inp, width: 'auto', flex: '1 1 150px' }}>{TIPOS_DOC.map(t => <option key={t} value={t}>{t}</option>)}</select>
              <label style={{ background: MARCA, color: '#fff', borderRadius: 9, padding: '10px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>+ Anexar<input type="file" accept="image/*,application/pdf" capture="environment" onChange={addDoc} style={{ display: 'none' }} /></label>
            </div>
            {docs.length > 0 && <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>{docs.map((d, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f5f8f7', borderRadius: 8, padding: '7px 10px' }}>
                <span style={{ fontSize: 16 }}>{(d.mime || '').startsWith('image') ? '🖼️' : '📄'}</span>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 600, color: MARCA }}>{d.tipo}</div><div style={{ fontSize: 11, color: '#888', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.nome}</div></div>
                <button onClick={() => rmDoc(i)} style={{ border: 'none', background: 'none', color: '#c0392b', fontSize: 16, cursor: 'pointer' }}>✕</button>
              </div>))}</div>}
          </div>

          <label style={{ display: 'flex', gap: 9, alignItems: 'flex-start', fontSize: 12.5, color: '#555', background: '#f5f8f7', borderRadius: 9, padding: 11 }}>
            <input type="checkbox" checked={f.lgpd} onChange={e => set('lgpd', e.target.checked)} style={{ marginTop: 2 }} />
            <span>Autorizo o Grupo Mutti a usar meus dados e documentos para análise e cadastro do crediário, conforme a LGPD.</span>
          </label>
          {erro && <div style={{ background: '#fdecec', color: '#c0392b', borderRadius: 9, padding: 11, fontSize: 13 }}>⚠️ {erro}</div>}
          <button onClick={enviar} disabled={enviando} style={{ background: enviando ? '#9ccabb' : MARCA, color: '#fff', border: 'none', borderRadius: 11, padding: '14px', fontSize: 16, fontWeight: 800, cursor: enviando ? 'default' : 'pointer' }}>{enviando ? 'Enviando…' : 'Enviar cadastro'}</button>
        </div>
      </div>
      <p style={{ textAlign: 'center', fontSize: 11, color: '#99a', marginTop: 14 }}>🔒 Seus dados são usados só para o cadastro do crediário.</p>
    </div>
  );
}

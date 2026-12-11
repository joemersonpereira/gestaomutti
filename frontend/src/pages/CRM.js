import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import { usePeriodo as usePeriodoPadrao, CampoPeriodo } from '../components/Periodo';

// CRM — cuidar dos clientes com os dados do Trivio (api.triv.io, via backend /api/crm).
// Abas vivas: Campanhas (+ drill quem comprou), Envios & Respostas, Retenção. Joe 2026-11-15.
const ABAS = [
  ['campanhas', '🚀 Campanhas'],
  ['envios', '📨 Envios & Respostas'],
  ['retencao', '🔄 Retenção'],
  ['filipeta', '🏷️ Filipetas'],
  ['sugestao', '🧾 Análise de sugestão'],
  ['rfv', '📊 Análise RFV'],
  ['fidelizacao', '💙 Fidelização'],
  ['identificacao', '📍 Identificação'],
  ['captacao', '📝 Leads'],
];
const soDigCrm = s => String(s == null ? '' : s).replace(/\D/g, '');
const fmtCpfCrm = c => c && c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : (c || '');
const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
const n0 = v => (Number(v) || 0).toLocaleString('pt-BR');
const dataBr = s => { if (!s) return '—'; const d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const soData = s => { if (!s) return '—'; const d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : d.toLocaleDateString('pt-BR'); };
// Cores dos perfis RFV (iguais ao Trivio)
const RFV_COR = { 'Campeão': '#15803d', 'Fidelizado': '#2E8B9E', 'Potencial para ser fidelizado': '#0079C1', 'Recente': '#8CB63C', 'Promissor': '#9b87c4', 'Precisa de atenção': '#E05E7B', 'Em risco': '#E0A43C', 'Quase hibernando': '#E08A3C', 'Hibernando': '#94a3b8', 'Não pode perder': '#C77', 'Perdido': '#C0392B' };
const rfvPill = t => t ? <span style={{ fontSize: 10.5, fontWeight: 700, color: '#fff', background: RFV_COR[t] || '#94a3b8', borderRadius: 10, padding: '2px 8px', whiteSpace: 'nowrap' }}>{t}</span> : <span style={{ color: '#cbd5e1' }}>—</span>;
// Explicação de cada segmento RFV: [Atividade, O que fazer] (iguais ao Trivio).
const EXPL_RFV = {
  'Campeão': ['Compraram recentemente, com alta frequência e gastam muito.', 'Recompense-os e dê acesso antecipado a novidades — eles promovem sua marca.'],
  'Fidelizado': ['Compram com boa frequência e gastam bem, mas não tão recente.', 'Ofereça novidades e fidelidade; mantenha o relacionamento aquecido.'],
  'Potencial para ser fidelizado': ['Clientes recentes que já gastaram um bom valor.', 'Ofereça benefícios e incentive a aumentar a frequência.'],
  'Recente': ['Compraram há pouco, mas ainda com baixa frequência.', 'Dê boas-vindas e incentive a 2ª compra.'],
  'Promissor': ['Compraram recentemente, mas gastaram/compraram pouco.', 'Ofereça amostras e incentivos pra voltarem.'],
  'Precisa de atenção': ['Recência, frequência e valor medianos.', 'Ofertas por tempo limitado e recomendações personalizadas.'],
  'Quase hibernando': ['Recência e frequência abaixo da média.', 'Reative com ofertas relevantes antes que esfriem.'],
  'Em risco': ['Gastavam bastante e com frequência, mas faz tempo que não voltam.', 'Campanhas de reativação personalizadas pra reconquistar.'],
  'Não pode perder': ['Compraram faz muito tempo. Frequência e gasto bem altos.', 'Ganhe-os de volta com produtos novos, converse com eles.'],
  'Hibernando': ['Última compra faz muito tempo, baixo gasto e frequência.', 'Ofertas de recuperação; senão viram Perdido.'],
  'Perdido': ['Recência, frequência e valor muito baixos.', 'Última tentativa de reativação — ou foque os clientes ativos.'],
};
const inp = { border: '1px solid #e3e8ea', borderRadius: 8, padding: '7px 9px', fontSize: 13 };

export default function CRM({ embutido = false } = {}) {
  const [aba, setAba] = useState('campanhas');
  return (
    <div style={{ padding: embutido ? 0 : 16, maxWidth: 1200, margin: '0 auto' }}>
      {!embutido && <Banner emoji="💙" titulo="CRM — Clientes" cor="verde" sub="Acompanhe suas campanhas de ponta a ponta e a saúde da base — dados vivos do Trivio." />}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 14px' }}>
        {ABAS.map(([k, l]) => (
          <button key={k} onClick={() => setAba(k)} style={{
            border: '1px solid ' + (aba === k ? 'transparent' : '#e3e8ea'), borderRadius: 9, padding: '7px 13px',
            background: aba === k ? 'linear-gradient(95deg,#0E7C5A,#0b6e59)' : '#f3f7f6', color: aba === k ? '#fff' : '#334',
            fontSize: 13, fontWeight: 700, cursor: 'pointer',
          }}>{l}</button>
        ))}
      </div>
      {aba === 'campanhas' && <Campanhas />}
      {aba === 'envios' && <Envios />}
      {aba === 'retencao' && <Retencao />}
      {aba === 'filipeta' && <Filipetas />}
      {aba === 'sugestao' && <Sugestao />}
      {aba === 'rfv' && <Rfv />}
      {aba === 'fidelizacao' && <Fidelizacao />}
      {aba === 'identificacao' && <Identificacao />}
      {aba === 'captacao' && <Captacao />}
    </div>
  );
}

// ── filtro de período compartilhado ──
function usePeriodo() {
  const hoje = new Date(); const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const fmt = d => d.toISOString().slice(0, 10);
  const [de, setDe] = useState(fmt(ini)); const [ate, setAte] = useState(fmt(hoje));
  return { de, setDe, ate, setAte };
}
function BarraPeriodo({ de, setDe, ate, setAte, onBuscar, extra }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
      <label style={{ fontSize: 12, color: '#64748b' }}>De<br /><input type="date" value={de} onChange={e => setDe(e.target.value)} style={inp} /></label>
      <label style={{ fontSize: 12, color: '#64748b' }}>Até<br /><input type="date" value={ate} onChange={e => setAte(e.target.value)} style={inp} /></label>
      {extra}
      <button onClick={onBuscar} style={{ background: '#0d6b5e', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 14px', fontWeight: 700, cursor: 'pointer' }}>🔍 Buscar</button>
    </div>
  );
}
const offline = <div style={{ background: '#fff', border: '1px dashed #cdeadd', borderRadius: 12, padding: 20, color: '#64748b' }}>Integração do Trivio não configurada neste ambiente (<code>TRIVIO_EMAIL/SENHA</code> no .env).</div>;
const erroBox = <div style={{ background: '#fbeaea', border: '1px solid #f0c9c4', borderRadius: 12, padding: 16, color: '#C0392B' }}>Não foi possível carregar do Trivio.</div>;

// ── Campanhas: resumo + drill "quem comprou" ──
function Campanhas() {
  const { API } = useAuth();
  const { de, setDe, ate, setAte } = usePeriodo();
  const [d, setD] = useState(null); const [est, setEst] = useState('idle');
  const [drill, setDrill] = useState(null); // {id, nome}
  const carregar = useCallback(() => {
    setEst('carregando');
    API.get('/crm/campanhas', { params: { de, ate } })
      .then(r => { setD(r.data); setEst(r.data && r.data.erp === false ? 'offline' : 'ok'); })
      .catch(() => setEst('erro'));
  }, [API, de, ate]);
  useEffect(() => { carregar(); }, [carregar]);
  const s = d && d.summary; const linhas = (d && d.data) || [];
  const roiCor = r => r >= 150 ? '#15803d' : r >= 80 ? '#B7791F' : '#C0392B';
  const Kpi = ({ lab, val }) => (
    <div style={{ background: '#0E7C5A', borderRadius: 10, padding: '10px 14px', color: '#fff', minWidth: 118, flex: '1 1 118px' }}>
      <div style={{ fontSize: 11, opacity: .85 }}>{lab}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{val}</div>
    </div>
  );
  return (
    <div>
      <BarraPeriodo {...{ de, setDe, ate, setAte }} onBuscar={carregar} />
      {est === 'offline' && offline}{est === 'erro' && erroBox}{est === 'carregando' && <div style={{ color: '#94a3b8', padding: 16 }}>carregando…</div>}
      {est === 'ok' && <>
        {s && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <Kpi lab="Clientes que compraram" val={n0(s.customersPurchased)} />
          <Kpi lab="Respostas" val={n0(s.respostas)} />
          <Kpi lab="Total vendas" val={brl(s.totalAmount)} />
          <Kpi lab="Total monitorado" val={brl(s.targetTotalValue)} />
          <Kpi lab="Custo envios" val={brl(s.messageCosts)} />
          <Kpi lab="ROI geral" val={(s.roi || 0) + '%'} />
        </div>}
        <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 6 }}>Clique numa campanha pra ver <b>quem comprou</b> e como o RFV evoluiu.</div>
        <div style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ textAlign: 'left', color: '#64748b', background: '#f8fafc' }}>{['Campanha', 'Enviados', 'Respostas', 'Compraram', 'Vendas (R$)', 'Ticket', 'ROI'].map(h => <th key={h} style={{ padding: '9px 10px', fontWeight: 700 }}>{h}</th>)}</tr></thead>
            <tbody>{linhas.map(c => (
              <tr key={c.id} onClick={() => setDrill({ id: c.id, nome: c.campaignName })} style={{ borderTop: '1px solid #f1f3f5', cursor: 'pointer' }}>
                <td style={{ padding: '8px 10px', fontWeight: 600, color: '#0d6b5e' }}>{c.campaignName}</td>
                <td style={{ padding: '8px 10px' }}>{n0(c.shipments)}</td>
                <td style={{ padding: '8px 10px', color: c.respostas ? '#185FA5' : '#cbd5e1', fontWeight: c.respostas ? 700 : 400 }}>{n0(c.respostas)}</td>
                <td style={{ padding: '8px 10px' }}>{n0(c.customersPurchased)} <span style={{ color: '#94a3b8' }}>({c.customersPurchasedPercentage}%)</span></td>
                <td style={{ padding: '8px 10px', fontWeight: 700, color: '#0d6b5e' }}>{brl(c.valueAmount)}</td>
                <td style={{ padding: '8px 10px', color: '#64748b' }}>{brl(c.averageTicket)}</td>
                <td style={{ padding: '8px 10px', fontWeight: 800, color: roiCor(c.roi) }}>{(c.roi || 0)}%</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      </>}
      {drill && <DrillVendas id={drill.id} nome={drill.nome} de={de} ate={ate} onFechar={() => setDrill(null)} />}
    </div>
  );
}

// ── Drill: quem comprou pela campanha (RFV anterior → posterior) ──
function DrillVendas({ id, nome, de, ate, onFechar }) {
  const { API } = useAuth();
  const [d, setD] = useState(null); const [est, setEst] = useState('carregando');
  useEffect(() => {
    API.get(`/crm/campanhas/${id}/vendas`, { params: { de, ate, size: 300 } })
      .then(r => { setD(r.data); setEst('ok'); }).catch(() => setEst('erro'));
  }, [API, id, de, ate]);
  const s = d && d.summary; const rows = (d && d.data) || [];
  return (
    <div onClick={onFechar} style={{ position: 'fixed', inset: 0, background: 'rgba(15,30,25,.45)', zIndex: 60, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '4vh 12px', overflow: 'auto' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, maxWidth: 1050, width: '100%', boxShadow: '0 12px 40px rgba(0,0,0,.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: '1px solid #eef1f4' }}>
          <div><div style={{ fontWeight: 800, fontSize: 15 }}>🧾 Quem comprou — {nome}</div>
            {s && <div style={{ fontSize: 12, color: '#64748b' }}>{n0(s.totalRows)} clientes · {brl(s.totalAmount)} em vendas · {brl(s.targetTotalValue)} monitorado</div>}</div>
          <button onClick={onFechar} style={{ marginLeft: 'auto', border: 'none', background: '#f1f5f9', borderRadius: 8, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>Fechar ✕</button>
        </div>
        <div style={{ padding: 14 }}>
          {est === 'carregando' && <div style={{ color: '#94a3b8', padding: 10 }}>carregando…</div>}
          {est === 'erro' && erroBox}
          {est === 'ok' && <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr style={{ textAlign: 'left', color: '#64748b', background: '#f8fafc' }}>{['Cliente', 'Sem venda desde', 'Mensagem', '1ª venda', 'RFV anterior', '→', 'RFV posterior', 'Vendas (R$)'].map(h => <th key={h} style={{ padding: '7px 9px', fontWeight: 700 }}>{h}</th>)}</tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.id} style={{ borderTop: '1px solid #f1f3f5' }}>
                <td style={{ padding: '6px 9px', fontWeight: 600 }}>{r.customerName}</td>
                <td style={{ padding: '6px 9px', color: '#64748b' }}>{soData(r.previousPurchaseAt)}</td>
                <td style={{ padding: '6px 9px', color: '#94a3b8' }}>{soData(r.messageSentDate)}</td>
                <td style={{ padding: '6px 9px', color: '#64748b' }}>{soData(r.initialPurchaseAt)}</td>
                <td style={{ padding: '6px 9px' }}>{rfvPill(r.rfmTagPrevious)}</td>
                <td style={{ padding: '6px 2px', color: '#cbd5e1' }}>→</td>
                <td style={{ padding: '6px 9px' }}>{rfvPill(r.rfmTagAfter)}</td>
                <td style={{ padding: '6px 9px', fontWeight: 700, color: '#0d6b5e' }}>{brl(r.totalAmount)}</td>
              </tr>
            ))}</tbody>
          </table></div>}
        </div>
      </div>
    </div>
  );
}

// ── Envios & Respostas: auditoria ──
function Envios() {
  const { API } = useAuth();
  const { de, setDe, ate, setAte } = usePeriodo();
  const [busca, setBusca] = useState(''); const [falhas, setFalhas] = useState(false); const [respondidas, setRespondidas] = useState(false);
  const [campanhas, setCampanhas] = useState([]); const [campSel, setCampSel] = useState('');
  const [d, setD] = useState(null); const [est, setEst] = useState('idle'); const [detalhe, setDetalhe] = useState(null);
  useEffect(() => { API.get('/crm/campanhas/lista').then(r => setCampanhas(r.data.campanhas || [])).catch(() => {}); }, [API]);
  const carregar = useCallback(() => {
    setEst('carregando');
    API.get('/crm/envios', { params: { de, ate, busca: busca || undefined, falhas: falhas ? 1 : undefined, respondidas: respondidas ? 1 : undefined, campanha: campSel || undefined, size: 200 } })
      .then(r => { setD(r.data); setEst(r.data && r.data.erp === false ? 'offline' : 'ok'); })
      .catch(() => setEst('erro'));
  }, [API, de, ate, busca, falhas, respondidas, campSel]);
  useEffect(() => { carregar(); }, [de, ate, falhas, respondidas, campSel]); // eslint-disable-line
  const rows = (d && d.data) || [];
  const stLabel = s => s === 2 ? 'Entregue' : s === 1 ? 'Enviada' : 'Não enviada';
  const stCor = s => s === 2 ? { c: '#15803d', b: '#eafaf0' } : s === 1 ? { c: '#B7791F', b: '#fcf7ea' } : { c: '#C0392B', b: '#fbeaea' };
  return (
    <div>
      <BarraPeriodo {...{ de, setDe, ate, setAte }} onBuscar={carregar}
        extra={<>
          <label style={{ fontSize: 12, color: '#64748b' }}>Campanha<br /><select value={campSel} onChange={e => setCampSel(e.target.value)} style={{ ...inp, maxWidth: 230 }}>
            <option value="">Todas as campanhas</option>
            {campanhas.map(c => <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (inativa)'}</option>)}
          </select></label>
          <label style={{ fontSize: 12, color: '#64748b' }}>Buscar<br /><input value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={e => e.key === 'Enter' && carregar()} placeholder="nome, CPF, celular…" style={{ ...inp, width: 170 }} /></label>
          <label style={{ fontSize: 12.5, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 5, paddingBottom: 8 }}><input type="checkbox" checked={respondidas} onChange={e => { setRespondidas(e.target.checked); if (e.target.checked) setFalhas(false); }} /> <b style={{ color: '#185FA5' }}>só respondidas</b></label>
          <label style={{ fontSize: 12.5, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 5, paddingBottom: 8 }}><input type="checkbox" checked={falhas} onChange={e => { setFalhas(e.target.checked); if (e.target.checked) setRespondidas(false); }} /> só não entregues</label>
        </>} />
      <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 8 }}>Status de entrega (Entregue / Enviada / Não enviada) + <b>quem respondeu</b> ao SMS (filtro "só respondidas"). Dá pra filtrar por campanha (inclui inativas). <i>O texto da resposta entra assim que eu ligar o endpoint de conversa do Trivio.</i></div>
      {est === 'offline' && offline}{est === 'erro' && erroBox}{est === 'carregando' && <div style={{ color: '#94a3b8', padding: 16 }}>carregando…</div>}
      {est === 'ok' && <div style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '8px 12px', fontSize: 12, color: '#64748b', borderBottom: '1px solid #f1f3f5' }}>{n0(rows.length)} envio(s){(d.page && d.page.total) ? ` de ${n0(d.page.total)}` : ''}</div>
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ textAlign: 'left', color: '#64748b', background: '#f8fafc' }}>{['Cliente', 'CPF/CNPJ', 'Celular', 'Campanha', 'Enviado em', 'Canal', 'Status'].map(h => <th key={h} style={{ padding: '8px 10px', fontWeight: 700 }}>{h}</th>)}</tr></thead>
          <tbody>{rows.length === 0 && <tr><td colSpan={7} style={{ padding: 14, color: '#94a3b8' }}>Nenhum envio no período.</td></tr>}
            {rows.map((r, i) => { const c = stCor(r.messageStatus); return (
            <tr key={r.messageConsolidationId || i} onClick={() => setDetalhe(r)} title="ver mensagem e resposta" style={{ borderTop: '1px solid #f1f3f5', cursor: 'pointer' }}>
              <td style={{ padding: '7px 10px', fontWeight: 600, color: '#0d6b5e' }}>{r.name}</td>
              <td style={{ padding: '7px 10px', color: '#64748b' }}>{r.document || '—'}</td>
              <td style={{ padding: '7px 10px', color: '#64748b' }}>{r.cellphone || r.email || '—'}</td>
              <td style={{ padding: '7px 10px', color: '#475569' }}>{r.campaign}</td>
              <td style={{ padding: '7px 10px', color: '#94a3b8', whiteSpace: 'nowrap' }}>{dataBr(r.sentDate)}</td>
              <td style={{ padding: '7px 10px', color: '#64748b' }}>{r.messageTypeLabel || r.messageTypeString}</td>
              <td style={{ padding: '7px 10px' }}><span style={{ fontSize: 10.5, fontWeight: 700, color: c.c, background: c.b, borderRadius: 10, padding: '2px 9px' }}>{r.messageStatusLabel || stLabel(r.messageStatus)}</span></td>
            </tr>); })}</tbody>
        </table></div>
      </div>}
      {detalhe && <EnvioDetalhe item={detalhe} onFechar={() => setDetalhe(null)} />}
    </div>
  );
}

// ── Detalhe de um envio: mensagem enviada + cupom + resposta(s) do cliente ──
function EnvioDetalhe({ item, onFechar }) {
  const { API } = useAuth();
  const [d, setD] = useState(null); const [est, setEst] = useState('carregando');
  useEffect(() => {
    API.get('/crm/envios/detalhe', { params: { cliente: item.customerId, campanha: item.campaignId, evento: item.campaignDigitalEventId, consolidacao: item.messageConsolidationId } })
      .then(r => { setD(r.data); setEst('ok'); }).catch(() => setEst('erro'));
  }, [API, item]);
  const cup = d && d.discountCoupon; const answers = (d && d.answers) || [];
  return (
    <div onClick={onFechar} style={{ position: 'fixed', inset: 0, background: 'rgba(15,30,25,.45)', zIndex: 60, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '5vh 12px', overflow: 'auto' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, maxWidth: 620, width: '100%', boxShadow: '0 12px 40px rgba(0,0,0,.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: '1px solid #eef1f4' }}>
          <div><div style={{ fontWeight: 800, fontSize: 15 }}>💬 {item.name}</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>{item.campaign} · {item.cellphone || item.email || ''} · enviado {dataBr(item.sentDate)}</div></div>
          <button onClick={onFechar} style={{ marginLeft: 'auto', border: 'none', background: '#f1f5f9', borderRadius: 8, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>Fechar ✕</button>
        </div>
        <div style={{ padding: 16 }}>
          {est === 'carregando' && <div style={{ color: '#94a3b8' }}>carregando…</div>}
          {est === 'erro' && erroBox}
          {est === 'ok' && <>
            {cup && <div style={{ background: '#fff8ef', border: '1px solid #f0e2c9', borderRadius: 10, padding: '8px 12px', fontSize: 12.5, marginBottom: 12 }}>🎟️ <b>Cupom</b>: {cup.discountType === 2 ? cup.value + '%' : brl(cup.value)} · código <b>{cup.voucherCode}</b> · venc. {soData(cup.expirateDate)} {cup.status === 3 ? <span style={{ color: '#C0392B', fontWeight: 700 }}>(expirado)</span> : ''}</div>}
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700, marginBottom: 4 }}>Mensagem enviada</div>
            <div style={{ background: '#185FA5', color: '#fff', borderRadius: 10, padding: '10px 14px', fontSize: 13, lineHeight: 1.45, marginBottom: 14 }}>📱 {d.message}</div>
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700, marginBottom: 4 }}>Resposta{answers.length !== 1 ? 's' : ''} do cliente ({answers.length})</div>
            {answers.length === 0 ? <div style={{ fontSize: 12.5, color: '#94a3b8' }}>O cliente não respondeu.</div> :
              answers.map((a, i) => (
                <div key={i} style={{ background: '#eafaf0', border: '1px solid #cdeadd', borderRadius: 10, padding: '9px 13px', marginBottom: 7 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#15803d' }}>“{a.answer}”</div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>em {dataBr(a.answeredAt)}</div>
                </div>
              ))}
          </>}
        </div>
      </div>
    </div>
  );
}

// ── Retenção: janela móvel (2 períodos) com indicadores ──
function Retencao() {
  const { API } = useAuth();
  const [d, setD] = useState(null); const [est, setEst] = useState('carregando');
  useEffect(() => {
    API.get('/crm/retencao').then(r => { setD(r.data); setEst(r.data && r.data.erp === false ? 'offline' : 'ok'); }).catch(() => setEst('erro'));
  }, [API]);
  const periodos = (d && d.customerRetentionIndicators) || [];
  const valFmt = v => { if (!v) return '—'; if (v.valueType === 1) return (Math.round(v.value * 1000) / 10) + '%'; if (v.valueType === 2) return brl(v.value); return n0(v.value); };
  const varFmt = v => { if (!v || v.value == null) return null; const p = Math.round(v.value * 1000) / 10; return <span style={{ fontSize: 11, color: p >= 0 ? '#15803d' : '#C0392B' }}> {p >= 0 ? '▲' : '▼'}{Math.abs(p)}%</span>; };
  return (
    <div>
      {est === 'offline' && offline}{est === 'erro' && erroBox}{est === 'carregando' && <div style={{ color: '#94a3b8', padding: 16 }}>carregando…</div>}
      {est === 'ok' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 14 }}>
        {periodos.map((p, i) => (
          <div key={i} style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ background: '#f8fafc', padding: '10px 14px', fontWeight: 800, fontSize: 13.5, borderBottom: '1px solid #eef1f4' }}>{p.period}</div>
            <div style={{ padding: '6px 14px 14px' }}>
              {(p.indicators || []).map((g, gi) => (
                <div key={gi} style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#64748b', margin: '4px 0' }}>{g.title}</div>
                  <table style={{ width: '100%', fontSize: 12.5 }}><tbody>
                    {(g.data || []).map((it, di) => (
                      <tr key={di} style={{ borderTop: '1px solid #f4f6f7', fontWeight: it.isTotal ? 700 : 400 }}>
                        <td style={{ padding: '5px 0', color: '#475569' }}>{it.description}</td>
                        <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700 }}>{valFmt(it.value)}</td>
                        <td style={{ padding: '5px 0', textAlign: 'right', color: '#94a3b8', width: 62 }}>{it.percent && it.percent.value != null ? (Math.round(it.percent.value * 1000) / 10) + '%' : ''}</td>
                        <td style={{ padding: '5px 0', textAlign: 'right', width: 58 }}>{varFmt(it.variation)}</td>
                      </tr>
                    ))}
                  </tbody></table>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>}
    </div>
  );
}

// seletor mês/ano
function useMesAno() {
  const h = new Date(); const [mes, setMes] = useState(h.getMonth() + 1); const [ano, setAno] = useState(h.getFullYear());
  return { mes, setMes, ano, setAno };
}
const MESNOME = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
function BarraMesAno({ mes, setMes, ano, setAno, onBuscar }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
      <label style={{ fontSize: 12, color: '#64748b' }}>Mês<br /><select value={mes} onChange={e => setMes(Number(e.target.value))} style={inp}>{MESNOME.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}</select></label>
      <label style={{ fontSize: 12, color: '#64748b' }}>Ano<br /><select value={ano} onChange={e => setAno(Number(e.target.value))} style={inp}>{[2026, 2027].map(a => <option key={a} value={a}>{a}</option>)}</select></label>
      <button onClick={onBuscar} style={{ background: '#0d6b5e', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 14px', fontWeight: 700, cursor: 'pointer' }}>🔍 Buscar</button>
    </div>
  );
}

// ── Filipetas (encartes): total + por loja ──
function Filipetas() {
  const { API } = useAuth(); const { mes, setMes, ano, setAno } = useMesAno();
  const [d, setD] = useState(null); const [est, setEst] = useState('idle');
  const carregar = useCallback(() => { setEst('carregando'); API.get('/crm/filipetas', { params: { mes, ano } }).then(r => { setD(r.data); setEst(r.data && r.data.erp === false ? 'offline' : 'ok'); }).catch(() => setEst('erro')); }, [API, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const t = d && d.total; const lojas = (d && d.lojas) || [];
  const Kpi = ({ lab, val }) => <div style={{ background: '#0E7C5A', borderRadius: 10, padding: '10px 14px', color: '#fff', minWidth: 120, flex: '1 1 120px' }}><div style={{ fontSize: 11, opacity: .85 }}>{lab}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{val}</div></div>;
  return (
    <div>
      <BarraMesAno {...{ mes, setMes, ano, setAno }} onBuscar={carregar} />
      {est === 'offline' && offline}{est === 'erro' && erroBox}{est === 'carregando' && <div style={{ color: '#94a3b8', padding: 16 }}>carregando…</div>}
      {est === 'ok' && <>
        {t && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <Kpi lab="Filipetas impressas" val={n0(t.impressas)} />
          <Kpi lab="Convertidas" val={n0(t.convertidas)} />
          <Kpi lab="Conversão" val={(t.conversao || 0) + '%'} />
          <Kpi lab="Itens vendidos" val={n0(t.itens)} />
          <Kpi lab="Total vendido" val={brl(t.totalVendido)} />
        </div>}
        <div style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ textAlign: 'left', color: '#64748b', background: '#f8fafc' }}>{['Loja', 'Impressas', 'Convertidas', 'Conversão', 'Itens', 'Total vendido'].map(h => <th key={h} style={{ padding: '9px 10px', fontWeight: 700 }}>{h}</th>)}</tr></thead>
            <tbody>{lojas.map((l, i) => (
              <tr key={i} style={{ borderTop: '1px solid #f1f3f5' }}>
                <td style={{ padding: '8px 10px', fontWeight: 600 }}>{l.loja}</td>
                <td style={{ padding: '8px 10px' }}>{n0(l.impressas)}</td>
                <td style={{ padding: '8px 10px' }}>{n0(l.convertidas)}</td>
                <td style={{ padding: '8px 10px', fontWeight: 700, color: l.conversao >= 1 ? '#15803d' : '#B7791F' }}>{l.conversao}%</td>
                <td style={{ padding: '8px 10px', color: '#64748b' }}>{n0(l.itens)}</td>
                <td style={{ padding: '8px 10px', fontWeight: 700, color: '#0d6b5e' }}>{brl(l.totalVendido)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      </>}
    </div>
  );
}

// ── Análise de sugestão (PDV+): conversão por vendedor ──
function Sugestao() {
  const { API } = useAuth(); const { mes, setMes, ano, setAno } = useMesAno();
  const [d, setD] = useState(null); const [est, setEst] = useState('idle');
  const carregar = useCallback(() => { setEst('carregando'); API.get('/crm/sugestao', { params: { mes, ano } }).then(r => { setD(r.data); setEst(r.data && r.data.erp === false ? 'offline' : 'ok'); }).catch(() => setEst('erro')); }, [API, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const vend = ((d && d.vendedores) || []).slice().sort((a, b) => (b.taxa || 0) - (a.taxa || 0));
  // Agregado por LOJA (soma exibidas/convertidas — não deixa amostra pequena distorcer).
  const porLoja = React.useMemo(() => {
    const m = {};
    ((d && d.vendedores) || []).forEach(v => {
      const l = String(v.loja || '').replace(/\s*\([^)]*\)\s*$/, '').trim() || '—';
      const a = (m[l] = m[l] || { loja: l, exibidas: 0, convertidas: 0, n: 0 });
      a.exibidas += v.exibidas; a.convertidas += v.convertidas; a.n += 1;
    });
    return Object.values(m).map(a => ({ ...a, taxa: a.exibidas ? a.convertidas / a.exibidas : 0 })).sort((a, b) => b.taxa - a.taxa);
  }, [d]);
  const maxTaxa = Math.max(0.01, ...porLoja.map(l => l.taxa));
  const barCor = p => p >= 0.1 ? '#0E7C5A' : p >= 0.05 ? '#B7791F' : '#C0392B';
  return (
    <div>
      <BarraMesAno {...{ mes, setMes, ano, setAno }} onBuscar={carregar} />
      {est === 'offline' && offline}{est === 'erro' && erroBox}{est === 'carregando' && <div style={{ color: '#94a3b8', padding: 16 }}>carregando…</div>}
      {est === 'ok' && <>
      <div style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, padding: 16, marginBottom: 12 }}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 12 }}>📊 Conversão do PDV+ por loja</div>
        {porLoja.map(l => { const pct = Math.round(l.taxa * 1000) / 10; return (
          <div key={l.loja} style={{ marginBottom: 9 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 3 }}>
              <span style={{ fontWeight: 600 }}>{l.loja}</span>
              <span style={{ color: '#64748b' }}><b style={{ color: barCor(l.taxa) }}>{pct}%</b> · {n0(l.convertidas)}/{n0(l.exibidas)} · {l.n} vend</span>
            </div>
            <div style={{ height: 14, background: '#f1f5f9', borderRadius: 7, overflow: 'hidden' }}>
              <div style={{ width: (l.taxa / maxTaxa * 100) + '%', height: '100%', background: barCor(l.taxa), borderRadius: 7, transition: 'width .3s' }} />
            </div>
          </div>
        ); })}
      </div>
      <div style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '8px 12px', fontSize: 12, color: '#64748b', borderBottom: '1px solid #f1f3f5' }}>Taxa de conversão das sugestões do PDV+ por vendedor · {n0(vend.length)} vendedores</div>
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ textAlign: 'left', color: '#64748b', background: '#f8fafc' }}>{['#', 'Vendedor', 'Loja', 'Exibidas', 'Convertidas', 'Conversão'].map(h => <th key={h} style={{ padding: '9px 10px', fontWeight: 700 }}>{h}</th>)}</tr></thead>
          <tbody>{vend.map((v, i) => { const pct = Math.round((v.taxa || 0) * 1000) / 10; return (
            <tr key={i} style={{ borderTop: '1px solid #f1f3f5' }}>
              <td style={{ padding: '7px 10px', color: '#94a3b8' }}>{i + 1}</td>
              <td style={{ padding: '7px 10px', fontWeight: 600 }}>{v.balconista}</td>
              <td style={{ padding: '7px 10px', color: '#64748b' }}>{String(v.loja || '').replace(/\s*\([^)]*\)\s*$/, '')}</td>
              <td style={{ padding: '7px 10px' }}>{n0(v.exibidas)}</td>
              <td style={{ padding: '7px 10px' }}>{n0(v.convertidas)}</td>
              <td style={{ padding: '7px 10px', fontWeight: 800, color: pct >= 10 ? '#15803d' : pct >= 5 ? '#B7791F' : '#C0392B' }}>{pct}%</td>
            </tr>); })}</tbody>
        </table></div>
      </div>
      </>}
    </div>
  );
}

// ── Análise RFV: os 11 segmentos (Campeão, Perdido…) com quantidade, % e barra ──
function Rfv() {
  const { API } = useAuth();
  const [d, setD] = useState(null); const [est, setEst] = useState('carregando'); const [aberto, setAberto] = useState(null);
  useEffect(() => { API.get('/crm/rfv').then(r => { setD(r.data); setEst(r.data && r.data.erp === false ? 'offline' : 'ok'); }).catch(() => setEst('erro')); }, [API]);
  const segs = ((d && d.segmentos) || []).slice().sort((a, b) => b.qtd - a.qtd);
  const maxQ = Math.max(1, ...segs.map(s => s.qtd));
  return (
    <div>
      {est === 'offline' && offline}{est === 'erro' && erroBox}{est === 'carregando' && <div style={{ color: '#94a3b8', padding: 16 }}>carregando…</div>}
      {est === 'ok' && <>
        <div style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>Base de <b style={{ color: '#1c2a2e' }}>{n0(d.total)}</b> clientes · período {soData(d.de)} a {soData(d.ate)} · segmentação RFV (Recência / Frequência / Valor)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 10 }}>
          {segs.map(s => { const cor = RFV_COR[s.nome] || '#94a3b8'; const ex = EXPL_RFV[s.nome]; const on = aberto === s.nome; return (
            <div key={s.nome} style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, padding: 14, borderLeft: '5px solid ' + cor }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5, flex: 1 }}>{s.nome}</div>
                {ex && <button onClick={() => setAberto(on ? null : s.nome)} title="o que significa / o que fazer" style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 13, color: on ? cor : '#94a3b8', padding: 0, lineHeight: 1 }}>{on ? '▲' : 'ⓘ'}</button>}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 22, fontWeight: 800, color: cor }}>{n0(s.qtd)}</span>
                <span style={{ fontSize: 13, color: '#64748b', fontWeight: 700 }}>{s.perc}%</span>
              </div>
              <div style={{ height: 8, background: '#f1f5f9', borderRadius: 5, overflow: 'hidden', marginTop: 8 }}>
                <div style={{ width: (s.qtd / maxQ * 100) + '%', height: '100%', background: cor, borderRadius: 5 }} />
              </div>
              {on && ex && <div style={{ marginTop: 10, borderTop: '1px solid #f1f3f5', paddingTop: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>Atividade</div>
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 6 }}>{ex[0]}</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>O que fazer</div>
                <div style={{ fontSize: 12, color: '#475569' }}>{ex[1]}</div>
              </div>}
            </div>
          ); })}
        </div>
      </>}
    </div>
  );
}

// ── Fidelização: Fiel / Potencial / Ocasional ao longo do tempo ──
function Fidelizacao() {
  const { API } = useAuth();
  const { de, setDe, ate, setAte } = usePeriodo();
  const [d, setD] = useState(null); const [est, setEst] = useState('idle');
  const carregar = useCallback(() => { setEst('carregando'); API.get('/crm/fidelizacao', { params: { de, ate } }).then(r => { setD(r.data); setEst(r.data && r.data.erp === false ? 'offline' : 'ok'); }).catch(() => setEst('erro')); }, [API, de, ate]);
  useEffect(() => { carregar(); }, [carregar]);
  const segs = (d && d.segmentations) || [];
  const ult = segs[segs.length - 1];
  const COR = { Fiel: '#01619A', Potencial: '#0079C1', Ocasional: '#DEDEDE' };
  return (
    <div>
      <BarraPeriodo {...{ de, setDe, ate, setAte }} onBuscar={carregar} />
      {est === 'offline' && offline}{est === 'erro' && erroBox}{est === 'carregando' && <div style={{ color: '#94a3b8', padding: 16 }}>carregando…</div>}
      {est === 'ok' && <>
        {ult && <div style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, padding: 16, marginBottom: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Perfil da base — {new Date(ult.referenceDate).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</div>
          {ult.items.map(it => (
            <div key={it.profile} style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 3 }}>
                <span style={{ fontWeight: 700 }}>{it.profile}</span>
                <span style={{ color: '#64748b' }}>{n0(it.customerAmount)} clientes · {it.customerRate}%</span>
              </div>
              <div style={{ height: 12, background: '#f1f5f9', borderRadius: 6, overflow: 'hidden' }}><div style={{ width: it.customerRate + '%', height: '100%', background: it.color || COR[it.profile] || '#94a3b8' }} /></div>
            </div>
          ))}
        </div>}
        <div style={{ background: '#fff', border: '1px solid #eef1f4', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '8px 12px', fontSize: 12, color: '#64748b', borderBottom: '1px solid #f1f3f5' }}>Evolução mês a mês</div>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ textAlign: 'left', color: '#64748b', background: '#f8fafc' }}>{['Mês', 'Fiel', 'Potencial', 'Ocasional'].map(h => <th key={h} style={{ padding: '8px 10px', fontWeight: 700 }}>{h}</th>)}</tr></thead>
            <tbody>{segs.slice().reverse().map((sg, i) => { const g = p => (sg.items.find(x => x.profile === p) || {}); return (
              <tr key={i} style={{ borderTop: '1px solid #f1f3f5' }}>
                <td style={{ padding: '7px 10px', fontWeight: 600 }}>{new Date(sg.referenceDate).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' })}</td>
                {['Fiel', 'Potencial', 'Ocasional'].map(p => { const x = g(p); return <td key={p} style={{ padding: '7px 10px' }}>{x.customerAmount != null ? n0(x.customerAmount) + ' ' : '— '}<span style={{ color: '#94a3b8', fontSize: 11 }}>{x.customerRate != null ? '(' + x.customerRate + '%)' : ''}</span></td>; })}
              </tr>); })}</tbody>
          </table></div>
        </div>
      </>}
    </div>
  );
}

function EmBreve({ titulo, desc }) {
  return (
    <div style={{ background: '#fff', border: '1px dashed #cdeadd', borderRadius: 12, padding: 22 }}>
      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>{titulo} <span style={{ fontSize: 11, fontWeight: 700, color: '#0d6b5e', background: '#eef7f2', borderRadius: 8, padding: '2px 8px' }}>em construção</span></div>
      <div style={{ fontSize: 13, color: '#64748b', lineHeight: 1.55, maxWidth: 720 }}>{desc}</div>
      <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 10 }}>Os dados vêm da integração do Trivio — já validada. Entra na próxima fatia.</div>
    </div>
  );
}

// ── Vendas identificadas: % mensal + por vendedor (Trivio) + vendedor×cliente repetido (ERP) ──
function Identificacao() {
  const { API } = useAuth();
  const card = { background: '#fff', border: '1px solid #e7edeb', borderRadius: 12, padding: 14, marginBottom: 12 };
  const btn = { border: '1px solid #e3e8ea', borderRadius: 8, background: '#fff', padding: '6px 11px', fontSize: 12.5, cursor: 'pointer', fontWeight: 600 };
  const btnP = { ...btn, background: '#0E7C5A', color: '#fff', borderColor: 'transparent' };
  const pr = usePeriodoPadrao('mes_atual');
  const [loja, setLoja] = useState('');
  const [min, setMin] = useState(20);
  const [mensal, setMensal] = useState(null); const [vend, setVend] = useState(null); const [rep, setRep] = useState(null); const [lojas, setLojas] = useState(null);
  const [erro, setErro] = useState('');
  const ymd = d => d.toISOString().slice(0, 10);
  const prm = pr.params || {};
  const de = prm.ini ? prm.ini : prm.dias ? ymd(new Date(Date.now() - prm.dias * 864e5)) : ymd(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const ate = prm.ini ? prm.fim : ymd(new Date());
  const carregar = useCallback(() => {
    setErro('');
    API.get('/crm/identificacao/mensal', { params: { period: 7, merchant: loja || undefined } }).then(r => setMensal(r.data)).catch(() => setMensal({ meses: [] }));
    API.get('/crm/identificacao/vendedores', { params: { de, ate, merchant: loja || undefined } }).then(r => setVend(r.data)).catch(() => setVend({ data: [], summary: {} }));
    API.get('/crm/identificacao/repetidos', { params: { de, ate, min } }).then(r => setRep(r.data)).catch(e => { setErro(e.response?.data?.erro || 'ERP indisponível'); setRep({ itens: [] }); });
    API.get('/crm/identificacao/lojas', { params: { de, ate } }).then(r => setLojas(r.data.lojas || [])).catch(() => setLojas([]));
  }, [API, de, ate, min, loja]);
  useEffect(() => { carregar(); }, [carregar]);
  const S = vend?.summary || {}; const meses = mensal?.meses || [];
  const corPct = p => p >= 95 ? '#c0392b' : p >= 85 ? '#166534' : p >= 70 ? '#0E7C5A' : '#b45309';
  const itensRep = rep?.itens || [];
  const vendedores = [...(vend?.data || [])].sort((a, b) => (b.percentIdentified || 0) - (a.percentIdentified || 0));
  const kpi = (lbl, v, c, sub) => <div style={{ flex: '1 1 130px', ...card, margin: 0 }}><div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>{lbl}</div><div style={{ fontSize: 20, fontWeight: 800, color: c || '#0E7C5A' }}>{v}</div>{sub ? <div style={{ fontSize: 11, color: '#94a3b8' }}>{sub}</div> : ''}</div>;

  return (<div>
    <div style={{ ...card, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
      <CampoPeriodo periodo={pr.periodo} setPeriodo={pr.setPeriodo} ini={pr.ini} setIni={pr.setIni} fim={pr.fim} setFim={pr.setFim} diasOpc={[7, 15, 30, 60, 90]} />
      <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, display: 'flex', flexDirection: 'column', gap: 3 }}>Loja
        <select value={loja} onChange={e => setLoja(e.target.value)} style={inp}><option value="">Todas</option>{(lojas || []).map(l => <option key={l.merchantId} value={l.merchantId}>{l.loja}</option>)}</select></label>
      <label style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, display: 'flex', flexDirection: 'column', gap: 3 }}>Mín. repetições <input type="number" value={min} onChange={e => setMin(e.target.value)} style={{ ...inp, width: 90 }} /></label>
      <button onClick={carregar} style={{ ...btnP, alignSelf: 'flex-end' }}>🔄 Atualizar</button>
    </div>

    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
      {kpi('Vendas no período', n0(S.totalQuantitySold || 0))}
      {kpi('Identificadas', n0(S.totalQuantityIdentified || 0) + ' · ' + (S.totalPercentIdentified || 0) + '%', '#166534')}
      {kpi('Não identificadas', n0(S.totalQuantityUnidentified || 0) + ' · ' + (S.totalPercentUnidentified || 0) + '%', '#b45309')}
      {kpi('⚠️ Usam o próprio CPF', n0(rep?.resumo?.proprioCpf || 0), '#c0392b', 'vendedores se auto-identificando')}
    </div>

    <div style={card}>
      <b style={{ fontSize: 13 }}>📍 Identificação por loja</b>
      <p style={{ fontSize: 11.5, color: '#777', margin: '2px 0 10px' }}>% de vendas com cliente identificado em cada loja no período (Trivio). Clique numa loja no filtro acima pra ver só ela.</p>
      {(() => {
        const ll = [...(lojas || [])].filter(l => l.vendas > 0);
        const maxV = Math.max(1, ...ll.map(l => l.vendas));
        if (lojas == null) return <div style={{ fontSize: 12, color: '#94a3b8' }}>Carregando…</div>;
        if (!ll.length) return <div style={{ fontSize: 12, color: '#94a3b8' }}>Sem dados do Trivio no período.</div>;
        return (<div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {ll.map((l, i) => (
            <div key={l.merchantId} onClick={() => setLoja(loja === l.merchantId ? '' : l.merchantId)} style={{ position: 'relative', border: '1px solid ' + (loja === l.merchantId ? '#0E7C5A' : '#eef1f4'), borderRadius: 8, overflow: 'hidden', background: '#fafafa', cursor: 'pointer' }}>
              <div style={{ position: 'absolute', inset: 0, width: (l.vendas / maxV * 100) + '%', background: '#eef6f2' }} />
              <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 11px', gap: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{i === 0 ? '🥇 ' : ''}{l.loja}</span>
                <span style={{ display: 'flex', gap: 14, fontSize: 12.5, alignItems: 'baseline' }}>
                  <span style={{ color: '#64748b' }}>{n0(l.vendas)} vendas · {n0(l.identificadas)} ident.</span>
                  <span style={{ fontWeight: 800, color: corPct(l.pct) }}>{l.pct}%</span>
                </span>
              </div>
            </div>))}
        </div>);
      })()}
    </div>

    <div style={card}>
      <b style={{ fontSize: 13 }}>📈 Identificação por mês</b>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 120, marginTop: 10 }}>
        {meses.map(m => { const p = Math.round(m.percentageIdentified || 0); return (
          <div key={m.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#0E7C5A' }}>{p}%</div>
            <div style={{ width: '100%', maxWidth: 46, height: 80, background: '#eef2f1', borderRadius: 6, display: 'flex', alignItems: 'flex-end', overflow: 'hidden' }}>
              <div style={{ width: '100%', height: p + '%', background: 'linear-gradient(#0E7C5A,#0b6e59)' }} /></div>
            <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{m.description}</div>
          </div>); })}
        {meses.length === 0 && <span style={{ fontSize: 12, color: '#94a3b8' }}>Sem dados do Trivio.</span>}
      </div>
    </div>

    <div style={card}>
      <b style={{ fontSize: 13 }}>⚠️ Vendedor usando muito o mesmo cliente</b>
      <p style={{ fontSize: 11.5, color: '#777', margin: '2px 0 10px' }}>Pares vendedor × cliente que mais se repetem no período (≥ {min}x). Linha vermelha = o vendedor usou o <b>próprio CPF</b>. Sinal de identificação "furada".</p>
      {erro && <div style={{ fontSize: 12, color: '#c0392b', marginBottom: 8 }}>⚠️ {erro}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ textAlign: 'left', color: '#64748b', borderBottom: '2px solid #eef1f4' }}>{['Vendedor', 'Cliente usado', 'CPF', 'Vezes', '% das vendas dele'].map((h, i) => <th key={h} style={{ padding: '7px 9px', textAlign: i >= 3 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>
            {itensRep.length === 0 && <tr><td colSpan={5} style={{ padding: 14, color: '#94a3b8' }}>Nenhum par acima de {min}x no período.</td></tr>}
            {itensRep.map((x, i) => (
              <tr key={i} style={{ borderTop: '1px solid #f3f4f6', background: x.proprio ? '#fff5f5' : '#fff' }}>
                <td style={{ padding: '7px 9px', fontWeight: 600 }}>{x.vendedor}</td>
                <td style={{ padding: '7px 9px' }}>{x.cliente}{x.proprio && <span style={{ marginLeft: 6, fontSize: 10, background: '#fde2e2', color: '#c0392b', borderRadius: 6, padding: '1px 6px', fontWeight: 700 }}>PRÓPRIO CPF</span>}</td>
                <td style={{ padding: '7px 9px', color: '#64748b' }}>{x.cpf || '—'}</td>
                <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 800, color: x.proprio ? '#c0392b' : '#334' }}>{n0(x.vezes)}</td>
                <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 700, color: x.pct >= 10 ? '#c0392b' : '#64748b' }}>{x.pct}%</td>
              </tr>))}
          </tbody>
        </table>
      </div>
    </div>

    <div style={card}>
      <b style={{ fontSize: 13 }}>👤 Por vendedor — % identificado</b>
      <p style={{ fontSize: 11.5, color: '#777', margin: '2px 0 10px' }}>% alto demais (≥95%, em vermelho) pode ser identificação forçada; muito baixo é oportunidade de cobrar.</p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ textAlign: 'left', color: '#64748b', borderBottom: '2px solid #eef1f4' }}>{['Vendedor', 'Cód.', 'Vendas', 'Identif.', '% identificado'].map((h, i) => <th key={h} style={{ padding: '7px 9px', textAlign: i >= 2 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>
            {vendedores.length === 0 && <tr><td colSpan={5} style={{ padding: 14, color: '#94a3b8' }}>Sem dados do Trivio no período.</td></tr>}
            {vendedores.map((x, i) => (
              <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                <td style={{ padding: '7px 9px', fontWeight: 600 }}>{x.userName}</td>
                <td style={{ padding: '7px 9px', color: '#94a3b8' }}>{x.userErpId}</td>
                <td style={{ padding: '7px 9px', textAlign: 'right' }}>{n0(x.quantitySold)}</td>
                <td style={{ padding: '7px 9px', textAlign: 'right' }}>{n0(x.quantityIdentified)}</td>
                <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 800, color: corPct(x.percentIdentified || 0) }}>{x.percentIdentified}%</td>
              </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  </div>);
}

// ── Captação de leads em eventos (crediário): capta na hora + portal pro lead preencher ficha/docs ──
const STL = { novo: { t: 'Novo', bg: '#fff7ed', c: '#b45309' }, contato: { t: 'Em contato', bg: '#eff6ff', c: '#2563eb' }, ficha: { t: 'Ficha enviada', bg: '#ecfdf5', c: '#15803d' }, fechado: { t: 'Fechado', bg: '#dcfce7', c: '#166534' }, descartado: { t: 'Descartado', bg: '#f1f5f9', c: '#94a3b8' } };
const SERV = { crediario: 'Crediário', convenio: 'Convênio', outro: 'Outro' };
function Captacao() {
  const { API } = useAuth();
  const card = { background: '#fff', border: '1px solid #e7edeb', borderRadius: 12, padding: 14, marginBottom: 12 };
  const btn = { border: '1px solid #e3e8ea', borderRadius: 8, background: '#fff', padding: '6px 11px', fontSize: 12.5, cursor: 'pointer', fontWeight: 600 };
  const btnP = { ...btn, background: '#0E7C5A', color: '#fff', borderColor: 'transparent' };
  const [d, setD] = useState(null); const [eventos, setEventos] = useState([]);
  const [fEvento, setFEvento] = useState(''); const [fStatus, setFStatus] = useState(''); const [busca, setBusca] = useState('');
  const vazio = { evento: '', nome: '', cpf: '', telefone: '', email: '', obs: '', servico: 'crediario' };
  const [form, setForm] = useState(vazio); const [erro, setErro] = useState(''); const [busy, setBusy] = useState(false);
  const [det, setDet] = useState(null); const [copiado, setCopiado] = useState(0);
  const [links, setLinks] = useState([]); const [evLink, setEvLink] = useState(''); const [assuntoLink, setAssuntoLink] = useState(''); const [copLink, setCopLink] = useState(0);
  const [sub, setSub] = useState('captacao');
  const carregar = useCallback(() => {
    API.get('/crm/leads', { params: { forcar: 1 } }).then(r => setD(r.data)).catch(() => setD({ itens: [], resumo: {} }));
    API.get('/crm/leads/eventos', { params: { forcar: 1 } }).then(r => setEventos(r.data.eventos || [])).catch(() => {});
    API.get('/crm/captacao-links', { params: { forcar: 1 } }).then(r => setLinks(r.data.links || [])).catch(() => {});
  }, [API]);
  const gerarLink = () => { if (!evLink.trim()) return; API.post('/crm/captacao-link', { evento: evLink.trim(), assunto: assuntoLink.trim() }).then(() => { setEvLink(''); setAssuntoLink(''); carregar(); }).catch(() => {}); };
  const linkCaptar = t => `${window.location.origin}/captar?t=${t}`;
  const copiarLink = (id, t) => { try { navigator.clipboard.writeText(linkCaptar(t)); setCopLink(id); setTimeout(() => setCopLink(0), 1500); } catch { /* */ } };
  const encerrarLink = id => { if (!window.confirm('Encerrar este link de captação?')) return; API.post(`/crm/captacao-link/${id}/desativar`).then(carregar).catch(() => {}); };
  useEffect(() => { carregar(); }, [carregar]);
  const salvar = () => { if (!form.nome.trim()) { setErro('Informe o nome.'); return; } setBusy(true); setErro('');
    API.post('/crm/leads', form).then(() => { setForm(f => ({ ...vazio, evento: f.evento, servico: f.servico })); carregar(); }).catch(e => setErro(e.response?.data?.erro || 'Erro ao salvar.')).finally(() => setBusy(false)); };
  const mudar = (id, status) => API.post(`/crm/leads/${id}/status`, { status }).then(carregar).catch(() => {});
  const excluir = id => { if (!window.confirm('Excluir este lead?')) return; API.delete(`/crm/leads/${id}`).then(carregar).catch(() => {}); };
  const verFicha = id => API.get(`/crm/leads/${id}`, { params: { forcar: 1 } }).then(r => setDet(r.data)).catch(() => {});
  const baixarDoc = (id, docId, nome) => API.get(`/crm/leads/${id}/doc/${docId}`, { responseType: 'blob' }).then(res => { const u = URL.createObjectURL(res.data); const a = document.createElement('a'); a.href = u; a.download = nome || 'documento'; a.click(); URL.revokeObjectURL(u); }).catch(() => {});
  const exportar = () => API.get('/crm/leads/export', { params: { evento: fEvento || undefined, status: fStatus || undefined, busca: busca || undefined }, responseType: 'blob' }).then(res => { const u = URL.createObjectURL(res.data); const a = document.createElement('a'); a.href = u; a.download = 'leads-captacao.csv'; a.click(); URL.revokeObjectURL(u); }).catch(() => {});
  const linkPortal = t => `${window.location.origin}/crediario?t=${t}`;
  const copiar = (id, t) => { try { navigator.clipboard.writeText(linkPortal(t)); setCopiado(id); setTimeout(() => setCopiado(0), 1500); } catch { /* */ } };
  const whats = it => { const tel = soDigCrm(it.telefone); const msg = encodeURIComponent(`Olá${it.nome ? ' ' + it.nome.split(' ')[0] : ''}! Para concluir seu ${SERV[it.servico] || 'cadastro'} no Grupo Mutti, preencha seus dados e anexe os documentos neste link: ${linkPortal(it.token)}`); window.open(`https://wa.me/${tel ? '55' + tel : ''}?text=${msg}`, '_blank'); };
  const todos = d?.itens || []; const R = d?.resumo || {};
  const kpi = (lbl, v, c) => <div style={{ flex: '1 1 120px', background: '#fff', border: '1px solid #e7edeb', borderRadius: 10, padding: '10px 12px' }}><div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>{lbl}</div><div style={{ fontSize: 20, fontWeight: 800, color: c || '#0E7C5A' }}>{n0(v || 0)}</div></div>;
  const pend = s => todos.filter(i => (i.servico || 'crediario') === s && i.status !== 'fechado' && i.status !== 'descartado');
  const filtradosCapt = todos.filter(i => (!fEvento || i.evento === fEvento) && (!fStatus || i.status === fStatus) && (!busca || (i.nome + ' ' + (i.cpf || '') + ' ' + (i.telefone || '') + ' ' + (i.email || '')).toLowerCase().includes(busca.toLowerCase())));
  const lista = sub === 'crediario' ? pend('crediario') : sub === 'convenio' ? pend('convenio') : filtradosCapt;
  const SUBS = [['captacao', '📋 Captação'], ['crediario', '💳 Crediários pendentes'], ['convenio', '🤝 Convênios']];

  const tabela = (dados, vazioMsg) => (
    <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead><tr style={{ textAlign: 'left', color: '#64748b', borderBottom: '2px solid #eef1f4' }}>{['Nome', 'Contato', 'Serviço · Evento', 'Status', 'Ficha', 'Portal', 'Ações'].map(h => <th key={h} style={{ padding: '8px 10px' }}>{h}</th>)}</tr></thead>
        <tbody>
          {dados.length === 0 && <tr><td colSpan={7} style={{ padding: 16, color: '#94a3b8' }}>{vazioMsg}</td></tr>}
          {dados.map(it => { const s = STL[it.status] || STL.novo; return (
            <tr key={it.id} style={{ borderTop: '1px solid #f3f4f6' }}>
              <td style={{ padding: '8px 10px', fontWeight: 600 }}>{it.nome}{it.obs ? <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 400 }}>{it.obs}</div> : ''}</td>
              <td style={{ padding: '8px 10px', fontSize: 11.5, color: '#64748b' }}>{it.telefone ? '📞 ' + it.telefone : ''}{it.cpf ? <div>🪪 {fmtCpfCrm(it.cpf)}</div> : ''}{it.email ? <div>✉️ {it.email}</div> : ''}</td>
              <td style={{ padding: '8px 10px', fontSize: 11.5, color: '#64748b' }}><span style={{ background: '#eef2fb', color: '#2c5577', borderRadius: 6, padding: '1px 6px', fontWeight: 600 }}>{SERV[it.servico] || it.servico || 'Crediário'}</span>{it.evento ? <div style={{ marginTop: 2 }}>{it.evento}</div> : ''}</td>
              <td style={{ padding: '8px 10px' }}><span style={{ background: s.bg, color: s.c, borderRadius: 999, padding: '2px 9px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{s.t}</span></td>
              <td style={{ padding: '8px 10px' }}>{it.temFicha ? <button onClick={() => verFicha(it.id)} style={{ ...btn, padding: '3px 8px', fontSize: 11, color: '#15803d' }}>✅ ver ({it.qtdDocs} doc)</button> : <span style={{ fontSize: 11, color: '#cbd5e1' }}>—</span>}</td>
              <td style={{ padding: '8px 10px' }}><div style={{ display: 'flex', gap: 4 }}>
                <button onClick={() => copiar(it.id, it.token)} title="copiar link do portal" style={{ ...btn, padding: '3px 8px', fontSize: 11 }}>{copiado === it.id ? '✓ copiado' : '🔗 link'}</button>
                {it.telefone && <button onClick={() => whats(it)} title="enviar por WhatsApp" style={{ ...btn, padding: '3px 8px', fontSize: 11, color: '#15803d' }}>🟢 wpp</button>}
              </div></td>
              <td style={{ padding: '8px 10px' }}><div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {it.status !== 'contato' && it.status !== 'fechado' && <button onClick={() => mudar(it.id, 'contato')} style={{ ...btn, padding: '3px 7px', fontSize: 11 }}>em contato</button>}
                {it.status !== 'fechado' && <button onClick={() => mudar(it.id, 'fechado')} style={{ ...btn, padding: '3px 7px', fontSize: 11, color: '#166534' }}>✓ fechado</button>}
                {it.status !== 'descartado' && <button onClick={() => mudar(it.id, 'descartado')} style={{ ...btn, padding: '3px 7px', fontSize: 11, color: '#94a3b8' }}>descartar</button>}
                <button onClick={() => excluir(it.id)} style={{ ...btn, padding: '3px 7px', fontSize: 11, color: '#c0392b' }}>🗑️</button>
              </div></td>
            </tr>); })}
        </tbody>
      </table>
    </div>
  );

  return (<div>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
      {SUBS.map(([k, l]) => <button key={k} onClick={() => setSub(k)} style={{ ...btn, ...(sub === k ? btnP : {}) }}>{l}{k === 'crediario' ? ` (${pend('crediario').length})` : k === 'convenio' ? ` (${pend('convenio').length})` : ''}</button>)}
    </div>

    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
      {kpi('Total', R.total, '#334')}{kpi('Novos', R.novo, '#b45309')}{kpi('Em contato', R.contato, '#2563eb')}{kpi('Ficha enviada', R.ficha, '#15803d')}{kpi('Fechados', R.fechado, '#166534')}
    </div>

    {sub === 'captacao' && <>
      <div style={card}>
        <b style={{ fontSize: 13.5 }}>➕ Captar lead</b>
        <p style={{ fontSize: 12, color: '#777', margin: '2px 0 10px' }}>Capte rápido o contato e escolha o serviço (crediário, convênio…). Depois mande o link do portal pra pessoa preencher a ficha e anexar os documentos.</p>
        <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label><div style={{ fontSize: 12, fontWeight: 600, marginBottom: 3 }}>Serviço</div><select value={form.servico} onChange={e => setForm({ ...form, servico: e.target.value })} style={inp}><option value="crediario">Crediário</option><option value="convenio">Convênio</option><option value="outro">Outro</option></select></label>
          <label><div style={{ fontSize: 12, fontWeight: 600, marginBottom: 3 }}>Evento</div><input list="eventos-cap" value={form.evento} onChange={e => setForm({ ...form, evento: e.target.value })} placeholder="ex.: Feira Nov/26" style={{ ...inp, minWidth: 140 }} /><datalist id="eventos-cap">{eventos.map(ev => <option key={ev.evento} value={ev.evento} />)}</datalist></label>
          <label><div style={{ fontSize: 12, fontWeight: 600, marginBottom: 3 }}>Nome *</div><input value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} style={{ ...inp, minWidth: 160 }} /></label>
          <label><div style={{ fontSize: 12, fontWeight: 600, marginBottom: 3 }}>CPF</div><input value={form.cpf} onChange={e => setForm({ ...form, cpf: e.target.value })} inputMode="numeric" style={{ ...inp, width: 140 }} /></label>
          <label><div style={{ fontSize: 12, fontWeight: 600, marginBottom: 3 }}>Telefone</div><input value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} inputMode="tel" style={{ ...inp, width: 140 }} /></label>
          <label><div style={{ fontSize: 12, fontWeight: 600, marginBottom: 3 }}>E-mail</div><input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} style={{ ...inp, minWidth: 160 }} /></label>
          <button onClick={salvar} disabled={busy} style={btnP}>{busy ? '…' : '+ Adicionar'}</button>
        </div>
        {erro && <div style={{ fontSize: 12.5, color: '#c0392b', marginTop: 8 }}>⚠️ {erro}</div>}
      </div>

      <div style={card}>
        <b style={{ fontSize: 13.5 }}>🔗 Link de captação (sem login)</b>
        <p style={{ fontSize: 12, color: '#777', margin: '2px 0 10px' }}>Gere um link por evento pra equipe captar contatos no balcão <b>sem precisar logar</b> — é só abrir no celular/tablet. O <b>assunto</b> é o título que a pessoa vê na página (ex.: Crediário, Convênio, Vagas) — deixe vazio pra um texto genérico.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={evLink} onChange={e => setEvLink(e.target.value)} list="eventos-cap" placeholder="Nome do evento" style={{ ...inp, minWidth: 160 }} />
          <input value={assuntoLink} onChange={e => setAssuntoLink(e.target.value)} placeholder="Assunto (opcional) — ex.: Crediário" style={{ ...inp, minWidth: 200 }} />
          <button onClick={gerarLink} style={btnP}>Gerar link</button>
        </div>
        {links.length > 0 && <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>{links.map(l => (
          <div key={l.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', background: l.ativo ? '#f5f8f7' : '#f1f5f9', borderRadius: 8, padding: '7px 10px', opacity: l.ativo ? 1 : .6 }}>
            <b style={{ fontSize: 12.5 }}>{l.evento}</b>
            {l.assunto && <span style={{ fontSize: 10.5, background: '#eef2fb', color: '#2c5577', borderRadius: 6, padding: '1px 6px', fontWeight: 600 }}>{l.assunto}</span>}
            <span style={{ fontSize: 11, color: '#64748b' }}>{l.total} captado(s){l.ativo ? '' : ' · encerrado'}</span>
            <span style={{ fontSize: 11, color: '#94a3b8', flex: '1 1 150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{linkCaptar(l.token)}</span>
            {l.ativo && <button onClick={() => copiarLink(l.id, l.token)} style={{ ...btn, padding: '3px 8px', fontSize: 11 }}>{copLink === l.id ? '✓ copiado' : '🔗 copiar'}</button>}
            {l.ativo && <button onClick={() => encerrarLink(l.id)} style={{ ...btn, padding: '3px 8px', fontSize: 11, color: '#c0392b' }}>encerrar</button>}
          </div>))}</div>}
      </div>

      <div style={{ ...card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={fEvento} onChange={e => setFEvento(e.target.value)} style={inp}><option value="">Todos os eventos</option>{eventos.map(ev => <option key={ev.evento} value={ev.evento}>{ev.evento} ({ev.n})</option>)}</select>
        {[['', 'Todos'], ['novo', 'Novos'], ['contato', 'Em contato'], ['ficha', 'Ficha enviada'], ['fechado', 'Fechados']].map(([k, l]) => <button key={k} onClick={() => setFStatus(k)} style={{ ...btn, ...(fStatus === k ? btnP : {}) }}>{l}</button>)}
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔍 nome / CPF / telefone" style={{ ...inp, flex: '1 1 160px' }} />
        <button onClick={exportar} style={{ ...btn, marginLeft: 'auto' }}>⬇️ Exportar CSV</button>
      </div>
      {tabela(filtradosCapt, 'Nenhum lead ainda — capte no formulário acima.')}
      <p style={{ fontSize: 11.5, color: '#94a3b8' }}>💡 Cada lead tem um <b>link de portal</b> (🔗/🟢 wpp) pra pessoa preencher a ficha e anexar os documentos. Quando ela envia, aparece <b>✅ Ficha enviada</b> e você vê os dados e baixa os documentos aqui.</p>
    </>}

    {sub === 'crediario' && <>
      <p style={{ fontSize: 12.5, color: '#64748b', margin: '0 0 8px' }}>💳 Leads de <b>crediário</b> ainda em aberto (novo, em contato ou ficha enviada) — os que precisam ser trabalhados até fechar.</p>
      {tabela(pend('crediario'), 'Nenhum crediário pendente. 🎉')}
    </>}

    {sub === 'convenio' && <>
      <p style={{ fontSize: 12.5, color: '#64748b', margin: '0 0 8px' }}>🤝 Leads de <b>convênio</b> em aberto.</p>
      {tabela(pend('convenio'), 'Nenhum convênio pendente.')}
    </>}

    {det && <div onClick={() => setDet(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: 14 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, padding: 18, width: 'min(640px,96vw)', maxHeight: '86vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}><b style={{ fontSize: 15 }}>Ficha — {det.nome}</b><button onClick={() => setDet(null)} style={{ ...btn, marginLeft: 'auto', padding: '3px 9px' }}>✕</button></div>
        {det.fichaEm && <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 8 }}>Enviada em {dataBr(det.fichaEm)}</div>}
        {det.ficha ? <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12.5 }}>
          {[['Nome', det.ficha.nome], ['CPF', fmtCpfCrm(soDigCrm(det.ficha.cpf))], ['RG', det.ficha.rg], ['Nascimento', det.ficha.nascimento], ['Telefone', det.ficha.telefone], ['E-mail', det.ficha.email], ['Profissão', det.ficha.profissao], ['Renda', det.ficha.renda ? 'R$ ' + det.ficha.renda : ''], ['Endereço', [det.ficha.rua, det.ficha.numero, det.ficha.bairro, det.ficha.cidade, det.ficha.uf].filter(Boolean).join(', ')], ['CEP', det.ficha.cep]].filter(x => x[1]).map(([k, v]) => <div key={k}><span style={{ color: '#94a3b8' }}>{k}: </span><b>{v}</b></div>)}
        </div> : <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Ficha ainda não preenchida.</div>}
        {det.documentos && det.documentos.length > 0 && <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0E7C5A', marginBottom: 6 }}>Documentos ({det.documentos.length})</div>
          <div style={{ display: 'grid', gap: 6 }}>{det.documentos.map(doc => <div key={doc.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f5f8f7', borderRadius: 8, padding: '7px 10px' }}>
            <span>{(doc.mime || '').startsWith('image') ? '🖼️' : '📄'}</span><div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12, fontWeight: 600 }}>{doc.tipo || 'Documento'}</div><div style={{ fontSize: 10.5, color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.nome}</div></div>
            <button onClick={() => baixarDoc(det.id, doc.id, doc.nome)} style={{ ...btn, padding: '3px 9px', fontSize: 11 }}>⬇️ baixar</button>
          </div>)}</div>
        </div>}
      </div>
    </div>}
  </div>);
}

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import MeuSetorArea from './MeuSetorArea';
import MinhaAreaLateral from '../components/MinhaAreaLateral';
import { useOrdenavel, ThOrd } from '../components/Ordenavel';
import { MarcaForma, SOBE } from '../components/graficoAcessivel';
const COR_VENDA = SOBE, COR_CMV = '#E69F00'; // paleta segura p/ daltônico (azul × laranja)

const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl0 = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const num = v => (Number(v) || 0).toLocaleString('pt-BR');
// data/hora do último snapshot no formato BR (DD/MM HH:MM). atualizado_em = 'YYYY-MM-DD HH:MM:SS'.
const qdoBR = s => { s = String(s || ''); return s.length >= 16 ? `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}` : s; };
const GESTAO = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Controladoria', 'Financeiro'];
const cmvCor = c => c == null ? '#94a3b8' : c <= 50 ? '#15803d' : c <= 68 ? '#B7791F' : '#C0392B';

const c = {
  card: { background: '#fff', border: '1px solid #eef1f4', borderRadius: 14, padding: 16, marginBottom: 12, boxShadow: '0 1px 2px rgba(16,40,45,.04)' },
  inp: { border: '1px solid #e3e8ea', borderRadius: 8, padding: '7px 9px', fontSize: 13 },
  fld: { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5, color: '#64748b', fontWeight: 600 },
  th: { padding: '9px 10px', textAlign: 'left', color: '#64748b', fontSize: 12, fontWeight: 700 },
  td: { padding: '9px 10px', fontSize: 12.5 },
  tab: { padding: '8px 14px', borderRadius: 9, border: '1px solid #e3e8ea', background: '#f3f7f6', color: '#334', fontSize: 13, fontWeight: 700, cursor: 'pointer' },
  tabOn: { background: 'linear-gradient(95deg,#0E7C5A,#0b6e59)', color: '#fff', borderColor: 'transparent' },
};
const ABAS = [['geral', '📊 Visão geral'], ['horario', '⏰ Por horário'], ['vendedores', '🧑‍💼 Vendedores'], ['comparativo', '📈 Comparativo']];

function Stat({ label, valor, sub, cor }) {
  return <div style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 12px', minWidth: 120 }}>
    <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 18, fontWeight: 800, color: cor || '#1f2937' }}>{valor}</div>
    {sub && <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{sub}</div>}
  </div>;
}

// Explicação de cada indicador do Faturamento (padrão Meu Setor) — clica no indicador e abre o detalhe.
const EXPLICA = {
  venda: { nome: 'Venda', significa: 'Receita bruta das vendas finalizadas no período (todas as formas de pagamento).', medido: 'Soma do valor total dos cupons fechados no período/loja.', calculado: 'Σ valortotal das vendas com status Fechada (ERP), no filtro de período e loja.', acesso: 'ERP (venda). Confira em Faturamento → Visão geral e no cupom do PDV.', mercado: 'É o topo do funil; tudo (margem, despesa, resultado) se mede como % dela.' },
  cmv: { nome: 'CMV (%)', significa: 'Quanto do que se vende é custo da mercadoria. Quanto menor, mais sobra.', medido: 'Custo da mercadoria vendida sobre a venda, no período.', calculado: 'CMV% = custo da mercadoria vendida ÷ venda × 100 (ERP).', acesso: 'ERP. Faturamento → Visão geral e aba CMV por grupo.', mercado: 'Farma independente ~68–72%; redes eficientes 62–66%. Meta = ficar no teto (≤).' },
  margem: { nome: 'Margem (%)', significa: 'O que sobra da venda depois do custo da mercadoria (antes das despesas).', medido: 'Complemento do CMV: 100 − CMV%.', calculado: 'Margem% = 100 − CMV% ; em R$ = venda − custo.', acesso: 'ERP (derivado do CMV). Faturamento → Visão geral.', mercado: 'Margem bruta saudável sustenta despesa + lucro; vigie junto do CMV.' },
  ticket: { nome: 'Ticket médio', significa: 'Quanto, em média, cada cupom (cliente) leva. Mede a venda casada / upsell.', medido: 'Venda ÷ número de cupons do período.', calculado: 'Ticket = venda ÷ cupons.', acesso: 'ERP. Faturamento → Visão geral e por vendedor.', mercado: 'Subir ticket é mais barato que trazer cliente novo; foco em cross-sell.' },
  unidades: { nome: 'Unidades', significa: 'Quantos itens foram vendidos no período (volume).', medido: 'Soma das quantidades dos itens de venda.', calculado: 'Σ quantidade dos itens de venda (status Fechada).', acesso: 'ERP (itemvenda). Faturamento → Visão geral.', mercado: 'Volume × ticket × margem = resultado; ler junto, não isolado.' },
  cupons: { nome: 'Cupons', significa: 'Número de vendas/atendimentos concluídos (fluxo de clientes).', medido: 'Contagem de cupons fechados no período.', calculado: 'count(*) das vendas com status Fechada.', acesso: 'ERP (venda). Faturamento → Visão geral.', mercado: 'Base do ticket e da conversão; queda de fluxo acende alerta.' },
  clientes: { nome: 'Clientes', significa: 'Quantos clientes distintos compraram no período.', medido: 'Clientes únicos identificados nas vendas.', calculado: 'Contagem distinta de cliente (pessoaid) nas vendas do período.', acesso: 'ERP (venda.pessoaid). Faturamento → Visão geral.', mercado: 'Base da recompra e do CRM (Trivio); sem identificar, não há relacionamento.' },
  identificacao: { nome: 'Identificação (%)', significa: 'Quantos cupons saíram com o cliente identificado (CPF/cadastro).', medido: '% das vendas com cliente vinculado.', calculado: 'Vendas com pessoaid ÷ total de vendas × 100.', acesso: 'ERP (venda.pessoaid) / Trivio. Faturamento → Visão geral.', mercado: 'Identificar é o que permite CRM, recompra e campanha; alvo alto (Trivio ~70%).' },
  entrega: { nome: 'Entrega (delivery)', significa: 'Venda e cupons vindos do canal de entrega (delivery).', medido: 'Venda e nº de cupons marcados como entrega no período.', calculado: 'Σ valortotal e count dos cupons do canal entrega (ERP).', acesso: 'ERP. Faturamento Online e módulo de Entregas.', mercado: 'Canal em crescimento; mede alcance além da porta da loja.' },
};
function ExplicaModal({ ek, onClose }) {
  const e = EXPLICA[ek]; if (!e) return null;
  const Bloco = ({ t, children }) => children ? <div style={{ marginBottom: 10 }}><div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: .3, marginBottom: 2 }}>{t}</div><div style={{ fontSize: 13, color: '#334', lineHeight: 1.45 }}>{children}</div></div> : null;
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(16,40,45,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 80, padding: 16 }}>
      <div onClick={ev => ev.stopPropagation()} style={{ background: '#fff', borderRadius: 16, padding: 22, maxWidth: 540, width: '100%', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.3)' }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: '#1c2a2e', marginBottom: 2 }}>{e.nome}</div>
        <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>⚙️ automático do sistema (ERP)</div>
        <Bloco t="O que significa">{e.significa}</Bloco>
        <Bloco t="Como é medido">{e.medido}</Bloco>
        <Bloco t="Como é calculado">{e.calculado}</Bloco>
        <Bloco t="Onde acessar / de onde vem">{e.acesso}</Bloco>
        <Bloco t="Referência de mercado">{e.mercado}</Bloco>
        <div style={{ textAlign: 'right', marginTop: 6 }}><button onClick={onClose} style={{ background: '#0E7C5A', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontWeight: 700, cursor: 'pointer' }}>Fechar</button></div>
      </div>
    </div>
  );
}

export function FaturamentoOnline() { return <Faturamento canal="entrega" />; }
export default function Faturamento({ canal = 'todos', embutido = false } = {}) {
  const { API, usuario } = useAuth();
  const online = canal === 'entrega';
  const gestao = GESTAO.includes(usuario?.funcao);
  const gerencia = ['Gerente', 'Subgerente'].includes(usuario?.funcao) || !!usuario?.lideranca;
  const travadoNaLoja = !gestao && !!usuario?.loja_id; // gerente/loja: preso na própria loja (sem "Rede")
  const [lojas, setLojas] = useState([]);
  const [loja, setLoja] = useState(() => (travadoNaLoja ? (usuario?.loja_id || '') : ''));
  const [periodo, setPeriodo] = useState('30'); // 'hoje' | 7|15|30|60|90 | 'custom'
  const [ini, setIni] = useState(''); const [fim, setFim] = useState('');
  const [d, setD] = useState(null);
  const [carreg, setCarreg] = useState(false);
  const [erroErp, setErroErp] = useState(''); // msg técnica do ERP (502) — mostrada só p/ gestão
  const [aba, setAba] = useState('geral');
  const ymdLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const _ag = new Date(); const hojeStr = ymdLocal(_ag);
  const ontemStr = ymdLocal(new Date(_ag.getFullYear(), _ag.getMonth(), _ag.getDate() - 1));
  const semanaStr = ymdLocal(new Date(_ag.getFullYear(), _ag.getMonth(), _ag.getDate() - ((_ag.getDay() + 6) % 7)));
  const mesAtual = { ini: ymdLocal(new Date(_ag.getFullYear(), _ag.getMonth(), 1)), fim: hojeStr };
  const mesPassado = { ini: ymdLocal(new Date(_ag.getFullYear(), _ag.getMonth() - 1, 1)), fim: ymdLocal(new Date(_ag.getFullYear(), _ag.getMonth(), 0)) };
  useEffect(() => { API.get('/faturamento/lojas').then(r => setLojas(r.data.lojas || [])).catch(() => {}); }, [API]);
  const periodoParams = periodo === 'hoje' ? { ini: hojeStr, fim: hojeStr }
    : periodo === 'ontem' ? { ini: ontemStr, fim: ontemStr } : periodo === 'semana' ? { ini: semanaStr, fim: hojeStr }
    : periodo === 'mes_atual' ? mesAtual : periodo === 'mes_passado' ? mesPassado
      : periodo === 'custom' ? (ini && fim ? { ini, fim } : null) : { dias: Number(periodo) };
  const diasEff = periodoParams && periodoParams.ini && periodoParams.fim
    ? Math.max(1, Math.round((new Date(periodoParams.fim) - new Date(periodoParams.ini)) / 86400000) + 1)
    : (periodoParams && periodoParams.dias) || 30;
  const carregar = useCallback(() => {
    if (!periodoParams) return;
    setCarreg(true);
    API.get('/faturamento', { params: { loja, canal, ...periodoParams } }).then(r => { setD(r.data); setErroErp(''); }).catch(e => { setD(null); setErroErp(e?.response?.data?.erro || e?.message || ''); }).finally(() => setCarreg(false));
  }, [API, loja, canal, periodo, ini, fim]); // eslint-disable-line
  useEffect(() => { carregar(); }, [carregar]);
  const escopo = loja ? (lojas.find(l => l.id === loja)?.nome || 'loja') : 'Rede (todas as lojas)';

  return (
    <div style={{ padding: embutido ? 0 : '18px 20px' }}>
      {!embutido && <Banner emoji={online ? '🛒' : '📊'} titulo={online ? 'Online' : 'Faturamento'} cor="verde" sub={online ? 'As mesmas informações do Faturamento, mas apenas do que foi faturado por ENTREGA (vendas online) — por loja, vendedor e grupo/classificação, com metas próprias.' : 'Venda, CMV, unidades, clientes e ticket por loja, vendedor e grupo/classificação — do espelho do ERP. Inclui a projeção do mês (mesma base do orçamento de Compras).'} />}
      <div style={{ ...c.card, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={c.fld}>Loja<select value={loja} onChange={e => setLoja(e.target.value)} disabled={travadoNaLoja} style={{ ...c.inp, minWidth: 190, ...(travadoNaLoja ? { background: '#f1f5f9', cursor: 'not-allowed' } : {}) }}>
          {!travadoNaLoja && <option value="">Rede (todas)</option>}
          {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
        </select></label>
        {/* Período livre é só p/ as abas de ANÁLISE. No Acompanhamento de meta e nas Campanhas a base é
            o mês/dia da competência (não período livre) — por isso some aqui. (Joe 2026-12-10) */}
        {aba !== 'equipe' && aba !== 'campanhas' && aba !== 'identif' && aba !== 'pbm' && <>
          <label style={c.fld}>Período<select value={periodo} onChange={e => setPeriodo(e.target.value)} style={c.inp}>
            <option value="hoje">Hoje</option>
            <option value="ontem">Ontem</option>
            <option value="semana">Esta semana</option>
            <option value="mes_atual">Mês atual</option>
            <option value="mes_passado">Mês passado</option>
            {[7, 15, 30, 60, 90].map(n => <option key={n} value={String(n)}>últimos {n} dias</option>)}
            <option value="custom">Datas específicas…</option>
          </select></label>
          {periodo === 'custom' && <label style={c.fld}>De–Até<span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <input type="date" value={ini} onChange={e => setIni(e.target.value)} style={{ ...c.inp, padding: '5px 7px' }} />–
            <input type="date" value={fim} onChange={e => setFim(e.target.value)} style={{ ...c.inp, padding: '5px 7px' }} />
          </span></label>}
          <button onClick={carregar} style={{ ...c.inp, cursor: 'pointer', fontWeight: 700 }}>🔄 Atualizar</button>
        </>}
        <div style={{ marginLeft: 'auto', fontSize: 12, color: '#64748b', alignSelf: 'center' }}>{escopo}</div>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {[...ABAS,
          ...(gestao ? [['equipe', '🎯 Acompanhamento'], ['campanhas', '🏆 Campanhas']] : gerencia ? [['equipe', '🎯 Acompanhamento'], ['campanhas', '🏆 Campanhas']] : []),
          ...((gestao || gerencia) ? [['identif', '📍 Identificação'], ['pbm', '💊 PBM']] : []),
          ...(online ? [['meu-setor', '🎯 Meu Setor']] : []),
        ].map(([k, l]) => <button key={k} onClick={() => setAba(k)} style={{ ...c.tab, ...(aba === k ? c.tabOn : {}) }}>{l}</button>)}
      </div>

      {aba === 'meu-setor' && <MeuSetorArea area="online" embutido />}
      {aba === 'equipe' && <AcompanhaEquipe API={API} usuario={usuario} loja={loja} canal={canal} ini={periodoParams?.ini || ''} fim={periodoParams?.fim || ''} escopo={escopo} gestao={gestao} />}
      {aba === 'campanhas' && <CampanhasSupervisor API={API} loja={loja} />}
      {aba === 'identif' && <IdentificacaoView API={API} usuario={usuario} loja={loja} gestao={gestao} escopo={escopo} />}
      {aba === 'pbm' && <PbmFora API={API} loja={loja} usuario={usuario} abaPropria />}

      {carreg && !d && aba !== 'equipe' && aba !== 'campanhas' && aba !== 'identif' && aba !== 'pbm' && <div style={c.card}>⏳ Carregando o espelho do ERP…</div>}
      {d && d.erp === false && aba !== 'equipe' && aba !== 'campanhas' && aba !== 'identif' && aba !== 'pbm' && <div style={c.card}>⚠️ ERP indisponível no momento.</div>}
      {d && d.erro && aba !== 'equipe' && aba !== 'campanhas' && aba !== 'identif' && aba !== 'pbm' && <div style={c.card}>⚠️ {d.erro}</div>}
      {!carreg && !d && aba !== 'equipe' && aba !== 'campanhas' && aba !== 'identif' && aba !== 'pbm' && <div style={{ ...c.card, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa' }}>📡 <b>Sem conexão com o ERP no momento.</b> Ainda não há dados salvos deste filtro para mostrar aqui. Assim que o ERP conectar uma vez, os números ficam guardados e passam a aparecer nesta tela mesmo quando a conexão cair — bastando o aviso de <i>“dados até o horário X”</i>. Tente <b>🔄 Atualizar</b> em instantes.
        {gestao && erroErp && <div style={{ marginTop: 8, fontSize: 12, color: '#7c2d12', background: '#fffbeb', border: '1px solid #fed7aa', borderRadius: 6, padding: '6px 9px', fontFamily: 'ui-monospace, monospace', wordBreak: 'break-word' }}>🔧 Detalhe técnico (só gestão): {erroErp}</div>}</div>}

      {d && d.cache && d.cache.stale && aba !== 'equipe' && aba !== 'campanhas' && aba !== 'identif' && aba !== 'pbm' && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 10, padding: '8px 12px', marginBottom: 12, fontSize: 12.5, fontWeight: 600 }}>📴 ERP fora agora — a tela mostra os <b>últimos dados salvos</b>{d.cache.atualizado_em ? ` (até ${qdoBR(d.cache.atualizado_em)})` : ''}. Quando o ERP voltar, clique em <b>🔄 Atualizar</b>.</div>}

      {/* Card fixo dos pilares do gerente (análise dos indicadores) — só no Faturamento (não Online), p/ gerência. (Joe 2026-12-11) */}
      {aba === 'geral' && !online && (gerencia || gestao) && <PilaresGerenteCard API={API} loja={loja} />}

      {d && d.erp && !d.erro && <>
        {aba === 'geral' && <VisaoGeral d={d} online={online} API={API} loja={loja} dias={diasEff} ini={periodoParams?.ini || ''} fim={periodoParams?.fim || ''} canal={canal} />}
        {aba === 'horario' && <PorHorario API={API} loja={loja} online={online} ini={periodoParams?.ini || ''} fim={periodoParams?.fim || ''} />}
        {aba === 'vendedores' && <Vendedores API={API} d={d} loja={loja} dias={diasEff} canal={canal} gestao={gestao} />}
        {aba === 'comparativo' && <Comparativo API={API} loja={loja} canal={canal} />}
      </>}
      {online && <MinhaAreaLateral area="online" titulo="Minha área" />}
    </div>
  );
}

const minLbl = m => m == null ? '—' : (m >= 60 ? Math.floor(m / 60) + 'h' + String(Math.round(m % 60)).padStart(2, '0') : m + ' min');
// Avaliações CSAT ≤ 3 (nota 3 ou menos) que precisam de justificativa do responsável. "Minha área" = só as do colab logado.
function AvaliacoesBaixas({ API, loja, ini, fim }) {
  const [minhas, setMinhas] = useState(false);
  const [d, setD] = useState(null); const [rasc, setRasc] = useState({});
  const carregar = useCallback(() => { API.get('/faturamento/avaliacoes-baixas', { params: { minhas: minhas ? 1 : undefined, loja, ini: ini || undefined, fim: fim || undefined } }).then(r => setD(r.data)).catch(() => setD(null)); }, [API, minhas, loja, ini, fim]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvar = (ans) => { const t = (rasc[ans] || '').trim(); if (!t) return; API.post('/faturamento/avaliacao-justificar', { answer_id: ans, justificativa: t }).then(() => { setRasc(m => ({ ...m, [ans]: '' })); carregar(); }).catch(() => {}); };
  const it = d?.itens || [];
  const dBR2 = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—';
  return (
    <div style={c.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>⭐ Avaliações nota 3 ou menos <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— precisam de justificativa do responsável</span></div>
        {d && <span style={{ fontSize: 12, color: d.pendentes ? '#C0392B' : '#15803d', fontWeight: 700 }}>{d.pendentes} sem justificar</span>}
        <label style={{ marginLeft: 'auto', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={minhas} onChange={e => setMinhas(e.target.checked)} /> 👤 Minha área (só as minhas)
        </label>
      </div>
      {it.length === 0 ? <div style={{ fontSize: 13, color: '#15803d' }}>✅ Nenhuma avaliação nota 3 ou menos {minhas ? 'sua ' : ''}no período.</div> :
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ textAlign: 'left', color: '#7a8a8c', borderBottom: '2px solid #eef1f4' }}>{['Data', 'Nota', 'Vendedor', 'Pedido', 'Justificativa'].map(h => <th key={h} style={{ padding: '7px 8px' }}>{h}</th>)}</tr></thead>
          <tbody>{it.map(r => <tr key={r.answer_id} style={{ borderTop: '1px solid #f1f3f5' }}>
            <td style={{ padding: '7px 8px', whiteSpace: 'nowrap' }}>{dBR2(r.respondido_em)}</td>
            <td style={{ padding: '7px 8px' }}><span style={{ background: '#fdecea', color: '#C0392B', borderRadius: 6, padding: '1px 8px', fontWeight: 800 }}>{r.nota}</span></td>
            <td style={{ padding: '7px 8px', fontWeight: 600 }}>{r.vendedor_nome || '—'}</td>
            <td style={{ padding: '7px 8px', color: '#666' }}>{r.order_id || '—'}</td>
            <td style={{ padding: '7px 8px', minWidth: 260 }}>{r.justificativa ?
              <div><div>{r.justificativa}</div><div style={{ fontSize: 10, color: '#94a3b8' }}>por {r.justificado_por || '—'} · {dBR2(r.justificado_em)}</div></div> :
              <div style={{ display: 'flex', gap: 6 }}><input value={rasc[r.answer_id] || ''} onChange={e => setRasc(m => ({ ...m, [r.answer_id]: e.target.value }))} placeholder="justifique…" style={{ flex: 1, border: '1px solid #ddd', borderRadius: 7, padding: '5px 8px', fontSize: 12 }} />
                <button onClick={() => salvar(r.answer_id)} style={{ background: '#0d6b5e', color: '#fff', border: 'none', borderRadius: 7, padding: '4px 10px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>Salvar</button></div>}</td>
          </tr>)}</tbody>
        </table></div>}
    </div>
  );
}

// ⏰ Faturamento e cupons por horário do dia (+ entregadores quando é a tela Online).
const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function PorHorario({ API, loja, online, ini, fim }) {
  const [d, setD] = useState(null);
  const [ent, setEnt] = useState(null);
  const [topDias, setTopDias] = useState(null);
  const [metr, setMetr] = useState('total'); // total | cupons
  useEffect(() => { setD(null); API.get('/faturamento/por-horario', { params: { loja: loja || undefined, ini: ini || undefined, fim: fim || undefined } }).then(r => setD(r.data)).catch(() => setD({ horas: [] })); }, [API, loja, ini, fim]);
  useEffect(() => { API.get('/faturamento/top-dias', { params: { loja: loja || undefined } }).then(r => setTopDias(r.data.dias || [])).catch(() => setTopDias([])); }, [API, loja]);
  useEffect(() => { if (!online) { setEnt(null); return; } API.get('/entrega/entregadores', { params: { loja: loja || undefined, ini: ini || undefined, fim: fim || undefined } }).then(r => setEnt(r.data.entregadores || [])).catch(() => setEnt([])); }, [API, loja, ini, fim, online]);
  const horas = (d?.horas || []);
  const ativos = horas.filter(h => h.cupons > 0 || h.total > 0);
  const maxV = Math.max(1, ...horas.map(h => metr === 'total' ? h.total : h.cupons));
  const totV = ativos.reduce((a, h) => a + (metr === 'total' ? h.total : h.cupons), 0);
  const pico = ativos.reduce((m, h) => (metr === 'total' ? h.total : h.cupons) > (metr === 'total' ? m.total : m.cupons) ? h : m, { total: 0, cupons: 0, h: null });
  const fmt = v => metr === 'total' ? brl0(v) : (v || 0).toLocaleString('pt-BR');
  const maxEnt = Math.max(1, ...((ent || []).map(e => e.finalizadas ?? e.entregas ?? 0)));
  return (
    <div>
      <div style={{ ...c.card, marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>⏰ {online ? 'Vendas' : 'Faturamento'} por horário</span>
          <div style={{ display: 'flex', gap: 2 }}>{[['total', 'R$'], ['cupons', 'Cupons']].map(([v, l]) => <button key={v} onClick={() => setMetr(v)} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 7, border: '1px solid ' + (metr === v ? '#0E7C5A' : '#ddd'), background: metr === v ? '#0E7C5A' : '#fff', color: metr === v ? '#fff' : '#555', cursor: 'pointer' }}>{l}</button>)}</div>
          {pico.h != null && <span style={{ fontSize: 12, color: '#64748b', marginLeft: 'auto' }}>Pico: <b>{String(pico.h).padStart(2, '0')}h</b> ({fmt(metr === 'total' ? pico.total : pico.cupons)})</span>}
        </div>
        {!d ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Carregando…</div> : !ativos.length ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Sem vendas no período.</div> :
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 220, overflowX: 'auto', paddingTop: 18 }}>
            {horas.map(h => { const v = metr === 'total' ? h.total : h.cupons; const pct = v / maxV * 100; const ev = v > 0; return (
              <div key={h.h} style={{ flex: '1 0 30px', display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }} title={`${String(h.h).padStart(2, '0')}h — ${brl0(h.total)} · ${h.cupons} cupons`}>
                <span style={{ fontSize: 9, color: '#64748b', marginBottom: 2, whiteSpace: 'nowrap' }}>{ev && pct > 14 ? (metr === 'total' ? (h.total >= 1000 ? Math.round(h.total / 1000) + 'k' : h.total) : h.cupons) : ''}</span>
                <div style={{ width: '78%', height: Math.max(pct, ev ? 2 : 0) + '%', background: pico.h === h.h ? '#0E7C5A' : '#7FB7A3', borderRadius: '4px 4px 0 0' }} />
                <span style={{ fontSize: 9, color: '#94a3b8', marginTop: 3 }}>{String(h.h).padStart(2, '0')}</span>
              </div>
            ); })}
          </div>}
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>Total no período: <b>{fmt(totV)}</b> · barra verde = horário de pico. Passe o mouse para R$ e cupons de cada hora.</div>
      </div>
      <div style={{ ...c.card, marginBottom: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 10 }}>🏆 Dias com mais venda no ano</div>
        {topDias === null ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Carregando…</div> : !topDias.length ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Sem dados.</div> :
          (() => { const mx = Math.max(1, ...topDias.map(x => x.total)); return topDias.map((x, i) => { const w = x.total / mx * 100; const dt = x.dia.split('-').reverse().join('/'); return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }} title={`${dt} (${DOW[x.dow]}) — ${brl0(x.total)} · ${x.cupons} cupons`}>
              <span style={{ width: 20, fontSize: 11, color: '#94a3b8', textAlign: 'right' }}>{i + 1}º</span>
              <span style={{ width: 120, fontSize: 12, color: '#444', whiteSpace: 'nowrap' }}>{dt} <span style={{ color: '#94a3b8' }}>{DOW[x.dow]}</span></span>
              <div style={{ flex: 1, background: '#f1f5f9', borderRadius: 6, height: 20, position: 'relative', minWidth: 120 }}>
                <div style={{ width: Math.max(w, 1) + '%', height: '100%', background: i === 0 ? '#0E7C5A' : '#7FB7A3', borderRadius: 6 }} />
                <span style={{ position: 'absolute', left: 8, top: 2, fontSize: 11, fontWeight: 700, color: w > 35 ? '#fff' : '#333' }}>{brl0(x.total)}</span>
              </div>
            </div>
          ); }); })()}
      </div>
      {online && <div style={{ ...c.card }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 10 }}>🛵 Entregas por entregador</div>
        {ent === null ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Carregando…</div> : !ent.length ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Sem entregas no período.</div> :
          [...ent].sort((a, b) => (b.finalizadas ?? b.entregas ?? 0) - (a.finalizadas ?? a.entregas ?? 0)).slice(0, 20).map((e, i) => { const n = e.finalizadas ?? e.entregas ?? 0; const w = n / maxEnt * 100; return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }} title={`${e.entregador}: ${n} entregas${e.tempoMedio ? ' · ' + e.tempoMedio + 'min' : ''}`}>
              <span style={{ width: 20, fontSize: 11, color: '#94a3b8', textAlign: 'right' }}>{i + 1}º</span>
              <span style={{ width: 180, fontSize: 12, color: '#444', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.entregador}</span>
              <div style={{ flex: 1, background: '#f1f5f9', borderRadius: 6, height: 20, position: 'relative', minWidth: 120 }}>
                <div style={{ width: Math.max(w, 1) + '%', height: '100%', background: '#6D4AA8', borderRadius: 6 }} />
                <span style={{ position: 'absolute', left: 8, top: 2, fontSize: 11, fontWeight: 700, color: w > 30 ? '#fff' : '#333' }}>{n}{e.tempoMedio ? ` · ${e.tempoMedio}min` : ''}</span>
              </div>
            </div>
          ); })}
      </div>}
    </div>
  );
}

// Card fixo dos pilares do gerente no topo do Faturamento — mostra a nota de cada pilar e, ao clicar,
// os indicadores que o compõem com a nota de cada um (mesma fonte do Painel do Gerente). (Joe 2026-12-11)
function PilaresGerenteCard({ API, loja }) {
  const [d, setD] = useState(null);
  const [aberto, setAberto] = useState(null);
  useEffect(() => {
    let vivo = true;
    API.get('/painel/gerente', { params: loja ? { loja_id: loja } : {} })
      .then(r => { if (vivo) setD(r.data); }).catch(() => { if (vivo) setD(false); });
    return () => { vivo = false; };
  }, [API, loja]);
  if (!d || !d.pilares || !d.pilares.length) return null;
  const corNota = n => n == null ? '#94a3b8' : n >= 90 ? '#16a34a' : n >= 70 ? '#ca8a04' : '#dc2626';
  return (
    <div style={{ ...c.card, marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <div><b style={{ fontSize: 13 }}>🏅 Meus pilares</b> <span style={{ fontSize: 11.5, color: '#777' }}>· {d.loja || 'sua loja'} · {String(d.mes).padStart(2, '0')}/{d.ano} — clique num pilar pra ver os indicadores que o compõem</span></div>
        <div style={{ fontSize: 12, color: '#475569' }}>Nota geral <b style={{ fontSize: 18, color: corNota(d.nota_geral || 0) }}>{d.nota_geral || 0}</b>{d.premio_pct != null ? <span style={{ marginLeft: 8, color: '#16a34a', fontWeight: 700 }}>prêmio {d.premio_pct}%</span> : null}</div>
      </div>
      {d.indicadores_abaixo > 0 && <div style={{ fontSize: 11.5, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 6, padding: '5px 9px', marginBottom: 8 }}>⚠️ {d.indicadores_abaixo} indicador(es) abaixo do mínimo.</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {d.pilares.map(p => {
          const sel = aberto === p.id;
          return (
            <div key={p.id} onClick={() => setAberto(sel ? null : p.id)} style={{ border: '1px solid #eef1f4', borderTop: `3px solid ${p.cor || '#185FA5'}`, borderRadius: 8, padding: '8px 10px', cursor: 'pointer', background: sel ? '#f8fafc' : '#fff', gridColumn: sel ? '1 / -1' : 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{p.nome}</span>
                <span style={{ fontSize: 16, fontWeight: 800, color: corNota(p.nota) }}>{p.nota != null ? p.nota : '—'}</span>
              </div>
              <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 2 }}>{(p.indicadores || []).length} indicador(es){p.sem_dado > 0 ? ` · ${p.sem_dado} estimado(s)` : ''} · {sel ? '▲ fechar' : '▾ ver'}</div>
              {sel && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }} onClick={e => e.stopPropagation()}>
                  {(p.indicadores || []).length ? p.indicadores.map((i, k) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 8px', borderRadius: 6, background: i.ok === false ? '#fef2f2' : '#f8fafc' }}>
                      <span>{i.ok === false ? '⚠️ ' : ''}{i.nome}{i.fonte === 'estimado' ? <span style={{ color: '#94a3b8', fontSize: 10.5 }}> (estimado)</span> : ''}</span>
                      <b style={{ color: corNota(i.nota) }}>{i.nota != null ? i.nota : '—'}</b>
                    </div>
                  )) : <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Sem indicadores cadastrados neste pilar.</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VisaoGeral({ d, online, API, loja, dias, ini, fim, canal }) {
  const [exp, setExp] = useState(null);
  const [expInd, setExpInd] = useState(null); // indicador do hero p/ modal de explicação
  const [cestasView, setCestasView] = useState('motivo');
  const [atend, setAtend] = useState(null); const [metaT, setMetaT] = useState({}); const [vendas, setVendas] = useState(null);
  const [filipeta, setFilipeta] = useState(null); // conversão da filipeta (Trivio), por loja/rede — Joe 2026-12-05
  useEffect(() => {
    if (!API) return;
    API.get('/faturamento/filipeta', { params: { loja: loja || undefined, fim: fim || undefined } })
      .then(r => setFilipeta(r.data && r.data.erp !== false ? r.data : null)).catch(() => setFilipeta(null));
  }, [API, loja, fim]);
  // Metas (venda/ticket/cmv/unidades/identificação + tempos) — valem pro Faturamento e pro Online.
  useEffect(() => {
    if (!API) return;
    // No topo só VENDA + SUPER têm meta (faturamento_meta). CMV/ticket/unidades/identificação NÃO são
    // metas de faturamento — viraram INDICADORES (cadastro em Premiações › Indicadores), por isso aqui
    // mostram só o valor, sem linha de meta (Joe 2026-12-05). Tempos são do Online.
    API.get('/faturamento/metas', { params: { canal, escopo: loja ? 'loja' : 'rede', alvo: loja || '' } }).then(r => { const its = r.data.itens || []; const comp = new Date().toISOString().slice(0, 7); const f = ind => { const e = its.find(x => x.competencia === comp && x.indicador === ind) || its.find(x => x.competencia === '' && x.indicador === ind); return e ? Number(e.meta) : null; }; setMetaT({ resp: f('tempo_resposta'), at: f('tempo_atendimento'), venda: f('venda'), venda_super: f('venda_super') }); }).catch(() => {});
  }, [API, loja, canal]);
  useEffect(() => {
    if (!online || !API) return;
    API.get('/faturamento/atendimento-online', { params: { loja, dias, ini: ini || undefined, fim: fim || undefined } }).then(r => setAtend(r.data)).catch(() => {});
    API.get('/faturamento/vendas-online', { params: { dias, ini: ini || undefined, fim: fim || undefined } }).then(r => setVendas(r.data)).catch(() => setVendas(null));
  }, [API, online, loja, dias, ini, fim]);
  const t = d.totais, p = d.projecao;
  const tempoCard = (label, min, meta) => { const ok = meta != null && min != null && min <= meta; const bad = meta != null && min != null && min > meta; return <div style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 14px', minWidth: 150 }}>
    <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 800, color: bad ? '#C0392B' : ok ? '#15803d' : '#1f2937' }}>{minLbl(min)}</div>
    {meta != null && <div style={{ fontSize: 10.5, color: ok ? '#15803d' : '#C0392B' }}>meta ≤ {minLbl(meta)} {ok ? '✓' : '▲'}</div>}
  </div>; };
  // Meta junto do indicador (no hero): linha "meta ≥/≤ X ✓/▲". `maior`=true quando maior é melhor.
  const okMeta = (real, meta, maior) => (meta == null || real == null) ? null : (maior ? real >= meta : real <= meta);
  const mLine = (meta, real, fmt, maior = true) => meta == null ? null : (
    <div style={{ fontSize: 10, marginTop: 1, color: okMeta(real, meta, maior) ? '#bff0de' : '#ffd6cf' }}>meta {maior ? '≥' : '≤'} {fmt(meta)} {okMeta(real, meta, maior) ? '✓' : '▲'}</div>
  );
  return (
    <div>
      <div style={{ ...c.card, background: 'linear-gradient(135deg,#0E7C5A,#0b6e59)', color: '#fff' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <div onClick={() => setExpInd('venda')} style={{ cursor: 'pointer' }} title="Ver explicação">
            <div style={{ fontSize: 12, opacity: .85 }}>Venda no período ({d.dias} dias) <span style={{ opacity: .6, fontSize: 10 }}>ⓘ</span></div>
            <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1 }}>{brl(t.venda)}</div>
            {mLine(metaT.venda, t.venda, brl0, true)}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12, opacity: .85 }}>Projeção do mês (run-rate)</div>
            <div style={{ fontSize: 24, fontWeight: 800 }}>{brl0(p.projecaoMes)}</div>
            <div style={{ fontSize: 10.5, opacity: .8 }}>{brl0(p.vendaMes)} em {p.dia}/{p.diasMes} dias · base do orçamento de Compras</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 12, fontSize: 13 }}>
          {(() => { const clk = ek => ({ onClick: () => setExpInd(ek), style: { cursor: 'pointer' }, title: 'Ver explicação' }); const i = <span style={{ opacity: .6, fontSize: 9, marginLeft: 3 }}>ⓘ</span>; return <>
          <div {...clk('cmv')}><b style={{ fontSize: 18 }}>{t.cmv != null ? t.cmv + '%' : '—'}</b><div style={{ opacity: .8, fontSize: 11 }}>CMV{i}</div></div>
          <div {...clk('margem')}><b style={{ fontSize: 18 }}>{t.cmv != null ? (Math.round((100 - t.cmv) * 10) / 10) + '%' : '—'}</b><div style={{ opacity: .8, fontSize: 11 }}>margem{i} · {brl0(t.venda - t.custo)}</div></div>
          <div {...clk('ticket')}><b style={{ fontSize: 18 }}>{brl(t.ticket)}</b><div style={{ opacity: .8, fontSize: 11 }}>ticket médio{i}</div></div>
          <div {...clk('unidades')}><b style={{ fontSize: 18 }}>{num(t.unidades)}</b><div style={{ opacity: .8, fontSize: 11 }}>unidades{i}</div></div>
          <div {...clk('cupons')}><b style={{ fontSize: 18 }}>{num(t.cupons)}</b><div style={{ opacity: .8, fontSize: 11 }}>cupons{i}</div></div>
          <div {...clk('clientes')}><b style={{ fontSize: 18 }}>{num(t.clientes)}</b><div style={{ opacity: .8, fontSize: 11 }}>clientes{i}</div></div>
          <div {...clk('identificacao')}><b style={{ fontSize: 18 }}>{t.identificacao != null ? t.identificacao + '%' : '—'}</b><div style={{ opacity: .8, fontSize: 11 }}>identificação{i}</div></div>
          <div {...clk('entrega')}><b style={{ fontSize: 18 }}>{brl0(t.vendaEntrega)}</b><div style={{ opacity: .8, fontSize: 11 }}>🛵 entrega{i} · {num(t.cuponsEntrega)} cupons</div></div>
          </>; })()}
        </div>
      </div>
      {expInd && <ExplicaModal ek={expInd} onClose={() => setExpInd(null)} />}

      {/* 🧾 Filipeta (Trivio) — conversão do encarte por loja/rede; separada do PDV+ (Joe 2026-12-05) */}
      {filipeta && filipeta.filipeta && (() => {
        const f = filipeta.filipeta; const mm = String(filipeta.mes).padStart(2, '0');
        return <div style={c.card}>
          <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>🧾 Filipeta {filipeta.loja ? '' : '(rede)'} <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— conversão do encarte no Trivio · {mm}/{filipeta.ano}</span></div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Stat label="Taxa de conversão" valor={(f.conversao != null ? f.conversao : 0) + '%'} sub="convertidas ÷ impressas" cor="#0d6b5e" />
            <Stat label="Impressas" valor={num(f.impressas || 0)} />
            <Stat label="Convertidas" valor={num(f.convertidas || 0)} cor="#15803d" />
            <Stat label="Itens vendidos" valor={num(f.itens || 0)} />
            <Stat label="Total vendido" valor={brl0(f.totalVendido || 0)} cor="#0d6b5e" />
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>💡 A filipeta (encarte) é medida por LOJA no Trivio — por isso fica aqui no painel, não no indicador PDV+ do vendedor (que é só a sugestão do visor).</div>
        </div>;
      })()}

      {/* 🎯 Meta do mês: quanto falta, quanto vender/dia pra meta e super, + barra visual (Joe 2026-12-05) */}
      {metaT.venda != null && p && (() => {
        const metaV = metaT.venda, superV = metaT.venda_super;
        const vendaMes = p.vendaMes || 0, diasRest = Math.max(1, (p.diasMes || 0) - (p.dia || 0) + 1);
        const faltaMeta = Math.max(0, metaV - vendaMes);
        const faltaSuper = superV != null ? Math.max(0, superV - vendaMes) : null;
        const porDiaMeta = Math.round(faltaMeta / diasRest);
        const porDiaSuper = faltaSuper != null ? Math.round(faltaSuper / diasRest) : null;
        const pctMeta = metaV ? Math.round(vendaMes / metaV * 100) : null;
        const topo = Math.max(superV != null ? superV : metaV, vendaMes, 1);
        const wVenda = Math.min(100, vendaMes / topo * 100), wMeta = Math.min(100, metaV / topo * 100);
        const wSuper = superV != null ? Math.min(100, superV / topo * 100) : null;
        const bateuMeta = vendaMes >= metaV, bateuSuper = superV != null && vendaMes >= superV;
        return <div style={c.card}>
          <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>🎯 Meta do mês {loja ? '' : '(rede)'} <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— {p.dia}/{p.diasMes} dias · faltam {diasRest} dia(s) · o quanto ainda precisa vender</span></div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <Stat label="Vendido no mês" valor={brl0(vendaMes)} sub={pctMeta != null ? pctMeta + '% da meta' : ''} cor="#0d6b5e" />
            <Stat label="Meta" valor={brl0(metaV)} cor={bateuMeta ? '#15803d' : '#1f2937'} />
            {superV != null && <Stat label="Super meta" valor={brl0(superV)} cor={bateuSuper ? '#7c3aed' : '#1f2937'} />}
            <Stat label="Vender/dia p/ meta" valor={bateuMeta ? '✓ batida' : brl0(porDiaMeta)} sub={bateuMeta ? '' : `nos ${diasRest} dia(s)`} cor={bateuMeta ? '#15803d' : '#B7791F'} />
            {superV != null && <Stat label="Vender/dia p/ super" valor={bateuSuper ? '✓ batida' : brl0(porDiaSuper)} sub={bateuSuper ? '' : `nos ${diasRest} dia(s)`} cor={bateuSuper ? '#7c3aed' : '#64748b'} />}
          </div>
          <div style={{ position: 'relative', background: '#eef2f0', borderRadius: 8, height: 26, marginTop: 6 }}>
            <div style={{ width: wVenda + '%', height: '100%', background: bateuSuper ? '#7c3aed' : bateuMeta ? '#15803d' : '#0E7C5A', borderRadius: 8 }} />
            <div style={{ position: 'absolute', left: `calc(${wMeta}% - 1px)`, top: -3, bottom: -3, width: 2, background: '#15803d' }} title="Meta" />
            {wSuper != null && <div style={{ position: 'absolute', left: `calc(${wSuper}% - 1px)`, top: -3, bottom: -3, width: 2, background: '#7c3aed' }} title="Super meta" />}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: '#94a3b8', marginTop: 5 }}>
            <span>vendido <b style={{ color: '#0d6b5e' }}>{brl0(vendaMes)}</b></span>
            <span>projeção {brl0(p.projecaoMes)}</span>
            <span style={{ color: '#15803d' }}>meta {brl0(metaV)}</span>
            {superV != null && <span style={{ color: '#7c3aed' }}>super {brl0(superV)}</span>}
          </div>
        </div>;
      })()}

      {p.tendencia && <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 8 }}>🔮 Tendência do mês <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— no ritmo atual ({p.dia}/{p.diasMes} dias), o mês fecha assim</span></div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {[['Venda', brl0(p.tendencia.venda)], ['CMV', p.tendencia.cmv != null ? p.tendencia.cmv + '%' : '—'], ['Ticket', brl(p.tendencia.ticket)], ['Unidades', num(p.tendencia.unidades)], ['Clientes', num(p.tendencia.clientes)], ['Identificação', p.tendencia.identificacao != null ? p.tendencia.identificacao + '%' : '—']].map(([l, v]) => (
            <div key={l} style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '7px 12px', minWidth: 110 }}>
              <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>{l}</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0d6b5e' }}>{v}</div>
            </div>))}
        </div>
      </div>}

      {online && atend && atend.atendimentos > 0 && <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>💬 Atendimento online (BotVendas) <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— no período</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))', gap: 12 }}>
          {tempoCard('⚡ Tempo de 1ª resposta', atend.respMin, metaT.resp)}
          {tempoCard('🕐 Tempo de atendimento', atend.taMin, metaT.at)}
          {(() => { const sc = atend.score != null ? atend.score : atend.scoreGeral; const qt = atend.score != null ? atend.comScore : atend.scoreGeralQtd; return (
          <div style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 14px' }}>
            <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>⭐ Média de avaliação</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: sc == null ? '#94a3b8' : sc >= 4 ? '#15803d' : sc >= 3 ? '#B7791F' : '#C0392B' }}>{sc != null ? sc : '—'}<span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}> / 5</span></div>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>{qt ? num(qt) + ' nota(s)' + (atend.score == null ? ' · 180d' : '') : 'sem nota no período'}</div>
          </div>); })()}
          {vendas?.resumo && vendas.resumo.atendimentos > 0 && <>
            <div style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 14px' }}>
              <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>🎯 Taxa de conversão</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#0d6b5e' }}>{vendas.resumo.conversao != null ? vendas.resumo.conversao + '%' : '—'}</div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>{num(vendas.resumo.vendas)} de {num(vendas.resumo.atendimentos)} viraram venda</div>
            </div>
            <div style={{ background: '#fff7f5', border: '1px solid #f6e2dd', borderRadius: 10, padding: '8px 14px' }}>
              <div style={{ fontSize: 10.5, color: '#b45309', fontWeight: 600 }}>📉 Vendas perdidas</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#C0392B' }}>{num(vendas.resumo.perdidas)}</div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>atendimentos sem venda</div>
            </div>
            <div style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 14px' }}>
              <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>🧾 Ticket médio</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#1f2937' }}>{vendas.resumo.ticket != null ? brl(vendas.resumo.ticket) : '—'}</div>
            </div>
            <div style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 14px' }}>
              <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>💰 Venda via bot</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#0d6b5e' }}>{brl0(vendas.resumo.vendaTotal)}</div>
            </div>
          </>}
          <div style={{ background: '#f8fafc', border: '1px solid #eef2f0', borderRadius: 10, padding: '8px 14px' }}>
            <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>💬 Atendimentos</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#1f2937' }}>{num(vendas?.resumo?.atendimentos || atend.atendimentos)}</div>
            <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{vendas?.resumo?.atendimentos ? 'do relatório BotVendas · WhatsApp' : (atend.comResp != null ? num(atend.comResp) + ' com 1ª resposta' : '')}</div>
          </div>
        </div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>💡 As metas de tempo (menor melhor) são cadastradas na aba <b>🎯 Metas</b>. Tempos e avaliação sincronizam sozinhos; venda/conversão vêm ao vivo do relatório do BotVendas (filtrado por <b>WhatsApp</b>).</div>
        {vendas?.vendedores?.length > 0 && <div style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>👤 Por vendedor <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400 }}>— venda via bot no período</span></div>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>
              {['Vendedor', 'Atend.', 'Vendas', 'Perdidas', 'Conversão', 'Venda', 'Ticket'].map((h, i) => <th key={h} style={{ padding: '7px 9px', textAlign: i ? 'right' : 'left', color: '#64748b', fontSize: 11.5, fontWeight: 700 }}>{h}</th>)}
            </tr></thead>
            <tbody>{vendas.vendedores.map((v, i) => <tr key={i} style={{ borderTop: '1px solid #f1f3f5' }}>
              <td style={{ padding: '7px 9px', fontWeight: 600 }}>{v.nome}</td>
              <td style={{ padding: '7px 9px', textAlign: 'right' }}>{num(v.atendimentos)}</td>
              <td style={{ padding: '7px 9px', textAlign: 'right', color: '#0d6b5e', fontWeight: 700 }}>{num(v.vendas)}</td>
              <td style={{ padding: '7px 9px', textAlign: 'right', color: v.perdidas ? '#C0392B' : '#94a3b8' }}>{num(v.perdidas)}</td>
              <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 700 }}>{v.conversao != null ? v.conversao + '%' : '—'}</td>
              <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 700 }}>{brl0(v.venda)}</td>
              <td style={{ padding: '7px 9px', textAlign: 'right' }}>{v.ticket ? brl(v.ticket) : '—'}</td>
            </tr>)}</tbody>
          </table></div>
        </div>}
      </div>}

      {online && <AvaliacoesBaixas API={API} loja={loja} ini={ini} fim={fim} />}

      <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>🧩 Vendas por grupo principal <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— clique pra ver as classificações</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
          {d.porGrupo.map(g => (
            <div key={g.grupo} onClick={() => setExp(exp === g.grupo ? null : g.grupo)} style={{ border: '1px solid #eef1f4', borderRadius: 12, padding: '10px 12px', cursor: 'pointer', background: exp === g.grupo ? '#f0f7f4' : '#fff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <b style={{ fontSize: 13 }}>{g.grupo}</b><span style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>{g.pct}%</span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0d6b5e' }}>{brl0(g.venda)}</div>
              <div style={{ fontSize: 11, color: '#64748b' }}>CMV <b style={{ color: cmvCor(g.cmv) }}>{g.cmv != null ? g.cmv + '%' : '—'}</b> · {num(g.unidades)} un</div>
            </div>
          ))}
        </div>
        {exp && <div style={{ marginTop: 10, borderTop: '1px solid #eef1f4', paddingTop: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 6 }}>{exp} — por classificação</div>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: '#f8fafc' }}>{['Classificação', 'Venda', 'CMV', 'Unidades'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
            <tbody>{(d.porGrupo.find(g => g.grupo === exp)?.classificacoes || []).map(cl => (
              <tr key={cl.classificacao} style={{ borderTop: '1px solid #f1f3f5' }}>
                <td style={c.td}>{cl.classificacao}</td>
                <td style={{ ...c.td, textAlign: 'right' }}>{brl0(cl.venda)}</td>
                <td style={{ ...c.td, textAlign: 'right', color: cmvCor(cl.cmv), fontWeight: 700 }}>{cl.cmv != null ? cl.cmv + '%' : '—'}</td>
                <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(cl.unidades)}</td>
              </tr>))}</tbody>
          </table></div>
        </div>}
      </div>

      <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>🏪 Por loja</div>
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['Loja', 'Venda', 'CMV', 'Ticket', 'Unidades', 'Cupons', 'Clientes', 'Identif.', '🛵 Entrega'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>{d.porLoja.map(l => (
            <tr key={l.uni} style={{ borderTop: '1px solid #f1f3f5' }}>
              <td style={{ ...c.td, fontWeight: 600 }}>{l.loja}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700 }}>{brl0(l.venda)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: cmvCor(l.cmv), fontWeight: 700 }}>{l.cmv != null ? l.cmv + '%' : '—'}</td>
              <td style={{ ...c.td, textAlign: 'right' }}>{brl(l.ticket)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(l.unidades)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(l.cupons)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(l.clientes)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: '#0d6b5e' }}>{l.identificacao != null ? l.identificacao + '%' : '—'}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{brl0(l.vendaEntrega)}<div style={{ fontSize: 10, color: '#b0b8c0' }}>{num(l.cuponsEntrega)} cup</div></td>
            </tr>))}</tbody>
        </table></div>
      </div>

      {d.cestasExcluidas && d.cestasExcluidas.total > 0 && <div style={c.card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>🗑️ Cestas excluídas <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— venda perdida (cesta descartada no PDV, no balcão ou na entrega — o motivo diz onde)</span></div>
          <div style={{ display: 'flex', gap: 5 }}>
            <button onClick={() => setCestasView('motivo')} style={{ ...c.tab, padding: '5px 11px', fontSize: 12, ...(cestasView === 'motivo' ? c.tabOn : {}) }}>por motivo</button>
            <button onClick={() => setCestasView('vendedor')} style={{ ...c.tab, padding: '5px 11px', fontSize: 12, ...(cestasView === 'vendedor' ? c.tabOn : {}) }}>por vendedor</button>
          </div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#C0392B' }}>{brl0(d.cestasExcluidas.valor)}</div>
            <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{num(d.cestasExcluidas.total)} cestas perdidas</div>
          </div>
        </div>
        {cestasView === 'motivo' ? <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['Motivo', 'Cestas', 'Valor perdido', '% do total'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>{d.cestasExcluidas.motivos.map(m => (
            <tr key={m.motivo} style={{ borderTop: '1px solid #f1f3f5' }}>
              <td style={{ ...c.td, fontWeight: 600 }}>{m.motivo}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(m.cestas)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: '#C0392B' }}>{brl0(m.valor)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#94a3b8' }}>{d.cestasExcluidas.valor ? Math.round(m.valor / d.cestasExcluidas.valor * 100) : 0}%</td>
            </tr>))}</tbody>
        </table></div> : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['#', 'Vendedor', 'Cestas excluídas', 'Valor perdido'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i > 1 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>{(d.cestasExcluidas.porVendedor || []).map((v, i) => (
            <tr key={(v.usuarioId || 'x') + '-' + i} style={{ borderTop: '1px solid #f1f3f5', background: i === 0 ? '#fef2f2' : '#fff' }}>
              <td style={{ ...c.td, color: '#94a3b8' }}>{i + 1}{i === 0 ? ' 🔺' : ''}</td>
              <td style={{ ...c.td, fontWeight: 600 }}>{v.vendedor}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: '#C0392B' }}>{num(v.cestas)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{brl0(v.valor)}</td>
            </tr>))}</tbody>
        </table></div>}
      </div>}
    </div>
  );
}

// Colaboradores passando itens FORA do PBM (eleg − via) no mês — visão do gerente/supervisão.
// O supervisor pode abrir as justificativas de cada vendedor e PERDOAR um item (aceitar a
// justificativa): o item deixa de impactar a aderência e a trava dos 5%. (Joe 2026-12-08)
const PODE_PERDOAR = ['Diretor Geral', 'Gestor Geral', 'Supervisor'];
function PbmFora({ API, loja, usuario, abaPropria }) {
  const hoje = new Date();
  const curComp = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  const [comp, setComp] = useState(curComp);            // competência (aba própria tem seletor)
  const [cy, cm] = comp.split('-').map(Number);
  const mes = cm, ano = cy;
  const [d, setD] = useState(null);
  const [aberto, setAberto] = useState(!!abaPropria);   // aba própria já abre expandida
  const [carreg, setCarreg] = useState(false);
  const [exp, setExp] = useState(null);          // colaborador_id expandido
  const [just, setJust] = useState({});          // { colabId: [justificativas] }
  const [salvando, setSalvando] = useState(null); // id em gravação
  const podePerdoar = PODE_PERDOAR.includes(usuario?.funcao);
  const recarregar = () => { setCarreg(true); return API.get('/vendas/pbm-fora-equipe', { params: { loja_id: loja, mes, ano } })
    .then(r => setD(r.data)).catch(() => setD({ linhas: [] })).finally(() => setCarreg(false)); };
  useEffect(() => { setExp(null); setJust({}); recarregar(); /* eslint-disable-next-line */ }, [API, loja, comp]);
  function toggle(l) {
    if (exp === l.colaborador_id) return setExp(null);
    setExp(l.colaborador_id);
    if (!just[l.colaborador_id]) API.get('/vendas/pbm-itens-equipe', { params: { colaborador_id: l.colaborador_id, mes, ano } })
      .then(r => setJust(m => ({ ...m, [l.colaborador_id]: r.data.itens || [] }))).catch(() => setJust(m => ({ ...m, [l.colaborador_id]: [] })));
  }
  function perdoar(colabId, jus) {
    setSalvando(jus.id);
    API.post('/vendas/pbm-perdoar', { id: jus.id, perdoar: !jus.perdoado })
      .then(() => API.get('/vendas/pbm-itens-equipe', { params: { colaborador_id: colabId, mes, ano } }))
      .then(r => { setJust(m => ({ ...m, [colabId]: r.data.itens || [] })); return recarregar(); })
      .catch(() => {}).finally(() => setSalvando(null));
  }
  if (!d) return abaPropria ? <div style={c.card}>⏳ Carregando PBM…</div> : null;
  const linhas = d.linhas || [];
  const totalDeixou = linhas.reduce((a, l) => a + l.deixou, 0);
  return (
    <div style={{ ...c.card, marginTop: abaPropria ? 0 : 10, borderLeft: '4px solid #B7791F' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div onClick={abaPropria ? undefined : () => setAberto(a => !a)} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: abaPropria ? 'default' : 'pointer', flex: '1 1 auto' }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>💊 PBM que deixaram de passar <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— itens elegíveis não passados pelo PBM no mês ({totalDeixou} no total)</span></div>
          {!abaPropria && <span style={{ marginLeft: 8, fontSize: 12, color: '#64748b' }}>{aberto ? '▾ ocultar' : '▸ ver'}</span>}
        </div>
        {abaPropria && <label style={{ fontSize: 12, color: '#64748b', display: 'inline-flex', gap: 6, alignItems: 'center' }}>competência<input type="month" value={comp} onChange={e => setComp(e.target.value || curComp)} style={{ ...c.inp, padding: '5px 7px' }} /></label>}
        {abaPropria && <button onClick={recarregar} disabled={carreg} style={{ ...c.inp, cursor: carreg ? 'wait' : 'pointer', fontWeight: 700 }}>{carreg ? '⏳' : '🔄 Atualizar'}</button>}
      </div>
      {aberto && (linhas.length === 0
        ? <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 8 }}>Sem dados de PBM no período (ou ninguém com itens elegíveis).</div>
        : <div style={{ overflowX: 'auto', marginTop: 10 }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>
            {['Vendedor', 'Loja', 'Deixou de passar', 'Passou/Elegíveis', 'Aderência', 'Justificados'].map((h, i) =>
              <th key={h} style={{ ...c.th, textAlign: i === 0 || i === 1 ? 'left' : 'right' }}>{h}</th>)}
          </tr></thead>
          <tbody>{linhas.map(l => {
            const temJust = l.justificados > 0;
            const abertoV = exp === l.colaborador_id;
            return (
            <React.Fragment key={l.colaborador_id}>
            <tr style={{ borderTop: '1px solid #f1f3f5', cursor: l.deixou > 0 ? 'pointer' : 'default', background: abertoV ? '#fffdf5' : '#fff' }} onClick={() => l.deixou > 0 && toggle(l)}>
              <td style={{ ...c.td, fontWeight: 600 }}>{l.deixou > 0 ? (abertoV ? '▾ ' : '▸ ') : ''}{l.nome}</td>
              <td style={{ ...c.td, color: '#64748b' }}>{l.loja}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 800, color: l.deixou > 0 ? '#B7791F' : '#64748b' }}>{num(l.deixou)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(l.via)} / {num(l.eleg)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: l.aderencia >= 80 ? '#15803d' : l.aderencia >= 50 ? '#B7791F' : '#b91c1c' }}>{l.aderencia != null ? l.aderencia + '%' : '—'}</td>
              <td style={{ ...c.td, textAlign: 'right', color: temJust ? '#0E7C5A' : '#94a3b8', fontWeight: temJust ? 700 : 400 }}>{temJust ? `${l.justificados} ✓` : '—'}</td>
            </tr>
            {abertoV && <tr><td colSpan={6} style={{ background: '#fafbfc', padding: '10px 14px' }}>
              {!just[l.colaborador_id] ? <span style={{ fontSize: 12, color: '#94a3b8' }}>⏳ carregando itens…</span>
                : just[l.colaborador_id].length === 0 ? <span style={{ fontSize: 12, color: '#94a3b8' }}>Nenhum item fora do PBM no mês (ou ERP indisponível).</span>
                : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 700 }}>{just[l.colaborador_id].length} {just[l.colaborador_id].length === 1 ? 'item saiu' : 'itens saíram'} sem PBM · {brl(just[l.colaborador_id].reduce((a, it) => a + (it.valor || 0), 0))}</div>
                  {just[l.colaborador_id].map(it => { const jus = it.justificativa; const perd = jus && jus.perdoado; return (
                    <div key={it.itemid} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 10, background: perd ? '#e3f5ec' : '#fff', border: '1px solid ' + (perd ? '#bfe6d1' : '#eef1f4') }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{it.produto || '—'}{it.quantidade > 1 ? <span style={{ color: '#94a3b8', fontWeight: 400 }}> ×{it.quantidade}</span> : null} {it.valor != null && <span style={{ color: '#94a3b8', fontWeight: 400 }}>· {brl(it.valor)}</span>}</div>
                        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>{it.data ? it.data.slice(8, 10) + '/' + it.data.slice(5, 7) : ''}{jus ? ' · justificou: ' + (jus.motivo || 'sem motivo') + (jus.texto ? ' — "' + jus.texto + '"' : '') : ' · sem justificativa'}</div>
                        {perd && <div style={{ fontSize: 10.5, color: '#15803d', marginTop: 1 }}>✓ Perdoado por {jus.perdoado_por || '—'}</div>}
                      </div>
                      {jus && podePerdoar
                        ? <button onClick={() => perdoar(l.colaborador_id, jus)} disabled={salvando === jus.id}
                            style={{ border: 0, borderRadius: 8, padding: '7px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
                              background: perd ? '#fff' : '#0E7C5A', color: perd ? '#b45309' : '#fff', boxShadow: perd ? 'inset 0 0 0 1px #f0c38a' : 'none', opacity: salvando === jus.id ? .6 : 1 }}>
                            {salvando === jus.id ? '…' : perd ? 'Desfazer' : 'Perdoar'}</button>
                        : <span style={{ fontSize: 11, color: perd ? '#15803d' : jus ? '#B7791F' : '#cbd5e1', whiteSpace: 'nowrap' }}>{perd ? 'perdoado' : jus ? 'justificado' : 'sem justif.'}</span>}
                    </div>); })}
                </div>}
            </td></tr>}
            </React.Fragment>
          ); })}</tbody>
        </table>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>💡 "Deixou de passar" = itens elegíveis a algum PBM (exceto PEC e Farmácia Popular) que saíram sem PBM. <b>Clique no vendedor para ver os produtos</b> que não passaram. O vendedor justifica em Minhas Metas; {podePerdoar ? 'você pode perdoar o item justificado — ele deixa de impactar a aderência e a premiação.' : 'o supervisor pode perdoar a justificativa.'}</div>
        </div>)}
    </div>
  );
}

function Vendedores({ API, d, loja, dias, canal, gestao }) {
  const [ord, setOrd] = useState('venda');
  const [exp, setExp] = useState(null);
  const [det, setDet] = useState({});
  const [metaV, setMetaV] = useState({});
  const [premCfg, setPremCfg] = useState({ base: 3, meta: 4, superMeta: 5 });
  useEffect(() => { API.get('/faturamento/premiacao-config').then(r => setPremCfg(r.data)).catch(() => {}); }, [API]);
  const compAtual = new Date().toISOString().slice(0, 7);
  const lista = [...d.porVendedor].sort((a, b) => (b[ord] || 0) - (a[ord] || 0));
  const col = (k, l) => <th onClick={() => setOrd(k)} style={{ ...c.th, textAlign: k === 'nome' ? 'left' : 'right', cursor: 'pointer', color: ord === k ? '#0d6b5e' : '#64748b' }}>{l}{ord === k ? ' ▾' : ''}</th>;
  const toggle = v => {
    if (exp === v.usuarioId) return setExp(null);
    setExp(v.usuarioId);
    if (v.usuarioId && !det[v.usuarioId]) API.get('/faturamento/vendedor-grupos', { params: { vendedor: v.usuarioId, loja, dias, canal } }).then(r => setDet(m => ({ ...m, [v.usuarioId]: r.data.grupos || [] }))).catch(() => {});
    if (v.usuarioId && metaV[v.usuarioId] === undefined) API.get('/faturamento/metas', { params: { canal, escopo: 'vendedor', alvo: v.usuarioId } }).then(r => {
      const its = r.data.itens || []; const f = ind => { const e = its.find(x => x.competencia === compAtual && x.indicador === ind) || its.find(x => x.competencia === '' && x.indicador === ind); return e ? e.meta : null; };
      setMetaV(m => ({ ...m, [v.usuarioId]: { venda: f('venda'), sup: f('venda_super') } }));
    }).catch(() => setMetaV(m => ({ ...m, [v.usuarioId]: { venda: null, sup: null } })));
  };
  return (
    <div style={c.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>🧑‍💼 Por vendedor <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>({d.porVendedor.length}) — clique na linha pra ver a premiação e as vendas por grupo</span></div>
        {/* As faixas de % (abaixo/meta/super) são cadastradas em Cadastros › Premiação sobre vendas — fonte única. */}
      </div>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>
          {col('nome', 'Vendedor')}{col('venda', 'Venda')}{col('cmv', 'CMV')}{col('ticket', 'Ticket')}{col('unidades', 'Unidades')}{col('cupons', 'Cupons')}{col('clientes', 'Clientes')}{col('identificacao', 'Identif.')}
        </tr></thead>
        <tbody>{lista.map((v, i) => (
          <React.Fragment key={(v.usuarioId || 'x') + '-' + i}>
          <tr onClick={() => toggle(v)} style={{ borderTop: '1px solid #f1f3f5', cursor: 'pointer', background: exp === v.usuarioId ? '#f0f7f4' : '#fff' }}>
            <td style={{ ...c.td, fontWeight: 600 }}>{exp === v.usuarioId ? '▾ ' : '▸ '}{v.nome}</td>
            <td style={{ ...c.td, textAlign: 'right', fontWeight: 700 }}>{brl0(v.venda)}</td>
            <td style={{ ...c.td, textAlign: 'right', color: cmvCor(v.cmv), fontWeight: 700 }}>{v.cmv != null ? v.cmv + '%' : '—'}</td>
            <td style={{ ...c.td, textAlign: 'right' }}>{brl(v.ticket)}</td>
            <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(v.unidades)}</td>
            <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(v.cupons)}</td>
            <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(v.clientes)}</td>
            <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: '#0d6b5e' }}>{v.identificacao != null ? v.identificacao + '%' : '—'}</td>
          </tr>
          {exp === v.usuarioId && <tr><td colSpan={8} style={{ background: '#f8fafc', padding: '8px 12px' }}>
            {metaV[v.usuarioId] && (metaV[v.usuarioId].venda != null || metaV[v.usuarioId].sup != null) && (() => {
              const mv = metaV[v.usuarioId]; const pct = mv.venda ? Math.round(v.venda / mv.venda * 100) : null;
              const bMeta = mv.venda != null && v.venda >= mv.venda; const bSuper = mv.sup != null && v.venda >= mv.sup;
              const faixaPct = bSuper ? premCfg.superMeta : bMeta ? premCfg.meta : premCfg.base;  // % de premiação da faixa atual
              const premio = Math.round(v.venda * (Number(faixaPct) || 0) / 100);
              const faixa = (lbl, p, ativa, cor) => <div style={{ background: ativa ? cor : '#f8fafc', color: ativa ? '#fff' : '#64748b', border: '1px solid ' + (ativa ? cor : '#e8edf0'), borderRadius: 9, padding: '5px 10px', fontSize: 11.5, fontWeight: 700 }}>{lbl}: {p}%{ativa ? ' ◀' : ''}</div>;
              return <div style={{ marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #e8edf0' }}>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                  <div style={{ background: '#eef7f2', border: '1px solid #cdeadd', borderRadius: 10, padding: '6px 12px' }}>
                    <div style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 600 }}>🏆 Premiação estimada (venda × faixa)</div>
                    <div style={{ fontSize: 17, fontWeight: 800, color: '#0d6b5e' }}>{brl0(premio)} <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>= {faixaPct}% de {brl0(v.venda)}</span></div>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#64748b' }}>Vendido {brl0(v.venda)} / meta {mv.venda != null ? brl0(mv.venda) : '—'}{mv.sup != null ? ' · super ' + brl0(mv.sup) : ''} {pct != null && <b style={{ color: bSuper ? '#7c3aed' : bMeta ? '#15803d' : '#B7791F' }}>({pct}% {bSuper ? '🏆 bateu a SUPER' : bMeta ? '✓ bateu a meta' : 'da meta'})</b>}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>Faixas:</span>
                  {faixa('Abaixo da meta', premCfg.base, !bMeta && !bSuper, '#B7791F')}
                  {faixa('Bateu a meta', premCfg.meta, bMeta && !bSuper, '#15803d')}
                  {faixa('Bateu a super', premCfg.superMeta, bSuper, '#7c3aed')}
                </div>
              </div>;
            })()}
            {!det[v.usuarioId] ? <span style={{ fontSize: 12, color: '#94a3b8' }}>⏳ carregando vendas por grupo…</span> :
              det[v.usuarioId].length === 0 ? <span style={{ fontSize: 12, color: '#94a3b8' }}>Sem vendas no período.</span> :
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }}>
                {det[v.usuarioId].map(g => (
                  <div key={g.grupo} style={{ border: '1px solid #eef1f4', borderRadius: 10, padding: '7px 10px', background: '#fff' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontSize: 12 }}>{g.grupo}</b><span style={{ fontSize: 11, color: '#64748b' }}>{g.pct}%</span></div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#0d6b5e' }}>{brl0(g.venda)}</div>
                    <div style={{ fontSize: 10.5, color: '#64748b' }}>CMV <b style={{ color: cmvCor(g.cmv) }}>{g.cmv != null ? g.cmv + '%' : '—'}</b> · {num(g.unidades)} un</div>
                  </div>))}
              </div>}
          </td></tr>}
          </React.Fragment>))}</tbody>
      </table></div>
    </div>
  );
}

// ── Comparativo de 2 períodos + evolução ──
const monthRange = offset => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset); const p2 = x => String(x).padStart(2, '0'); const ini = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-01'; const last = new Date(d.getFullYear(), d.getMonth() + 1, 0); const fim = last.getFullYear() + '-' + p2(last.getMonth() + 1) + '-' + p2(last.getDate()); return { ini, fim }; };
const MU = { venda: 'R$', ticket: 'R$', cmv: '%', unidades: 'n', clientes: 'n', identificacao: '%' };
const fmtM = (k, v) => v == null ? '—' : MU[k] === 'R$' ? brl0(v) : MU[k] === '%' ? v + '%' : num(v);
function Comparativo({ API, loja, canal }) {
  const a0 = monthRange(-1), b0 = monthRange(0);
  const [ini1, setIni1] = useState(a0.ini); const [fim1, setFim1] = useState(a0.fim);
  const [ini2, setIni2] = useState(b0.ini); const [fim2, setFim2] = useState(b0.fim);
  const [d, setD] = useState(null); const [hist, setHist] = useState([]); const [carreg, setCarreg] = useState(false);
  const [drill, setDrill] = useState(null); const [drillData, setDrillData] = useState(null);
  const [hp, setHp] = useState(null);
  const carregar = () => { setCarreg(true); setDrill(null); API.get('/faturamento/comparativo', { params: { loja, canal, ini1, fim1, ini2, fim2 } }).then(r => setD(r.data)).catch(() => setD(null)).finally(() => setCarreg(false)); };
  const abrirDrill = grupo => { setDrill(grupo); setDrillData(null); API.get('/faturamento/comparativo-itens', { params: { loja, canal, grupo, ini1, fim1, ini2, fim2 } }).then(r => setDrillData(r.data.itens || [])).catch(() => setDrillData([])); };
  useEffect(() => { API.get('/faturamento/historico', { params: { meses: 12, canal, ...(loja ? { loja } : {}) } }).then(r => setHist(r.data.meses || [])).catch(() => {}); }, [API, loja, canal]);
  useEffect(() => { carregar(); }, []); // eslint-disable-line
  const melhor = (dir, delta) => delta == null ? '#64748b' : ((dir === 'menor' ? delta < 0 : delta > 0) ? '#15803d' : (delta === 0 ? '#64748b' : '#C0392B'));
  const dstr = s => { const [, m, dd] = s.split('-'); return dd + '/' + m; };
  const dr = (ini, setI, fim, setF) => <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
    <input type="date" value={ini} onChange={e => setI(e.target.value)} style={{ ...c.inp, padding: '5px 7px' }} />–
    <input type="date" value={fim} onChange={e => setF(e.target.value)} style={{ ...c.inp, padding: '5px 7px' }} /></span>;
  // evolução chart
  const serie = hist.map(h => ({ mes: h.mes, v: h.venda || 0, cmv: h.cmv != null ? h.cmv : null, sobrou: Math.round((h.venda || 0) * (1 - (h.cmv || 0) / 100)) }));
  const maxV = Math.max(1, ...serie.map(s => s.v)), W = 640, H = 120, pad = 6;
  const xC = i => pad + (serie.length > 1 ? i * (W - 2 * pad) / (serie.length - 1) : 0);
  const yC = v => H - pad - (v / maxV) * (H - 2 * pad);
  const yCmv = cmv => H - pad - ((cmv || 0) / 100) * (H - 2 * pad);
  const tend = serie.length >= 2 ? (serie[serie.length - 1].v - serie[0].v) : 0;
  const sobe = d ? [...d.grupos].filter(g => g.deltaPct != null).sort((a, b) => b.deltaPct - a.deltaPct).slice(0, 4) : [];
  const cai = d ? [...d.grupos].filter(g => g.deltaPct != null).sort((a, b) => a.deltaPct - b.deltaPct).slice(0, 4) : [];
  return (
    <div>
      <div style={{ ...c.card, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={c.fld}>Período A (base){dr(ini1, setIni1, fim1, setFim1)}</label>
        <label style={c.fld}>Período B (comparar){dr(ini2, setIni2, fim2, setFim2)}</label>
        <button onClick={carregar} style={{ ...c.inp, cursor: 'pointer', background: '#0d6b5e', color: '#fff', border: 'none', fontWeight: 700 }}>{carreg ? '⏳' : '📊 Comparar'}</button>
      </div>

      {serie.length > 1 && <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>📈 Evolução — venda &amp; CMV <span style={{ fontSize: 12, fontWeight: 600, color: tend >= 0 ? '#15803d' : '#C0392B' }}>· {tend >= 0 ? '↗' : '↘'} {tend >= 0 ? 'crescendo' : 'caindo'} ({brl0(serie[0].v)} → {brl0(serie[serie.length - 1].v)})</span>
          {hp != null && serie[hp] && <span style={{ fontSize: 12.5, fontWeight: 700, color: '#0d6b5e', marginLeft: 8 }}>▸ {ymLabel(serie[hp].mes)}: {brl0(serie[hp].v)} · CMV {serie[hp].cmv ?? '—'}% · sobra {brl0(serie[hp].sobrou)}</span>}</div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 340px', minWidth: 300 }}>
            <div style={{ display: 'flex', gap: 14, fontSize: 11, marginBottom: 4, fontWeight: 600 }}><span style={{ color: COR_VENDA }}>● Venda (linha cheia)</span><span style={{ color: COR_CMV }}>■ CMV (tracejada)</span></div>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 130 }} preserveAspectRatio="none" onMouseLeave={() => setHp(null)}>
              <polyline fill="none" stroke={COR_VENDA} strokeWidth="2" points={serie.map((s, i) => `${xC(i)},${yC(s.v)}`).join(' ')} />
              <polyline fill="none" stroke={COR_CMV} strokeWidth="1.8" strokeDasharray="5 3" points={serie.filter(s => s.cmv != null).map((s, i) => `${xC(serie.indexOf(s))},${yCmv(s.cmv)}`).join(' ')} />
              {serie.map((s, i) => <g key={s.mes}>
                <circle cx={xC(i)} cy={yC(s.v)} r={hp === i ? 5 : 2.8} fill={COR_VENDA} />
                {s.cmv != null && <MarcaForma shape="square" cx={xC(i)} cy={yCmv(s.cmv)} r={hp === i ? 4 : 2.6} fill={COR_CMV} />}
                <rect x={xC(i) - (W / serie.length) / 2} y="0" width={W / serie.length} height={H} fill="transparent" style={{ cursor: 'pointer' }} onMouseEnter={() => setHp(i)} onClick={() => setHp(i)} />
              </g>)}
            </svg>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#94a3b8' }}>{serie.map((s, i) => <span key={s.mes} onClick={() => setHp(i)} style={{ cursor: 'pointer', fontWeight: hp === i ? 700 : 400, color: hp === i ? '#0d6b5e' : '#94a3b8' }}>{ymLabel(s.mes)}</span>)}</div>
          </div>
          <div style={{ flex: '0 1 320px', minWidth: 250, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ background: '#f8fafc' }}>{['Mês', 'Venda', 'CMV', 'Sobrou'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
              <tbody>{serie.map((s, i) => <tr key={s.mes} onMouseEnter={() => setHp(i)} style={{ borderTop: '1px solid #f1f3f5', background: hp === i ? '#f0f7f4' : '#fff', cursor: 'pointer' }}>
                <td style={{ ...c.td, fontWeight: 600 }}>{ymLabel(s.mes)}</td>
                <td style={{ ...c.td, textAlign: 'right' }}>{brl0(s.v)}</td>
                <td style={{ ...c.td, textAlign: 'right', color: cmvCor(s.cmv), fontWeight: 700 }}>{s.cmv != null ? s.cmv + '%' : '—'}</td>
                <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: '#15803d' }}>{brl0(s.sobrou)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </div>
      </div>}

      {!d ? <div style={c.card}>{carreg ? '⏳ Comparando…' : 'Escolha os dois períodos e clique em Comparar.'}</div> : d.erro ? <div style={c.card}>⚠️ {d.erro}</div> : <>
        <div style={c.card}>
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>⚖️ A ({dstr(ini1)}–{dstr(fim1)}) × B ({dstr(ini2)}–{dstr(fim2)})</div>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['Métrica', 'A', 'B', 'Variação'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
            <tbody>{d.metricas.map(m => <tr key={m.chave} style={{ borderTop: '1px solid #f1f3f5' }}>
              <td style={{ ...c.td, fontWeight: 600 }}>{m.nome} <span style={{ fontSize: 10, color: '#cbd5e1' }}>{m.dir === 'menor' ? '↓melhor' : '↑melhor'}</span></td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{fmtM(m.chave, m.a)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700 }}>{fmtM(m.chave, m.b)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 800, color: melhor(m.dir, m.delta) }}>{m.delta == null ? '—' : (m.delta > 0 ? '+' : '') + m.delta + '%'}</td>
            </tr>)}</tbody>
          </table></div>
        </div>

        {d.bProjecao && <div style={{ ...c.card, background: '#eef5fb', border: '1px solid #cfe2f3', fontSize: 12.5, color: '#2c5577' }}>
          ⏳ O <b>período B</b> ainda está em andamento ({d.bProjecao.decorridos}/{d.bProjecao.totalDias} dias). No ritmo atual ele fecha em <b>{brl0(d.bProjecao.venda)}</b> de venda{d.bProjecao.deltaVendaPct != null && <> — isso seria <b style={{ color: d.bProjecao.deltaVendaPct >= 0 ? '#15803d' : '#C0392B' }}>{d.bProjecao.deltaVendaPct > 0 ? '+' : ''}{d.bProjecao.deltaVendaPct}%</b> vs A</>}. (A tabela acima mostra o B <b>parcial</b>, por isso a variação parece negativa.)
        </div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
          <div style={c.card}><div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8, color: '#15803d' }}>📈 Categorias crescendo</div>
            {sobe.map(g => <div key={g.grupo} onClick={() => abrirDrill(g.grupo)} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderTop: '1px solid #f1f3f5', fontSize: 12.5, cursor: 'pointer' }}><span>▸ {g.grupo}</span><b style={{ color: g.deltaPct >= 0 ? '#15803d' : '#C0392B' }}>{g.deltaPct > 0 ? '+' : ''}{g.deltaPct}% <span style={{ color: '#94a3b8', fontWeight: 400 }}>({brl0(g.vendaB)})</span></b></div>)}
          </div>
          <div style={c.card}><div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8, color: '#C0392B' }}>📉 Categorias caindo</div>
            {cai.map(g => <div key={g.grupo} onClick={() => abrirDrill(g.grupo)} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderTop: '1px solid #f1f3f5', fontSize: 12.5, cursor: 'pointer' }}><span>▸ {g.grupo}</span><b style={{ color: '#C0392B' }}>{g.deltaPct}% <span style={{ color: '#94a3b8', fontWeight: 400 }}>({brl0(g.vendaB)})</span></b></div>)}
          </div>
        </div>

        {(d.porLoja || []).length > 1 && <div style={c.card}>
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>🏪 Quem impacta — por loja <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>(ordenado por quanto cada loja puxou a venda)</span></div>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['Loja', 'Venda A', 'Venda B', 'Δ R$', 'Δ %'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
            <tbody>{d.porLoja.map(l => <tr key={l.uni} style={{ borderTop: '1px solid #f1f3f5' }}>
              <td style={{ ...c.td, fontWeight: 600 }}>{l.loja}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{brl0(l.vendaA)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700 }}>{brl0(l.vendaB)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: l.deltaVenda >= 0 ? '#15803d' : '#C0392B' }}>{(l.deltaVenda >= 0 ? '+' : '') + brl0(l.deltaVenda)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: l.deltaPct == null ? '#64748b' : l.deltaPct >= 0 ? '#15803d' : '#C0392B' }}>{l.deltaPct == null ? '—' : (l.deltaPct > 0 ? '+' : '') + l.deltaPct + '%'}</td>
            </tr>)}</tbody>
          </table></div>
        </div>}

        <div style={c.card}>
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>🧩 Todos os grupos (A × B) <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— clique num grupo pra ver os itens</span></div>
          <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['Grupo', 'Venda A', 'Venda B', 'Δ', 'CMV A→B', 'Un A→B'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
            <tbody>{d.grupos.map(g => <tr key={g.grupo} onClick={() => abrirDrill(g.grupo)} style={{ borderTop: '1px solid #f1f3f5', cursor: 'pointer' }}>
              <td style={{ ...c.td, fontWeight: 600 }}>▸ {g.grupo}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{brl0(g.vendaA)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700 }}>{brl0(g.vendaB)}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: g.deltaPct == null ? '#64748b' : g.deltaPct >= 0 ? '#15803d' : '#C0392B' }}>{g.deltaPct == null ? '—' : (g.deltaPct > 0 ? '+' : '') + g.deltaPct + '%'}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{g.cmvA ?? '—'}→{g.cmvB ?? '—'}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{num(g.unA)}→{num(g.unB)}</td>
            </tr>)}</tbody>
          </table></div>
        </div>
      </>}

      {drill && <div onClick={() => setDrill(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(16,40,45,.45)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, padding: 16, maxWidth: 760, width: '100%', maxHeight: '86vh', overflowY: 'auto', boxShadow: '0 12px 40px rgba(0,0,0,.3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <b style={{ fontSize: 15 }}>🧩 {drill} — itens (A × B)</b>
            <button onClick={() => setDrill(null)} style={{ marginLeft: 'auto', border: 'none', background: 'none', fontSize: 20, cursor: 'pointer', color: '#94a3b8' }}>✕</button>
          </div>
          {!drillData ? <div style={{ color: '#94a3b8', fontSize: 13 }}>⏳ carregando itens…</div> :
            drillData.length === 0 ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Sem itens no período.</div> :
            <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['Produto', 'Venda A', 'Venda B', 'Δ'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
              <tbody>{drillData.map(it => <tr key={it.produtoId} style={{ borderTop: '1px solid #f1f3f5' }}>
                <td style={{ ...c.td, fontWeight: 600 }}>{it.produto}</td>
                <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{brl0(it.vendaA)}</td>
                <td style={{ ...c.td, textAlign: 'right', fontWeight: 700 }}>{brl0(it.vendaB)}</td>
                <td style={{ ...c.td, textAlign: 'right', fontWeight: 700, color: it.deltaPct == null ? '#64748b' : it.deltaPct >= 0 ? '#15803d' : '#C0392B' }}>{it.deltaPct == null ? (it.vendaB > 0 ? 'novo' : '—') : (it.deltaPct > 0 ? '+' : '') + it.deltaPct + '%'}</td>
              </tr>)}</tbody>
            </table></div>}
        </div>
      </div>}
    </div>
  );
}

// ── 🎯 Acompanhamento da equipe (supervisor E gerente) — cada colaborador × meta/super + indicadores ──
// Leitura (NÃO é o cadastro de metas, que fica em Premiações › Metas da equipe). Gestão escolhe
// rede/loja; gerente/subgerente fica travado na própria loja (o backend força a loja).
function AcompanhaEquipe({ API, usuario, loja, canal, escopo, gestao }) {
  const lojaEff = gestao ? loja : (usuario?.loja_id || loja);
  const [d, setD] = useState(null);
  const [ind, setInd] = useState(null); // indicadores reais da premiação (/vendas/indicador-realizado)
  const [carreg, setCarreg] = useState(false);
  // Acompanhamento de meta NÃO usa período livre: meta só faz sentido por DIA ou por MÊS. (Joe 2026-12-10)
  const [baseTempo, setBaseTempo] = useState('mes'); // 'mes' | 'dia'
  const [comp, setComp] = useState(() => new Date().toISOString().slice(0, 7)); // competência (mês da meta)
  const curMonth = new Date().toISOString().slice(0, 7);
  const diaHoje = new Date().toISOString().slice(0, 10);
  const ehMesAtual = comp === curMonth;
  const [cy, cm] = comp.split('-').map(Number);
  const ultDiaMes = String(new Date(cy, cm, 0).getDate()).padStart(2, '0');
  const diaRef = ehMesAtual ? diaHoje : `${comp}-${ultDiaMes}`; // 'dia': hoje (mês atual) ou último dia (mês passado)
  const per = baseTempo === 'dia' ? { ini: diaRef, fim: diaRef } : { ini: `${comp}-01`, fim: ehMesAtual ? diaHoje : `${comp}-${ultDiaMes}` };
  const compMA = { mes: cm, ano: cy };
  const carregar = useCallback(() => {
    setCarreg(true);
    API.get('/faturamento/metas-equipe', { params: { loja: lojaEff || undefined, canal, base: baseTempo, ini: per.ini, fim: per.fim } })
      .then(r => setD(r.data)).catch(() => setD(null)).finally(() => setCarreg(false));
    // indicadores reais só fazem sentido por LOJA (realizado × meta cadastrada por colaborador)
    if (lojaEff) API.get('/vendas/indicador-realizado', { params: { loja_id: lojaEff, mes: compMA.mes, ano: compMA.ano } }).then(r => setInd(r.data)).catch(() => setInd(null));
    else setInd(null);
  }, [API, lojaEff, canal, baseTempo, per.ini, per.fim, compMA.mes, compMA.ano]);
  useEffect(() => { carregar(); }, [carregar]);
  // Busca por nome + ordenação clicável (hooks SEMPRE no topo, antes de qualquer return). (Joe 2026-12-10)
  const [busca, setBusca] = useState('');
  // Drill da pessoa (Joe 2026-12-17): clicar na linha abre CMV/ticket/grupos; clicar num indicador
  // (PBM / Vitaminas / Campanhas) mostra os PRODUTOS que entraram nele — visão única na tela.
  const [exp, setExp] = useState(null);        // usuarioId expandido
  const [det, setDet] = useState({});          // usuarioId -> {grupos,resumo} | null(carregando)
  const [indSel, setIndSel] = useState({});    // usuarioId -> indicador selecionado (string|null)
  const [indItens, setIndItens] = useState({});// `${colaboradorId}|${indicador}` -> itens | null(carregando)
  const [perdoando, setPerdoando] = useState(null); // justificativa id em gravação (perdão no drill)
  const podePerdoar = PODE_PERDOAR.includes(usuario?.funcao);
  useEffect(() => { setExp(null); setDet({}); setIndSel({}); setIndItens({}); }, [comp, lojaEff, canal, baseTempo]);
  const vsAll = (d && d.vendedores) || [];
  const indColsAll = (ind && Array.isArray(ind.indicadores)) ? ind.indicadores : [];
  const indByColab = {}; // colaborador_id → valores{indicador:{realizado,nota}}
  ((ind && ind.colaboradores) || []).forEach(cb => { indByColab[cb.colaborador_id] = cb.valores || {}; });
  const indReal = (col, v) => { const val = v.colaboradorId != null && indByColab[v.colaboradorId] ? indByColab[v.colaboradorId][col.indicador] : null; return val && val.realizado != null ? Number(val.realizado) : null; };
  const rankFaixa = f => f === 'super' ? 3 : f === 'meta' ? 2 : f === 'abaixo' ? 1 : 0;
  // Estilo COMPACTO só desta tabela (cabe sem rolar pro lado). Joe 2026-12-17.
  const thC = { ...c.th, padding: '7px 8px', fontSize: 11.5 };
  const tdC = { ...c.td, padding: '7px 8px', fontSize: 12 };
  // Colunas enxutas: Meta e Super já aparecem como sublinha embaixo de "Venda"; Base prêmio vira
  // sublinha do "Prêmio". Assim tiramos 3 colunas sem perder informação. (Joe 2026-12-17)
  const colsOrd = [
    { k: 'nome', label: 'Vendedor', get: v => v.nome || '', tipo: 'txt' },
    { k: 'venda', label: 'Venda · meta/super', get: v => v.venda, tipo: 'num', right: true },
    { k: 'pct', label: '% meta', get: v => (v.pctMeta == null ? -1 : v.pctMeta), tipo: 'num', right: true },
    { k: 'faixa', label: 'Faixa', get: v => (v.metaVenda == null ? -1 : rankFaixa(v.faixa)), tipo: 'num', right: true },
    { k: 'premio', label: '🏆 Prêmio · base', get: v => v.premio || 0, tipo: 'num', right: true },
    ...indColsAll.map(col => ({ k: 'ind_' + col.indicador, label: col.label, tipo: 'num', right: true, _ind: col, get: v => { const r = indReal(col, v); return r == null ? -Infinity : r; } })),
  ];
  const buscaNorm = busca.trim().toLowerCase();
  const vsFiltrado = buscaNorm ? vsAll.filter(v => (v.nome || '').toLowerCase().includes(buscaNorm)) : vsAll;
  const { linhas: vsOrd, ordem, clicar, seta } = useOrdenavel(vsFiltrado, colsOrd, { col: 'venda', dir: 'desc' });
  if (carreg && !d) return <div style={c.card}>⏳ Carregando metas da equipe…</div>;
  // ERP fora: se não há NEM metas lançadas pra mostrar, só o aviso. Se há (offline), cai na tabela abaixo
  // mostrando as metas LANÇADAS com nome — a venda entra quando o ERP voltar. (Joe 2026-12-14)
  const temLista = !!(d && Array.isArray(d.vendedores) && d.vendedores.length);
  if (!d || (d.erp === false && !temLista)) return <div style={{ ...c.card, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa' }}>📡 <b>Sem conexão com o ERP no momento.</b> {d && d.metasLancadas ? <>As <b>{d.metasLancadas} metas lançadas continuam salvas</b> — só falta a venda do ERP pra comparar.</> : 'As metas lançadas continuam salvas.'} Assim que o ERP voltar, clique em <b>🔄 Atualizar</b> que o acompanhamento aparece (e passa a ficar salvo aqui mesmo offline).</div>;
  const offline = d.erp === false || d.offline;
  const vs = d.vendedores || [];
  const comMeta = vs.filter(v => v.metaVenda != null);
  const bSuper = vs.filter(v => v.bateuSuper).length;
  const bMeta = vs.filter(v => v.bateuMeta && !v.bateuSuper).length;
  const abaixo = vs.filter(v => v.metaVenda != null && v.venda != null && !v.bateuMeta && !v.bateuSuper).length;
  const aguardando = vs.filter(v => v.aguardando).length;
  const semMeta = vs.length - comMeta.length;
  const premioTot = vs.reduce((a, v) => a + (v.premio || 0), 0);
  const faixaBadge = f => { const m = { abaixo: ['Abaixo', '#B7791F', '#fdf4e7'], meta: ['Bateu meta', '#15803d', '#eafaf1'], super: ['🏆 Super', '#7c3aed', '#f3edfd'] }[f] || ['—', '#94a3b8', '#f1f5f9']; return <span style={{ background: m[2], color: m[1], borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap' }}>{m[0]}</span>; };
  // ── INDICADORES REAIS da premiação (identificação/vitaminas/PBM/campanhas/PDV+) ── (indColsAll/indByColab já no topo)
  const indCols = indColsAll;
  const fmtIndReal = (col, v) => { if (v == null || v === '') return '—'; const perc = !col.unidade || /perc|%/i.test(col.unidade); return perc ? (Math.round(v * 10) / 10) + '%' : num(v); };
  // célula de um indicador real p/ um vendedor (casando por colaboradorId). Todos "maior melhor".
  const indRealTd = (col, colabId) => {
    const val = colabId != null && indByColab[colabId] ? indByColab[colabId][col.indicador] : null;
    if (!val || val.realizado == null) return <td key={col.indicador} style={{ ...tdC, textAlign: 'right', color: '#cbd5e1' }}>—</td>;
    const meta = col.meta_colaborador != null && col.meta_colaborador !== '' ? Number(col.meta_colaborador) : null;
    const ok = meta == null ? null : Number(val.realizado) >= meta;
    const cor = ok == null ? '#334' : ok ? '#15803d' : '#C0392B';
    return <td key={col.indicador} style={{ ...tdC, textAlign: 'right' }}>
      <div style={{ fontWeight: 700, color: cor }}>{fmtIndReal(col, val.realizado)}{ok != null ? (ok ? ' ✓' : ' ▲') : ''}</div>
      {meta != null && <div style={{ fontSize: 9.5, color: '#94a3b8' }}>meta ≥ {fmtIndReal(col, meta)}</div>}
    </td>;
  };
  // ── Drill da pessoa: CMV/ticket/grupos + chips de indicador clicáveis (itens de PBM/vitaminas/campanha)
  const DETALHAVEIS = { identificacao: '📇 Identificação — vendas SEM cliente no cupom', pbm: '💊 PBM — itens que saíram FORA do PBM', vitaminas: '💊 Vitaminas — itens vendidos', campanha: '🎯 Campanhas — produtos vendidos', conduta: '🧭 Conduta — ocorrências lançadas' };
  const abrirPessoa = (v) => {
    const id = v.usuarioId;
    if (exp === id) return setExp(null);
    setExp(id);
    if (id != null && det[id] === undefined) {
      setDet(m => ({ ...m, [id]: null }));
      API.get('/faturamento/vendedor-grupos', { params: { vendedor: id, loja: lojaEff || '', canal, ini: per.ini, fim: per.fim } })
        .then(r => setDet(m => ({ ...m, [id]: { grupos: r.data.grupos || [], resumo: r.data.resumo || null } })))
        .catch(() => setDet(m => ({ ...m, [id]: { grupos: [], resumo: null } })));
    }
  };
  const abrirIndicador = (v, indicador) => {
    const novo = (indSel[v.usuarioId] === indicador) ? null : indicador;
    setIndSel(m => ({ ...m, [v.usuarioId]: novo }));
    if (novo && v.colaboradorId != null) {
      const key = `${v.colaboradorId}|${novo}`;
      if (indItens[key] === undefined) {
        setIndItens(m => ({ ...m, [key]: null }));
        API.get('/vendas/itens-indicador-equipe', { params: { colaborador_id: v.colaboradorId, indicador: novo, mes: compMA.mes, ano: compMA.ano } })
          .then(r => setIndItens(m => ({ ...m, [key]: r.data.itens || [] })))
          .catch(() => setIndItens(m => ({ ...m, [key]: [] })));
      }
    }
  };
  const perdoarDrill = (v, jus) => {
    setPerdoando(jus.id);
    API.post('/vendas/pbm-perdoar', { id: jus.id, perdoar: !jus.perdoado })
      .then(() => API.get('/vendas/itens-indicador-equipe', { params: { colaborador_id: v.colaboradorId, indicador: 'pbm', mes: compMA.mes, ano: compMA.ano } }))
      .then(r => setIndItens(m => ({ ...m, [`${v.colaboradorId}|pbm`]: r.data.itens || [] })))
      .catch(() => {}).finally(() => setPerdoando(null));
  };
  const drillPessoa = (v) => {
    const dd = det[v.usuarioId];
    const selInd = indSel[v.usuarioId] || null;
    const itens = selInd && v.colaboradorId != null ? indItens[`${v.colaboradorId}|${selInd}`] : undefined;
    const vals = (v.colaboradorId != null && indByColab[v.colaboradorId]) || {};
    return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        {dd === null ? <span style={{ fontSize: 12, color: '#94a3b8' }}>⏳ carregando vendas por grupo…</span>
          : dd && dd.resumo ? <>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 7 }}>
              {[['Venda', brl0(dd.resumo.venda), '#0d6b5e'], ['CMV', dd.resumo.cmv != null ? dd.resumo.cmv + '%' : '—', cmvCor(dd.resumo.cmv)], ['Ticket médio', dd.resumo.ticket != null ? brl(dd.resumo.ticket) : '—', '#334'], ['Cupons', num(dd.resumo.cupons), '#334'], ['Unidades', num(dd.resumo.unidades), '#334']].map(([l, vv, cor]) => <span key={l} style={{ fontSize: 11.5, color: '#64748b' }}>{l} <b style={{ color: cor }}>{vv}</b></span>)}
            </div>
            {dd.grupos.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 6 }}>
              {dd.grupos.slice(0, 12).map(g => <div key={g.grupo} style={{ border: '1px solid #eef1f4', borderRadius: 9, padding: '6px 9px', background: '#fff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b style={{ fontSize: 12 }}>{g.grupo}</b><span style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>{g.pct}%</span></div>
                <div style={{ fontSize: 11.5, color: '#334' }}>{brl0(g.venda)}</div>
                <div style={{ fontSize: 10.5, color: '#64748b' }}>CMV <b style={{ color: cmvCor(g.cmv) }}>{g.cmv != null ? g.cmv + '%' : '—'}</b> · {num(g.unidades)} un</div>
              </div>)}
            </div>}
          </> : <span style={{ fontSize: 12, color: '#94a3b8' }}>Sem vendas por grupo no período (ou ERP indisponível).</span>}
      </div>
      {indCols.length > 0 && <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
        {indCols.map(col => {
          const val = vals[col.indicador]; const meta = col.meta_colaborador != null && col.meta_colaborador !== '' ? Number(col.meta_colaborador) : null;
          const real = val && val.realizado != null ? Number(val.realizado) : null;
          const ok = (real == null || meta == null) ? null : real >= meta;
          const clicavel = !!DETALHAVEIS[col.indicador]; const ativo = selInd === col.indicador;
          return <div key={col.indicador} onClick={clicavel ? () => abrirIndicador(v, col.indicador) : undefined}
            style={{ border: '1px solid ' + (ativo ? '#0E7C5A' : ok === false ? '#f3c6c0' : '#e8edf0'), background: ativo ? '#eaf6f1' : ok === false ? '#fdf3f1' : '#fff', borderRadius: 9, padding: '6px 10px', minWidth: 88, cursor: clicavel ? 'pointer' : 'default' }}>
            <div style={{ fontSize: 10.5, color: '#64748b' }}>{col.label}{clicavel ? (ativo ? ' ▾' : ' ▸') : ''}</div>
            <div style={{ fontSize: 13, fontWeight: 800, color: ok == null ? '#334' : ok ? '#15803d' : '#C0392B' }}>{real == null ? '—' : fmtIndReal(col, real)}{ok != null ? (ok ? ' ✓' : ' ▲') : ''}</div>
            {meta != null && <div style={{ fontSize: 9.5, color: '#94a3b8' }}>meta ≥ {fmtIndReal(col, meta)}</div>}
          </div>;
        })}
      </div>}
      {selInd && <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: 8 }}>
        <div style={{ fontSize: 11.5, fontWeight: 800, color: '#334', marginBottom: 5 }}>{DETALHAVEIS[selInd]}</div>
        {itens === null || itens === undefined ? <span style={{ fontSize: 12, color: '#94a3b8' }}>⏳ carregando itens…</span>
          : itens.length === 0 ? <span style={{ fontSize: 12, color: '#15803d' }}>{selInd === 'pbm' ? '✓ Nenhum item fora do PBM no mês.' : selInd === 'conduta' ? '✓ Nenhuma ocorrência no mês.' : selInd === 'identificacao' ? '✓ Todas as vendas saíram com cliente identificado.' : 'Nenhum item no período (ou ERP indisponível).'}</span>
          : (() => {
              const totDed = itens.reduce((a, it) => a + (it.deducao || 0), 0);
              const totVal = itens.reduce((a, it) => a + (it.valor || 0), 0);
              const totUn = itens.reduce((a, it) => a + (it.quantidade || 0), 0);
              const header = selInd === 'conduta' ? `${itens.length} ${itens.length === 1 ? 'ocorrência' : 'ocorrências'} · −${totDed} pts`
                : selInd === 'identificacao' ? `${itens.length} ${itens.length === 1 ? 'venda' : 'vendas'} sem cliente · ${brl(totVal)}`
                : `${itens.length} ${itens.length === 1 ? 'item' : 'itens'} · ${num(totUn)} un · ${brl(totVal)}`;
              return <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>{header}</div>
                {itens.slice(0, 60).map(it => { const jus = it.justificativa; const perd = jus && jus.perdoado; return (
                  <div key={it.itemid} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 9px', borderRadius: 8, background: perd ? '#e3f5ec' : '#fff', border: '1px solid ' + (perd ? '#bfe6d1' : '#eef1f4') }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{it.produto || '—'}{selInd !== 'conduta' && it.quantidade > 1 ? ' ×' + it.quantidade : ''}{' '}
                        {selInd === 'conduta' ? <span style={{ color: '#C0392B', fontWeight: 700 }}>−{it.deducao || 0} pts</span> : <span style={{ color: '#94a3b8', fontWeight: 400 }}>· {brl(it.valor)}</span>}</div>
                      <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{it.data ? it.data.slice(8, 10) + '/' + it.data.slice(5, 7) : ''}{selInd === 'pbm' ? (jus ? ' · justificou: ' + (jus.motivo || 'sem motivo') + (perd ? ' · ✓ perdoado' : '') : ' · sem justificativa') : ''}{selInd === 'conduta' && it.obs ? ' · ' + it.obs : ''}</div>
                    </div>
                    {selInd === 'pbm' && (jus && podePerdoar
                      ? <button onClick={(e) => { e.stopPropagation(); perdoarDrill(v, jus); }} disabled={perdoando === jus.id}
                          style={{ border: 0, borderRadius: 8, padding: '6px 11px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', background: perd ? '#fff' : '#0E7C5A', color: perd ? '#b45309' : '#fff', boxShadow: perd ? 'inset 0 0 0 1px #f0c38a' : 'none', opacity: perdoando === jus.id ? .6 : 1 }}>
                          {perdoando === jus.id ? '…' : perd ? 'Desfazer' : 'Perdoar'}</button>
                      : <span style={{ fontSize: 10.5, color: perd ? '#15803d' : jus ? '#B7791F' : '#cbd5e1', whiteSpace: 'nowrap' }}>{perd ? 'perdoado' : jus ? 'justificado' : 'sem justif.'}</span>)}
                  </div>); })}
                {itens.length > 60 && <div style={{ fontSize: 10.5, color: '#94a3b8' }}>… e mais {itens.length - 60} itens</div>}
              </div>;
            })()}
      </div>}
    </div>;
  };
  return (
    <div>
      {d.cache && d.cache.stale && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 10, padding: '8px 12px', marginBottom: 10, fontSize: 12.5, fontWeight: 600 }}>📴 ERP fora agora — mostrando os últimos dados salvos{d.cache.atualizado_em ? ` (última conexão: ${qdoBR(d.cache.atualizado_em)})` : ''}. As metas cadastradas continuam valendo.</div>}
      {offline && !(d.cache && d.cache.stale) && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 10, padding: '8px 12px', marginBottom: 10, fontSize: 12.5, fontWeight: 600 }}>📡 ERP fora agora — mostrando as <b>metas lançadas</b>. A venda de cada vendedor entra assim que o ERP voltar (clique em <b>🔄 Atualizar</b>).</div>}
      <div style={c.card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>🎯 Metas da equipe <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— cada colaborador × meta, super meta e indicadores</span></div>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: '#64748b' }}>{d.travadoNaLoja ? '🏪 ' + (d.loja_nome || 'sua loja') : escopo}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
          <div style={{ display: 'inline-flex', border: '1px solid #e3e8ea', borderRadius: 9, overflow: 'hidden' }}>
            {[['mes', '📅 Mês'], ['dia', '📆 Dia']].map(([k, l]) => <button key={k} onClick={() => setBaseTempo(k)} style={{ padding: '6px 13px', fontSize: 12.5, fontWeight: 700, border: 'none', cursor: 'pointer', background: baseTempo === k ? '#0E7C5A' : '#fff', color: baseTempo === k ? '#fff' : '#475569' }}>{l}</button>)}
          </div>
          <label style={{ fontSize: 12, color: '#64748b', display: 'inline-flex', gap: 6, alignItems: 'center' }}>competência<input type="month" value={comp} onChange={e => setComp(e.target.value || curMonth)} style={{ ...c.inp, padding: '5px 7px' }} /></label>
          <span style={{ fontSize: 11.5, color: '#94a3b8' }}>{baseTempo === 'dia'
            ? `venda de ${ehMesAtual ? 'HOJE' : 'um dia do mês'} × meta do dia (meta mensal ÷ ${d.dias_mes || 30} dias)`
            : `venda do MÊS × meta mensal${ehMesAtual ? ' (acumulado até hoje)' : ''}`}</span>
          <button onClick={carregar} disabled={carreg} style={{ ...c.inp, marginLeft: 'auto', cursor: carreg ? 'wait' : 'pointer', fontWeight: 700 }}>{carreg ? '⏳ Atualizando…' : '🔄 Atualizar'}</button>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
          <Stat label="🏆 Bateram a SUPER" valor={num(bSuper)} cor="#7c3aed" />
          <Stat label="✓ Bateram a meta" valor={num(bMeta)} cor="#15803d" />
          {offline ? <Stat label="⏳ Aguardando venda" valor={num(aguardando)} sub="ERP fora" cor="#B7791F" />
                   : <Stat label="▲ Abaixo da meta" valor={num(abaixo)} cor="#B7791F" />}
          <Stat label="Sem meta definida" valor={num(semMeta)} sub={semMeta ? 'definir em 🎯 Metas' : ''} />
          <Stat label="Prêmio estimado (soma)" valor={offline ? '—' : brl0(premioTot)} cor="#0d6b5e" />
        </div>
      </div>
      <div style={c.card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔎 Buscar colaborador por nome…" style={{ ...c.inp, maxWidth: 300, flex: '1 1 220px' }} />
          <span style={{ fontSize: 11.5, color: '#94a3b8' }}>{vsOrd.length} de {vsAll.length}{busca ? ' (filtrado)' : ''} · clique num título pra ordenar</span>
        </div>
        {lojaEff && ind === null && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 9, padding: '7px 11px', marginBottom: 10, fontSize: 12, fontWeight: 600 }}>⚠️ Os <b>indicadores por colaborador</b> (identificação, PBM, vitaminas, campanhas, PDV+) não carregaram agora — o ERP estava ocupado. Clique em <b>🔄 Atualizar</b> em instantes; as colunas voltam quando o ERP responder.</div>}
        {vsAll.length === 0 ? <div style={{ fontSize: 13, color: '#94a3b8' }}>Sem vendedores com venda no período.</div> :
         vsOrd.length === 0 ? <div style={{ fontSize: 13, color: '#94a3b8' }}>Nenhum colaborador com “{busca}”.</div> :
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>
            {colsOrd.map(col => <ThOrd key={col.k} c={col} ordem={ordem} clicar={clicar} seta={seta} base={{ ...thC, whiteSpace: col._ind ? 'normal' : 'nowrap', ...(col._ind ? { maxWidth: 72, lineHeight: 1.1 } : {}) }} />)}
          </tr></thead>
          <tbody>{vsOrd.map(v => (
            <React.Fragment key={v.usuarioId}>
            <tr onClick={() => abrirPessoa(v)} style={{ borderTop: '1px solid #f1f3f5', cursor: 'pointer', background: exp === v.usuarioId ? '#eef7f3' : v.bateuSuper ? '#faf7ff' : v.bateuMeta ? '#f3faf6' : '#fff' }}>
              <td style={{ ...tdC, fontWeight: 600, maxWidth: 160 }}>{exp === v.usuarioId ? '▾ ' : '▸ '}{v.nome}
                {v.perfumista && <span title="Perfumista — meta e venda de perfumaria (mês)" style={{ marginLeft: 6, background: '#fdf2fb', color: '#9d174d', border: '1px solid #fbcfe8', borderRadius: 6, padding: '1px 6px', fontSize: 10, fontWeight: 800, whiteSpace: 'nowrap' }}>💄 perfumista</span>}
                {v.perfSemMeta && <span style={{ marginLeft: 6, fontSize: 10, color: '#B7791F', fontWeight: 600 }}>— sem meta de perfumista lançada</span>}</td>
              <td style={{ ...tdC, textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>{v.aguardando ? <span style={{ color: '#cbd5e1' }}>—</span> : brl0(v.venda)}
                {v.perfBaseMes && <div style={{ fontSize: 9.5, color: '#9d174d', fontWeight: 700 }}>💄 perfumaria (mês): {v.vendaPerfumaria != null ? brl0(v.vendaPerfumaria) : '—'}</div>}
                {(v.metaVenda != null || v.metaSuper != null) && <div style={{ fontSize: 9.5, color: '#94a3b8', fontWeight: 400 }}>{v.perfBaseMes ? 'meta perfumaria ' : 'meta '}{v.metaVenda != null ? brl0(v.metaVenda) : '—'} · super {v.metaSuper != null ? brl0(v.metaSuper) : '—'}</div>}
              </td>
              <td style={{ ...tdC, textAlign: 'right', fontWeight: 700, color: v.bateuSuper ? '#7c3aed' : v.bateuMeta ? '#15803d' : v.pctMeta != null ? '#B7791F' : '#cbd5e1' }}>{v.pctMeta != null ? v.pctMeta + '%' : '—'}</td>
              <td style={{ ...tdC, textAlign: 'right' }}>{v.metaVenda != null ? faixaBadge(v.faixa) : <span style={{ fontSize: 11, color: '#cbd5e1' }}>sem meta</span>}</td>
              <td style={{ ...tdC, textAlign: 'right', fontWeight: 800, color: '#0d6b5e', whiteSpace: 'nowrap' }} title="Prêmio = faixa % × Base prêmio (venda dos itens do plano 'Premiação')">{v.aguardando ? <span style={{ color: '#cbd5e1' }}>—</span> : brl0(v.premio)}<div style={{ fontSize: 9.5, color: '#94a3b8', fontWeight: 400 }}>{v.faixaPct != null ? v.faixaPct + '% da base' : 'aguardando'}{v.premiacaoBase ? ' · base ' + brl0(v.premiacaoBase) : ''}</div></td>
              {indCols.map(col => indRealTd(col, v.colaboradorId))}
            </tr>
            {exp === v.usuarioId && <tr><td colSpan={colsOrd.length} style={{ background: '#f8fafc', padding: '10px 12px', borderTop: '1px solid #e8eef0' }}>{drillPessoa(v)}</td></tr>}
            </React.Fragment>))}</tbody>
        </table></div>}
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>💡 O prêmio é a faixa % aplicada sobre a <b>Base prêmio</b> (venda dos itens do plano de remuneração <b>“Premiação”</b> no ERP) — <b>não</b> sobre a venda total. A meta/super só define a FAIXA: abaixo {d.faixas.base}% · bateu a meta {d.faixas.meta}% · bateu a super {d.faixas.super}% (Cadastros › Premiação). ✓ = indicador na meta · ▲ = fora. Venda/meta/super vêm da aba <b>🎯 Metas</b>; indicadores (identificação, vitaminas, PBM, campanhas, PDV+) de <b>Premiações › Indicadores</b>. <b>Clique num colaborador</b> pra abrir CMV, ticket médio, vendas por grupo e, clicando no indicador, os <b>produtos</b> de PBM (fora)/vitaminas/campanhas.{!lojaEff && indCols.length === 0 ? ' Selecione uma loja para ver os indicadores por colaborador.' : ''}</div>
      </div>
      {(d.caixas || []).length > 0 && <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>🧾 Caixas — premiação por kits <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— unidades de kit no mês × faixa{d.kitCfg ? <> (≥ {num(d.kitCfg.min)} un = {brl0(d.kitCfg.alto)} · abaixo = {brl0(d.kitCfg.baixo)})</> : ''}</span></div>
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>{['Caixa', 'Kits (un)', 'Faixa', '🏆 Prêmio', 'Falta p/ faixa cheia'].map((h, i) => <th key={h} style={{ ...c.th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>{d.caixas.map(cx => { const faltam = Math.max(0, ((d.kitCfg && d.kitCfg.min) || 0) - cx.kits_qtd); return (
            <tr key={cx.colaborador_id} style={{ borderTop: '1px solid #f1f3f5', background: cx.faixa === 'alto' ? '#f3faf6' : '#fff' }}>
              <td style={{ ...c.td, fontWeight: 600 }}>{cx.nome}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 700 }}>{num(cx.kits_qtd)}</td>
              <td style={{ ...c.td, textAlign: 'right' }}>{cx.faixa == null ? <span style={{ fontSize: 11, color: '#cbd5e1' }}>sem kits</span> : <span style={{ background: cx.faixa === 'alto' ? '#eafaf1' : '#fdf4e7', color: cx.faixa === 'alto' ? '#15803d' : '#B7791F', borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 800 }}>{cx.faixa === 'alto' ? '≥ ' + num((d.kitCfg && d.kitCfg.min)) + ' un' : 'abaixo'}</span>}</td>
              <td style={{ ...c.td, textAlign: 'right', fontWeight: 800, color: '#0d6b5e' }}>{brl0(cx.premio)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: cx.faixa === 'alto' ? '#15803d' : faltam > 0 ? '#B7791F' : '#64748b' }}>{cx.faixa === 'alto' ? '✓ faixa cheia' : faltam > 0 ? num(faltam) + ' un' : '—'}</td>
            </tr>); })}</tbody>
        </table></div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>💡 Mesma regra do fechamento (Pagamento): kits do mês × faixa. As faixas/valores são cadastráveis no fechamento; o valor aqui é estimativa ao vivo do ERP.</div>
      </div>}
    </div>
  );
}

// ── 📍 Identificação (gerente): % identificado por vendedor + alerta de CPF repetido (ERP) ──
// Cada gerente vê SÓ a própria loja (o backend trava); gestão escolhe loja/rede no seletor de cima.
// Alerta padrão: mesmo CPF usado por um vendedor ≥ N vezes no mês (default 10). (Joe 2026-12-14)
function IdentificacaoView({ API, usuario, loja, gestao, escopo }) {
  const curMonth = new Date().toISOString().slice(0, 7);
  const [comp, setComp] = useState(curMonth);
  const [min, setMin] = useState('10');
  const [d, setD] = useState(null);
  const [carreg, setCarreg] = useState(false);
  const ehMesAtual = comp === curMonth;
  const [cy, cm] = comp.split('-').map(Number);
  const ultDia = String(new Date(cy, cm, 0).getDate()).padStart(2, '0');
  const ini = `${comp}-01`, fim = ehMesAtual ? new Date().toISOString().slice(0, 10) : `${comp}-${ultDia}`;
  const lojaParam = gestao ? (loja || undefined) : undefined; // gerente: o backend trava na loja dele
  const carregar = useCallback((forcar) => {
    setCarreg(true);
    API.get('/faturamento/identificacao', { params: { loja: lojaParam, ini, fim, min, forcar: forcar ? 1 : undefined } })
      .then(r => setD(r.data)).catch(() => setD(null)).finally(() => setCarreg(false));
  }, [API, lojaParam, ini, fim, min]);
  useEffect(() => { carregar(false); }, [carregar]);
  const vends = (d && d.vendedores) || [];
  const vOrd = vends.slice().sort((a, b) => a.pct - b.pct || b.total - a.total); // pior % primeiro (os que o gerente cobra)
  const nAbaixo = vends.filter(v => v.abaixo).length;
  const rep = (d && d.repetidos) || [];
  const proprio = (d && d.resumo && d.resumo.proprioCpf) || 0;
  const corPct = p => p >= 95 ? '#7c3aed' : p >= (d?.media || 0) ? '#15803d' : '#B7791F'; // ≥95% forçada; abaixo da média = atenção
  return (
    <div>
      {d && d.cache && d.cache.stale && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 10, padding: '8px 12px', marginBottom: 10, fontSize: 12.5, fontWeight: 600 }}>📴 ERP fora agora — mostrando os <b>últimos dados salvos</b>{d.cache.atualizado_em ? ` (última conexão: ${qdoBR(d.cache.atualizado_em)})` : ''}. Quando o ERP voltar, clique em <b>🔄 Atualizar</b>.</div>}
      <div style={c.card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>📍 Identificação {d && d.fonte === 'trivio' && <span title="Índice oficial de identificação do cliente, por loja, vindo do Trivio (mesmo número do painel do Trivio) — não o CPF digitado no cupom do ERP." style={{ marginLeft: 2, background: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe', borderRadius: 6, padding: '1px 7px', fontSize: 10.5, fontWeight: 800 }}>índice Trivio</span>} <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— % de vendas com cliente identificado por vendedor + alerta de CPF repetido</span></div>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: '#64748b' }}>{d && d.travadoNaLoja ? '🏪 ' + (d.loja_nome || 'sua loja') : escopo}</span>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 8 }}>
          <label style={c.fld}>Competência<input type="month" value={comp} onChange={e => setComp(e.target.value || curMonth)} style={{ ...c.inp, padding: '5px 7px' }} /></label>
          <label style={c.fld} title="Acima disso, um mesmo CPF usado pelo vendedor no mês já vira alerta.">Alerta: CPF usado +de<input type="number" min="2" value={min} onChange={e => setMin(e.target.value)} style={{ ...c.inp, width: 70 }} />× no mês</label>
          <button onClick={() => carregar(true)} disabled={carreg} style={{ ...c.inp, cursor: carreg ? 'wait' : 'pointer', fontWeight: 700 }}>{carreg ? '⏳ Atualizando…' : '🔄 Atualizar'}</button>
        </div>
      </div>
      {carreg && !d && <div style={c.card}>⏳ Apurando no ERP…</div>}
      {!carreg && (!d || d.erp === false) && <div style={{ ...c.card, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa' }}>📡 <b>Sem conexão com o ERP e sem dados salvos ainda.</b> Assim que o ERP conectar uma vez, a identificação fica guardada e aparece aqui mesmo offline. Tente <b>🔄 Atualizar</b> em instantes.</div>}
      {d && d.erp !== false && <>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <Stat label="Vendas no período" valor={num(d.total)} />
          <Stat label="Identificadas" valor={`${num(d.ident)} · ${d.pct || 0}%`} cor="#15803d" />
          <Stat label="Não identificadas" valor={`${num(d.naoIdent)} · ${Math.max(0, 100 - (d.pct || 0)).toFixed(0)}%`} cor="#B7791F" />
          <Stat label="⚠️ Usam o próprio CPF" valor={num(proprio)} cor="#C0392B" sub="vendedor se auto-identificando" />
          <Stat label="▲ Abaixo da média" valor={num(nAbaixo)} sub="vendedores a cobrar" />
        </div>
        {rep.length > 0 && <div style={{ ...c.card, border: '1px solid #fecaca', background: '#fff5f5' }}>
          <div style={{ fontWeight: 800, fontSize: 13.5, color: '#b91c1c', marginBottom: 4 }}>🚨 Alerta — mesmo CPF usado +de {d.minVezes}× no mês</div>
          <p style={{ fontSize: 11.5, color: '#7f1d1d', margin: '0 0 10px' }}>Vendedor × cliente que mais se repetem — sinal de identificação "furada". <b style={{ color: '#b91c1c' }}>Linha vermelha</b> = o vendedor usou o <b>próprio CPF</b>.</p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ textAlign: 'left', color: '#64748b', borderBottom: '2px solid #fecaca' }}>{['Vendedor', 'Cliente (CPF)', 'Vezes', '% das vendas dele'].map((h, i) => <th key={h} style={{ padding: '7px 9px', textAlign: i >= 2 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
              <tbody>
                {rep.map((r, i) => <tr key={i} style={{ borderBottom: '1px solid #fee2e2', background: r.proprio ? '#fee2e2' : 'transparent' }}>
                  <td style={{ padding: '7px 9px', fontWeight: 700, color: r.proprio ? '#b91c1c' : '#334' }}>{r.vendedor}{r.proprio ? ' · 🪪 próprio CPF' : ''}</td>
                  <td style={{ padding: '7px 9px', color: '#64748b' }}>{r.cliente}{r.cpf ? ` · ${r.cpf}` : ''}</td>
                  <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 800, color: '#b91c1c' }}>{num(r.vezes)}×</td>
                  <td style={{ padding: '7px 9px', textAlign: 'right', color: '#64748b' }}>{r.pct}%</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </div>}
        <div style={c.card}>
          <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 4 }}>👤 Por vendedor — % identificado <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— pior primeiro (os que estão abaixo da média {d.media || 0}%)</span></div>
          <p style={{ fontSize: 11.5, color: '#94a3b8', margin: '0 0 10px' }}>Abaixo da média = oportunidade de cobrar. ≥95% (roxo) pode ser identificação forçada.</p>
          {vOrd.length === 0 ? <div style={{ fontSize: 13, color: '#94a3b8' }}>Sem vendas no período.</div> : <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ textAlign: 'left', color: '#64748b', borderBottom: '2px solid #eef1f4' }}>{['Vendedor', 'Vendas', 'Identif.', '% identificado', ''].map((h, i) => <th key={i} style={{ padding: '7px 9px', textAlign: i >= 1 && i <= 3 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
              <tbody>
                {vOrd.map((v, i) => { const w = Math.max(2, Math.min(100, v.pct)); return <tr key={v.cod || i} style={{ borderBottom: '1px solid #f4f6f8' }}>
                  <td style={{ padding: '7px 9px', fontWeight: 600 }}>{v.vendedor}{v.abaixo ? <span style={{ marginLeft: 6, fontSize: 10.5, color: '#B7791F', fontWeight: 700 }}>▲ abaixo</span> : ''}</td>
                  <td style={{ padding: '7px 9px', textAlign: 'right', color: '#64748b' }}>{num(v.total)}</td>
                  <td style={{ padding: '7px 9px', textAlign: 'right', color: '#64748b' }}>{num(v.ident)}</td>
                  <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 800, color: corPct(v.pct) }}>{v.pct}%</td>
                  <td style={{ padding: '7px 9px', width: 120 }}><div style={{ background: '#f1f5f9', borderRadius: 6, height: 10 }}><div style={{ width: w + '%', height: '100%', background: corPct(v.pct), borderRadius: 6 }} /></div></td>
                </tr>; })}
              </tbody>
            </table>
          </div>}
        </div>
      </>}
    </div>
  );
}

// ── 🏆 Campanhas (supervisor): como cada LOJA está na campanha + pódio por loja ──
function CampanhasSupervisor({ API }) {
  const [comps, setComps] = useState(null);
  const [sel, setSel] = useState('');
  const [rank, setRank] = useState(null);
  const [carreg, setCarreg] = useState(false);
  const [expLoja, setExpLoja] = useState(null);
  useEffect(() => { API.get('/competicoes', { params: { status: 'ativa' } }).then(r => { const cs = r.data.competicoes || []; setComps(cs); setSel(s => s || (cs[0] ? cs[0].id : '')); }).catch(() => setComps([])); }, [API]);
  const carregarRank = useCallback((forcar) => { if (!sel) { setRank(null); return; } setCarreg(true); setExpLoja(null); API.get(`/competicoes/${sel}/ranking`, { params: forcar ? { forcar: 1 } : {} }).then(r => setRank(r.data)).catch(() => setRank(null)).finally(() => setCarreg(false)); }, [API, sel]);
  useEffect(() => { carregarRank(false); }, [carregarRank]);
  if (comps === null) return <div style={c.card}>⏳ Carregando campanhas…</div>;
  if (!comps.length) return <div style={c.card}>Nenhuma campanha ativa no momento. Crie em <b>🏆 Premiações › Gamificação</b>.</div>;
  const compSel = comps.find(x => x.id === sel);
  const medida = (rank && rank.competicao && rank.competicao.medida) || (compSel && compSel.medida) || 'unidades';
  const val = it => medida === 'valor' ? it.rs : it.un;
  const fmtVal = v => medida === 'valor' ? brl0(v) : num(v) + ' un';
  const podios = (rank && rank.vendedor_loja) || []; // pódio por loja
  const podioDe = lojaId => { const p = podios.find(x => x.loja_id === lojaId); return (p && p.itens) || []; };
  // ranking de lojas: usa `gerente` (ranking de lojas) se houver; senão deriva somando o pódio por loja.
  const lojas = (() => {
    if (rank && rank.gerente && rank.gerente.length) return rank.gerente;
    return podios.map(p => ({ loja_id: p.loja_id, loja_nome: p.loja_nome,
      un: p.itens.reduce((a, x) => a + (x.un || 0), 0), rs: p.itens.reduce((a, x) => a + (x.rs || 0), 0),
      premio: p.itens.reduce((a, x) => a + (x.premio || 0), 0) })).sort((a, b) => val(b) - val(a));
  })();
  const maxV = Math.max(1, ...lojas.map(val));
  // Escopo da campanha: 'rede' = PÓDIO ÚNICO (1 ranking de todos os vendedores da rede) · 'loja' = pódio por loja.
  const escopoComp = (rank && rank.escopo) || (rank && rank.competicao && rank.competicao.escopo) || (compSel && compSel.escopo) || 'loja';
  const rede = (rank && rank.vendedor_rede) || []; // pódio único (rede) — prêmio já por posição na rede
  const maxR = Math.max(1, ...rede.map(val));
  const medal = ['🥇', '🥈', '🥉'];
  const dBR = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
  return (
    <div>
      <div style={{ ...c.card, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>🏆 Campanhas ativas</div>
        <select value={sel} onChange={e => setSel(e.target.value)} style={{ ...c.inp, minWidth: 240 }}>
          {comps.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
        {compSel && <span style={{ fontSize: 12, color: '#64748b' }}>{compSel.vinculo_label || 'livre'} · {dBR(compSel.periodo_ini)}–{dBR(compSel.periodo_fim)} · por {medida === 'valor' ? 'R$' : 'unidade'}</span>}
        <button onClick={() => carregarRank(true)} disabled={carreg} style={{ ...c.inp, marginLeft: 'auto', cursor: carreg ? 'wait' : 'pointer', fontWeight: 700 }}>{carreg ? '⏳ Atualizando…' : '🔄 Atualizar'}</button>
      </div>
      {rank && rank.cache && rank.cache.stale && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 10, padding: '8px 12px', marginBottom: 12, fontSize: 12.5, fontWeight: 600 }}>📴 ERP fora agora — mostrando a <b>última apuração salva</b>{rank.cache.atualizado_em ? ` (até ${qdoBR(rank.cache.atualizado_em)})` : ''}. Quando o ERP voltar, clique em <b>🔄 Atualizar</b>.</div>}
      {carreg && !rank && <div style={c.card}>⏳ Apurando no ERP…</div>}
      {!carreg && !rank && <div style={{ ...c.card, color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa' }}>📡 <b>Sem conexão com o ERP e sem apuração salva ainda.</b> Assim que o ERP conectar uma vez, o ranking fica guardado e aparece aqui mesmo offline. Tente <b>🔄 Atualizar</b> em instantes.</div>}
      {rank && rank.erro && <div style={c.card}>⚠️ {rank.erro}</div>}
      {rank && !rank.erro && escopoComp === 'rede' && <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>🏆 Pódio da rede <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— ranking único de todos os vendedores da rede (quem está em 1º e 2º no geral)</span></div>
        {rede.length === 0 ? <div style={{ fontSize: 13, color: '#94a3b8' }}>Sem vendas nesta campanha ainda.</div> :
          rede.slice(0, 20).map((v, i) => { const w = val(v) / maxR * 100; return (
          <div key={v.colaborador_id || i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, opacity: v.qualificou === false ? .55 : 1 }}>
            <span style={{ width: 28, fontSize: 13, textAlign: 'right' }}>{medal[i] || (i + 1) + 'º'}</span>
            <span style={{ width: 200, fontSize: 12.5, color: '#334', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.nome}{v.loja_nome ? <span style={{ color: '#94a3b8', fontWeight: 400 }}> · {v.loja_nome}</span> : ''}</span>
            <div style={{ flex: 1, background: '#f1f5f9', borderRadius: 6, height: 22, position: 'relative', minWidth: 140 }}>
              <div style={{ width: Math.max(w, 1) + '%', height: '100%', background: i === 0 ? '#0E7C5A' : i <= 2 ? '#2E9B7A' : '#7FB7A3', borderRadius: 6 }} />
              <span style={{ position: 'absolute', left: 8, top: 3, fontSize: 11.5, fontWeight: 700, color: w > 30 ? '#fff' : '#333' }}>{fmtVal(val(v))}{v.premio ? ' · 🏆 ' + brl0(v.premio) : ''}{v.qualificou === false ? ' · não atingiu o mínimo' : ''}</span>
            </div>
          </div>); })}
      </div>}
      {rank && !rank.erro && escopoComp !== 'rede' && <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>🏪 Como cada loja está <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>— clique numa loja pra ver o pódio dos vendedores</span></div>
        {lojas.length === 0 ? <div style={{ fontSize: 13, color: '#94a3b8' }}>Sem vendas nesta campanha ainda.</div> :
          lojas.map((l, i) => { const w = val(l) / maxV * 100; const aberto = expLoja === l.loja_id; const pod = podioDe(l.loja_id); return (
          <div key={l.loja_id || i} style={{ marginBottom: 6 }}>
            <div onClick={() => pod.length && setExpLoja(aberto ? null : l.loja_id)} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: pod.length ? 'pointer' : 'default' }} title={l.loja_nome || ''}>
              <span style={{ width: 22, fontSize: 12, color: '#94a3b8', textAlign: 'right' }}>{i + 1}º</span>
              <span style={{ width: 200, fontSize: 12.5, color: '#334', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{pod.length ? (aberto ? '▾ ' : '▸ ') : ''}{l.loja_nome || l.nome}</span>
              <div style={{ flex: 1, background: '#f1f5f9', borderRadius: 6, height: 22, position: 'relative', minWidth: 140 }}>
                <div style={{ width: Math.max(w, 1) + '%', height: '100%', background: i === 0 ? '#0E7C5A' : '#7FB7A3', borderRadius: 6 }} />
                <span style={{ position: 'absolute', left: 8, top: 3, fontSize: 11.5, fontWeight: 700, color: w > 30 ? '#fff' : '#333' }}>{fmtVal(val(l))}{l.premio ? ' · 🏆 ' + brl0(l.premio) : ''}</span>
              </div>
            </div>
            {aberto && pod.length > 0 && <div style={{ margin: '4px 0 8px 230px', background: '#f8fafc', border: '1px solid #eef1f4', borderRadius: 10, padding: '8px 12px' }}>
              {pod.slice(0, 5).map((v, j) => <div key={v.colaborador_id || j} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, padding: '2px 0' }}>
                <span style={{ width: 24 }}>{medal[j] || (j + 1) + 'º'}</span>
                <span style={{ flex: 1, fontWeight: 600 }}>{v.nome}{!v.qualificou && <span style={{ fontSize: 10.5, color: '#B7791F', fontWeight: 400 }}> · não atingiu o mínimo</span>}</span>
                <span style={{ color: '#64748b' }}>{fmtVal(val(v))}</span>
                {v.premio ? <span style={{ color: '#0d6b5e', fontWeight: 700, minWidth: 70, textAlign: 'right' }}>🏆 {brl0(v.premio)}</span> : <span style={{ minWidth: 70 }} />}
              </div>)}
            </div>}
          </div>); })}
      </div>}
    </div>
  );
}

const MES_LBL = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ymLabel = ym => { const [a, m] = ym.split('-'); return MES_LBL[Number(m) - 1] + '/' + a.slice(2); };

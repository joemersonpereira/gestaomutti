// Aba "Metas" do menu Premiações (Joe 2026-12-05). Metas de VENDA em 3 níveis:
//   🏪 Loja   — grid limpo multi-loja: meta + super por loja (sugestão pelo histórico, replicar, meta anual)
//   🧑‍💼 Equipe — a meta da loja é o BALIZADOR e rateia entre os vendedores pela participação de venda no
//                período; dá pra tirar vendedor (redistribui entre quem fica)
//   🌐 Rede    — soma das lojas + (opcional) lançar meta na rede e distribuir p/ lojas pela participação
//
// Só VENDA + SUPER META entram como meta aqui. CMV/ticket/unidades/clientes/vitaminas são INDICADORES
// (aba Indicadores) — não duplicar. O histórico aparece só como informação pra calibrar.
//
// Fonte única: endpoints /faturamento/metas (escopo rede/loja/vendedor × competência × indicador),
// /faturamento/metas-lote, /faturamento/historico, /faturamento (participação por vendedor/loja).
// v2.0 Postgres: idêntico — tabela faturamento_meta (escopo/competencia/canal/indicador).
import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';

const brl = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl0 = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const GESTAO = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Controladoria', 'Financeiro'];

const c = {
  card: { background: '#fff', border: '1px solid #eef1f4', borderRadius: 14, padding: 16, marginBottom: 12, boxShadow: '0 1px 2px rgba(16,40,45,.04)' },
  inp: { border: '1px solid #e3e8ea', borderRadius: 8, padding: '7px 9px', fontSize: 13 },
  fld: { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5, color: '#64748b', fontWeight: 600 },
  th: { padding: '9px 10px', textAlign: 'left', color: '#64748b', fontSize: 12, fontWeight: 700 },
  td: { padding: '9px 10px', fontSize: 12.5 },
  tab: { padding: '8px 14px', borderRadius: 9, border: '1px solid #e3e8ea', background: '#f3f7f6', color: '#334', fontSize: 13, fontWeight: 700, cursor: 'pointer' },
  tabOn: { background: 'linear-gradient(95deg,#0E7C5A,#0b6e59)', color: '#fff', borderColor: 'transparent' },
  cell: { width: 120, textAlign: 'right', padding: '6px 8px', border: '1px solid #d9e2e0', borderRadius: 7, fontSize: 12.5 },
};
const MES_LBL = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ymLabel = ym => { if (!ym) return ''; const [a, m] = ym.split('-'); return MES_LBL[Number(m) - 1] + '/' + a.slice(2); };
// "2026-12-10 15:43:51" (UTC do cache) → "10/12 12:43" local, p/ avisar de que conexão é o dado salvo.
const fmtQuando = utc => { if (!utc) return ''; const d = new Date(utc.replace(' ', 'T') + 'Z'); if (isNaN(d)) return utc; const p = n => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`; };
// lista N competências 'YYYY-MM' a partir de uma competência inicial (inclusive)
function compsFrente(compIni, n) {
  const [a, m] = compIni.split('-').map(Number); const out = []; const d = new Date(a, m - 1, 1);
  for (let i = 0; i < n; i++) { out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); d.setMonth(d.getMonth() + 1); }
  return out;
}
const compAtual = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
// arredonda p/ valor "bonito" (sem quebrado): ex. 599.675 → 600.000 · 50.296 → 50.000 · 836.296 → 840.000
function arredonda(v) {
  v = Number(v) || 0; if (v <= 0) return 0;
  const step = v >= 100000 ? 10000 : v >= 10000 ? 1000 : v >= 1000 ? 100 : 10;
  return Math.round(v / step) * step;
}

// ———————————————————————————————————————————————————————————————————————
// Nível 🏪 LOJA — grid limpo: meta + super por loja
// ———————————————————————————————————————————————————————————————————————
function NivelLoja({ API, gestao, lojas, d, comp, repN, canal = 'todos' }) {
  const [edit, setEdit] = useState({});   // lojaId -> {meta, super}
  const [salvos, setSalvos] = useState({}); // lojaId -> {meta, super} (gravado na competência)
  const [hist, setHist] = useState({});    // lojaId -> media venda (hist)
  const [crescMeta, setCrescMeta] = useState(0);    // % de crescimento a aplicar na META sugerida
  const [crescSuper, setCrescSuper] = useState(5);  // % de crescimento a aplicar na SUPER sugerida
  const [redeCresc, setRedeCresc] = useState(null); // crescimento histórico da REDE (%) — referência
  const [mercadoInfo, setMercadoInfo] = useState(null); // crescimento do MERCADO (%) — dado do setor (cadastro)
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const flash = (t, ms = 4000) => { setMsg(t); setTimeout(() => setMsg(''), ms); };
  // crescimento da REDE pelo histórico (meses completos; ignora o mês atual, que é parcial) — base p/ sugerir
  useEffect(() => {
    API.get('/faturamento/historico', { params: { meses: 7, canal } }).then(r => {
      const ms = (r.data.meses || []).filter(m => m.mes !== compAtual() && m.venda > 0);
      if (ms.length >= 2 && ms[0].venda) {
        const g = Math.round((ms[ms.length - 1].venda - ms[0].venda) / ms[0].venda * 1000) / 10;
        setRedeCresc(g); setCrescMeta(Math.max(0, Math.round(g))); setCrescSuper(Math.max(5, Math.round(g) + 5));
      } else setRedeCresc(null);
    }).catch(() => setRedeCresc(null));
  }, [API, canal]);
  // crescimento do MERCADO (setor) — dado cadastrado (benchmark)
  useEffect(() => { API.get('/faturamento/mercado-crescimento').then(r => setMercadoInfo(r.data || null)).catch(() => setMercadoInfo(null)); }, [API]);
  const editarMercado = async () => {
    const p = window.prompt('Crescimento do MERCADO (%) — dado do setor:', mercadoInfo?.pct ?? ''); if (p === null) return;
    const f = window.prompt('Fonte (ex.: IQVIA/Abafarma — varejo farmacêutico, 12 meses):', mercadoInfo?.fonte || ''); if (f === null) return;
    const ref = window.prompt('Referência (ex.: set/2026):', mercadoInfo?.referencia || ''); if (ref === null) return;
    try { await API.put('/faturamento/mercado-crescimento', { pct: p, fonte: f, referencia: ref }); const r = await API.get('/faturamento/mercado-crescimento'); setMercadoInfo(r.data || null); flash('✅ Crescimento do mercado atualizado.'); }
    catch (e) { flash('⚠️ erro ao atualizar o mercado.'); }
  };
  const vendaPeriodo = lojaId => { const l = (d?.porLoja || []).find(x => { const la = lojas.find(y => Number(y.erp_unidadenegocio_id) === Number(x.uni)); return la && la.id === lojaId; }); return l ? l.venda : null; };
  const carregar = useCallback(() => {
    if (!lojas.length) return;
    Promise.all(lojas.map(l => API.get('/faturamento/metas', { params: { canal, escopo: 'loja', alvo: l.id } })
      .then(r => {
        const its = r.data.itens || [];
        const m = its.find(x => x.competencia === comp && x.indicador === 'venda');
        const s = its.find(x => x.competencia === comp && x.indicador === 'venda_super');
        return [l.id, { meta: m ? m.meta : null, super: s ? s.meta : null }];
      }).catch(() => [l.id, { meta: null, super: null }])))
      .then(pares => { const o = {}; pares.forEach(([id, v]) => o[id] = v); setSalvos(o); setEdit({}); });
  }, [API, lojas, comp, canal]);
  useEffect(() => { carregar(); }, [carregar]);
  // Carrega a "Média 6m (hist.)" de cada loja AUTOMATICAMENTE ao abrir (antes só vinha ao clicar
  // "Sugerir pelo histórico" → a coluna ficava sempre "—"). Só popula a coluna, não mexe nas metas.
  const carregarHist = useCallback(() => {
    if (!lojas.length) return;
    const h = {};
    Promise.all(lojas.map(l => API.get('/faturamento/historico', { params: { meses: 6, loja: l.id, canal } })
      .then(r => {
        const ms = (r.data.meses || []).filter(m => m.mes !== compAtual()).map(x => x.venda).filter(v => v > 0);
        h[l.id] = ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null;
      }).catch(() => { h[l.id] = null; })))
      .then(() => setHist(h));
  }, [API, lojas, canal]);
  useEffect(() => { carregarHist(); }, [carregarHist]);
  const val = (lojaId, campo) => edit[lojaId]?.[campo] != null ? edit[lojaId][campo] : (salvos[lojaId]?.[campo] ?? '');
  const setCell = (lojaId, campo, v) => setEdit(e => ({ ...e, [lojaId]: { ...e[lojaId], [campo]: v === '' ? null : Number(v) } }));
  const sugerir = async () => {
    setBusy(true); flash('⏳ buscando o histórico de cada loja…', 12000);
    const novo = { ...edit }; const h = {};
    const fm = 1 + (Number(crescMeta) || 0) / 100, fs = 1 + (Number(crescSuper) || 0) / 100;
    await Promise.all(lojas.map(l => API.get('/faturamento/historico', { params: { meses: 6, loja: l.id } })
      .then(r => {
        const ms = (r.data.meses || []).filter(m => m.mes !== compAtual()).map(x => x.venda).filter(v => v > 0);
        const media = ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null;
        h[l.id] = media;
        if (media != null) novo[l.id] = { meta: arredonda(media * fm), super: arredonda(media * fs) };
      }).catch(() => {})));
    setHist(h); setEdit(novo); setBusy(false);
    flash(`✅ Metas sugeridas pela média (meses completos) × crescimento (meta +${crescMeta || 0}% · super +${crescSuper || 0}%), já arredondadas. Ajuste e salve.`, 6500);
  };
  const salvar = async (anual) => {
    const comps = anual ? compsFrente(comp, 12) : compsFrente(comp, repN);
    const itens = [];
    lojas.forEach(l => {
      const m = val(l.id, 'meta'), s = val(l.id, 'super');
      if (m === '' && s === '') return;
      comps.forEach(cp => {
        if (m !== '' && m != null) itens.push({ canal, escopo: 'loja', alvo: l.id, competencia: cp, indicador: 'venda', meta: Number(m) });
        if (s !== '' && s != null) itens.push({ canal, escopo: 'loja', alvo: l.id, competencia: cp, indicador: 'venda_super', meta: Number(s) });
      });
    });
    if (!itens.length) return flash('Preencha a meta de ao menos uma loja.');
    setBusy(true); flash('⏳ salvando…', 10000);
    try {
      await API.put('/faturamento/metas-lote', { itens });
      flash(`✅ Metas salvas para ${comps.length} mês(es) a partir de ${ymLabel(comp)}${anual ? ' (ano todo)' : ''}.`, 6000);
      carregar();
    } catch (e) { flash('⚠️ erro ao salvar.'); }
    setBusy(false);
  };
  const totMeta = lojas.reduce((a, l) => a + (Number(val(l.id, 'meta')) || 0), 0);
  const totSuper = lojas.reduce((a, l) => a + (Number(val(l.id, 'super')) || 0), 0);

  return (
    <div style={c.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>🏪 Meta de venda por loja</div>
        <span style={{ fontSize: 12, color: '#64748b' }}>competência <b>{ymLabel(comp)}</b>{repN > 1 ? ` + ${repN - 1} mês(es)` : ''}</span>
        {gestao && <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={sugerir} disabled={busy} style={{ ...c.inp, cursor: 'pointer', color: '#0d6b5e', borderColor: '#0d6b5e', fontWeight: 700 }}>📊 Sugerir pelo histórico</button>
          <button onClick={() => salvar(false)} disabled={busy} style={{ ...c.inp, cursor: 'pointer', background: '#0d6b5e', color: '#fff', border: 'none', fontWeight: 700 }}>💾 Salvar {repN > 1 ? `(${repN}m)` : ''}</button>
          <button onClick={() => salvar(true)} disabled={busy} style={{ ...c.inp, cursor: 'pointer', color: '#0d6b5e', borderColor: '#0d6b5e', fontWeight: 700 }} title="replica a meta pros 12 meses a partir da competência">📅 Meta anual</button>
        </span>}
      </div>
      {gestao && <div style={{ background: '#f0f7f4', border: '1px solid #cdeadd', borderRadius: 10, padding: '9px 12px', marginBottom: 10, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
        <span style={{ fontWeight: 700 }}>Crescimento p/ sugestão:</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>meta<input type="number" step="1" value={crescMeta} onChange={e => setCrescMeta(e.target.value)} style={{ ...c.cell, width: 64 }} />%</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>super<input type="number" step="1" value={crescSuper} onChange={e => setCrescSuper(e.target.value)} style={{ ...c.cell, width: 64 }} />%</span>
        <span style={{ marginLeft: 'auto', color: '#64748b', display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>📈 Rede cresceu <b style={{ color: redeCresc >= 0 ? '#15803d' : '#C0392B' }}>{redeCresc != null ? (redeCresc > 0 ? '+' : '') + redeCresc + '%' : '—'}</b> (hist.)
            {redeCresc != null && <button onClick={() => { setCrescMeta(Math.max(0, Math.round(redeCresc))); setCrescSuper(Math.max(0, Math.round(redeCresc)) + 5); }} style={{ ...c.inp, marginLeft: 6, padding: '3px 8px', cursor: 'pointer', color: '#0d6b5e', borderColor: '#0d6b5e', fontWeight: 700, fontSize: 11.5 }}>usar</button>}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} title={mercadoInfo?.fonte || ''}>📊 Mercado <b style={{ color: '#0d6b5e' }}>{mercadoInfo?.pct != null ? (mercadoInfo.pct > 0 ? '+' : '') + mercadoInfo.pct + '%' : '—'}</b>
            {mercadoInfo?.referencia && <span style={{ color: '#94a3b8', fontSize: 11 }}>({mercadoInfo.referencia})</span>}
            {mercadoInfo?.pct != null && <button onClick={() => { const g = Math.max(0, Math.round(mercadoInfo.pct)); setCrescMeta(g); setCrescSuper(g + 5); }} style={{ ...c.inp, padding: '3px 8px', cursor: 'pointer', color: '#0d6b5e', borderColor: '#0d6b5e', fontWeight: 700, fontSize: 11.5 }}>usar</button>}
            {gestao && <button onClick={editarMercado} style={{ ...c.inp, padding: '3px 7px', cursor: 'pointer', fontSize: 11.5 }} title="atualizar o dado do setor">✏️</button>}</span>
        </span>
        <span style={{ flexBasis: '100%', fontSize: 11, color: '#94a3b8' }}>O "Sugerir pelo histórico" usa a média dos meses completos × o crescimento acima, já arredondado. Use o crescimento da rede ou informe o do mercado como base.</span>
      </div>}
      {msg && <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8, color: msg.startsWith('⚠️') || msg.startsWith('Preencha') ? '#b45309' : '#15803d' }}>{msg}</div>}
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>
          <th style={{ ...c.th }}>Loja</th>
          <th style={{ ...c.th, textAlign: 'right' }}>Venda no período</th>
          <th style={{ ...c.th, textAlign: 'right' }}>Média 6m (hist.)</th>
          <th style={{ ...c.th, textAlign: 'right' }}>Meta (R$)</th>
          <th style={{ ...c.th, textAlign: 'right' }}>Super (R$)</th>
        </tr></thead>
        <tbody>{lojas.map(l => (
          <tr key={l.id} style={{ borderTop: '1px solid #f1f3f5' }}>
            <td style={{ ...c.td, fontWeight: 600 }}>{l.nome}</td>
            <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{vendaPeriodo(l.id) != null ? brl0(vendaPeriodo(l.id)) : '—'}</td>
            <td style={{ ...c.td, textAlign: 'right', color: hist[l.id] != null ? '#0d6b5e' : '#cbd5e1', fontWeight: 600 }}>{hist[l.id] != null ? brl0(hist[l.id]) : '—'}</td>
            <td style={{ ...c.td, textAlign: 'right' }}><input type="number" value={val(l.id, 'meta')} onChange={e => setCell(l.id, 'meta', e.target.value)} placeholder="—" style={{ ...c.cell, background: val(l.id, 'meta') !== '' ? '#f6fcf9' : '#fff' }} disabled={!gestao} /></td>
            <td style={{ ...c.td, textAlign: 'right' }}><input type="number" value={val(l.id, 'super')} onChange={e => setCell(l.id, 'super', e.target.value)} placeholder="—" style={{ ...c.cell, background: val(l.id, 'super') !== '' ? '#f6fcf9' : '#fff' }} disabled={!gestao} /></td>
          </tr>
        ))}</tbody>
        <tfoot><tr style={{ borderTop: '2px solid #eef1f4', fontWeight: 800 }}>
          <td style={{ ...c.td }}>Rede ({lojas.length} lojas)</td><td></td><td></td>
          <td style={{ ...c.td, textAlign: 'right' }}>{brl0(totMeta)}</td>
          <td style={{ ...c.td, textAlign: 'right' }}>{brl0(totSuper)}</td>
        </tr></tfoot>
      </table></div>
      <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 8 }}>Só venda e super meta. CMV, ticket, unidades, clientes e vitaminas são cadastrados na aba <b>Indicadores</b>.</div>
    </div>
  );
}

// ———————————————————————————————————————————————————————————————————————
// Nível 🧑‍💼 EQUIPE — rateio da meta da loja entre os vendedores por participação
// ———————————————————————————————————————————————————————————————————————
function NivelEquipe({ API, gestao, lojas, loja, d, comp, repN, canal = 'todos' }) {
  const [baliza, setBaliza] = useState({ meta: null, super: null }); // meta/super de venda da loja na competência
  const [fora, setFora] = useState(() => new Set()); // uids removidos do rateio manualmente
  const [perfs, setPerfs] = useState([]); // perfumistas da loja — ficam FORA do bolo (meta própria)
  const [edit, setEdit] = useState({});  // uid -> {meta,super} override manual (Joe 2026-12-10)
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const flash = (t, ms = 4000) => { setMsg(t); setTimeout(() => setMsg(''), ms); };
  const [cy, cm] = (comp || '').split('-').map(Number);
  useEffect(() => {
    setFora(new Set()); setEdit({});
    if (!loja) { setBaliza({ meta: null, super: null }); setPerfs([]); return; }
    API.get('/faturamento/metas', { params: { canal, escopo: 'loja', alvo: loja } }).then(r => {
      const its = r.data.itens || [];
      const m = its.find(x => x.competencia === comp && x.indicador === 'venda');
      const s = its.find(x => x.competencia === comp && x.indicador === 'venda_super');
      setBaliza({ meta: m ? m.meta : null, super: s ? s.meta : null });
    }).catch(() => setBaliza({ meta: null, super: null }));
    // ao escolher a loja já descobre as perfumistas dela (p/ tirar do bolo automaticamente)
    API.get('/metas/perfumistas', { params: { loja_id: loja, mes: cm, ano: cy } })
      .then(r => setPerfs(r.data.perfumistas || [])).catch(() => setPerfs([]));
  }, [API, loja, comp, canal]); // eslint-disable-line
  const vendsAll = (d?.porVendedor || []).filter(v => v.usuarioId && (v.venda || 0) > 0);
  // casa perfumista (colaborador) ao vendedor do ERP por usuarioId (ou pessoaId de reserva)
  const perfUid = new Set(perfs.filter(p => p.erp_usuario_id != null).map(p => String(p.erp_usuario_id)));
  const perfPid = new Set(perfs.filter(p => p.erp_pessoa_id != null).map(p => String(p.erp_pessoa_id)));
  const ehPerf = v => perfUid.has(String(v.usuarioId)) || (v.pessoaId != null && perfPid.has(String(v.pessoaId)));
  const vends = vendsAll.filter(v => !ehPerf(v));   // EQUIPE (sem perfumista)
  const dentro = vends.filter(v => !fora.has(String(v.usuarioId)));
  const somaBase = dentro.reduce((a, v) => a + (v.venda || 0), 0);
  const parte = v => somaBase ? (v.venda || 0) / somaBase : 0;
  // a meta da perfumaria JÁ FAZ PARTE da meta da loja → desconta do balizador antes de ratear,
  // pra equipe + perfumista fechar o total da loja (Joe 2026-12-10). Soma todas as perfumistas da loja.
  const perfMetaSoma = perfs.reduce((a, p) => a + (Number(p.valor_meta) || 0), 0);
  const perfSuperSoma = perfs.reduce((a, p) => a + (Number(p.valor_super_meta) || 0), 0);
  const balMeta = baliza.meta != null ? Math.max(0, baliza.meta - perfMetaSoma) : null;   // sobra p/ a equipe
  const balSuper = baliza.super != null ? Math.max(0, baliza.super - perfSuperSoma) : null;
  const calcMeta = v => balMeta != null ? Math.round(balMeta * parte(v)) : null;
  const calcSuper = v => balSuper != null ? Math.round(balSuper * parte(v)) : null;
  // valor EFETIVO: override manual tem prioridade sobre o calculado pelo rateio
  const metaEf = v => { const e = edit[String(v.usuarioId)]; return (e && e.meta !== '' && e.meta != null) ? Number(e.meta) : calcMeta(v); };
  const superEf = v => { const e = edit[String(v.usuarioId)]; return (e && e.super !== '' && e.super != null) ? Number(e.super) : calcSuper(v); };
  const setEd = (uid, k, val) => setEdit(s => ({ ...s, [uid]: { ...(s[uid] || {}), [k]: val } }));
  const toggle = uid => setFora(s => { const n = new Set(s); n.has(uid) ? n.delete(uid) : n.add(uid); return n; });
  const salvar = async () => {
    if (baliza.meta == null && baliza.super == null) return flash('Lance a meta de venda desta loja no nível 🏪 Loja primeiro.');
    if (!dentro.length) return flash('Deixe ao menos um vendedor no rateio.');
    const comps = compsFrente(comp, repN);
    const itens = [];
    dentro.forEach(v => comps.forEach(cp => {
      const m = metaEf(v), s = superEf(v);
      if (m != null) itens.push({ canal, escopo: 'vendedor', alvo: String(v.usuarioId), competencia: cp, indicador: 'venda', meta: Math.round(m) });
      if (s != null) itens.push({ canal, escopo: 'vendedor', alvo: String(v.usuarioId), competencia: cp, indicador: 'venda_super', meta: Math.round(s) });
    }));
    if (!itens.length) return flash('Sem metas para salvar.');
    setBusy(true); flash('⏳ salvando o rateio…', 10000);
    try {
      await API.put('/faturamento/metas-lote', { itens });
      flash(`✅ Meta da loja rateada entre ${dentro.length} vendedores (${comps.length} mês(es)).`, 6000);
    } catch (e) { flash('⚠️ erro ao salvar.'); }
    setBusy(false);
  };
  const lojaNome = lojas.find(l => l.id === loja)?.nome;
  if (!loja) return <div style={c.card}>🧑‍💼 Escolha uma <b>loja</b> na <b>Base</b> lá em cima para ratear a meta dela entre os vendedores.</div>;
  const inpCell = { width: 108, textAlign: 'right', padding: '4px 6px', border: '1px solid #cdd8d5', borderRadius: 6, fontSize: 12.5, fontWeight: 700 };
  const somaMetaEf = dentro.reduce((a, v) => a + (metaEf(v) || 0), 0);
  const somaSuperEf = dentro.reduce((a, v) => a + (superEf(v) || 0), 0);
  return (
    <div style={c.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>🧑‍💼 Rateio da meta — {lojaNome}</div>
        {gestao && <button onClick={salvar} disabled={busy} style={{ ...c.inp, marginLeft: 'auto', cursor: 'pointer', background: '#0d6b5e', color: '#fff', border: 'none', fontWeight: 700 }}>💾 Salvar rateio ({dentro.length}){repN > 1 ? ` · ${repN}m` : ''}</button>}
      </div>
      <div style={{ background: '#f0f7f4', border: '1px solid #cdeadd', borderRadius: 10, padding: '9px 12px', marginBottom: 10, fontSize: 12.5 }}>
        {baliza.meta == null && baliza.super == null
          ? <span style={{ color: '#b45309', fontWeight: 600 }}>⚠️ Esta loja ainda não tem meta de venda em {ymLabel(comp)}. Lance no nível <b>🏪 Loja</b> — ela é o balizador do rateio.</span>
          : <span>Balizador da loja ({ymLabel(comp)}): <b>meta {brl0(baliza.meta)}</b>{baliza.super != null && <> · <b>super {brl0(baliza.super)}</b></>}.
              {perfMetaSoma > 0 && <> Tira a <b>perfumaria</b> ({brl0(perfMetaSoma)}{perfSuperSoma > 0 ? ` · super ${brl0(perfSuperSoma)}` : ''}) → sobra p/ a <b>equipe</b> {brl0(balMeta)}{balSuper != null && <> · super {brl0(balSuper)}</>}, que é o que se rateia.</>}
              {' '}Rateado entre <b>{dentro.length}</b> vendedores pela participação de venda. Tire alguém e redistribui; ou edite na mão.</span>}
      </div>
      {perfs.length > 0 && <div style={{ background: '#fbf3fb', border: '1px solid #ecd4ec', borderRadius: 10, padding: '9px 12px', marginBottom: 10, fontSize: 12.5, color: '#7a2e7a' }}>
        💄 <b>{perfs.length === 1 ? 'Perfumista' : 'Perfumistas'}</b> desta loja — fora do bolo da equipe (a meta de perfumaria já foi descontada do balizador acima). Meta própria dos grupos dela (modo "perfumista"):
        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
          {perfs.map(p => <div key={p.colaborador_id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <b>{p.nome}</b>
            <span style={{ color: p.valor_meta != null ? '#15803d' : '#b45309' }}>
              {p.valor_meta != null ? `meta perfumaria ${brl0(p.valor_meta)}${p.valor_super_meta != null ? ` · super ${brl0(p.valor_super_meta)}` : ''}` : '⚠️ sem meta de perfumaria lançada — lance no Passo 1 acima'}
            </span>
          </div>)}
        </div>
      </div>}
      {msg && <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8, color: msg.startsWith('⚠️') || msg.startsWith('Lance') || msg.startsWith('Deixe') || msg.startsWith('Sem') ? '#b45309' : '#15803d' }}>{msg}</div>}
      {vends.length === 0 ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Sem venda de vendedores (fora perfumista) no período. Troque o período na Base acima.</div> :
        <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ background: '#f8fafc', borderBottom: '2px solid #eef1f4' }}>
            <th style={{ ...c.th, width: 36 }}></th>
            <th style={{ ...c.th }}>Vendedor</th>
            <th style={{ ...c.th, textAlign: 'right' }}>Venda (per.)</th>
            <th style={{ ...c.th, textAlign: 'right' }}>Participação</th>
            <th style={{ ...c.th, textAlign: 'right' }}>Meta <span style={{ fontWeight: 400, color: '#94a3b8' }}>(editável)</span></th>
            <th style={{ ...c.th, textAlign: 'right' }}>Super <span style={{ fontWeight: 400, color: '#94a3b8' }}>(editável)</span></th>
          </tr></thead>
          <tbody>{vends.map(v => {
            const uid = String(v.usuarioId); const on = !fora.has(uid);
            return <tr key={uid} style={{ borderTop: '1px solid #f1f3f5', opacity: on ? 1 : 0.4 }}>
              <td style={{ ...c.td, textAlign: 'center' }}><input type="checkbox" checked={on} onChange={() => toggle(uid)} title="incluir no rateio" /></td>
              <td style={{ ...c.td, fontWeight: 600 }}>{v.nome}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{brl0(v.venda)}</td>
              <td style={{ ...c.td, textAlign: 'right', color: '#64748b' }}>{on ? (parte(v) * 100).toFixed(1) + '%' : '—'}</td>
              <td style={{ ...c.td, textAlign: 'right' }}>{on && baliza.meta != null
                ? <input type="number" value={metaEf(v) ?? ''} onChange={e => setEd(uid, 'meta', e.target.value)} style={inpCell} title="editar a meta deste vendedor" />
                : <span style={{ color: '#cbd5e1' }}>—</span>}</td>
              <td style={{ ...c.td, textAlign: 'right' }}>{on && baliza.super != null
                ? <input type="number" value={superEf(v) ?? ''} onChange={e => setEd(uid, 'super', e.target.value)} style={{ ...inpCell, color: '#0d6b5e' }} title="editar a super meta deste vendedor" />
                : <span style={{ color: '#cbd5e1' }}>—</span>}</td>
            </tr>;
          })}</tbody>
          <tfoot><tr style={{ borderTop: '2px solid #eef1f4', fontWeight: 800 }}>
            <td></td><td style={{ ...c.td }}>No rateio ({dentro.length})</td><td style={{ ...c.td, textAlign: 'right' }}>{brl0(somaBase)}</td>
            <td style={{ ...c.td, textAlign: 'right' }}>100%</td>
            <td style={{ ...c.td, textAlign: 'right' }}>{baliza.meta != null ? brl0(somaMetaEf) : '—'}</td>
            <td style={{ ...c.td, textAlign: 'right' }}>{baliza.super != null ? brl0(somaSuperEf) : '—'}</td>
          </tr></tfoot>
        </table></div>}
      {baliza.meta != null && <div style={{ fontSize: 11.5, marginTop: 6, color: '#64748b' }}>
        Conta: equipe <b>{brl0(somaMetaEf)}</b>{perfMetaSoma > 0 && <> + perfumaria <b>{brl0(perfMetaSoma)}</b> = <b>{brl0(somaMetaEf + perfMetaSoma)}</b> <span style={{ color: '#94a3b8' }}>(meta da loja {brl0(baliza.meta)})</span></>}
        {balMeta != null && Math.abs(somaMetaEf - balMeta) > Math.max(50, balMeta * 0.005) && <span style={{ color: '#b45309', fontWeight: 700 }}> · ⚠️ a soma da equipe difere da parte dela ({brl0(balMeta)}) — ajuste as metas editadas.</span>}
      </div>}
      <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 8 }}>💄 A <b>perfumista</b> é separada automaticamente ao escolher a loja: ela não puxa fatia da meta da equipe e tem a <b>meta própria dos grupos dela</b> (modo "perfumista"), com premiação 1%/1,5%/2% — aparece em <b>Meus Alvos</b> e no fechamento. A Meta/Super de cada vendedor vêm do rateio, mas você pode <b>editar na mão</b>.</div>
    </div>
  );
}

// ———————————————————————————————————————————————————————————————————————
// Nível 🌐 REDE — soma das lojas + lançar meta na rede e distribuir p/ lojas
// ———————————————————————————————————————————————————————————————————————
function NivelRede({ API, gestao, lojas, d, comp, repN, canal = 'todos' }) {
  const [somaMeta, setSomaMeta] = useState(null);
  const [somaSuper, setSomaSuper] = useState(null);
  const [metaRede, setMetaRede] = useState(''); const [superRede, setSuperRede] = useState('');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const flash = (t, ms = 5000) => { setMsg(t); setTimeout(() => setMsg(''), ms); };
  const carregar = useCallback(() => {
    if (!lojas.length) return;
    Promise.all(lojas.map(l => API.get('/faturamento/metas', { params: { canal, escopo: 'loja', alvo: l.id } })
      .then(r => { const its = r.data.itens || []; const m = its.find(x => x.competencia === comp && x.indicador === 'venda'); const s = its.find(x => x.competencia === comp && x.indicador === 'venda_super'); return [m ? m.meta : 0, s ? s.meta : 0]; }).catch(() => [0, 0])))
      .then(ps => { setSomaMeta(ps.reduce((a, x) => a + (x[0] || 0), 0)); setSomaSuper(ps.reduce((a, x) => a + (x[1] || 0), 0)); });
  }, [API, lojas, comp, canal]);
  useEffect(() => { carregar(); }, [carregar]);
  const distribuir = async () => {
    const mr = Number(metaRede) || 0, sr = Number(superRede) || 0;
    if (!mr && !sr) return flash('Informe a meta da rede a distribuir.');
    const pl = (d?.porLoja || []); const total = pl.reduce((a, l) => a + (l.venda || 0), 0);
    if (!total) return flash('Sem base de venda por loja no período — atualize a Base acima.');
    const comps = compsFrente(comp, repN); const itens = [];
    pl.forEach(l => {
      const lj = lojas.find(x => Number(x.erp_unidadenegocio_id) === Number(l.uni)); if (!lj) return;
      const sh = (l.venda || 0) / total;
      comps.forEach(cp => {
        if (mr) itens.push({ canal, escopo: 'loja', alvo: lj.id, competencia: cp, indicador: 'venda', meta: Math.round(mr * sh) });
        if (sr) itens.push({ canal, escopo: 'loja', alvo: lj.id, competencia: cp, indicador: 'venda_super', meta: Math.round(sr * sh) });
      });
    });
    if (!itens.length) return flash('Nada a distribuir.');
    setBusy(true); flash('⏳ distribuindo…', 10000);
    try { await API.put('/faturamento/metas-lote', { itens }); flash(`✅ Meta da rede distribuída entre ${pl.length} lojas pela participação de cada uma (${comps.length} mês(es)). Veja no nível 🏪 Loja.`, 7000); setMetaRede(''); setSuperRede(''); carregar(); }
    catch (e) { flash('⚠️ erro ao distribuir.'); }
    setBusy(false);
  };
  return (
    <div>
      <div style={c.card}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>🌐 Rede — soma das lojas <span style={{ fontSize: 12, color: '#64748b', fontWeight: 400 }}>em {ymLabel(comp)}</span></div>
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          <div><div style={{ fontSize: 12, color: '#64748b' }}>Meta de venda (soma das lojas)</div><div style={{ fontSize: 26, fontWeight: 800, color: '#0d6b5e' }}>{somaMeta != null ? brl0(somaMeta) : '—'}</div></div>
          <div><div style={{ fontSize: 12, color: '#64748b' }}>Super meta (soma das lojas)</div><div style={{ fontSize: 26, fontWeight: 800, color: '#0d6b5e' }}>{somaSuper != null ? brl0(somaSuper) : '—'}</div></div>
        </div>
      </div>
      {gestao && <div style={c.card}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>Lançar meta na rede e distribuir p/ as lojas <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400 }}>— divide pela participação de venda de cada loja no período</span></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={c.fld}>Meta da rede (R$)<input type="number" value={metaRede} onChange={e => setMetaRede(e.target.value)} placeholder="0" style={{ ...c.cell, width: 160 }} /></label>
          <label style={c.fld}>Super da rede (R$)<input type="number" value={superRede} onChange={e => setSuperRede(e.target.value)} placeholder="0" style={{ ...c.cell, width: 160 }} /></label>
          <button onClick={distribuir} disabled={busy} style={{ ...c.inp, cursor: 'pointer', background: '#0d6b5e', color: '#fff', border: 'none', fontWeight: 700 }}>🏪 Distribuir p/ as lojas {repN > 1 ? `(${repN}m)` : ''}</button>
        </div>
        {msg && <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 8, color: msg.startsWith('⚠️') || msg.startsWith('Informe') || msg.startsWith('Sem') || msg.startsWith('Nada') ? '#b45309' : '#15803d' }}>{msg}</div>}
      </div>}
    </div>
  );
}

// ———————————————————————————————————————————————————————————————————————
// Wrapper da aba "Metas": Base (loja/período p/ participação) + nível Loja/Equipe/Rede + competência
// ———————————————————————————————————————————————————————————————————————
export default function MetasEquipe({ lojaInicial, onNivel } = {}) {
  const { API, usuario } = useAuth();
  const gestao = GESTAO.includes(usuario?.funcao);
  const [lojas, setLojas] = useState([]);
  const [loja, setLoja] = useState('');
  // sincroniza com a loja escolhida na seção da perfumista (Passo 1): escolher lá já traz a mesma loja aqui
  useEffect(() => { if (lojaInicial !== undefined && lojaInicial !== '' && lojaInicial !== loja) setLoja(lojaInicial); }, [lojaInicial]); // eslint-disable-line
  const [periodo, setPeriodo] = useState('30');
  const [ini, setIni] = useState(''); const [fim, setFim] = useState('');
  const [d, setD] = useState(null);
  const [carreg, setCarreg] = useState(false);
  const [nivel, setNivel] = useState('loja'); // 'loja'|'equipe'|'rede'
  useEffect(() => { if (onNivel) onNivel(nivel); }, [nivel, onNivel]); // avisa o pai (p/ mostrar Passo 1 só na Equipe)
  const [canal, setCanal] = useState('todos'); // 'todos' (loja/geral) | 'entrega' (online) — Joe 2026-12-05
  const [comp, setComp] = useState(compAtual());
  const [repN, setRepN] = useState(1); // replicar p/ N meses a partir da competência
  const ymd = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const _ag = new Date(); const hojeStr = ymd(_ag);
  const ontemStr = ymd(new Date(_ag.getFullYear(), _ag.getMonth(), _ag.getDate() - 1));
  const semanaStr = ymd(new Date(_ag.getFullYear(), _ag.getMonth(), _ag.getDate() - ((_ag.getDay() + 6) % 7)));
  const mesAtual = { ini: ymd(new Date(_ag.getFullYear(), _ag.getMonth(), 1)), fim: hojeStr };
  const mesPassado = { ini: ymd(new Date(_ag.getFullYear(), _ag.getMonth() - 1, 1)), fim: ymd(new Date(_ag.getFullYear(), _ag.getMonth(), 0)) };
  useEffect(() => { API.get('/faturamento/lojas').then(r => setLojas(r.data.lojas || [])).catch(() => {}); }, [API]);
  const periodoParams = periodo === 'hoje' ? { ini: hojeStr, fim: hojeStr }
    : periodo === 'ontem' ? { ini: ontemStr, fim: ontemStr } : periodo === 'semana' ? { ini: semanaStr, fim: hojeStr }
    : periodo === 'mes_atual' ? mesAtual : periodo === 'mes_passado' ? mesPassado
      : periodo === 'custom' ? (ini && fim ? { ini, fim } : null) : { dias: Number(periodo) };
  const carregar = useCallback(() => {
    if (!periodoParams) return;
    setCarreg(true);
    API.get('/faturamento', { params: { loja, canal, ...periodoParams } }).then(r => setD(r.data)).catch(() => setD(null)).finally(() => setCarreg(false));
  }, [API, loja, periodo, ini, fim, canal]); // eslint-disable-line
  useEffect(() => { carregar(); }, [carregar]);
  const nivBtn = (v, l) => <button key={v} onClick={() => setNivel(v)} style={{ ...c.tab, ...(nivel === v ? c.tabOn : {}) }}>{l}</button>;

  return (
    <div>
      <div style={{ ...c.card, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={c.fld}>Base (loja p/ equipe · participação)<select value={loja} onChange={e => setLoja(e.target.value)} style={{ ...c.inp, minWidth: 200 }}>
          <option value="">Rede (todas)</option>
          {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
        </select></label>
        <label style={c.fld}>Período (participação)<select value={periodo} onChange={e => setPeriodo(e.target.value)} style={c.inp}>
          <option value="hoje">Hoje</option><option value="ontem">Ontem</option><option value="semana">Esta semana</option>
          <option value="mes_atual">Mês atual</option><option value="mes_passado">Mês passado</option>
          {[7, 15, 30, 60, 90].map(n => <option key={n} value={String(n)}>últimos {n} dias</option>)}
          <option value="custom">Datas específicas…</option>
        </select></label>
        {periodo === 'custom' && <label style={c.fld}>De–Até<span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
          <input type="date" value={ini} onChange={e => setIni(e.target.value)} style={{ ...c.inp, padding: '5px 7px' }} />–
          <input type="date" value={fim} onChange={e => setFim(e.target.value)} style={{ ...c.inp, padding: '5px 7px' }} />
        </span></label>}
        <div style={{ width: 1, alignSelf: 'stretch', background: '#eef1f4' }} />
        <label style={c.fld}>Canal da meta<select value={canal} onChange={e => setCanal(e.target.value)} style={{ ...c.inp, minWidth: 150 }}>
          <option value="todos">🏪 Loja (geral)</option>
          <option value="entrega">🛒 Online (entrega)</option>
        </select></label>
        <label style={c.fld}>Competência da meta<input type="month" value={comp} onChange={e => setComp(e.target.value || compAtual())} style={c.inp} /></label>
        <label style={c.fld}>Replicar p/<select value={repN} onChange={e => setRepN(Number(e.target.value))} style={c.inp}>
          <option value={1}>só este mês</option><option value={3}>3 meses</option><option value={6}>6 meses</option><option value={12}>12 meses</option>
        </select></label>
        <button onClick={carregar} style={{ ...c.inp, cursor: 'pointer', fontWeight: 700 }}>🔄 Atualizar</button>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {nivBtn('loja', '🏪 Loja')}{nivBtn('equipe', '🧑‍💼 Equipe')}{nivBtn('rede', '🌐 Rede')}
      </div>

      {d?.cache?.stale && <div style={{ ...c.card, background: '#FEF3C7', border: '1px solid #FACC15', color: '#854d0e', fontSize: 12.5, padding: '9px 12px', display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        📴 <span><b>ERP fora agora</b> — mostrando os últimos dados salvos (última conexão: <b>{fmtQuando(d.cache.atualizado_em)}</b>). As metas já lançadas não dependem do ERP; a <b>participação de venda</b> aqui é a da última conexão.</span>
      </div>}
      {carreg && !d && <div style={c.card}>⏳ Carregando o espelho do ERP…</div>}
      {d && d.erp === false && <div style={c.card}>⚠️ ERP indisponível no momento.</div>}
      {!carreg && !d && <div style={{ ...c.card, color: '#b45309' }}>⚠️ Não consegui carregar a venda do ERP agora — por isso "Venda no período" e "Média 6m" ficam vazios. Clique em <b>🔄 Atualizar</b>. Se persistir, a conexão do ERP com a VPS pode estar fora. (As metas já salvas continuam aparecendo.)</div>}
      {(!carreg || d) && <>
        {nivel === 'loja' && <NivelLoja API={API} gestao={gestao} lojas={lojas} d={d} comp={comp} repN={repN} canal={canal} />}
        {nivel === 'equipe' && <NivelEquipe API={API} gestao={gestao} lojas={lojas} loja={loja} d={d} comp={comp} repN={repN} canal={canal} />}
        {nivel === 'rede' && <NivelRede API={API} gestao={gestao} lojas={lojas} d={d} comp={comp} repN={repN} canal={canal} />}
      </>}
    </div>
  );
}

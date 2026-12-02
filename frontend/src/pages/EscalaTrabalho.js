// EscalaTrabalho.js — Fatia 4: tela do módulo Escala de Trabalho (5x2/6x1).
// Abas: Grade (gerar + grid clicável p/ ajuste manual + alertas), Cadastros (lojas/pessoas/férias/
// feriados/regras) e Previsão de férias. Segue o design system (components/ui.js). Nunca bloqueia:
// o backend gera a melhor escala e os alertas apontam o irregular, com o artigo da lei ao lado.
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import { UI, CORES, Tabs, FiltroBar } from '../components/ui';

const MESES = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SEM = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const LOJA_CORES = ['#0E7C5A', '#2563eb', '#b45309', '#7c3aed', '#be185d', '#0891b2', '#4d7c0f'];
const diaNum = iso => Number(iso.slice(8, 10));

export default function EscalaTrabalho() {
  const { API } = useAuth();
  const hoje = new Date();
  const [aba, setAba] = useState('grade');
  const [opc, setOpc] = useState({ cidades: [], funcoes: [], dias: [] });
  const [cidade, setCidade] = useState('');
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth() + 1);

  useEffect(() => { API.get('/escala-trabalho/opcoes').then(r => { setOpc(r.data); if (!cidade && r.data.cidades[0]) setCidade(r.data.cidades[0]); }).catch(() => {}); }, [API]); // eslint-disable-line

  const alvo = { cidade, ano, mes };
  return (
    <div>
      <Banner titulo="Escala de Trabalho" subtitulo="Geração de escala 5x2/6x1 com regras CLT/CCT — nunca bloqueia, só alerta" />
      <div style={UI.page}>
        <FiltroBar>
          <label style={UI.fld}>Cidade
            <select style={UI.inp} value={cidade} onChange={e => setCidade(e.target.value)}>
              {opc.cidades.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label style={UI.fld}>Mês
            <select style={UI.inp} value={mes} onChange={e => setMes(Number(e.target.value))}>
              {MESES.slice(1).map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
            </select>
          </label>
          <label style={UI.fld}>Ano
            <input style={{ ...UI.inp, width: 80 }} type="number" value={ano} onChange={e => setAno(Number(e.target.value))} />
          </label>
        </FiltroBar>

        <Tabs itens={[['grade', '📅 Grade'], ['cadastros', '🗂️ Cadastros'], ['previsao', '🏖️ Previsão de férias']]} ativa={aba} onChange={setAba} />

        {aba === 'grade' && <GradeView API={API} alvo={alvo} />}
        {aba === 'cadastros' && <Cadastros API={API} cidade={cidade} ano={ano} opc={opc} />}
        {aba === 'previsao' && <Previsao API={API} cidade={cidade} ano={ano} />}
      </div>
    </div>
  );
}

// ───────────────────────── GRADE ─────────────────────────
function GradeView({ API, alvo }) {
  const [grade, setGrade] = useState(null);
  const [al, setAl] = useState(null);
  const [carreg, setCarreg] = useState(false);
  const [menu, setMenu] = useState(null); // {pi, pessoa, dia}
  const corLoja = useMemo(() => { const m = {}; (grade?.lojas || []).forEach((l, i) => { m[l.id] = LOJA_CORES[i % LOJA_CORES.length]; }); return m; }, [grade]);

  const [cober, setCober] = useState({}); // { 'yyyy-MM-dd': texto } — cobertura do dia (moto-taxi etc.)
  const carregar = useCallback(() => {
    if (!alvo.cidade) return;
    API.get('/escala-trabalho/grade', { params: alvo }).then(r => setGrade(r.data.temGrade ? r.data : null)).catch(() => setGrade(null));
    API.get('/escala-trabalho/alertas', { params: alvo }).then(r => setAl(r.data)).catch(() => setAl(null));
    API.get('/escala-trabalho/coberturas', { params: alvo }).then(r => setCober(r.data.coberturas || {})).catch(() => setCober({}));
  }, [API, alvo.cidade, alvo.ano, alvo.mes]); // eslint-disable-line
  useEffect(() => { carregar(); }, [carregar]);
  const salvarCober = (data, texto) => { setCober(c => ({ ...c, [data]: texto })); API.put('/escala-trabalho/coberturas', { cidade: alvo.cidade, data, texto }).catch(() => {}); };

  const gerar = () => { setCarreg(true); API.post('/escala-trabalho/gerar', alvo).then(() => carregar()).catch(e => alert(e.response?.data?.erro || 'Erro ao gerar')).finally(() => setCarreg(false)); };
  const ajustar = (body) => { API.put('/escala-trabalho/grade/ajuste', { ...alvo, ...body }).then(() => { setMenu(null); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };

  // Importar FOLGAS já liberadas (planilha xlsx) e travar na grade. Upload → preview → confirmar.
  const [imp, setImp] = useState(null); // { arquivo, preview, busy }
  const lerArq = (file) => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(file); });
  const enviarImp = (arquivo, aplicar) => API.post('/escala-trabalho/importar-folgas', { cidade: alvo.cidade, anoBaseDez: alvo.ano, arquivo, preview: !aplicar });
  const onArquivoImp = async (file) => { setImp({ busy: true }); try { const arquivo = await lerArq(file); const r = await enviarImp(arquivo, false); setImp({ arquivo, preview: r.data, busy: false }); } catch (e) { alert(e.response?.data?.erro || 'Erro ao ler a planilha'); setImp(null); } };
  const confirmarImp = () => { setImp(x => ({ ...x, busy: true })); enviarImp(imp.arquivo, true).then(r => { alert(`✅ ${r.data.aplicadas} folga(s) travada(s) — ${r.data.meses.map(m => MESES[m.mes] + '/' + m.ano + ': ' + m.aplicadas).join(' · ')}.`); setImp(null); carregar(); }).catch(e => { alert(e.response?.data?.erro || 'Erro ao travar'); setImp(x => ({ ...x, busy: false })); }); };

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <button style={{ ...UI.btn, background: `linear-gradient(95deg,${CORES.marca},${CORES.marcaEsc})`, color: '#fff', borderColor: 'transparent' }} onClick={gerar} disabled={carreg}>
          {carreg ? '⏳ Gerando…' : (grade ? '🔄 Gerar de novo' : '⚙️ Gerar escala')}
        </button>
        <label style={{ ...UI.btn, cursor: 'pointer' }} title="Sobe a planilha de folgas já liberada e trava essas folgas (o substituto o gerador resolve no 5x2)">📥 Importar folgas (planilha)
          <input type="file" accept=".xlsx,.xls" hidden onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onArquivoImp(f); }} />
        </label>
        {grade && <span style={{ fontSize: 11.5, color: CORES.suave }}>Gerado em {String(grade.gerado_em || '').replace('T', ' ').slice(0, 16)} · ajustes manuais são mantidos</span>}
      </div>

      {imp && <div style={{ ...UI.card, border: `1px solid ${CORES.marca}`, marginBottom: 12 }}>
        {imp.busy && !imp.preview ? <div style={{ color: CORES.suave }}>⏳ Lendo a planilha…</div> : imp.preview && <div>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Prévia da importação — {imp.preview.cidade} (aba "{imp.preview.aba}")</div>
          <div style={{ fontSize: 13, marginBottom: 6 }}><b>{imp.preview.total}</b> folga(s) de <b>{imp.preview.pessoas}</b> pessoa(s) serão travadas.</div>
          {imp.preview.naoCasou && imp.preview.naoCasou.length > 0 && <div style={{ fontSize: 12.5, color: '#b45309', marginBottom: 4 }}>⚠️ Não casaram (ficam de fora): <b>{imp.preview.naoCasou.join(', ')}</b> — se forem novatas/apelidos, cadastre e reimporte.</div>}
          {imp.preview.ambiguos && Object.keys(imp.preview.ambiguos).length > 0 && <div style={{ fontSize: 12.5, color: '#b45309', marginBottom: 4 }}>⚠️ Ambíguos (xará, ficam de fora): {Object.entries(imp.preview.ambiguos).map(([k, v]) => `${k} (${v.length})`).join(', ')}.</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={confirmarImp} disabled={imp.busy}>{imp.busy ? '⏳ Travando…' : '✅ Confirmar e travar folgas'}</button>
            <button style={UI.btn} onClick={() => setImp(null)}>Cancelar</button>
          </div>
          <div style={{ fontSize: 11, color: CORES.suave, marginTop: 6 }}>As folgas entram como <b>ajuste manual</b> (cadeado) — o "Gerar escala" mantém elas e preenche o resto no 5x2.</div>
        </div>}
      </div>}

      {!grade && <div style={UI.card}><div style={{ color: CORES.suave, fontSize: 13 }}>Nenhuma escala gerada para {alvo.cidade} · {MESES[alvo.mes]}/{alvo.ano}. Configure lojas e pessoas na aba Cadastros e clique em <b>Gerar escala</b>.</div></div>}

      {grade && <GradeTabela grade={grade} corLoja={corLoja} onCelula={(pi, p, d) => setMenu({ pi, pessoa: p, dia: d })} coberturas={cober} onCobertura={salvarCober} />}
      {grade && al && <Alertas al={al} />}
      {grade && al && al.abonos && al.abonos.lista.length > 0 && <Abonos abonos={al.abonos} />}

      {menu && <CelulaMenu menu={menu} grade={grade} onAjustar={ajustar} onFechar={() => setMenu(null)} />}
    </div>
  );
}

function GradeTabela({ grade, corLoja, onCelula, coberturas = {}, onCobertura }) {
  const lojaAp = {}; (grade.lojas || []).forEach(l => { lojaAp[l.id] = l.apelido || l.nome; });
  const cel = (c) => {
    if (c.t === 'folga') return { txt: 'F', bg: '#f1f5f9', fg: '#94a3b8' };
    if (c.t === 'fe') return { txt: 'Fé', bg: '#dbeafe', fg: '#1d4ed8' };
    if (c.t === 'fer') return { txt: 'Fer', bg: '#fef3c7', fg: '#b45309' };
    if (c.t === 'plantao') return { txt: '$', bg: '#fee2e2', fg: '#b91c1c' };
    const cor = corLoja[c.loja] || CORES.marca;
    return { txt: (lojaAp[c.loja] || '?').slice(0, 3), bg: cor + '22', fg: cor };
  };
  return (
    <div style={{ ...UI.card, overflowX: 'auto', padding: 8 }}>
      <table style={{ ...UI.tabela, fontSize: 11 }}>
        <thead>
          <tr>
            <th style={{ ...UI.th, position: 'sticky', left: 0, background: CORES.fundoTh, zIndex: 2, minWidth: 150 }}>Pessoa</th>
            {grade.dias.map(d => (
              <th key={d.iso} style={{ ...UI.th, textAlign: 'center', padding: '4px 3px', opacity: d.noMes ? 1 : 0.4, background: d.dow === 6 ? '#fef2f2' : (d.feriado ? '#fff7ed' : CORES.fundoTh) }}>
                <div style={{ fontSize: 9, color: CORES.fraco }}>{SEM[d.dow]}</div>
                <div>{diaNum(d.iso)}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grade.cel.map((p, pi) => (
            <tr key={p.id}>
              <td style={{ ...UI.td, position: 'sticky', left: 0, background: '#fff', zIndex: 1, fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.nome + (p.volante ? ' (volante)' : '')}>
                {p.nome.length > 20 ? p.nome.slice(0, 19) + '…' : p.nome}
                {p.funcao && <span style={{ fontSize: 9, color: CORES.fraco, marginLeft: 4 }}>{p.funcao.slice(0, 4)}</span>}
              </td>
              {p.dias.map((c, di) => { const s = cel(c); return (
                <td key={di} onClick={() => onCelula(pi, p, c)} title={c.manual ? 'ajuste manual' : ''}
                  style={{ ...UI.td, textAlign: 'center', padding: 0, cursor: 'pointer', borderTop: '1px solid #f1f3f5' }}>
                  <div style={{ background: s.bg, color: s.fg, fontWeight: 700, padding: '6px 2px', borderRadius: 4, margin: 1, position: 'relative', opacity: grade.dias[di].noMes ? 1 : 0.5, outline: c.manual ? `1.5px solid ${CORES.marcaEsc}` : 'none' }}>
                    {s.txt}{c.dompago && <span style={{ position: 'absolute', top: -1, right: 1, fontSize: 8 }}>$</span>}
                  </div>
                </td>
              ); })}
            </tr>
          ))}
          {onCobertura && <tr>
            <td style={{ ...UI.td, position: 'sticky', left: 0, background: '#fff', zIndex: 1, fontWeight: 600, whiteSpace: 'nowrap', borderTop: '2px solid #e5e7eb' }} title="Quem cobriu a entrega naquele dia (ex.: moto-taxi na folga do entregador)">🏍️ Cobertura</td>
            {grade.dias.map((d, di) => { const t = coberturas[d.iso]; return (
              <td key={di} onClick={() => { const v = window.prompt('Quem cobriu a entrega em ' + diaNum(d.iso) + '/' + MESES[grade.mes || Number(d.iso.slice(5, 7))] + '? (vazio = limpar)', t || ''); if (v !== null) onCobertura(d.iso, v.trim()); }}
                title={t || 'clique p/ anotar quem cobriu'} style={{ ...UI.td, textAlign: 'center', padding: 0, cursor: 'pointer', borderTop: '2px solid #e5e7eb', opacity: d.noMes ? 1 : 0.5 }}>
                <div style={{ background: t ? '#e0f2fe' : 'transparent', color: '#0369a1', fontSize: 8.5, fontWeight: 700, padding: '5px 1px', borderRadius: 4, margin: 1, minHeight: 15, overflow: 'hidden' }}>{t ? (t.length > 9 ? t.slice(0, 8) + '…' : t) : '+'}</div>
              </td>
            ); })}
          </tr>}
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8, fontSize: 10.5, color: CORES.suave }}>
        <span><b style={{ color: CORES.marca }}>ABC</b> trabalha (loja)</span>
        <span><b style={{ color: '#94a3b8' }}>F</b> folga</span>
        <span><b style={{ color: '#1d4ed8' }}>Fé</b> férias</span>
        <span><b style={{ color: '#b45309' }}>Fer</b> feriado (descanso)</span>
        <span><b style={{ color: '#b91c1c' }}>$</b> plantão feriado</span>
        <span>contorno verde = ajuste manual · clique numa célula pra ajustar</span>
      </div>
    </div>
  );
}

function CelulaMenu({ menu, grade, onAjustar, onFechar }) {
  const { pessoa, dia } = menu;
  const d = grade.dias.find(x => x.iso === dia.iso) || {};
  const base = { colaborador_id: pessoa.id, iso: dia.iso };
  return (
    <div onClick={onFechar} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.25)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, padding: 16, minWidth: 280, boxShadow: '0 10px 40px rgba(0,0,0,.2)' }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>{pessoa.nome}</div>
        <div style={{ fontSize: 12, color: CORES.suave, marginBottom: 10 }}>{SEM[d.dow]} {diaNum(dia.iso)} · {dia.iso}{d.feriado ? ` · feriado (${d.feriado})` : ''}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button style={UI.btn} onClick={() => onAjustar({ ...base, t: 'folga' })}>Folga</button>
          {grade.lojas.map(l => <button key={l.id} style={UI.btn} onClick={() => onAjustar({ ...base, t: 'trab', loja: l.id })}>Trabalha na {l.apelido || l.nome}</button>)}
          {d.feriado && <button style={UI.btn} onClick={() => onAjustar({ ...base, t: 'fer' })}>Feriado (descanso)</button>}
          {d.feriado && <button style={UI.btn} onClick={() => onAjustar({ ...base, t: 'plantao' })}>Plantão (trabalha no feriado)</button>}
          {d.dow === 6 && <button style={UI.btn} onClick={() => onAjustar({ ...base, t: 'trab', dompago: true })}>Domingo pago</button>}
          {dia.manual && <button style={{ ...UI.btn, color: CORES.alerta }} onClick={() => onAjustar({ ...base, desfazer: true })}>Desfazer ajuste manual</button>}
          <button style={{ ...UI.btn, marginTop: 4 }} onClick={onFechar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

function Alertas({ al }) {
  const [abrir, setAbrir] = useState(null);
  if (!al.alertas.length) return <div style={{ ...UI.card, color: CORES.ok, fontWeight: 600 }}>✅ Nenhum alerta — escala dentro das regras.</div>;
  return (
    <div style={UI.card}>
      <div style={{ fontWeight: 800, marginBottom: 8 }}>⚠️ Alertas da escala ({al.alertas.length})</div>
      {al.alertas.map((a, i) => (
        <div key={i} style={{ borderTop: i ? '1px solid #f1f3f5' : 'none', padding: '8px 0' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: a.itens.length ? 'pointer' : 'default' }} onClick={() => a.itens.length && setAbrir(abrir === i ? null : i)}>
            <span>{a.grave ? '🔴' : '🟡'}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{a.msg}</div>
              {a.base && <div style={{ fontSize: 11, color: CORES.suave }}>⚖️ {a.base}</div>}
            </div>
            {a.itens.length > 0 && <span style={{ fontSize: 11, color: CORES.fraco }}>{abrir === i ? '▲' : `▼ ${a.itens.length}`}</span>}
          </div>
          {abrir === i && <div style={{ marginLeft: 26, marginTop: 4, fontSize: 11.5, color: CORES.suave, maxHeight: 180, overflowY: 'auto' }}>
            {a.itens.slice(0, 60).map((it, k) => <div key={k}>• {Object.entries(it).map(([kk, vv]) => `${kk}: ${vv}`).join(' · ')}</div>)}
          </div>}
        </div>
      ))}
    </div>
  );
}

function Abonos({ abonos }) {
  return (
    <div style={UI.card}>
      <div style={{ fontWeight: 800, marginBottom: 8 }}>💰 Abonos do mês — total R$ {abonos.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>
      <table style={UI.tabela}>
        <thead><tr><th style={UI.th}>Pessoa</th><th style={{ ...UI.th, textAlign: 'right' }}>Domingo</th><th style={{ ...UI.th, textAlign: 'right' }}>Feriado</th><th style={{ ...UI.th, textAlign: 'right' }}>Total</th></tr></thead>
        <tbody>{abonos.lista.map((x, i) => <tr key={i}><td style={UI.td}>{x.pessoa}</td><td style={{ ...UI.td, textAlign: 'right' }}>{x.domingo || ''}</td><td style={{ ...UI.td, textAlign: 'right' }}>{x.feriado || ''}</td><td style={{ ...UI.td, textAlign: 'right', fontWeight: 700 }}>R$ {x.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

// ───────────────────────── CADASTROS ─────────────────────────
function Cadastros({ API, cidade, ano, opc }) {
  const [sub, setSub] = useState('lojas');
  return (
    <div>
      <Tabs itens={[['lojas', '🏪 Lojas'], ['pessoas', '🧑‍🤝‍🧑 Pessoas'], ['ferias', '🏖️ Férias'], ['feriados', '📆 Feriados'], ['regras', '⚙️ Regras']]} ativa={sub} onChange={setSub} />
      {sub === 'lojas' && <CadLojas API={API} cidade={cidade} />}
      {sub === 'pessoas' && <CadPessoas API={API} cidade={cidade} opc={opc} />}
      {sub === 'ferias' && <CadFerias API={API} cidade={cidade} />}
      {sub === 'feriados' && <CadFeriados API={API} cidade={cidade} ano={ano} />}
      {sub === 'regras' && <CadRegras API={API} />}
    </div>
  );
}

function arrInput(arr, i, v, set) { const a = arr.slice(); a[i] = v; set(a); }

function CadLojas({ API, cidade }) {
  const [lojas, setLojas] = useState([]);
  const [edit, setEdit] = useState(null);
  const carregar = useCallback(() => API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => setLojas(r.data.lojas || [])).catch(() => {}), [API, cidade]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvar = (l) => API.put(`/escala-trabalho/lojas/${l.loja_id}`, l.config && l.config.atividade ? { atividade: l.config.atividade, ...l.config } : l).then(() => { setEdit(null); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  return (
    <div>
      {lojas.map(l => (
        <div key={l.loja_id} style={UI.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div><b>{l.nome}</b> <span style={{ fontSize: 11, color: CORES.suave }}>{l.cidade} · {l.config.atividade}{l.configurada ? '' : ' · (não configurada)'}</span></div>
            <button style={UI.btn} onClick={() => setEdit(edit === l.loja_id ? null : { ...l, config: { ...l.config } })}>{edit && edit.loja_id === l.loja_id ? 'Fechar' : 'Editar'}</button>
          </div>
          {edit && edit.loja_id === l.loja_id && <LojaForm edit={edit} setEdit={setEdit} onSalvar={salvar} />}
          {!(edit && edit.loja_id === l.loja_id) && <div style={{ fontSize: 11, color: CORES.suave, marginTop: 4 }}>Necessidade: {l.config.necessidade.join('/')} · Caixa: {l.config.min_caixa.join('/')}</div>}
        </div>
      ))}
    </div>
  );
}
function LojaForm({ edit, setEdit, onSalvar }) {
  const c = edit.config; const set = (k, v) => setEdit({ ...edit, config: { ...c, [k]: v } });
  const Row = ({ lbl, k, type = 'number' }) => (
    <tr><td style={{ ...UI.td, fontWeight: 600 }}>{lbl}</td>{SEM.map((_, i) => (
      <td key={i} style={{ ...UI.td, padding: 2 }}><input style={{ ...UI.inp, width: type === 'text' ? 54 : 40, padding: '4px 5px', fontSize: 11 }} value={c[k][i] ?? ''} onChange={e => set(k, (() => { const a = c[k].slice(); a[i] = type === 'number' ? Number(e.target.value) : e.target.value; return a; })())} /></td>
    ))}</tr>
  );
  return (
    <div style={{ marginTop: 10, overflowX: 'auto' }}>
      <label style={{ ...UI.fld, marginBottom: 8 }}>Atividade
        <select style={{ ...UI.inp, width: 140 }} value={c.atividade} onChange={e => set('atividade', e.target.value)}><option value="farmacia">Farmácia</option><option value="comercio">Comércio</option></select>
      </label>
      <table style={UI.tabela}><thead><tr><th style={UI.th}></th>{SEM.map(s => <th key={s} style={{ ...UI.th, textAlign: 'center' }}>{s}</th>)}</tr></thead>
        <tbody>
          <Row lbl="Abre? (1/0)" k="abre" /><Row lbl="Abertura" k="abertura" type="text" /><Row lbl="Fechamento" k="fechamento" type="text" />
          <Row lbl="Necessidade" k="necessidade" /><Row lbl="Mín. caixa" k="min_caixa" /><Row lbl="Mín. perfumista" k="min_perfumista" />
          <Row lbl="Mín. entregador" k="min_entregador" /><Row lbl="Mín. online" k="min_online" /><Row lbl="Fecham à noite" k="fecham_noite" />
        </tbody>
      </table>
      <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent', marginTop: 8 }} onClick={() => onSalvar(edit)}>Salvar loja</button>
    </div>
  );
}

function CadPessoas({ API, cidade, opc }) {
  const [pessoas, setPessoas] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [regra, setRegra] = useState({});
  const carregar = useCallback(() => {
    API.get('/escala-trabalho/pessoas', { params: { cidade } }).then(r => setPessoas(r.data.pessoas || [])).catch(() => {});
    API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => setLojas(r.data.lojas || [])).catch(() => {});
    API.get('/escala-trabalho/regras').then(r => setRegra(r.data.regras || r.data || {})).catch(() => {});
  }, [API, cidade]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvar = (p) => API.put(`/escala-trabalho/pessoas/${p.colaborador_id}`, p).then(() => carregar()).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const upd = (i, k, v) => setPessoas(ps => ps.map((p, j) => j === i ? { ...p, [k]: v } : p));
  // jornada ALVO/dia = carga ÷ dias do regime (5x2=42h→8h24; estagiário 30h/6x1→5h). hh:mm p/ mostrar.
  const cargaGlobal = Number(regra.carga_semanal_horas) || 42;
  const alvoDia = (p) => { const regime = p.regime || regra.regime || '5x2'; const dias = regime === '6x1' ? 6 : 5; const carga = (p.carga_semanal_horas != null ? Number(p.carga_semanal_horas) : (p.estagiario ? 30 : cargaGlobal)); return Math.round((carga / dias) * 100) / 100; };
  const horasDia = (str) => { if (!str) return null; let t = 0, n = 0; String(str).split(/[/;,]+/).forEach(f => { const m = f.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/); if (m) { n++; const a = Number(m[1]) + Number(m[2]) / 60; let d = (Number(m[3]) + Number(m[4]) / 60) - a; if (d < 0) d += 24; t += d; } }); if (!n) return null; if (n === 1 && t > 6) t -= (Number(regra.intervalo_horas) || 1); return Math.round(t * 100) / 100; };
  const hhmm = (h) => { if (h == null) return '—'; const H = Math.floor(h); const M = Math.round((h - H) * 60); return M ? `${H}h${String(M).padStart(2, '0')}` : `${H}h`; };
  return (
    <div style={{ ...UI.card, overflowX: 'auto' }}>
      <div style={{ fontSize: 11.5, color: CORES.suave, marginBottom: 8 }}>As pessoas vêm do cadastro de colaboradores. <b>Estagiário</b> entra na escala com regime próprio (6x1, carga própria, pode domingo, fora da necessidade CLT). <b>Função Online</b> p/ atendimento online. O <b>alvo</b> embaixo do horário é a jornada/dia da carga. Salva ao clicar ✓.</div>
      <table style={UI.tabela}>
        <thead><tr>{['Pessoa', 'Função cad.', 'Loja base', 'Volante', 'Função escala', 'Horário semana', 'Estag.', 'Regime', 'Pode dom.', 'Carga sem.', 'Fecha noite', 'Dom. quinz.', 'Faz caixa', ''].map(h => <th key={h} style={UI.th}>{h}</th>)}</tr></thead>
        <tbody>
          {pessoas.map((p, i) => (
            <tr key={p.colaborador_id}>
              <td style={{ ...UI.td, fontWeight: 600, whiteSpace: 'nowrap' }}>{p.nome}</td>
              <td style={{ ...UI.td, color: CORES.suave }}>{p.funcao_cadastro}</td>
              <td style={UI.td}><select style={{ ...UI.inp, padding: '3px 5px', fontSize: 11 }} value={p.loja_base_id || ''} disabled={p.volante} onChange={e => upd(i, 'loja_base_id', e.target.value)}><option value="">—</option>{lojas.map(l => <option key={l.loja_id} value={l.loja_id}>{l.apelido || l.nome}</option>)}</select></td>
              <td style={{ ...UI.td, textAlign: 'center' }}><input type="checkbox" checked={!!p.volante} onChange={e => upd(i, 'volante', e.target.checked)} /></td>
              <td style={UI.td}><select style={{ ...UI.inp, padding: '3px 5px', fontSize: 11 }} value={p.funcao_escala || ''} onChange={e => upd(i, 'funcao_escala', e.target.value)}><option value="">—</option>{opc.funcoes.map(f => <option key={f} value={f}>{f}</option>)}</select></td>
              <td style={UI.td}>
                <input style={{ ...UI.inp, padding: '3px 5px', fontSize: 11, width: 120 }} value={p.horario_semana || ''} placeholder="07:00-13:00 / 17-22" onChange={e => upd(i, 'horario_semana', e.target.value)} />
                {(() => { const alvo = alvoDia(p); const j = horasDia(p.horario_semana); if (alvo == null) return null; return <div style={{ fontSize: 9.5, marginTop: 2, color: j == null ? CORES.suave : (Math.abs(j - alvo) <= 0.17 ? '#15803d' : '#b45309') }}>alvo {hhmm(alvo)}/dia{j != null ? ` · tem ${hhmm(j)}${Math.abs(j - alvo) <= 0.17 ? ' ✓' : ' ⚠️'}` : ''}</div>; })()}
              </td>
              <td style={{ ...UI.td, textAlign: 'center' }}><input type="checkbox" checked={!!p.estagiario} onChange={e => upd(i, 'estagiario', e.target.checked)} title="Estagiário: 6x1, carga própria, pode domingo, fora da necessidade CLT" /></td>
              <td style={UI.td}><select style={{ ...UI.inp, padding: '3px 5px', fontSize: 11 }} value={p.regime || ''} onChange={e => upd(i, 'regime', e.target.value)}><option value="">(global)</option><option value="5x2">5x2</option><option value="6x1">6x1</option></select></td>
              <td style={{ ...UI.td, textAlign: 'center' }}><input type="checkbox" checked={!!p.pode_domingo} onChange={e => upd(i, 'pode_domingo', e.target.checked)} title="Pode ser escalado no domingo sem as travas de domingo" /></td>
              <td style={UI.td}><input type="number" step="0.5" style={{ ...UI.inp, padding: '3px 5px', fontSize: 11, width: 56 }} value={p.carga_semanal_horas == null ? '' : p.carga_semanal_horas} placeholder="global" onChange={e => upd(i, 'carga_semanal_horas', e.target.value === '' ? null : Number(e.target.value))} /></td>
              <td style={{ ...UI.td, textAlign: 'center' }}><input type="checkbox" checked={!!p.fecha_noite} onChange={e => upd(i, 'fecha_noite', e.target.checked)} /></td>
              <td style={{ ...UI.td, textAlign: 'center' }}><input type="checkbox" checked={!!p.domingo_quinzenal} onChange={e => upd(i, 'domingo_quinzenal', e.target.checked)} /></td>
              <td style={{ ...UI.td, textAlign: 'center' }}><input type="checkbox" checked={!!p.tambem_caixa} onChange={e => upd(i, 'tambem_caixa', e.target.checked)} /></td>
              <td style={UI.td}><button style={{ ...UI.btn, padding: '3px 8px' }} onClick={() => salvar(p)}>✓</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CadFerias({ API, cidade }) {
  const [ferias, setFerias] = useState([]);
  const [pessoas, setPessoas] = useState([]);
  const [nova, setNova] = useState({ colaborador_id: '', inicio: '', fim: '' });
  const carregar = useCallback(() => {
    API.get('/escala-trabalho/ferias').then(r => setFerias(r.data.ferias || [])).catch(() => {});
    API.get('/escala-trabalho/pessoas', { params: { cidade } }).then(r => setPessoas(r.data.pessoas || [])).catch(() => {});
  }, [API, cidade]);
  useEffect(() => { carregar(); }, [carregar]);
  const add = () => { if (!nova.colaborador_id || !nova.inicio || !nova.fim) return; API.post('/escala-trabalho/ferias', nova).then(() => { setNova({ colaborador_id: '', inicio: '', fim: '' }); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const del = (id) => API.delete(`/escala-trabalho/ferias/${id}`).then(carregar).catch(() => {});
  return (
    <div style={UI.card}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
        <label style={UI.fld}>Pessoa<select style={UI.inp} value={nova.colaborador_id} onChange={e => setNova({ ...nova, colaborador_id: e.target.value })}><option value="">—</option>{pessoas.map(p => <option key={p.colaborador_id} value={p.colaborador_id}>{p.nome}</option>)}</select></label>
        <label style={UI.fld}>Início<input style={UI.inp} type="date" value={nova.inicio} onChange={e => setNova({ ...nova, inicio: e.target.value })} /></label>
        <label style={UI.fld}>Fim<input style={UI.inp} type="date" value={nova.fim} onChange={e => setNova({ ...nova, fim: e.target.value })} /></label>
        <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={add}>Adicionar</button>
      </div>
      <table style={UI.tabela}><thead><tr><th style={UI.th}>Pessoa</th><th style={UI.th}>Início</th><th style={UI.th}>Fim</th><th style={UI.th}></th></tr></thead>
        <tbody>{ferias.map(f => <tr key={f.id}><td style={UI.td}>{f.nome}</td><td style={UI.td}>{f.inicio}</td><td style={UI.td}>{f.fim}</td><td style={UI.td}><button style={{ ...UI.btn, color: CORES.alerta, padding: '3px 8px' }} onClick={() => del(f.id)}>Excluir</button></td></tr>)}</tbody>
      </table>
    </div>
  );
}

function CadFeriados({ API, cidade, ano }) {
  const [fer, setFer] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [novo, setNovo] = useState({ data: '', nome: '', tipo: 'permitido' });
  const carregar = useCallback(() => {
    API.get('/escala-trabalho/feriados', { params: { ano } }).then(r => setFer(r.data.feriados || [])).catch(() => {});
    API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => setLojas(r.data.lojas || [])).catch(() => {});
  }, [API, cidade, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const add = () => { if (!novo.data) return; API.post('/escala-trabalho/feriados', novo).then(() => { setNovo({ data: '', nome: '', tipo: 'permitido' }); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const setSit = (f, lojaId, situacao) => { const lojasUp = lojas.map(l => ({ loja_id: l.loja_id, situacao: l.loja_id === lojaId ? situacao : (f.lojas.find(s => s.loja_id === l.loja_id)?.situacao || 'normal') })); API.post('/escala-trabalho/feriados', { ...f, lojas: lojasUp }).then(carregar).catch(() => {}); };
  const del = (id) => API.delete(`/escala-trabalho/feriados/${id}`).then(carregar).catch(() => {});
  return (
    <div style={UI.card}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
        <label style={UI.fld}>Data<input style={UI.inp} type="date" value={novo.data} onChange={e => setNovo({ ...novo, data: e.target.value })} /></label>
        <label style={UI.fld}>Nome<input style={UI.inp} value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} /></label>
        <label style={UI.fld}>Tipo<select style={UI.inp} value={novo.tipo} onChange={e => setNovo({ ...novo, tipo: e.target.value })}><option value="permitido">Permitido (R$110)</option><option value="vedado">Vedado (só plantão, R$130)</option></select></label>
        <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={add}>Adicionar</button>
      </div>
      {fer.map(f => (
        <div key={f.id} style={{ borderTop: '1px solid #f1f3f5', padding: '8px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div><b>{f.data}</b> {f.nome} <span style={{ fontSize: 11, color: f.tipo === 'vedado' ? CORES.alerta : CORES.suave }}>· {f.tipo}</span></div>
            <button style={{ ...UI.btn, color: CORES.alerta, padding: '3px 8px' }} onClick={() => del(f.id)}>Excluir</button>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
            {lojas.map(l => { const s = f.lojas.find(x => x.loja_id === l.loja_id)?.situacao || 'normal'; return (
              <label key={l.loja_id} style={{ ...UI.fld, flexDirection: 'row', alignItems: 'center', gap: 4 }}>{l.apelido || l.nome}:
                <select style={{ ...UI.inp, padding: '3px 5px', fontSize: 11 }} value={s} onChange={e => setSit(f, l.loja_id, e.target.value)}><option value="normal">normal</option><option value="fechada">fechada</option><option value="plantao">plantão</option></select>
              </label>
            ); })}
          </div>
        </div>
      ))}
    </div>
  );
}

function CadRegras({ API }) {
  const [r, setR] = useState(null);
  useEffect(() => { API.get('/escala-trabalho/regras').then(x => setR(x.data.regras)).catch(() => {}); }, [API]);
  if (!r) return null;
  const set = (k, v) => setR({ ...r, [k]: v });
  const salvar = () => API.put('/escala-trabalho/regras', r).then(x => { setR(x.data.regras); alert('Regras salvas.'); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const Num = ({ lbl, k }) => <label style={UI.fld}>{lbl}<input style={{ ...UI.inp, width: 90 }} type="number" value={r[k]} onChange={e => set(k, Number(e.target.value))} /></label>;
  return (
    <div style={UI.card}>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={UI.fld}>Regime<select style={UI.inp} value={r.regime} onChange={e => set('regime', e.target.value)}><option value="5x2">5x2 (2 folgas)</option><option value="6x1">6x1 (1 folga)</option></select></label>
        <Num lbl="Máx. dias seguidos" k="max_dias_seguidos" />
        <Num lbl="Máx. domingos seguidos" k="max_domingos_seguidos" />
        <Num lbl="Domingos compensáveis/mês" k="domingos_compensaveis_mes" />
        <Num lbl="Abono domingo (R$)" k="abono_domingo" />
        <Num lbl="Abono feriado permitido" k="abono_feriado_permitido" />
        <Num lbl="Abono feriado vedado" k="abono_feriado_vedado" />
        <Num lbl="Jornada máx dom/feriado (h)" k="jornada_max_dom_fer" />
        <Num lbl="Descanso mínimo (h)" k="descanso_min_horas" />
        <Num lbl="Carga semanal (h) — 5x2" k="carga_semanal_horas" />
        <Num lbl="Intervalo/almoço (h)" k="intervalo_horas" />
        <label style={{ ...UI.fld, flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={!!r.preferir_domingos_alternados} onChange={e => set('preferir_domingos_alternados', e.target.checked)} />Preferir domingos alternados</label>
      </div>
      <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent', marginTop: 12 }} onClick={salvar}>Salvar regras</button>
      <div style={{ fontSize: 11, color: CORES.suave, marginTop: 8 }}>Base: CF art. 7º XIII; CLT arts. 66, 67, 386; Lei 10.101/2000; CCT cl. 7ª/8ª; Portaria MTE 1.316/2026.</div>
    </div>
  );
}

// ───────────────────────── PREVISÃO DE FÉRIAS ─────────────────────────
function Previsao({ API, cidade, ano }) {
  const [p, setP] = useState(null);
  useEffect(() => { if (cidade) API.get('/escala-trabalho/previsao-ferias', { params: { cidade, ano } }).then(r => setP(r.data)).catch(() => setP(null)); }, [API, cidade, ano]);
  if (!p) return <div style={UI.card}><div style={{ color: CORES.suave }}>Carregando…</div></div>;
  return (
    <div style={UI.card}>
      <div style={{ fontSize: 12, color: CORES.suave, marginBottom: 10 }}>{cidade} · {ano} · {p.ativos} pessoas ativas · necessidade semanal {p.necessidadeSemanal} · sobra da equipe {p.sobraSemana}/semana · {p.diasPorPessoa} dias/pessoa</div>
      <table style={UI.tabela}>
        <thead><tr><th style={UI.th}>Mês</th><th style={{ ...UI.th, textAlign: 'right' }}>Dias de férias</th><th style={{ ...UI.th, textAlign: 'right' }}>Pessoas a mais necessárias</th></tr></thead>
        <tbody>{p.meses.map(m => <tr key={m.mes} style={{ background: m.pessoasAMais > 0 ? '#fff7ed' : '#fff' }}>
          <td style={UI.td}>{MESES[m.mes]}</td><td style={{ ...UI.td, textAlign: 'right' }}>{Math.round(m.diasFerias)}</td>
          <td style={{ ...UI.td, textAlign: 'right', fontWeight: 700, color: m.pessoasAMais > 0 ? CORES.alerta : CORES.ok }}>{m.pessoasAMais > 0 ? `+${m.pessoasAMais}` : '0'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  );
}

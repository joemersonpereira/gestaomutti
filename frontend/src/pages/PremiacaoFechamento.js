import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';

const hoje = new Date();
const brl = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TIPO_LBL = { premiacao: 'Premiação', perfumaria: 'Perfumaria', kits: 'Kits', unidades: 'Unidades', vitaminas: 'Vitaminas' };

export default function PremiacaoFechamento() {
  const { API } = useAuth();
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano, setAno] = useState(hoje.getFullYear());
  const [dados, setDados] = useState({ linhas: [], resumo: {}, relatorios: [], cfg: {} });
  const [cfg, setCfg] = useState({ uv_valor_un: 0, kit_min: 100, kit_alto: 250, kit_baixo: 120 });
  const [msg, setMsg] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [soPendentes, setSoPendentes] = useState(false);
  const [contas, setContas] = useState([]);
  const [contasAberto, setContasAberto] = useState(false);
  const [sel, setSel] = useState(new Set());
  const [pctLote, setPctLote] = useState('5');

  const carregar = useCallback(() => {
    setCarregando(true);
    API.get('/premiacao-fechamento', { params: { mes, ano } }).then(r => {
      setDados(r.data); setCfg({ ...cfg, ...r.data.cfg });
    }).catch(() => setMsg('Erro ao carregar.')).finally(() => setCarregando(false));
  }, [API, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const carregarContas = useCallback(() => { API.get('/premiacao-fechamento/contas').then(r => setContas(r.data.contas || [])).catch(() => {}); }, [API]);
  useEffect(() => { carregarContas(); }, [carregarContas]);

  async function subirIds(files) {
    const lista = Array.from(files || []); if (!lista.length) return;
    setMsg(''); let at = 0; const nao = []; const erros = [];
    for (const f of lista) {
      try {
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
        const r = await API.post('/premiacao-fechamento/importar-ids', { conteudoBase64: b64, nomeArquivo: f.name });
        at += r.data.atualizados; nao.push(...(r.data.nao_achados || []));
      } catch (e) { erros.push(`${f.name}: ${e.response?.data?.erro || 'erro'}`); }
    }
    setMsg(`✅ ${at} ID(s)/vínculo(s) preenchidos no cadastro.` + (nao.length ? ` ⚠️ ${nao.length} CPF(s) sem colaborador no sistema (outras razões sociais ou cadastro faltando).` : '') + (erros.length ? ' ' + erros.join(' · ') : ''));
    carregar(); carregarContas();
  }
  async function subirDifCaixa(files) {
    const f = (files || [])[0]; if (!f) return;
    setMsg('⏳ Lendo diferenças de caixa…');
    try {
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
      const r = await API.post('/premiacao-fechamento/dif-caixa', { conteudoBase64: b64, nomeArquivo: f.name, mes, ano });
      setMsg(`✅ ${r.data.aplicados} diferença(s) de caixa descontada(s).` + (r.data.nao_achados && r.data.nao_achados.length ? ` ⚠️ ${r.data.nao_achados.length} não casaram (nome/CPF).` : ''));
      carregar();
    } catch (e) { setMsg(e.response?.data?.erro || 'Erro ao subir diferenças de caixa.'); }
  }
  async function aplicarLote(ids, pct) {
    if (!ids.length) { setMsg('Nenhum colaborador para aplicar.'); return; }
    try { await API.post('/premiacao-fechamento/item-lote', { mes, ano, colaborador_ids: ids, premiacao_pct: pct }); setMsg(`✅ ${pct}% aplicado a ${ids.length} vendedor(es).`); setSel(new Set()); carregar(); }
    catch (e) { setMsg(e.response?.data?.erro || 'Erro ao aplicar em massa.'); }
  }
  async function salvarConta(c) {
    try { const r = await API.post('/premiacao-fechamento/contas', c); setContas(r.data.contas || []); setMsg('✅ Conta Pay X salva.'); }
    catch { setMsg('Erro ao salvar a conta.'); }
  }

  async function subirArquivos(files) {
    setMsg('');
    const lista = Array.from(files || []);
    if (!lista.length) return;
    let ok = 0; const erros = [];
    for (const f of lista) {
      try {
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
        const r = await API.post('/premiacao-fechamento/importar', { conteudoBase64: b64, nomeArquivo: f.name });
        ok++;
        // se o relatório for de outro período, pula pra ele
        if (r.data.mes && (r.data.mes !== mes || r.data.ano !== ano)) { setMes(r.data.mes); setAno(r.data.ano); }
      } catch (e) { erros.push(`${f.name}: ${e.response?.data?.erro || 'erro'}`); }
    }
    setMsg((ok ? `✅ ${ok} relatório(s) importado(s). ` : '') + (erros.length ? '⚠️ ' + erros.join(' · ') : ''));
    carregar();
  }

  async function salvarLinha(l, patch) {
    if (fechado) return;
    const body = {
      mes, ano, colaborador_id: l.colaborador_id,
      premiacao_pct: l.premiacao_pct, meta_bateu: l.meta_bateu, gestao_valor: l.gestao_valor,
      dif_caixa: l.dif_caixa, outros_desc: l.outros_desc, obs: l.obs, ...patch,
    };
    // recálculo local pra resposta imediata
    setDados(d => ({ ...d, linhas: d.linhas.map(x => x === l ? recalc({ ...x, ...patch }) : x) }));
    try { await API.post('/premiacao-fechamento/item', body); } catch { setMsg('Erro ao salvar linha.'); }
  }
  function recalc(l) {
    const premiacao_valor = l.premiacao_pct != null ? round(l.premiacao_venda * l.premiacao_pct / 100) : 0;
    const gestao_valor = l.gestao ? (Number(l.gestao_valor) || 0) : 0;
    const bruto = round(premiacao_valor + l.perfumaria_valor + l.vitaminas_valor + l.unidades_valor + l.kits_valor + gestao_valor);
    const descontos = round((Number(l.dif_caixa) || 0) + (Number(l.outros_desc) || 0));
    return { ...l, premiacao_valor, gestao_valor, bruto, descontos, liquido: round(bruto - descontos) };
  }

  async function salvarCfg() {
    try { const r = await API.post('/premiacao-fechamento/config', cfg); setCfg(r.data.cfg); setMsg('✅ Valores salvos.'); carregar(); }
    catch { setMsg('Erro ao salvar valores.'); }
  }

  const fechado = !!dados.fechado;
  async function fecharMes(reabrir) {
    if (!reabrir && !window.confirm('Fechar o mês trava todas as decisões e os relatórios deste período. Continuar?')) return;
    try { await API.post('/premiacao-fechamento/' + (reabrir ? 'reabrir' : 'fechar'), { mes, ano }); setMsg(reabrir ? '🔓 Mês reaberto.' : '🔒 Mês fechado.'); carregar(); }
    catch (e) { setMsg(e.response?.data?.erro || 'Erro ao mudar o status.'); }
  }
  async function exportarCarga() {
    try {
      const r = await API.get('/premiacao-fechamento/exportar', { params: { mes, ano }, responseType: 'blob' });
      const semId = Number(r.headers['x-sem-id'] || 0);
      const a = document.createElement('a'); a.href = URL.createObjectURL(r.data);
      a.download = `cargas_premiacao_${String(mes).padStart(2, '0')}_${ano}.zip`; a.click(); URL.revokeObjectURL(a.href);
      setMsg(semId ? `✅ Cargas geradas (1 arquivo por CNPJ, no ZIP). ⚠️ ${semId} colaborador(es) pagáveis SEM ID Premiação — preencha o ID.` : '✅ Cargas geradas: 1 arquivo por CNPJ (ZIP), no modelo Pay X.');
    } catch { setMsg('Erro ao exportar a carga.'); }
  }

  const linhas = dados.linhas
    .filter(l => !filtro || String(l.nome).toLowerCase().includes(filtro.toLowerCase()))
    .filter(l => !soPendentes || l.premiacao_venda > 0 && l.premiacao_pct == null);
  const elegiveis = linhas.filter(l => l.premiacao_venda > 0 && !l.sem_cadastro && l.colaborador_id);
  const toggleSel = id => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div style={s.wrap}>
      <Banner emoji="💵" titulo="Premiação" cor="verde" sub="Suba os relatórios do ERP, escolha os % e os descontos, e feche o prêmio por colaborador." />

      <RegrasPlanos API={API} />

      {/* período + upload */}
      <div style={s.card}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select style={s.sel} value={mes} onChange={e => setMes(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}
          </select>
          <input style={{ ...s.sel, width: 90 }} type="number" value={ano} onChange={e => setAno(Number(e.target.value))} />
          <button style={s.btnSec} onClick={() => { if (fechado) return carregar(); setCarregando(true); API.post('/premiacao-fechamento/puxar-erp', { mes, ano }).then(() => carregar()).catch(e => { setCarregando(false); alert(e.response?.data?.erro || 'Erro ao atualizar do ERP'); }); }} title="Puxa os dados frescos do ERP (planos de remuneração) e atualiza o retrato.">🔄 Atualizar</button>
          {dados.ao_vivo
            ? <span style={{ ...s.chip, ...s.chipOn }} title="Ainda sem retrato do dia — calculando ao vivo do ERP.">⚡ Monitor ao vivo (ERP)</span>
            : dados.atualizado_em
              ? <span style={{ fontSize: 11.5, color: '#7a8a8c' }}>📸 Atualizado em {new Date(dados.atualizado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · retrato diário 15h{!fechado && <> · <button onClick={() => { setCarregando(true); API.post('/premiacao-fechamento/puxar-erp', { mes, ano }).then(() => carregar()).catch(e => { setCarregando(false); alert(e.response?.data?.erro || 'Erro ao atualizar do ERP'); }); }} style={{ border: 'none', background: 'none', color: '#0E7C5A', cursor: 'pointer', fontWeight: 700, padding: 0, fontSize: 11.5 }}>atualizar agora</button></>}</span>
              : null}
          <label style={{ ...s.btnSec, opacity: fechado ? 0.45 : 1, pointerEvents: fechado ? 'none' : 'auto' }} title="Alternativa: subir os 5 relatórios Excel exportados do ERP (substitui o ao vivo deste mês).">
            ⬆️ Subir relatórios (Excel)
            <input type="file" multiple accept=".xls,.xlsx,.csv" style={{ display: 'none' }} disabled={fechado} onChange={e => subirArquivos(e.target.files)} />
          </label>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {['premiacao', 'perfumaria', 'kits', 'unidades', 'vitaminas'].map(t => {
              const tem = !!(dados.resumo && dados.resumo[t] > 0);
              return <span key={t} style={{ ...s.chip, ...(tem ? s.chipOn : {}) }} title={tem ? 'Tem valor neste mês' : 'Sem valor (R$ 0) neste mês'}>{tem ? '✓ ' : '○ '}{TIPO_LBL[t]}</span>;
            })}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          {fechado
            ? <span style={{ ...s.chip, background: '#FBE7E2', borderColor: '#A3372A', color: '#A3372A', fontWeight: 700 }}>🔒 Mês fechado{dados.fechado_por ? ' · ' + dados.fechado_por : ''}</span>
            : <span style={{ ...s.chip, ...s.chipOn }}>🔓 Em aberto</span>}
          <label style={{ ...s.btnSec, opacity: fechado ? 0.45 : 1, pointerEvents: fechado ? 'none' : 'auto' }}>
            🎟️ Importar IDs/vínculos (cargas)
            <input type="file" multiple accept=".xls,.xlsx" style={{ display: 'none' }} disabled={fechado} onChange={e => subirIds(e.target.files)} />
          </label>
          <label style={{ ...s.btnSec, opacity: fechado ? 0.45 : 1, pointerEvents: fechado ? 'none' : 'auto' }} title="Sobe uma planilha (CPF ou Nome + coluna de diferença/valor) e desconta a diferença de caixa de cada colaborador.">
            💸 Diferenças de caixa
            <input type="file" accept=".xls,.xlsx,.csv" style={{ display: 'none' }} disabled={fechado} onChange={e => subirDifCaixa(e.target.files)} />
          </label>
          <button style={s.btnSec} onClick={exportarCarga} disabled={!dados.linhas.length}>⬇️ Exportar cargas (ZIP · 1 por CNPJ)</button>
          {fechado
            ? <button style={s.btnSec} onClick={() => fecharMes(true)}>🔓 Reabrir mês</button>
            : <button style={s.btn} onClick={() => fecharMes(false)} disabled={!dados.relatorios.length}>🔒 Fechar mês</button>}
        </div>
        {msg && <div style={{ fontSize: 12, marginTop: 8, color: msg.startsWith('✅') || msg.startsWith('🔒') || msg.startsWith('🔓') ? '#0C5A43' : '#993C1D' }}>{msg}</div>}
      </div>

      {/* valores cadastráveis */}
      <div style={s.card}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Valores do fechamento</div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Campo label="R$/unidade (Unidades vendidas)" v={cfg.uv_valor_un} on={v => setCfg({ ...cfg, uv_valor_un: v })} step="0.01" />
          <Campo label="Kit caixa — mínimo (un)" v={cfg.kit_min} on={v => setCfg({ ...cfg, kit_min: v })} />
          <Campo label="Kit caixa — ≥ mínimo (R$)" v={cfg.kit_alto} on={v => setCfg({ ...cfg, kit_alto: v })} step="0.01" />
          <Campo label="Kit caixa — < mínimo (R$)" v={cfg.kit_baixo} on={v => setCfg({ ...cfg, kit_baixo: v })} step="0.01" />
          <button style={s.btn} onClick={salvarCfg}>Salvar valores</button>
        </div>
        <div style={{ fontSize: 11, color: '#7a8a8c', marginTop: 6 }}>As vitaminas são pagas por faixa de quantidade (R$/unidade) — edite abaixo quando precisar.</div>
      </div>

      <FaixasVitaminas API={API} onSalvo={carregar} />

      {/* contas Pay X por CNPJ — recolhido por padrão (config capturada na importação, raramente muda) */}
      <div style={s.card}>
        <div onClick={() => setContasAberto(a => !a)} style={{ fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
          🏦 Contas Pay X (uma carga por CNPJ) <span style={{ color: '#0E7C5A' }}>{contasAberto ? '▲' : '▼'}</span>
          {!contasAberto && <span style={{ fontSize: 11, fontWeight: 400, color: '#7a8a8c', marginLeft: 'auto' }}>{contas.length} conta(s) · capturadas na importação</span>}
        </div>
        {contasAberto && <>
          <div style={{ fontSize: 11, color: '#7a8a8c', margin: '8px 0 10px' }}>Cada conta vira uma aba no export. Produto, código e taxa saem no cabeçalho da carga — ajuste aqui se precisar. Capturadas ao importar as cargas.</div>
          {contas.length === 0 && <div style={{ fontSize: 12, color: '#999' }}>Nenhuma conta ainda. Importe as cargas preenchidas (botão acima) para capturar os CNPJs.</div>}
          {contas.map((c, i) => (
            <div key={c.cnpj} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 600, width: 150 }}>{c.cnpj_fmt || c.cnpj}</span>
              <input style={{ ...s.inNum, width: 190, textAlign: 'left' }} value={c.empresa_nome || ''} placeholder="Empresa" onChange={e => setContas(cs => cs.map((x, j) => j === i ? { ...x, empresa_nome: e.target.value } : x))} />
              <input style={{ ...s.inNum, width: 170, textAlign: 'left' }} value={c.produto || ''} placeholder="Produto" onChange={e => setContas(cs => cs.map((x, j) => j === i ? { ...x, produto: e.target.value } : x))} />
              <input style={{ ...s.inNum, width: 60, textAlign: 'left' }} value={c.codigo || ''} placeholder="Cód" onChange={e => setContas(cs => cs.map((x, j) => j === i ? { ...x, codigo: e.target.value } : x))} />
              <span style={{ fontSize: 11, color: '#7a8a8c' }}>Taxa</span>
              <input style={{ ...s.inNum, width: 64 }} type="number" step="0.01" value={c.taxa_adm ?? ''} placeholder="%" onChange={e => setContas(cs => cs.map((x, j) => j === i ? { ...x, taxa_adm: e.target.value } : x))} />
              <span style={{ fontSize: 11, color: '#7a8a8c' }}>%</span>
              <button style={s.btnSec} onClick={() => salvarConta(contas[i])}>Salvar</button>
            </div>
          ))}
        </>}
      </div>

      {/* resumo — todos os cards numa linha só (rola na horizontal em telas estreitas) */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'nowrap', overflowX: 'auto', marginBottom: 12, paddingBottom: 2 }}>
        <Stat t="Colaboradores" v={dados.resumo.colaboradores || 0} />
        <Stat t="Prêmio bruto" v={brl(dados.resumo.bruto)} acc="#0E7C5A" />
        <Stat t="Descontos" v={brl(dados.resumo.descontos)} acc="#A3372A" />
        <Stat t="Líquido a pagar" v={brl(dados.resumo.liquido)} acc="#0E7C5A" forte />
        <Stat t="Premiação" v={brl(dados.resumo.premiacao)} acc="#0C6A7E" />
        <Stat t="Perfumaria" v={brl(dados.resumo.perfumaria)} acc="#9E3B7A" />
        <Stat t="Vitaminas" v={brl(dados.resumo.vitaminas)} acc="#0C6A7E" />
        <Stat t="Unidades" v={brl(dados.resumo.unidades)} acc="#0C6A7E" />
        <Stat t="Kits" v={brl(dados.resumo.kits)} acc="#0C6A7E" />
        {dados.resumo.gestao ? <Stat t="Gestão" v={brl(dados.resumo.gestao)} acc="#8A5A12" /> : null}
        {dados.resumo.sem_cadastro ? <Stat t="Sem cadastro" v={dados.resumo.sem_cadastro} acc="#B45309" /> : null}
      </div>

      {/* tabela */}
      <div style={s.card}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
          <input style={{ ...s.sel, width: 220 }} placeholder="Buscar colaborador…" value={filtro} onChange={e => setFiltro(e.target.value)} />
          <label style={{ fontSize: 12, color: '#444', display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={soPendentes} onChange={e => setSoPendentes(e.target.checked)} /> Só quem falta escolher o %
          </label>
          {carregando && <span style={{ fontSize: 12, color: '#999' }}>carregando…</span>}
          <span style={{ marginLeft: 'auto', fontSize: 12, color: '#7a8a8c' }}>{linhas.length} linha(s)</span>
        </div>
        {!fechado && elegiveis.length > 0 && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8, background: '#f1f8f5', border: '1px solid #d7ebe4', borderRadius: 10, padding: '8px 10px' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#0C5A43' }}>Aplicar %:</span>
            <select style={s.selMini} value={pctLote} onChange={e => setPctLote(e.target.value)}>
              <option value="3">3%</option><option value="4">4%</option><option value="5">5%</option>
            </select>
            <button style={s.btnSec} onClick={() => aplicarLote(elegiveis.map(l => l.colaborador_id), pctLote)}>a todos os filtrados ({elegiveis.length})</button>
            <button style={s.btnSec} onClick={() => aplicarLote([...sel], pctLote)} disabled={!sel.size}>aos selecionados ({sel.size})</button>
            {sel.size > 0 && <button style={{ ...s.btnSec, border: 'none', color: '#7a8a8c' }} onClick={() => setSel(new Set())}>limpar seleção</button>}
          </div>
        )}
        {dados.linhas.length === 0 && <div style={{ fontSize: 13, color: '#999', padding: 10 }}>Nada em {String(mes).padStart(2, '0')}/{ano}. Clique em <strong>⚡ Puxar do ERP (ao vivo)</strong> para carregar as bases dos planos — ou suba os relatórios Excel.</div>}
        {dados.linhas.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={s.tbl}>
              <thead>
                <tr>
                  <th style={{ ...s.thC, width: 26 }}><input type="checkbox" title="Selecionar todos os filtrados" checked={elegiveis.length > 0 && elegiveis.every(l => sel.has(l.colaborador_id))} onChange={e => setSel(e.target.checked ? new Set(elegiveis.map(l => l.colaborador_id)) : new Set())} /></th>
                  <th style={s.th}>Colaborador</th>
                  <th style={s.thR}>Venda</th>
                  <th style={s.thC}>%</th>
                  <th style={s.thR}>Premiação</th>
                  <th style={s.thR}>Perfum.</th>
                  <th style={s.thR}>Vitam.</th>
                  <th style={s.thR}>Unid.</th>
                  <th style={s.thR}>Kits</th>
                  <th style={s.thC}>Gestão</th>
                  <th style={s.thR}>Dif. caixa</th>
                  <th style={s.thR}>Outros</th>
                  <th style={s.thR}>Líquido</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l, i) => (
                  <tr key={l.colaborador_id || 'x' + i} style={{ borderTop: '1px solid #f0f2f4', background: l.sem_cadastro ? '#FBF6EC' : (sel.has(l.colaborador_id) ? '#eef7f3' : 'transparent') }}>
                    <td style={s.tdC}>{l.premiacao_venda > 0 && !l.sem_cadastro && l.colaborador_id ? <input type="checkbox" checked={sel.has(l.colaborador_id)} onChange={() => toggleSel(l.colaborador_id)} /> : null}</td>
                    <td style={s.td}>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{l.nome}</div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 2, flexWrap: 'wrap' }}>
                        {l.loja_nome && <span style={s.tag}>{l.loja_nome}</span>}
                        {l.perfumista && <span style={{ ...s.tag, ...s.tagPink }}>perfum.</span>}
                        {l.caixa && <span style={{ ...s.tag, ...s.tagGreen }}>caixa</span>}
                        {l.gestao && <span style={{ ...s.tag, ...s.tagAmber }}>{l.gestao === 'gerente' ? 'gerente' : 'liderança'}</span>}
                        {l.sem_cadastro && <span style={{ ...s.tag, ...s.tagWarn }}>sem cadastro</span>}
                        {l.inativo && <span style={{ ...s.tag, ...s.tagWarn }}>inativo</span>}
                      </div>
                    </td>
                    <td style={s.tdR}>{l.premiacao_venda ? brl(l.premiacao_venda) : (l.gestao && l.loja_premiacao_venda ? <span style={s.lojaCtx} title="Venda da loja (contexto — não é prêmio individual)">{brl(l.loja_premiacao_venda)}</span> : '—')}</td>
                    <td style={s.tdC}>
                      {l.premiacao_venda > 0 && !l.sem_cadastro ? (
                        <select style={s.selMini} disabled={fechado} value={l.premiacao_pct ?? ''} onChange={e => salvarLinha(l, { premiacao_pct: e.target.value === '' ? null : Number(e.target.value) })}>
                          <option value="">—</option><option value="3">3%</option><option value="4">4%</option><option value="5">5%</option>
                        </select>
                      ) : '—'}
                    </td>
                    <td style={{ ...s.tdR, fontWeight: 700, color: l.premiacao_valor ? '#0E7C5A' : '#bbb' }}>{l.premiacao_valor ? brl(l.premiacao_valor) : '—'}</td>
                    <td style={s.tdR} title={l.perfumaria_venda ? `${brl(l.perfumaria_venda)} × ${l.perfumaria_pct}%` : ''}>{l.perfumaria_valor ? brl(l.perfumaria_valor) : (l.gestao && l.loja_perfumaria_valor ? <span style={s.lojaCtx} title="Perfumaria da loja (contexto)">{brl(l.loja_perfumaria_valor)}</span> : '—')}</td>
                    <td style={s.tdR} title={l.vitaminas_qtd ? `${l.vitaminas_qtd} un × ${brl(l.vitaminas_un)}` : ''}>{l.vitaminas_valor ? brl(l.vitaminas_valor) : (l.gestao && l.loja_vitaminas_valor ? <span style={s.lojaCtx} title="Vitaminas da loja (contexto)">{brl(l.loja_vitaminas_valor)}</span> : '—')}</td>
                    <td style={s.tdR} title={l.unidades_qtd ? `${l.unidades_qtd} un` : ''}>{l.unidades_valor ? brl(l.unidades_valor) : (l.gestao && l.loja_unidades_valor ? <span style={s.lojaCtx} title="Unidades da loja (contexto)">{brl(l.loja_unidades_valor)}</span> : '—')}</td>
                    <td style={s.tdR} title={l.kits_qtd ? `${l.kits_qtd} kits` : ''}>{l.kits_valor ? brl(l.kits_valor) : (l.gestao && l.loja_kits_valor ? <span style={s.lojaCtx} title="Kits da loja (contexto)">{brl(l.loja_kits_valor)}</span> : (l.kits_qtd ? l.kits_qtd + 'un' : '—'))}</td>
                    <td style={s.tdC}>
                      {l.gestao && !l.sem_cadastro ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'center' }}>
                          <label style={{ fontSize: 10, color: '#444', display: 'flex', gap: 3, alignItems: 'center' }}>
                            <input type="checkbox" disabled={fechado} checked={!!l.meta_bateu} onChange={e => salvarLinha(l, e.target.checked ? { meta_bateu: true, gestao_valor: (Number(l.gestao_valor) > 0 ? l.gestao_valor : (l.gestao_valor_cheio || 0)) } : { meta_bateu: false, gestao_valor: 0 })} /> bateu
                          </label>
                          <input style={{ ...s.inNum, width: 74 }} type="number" disabled={fechado} placeholder={l.gestao_valor_cheio ? brl(l.gestao_valor_cheio) : 'R$'} value={l.gestao_valor || ''} onChange={e => salvarLinha(l, { gestao_valor: Number(e.target.value) || 0 })} />
                        </div>
                      ) : '—'}
                    </td>
                    <td style={s.tdR}>{!l.sem_cadastro ? <input style={s.inNum} type="number" disabled={fechado} placeholder="0" value={l.dif_caixa || ''} onChange={e => salvarLinha(l, { dif_caixa: Number(e.target.value) || 0 })} /> : '—'}</td>
                    <td style={s.tdR}>{!l.sem_cadastro ? <input style={s.inNum} type="number" disabled={fechado} placeholder="0" value={l.outros_desc || ''} onChange={e => salvarLinha(l, { outros_desc: Number(e.target.value) || 0 })} /> : '—'}</td>
                    <td style={{ ...s.tdR, fontWeight: 800, color: '#13233a' }}>{brl(l.liquido)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={s.info}>💡 A base vem dos relatórios "Análise de Plano de Remuneração" do ERP (os que você baixa). Suba os 5 e o sistema cruza com o cadastro. Só o 💄 perfumista recebe perfumaria, só o 💰 caixa recebe kits, e o 🏅 gerente/liderança recebe a premiação de gestão (marque "bateu" e informe o valor). Linhas em bege são nomes do relatório sem cadastro no sistema — ajuste o cadastro (ou marque os marcadores) para entrarem no cálculo.</div>
    </div>
  );
}

const round = n => Math.round((Number(n) || 0) * 100) / 100;

// 📋 Regras dos planos de remuneração (ERP): cada plano com tudo que o compõe.
function RegrasPlanos({ API }) {
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [exp, setExp] = useState(null);
  const [busca, setBusca] = useState({});
  useEffect(() => {
    if (aberto && dados === null) {
      API.get('/premiacao-fechamento/planos-erp').then(r => setDados(r.data)).catch(e => setErro(e.response?.data?.erro || 'Erro ao carregar do ERP.'));
    }
  }, [aberto, dados, API]);
  const valorItem = it => it.bonificacao != null ? `R$ ${Number(it.bonificacao).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : (it.comissao != null ? `${Number(it.comissao).toLocaleString('pt-BR')}%` : '');

  return (
    <div style={s.card}>
      <button onClick={() => setAberto(a => !a)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#0E7C5A', padding: 0 }}>
        📋 Regras dos planos de remuneração (do ERP) {aberto ? '▲' : '▼'}
      </button>
      {aberto && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, color: '#7a8a8c', marginBottom: 8 }}>O que compõe cada plano no ERP (classificações, produtos, grupos) e a comissão/bonificação de cada item. Só leitura — a fonte é o ERP.</div>
          {erro && <div style={{ fontSize: 12, color: '#993C1D' }}>{erro}</div>}
          {!dados && !erro && <div style={{ fontSize: 12, color: '#999' }}>Carregando do ERP…</div>}
          {dados && dados.planos.map(p => {
            const q = (busca[p.id] || '').toLowerCase();
            const itens = q ? p.itens.filter(it => it.nome.toLowerCase().includes(q) || (it.codigo || '').includes(q)) : p.itens;
            const aberta = exp === p.id;
            return (
              <div key={p.id} style={{ border: '1px solid #e9ecf1', borderRadius: 12, marginBottom: 8, overflow: 'hidden' }}>
                <button onClick={() => setExp(aberta ? null : p.id)} style={{ width: '100%', textAlign: 'left', background: '#f7faf9', border: 'none', cursor: 'pointer', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: '#13233a' }}>{p.plano}</span>
                  <span style={{ ...s.chip, ...s.chipOn }}>{p.tipo}</span>
                  <span style={{ fontSize: 12, color: '#7a8a8c' }}>{p.itens.length} itens</span>
                  <span style={{ marginLeft: 'auto', color: '#0E7C5A' }}>{aberta ? '▲' : '▼'}</span>
                </button>
                {aberta && (
                  <div style={{ padding: 10 }}>
                    <input style={{ ...s.sel, width: '100%', marginBottom: 8 }} placeholder={`Buscar em ${p.plano}…`} value={busca[p.id] || ''} onChange={e => setBusca(b => ({ ...b, [p.id]: e.target.value }))} />
                    <div style={{ maxHeight: 360, overflowY: 'auto', border: '1px solid #f0f2f4', borderRadius: 8 }}>
                      {itens.slice(0, 300).map((it, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid #f5f6f7', fontSize: 12 }}>
                          <span style={{ ...s.tag }}>{it.tipo}</span>
                          <span style={{ flex: 1, color: '#13233a' }}>{it.nome}{it.codigo ? <span style={{ color: '#aaa', fontSize: 11 }}> · {it.codigo}</span> : null}</span>
                          <span style={{ fontWeight: 700, color: '#0C5A43', whiteSpace: 'nowrap' }}>{valorItem(it)}</span>
                        </div>
                      ))}
                      {itens.length === 0 && <div style={{ fontSize: 12, color: '#999', padding: 10 }}>Nada encontrado.</div>}
                    </div>
                    {itens.length > 300 && <div style={{ fontSize: 11, color: '#7a8a8c', marginTop: 4 }}>Mostrando 300 de {itens.length} — use a busca para refinar.</div>}
                  </div>
                )}
              </div>
            );
          })}
          {dados && <div style={{ fontSize: 10, color: '#aab', marginTop: 4 }}>Atualizado do ERP {dados.gerado_em ? new Date(dados.gerado_em).toLocaleString('pt-BR') : ''} (cache 10 min).</div>}
        </div>
      )}
    </div>
  );
}

// Editor das faixas de vitaminas (R$/unidade por quantidade) — mesma tabela usada no cálculo.
function FaixasVitaminas({ API, onSalvo }) {
  const [faixas, setFaixas] = useState([]);
  const [aberto, setAberto] = useState(false);
  const [msg, setMsg] = useState('');
  const carregar = useCallback(() => { API.get('/regras/vitaminas').then(r => setFaixas(r.data.faixas || [])); }, [API]);
  useEffect(() => { carregar(); }, [carregar]);

  const set = (i, campo, v) => setFaixas(fs => fs.map((f, j) => j === i ? { ...f, [campo]: v } : f));
  const add = () => setFaixas(fs => [...fs, { min_un: '', valor: '' }]);
  const rem = i => setFaixas(fs => fs.filter((_, j) => j !== i));
  async function salvar() {
    const lista = faixas.map(f => ({ min_un: parseInt(f.min_un, 10) || 0, valor: Number(f.valor) || 0 }));
    const r = await API.post('/regras/vitaminas', { faixas: lista });
    setFaixas(r.data.faixas || []); setMsg('✅ Faixas salvas.'); setTimeout(() => setMsg(''), 2500);
    if (onSalvo) onSalvo();
  }
  const ordenadas = [...faixas].sort((a, b) => (parseInt(a.min_un, 10) || 0) - (parseInt(b.min_un, 10) || 0));
  const fmt = (f, i, arr) => {
    const min = parseInt(f.min_un, 10) || 0;
    const prox = arr[i + 1] ? (parseInt(arr[i + 1].min_un, 10) || 0) : null;
    if (min === 0) return prox ? `até ${prox - 1} un` : 'qualquer qtd';
    return prox ? `de ${min} a ${prox - 1} un` : `${min}+ un`;
  };

  return (
    <div style={s.card}>
      <button onClick={() => setAberto(a => !a)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#0E7C5A', padding: 0 }}>
        💊 Faixas de vitaminas (R$/unidade) {aberto ? '▲' : '▼'}
      </button>
      {aberto && (
        <div style={{ marginTop: 10 }}>
          {ordenadas.map((f, i, arr) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 11, color: '#7a8a8c' }}>a partir de</span>
              <input style={{ ...s.inNum, width: 70, textAlign: 'left' }} type="number" value={f.min_un} onChange={e => set(faixas.indexOf(f), 'min_un', e.target.value)} placeholder="un" />
              <span style={{ fontSize: 11, color: '#7a8a8c' }}>un →</span>
              <input style={{ ...s.inNum, width: 90, textAlign: 'left' }} type="number" step="0.01" value={f.valor} onChange={e => set(faixas.indexOf(f), 'valor', e.target.value)} placeholder="R$/un" />
              <span style={{ flex: 1, fontSize: 12, color: '#555' }}>{fmt(f, i, arr)} → <strong>{brl(f.valor)}/un</strong></span>
              <button onClick={() => rem(faixas.indexOf(f))} style={{ border: 'none', background: 'none', color: '#A3372A', cursor: 'pointer', fontSize: 15 }} title="Remover">✕</button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
            <button onClick={add} style={{ fontSize: 12, padding: '5px 11px', background: '#fff', color: '#0E7C5A', border: '1px solid #0E7C5A', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>+ faixa</button>
            <button style={s.btn} onClick={salvar}>Salvar faixas</button>
            {msg && <span style={{ fontSize: 12, color: '#0C5A43' }}>{msg}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function Campo({ label, v, on, step }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: '#5d6b6e' }}>
      {label}
      <input style={s.inNum} type="number" step={step || '1'} value={v ?? ''} onChange={e => on(e.target.value === '' ? '' : Number(e.target.value))} />
    </label>
  );
}
function Stat({ t, v, acc, forte }) {
  return (
    <div style={{ flex: '1 1 0', minWidth: 112, background: '#fff', border: '1px solid #e9ecf1', borderRadius: 14, padding: '10px 12px', boxShadow: '0 1px 3px rgba(16,24,40,.05)', borderLeft: `4px solid ${acc || '#cbd3d6'}` }}>
      <div style={{ fontSize: 10.5, color: '#7a8a8c', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t}</div>
      <div style={{ fontSize: forte ? 19 : 16, fontWeight: 800, color: acc || '#13233a', marginTop: 2, whiteSpace: 'nowrap' }}>{v}</div>
    </div>
  );
}

const s = {
  wrap: { padding: '1rem', maxWidth: 1280, margin: '0 auto', fontFamily: 'system-ui, sans-serif' },
  card: { background: '#fff', border: '1px solid #e9ecf1', borderRadius: 16, boxShadow: '0 1px 3px rgba(16,24,40,.06)', padding: '1rem', marginBottom: 12 },
  sel: { padding: '8px 10px', fontSize: 13, border: '1px solid #dfe3e8', borderRadius: 10, background: '#fff' },
  selMini: { padding: '4px 6px', fontSize: 12, border: '1px solid #dfe3e8', borderRadius: 8, background: '#fff' },
  inNum: { width: 80, padding: '5px 7px', fontSize: 12, border: '1px solid #dfe3e8', borderRadius: 8, textAlign: 'right', boxSizing: 'border-box' },
  upload: { fontSize: 12.5, fontWeight: 700, padding: '9px 15px', borderRadius: 10, cursor: 'pointer', color: '#fff', background: 'linear-gradient(135deg,#0E7C5A,#0C6A7E)', boxShadow: '0 8px 16px -8px rgba(14,124,90,.5)' },
  btn: { fontSize: 13, fontWeight: 700, padding: '9px 16px', background: 'linear-gradient(135deg,#0E7C5A,#0C6A7E)', color: '#fff', border: 'none', borderRadius: 10, cursor: 'pointer' },
  btnSec: { fontSize: 12.5, fontWeight: 600, padding: '8px 14px', background: '#fff', color: '#0E7C5A', border: '1px solid #0E7C5A', borderRadius: 10, cursor: 'pointer' },
  chip: { fontSize: 11, padding: '5px 10px', borderRadius: 999, border: '1px solid #dfe3e8', color: '#8a979a', background: '#fff' },
  chipOn: { background: '#E7F4EF', borderColor: '#0E7C5A', color: '#0C5A43', fontWeight: 600 },
  tbl: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
  th: { textAlign: 'left', padding: '6px 8px', color: '#7a8a8c', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap' },
  thR: { textAlign: 'right', padding: '6px 8px', color: '#7a8a8c', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap' },
  thC: { textAlign: 'center', padding: '6px 8px', color: '#7a8a8c', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap' },
  td: { padding: '7px 8px', verticalAlign: 'top' },
  tdR: { padding: '7px 8px', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'middle' },
  tdC: { padding: '7px 8px', textAlign: 'center', verticalAlign: 'middle' },
  lojaCtx: { color: '#9aa4b2', fontStyle: 'italic', fontSize: 11.5 },
  tag: { fontSize: 9, padding: '1px 6px', borderRadius: 5, background: '#eef2f1', color: '#5d6b6e' },
  tagPink: { background: '#FBEAF3', color: '#9E3B7A' }, tagGreen: { background: '#E7F4EF', color: '#0C5A43' },
  tagAmber: { background: '#FBF3E2', color: '#8A5A12' }, tagWarn: { background: '#FBE7E2', color: '#A3372A' },
  info: { background: '#E7F4EF', borderLeft: '3px solid #0E7C5A', borderRadius: '0 10px 10px 0', padding: '11px 13px', fontSize: 12, color: '#0C5A43', lineHeight: 1.6 },
};

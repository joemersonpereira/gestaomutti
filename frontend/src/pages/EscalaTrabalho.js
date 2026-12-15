// EscalaTrabalho.js — Fatia 4: tela do módulo Escala de Trabalho (5x2/6x1).
// Abas: Grade (gerar + grid clicável p/ ajuste manual + alertas), Cadastros (lojas/pessoas/férias/
// feriados/regras) e Previsão de férias. Segue o design system (components/ui.js). Nunca bloqueia:
// o backend gera a melhor escala e os alertas apontam o irregular, com o artigo da lei ao lado.
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import { UI, CORES, Tabs, FiltroBar, Kpi, KpiGrid } from '../components/ui';

const MESES = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SEM = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const LOJA_CORES = ['#0E7C5A', '#2563eb', '#b45309', '#7c3aed', '#be185d', '#0891b2', '#4d7c0f'];
const diaNum = iso => Number(iso.slice(8, 10));

// QUADRO OFICIAL (impressão/PDF) — HTML standalone aberto em nova aba, no modelo do EscalaFarma:
// cabeçalho, por SEMANA blocos por loja com a janela de horário colorida, alertas com base legal e rodapé.
function quadroHTML(grade, al, corLoja, alvo, modo = 'faixa', soLoja = '') {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lojaAp = {}; (grade.lojas || []).forEach(l => { lojaAp[l.id] = l.apelido || l.nome; });
  const TRAB = c => c && (c.t === 'trab' || c.t === 'plantao');
  // Respeita o seletor "Ver por loja" da tela: se uma loja está escolhida, o quadro sai SÓ com quem
  // trabalha nessa loja (base ou algum dia na loja). Vazio = cidade inteira (comportamento antigo).
  const cel = soLoja ? (grade.cel || []).filter(p => p.lojaBase === soLoja || (p.dias || []).some(c => TRAB(c) && c.loja === soLoja)) : (grade.cel || []);
  const semanas = []; { let cur = null; (grade.dias || []).forEach((d, i) => { if (d.dow === 0 || !cur) { cur = []; semanas.push(cur); } cur.push({ ...d, _idx: i }); }); }
  // faixa de horário (turno) da pessoa — chave de agrupamento do quadro
  const faixaDaPessoa = (p) => {
    if (p.horario && String(p.horario).trim()) return String(p.horario).trim();
    if (p.estagiario) return p.disponibilidade ? ('Estágio · ' + p.disponibilidade) : 'Estágio (horário livre)';
    if (p.volante) return 'Volante (cobre folgas)';
    return 'Sem horário fixo';
  };
  const firstMin = s => { const m = /(\d{1,2}):(\d{2})/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : 99999; };
  // loja onde a pessoa MAIS trabalha na semana (chave de agrupamento do modo "por loja").
  const lojaDe = (p, dias) => { const cnt = {}; dias.forEach(d => { const c = (p.dias || [])[d._idx]; if (TRAB(c) && c.loja) cnt[c.loja] = (cnt[c.loja] || 0) + 1; }); let best = '', bn = 0; Object.entries(cnt).forEach(([l, n]) => { if (n > bn) { bn = n; best = l; } }); return best || p.lojaBase || '—'; };
  const semSecao = (dias, idx) => {
    const porLoja = modo === 'loja';
    const im = dias.filter(d => d.noMes);
    const faixaTit = im.length ? `${diaNum(im[0].iso)} a ${diaNum(im[im.length - 1].iso)}` : '';
    // SÓ quem trabalha algum dia nesta semana (Joe 2026-12-14): quem está de férias/todo folga na
    // semana não entra no quadro — senão a loja com muita gente vira 5 folhas de lista inútil.
    const trabNaSemana = p => dias.some(d => TRAB((p.dias || [])[d._idx]));
    const blocos = {}; cel.filter(trabNaSemana).forEach(p => { const k = porLoja ? (soLoja || lojaDe(p, dias)) : faixaDaPessoa(p); (blocos[k] = blocos[k] || []).push(p); });
    const ehEstagBloco = k => (blocos[k] || []).length > 0 && blocos[k].every(p => p.estagiario);
    const ordLoja = {}; (grade.lojas || []).forEach((l, i) => { ordLoja[l.id] = i; });
    const chaves = porLoja
      ? Object.keys(blocos).sort((a, b) => ((ordLoja[a] == null ? 99 : ordLoja[a]) - (ordLoja[b] == null ? 99 : ordLoja[b])) || a.localeCompare(b))
      : Object.keys(blocos).sort((a, b) => (Number(ehEstagBloco(a)) - Number(ehEstagBloco(b))) || firstMin(a) - firstMin(b) || a.localeCompare(b));
    const primeiroEstag = porLoja ? null : chaves.find(ehEstagBloco);
    const ths = dias.map(d => `<th class="${d.dow === 6 ? 'dom' : ''}"><div class="dw">${SEM[d.dow]}</div><div class="dn">${diaNum(d.iso)}</div></th>`).join('');
    const sec = chaves.map((k, ki) => {
      const cor = porLoja ? (corLoja[k] || LOJA_CORES[ki % LOJA_CORES.length]) : LOJA_CORES[ki % LOJA_CORES.length];
      const divEstag = (!porLoja && k === primeiroEstag) ? `<tr class="estagh"><td colspan="${dias.length + 1}">🎓 Estagiários — mão extra, fora do mínimo</td></tr>` : '';
      // Dentro da loja, AGRUPA por horário (Joe 2026-12-12: "os mesmos horário sempre agrupados" — todas
      // as cidades): estagiário por último, depois faixa de horário, depois função e nome.
      const gente = blocos[k].slice().sort((a, b) => (Number(a.estagiario) - Number(b.estagiario)) || (porLoja ? (firstMin(faixaDaPessoa(a)) - firstMin(faixaDaPessoa(b))) : 0) || String(a.funcao || 'zz').localeCompare(String(b.funcao || 'zz')) || String(a.nome).localeCompare(String(b.nome)));
      const linhas = gente.map(p => {
        const tds = dias.map(d => { const c = (p.dias || [])[d._idx] || { t: 'folga' };
          if (c.t === 'fe') return '<td class="fe">Férias</td>';
          if (c.t === 'fer') return '<td class="fer">Feriado</td>';
          if (!TRAB(c)) {
            if (c.cobertoPor) return `<td class="folga">Folga<div class="outra">↪ coberto por ${esc(String(c.cobertoPor).split(' ').slice(0, 2).join(' '))}</div></td>`;
            if (c.motoTaxi != null) return `<td class="folga">Folga<div class="outra">🏍️ ${esc(c.motoTaxi || 'Moto-táxi')}</div></td>`;
            if (c.semSubstituto) return `<td class="folga" style="background:#fee2e2;color:#b91c1c;font-weight:800">❓ Folga<div class="outra" style="color:#b91c1c">sem substituto</div></td>`;
            return '<td class="folga">Folga</td>';
          }
          const cc = corLoja[c.loja] || cor;
          // horário REAL do dia; se diferir da faixa do grupo (domingo/feriado/turno trocado), mostra na célula.
          const nz = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
          const horDia = nz(c.hor) || (p.estagiario ? nz(p.disponibilidade) : '');
          if (porLoja) {
            // por LOJA: a célula mostra o HORÁRIO; se nesse dia trabalha em OUTRA loja, etiqueta ↪ loja.
            // NUNCA mostrar o nome da loja como se fosse horário (Joe 2026-12-14): volante sem folga pra
            // cobrir = "🔁 disponível" (reserva do dia); quem não tem horário = "—". A loja já está no cabeçalho.
            const jan = (p.volante && c.cobreHorario) ? c.cobreHorario : (horDia || nz(p.horario) || nz(p.disponibilidade) || (p.volante ? '🔁 disponível' : '—'));
            const extra = (c.loja && c.loja !== k) ? `<div class="outra">↪ ${esc(lojaAp[c.loja] || '')}</div>`
              : (p.volante && c.cobreNome) ? `<div class="outra">↪ cobre ${esc(String(c.cobreNome).split(' ').slice(0, 2).join(' '))}</div>` : '';
            return `<td class="trab" style="color:${cc}"><span class="jan">${c.t === 'plantao' ? '$ ' : ''}${esc(jan)}</span>${extra}</td>`;
          }
          const sub = (p.volante && c.cobreNome)
            ? `<div class="outra">↪ cobre ${esc(String(c.cobreNome).split(' ').slice(0, 2).join(' '))}${c.cobreHorario ? ' · ' + esc(c.cobreHorario) : ''}</div>`
            : (p.volante && c.semCobertura) ? '<div class="outra">sem cobertura</div>'
              : (horDia && horDia !== nz(k)) ? `<div class="outra">🕐 ${esc(horDia)}</div>` : '';
          return `<td class="trab" style="color:${cc}"><span class="jan">${c.t === 'plantao' ? '$ ' : ''}${esc(lojaAp[c.loja] || '—')}</span>${sub}</td>`;
        }).join('');
        const nome = esc(String(p.nome).split(' ').slice(0, 2).join(' '));
        const pap = esc(p.estagiario ? 'Estag.' : (p.funcao || (p.volante ? 'Volante' : '')));
        return `<tr><td class="nome">${nome} <span class="pap">${pap}</span></td>${tds}</tr>`;
      }).join('');
      const titGrupo = porLoja ? `🏬 ${esc(lojaAp[k] || k)} · ${gente.length}` : `🕐 ${esc(k)} · ${gente.length}`;
      return `${divEstag}<tr class="lojah" style="color:${cor};border-top:2px solid ${cor};background:${cor}14"><td colspan="${dias.length + 1}">${titGrupo}</td></tr>${linhas}`;
    }).join('');
    const legenda = porLoja ? 'Agrupado pela loja onde a pessoa mais trabalha na semana · a célula mostra o horário · ↪ = nesse dia trabalha na loja indicada.' : 'Agrupado por faixa de horário · cada célula = a loja em que a pessoa trabalha naquele dia (cor = loja).';
    return `<div class="sem"><h2>Semana ${idx + 1} · ${faixaTit}</h2><div class="legenda">${legenda}</div><table class="grade"><thead><tr><th class="nomeh">Colaborador</th>${ths}</tr></thead><tbody>${sec}</tbody></table></div>`;
  };
  const corpo = semanas.map((w, i) => semSecao(w, i)).join('');
  const alHtml = (al && al.alertas && al.alertas.length)
    ? `<div class="alertas"><h2>Alertas e base legal</h2>${al.alertas.map(a => `<div class="al ${a.grave ? 'grave' : ''}"><div class="alm">${a.grave ? '🔴' : '🟡'} ${esc(a.msg)}</div>${a.base ? `<div class="alb">⚖️ ${esc(a.base)}</div>` : ''}</div>`).join('')}</div>`
    : '<div class="alertas"><div class="ok">✅ Nenhum alerta — escala dentro das regras.</div></div>';
  const lojaTit = soLoja ? ` · ${esc(lojaAp[soLoja] || soLoja)}` : '';
  const titulo = `QUADRO OFICIAL DE ESCALA — ${esc(alvo.cidade || '')}${lojaTit} · ${MESES[alvo.mes] || ''}/${alvo.ano || ''}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title><style>
    *{box-sizing:border-box} body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a;margin:0;padding:18px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .top{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #0E7C5A;padding-bottom:8px;margin-bottom:12px}
    .top h1{font-size:17px;margin:0;color:#0E7C5A} .top .sub{font-size:11px;color:#475569}
    .noprint{margin-bottom:12px} .noprint button{background:#0E7C5A;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}
    .sem{margin-bottom:16px;break-inside:avoid;page-break-inside:avoid} .sem h2{font-size:13px;color:#0E7C5A;margin:0 0 6px}
    .legenda{font-size:9px;color:#64748b;margin:0 0 4px}
    tr.estagh td{background:#f1f5f9;color:#64748b;font-weight:800;text-align:left;padding:4px 8px;border-top:2px dashed #cbd5e1;font-size:10px}
    table.grade{width:100%;border-collapse:collapse;font-size:10px} table.grade th,table.grade td{border:1px solid #e5e7eb;padding:3px 4px;text-align:center;vertical-align:middle}
    table.grade th{background:#f1f5f9;color:#475569} th.dom{background:#fff7ed} th.nomeh,td.nome{text-align:left;min-width:120px}
    .dw{font-size:8px;color:#94a3b8} .dn{font-weight:700} td.nome{font-weight:600} .pap{font-size:8px;color:#94a3b8;margin-left:3px}
    tr.lojah td{font-weight:800;text-align:left;padding:4px 8px}
    td.trab .jan{font-weight:700} td.folga{color:#94a3b8} td.fe{color:#1d4ed8;background:#eff6ff} td.fer{color:#b45309;background:#fffbeb} .outra{font-size:8px;opacity:.8}
    .alertas{margin-top:14px;border-top:2px solid #e5e7eb;padding-top:10px} .alertas h2{font-size:13px;margin:0 0 6px}
    .al{padding:5px 0;border-top:1px solid #f1f5f9;font-size:11px} .al .alm{font-weight:600} .al .alb{color:#64748b;font-size:10px} .al.grave .alm{color:#b91c1c}
    .ok{color:#15803d;font-weight:700} .foot{margin-top:16px;font-size:9.5px;color:#64748b;border-top:1px solid #e5e7eb;padding-top:8px}
    /* Impressão PAISAGEM: cada SEMANA fecha numa folha só, sem quebrar pra outra (Joe 2026-12-14). */
    @page{size:A4 landscape;margin:8mm}
    @media print{
      .noprint{display:none}
      .sem{page-break-inside:avoid;break-inside:avoid}
      .sem + .sem{page-break-before:always;break-before:page} /* cada semana começa em folha nova */
      .alertas{page-break-before:always;break-before:page}
    }
  </style></head><body>
    <div class="noprint"><button onclick="window.print()">🖨️ Imprimir / Salvar como PDF</button></div>
    <div class="top"><div><h1>${titulo}</h1><div class="sub">Escala 5x2/6x1 · gerada pelo sistema · ajustes manuais mantidos · <b>${modo === 'loja' ? 'agrupado por loja' : 'agrupado por faixa de horário'}</b>${grade.ver ? ` · motor <b>${esc(grade.ver)}</b>` : ' · motor <b>(versão antiga — regere após o deploy)</b>'}</div></div></div>
    ${corpo}${alHtml}
    <div class="foot">Documento gerado pelo módulo de Escala do sistema Mutti como apoio à gestão. Os alertas apontam o artigo de lei / convenção aplicável. <b>Não substitui a orientação do contador nem a convenção coletiva da categoria.</b></div>
  </body></html>`;
}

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

        <Tabs itens={[['grade', '📅 Grade'], ['lotacao', '🔀 Lotação do grupo'], ['cadastros', '🗂️ Cadastros'], ['previsao', '🏖️ Previsão de férias']]} ativa={aba} onChange={setAba} />

        {aba === 'grade' && <GradeView API={API} alvo={alvo} />}
        {aba === 'lotacao' && <Lotacao API={API} cidade={cidade} />}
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
  const [fLoja, setFLoja] = useState(''); // '' = cidade inteira; senão filtra a grade por loja
  const [vista, setVista] = useState('mes'); // 'mes' = grade do mês | 'dia' = quem trabalha no dia, por horário
  const [diaSel, setDiaSel] = useState(''); // dia selecionado na visão "Por dia"
  const [inicio, setInicio] = useState(''); // '' = mês inteiro; senão gera só a partir desta data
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

  const gerar = () => { setCarreg(true); API.post('/escala-trabalho/gerar', { ...alvo, inicio: inicio || undefined }).then(() => carregar()).catch(e => alert(e.response?.data?.erro || 'Erro ao gerar')).finally(() => setCarreg(false)); };
  const abrirQuadro = (modo = 'faixa') => { try { const w = window.open('', '_blank'); if (!w) { alert('Permita pop-ups para abrir o Quadro Oficial.'); return; } w.document.write(quadroHTML(grade, al, corLoja, alvo, modo, fLoja)); w.document.close(); } catch (e) { alert('Erro ao gerar o quadro: ' + e.message); } };
  // Reconstrói a ESCALA-BASE (horários + necessidade por função) a partir da planilha padrão EMBUTIDA — sem upload.
  // Usa quando a escala vier com gente/funções que não batem com a planilha (ex.: Ultra com online/entrega).
  const [reseed, setReseed] = useState(false);
  const reconstruir = () => {
    if (!window.confirm('Reconstruir a escala pela planilha-base?\n\nRecarrega os horários e a NECESSIDADE por função (balcão/caixa/online/entregador) direto da planilha padrão, zera resíduo antigo e regenera o mês. Sem upload.')) return;
    setReseed(true);
    API.post('/escala-trabalho/resemear', alvo).then(r => {
      const d = r.data || {};
      const nc = (d.naoCasou && d.naoCasou.length) ? `\n\n⚠️ Não casaram (ajuste em Pessoas): ${d.naoCasou.join(', ')}` : '';
      alert(`✅ Reconstruído pela planilha: ${d.aplicadas || 0} horário(s), ${d.turmas || 0} turma(s).${d.regerou ? ' Mês regenerado.' : ''}${nc}`);
      carregar();
    }).catch(e => alert(e.response?.data?.erro || 'Erro ao reconstruir')).finally(() => setReseed(false));
  };
  const ajustar = (body) => { API.put('/escala-trabalho/grade/ajuste', { ...alvo, ...body }).then(() => { setMenu(null); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };

  // Importar FOLGAS já liberadas (planilha xlsx) e travar na grade. Upload → preview → confirmar.
  // resolXara: { nomePlanilha: colaborador_id } — escolha do usuário p/ nomes de xará (reprevisa ao escolher).
  const [imp, setImp] = useState(null); // { arquivo, preview, busy, resol }
  const lerArq = (file) => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(file); });
  const enviarImp = (arquivo, aplicar, resolucoes) => API.post('/escala-trabalho/importar-folgas', { cidade: alvo.cidade, anoBaseDez: alvo.ano, arquivo, preview: !aplicar, resolucoes });
  const onArquivoImp = async (file) => { setImp({ busy: true }); try { const arquivo = await lerArq(file); const r = await enviarImp(arquivo, false); setImp({ arquivo, preview: r.data, busy: false, resol: {} }); } catch (e) { alert(e.response?.data?.erro || 'Erro ao ler a planilha'); setImp(null); } };
  const resolverXara = (nomePlan, id) => { setImp(x => { const resol = { ...(x.resol || {}), [nomePlan]: id }; if (!id) delete resol[nomePlan]; return { ...x, resol, busy: true }; }); setTimeout(() => setImp(x => { if (!x) return x; const resol = x.resol || {}; enviarImp(x.arquivo, false, resol).then(r => setImp(y => y ? { ...y, preview: r.data, busy: false } : y)).catch(() => setImp(y => y ? { ...y, busy: false } : y)); return x; }), 0); };
  const confirmarImp = () => { setImp(x => ({ ...x, busy: true })); enviarImp(imp.arquivo, true, imp.resol || {}).then(r => { alert(`✅ ${r.data.aplicadas} folga(s) travada(s) — ${r.data.meses.map(m => MESES[m.mes] + '/' + m.ano + ': ' + m.aplicadas).join(' · ')}.`); setImp(null); carregar(); }).catch(e => { alert(e.response?.data?.erro || 'Erro ao travar'); setImp(x => ({ ...x, busy: false })); }); };

  // RODÍZIO DE DOMINGO (semeia UMA vez; depois o sistema escala os domingos sozinho, sem planilha).
  const [dom, setDom] = useState(null);     // { arquivo, preview, busy, resol }
  const [domEstado, setDomEstado] = useState(null); // estado atual do rodízio da cidade
  useEffect(() => { if (alvo.cidade) API.get('/escala-trabalho/domingos', { params: { cidade: alvo.cidade } }).then(r => setDomEstado(r.data)).catch(() => setDomEstado(null)); }, [API, alvo.cidade]);
  const enviarDom = (arquivo, aplicar, resolucoes) => API.post('/escala-trabalho/domingos/semear', { cidade: alvo.cidade, arquivo, preview: !aplicar, resolucoes });
  const onArqDom = async (file) => { setDom({ busy: true }); try { const arquivo = await lerArq(file); const r = await enviarDom(arquivo, false, {}); setDom({ arquivo, preview: r.data, busy: false, resol: {} }); } catch (e) { alert(e.response?.data?.erro || 'Erro ao ler a planilha'); setDom(null); } };
  const resolverXaraDom = (nomePlan, id) => { setDom(x => { const resol = { ...(x.resol || {}), [nomePlan]: id }; if (!id) delete resol[nomePlan]; return { ...x, resol, busy: true }; }); setTimeout(() => setDom(x => { if (!x) return x; enviarDom(x.arquivo, false, x.resol || {}).then(r => setDom(y => y ? { ...y, preview: r.data, busy: false } : y)).catch(() => setDom(y => y ? { ...y, busy: false } : y)); return x; }), 0); };
  const confirmarDom = () => { setDom(x => ({ ...x, busy: true })); enviarDom(dom.arquivo, true, dom.resol || {}).then(r => { alert(`✅ Rodízio de domingo semeado: ${r.data.casadas} vaga(s), ${r.data.pessoas} pessoa(s). Âncora ${r.data.dataAncora} (semana ${r.data.semanaAncora}, ciclo de ${r.data.cicloLen}). Agora o "Gerar escala" monta os domingos sozinho.`); setDom(null); API.get('/escala-trabalho/domingos', { params: { cidade: alvo.cidade } }).then(rr => setDomEstado(rr.data)).catch(() => {}); carregar(); }).catch(e => { alert(e.response?.data?.erro || 'Erro ao semear'); setDom(x => ({ ...x, busy: false })); }); };

  const gravesN = al ? al.alertas.filter(a => a.grave).length : 0;
  const turnosN = al ? ((al.alertas.find(a => a.tipo === 'turno_descoberto') || {}).itens || []).length : 0;
  const vagasN = al ? ((al.alertas.find(a => a.tipo === 'vagas_descobertas') ? Number((al.alertas.find(a => a.tipo === 'vagas_descobertas').msg.match(/\d+/) || [0])[0]) : 0)) : 0;
  const abonosT = (al && al.abonos) ? al.abonos.total : 0;

  return (
    <div>
      <div style={{ ...UI.card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '12px 14px' }}>
        <button style={{ ...UI.btn, background: `linear-gradient(95deg,${CORES.marca},${CORES.marcaEsc})`, color: '#fff', borderColor: 'transparent' }} onClick={gerar} disabled={carreg}>
          {carreg ? '⏳ Gerando…' : (grade ? '🔄 Gerar de novo' : '⚙️ Gerar escala')}
        </button>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 10.5, color: CORES.suave, fontWeight: 700, gap: 2 }}>A partir de (opcional)
          <input type="date" value={inicio} min={`${alvo.ano}-${String(alvo.mes).padStart(2, '0')}-01`} max={`${alvo.ano}-${String(alvo.mes).padStart(2, '0')}-${String(new Date(alvo.ano, alvo.mes, 0).getDate()).padStart(2, '0')}`} onChange={e => setInicio(e.target.value)} title="Gera a escala só a partir desta data (vazio = mês inteiro). Os dias antes não entram." style={{ ...UI.inp, padding: '5px 7px', fontSize: 12 }} />
        </label>
        <button style={{ ...UI.btn }} onClick={reconstruir} disabled={reseed} title="Recarrega horários e necessidade por função a partir da planilha-base embutida (sem upload), zera resíduo antigo e regenera o mês. Use quando a escala trouxer gente/funções que não batem com a planilha.">
          {reseed ? '⏳ Reconstruindo…' : '🧩 Reconstruir pela planilha'}
        </button>
        <label style={{ ...UI.btn, cursor: 'pointer' }} title="Sobe a planilha de folgas já liberada e trava essas folgas (o substituto o gerador resolve no 5x2)">📥 Importar folgas (planilha)
          <input type="file" accept=".xlsx,.xls" hidden onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onArquivoImp(f); }} />
        </label>
        <label style={{ ...UI.btn, cursor: 'pointer' }} title="Semeia o RODÍZIO de domingo UMA vez pela planilha. Depois o sistema escala TODOS os domingos sozinho (sem planilha), girando o ciclo de 4 semanas.">🔁 Semear rodízio de domingo
          <input type="file" accept=".xlsx,.xls" hidden onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onArqDom(f); }} />
        </label>
        {domEstado && domEstado.semeado && <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700 }} title={`Âncora ${domEstado.cfg.data_ancora} · semana ${domEstado.cfg.semana_ancora} · ciclo de ${domEstado.cfg.ciclo_len}`}>✓ domingos automáticos</span>}
        {grade && grade.lojas && grade.lojas.length > 1 && <label style={UI.fld}>Ver por loja
          <select style={UI.inp} value={fLoja} onChange={e => setFLoja(e.target.value)}>
            <option value="">🏙️ Cidade inteira</option>
            {grade.lojas.map(l => <option key={l.id} value={l.id}>{l.apelido || l.nome}</option>)}
          </select>
        </label>}
        {grade && <div style={{ display: 'inline-flex', border: `1px solid ${CORES.bordaInp}`, borderRadius: 8, overflow: 'hidden' }}>
          {[['mes', '📅 Mês'], ['dia', '📋 Por dia'], ['grupo', '🗂️ Grupo']].map(([v, lbl]) => (
            <button key={v} onClick={() => setVista(v)} style={{ border: 'none', padding: '7px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: vista === v ? CORES.marca : '#fff', color: vista === v ? '#fff' : CORES.suave }}>{lbl}</button>
          ))}
        </div>}
        {grade && (() => {
          const lojaSelAp = fLoja ? ((grade.lojas || []).find(l => l.id === fLoja) || {}) : null;
          const sufixo = lojaSelAp ? ` · ${lojaSelAp.apelido || lojaSelAp.nome}` : '';
          const dica = fLoja ? ` Sai SÓ a loja selecionada em "Ver por loja" (${lojaSelAp.apelido || lojaSelAp.nome}).` : ' Com uma loja escolhida em "Ver por loja", sai só ela.';
          return <>
            <button style={{ ...UI.btn }} onClick={() => abrirQuadro('faixa')} title={`Quadro Oficial agrupado por FAIXA DE HORÁRIO — a célula mostra a loja do dia; horário próprio (domingo/feriado) aparece na célula. Pra imprimir ou salvar em PDF.${dica}`}>🖨️ Quadro (horário){sufixo}</button>
            <button style={{ ...UI.btn }} onClick={() => abrirQuadro('loja')} title={`Quadro Oficial agrupado por LOJA — a célula mostra o horário; ↪ = nesse dia trabalha em outra loja. Pra imprimir ou salvar em PDF.${dica}`}>🏬 Quadro (loja){sufixo}</button>
          </>;
        })()}
        {grade && vista === 'dia' && <label style={UI.fld}>Dia
          <select style={UI.inp} value={diaSel || (grade.dias.find(d => d.noMes) || grade.dias[0] || {}).iso || ''} onChange={e => setDiaSel(e.target.value)}>
            {grade.dias.filter(d => d.noMes).map(d => <option key={d.iso} value={d.iso}>{SEM[d.dow]} {diaNum(d.iso)}{d.dow === 6 ? ' · domingo' : ''}{d.feriado ? ' · feriado' : ''}</option>)}
          </select>
        </label>}
        <div style={{ flex: 1 }} />
        {grade && <span style={{ fontSize: 11.5, color: CORES.suave }}>Gerado em {String(grade.gerado_em || '').replace('T', ' ').slice(0, 16)} · ajustes manuais mantidos</span>}
      </div>

      {grade && al && <KpiGrid>
        <Kpi label="👥 Pessoas na escala" valor={grade.cel.length} sub={`${grade.lojas.length} loja(s)`} />
        <Kpi label="🕳️ Vagas descobertas" valor={vagasN} cor={vagasN ? CORES.alerta : CORES.ok} sub={vagasN ? 'falta gente no mês' : 'cobertura ok'} />
        <Kpi label="⏰ Turnos descobertos" valor={turnosN} cor={turnosN ? CORES.alerta : CORES.ok} sub="turma sem o mínimo" />
        <Kpi label="⚠️ Alertas graves" valor={gravesN} cor={gravesN ? CORES.alerta : CORES.ok} sub={gravesN ? 'ver lista abaixo' : 'dentro das regras'} />
        <Kpi label="💰 Abonos do mês" valor={`R$ ${abonosT.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} />
      </KpiGrid>}

      {imp && <div style={{ ...UI.card, border: `1px solid ${CORES.marca}`, marginBottom: 12 }}>
        {imp.busy && !imp.preview ? <div style={{ color: CORES.suave }}>⏳ Lendo a planilha…</div> : imp.preview && <div>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Prévia da importação — {imp.preview.cidade} (aba "{imp.preview.aba}")</div>
          <div style={{ fontSize: 13, marginBottom: 6 }}><b>{imp.preview.total}</b> folga(s) de <b>{imp.preview.pessoas}</b> pessoa(s) serão travadas.</div>
          {imp.preview.naoCasou && imp.preview.naoCasou.length > 0 && <div style={{ fontSize: 12.5, color: '#b45309', marginBottom: 4 }}>⚠️ Não casaram (ficam de fora): <b>{imp.preview.naoCasou.join(', ')}</b> — se forem novatas/apelidos, cadastre e reimporte.</div>}
          {imp.preview.ambiguos && Object.keys(imp.preview.ambiguos).length > 0 && <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '8px 10px', marginBottom: 6 }}>
            <div style={{ fontSize: 12.5, color: '#92400e', fontWeight: 700, marginBottom: 6 }}>⚠️ Xará — tem mais de uma pessoa com esse nome. Escolha quem é (pelo sobrenome) que já entra:</div>
            {Object.entries(imp.preview.ambiguos).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, minWidth: 110 }}>Na planilha: <b>{k}</b></span>
                <select style={{ ...UI.inp, padding: '4px 7px', fontSize: 12, minWidth: 220 }} value={(imp.resol && imp.resol[k]) || ''} disabled={imp.busy} onChange={e => resolverXara(k, e.target.value)}>
                  <option value="">— deixar de fora —</option>
                  {v.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                {imp.resol && imp.resol[k] && <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700 }}>✓ vai entrar</span>}
              </div>
            ))}
          </div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={confirmarImp} disabled={imp.busy}>{imp.busy ? '⏳ Travando…' : '✅ Confirmar e travar folgas'}</button>
            <button style={UI.btn} onClick={() => setImp(null)}>Cancelar</button>
          </div>
          <div style={{ fontSize: 11, color: CORES.suave, marginTop: 6 }}>As folgas entram como <b>ajuste manual</b> (cadeado) — o "Gerar escala" mantém elas e preenche o resto no 5x2.</div>
        </div>}
      </div>}

      {dom && <div style={{ ...UI.card, border: `1px solid ${CORES.marca}`, marginBottom: 12 }}>
        {dom.busy && !dom.preview ? <div style={{ color: CORES.suave }}>⏳ Lendo a planilha de domingos…</div> : dom.preview && <div>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Rodízio de domingo — {alvo.cidade} (aba "{dom.preview.aba}")</div>
          <div style={{ fontSize: 13, marginBottom: 6 }}><b>{dom.preview.casadas}</b> vaga(s) de <b>{dom.preview.pessoas}</b> pessoa(s) · ciclo de <b>{dom.preview.cicloLen}</b> semanas · âncora <b>{dom.preview.dataAncora}</b> (semana {dom.preview.semanaAncora}).</div>
          <div style={{ fontSize: 11.5, color: CORES.suave, marginBottom: 6 }}>Depois de semear, o sistema escala <b>todos os domingos sozinho</b> girando o ciclo — não precisa mais da planilha.</div>
          {dom.preview.naoCasou && dom.preview.naoCasou.length > 0 && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8, padding: '8px 10px', marginBottom: 6 }}>
            <div style={{ fontSize: 12.5, color: '#9a3412', fontWeight: 700, marginBottom: 6 }}>⚠️ Não casaram — escolha quem é (ou deixe de fora se for novato ainda sem cadastro):</div>
            {dom.preview.naoCasou.map(k => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, minWidth: 110 }}>Na planilha: <b>{k}</b></span>
                <select style={{ ...UI.inp, padding: '4px 7px', fontSize: 12, minWidth: 240 }} value={(dom.resol && dom.resol[k]) || ''} disabled={dom.busy} onChange={e => resolverXaraDom(k, e.target.value)}>
                  <option value="">— deixar de fora —</option>
                  {(dom.preview.pessoas || []).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                {dom.resol && dom.resol[k] && <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700 }}>✓ vai entrar</span>}
              </div>
            ))}
          </div>}
          {dom.preview.ambiguos && Object.keys(dom.preview.ambiguos).length > 0 && <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '8px 10px', marginBottom: 6 }}>
            <div style={{ fontSize: 12.5, color: '#92400e', fontWeight: 700, marginBottom: 6 }}>⚠️ Xará — escolha quem é (pelo sobrenome):</div>
            {Object.entries(dom.preview.ambiguos).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, minWidth: 110 }}>Na planilha: <b>{k}</b></span>
                <select style={{ ...UI.inp, padding: '4px 7px', fontSize: 12, minWidth: 220 }} value={(dom.resol && dom.resol[k]) || ''} disabled={dom.busy} onChange={e => resolverXaraDom(k, e.target.value)}>
                  <option value="">— deixar de fora —</option>
                  {v.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                {dom.resol && dom.resol[k] && <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700 }}>✓ vai entrar</span>}
              </div>
            ))}
          </div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={confirmarDom} disabled={dom.busy}>{dom.busy ? '⏳ Semeando…' : '✅ Semear rodízio'}</button>
            <button style={UI.btn} onClick={() => setDom(null)}>Cancelar</button>
          </div>
        </div>}
      </div>}

      {!grade && <div style={UI.card}><div style={{ color: CORES.suave, fontSize: 13 }}>Nenhuma escala gerada para {alvo.cidade} · {MESES[alvo.mes]}/{alvo.ano}. Configure lojas e pessoas na aba Cadastros e clique em <b>Gerar escala</b>.</div></div>}

      {grade && vista === 'mes' && <GradeTabela grade={grade} corLoja={corLoja} fLoja={fLoja} onCelula={(pi, p, d) => setMenu({ pi, pessoa: p, dia: d })} coberturas={cober} onCobertura={salvarCober} />}
      {grade && vista === 'dia' && <DiaView grade={grade} corLoja={corLoja} diaSel={diaSel} />}
      {grade && vista === 'grupo' && <GrupoView grade={grade} corLoja={corLoja} fLoja={fLoja} />}
      {grade && al && <Alertas al={al} API={API} alvo={alvo} onCorrigido={carregar} />}
      {grade && al && al.abonos && al.abonos.lista.length > 0 && <Abonos abonos={al.abonos} />}

      {menu && <CelulaMenu menu={menu} grade={grade} onAjustar={ajustar} onFechar={() => setMenu(null)} />}
    </div>
  );
}

// VISÃO POR DIA — "quem trabalha hoje", por loja e ordenado por horário (formato planilha). Joe 2026-12-08:
// o grid do mês fica ilegível com muitas lojas; aqui ele bate o olho num dia e vê a escala real.
function DiaView({ grade, corLoja, diaSel }) {
  const dias = grade.dias || [];
  const dia = dias.find(d => d.iso === diaSel) || dias.find(d => d.noMes) || dias[0];
  if (!dia) return null;
  const lojaAp = {}; (grade.lojas || []).forEach(l => { lojaAp[l.id] = l.apelido || l.nome; });
  const entradaNum = h => { const m = String(h || '').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) + Number(m[2]) / 60 : 99; };
  // agrupa quem TRABALHA no dia por loja (plantão incluso); guarda também folgas/férias pra um resumo.
  const porLoja = {}; let folga = 0, fer = 0, ferias = 0;
  (grade.cel || []).forEach(p => {
    const c = (p.dias || []).find(x => x.iso === dia.iso); if (!c) return;
    if (c.t === 'trab' || c.t === 'plantao') { (porLoja[c.loja] = porLoja[c.loja] || []).push({ ...p, _c: c }); }
    else if (c.t === 'folga') folga++; else if (c.t === 'fe') ferias++; else if (c.t === 'fer') fer++;
  });
  // horário EFETIVO no dia: volante assume o horário de quem ele cobre (não o dele).
  const effHor = p => (p.volante && p._c && p._c.cobreHorario) ? p._c.cobreHorario : ((p._c && p._c.hor) || p.horario || '');
  Object.values(porLoja).forEach(arr => arr.sort((a, b) => entradaNum(effHor(a)) - entradaNum(effHor(b)) || String(a.nome).localeCompare(String(b.nome))));
  const lojasComGente = (grade.lojas || []).filter(l => (porLoja[l.id] || []).length);
  const totalTrab = Object.values(porLoja).reduce((s, a) => s + a.length, 0);
  // 4 tipos de estagiário separados (Joe 2026-12-09): caixa da entrega · suporte do online · geral.
  const papel = (p) => {
    // volante cobrindo alguém: mostra o POSTO que ele assume + "cobre Fulano" (não "Volante" genérico).
    if (p.volante && p._c && p._c.cobreNome) return (p._c.cobreFuncao || 'Cobertura') + ' · cobre ' + String(p._c.cobreNome).split(' ').slice(0, 2).join(' ');
    if (p.estagiario) return p.tambemCaixa ? 'Estag. caixa entrega' : (p.tambemOnline ? 'Estag. suporte online' : 'Estagiário');
    const base = p.funcao || (p.volante ? 'Volante' : '');
    return base + (p.tambemOnline ? ' · Online' : (p.tambemCaixa ? ' · Caixa entrega' : ''));
  };
  // grupo por horário — volante NÃO tem horário fixo: assume o de quem cobre; sem folga pra cobrir = "Sem cobertura".
  const grupoKey = (p) => {
    if (p.volante) { if (p._c && p._c.cobreHorario) return p._c.cobreHorario; if (p._c && p._c.semCobertura) return 'Sem cobertura'; }
    return (p._c && p._c.hor) || p.horario || (p.disponibilidade ? 'Disp.: ' + p.disponibilidade : (p._c.t === 'plantao' ? 'Plantão' : 'Sem horário'));
  };
  return (
    <div style={{ ...UI.card }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>{['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][new Date(dia.iso + 'T00:00:00Z').getUTCDay()]}, {diaNum(dia.iso)}/{String(Number(dia.iso.slice(5, 7)))}</div>
        {dia.dow === 6 && <span style={{ fontSize: 11.5, fontWeight: 700, color: '#b91c1c', background: '#fee2e2', padding: '2px 8px', borderRadius: 999 }}>domingo</span>}
        {dia.feriado && <span style={{ fontSize: 11.5, fontWeight: 700, color: '#b45309', background: '#fef3c7', padding: '2px 8px', borderRadius: 999 }}>feriado</span>}
        <span style={{ fontSize: 12, color: CORES.suave }}>{totalTrab} trabalham · {folga} folga{fer ? ` · ${fer} desc. feriado` : ''}{ferias ? ` · ${ferias} férias` : ''}</span>
      </div>
      {lojasComGente.length === 0 && <div style={{ color: CORES.suave, fontSize: 13 }}>Ninguém trabalha neste dia (tudo fechado/folga).</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
        {lojasComGente.map(l => {
          const cor = corLoja[l.id] || CORES.marca; const gente = porLoja[l.id] || [];
          // SEPARA time fixo (efetivo/volante) dos ESTAGIÁRIOS (mão-extra) — Joe 2026-12-12: estagiários
          // numa seção própria pra não fragmentar os horários do time fixo.
          const fixos = gente.filter(p => !p.estagiario);
          const estags = gente.filter(p => p.estagiario).slice().sort((a, b) => entradaNum(effHor(a)) - entradaNum(effHor(b)) || String(a.nome).localeCompare(String(b.nome)));
          // resumo de FUNÇÕES do time fixo (bate o olho na cobertura): volante conta no posto que assume.
          const resumo = {}; fixos.forEach(p => { const f = (p.volante && p._c && p._c.cobreFuncao) ? p._c.cobreFuncao : (p.funcao || (p.volante ? 'Volante' : '—')); resumo[f] = (resumo[f] || 0) + 1; });
          const resumoArr = Object.entries(resumo).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
          // time fixo agrupado por HORÁRIO (Joe 2026-12-08: "agrupar as funções por horário").
          const grupos = {}; fixos.forEach(p => { const k = grupoKey(p); (grupos[k] = grupos[k] || []).push(p); });
          const chaves = Object.keys(grupos).sort((a, b) => entradaNum(a) - entradaNum(b) || a.localeCompare(b));
          return (
            <div key={l.id} style={{ border: `1px solid ${CORES.bordaInp}`, borderRadius: 10, overflow: 'hidden' }}>
              <div style={{ background: cor + '18', color: cor, fontWeight: 800, padding: '7px 10px', fontSize: 13, borderBottom: `2px solid ${cor}` }}>{l.apelido || l.nome} <span style={{ fontWeight: 600, color: CORES.suave }}>· {gente.length}</span></div>
              {resumoArr.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '6px 10px', background: '#fafbfc', borderBottom: '1px solid #eef2f6' }}>
                  {resumoArr.map(([f, n]) => (
                    <span key={f} style={{ fontSize: 10, fontWeight: 700, color: CORES.suave, background: '#fff', border: `1px solid ${CORES.bordaInp}`, borderRadius: 999, padding: '1px 7px' }}>{f} <span style={{ color: cor }}>{n}</span></span>
                  ))}
                </div>
              )}
              {chaves.map(k => (
                <div key={k}>
                  <div style={{ background: '#f8fafc', color: CORES.suave, fontWeight: 700, fontSize: 11, padding: '4px 10px', borderTop: '1px solid #eef2f6' }}>🕐 {k} <span style={{ fontWeight: 500 }}>· {grupos[k].length}</span></div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <tbody>
                      {grupos[k].slice().sort((a, b) => String(a.funcao || 'zz').localeCompare(String(b.funcao || 'zz')) || String(a.nome).localeCompare(String(b.nome))).map(p => (
                        <tr key={p.id} style={{ borderTop: '1px solid #f4f6f8' }}>
                          <td style={{ padding: '5px 8px 5px 14px', fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.nome}>
                            {p._c.t === 'plantao' && <span title="plantão" style={{ color: '#b91c1c' }}>$ </span>}
                            {String(p.nome).split(' ').slice(0, 2).join(' ')}
                            {p.volante && <span style={{ fontSize: 9, color: CORES.marca, marginLeft: 3 }}>🔁</span>}
                          </td>
                          <td style={{ padding: '5px 8px', color: CORES.suave, whiteSpace: 'nowrap', textAlign: 'right' }}>{papel(p)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {estags.length > 0 && (
                <div>
                  <div style={{ background: '#f5f3ff', color: '#7c3aed', fontWeight: 700, fontSize: 11, padding: '4px 10px', borderTop: '1px solid #ede9fe' }}>🎓 Estagiários <span style={{ fontWeight: 500 }}>· {estags.length}</span></div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <tbody>
                      {estags.map(p => (
                        <tr key={p.id} style={{ borderTop: '1px solid #f4f6f8' }}>
                          <td style={{ padding: '5px 8px 5px 14px', fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.nome}>{String(p.nome).split(' ').slice(0, 2).join(' ')}</td>
                          <td style={{ padding: '5px 4px', color: '#7c3aed', fontSize: 10.5, whiteSpace: 'nowrap', textAlign: 'right' }}>{effHor(p) || (p.disponibilidade ? 'disp. ' + p.disponibilidade : '—')}</td>
                          <td style={{ padding: '5px 8px 5px 4px', color: CORES.suave, fontSize: 10, whiteSpace: 'nowrap', textAlign: 'right' }}>{p.tambemCaixa ? 'caixa entrega' : (p.tambemOnline ? 'suporte online' : '')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ); })}
      </div>
    </div>
  );
}

function GradeTabela({ grade, corLoja, fLoja = '', onCelula, coberturas = {}, onCobertura }) {
  const lojaAp = {}; const lojaNome = {}; (grade.lojas || []).forEach(l => { lojaAp[l.id] = l.apelido || l.nome; lojaNome[l.id] = l.nome; });
  // tooltip de cada célula: loja + (se for volante cobrindo) "cobre Fulano · horário" — leva o "cobre" pro Mês sem poluir o grid
  const titulo = (c) => {
    if (c.t === 'folga') return c.motoTaxi != null ? ('Folga · 🏍️ ' + (c.motoTaxi || 'Moto-táxi') + ' cobre a entrega') : 'Folga';
    if (c.t === 'fe') return 'Férias'; if (c.t === 'fer') return 'Feriado';
    const base = (c.t === 'plantao' ? 'Plantão · ' : '') + (lojaNome[c.loja] || '');
    if (c.cobreNome) return base + ' · cobre ' + String(c.cobreNome).split(' ').slice(0, 2).join(' ') + (c.cobreHorario ? ' · ' + c.cobreHorario : '');
    return base + (c.manual ? ' · ajuste manual' : '');
  };
  // filtro "ver por loja": mostra quem é BASE na loja ou TRABALHA nela em algum dia (volante que cobre aparece)
  const pessoas = fLoja ? (grade.cel || []).filter(p => p.lojaBase === fLoja || (p.dias || []).some(c => c.loja === fLoja)) : (grade.cel || []);
  // horário/vínculo da pessoa, mostrado embaixo do nome (fixo = horário; volante/estagiário = disponibilidade)
  const horTxt = (p) => {
    if (p.horario) return '🕐 ' + p.horario;
    if (p.volante) return '🔁 volante' + (p.disponibilidade ? ' · ' + p.disponibilidade : '');
    if (p.estagiario) return '🎓 estag.' + (p.disponibilidade ? ' · ' + p.disponibilidade : '');
    return '';
  };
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
          {pessoas.length === 0 && <tr><td colSpan={grade.dias.length + 1} style={{ ...UI.td, color: CORES.suave, padding: 12 }}>Ninguém aparece nesta loja neste mês.</td></tr>}
          {pessoas.map((p, pi) => { const hor = horTxt(p); return (
            <tr key={p.id}>
              <td style={{ ...UI.td, position: 'sticky', left: 0, background: '#fff', zIndex: 1, fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.nome + (p.volante ? ' (volante)' : '') + (hor ? ' · ' + hor : '')}>
                <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.nome.length > 22 ? p.nome.slice(0, 21) + '…' : p.nome}
                  {p.funcao && <span style={{ fontSize: 9, color: CORES.fraco, marginLeft: 4 }}>{p.funcao.slice(0, 4)}</span>}
                </div>
                {hor && <div style={{ fontSize: 9, color: CORES.suave, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{hor}</div>}
              </td>
              {p.dias.map((c, di) => { const s = cel(c); return (
                <td key={di} onClick={() => onCelula(pi, p, c)} title={titulo(c)}
                  style={{ ...UI.td, textAlign: 'center', padding: 0, cursor: 'pointer', borderTop: '1px solid #f1f3f5' }}>
                  <div style={{ background: s.bg, color: s.fg, fontWeight: 700, padding: '6px 2px', borderRadius: 4, margin: 1, position: 'relative', opacity: grade.dias[di].noMes ? 1 : 0.5, outline: c.manual ? `1.5px solid ${CORES.marcaEsc}` : 'none' }}>
                    {s.txt}{c.dompago && <span style={{ position: 'absolute', top: -1, right: 1, fontSize: 8 }}>$</span>}
                    {c.cobreNome && <span style={{ position: 'absolute', bottom: -2, left: 1, fontSize: 8 }} title={titulo(c)}>↪</span>}
                    {c.t === 'folga' && c.motoTaxi != null && <span style={{ position: 'absolute', bottom: -2, left: 1, fontSize: 8 }} title={titulo(c)}>🏍️</span>}
                  </div>
                </td>
              ); })}
            </tr>
          ); })}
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
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, fontSize: 10.5, alignItems: 'center' }}>
        {[['ABC', 'trabalha', CORES.marca], ['F', 'folga', '#94a3b8'], ['Fé', 'férias', '#1d4ed8'], ['Fer', 'feriado', '#b45309'], ['$', 'plantão', '#b91c1c']].map(([t, lbl, cor]) => (
          <span key={lbl} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: cor + '18', border: `1px solid ${cor}33`, color: cor, borderRadius: 999, padding: '2px 8px', fontWeight: 700 }}>{t}<span style={{ color: CORES.suave, fontWeight: 400 }}>{lbl}</span></span>
        ))}
        <span style={{ color: CORES.fraco, marginLeft: 4 }}>↪ = volante cobrindo (passe o mouse p/ ver quem e o horário) · contorno verde = ajuste manual · clique numa célula pra ajustar</span>
      </div>
    </div>
  );
}

// VISÃO "GRUPO" (Joe 2026-12-12): modelo do EscalaFarma. Semana Seg–Dom; cada pessoa aparece no bloco
// da loja onde MAIS trabalha na semana, e cada célula mostra a JANELA de horário colorida pela loja do
// DIA (loja diferente do bloco = "em outra loja", com etiqueta ↪). Navega por semana e filtra por loja.
function GrupoView({ grade, corLoja, fLoja = '' }) {
  const [sem, setSem] = useState(0);
  const [modo, setModo] = useState('faixa'); // 'faixa' | 'loja' — como agrupar a visão Grupo
  const lojaAp = {}; (grade.lojas || []).forEach(l => { lojaAp[l.id] = l.apelido || l.nome; });
  const semanas = useMemo(() => {
    const out = []; let cur = null;
    (grade.dias || []).forEach((d, i) => { if (d.dow === 0 || !cur) { cur = []; out.push(cur); } cur.push({ ...d, _idx: i }); });
    return out;
  }, [grade]);
  const si = Math.min(sem, Math.max(0, semanas.length - 1));
  const dias = semanas[si] || [];
  const TRAB = c => c && (c.t === 'trab' || c.t === 'plantao');
  // loja onde a pessoa mais trabalha NA SEMANA (empate → primeira); sem trabalho → loja-base
  const lojaDaSemana = (p) => {
    const cnt = {}; let best = null, bestN = 0;
    dias.forEach(d => { const c = (p.dias || [])[d._idx]; if (TRAB(c) && c.loja) { cnt[c.loja] = (cnt[c.loja] || 0) + 1; if (cnt[c.loja] > bestN) { bestN = cnt[c.loja]; best = c.loja; } } });
    return best || p.lojaBase || ((grade.lojas[0] || {}).id);
  };
  // faixa de horário (turno) da pessoa — chave de agrupamento no modo "Faixa"
  const faixaDaPessoa = (p) => {
    if (p.horario && String(p.horario).trim()) return String(p.horario).trim();
    if (p.estagiario) return p.disponibilidade ? ('Estágio · ' + p.disponibilidade) : 'Estágio (horário livre)';
    if (p.volante) return 'Volante (cobre folgas)';
    return 'Sem horário fixo';
  };
  const firstMin = s => { const m = /(\d{1,2}):(\d{2})/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : 99999; };
  const porFaixa = modo === 'faixa';
  const blocos = {};
  (grade.cel || []).forEach(p => {
    if (fLoja && lojaDaSemana(p) !== fLoja) return; // respeita o filtro "Ver por loja"
    const k = porFaixa ? faixaDaPessoa(p) : lojaDaSemana(p);
    (blocos[k] = blocos[k] || []).push(p);
  });
  // Estagiário é mão EXTRA (fora da necessidade): fica depois dos efetivos. No modo Faixa, os blocos
  // só de estagiário vão pro fim; no modo Loja, a ordenação de cada bloco joga estagiário pra baixo.
  const ehEstagBloco = k => (blocos[k] || []).length > 0 && blocos[k].every(p => p.estagiario);
  const ordem = porFaixa
    ? Object.keys(blocos).sort((a, b) => (Number(ehEstagBloco(a)) - Number(ehEstagBloco(b))) || firstMin(a) - firstMin(b) || a.localeCompare(b))
    : (grade.lojas || []).map(l => l.id).filter(id => blocos[id]);
  const primeiroEstag = porFaixa ? ordem.find(ehEstagBloco) : null;
  const papelTxt = (p) => {
    if (p.estagiario) return p.tambemCaixa ? 'Estag. caixa entrega' : (p.tambemOnline ? 'Estag. suporte online' : 'Estag.');
    const base = p.funcao || (p.volante ? 'Volante' : '');
    const extra = p.tambemOnline ? ' · Online' : (p.tambemCaixa ? ' · Caixa entrega' : '');
    return base + extra;
  };
  const janela = (p, c) => {
    if (c.t === 'plantao') return c.hor || p.horario || 'plantão';
    // NUNCA mostrar o nome da loja como horário (Joe 2026-12-14) — volante sem cobrir = "🔁 disponível", sem horário = "—".
    if (p.volante) return c.cobreHorario || c.hor || p.disponibilidade || '🔁 disponível';
    if (p.estagiario) return c.hor || p.disponibilidade || ''; // estagiário SEMPRE faixa concreta (Joe 2026-12-12): nunca o selo genérico, nem turma operacional / nome de loja
    return c.hor || p.horario || '—'; // horário da turma (quem não tem horário próprio); nunca o nome da loja
  };
  return (
    <div style={{ ...UI.card, overflowX: 'auto' }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
        {semanas.map((wk, i) => { const im = wk.filter(d => d.noMes); const r = im.length ? `${diaNum(im[0].iso)}–${diaNum(im[im.length - 1].iso)}` : ''; return (
          <button key={i} onClick={() => setSem(i)} style={{ border: `1px solid ${i === si ? CORES.marca : CORES.bordaInp}`, background: i === si ? CORES.marca : '#fff', color: i === si ? '#fff' : CORES.suave, borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Sem {i + 1}<span style={{ fontWeight: 500, opacity: .85 }}> · {r}</span></button>
        ); })}
        <div style={{ display: 'inline-flex', border: `1px solid ${CORES.bordaInp}`, borderRadius: 8, overflow: 'hidden' }}>
          {[['faixa', '🕐 Faixa de horário'], ['loja', '🏪 Loja']].map(([k, lbl]) => (
            <button key={k} onClick={() => setModo(k)} style={{ border: 'none', padding: '5px 11px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', background: modo === k ? CORES.marca : '#fff', color: modo === k ? '#fff' : CORES.suave }}>{lbl}</button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: CORES.suave, maxWidth: 330, textAlign: 'right' }}>{porFaixa ? 'Agrupado pela faixa de horário; cada célula mostra a loja onde a pessoa trabalha no dia (cor = loja).' : 'Agrupado pela loja onde mais trabalha; a célula mostra o horário. ↪ = nesse dia trabalha na loja indicada.'}</span>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
        <thead>
          <tr>
            <th style={{ ...UI.th, textAlign: 'left', position: 'sticky', left: 0, background: CORES.fundoTh, zIndex: 2, minWidth: 150 }}>Colaborador</th>
            {dias.map(d => (
              <th key={d._idx} style={{ ...UI.th, textAlign: 'center', padding: '4px 6px', minWidth: 94, background: d.dow === 6 ? '#fff7ed' : (d.feriado ? '#fef2f2' : CORES.fundoTh), opacity: d.noMes ? 1 : .5 }}>
                <div style={{ fontSize: 9.5, color: CORES.fraco }}>{SEM[d.dow]}</div>
                <div style={{ fontWeight: 700 }}>{diaNum(d.iso)}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ordem.length === 0 && <tr><td colSpan={dias.length + 1} style={{ ...UI.td, color: CORES.suave, padding: 12 }}>Ninguém aparece nesta semana.</td></tr>}
          {ordem.map((k, ki) => { const cor = porFaixa ? LOJA_CORES[ki % LOJA_CORES.length] : (corLoja[k] || CORES.marca);
            const titulo = porFaixa ? ('🕐 ' + k) : lojaAp[k];
            // Dentro da loja, AGRUPA por HORÁRIO DE ENTRADA (Joe 2026-12-14: "todos que entram 7:30 juntos…
            // seguindo o horário das entradas iniciais, por mais que sejam por loja" — todas as cidades):
            // estagiário por último, depois faixa de entrada, depois função e nome.
            const gente = blocos[k].slice().sort((a, b) => (Number(a.estagiario) - Number(b.estagiario)) || (porFaixa ? 0 : (firstMin(faixaDaPessoa(a)) - firstMin(faixaDaPessoa(b)))) || String(a.funcao || 'zz').localeCompare(String(b.funcao || 'zz')) || String(a.nome).localeCompare(String(b.nome)));
            return (
              <React.Fragment key={k}>
                {k === primeiroEstag && <tr><td colSpan={dias.length + 1} style={{ background: '#f1f5f9', color: CORES.suave, fontWeight: 800, padding: '5px 10px', fontSize: 11.5, borderTop: '2px dashed #cbd5e1' }}>🎓 Estagiários <span style={{ fontWeight: 500 }}>— mão extra, fora do mínimo</span></td></tr>}
                <tr><td colSpan={dias.length + 1} style={{ background: cor + '16', color: cor, fontWeight: 800, padding: '6px 10px', fontSize: 12.5, borderTop: `2px solid ${cor}` }}>{titulo} <span style={{ fontWeight: 600, color: CORES.suave }}>· {gente.length}</span></td></tr>
                {gente.map(p => (
                  <tr key={p.id} style={{ borderTop: '1px solid #f1f3f5' }}>
                    <td style={{ ...UI.td, position: 'sticky', left: 0, background: '#fff', zIndex: 1, fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.nome}>
                      {String(p.nome).split(' ').slice(0, 2).join(' ')}
                      <span style={{ fontSize: 9.5, color: CORES.fraco, marginLeft: 5 }}>{papelTxt(p)}</span>
                    </td>
                    {dias.map(d => { const c = (p.dias || [])[d._idx] || { t: 'folga' };
                      let bg = '#f8fafc', fg = '#94a3b8', txt = 'Folga', outra = null;
                      if (c.t === 'folga' && c.cobertoPor) outra = '↪ coberto por ' + String(c.cobertoPor).split(' ').slice(0, 2).join(' ');
                      else if (c.t === 'folga' && c.motoTaxi != null) outra = '🏍️ ' + (c.motoTaxi || 'Moto-táxi');
                      else if (c.t === 'folga' && c.semSubstituto) { bg = '#fee2e2'; fg = '#b91c1c'; txt = '❓ Folga'; outra = 'sem substituto'; }
                      if (c.t === 'fe') { bg = '#eff6ff'; fg = '#1d4ed8'; txt = 'Férias'; }
                      else if (c.t === 'fer') { bg = '#fffbeb'; fg = '#b45309'; txt = 'Feriado'; }
                      else if (TRAB(c)) { const cc = corLoja[c.loja] || CORES.marca; bg = cc + '12'; fg = cc;
                        if (porFaixa) { txt = (c.t === 'plantao' ? '$ ' : '') + (lojaAp[c.loja] || '—');
                          if (p.volante && c.cobreNome) outra = '↪ cobre ' + String(c.cobreNome).split(' ').slice(0, 2).join(' ') + (c.cobreHorario ? ' · ' + c.cobreHorario : '');
                          else if (p.volante && c.semCobertura) outra = '↪ sem cobertura';
                          else if (p.estagiario && (p.horario || p.disponibilidade)) outra = '🕐 ' + (p.horario || p.disponibilidade); }
                        else { txt = (c.t === 'plantao' ? '$ ' : '') + janela(p, c); if (c.loja !== k) outra = '↪ ' + lojaAp[c.loja]; } }
                      return (
                        <td key={d._idx} style={{ ...UI.td, textAlign: 'center', padding: 2, opacity: d.noMes ? 1 : .5 }}>
                          <div style={{ background: bg, color: fg, fontWeight: 700, fontSize: 10.5, lineHeight: 1.25, padding: '5px 4px', borderRadius: 5, minHeight: 20 }}>
                            {txt}
                            {outra && <div style={{ fontSize: 8.5, fontWeight: 600, opacity: .8 }}>{outra}</div>}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ); })}
        </tbody>
      </table>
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

function Alertas({ al, API, alvo, onCorrigido }) {
  const [abrir, setAbrir] = useState(null);
  const [fix, setFix] = useState(null); // { key, busy, it, candidatos }
  if (!al.alertas.length) return <div style={{ ...UI.card, color: CORES.ok, fontWeight: 600 }}>✅ Nenhum alerta — escala dentro das regras.</div>;
  const corrigivel = it => !!(it && it.lojaId && it.dia && !it.leve); // estágio é aviso leve: sem Corrigir
  const rotulo = it => {
    const p = [];
    if (it.dow) p.push(it.dow); if (it.dia) p.push(diaNum(it.dia));
    if (it.loja) p.push(it.loja); if (it.turma) p.push(it.turma); if (it.funcao) p.push(it.funcao);
    if (it.faltam != null) p.push('faltam ' + it.faltam);
    return p.length ? p.join(' · ') : Object.entries(it).map(([kk, vv]) => `${kk}: ${vv}`).join(' · ');
  };
  const pedir = (ai, k, it) => {
    const key = ai + '-' + k; setFix({ key, busy: true, it, candidatos: [] });
    API.post('/escala-trabalho/sugerir-correcao', { cidade: alvo.cidade, ano: alvo.ano, mes: alvo.mes, iso: it.dia, lojaId: it.lojaId, funcao: it.funcao || null })
      .then(r => setFix({ key, busy: false, it, candidatos: r.data.candidatos || [] }))
      .catch(() => setFix({ key, busy: false, it, candidatos: [] }));
  };
  const escalar = (it, c) => {
    API.put('/escala-trabalho/grade/ajuste', { cidade: alvo.cidade, ano: alvo.ano, mes: alvo.mes, colaborador_id: c.colaborador_id, iso: it.dia, t: 'trab', loja: it.lojaId })
      .then(() => { setFix(null); onCorrigido && onCorrigido(); })
      .catch(e => alert(e.response?.data?.erro || 'Erro ao escalar'));
  };
  return (
    <div style={UI.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <div style={{ fontWeight: 800 }}>⚠️ Alertas da escala</div>
        {(() => { const g = al.alertas.filter(a => a.grave).length; const l = al.alertas.length - g; return <>
          {g > 0 && <span style={{ fontSize: 11, fontWeight: 700, background: '#fee2e2', color: '#b91c1c', borderRadius: 999, padding: '2px 8px' }}>🔴 {g} grave(s)</span>}
          {l > 0 && <span style={{ fontSize: 11, fontWeight: 700, background: '#fef9c3', color: '#854d0e', borderRadius: 999, padding: '2px 8px' }}>🟡 {l} leve(s)</span>}
        </>; })()}
      </div>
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
          {abrir === i && <div style={{ marginLeft: 26, marginTop: 4, fontSize: 11.5, color: CORES.suave, maxHeight: 260, overflowY: 'auto' }}>
            {a.itens.slice(0, 80).map((it, k) => { const key = i + '-' + k; const aberto = fix && fix.key === key; return (
              <div key={k} style={{ padding: '3px 0', borderTop: k ? '1px solid #f8fafc' : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ flex: 1 }}>• {rotulo(it)}</span>
                  {corrigivel(it) && <button onClick={() => aberto ? setFix(null) : pedir(i, k, it)} style={{ ...UI.btn, padding: '2px 8px', fontSize: 11, color: CORES.marca, borderColor: CORES.marca }}>{aberto ? 'fechar' : '💡 Corrigir'}</button>}
                </div>
                {aberto && <div style={{ margin: '4px 0 6px 10px', padding: 8, background: '#f8fafc', borderRadius: 8 }}>
                  {fix.busy ? <span>Buscando quem pode cobrir…</span>
                    : (fix.candidatos.length ? <>
                      <div style={{ fontSize: 10.5, color: CORES.fraco, marginBottom: 4 }}>Quem pode cobrir {it.funcao ? it.funcao + ' em ' : ''}{it.loja} ({it.dow} {diaNum(it.dia)}):</div>
                      {fix.candidatos.map(c => (
                        <div key={c.colaborador_id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 0' }}>
                          <span style={{ flex: 1 }}>{String(c.nome).split(' ').slice(0, 2).join(' ')} <span style={{ color: CORES.fraco }}>· {c.funcao} · {c.motivo}</span></span>
                          <button onClick={() => escalar(it, c)} style={{ ...UI.btn, padding: '2px 8px', fontSize: 11, background: c.de_folga ? '#15803d' : '#b45309', color: '#fff', borderColor: 'transparent' }}>Escalar</button>
                        </div>
                      ))}
                    </> : <span style={{ color: CORES.fraco }}>Ninguém livre pra cobrir — ajuste manual na grade.</span>)}
                </div>}
              </div>
            ); })}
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
      <Tabs itens={[['lojas', '🏪 Lojas'], ['pessoas', '🧑‍🤝‍🧑 Pessoas'], ['turmas', '⏰ Turmas'], ['ferias', '🏖️ Férias'], ['mototaxi', '🏍️ Moto-táxi'], ['feriados', '📆 Feriados'], ['regras', '⚙️ Regras']]} ativa={sub} onChange={setSub} />
      {sub === 'lojas' && <CadLojas API={API} cidade={cidade} opc={opc} />}
      {sub === 'pessoas' && <CadPessoas API={API} cidade={cidade} opc={opc} />}
      {sub === 'turmas' && <CadTurmas API={API} cidade={cidade} opc={opc} />}
      {sub === 'ferias' && <CadFerias API={API} cidade={cidade} />}
      {sub === 'mototaxi' && <CadMotoTaxi API={API} cidade={cidade} opc={opc} />}
      {sub === 'feriados' && <CadFeriados API={API} cidade={cidade} ano={ano} />}
      {sub === 'regras' && <CadRegras API={API} />}
    </div>
  );
}

function arrInput(arr, i, v, set) { const a = arr.slice(); a[i] = v; set(a); }

function CadLojas({ API, cidade, opc }) {
  const [lojas, setLojas] = useState([]);
  const [edit, setEdit] = useState(null);
  const carregar = useCallback(() => API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => setLojas(r.data.lojas || [])).catch(() => {}), [API, cidade]);
  useEffect(() => { carregar(); }, [carregar]);
  const salvar = (l) => { const body = l.config && l.config.atividade ? { atividade: l.config.atividade, ...l.config } : { ...l }; body.cidade = l.cidade; return API.put(`/escala-trabalho/lojas/${l.loja_id}`, body).then(() => { setEdit(null); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  return (
    <div>
      {lojas.map(l => (
        <div key={l.loja_id} style={UI.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div><b>{l.nome}</b> <span style={{ fontSize: 11, color: CORES.suave }}>{l.cidade} · {l.config.atividade}{l.configurada ? '' : ' · (não configurada)'}</span></div>
            <button style={UI.btn} onClick={() => setEdit(edit === l.loja_id ? null : { ...l, config: { ...l.config } })}>{edit && edit.loja_id === l.loja_id ? 'Fechar' : 'Editar'}</button>
          </div>
          {edit && edit.loja_id === l.loja_id && <LojaForm edit={edit} setEdit={setEdit} onSalvar={salvar} cidades={(opc && opc.cidades) || []} />}
          {!(edit && edit.loja_id === l.loja_id) && <div style={{ fontSize: 11, color: CORES.suave, marginTop: 4 }}>Necessidade: {l.config.necessidade.join('/')} · Caixa: {l.config.min_caixa.join('/')}</div>}
        </div>
      ))}
    </div>
  );
}
function LojaRow({ lbl, k, type = 'number', c, set }) {
  return (
    <tr><td style={{ ...UI.td, fontWeight: 600 }}>{lbl}</td>{SEM.map((_, i) => (
      <td key={i} style={{ ...UI.td, padding: 2 }}><input style={{ ...UI.inp, width: type === 'text' ? 54 : 40, padding: '4px 5px', fontSize: 11 }} value={c[k][i] ?? ''} onChange={e => set(k, (() => { const a = c[k].slice(); a[i] = type === 'number' ? Number(e.target.value) : e.target.value; return a; })())} /></td>
    ))}</tr>
  );
}
function LojaForm({ edit, setEdit, onSalvar, cidades = [] }) {
  const c = edit.config; const set = (k, v) => setEdit({ ...edit, config: { ...c, [k]: v } });
  return (
    <div style={{ marginTop: 10, overflowX: 'auto' }}>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 8 }}>
        <label style={UI.fld}>Cidade
          <input style={{ ...UI.inp, width: 180 }} list="esc-cidades" value={edit.cidade || ''} placeholder="ex.: Esplanada-BA" onChange={e => setEdit({ ...edit, cidade: e.target.value })} />
          <datalist id="esc-cidades">{cidades.map(x => <option key={x} value={x} />)}</datalist>
        </label>
        <label style={UI.fld}>Atividade
          <select style={{ ...UI.inp, width: 140 }} value={c.atividade} onChange={e => set('atividade', e.target.value)}><option value="farmacia">Farmácia</option><option value="comercio">Comércio</option></select>
        </label>
      </div>
      <table style={UI.tabela}><thead><tr><th style={UI.th}></th>{SEM.map(s => <th key={s} style={{ ...UI.th, textAlign: 'center' }}>{s}</th>)}</tr></thead>
        <tbody>
          <LojaRow lbl="Abre? (1/0)" k="abre" c={c} set={set} /><LojaRow lbl="Abertura" k="abertura" type="text" c={c} set={set} /><LojaRow lbl="Fechamento" k="fechamento" type="text" c={c} set={set} />
          <LojaRow lbl="Necessidade" k="necessidade" c={c} set={set} /><LojaRow lbl="Mín. caixa" k="min_caixa" c={c} set={set} /><LojaRow lbl="Mín. perfumista" k="min_perfumista" c={c} set={set} />
          <LojaRow lbl="Mín. entregador" k="min_entregador" c={c} set={set} /><LojaRow lbl="Mín. online" k="min_online" c={c} set={set} /><LojaRow lbl="Fecham à noite" k="fecham_noite" c={c} set={set} />
          <LojaRow lbl="Moto-táxi cobre entreg." k="moto_taxi_entregador" c={c} set={set} />
        </tbody>
      </table>
      <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent', marginTop: 8 }} onClick={() => onSalvar(edit)}>Salvar loja</button>
    </div>
  );
}

// Componentes em escopo de módulo (NÃO definir dentro do render: recria o input a cada tecla e perde o foco).
function Pill({ on, onClick, title, children, small }) {
  return (
    <button type="button" onClick={onClick} title={title} style={{
      border: `1px solid ${on ? CORES.marca : CORES.bordaInp}`, background: on ? CORES.verdeClaro : '#fff',
      color: on ? CORES.marcaEsc : CORES.suave, borderRadius: 999,
      padding: small ? '2px 7px' : '4px 10px', fontSize: small ? 10.5 : 11.5,
      fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap'
    }}>{on ? '✓ ' : ''}{children}</button>
  );
}
function Fld({ lbl, children }) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 10.5, color: CORES.suave, fontWeight: 700 }}>{lbl}{children}</label>;
}

function CadPessoas({ API, cidade, opc }) {
  const [pessoas, setPessoas] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [turmasPorLoja, setTurmasPorLoja] = useState({}); // { loja_id: [{id,nome,inicio,fim}] }
  const [regra, setRegra] = useState({});
  const [busca, setBusca] = useState('');
  const [fLoja, setFLoja] = useState('');
  const [modo, setModo] = useState('tabela'); // 'tabela' (cidade inteira, denso) | 'cards'
  const [verInativos, setVerInativos] = useState(false); // mostrar quem foi excluído da escala (ativo=false)
  const [salvando, setSalvando] = useState(() => new Set()); // ids em gravação
  const [salvandoTudo, setSalvandoTudo] = useState(false);
  const carregar = useCallback(() => {
    API.get('/escala-trabalho/pessoas', { params: { cidade } }).then(r => setPessoas(r.data.pessoas || [])).catch(() => {});
    API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => {
      const ls = r.data.lojas || []; setLojas(ls);
      // carrega as turmas de cada loja p/ o seletor de turma no card da pessoa
      Promise.all(ls.map(l => API.get('/escala-trabalho/turmas', { params: { loja: l.loja_id } })
        .then(x => [l.loja_id, (x.data.turmas || []).map(t => ({ id: t.id, nome: t.nome, inicio: t.inicio, fim: t.fim }))])
        .catch(() => [l.loja_id, []])))
        .then(pares => { const m = {}; pares.forEach(([id, ts]) => { m[id] = ts; }); setTurmasPorLoja(m); });
    }).catch(() => {});
    API.get('/escala-trabalho/regras').then(r => setRegra(r.data.regras || r.data || {})).catch(() => {});
  }, [API, cidade]);
  useEffect(() => { carregar(); }, [carregar]);
  // Grava UMA pessoa SEM recarregar a lista inteira (senão apaga o que foi preenchido nos outros cards).
  // Só limpa o _dirty do card salvo e pisca "salvo ✓".
  const gravar = (p) => { const { _dirty, _flash, ...rest } = p; return API.put(`/escala-trabalho/pessoas/${p.colaborador_id}`, rest); };
  const marcarSalvo = (ids) => {
    const set = new Set(ids);
    setPessoas(ps => ps.map(x => set.has(x.colaborador_id) ? { ...x, _dirty: false, _flash: true } : x));
    setTimeout(() => setPessoas(ps => ps.map(x => set.has(x.colaborador_id) ? { ...x, _flash: false } : x)), 1600);
  };
  const salvar = (p) => {
    setSalvando(s => { const n = new Set(s); n.add(p.colaborador_id); return n; });
    return gravar(p).then(() => marcarSalvo([p.colaborador_id]))
      .catch(e => alert(e.response?.data?.erro || ('Erro ao salvar ' + p.nome)))
      .finally(() => setSalvando(s => { const n = new Set(s); n.delete(p.colaborador_id); return n; }));
  };
  const salvarTodos = () => {
    const sujos = pessoas.filter(p => p._dirty);
    if (!sujos.length) return;
    setSalvandoTudo(true);
    Promise.allSettled(sujos.map(p => gravar(p).then(() => p.colaborador_id))).then(rs => {
      const ok = rs.filter(r => r.status === 'fulfilled').map(r => r.value);
      marcarSalvo(ok);
      const falhas = sujos.length - ok.length;
      if (falhas) alert(falhas + ' pessoa(s) não salvaram. Tente de novo.');
    }).finally(() => setSalvandoTudo(false));
  };
  const upd = (id, k, v) => setPessoas(ps => ps.map(p => p.colaborador_id === id ? { ...p, [k]: v, _dirty: true } : p));
  const sujosN = pessoas.filter(p => p._dirty).length;

  // Importar HORÁRIOS da planilha (Entrada/Saída semanal) como BASE nas pessoas. Upload → prévia → confirmar.
  const [impH, setImpH] = useState(null); // { arquivo, preview, busy, resol }
  const lerArqH = (file) => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(file); });
  const enviarImpH = (arquivo, aplicar, resol) => API.post('/escala-trabalho/importar-horarios', { arquivo, preview: !aplicar, resolucoes: resol });
  const onArqH = async (file) => { setImpH({ busy: true }); try { const arquivo = await lerArqH(file); const r = await enviarImpH(arquivo, false, {}); setImpH({ arquivo, preview: r.data, busy: false, resol: {} }); } catch (e) { alert(e.response?.data?.erro || 'Erro ao ler a planilha'); setImpH(null); } };
  const resolverXaraH = (nomePlan, id) => { setImpH(x => { const resol = { ...(x.resol || {}), [nomePlan]: id }; if (!id) delete resol[nomePlan]; return { ...x, resol, busy: true }; }); setTimeout(() => setImpH(x => { if (!x) return x; enviarImpH(x.arquivo, false, x.resol || {}).then(r => setImpH(y => y ? { ...y, preview: r.data, busy: false } : y)).catch(() => setImpH(y => y ? { ...y, busy: false } : y)); return x; }), 0); };
  const confirmarImpH = () => { setImpH(x => ({ ...x, busy: true })); enviarImpH(impH.arquivo, true, impH.resol || {}).then(r => { alert(`✅ ${r.data.aplicadas} horário(s) gravado(s) nas pessoas.`); setImpH(null); carregar(); }).catch(e => { alert(e.response?.data?.erro || 'Erro ao gravar'); setImpH(x => ({ ...x, busy: false })); }); };
  // jornada ALVO/dia = carga ÷ dias do regime (5x2=42h→8h24; estagiário 30h/6x1→5h). hh:mm p/ mostrar.
  const cargaGlobal = Number(regra.carga_semanal_horas) || 42;
  const alvoDia = (p) => { const regime = p.regime || regra.regime || '5x2'; const dias = regime === '6x1' ? 6 : 5; const carga = (p.carga_semanal_horas != null ? Number(p.carga_semanal_horas) : (p.estagiario ? 30 : cargaGlobal)); return Math.round((carga / dias) * 100) / 100; };
  const horasDia = (str) => { if (!str) return null; let t = 0, n = 0; String(str).split(/[/;,]+/).forEach(f => { const m = f.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/); if (m) { n++; const a = Number(m[1]) + Number(m[2]) / 60; let d = (Number(m[3]) + Number(m[4]) / 60) - a; if (d < 0) d += 24; t += d; } }); if (!n) return null; if (n === 1 && t > 6) t -= (Number(regra.intervalo_horas) || 1); return Math.round(t * 100) / 100; };
  const hhmm = (h) => { if (h == null) return '—'; const H = Math.floor(h); const M = Math.round((h - H) * 60); return M ? `${H}h${String(M).padStart(2, '0')}` : `${H}h`; };
  const lojaNome = (id) => { const l = lojas.find(x => x.loja_id === id); return l ? (l.apelido || l.nome) : null; };

  const q = busca.trim().toLowerCase();
  const inativosN = pessoas.filter(p => p.ativo === false).length;
  const lista = pessoas.filter(p =>
    (verInativos ? p.ativo === false : p.ativo !== false) &&
    (!q || String(p.nome || '').toLowerCase().includes(q) || String(p.funcao_cadastro || '').toLowerCase().includes(q)) &&
    (!fLoja || (fLoja === '__volante' ? p.volante : (!p.volante && p.loja_base_id === fLoja)))
  );
  const excluir = (p) => { if (!window.confirm(`Excluir ${p.nome} da escala? Ele sai da geração (dá pra restaurar depois em "ver excluídos").`)) return; upd(p.colaborador_id, 'ativo', false); salvar({ ...p, ativo: false }); };
  const restaurar = (p) => { upd(p.colaborador_id, 'ativo', true); salvar({ ...p, ativo: true }); };

  const selInp = { ...UI.inp, padding: '5px 7px', fontSize: 12, width: '100%' };

  return (
    <div style={UI.card}>
      <div style={{ fontSize: 11.5, color: CORES.suave, marginBottom: 10 }}>As pessoas vêm do cadastro de colaboradores. <b>Estagiário</b> entra na escala com regime próprio (6x1, carga própria, pode domingo, fora da necessidade CLT) — <b>desmarque</b> quando a pessoa efetivar. <b>Turma</b> = a faixa de horário da loja (cadastre na aba Turmas). O <b>alvo</b> embaixo do horário é a jornada/dia da carga. Toque nos marcadores p/ ligar/desligar. Dá pra salvar um card por vez ou <b>Salvar tudo</b> — salvar um NÃO apaga os outros.</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
        <label style={UI.fld}>Buscar pessoa
          <input style={{ ...UI.inp, width: 220 }} value={busca} placeholder="nome ou função…" onChange={e => setBusca(e.target.value)} />
        </label>
        <label style={UI.fld}>Loja base
          <select style={UI.inp} value={fLoja} onChange={e => setFLoja(e.target.value)}>
            <option value="">Todas</option>
            <option value="__volante">🔁 Volantes</option>
            {lojas.map(l => <option key={l.loja_id} value={l.loja_id}>{l.apelido || l.nome}</option>)}
          </select>
        </label>
        <div style={{ fontSize: 12, color: CORES.suave, fontWeight: 600, paddingBottom: 7 }}>{lista.length} de {pessoas.length} pessoa(s)</div>
        {(inativosN > 0 || verInativos) && <button onClick={() => setVerInativos(v => !v)} title="Pessoas excluídas da escala (ativo desligado)" style={{ ...UI.btn, padding: '6px 10px', fontSize: 11, ...(verInativos ? { background: CORES.alerta, color: '#fff', borderColor: CORES.alerta } : { color: CORES.suave }) }}>{verInativos ? '↩ ver ativos' : `🚫 ver excluídos (${inativosN})`}</button>}
        <div style={{ flex: 1 }} />
        <div style={{ display: 'inline-flex', border: `1px solid ${CORES.borda}`, borderRadius: 999, overflow: 'hidden' }} title="Como ver a cidade">
          {[['tabela', '▦ Tabela'], ['cards', '▭ Cards']].map(([k, lbl]) => (
            <button key={k} onClick={() => setModo(k)} style={{ border: 'none', cursor: 'pointer', padding: '7px 12px', fontSize: 12, fontWeight: 700, background: modo === k ? CORES.marca : '#fff', color: modo === k ? '#fff' : CORES.suave }}>{lbl}</button>
          ))}
        </div>
        <label style={{ ...UI.btn, cursor: 'pointer', padding: '8px 12px', fontWeight: 700 }} title="Sobe a planilha de horário semanal (Entrada/Saída) e traz o horário como BASE nas pessoas. Reconhece volante (Folguista), estagiário, Cx Entrega e Sup.Entrega.">📥 Importar horários
          <input type="file" accept=".xlsx,.xls" hidden onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onArqH(f); }} />
        </label>
        <button onClick={salvarTodos} disabled={!sujosN || salvandoTudo}
          title={sujosN ? `Salvar ${sujosN} alteração(ões) pendente(s)` : 'Nada pendente'}
          style={{ ...UI.btn, padding: '8px 14px', fontWeight: 700, ...(sujosN ? { background: CORES.marca, color: '#fff', borderColor: CORES.marca } : { color: CORES.fraco }) }}>
          {salvandoTudo ? '⏳ Salvando…' : (sujosN ? `💾 Salvar tudo (${sujosN})` : '✓ Tudo salvo')}
        </button>
      </div>

      {impH && <div style={{ ...UI.card, border: `1px solid ${CORES.marca}`, marginBottom: 12 }}>
        {impH.busy && !impH.preview ? <div style={{ color: CORES.suave }}>⏳ Lendo a planilha…</div> : impH.preview && <div>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>Prévia da importação de horários</div>
          <div style={{ fontSize: 12.5, marginBottom: 4 }}>Abas lidas: {(impH.preview.abas || []).map(a => `${a.aba}${a.ref ? ' ' + a.ref : ''} (${a.pessoas})`).join(' · ') || '—'} · <b>{impH.preview.total}</b> pessoa(s) com horário reconhecido.</div>
          {impH.preview.puladas && impH.preview.puladas.length > 0 && <div style={{ fontSize: 12, color: '#b45309', marginBottom: 8 }}>⏭️ Abas <b>ignoradas por estarem desatualizadas</b> (mais de 3 meses): {impH.preview.puladas.map(p => `${p.aba} (${p.ref})`).join(', ')}.</div>}
          <div style={{ maxHeight: 260, overflowY: 'auto', border: `1px solid ${CORES.borda}`, borderRadius: 8, marginBottom: 8 }}>
            <table style={{ ...UI.tabela, fontSize: 11.5 }}>
              <thead><tr>
                <th style={{ ...UI.th, position: 'sticky', top: 0, background: CORES.fundoTh }}>Pessoa</th>
                <th style={{ ...UI.th, position: 'sticky', top: 0, background: CORES.fundoTh }}>Papel</th>
                <th style={{ ...UI.th, position: 'sticky', top: 0, background: CORES.fundoTh }}>Horário / disponibilidade</th>
                <th style={{ ...UI.th, position: 'sticky', top: 0, background: CORES.fundoTh }}>Da planilha</th>
              </tr></thead>
              <tbody>{(impH.preview.casados || []).map(c => <tr key={c.id}>
                <td style={{ ...UI.td, fontWeight: 600 }}>{c.nome}</td>
                <td style={UI.td}>{c.estagiario && '🎓 '}{c.volante && '🔁 '}{c.tambemOnline && '🖥️ '}{c.tambemCaixa && '🧾 '}{c.papel}</td>
                <td style={{ ...UI.td, color: c.estagiario ? '#b45309' : CORES.texto }}>{c.horario || c.disponibilidade}{c.estagiario ? ' (disp.)' : ''}</td>
                <td style={{ ...UI.td, color: CORES.fraco }}>{c.planilha} · {c.aba}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {impH.preview.naoCasou && impH.preview.naoCasou.length > 0 && <div style={{ fontSize: 12, color: '#b45309', marginBottom: 6 }}>⚠️ Não casaram (ficam de fora): <b>{impH.preview.naoCasou.join(', ')}</b> — novatos/apelidos: cadastre e reimporte, ou me diga quem é.</div>}
          {impH.preview.ambiguos && Object.keys(impH.preview.ambiguos).length > 0 && <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '8px 10px', marginBottom: 8 }}>
            <div style={{ fontSize: 12.5, color: '#92400e', fontWeight: 700, marginBottom: 6 }}>⚠️ Xará — escolha quem é (pelo sobrenome) que já entra:</div>
            {Object.entries(impH.preview.ambiguos).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, minWidth: 110 }}>Na planilha: <b>{k}</b></span>
                <select style={{ ...UI.inp, padding: '4px 7px', fontSize: 12, minWidth: 240 }} value={(impH.resol && impH.resol[k]) || ''} disabled={impH.busy} onChange={e => resolverXaraH(k, e.target.value)}>
                  <option value="">— deixar de fora —</option>
                  {v.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                {impH.resol && impH.resol[k] && <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700 }}>✓ vai entrar</span>}
              </div>
            ))}
          </div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={confirmarImpH} disabled={impH.busy}>{impH.busy ? '⏳ Gravando…' : `✅ Confirmar e gravar ${impH.preview.total} horário(s)`}</button>
            <button style={UI.btn} onClick={() => setImpH(null)}>Cancelar</button>
          </div>
          <div style={{ fontSize: 11, color: CORES.suave, marginTop: 6 }}>Grava só o <b>horário</b> (fixo) ou a <b>disponibilidade</b> (estagiário) e liga os marcadores Volante/Estag/Online/Caixa quando a planilha indica. Não mexe em loja base nem turma.</div>
        </div>}
      </div>}

      {lista.length === 0 && <div style={{ fontSize: 13, color: CORES.suave, padding: '8px 2px' }}>Nenhuma pessoa encontrada.</div>}

      {modo === 'tabela' && lista.length > 0 && (() => {
        const tdInp = { ...UI.inp, padding: '3px 5px', fontSize: 11.5, width: '100%' };
        const th = { ...UI.th, padding: '6px 6px', whiteSpace: 'nowrap', position: 'sticky', top: 0, background: CORES.fundoTh, zIndex: 2 };
        const td = { ...UI.td, padding: '4px 6px', verticalAlign: 'middle' };
        return (
          <div style={{ overflowX: 'auto', maxHeight: '70vh', overflowY: 'auto', border: `1px solid ${CORES.borda}`, borderRadius: 10 }}>
            <table style={{ ...UI.tabela, fontSize: 11.5, minWidth: 1100 }}>
              <thead>
                <tr>
                  <th style={{ ...th, left: 0, zIndex: 3, minWidth: 170 }}>Pessoa</th>
                  <th style={th}>Loja base</th>
                  <th style={th}>Função</th>
                  <th style={th}>Turma</th>
                  <th style={th}>Regime</th>
                  <th style={{ ...th, textAlign: 'center' }} title="Horas por semana (vazio = global)">H/sem</th>
                  <th style={th}>Horário da semana</th>
                  <th style={th}>Marcadores</th>
                  <th style={{ ...th, textAlign: 'center' }}>Salvar</th>
                </tr>
              </thead>
              <tbody>
                {lista.map(p => {
                  const alvo = alvoDia(p); const j = horasDia(p.horario_semana); const okH = alvo != null && j != null && Math.abs(j - alvo) <= 0.17;
                  const ts = (p.volante ? [] : (turmasPorLoja[p.loja_base_id] || []));
                  const sv = salvando.has(p.colaborador_id);
                  const bg = p._flash ? '#f0fdf4' : (p._dirty ? '#fffbeb' : '#fff');
                  return (
                    <tr key={p.colaborador_id} style={{ background: bg }}>
                      <td style={{ ...td, position: 'sticky', left: 0, background: bg, zIndex: 1, fontWeight: 600, minWidth: 170, maxWidth: 190, overflow: 'hidden' }} title={p.nome}>
                        <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nome}</div>
                        <div style={{ fontSize: 10, color: CORES.fraco, fontWeight: 400 }}>{p.funcao_cadastro || '—'}</div>
                      </td>
                      <td style={td}><select style={{ ...tdInp, minWidth: 120 }} value={p.loja_base_id || ''} title="Loja-casa — define a cidade/escala da pessoa. Volante também pode ter base (onde ele pertence)." onChange={e => upd(p.colaborador_id, 'loja_base_id', e.target.value)}><option value="">—</option>{lojas.map(l => <option key={l.loja_id} value={l.loja_id}>{l.apelido || l.nome}</option>)}</select></td>
                      <td style={td}><select style={{ ...tdInp, minWidth: 100 }} value={p.funcao_escala || ''} onChange={e => { const v = e.target.value; upd(p.colaborador_id, 'funcao_escala', v); if (v === 'Estágio' && !p.estagiario) upd(p.colaborador_id, 'estagiario', true); }}><option value="">—</option>{opc.funcoes.map(f => <option key={f} value={f}>{f}</option>)}<option value="Estágio">🎓 Estágio</option></select></td>
                      <td style={td}><select style={{ ...tdInp, minWidth: 130 }} value={p.turma_id || ''} disabled={p.volante || !ts.length} title={p.volante ? 'Volante não tem turma fixa' : (!ts.length ? 'Cadastre turmas desta loja na aba Turmas' : '')} onChange={e => upd(p.colaborador_id, 'turma_id', e.target.value === '' ? null : Number(e.target.value))}><option value="">{p.volante ? '— (volante)' : (ts.length ? '— sem turma' : '— (cadastre)')}</option>{ts.map(t => <option key={t.id} value={t.id}>{t.nome} ({t.inicio}-{t.fim})</option>)}</select></td>
                      <td style={td}><select style={{ ...tdInp, width: 78 }} value={p.regime || ''} onChange={e => upd(p.colaborador_id, 'regime', e.target.value)}><option value="">global</option><option value="5x2">5x2</option><option value="6x1">6x1</option></select></td>
                      <td style={{ ...td, textAlign: 'center' }}><input type="number" step="0.5" style={{ ...tdInp, width: 60, textAlign: 'center' }} title="Horas/semana — vazio usa o global" value={p.carga_semanal_horas == null ? '' : p.carga_semanal_horas} placeholder={String(cargaGlobal)} onChange={e => upd(p.colaborador_id, 'carga_semanal_horas', e.target.value === '' ? null : Number(e.target.value))} /></td>
                      <td style={td}>
                        <input style={{ ...tdInp, minWidth: 150 }} value={p.horario_semana || ''} placeholder="07:00-13:00 / 17-22" onChange={e => upd(p.colaborador_id, 'horario_semana', e.target.value)} />
                        {alvo != null && <div style={{ fontSize: 9.5, color: j == null ? CORES.fraco : (okH ? '#15803d' : '#b45309') }}>alvo {hhmm(alvo)}{j != null ? ` · tem ${hhmm(j)} ${okH ? '✓' : '⚠️'}` : ''}</div>}
                        {(p.volante || p.estagiario) && <input style={{ ...tdInp, minWidth: 150, marginTop: 3, background: '#fffbeb' }} value={p.disponibilidade || ''} placeholder="disponível: 07-12 / 14-19" title="Janela(s) em que pode COBRIR (volante/estagiário). O gerador usa p/ escolher substituto." onChange={e => upd(p.colaborador_id, 'disponibilidade', e.target.value)} />}
                      </td>
                      <td style={td}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                          <Pill small on={!!p.volante} onClick={() => upd(p.colaborador_id, 'volante', !p.volante)} title="Volante: sem loja base fixa">Vol</Pill>
                          <Pill small on={!!p.estagiario} onClick={() => upd(p.colaborador_id, 'estagiario', !p.estagiario)} title="Estagiário (desmarque quando efetivar)">Estag</Pill>
                          {p.estagiario && <Pill small on={!!p.cobre_efetivo} onClick={() => upd(p.colaborador_id, 'cobre_efetivo', !p.cobre_efetivo)} title="Estagiário volante: assume vaga de efetivo">E.vol</Pill>}
                          <Pill small on={!!p.pode_domingo} onClick={() => upd(p.colaborador_id, 'pode_domingo', !p.pode_domingo)} title="Pode domingo">Dom</Pill>
                          <Pill small on={!!p.fecha_noite} onClick={() => upd(p.colaborador_id, 'fecha_noite', !p.fecha_noite)} title="Fecha a loja à noite">Noite</Pill>
                          <Pill small on={!!p.domingo_quinzenal} onClick={() => upd(p.colaborador_id, 'domingo_quinzenal', !p.domingo_quinzenal)} title="Domingo sim, domingo não">Quinz</Pill>
                          <Pill small on={!!p.tambem_caixa} onClick={() => upd(p.colaborador_id, 'tambem_caixa', !p.tambem_caixa)} title="Também opera o caixa">Caixa</Pill>
                          <Pill small on={!!p.tambem_online} onClick={() => upd(p.colaborador_id, 'tambem_online', !p.tambem_online)} title="Também cobre o Online nos dias sem perfumaria (ex.: domingo)">Online</Pill>
                          <Pill small on={!!p.moto_taxi} onClick={() => upd(p.colaborador_id, 'moto_taxi', !p.moto_taxi)} title="É o moto-táxi: sai do rodízio da escala e cobre as entregas (aparece 🏍️ Moto-táxi no dia do entregador)">🏍️ Moto</Pill>
                        </div>
                      </td>
                      <td style={{ ...td, textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <button onClick={() => salvar(p)} disabled={sv || (!p._dirty && !p._flash)} title={p._dirty ? 'Salvar' : 'Sem alterações'} style={{ ...UI.btn, padding: '4px 9px', fontSize: 11, whiteSpace: 'nowrap', ...(p._flash ? { background: '#15803d', color: '#fff', borderColor: '#15803d' } : p._dirty ? { background: CORES.marca, color: '#fff', borderColor: CORES.marca } : { color: CORES.fraco }) }}>{sv ? '⏳' : p._flash ? '✓' : p._dirty ? '✓ Salvar' : 'Salvo'}</button>
                        {p.ativo === false
                          ? <button onClick={() => restaurar(p)} title="Trazer de volta p/ a escala" style={{ ...UI.btn, padding: '4px 8px', fontSize: 11, marginLeft: 5, color: '#15803d', borderColor: '#bbf7d0' }}>↩ Restaurar</button>
                          : <button onClick={() => excluir(p)} title="Excluir da escala (sai da geração; dá pra restaurar depois)" style={{ ...UI.btn, padding: '4px 8px', fontSize: 11, marginLeft: 5, color: CORES.alerta, borderColor: '#fecaca' }}>✕</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })()}

      {modo === 'cards' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 12 }}>
        {lista.map(p => {
          const alvo = alvoDia(p); const j = horasDia(p.horario_semana); const ok = alvo != null && j != null && Math.abs(j - alvo) <= 0.17;
          return (
            <div key={p.colaborador_id} style={{ border: `1px solid ${p._flash ? '#15803d' : (p._dirty ? CORES.marca : CORES.borda)}`, borderRadius: 12, padding: 12, background: '#fff', boxShadow: '0 1px 2px rgba(16,24,40,.04)', transition: 'border-color .3s' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: CORES.texto, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.nome}>{p.nome}</div>
                  <div style={{ fontSize: 11, color: CORES.suave }}>{p.funcao_cadastro || '—'}{p.volante ? ' · 🔁 Volante' : (lojaNome(p.loja_base_id) ? ` · ${lojaNome(p.loja_base_id)}` : '')}</div>
                </div>
                {(() => {
                  const sv = salvando.has(p.colaborador_id);
                  const estilo = p._flash ? { background: '#15803d', color: '#fff', borderColor: '#15803d' }
                    : p._dirty ? { background: CORES.marca, color: '#fff', borderColor: CORES.marca }
                      : { color: CORES.fraco };
                  return <button onClick={() => salvar(p)} disabled={sv || (!p._dirty && !p._flash)} title={p._dirty ? 'Salvar alterações' : 'Sem alterações'} style={{ ...UI.btn, padding: '5px 11px', fontSize: 12, whiteSpace: 'nowrap', ...estilo }}>{sv ? '⏳' : p._flash ? '✓ Salvo!' : p._dirty ? '✓ Salvar' : 'Salvo'}</button>;
                })()}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                <Fld lbl="Loja base"><select style={selInp} value={p.loja_base_id || ''} disabled={p.volante} onChange={e => upd(p.colaborador_id, 'loja_base_id', e.target.value)}><option value="">—</option>{lojas.map(l => <option key={l.loja_id} value={l.loja_id}>{l.apelido || l.nome}</option>)}</select></Fld>
                <Fld lbl="Função escala"><select style={selInp} value={p.funcao_escala || ''} onChange={e => { const v = e.target.value; upd(p.colaborador_id, 'funcao_escala', v); if (v === 'Estágio' && !p.estagiario) upd(p.colaborador_id, 'estagiario', true); }}><option value="">—</option>{opc.funcoes.map(f => <option key={f} value={f}>{f}</option>)}<option value="Estágio">🎓 Estágio</option></select></Fld>
                <Fld lbl="Turma (faixa de horário)">
                  {(() => {
                    const ts = (p.volante ? [] : (turmasPorLoja[p.loja_base_id] || []));
                    return <select style={selInp} value={p.turma_id || ''} disabled={p.volante || !ts.length}
                      title={p.volante ? 'Volante não tem turma fixa' : (!ts.length ? 'Cadastre turmas desta loja na aba Turmas' : 'Faixa de horário da loja')}
                      onChange={e => upd(p.colaborador_id, 'turma_id', e.target.value === '' ? null : Number(e.target.value))}>
                      <option value="">{p.volante ? '— (volante)' : (ts.length ? '— sem turma' : '— (cadastre turmas)')}</option>
                      {ts.map(t => <option key={t.id} value={t.id}>{t.nome} ({t.inicio}-{t.fim})</option>)}
                    </select>;
                  })()}
                </Fld>
                <Fld lbl="Horas/semana"><input type="number" step="0.5" style={selInp} title="Horas por SEMANA (a jornada/dia sai disso ÷ dias do regime). Vazio = usa o global." value={p.carga_semanal_horas == null ? '' : p.carga_semanal_horas} placeholder={`global (${cargaGlobal}h)`} onChange={e => upd(p.colaborador_id, 'carga_semanal_horas', e.target.value === '' ? null : Number(e.target.value))} /></Fld>
              </div>

              <Fld lbl="Horário da semana">
                <input style={selInp} value={p.horario_semana || ''} placeholder="07:00-13:00 / 17-22" onChange={e => upd(p.colaborador_id, 'horario_semana', e.target.value)} />
              </Fld>
              {alvo != null && <div style={{ fontSize: 10.5, marginTop: 3, color: j == null ? CORES.suave : (ok ? '#15803d' : '#b45309') }}>alvo {hhmm(alvo)}/dia{j != null ? ` · tem ${hhmm(j)} ${ok ? '✓' : '⚠️'}` : ''}</div>}
              {(p.volante || p.estagiario) && <div style={{ marginTop: 8 }}><Fld lbl="Disponibilidade (p/ cobrir)">
                <input style={{ ...selInp, background: '#fffbeb' }} value={p.disponibilidade || ''} placeholder="disponível: 07-12 / 14-19" title="Janela(s) em que pode COBRIR. O gerador usa p/ escolher substituto compatível." onChange={e => upd(p.colaborador_id, 'disponibilidade', e.target.value)} />
              </Fld></div>}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, borderTop: `1px solid ${CORES.borda}`, paddingTop: 10 }}>
                <Pill on={!!p.volante} onClick={() => upd(p.colaborador_id, 'volante', !p.volante)} title="Volante: sem loja base fixa">Volante</Pill>
                <Pill on={!!p.estagiario} onClick={() => upd(p.colaborador_id, 'estagiario', !p.estagiario)} title="Estagiário: 6x1, carga própria, pode domingo, fora da necessidade CLT">Estagiário</Pill>
                {p.estagiario && <Pill on={!!p.cobre_efetivo} onClick={() => upd(p.colaborador_id, 'cobre_efetivo', !p.cobre_efetivo)} title="Estagiário volante: experiente, pode assumir a vaga de um efetivo (conta na necessidade, na função escolhida acima)">Estag. volante</Pill>}
                <Pill on={!!p.pode_domingo} onClick={() => upd(p.colaborador_id, 'pode_domingo', !p.pode_domingo)} title="Pode ser escalado no domingo sem as travas de domingo">Pode dom.</Pill>
                <Pill on={!!p.fecha_noite} onClick={() => upd(p.colaborador_id, 'fecha_noite', !p.fecha_noite)} title="Fecha a loja à noite">Fecha noite</Pill>
                <Pill on={!!p.domingo_quinzenal} onClick={() => upd(p.colaborador_id, 'domingo_quinzenal', !p.domingo_quinzenal)} title="Domingo sim, domingo não">Dom. quinzenal</Pill>
                <Pill on={!!p.tambem_caixa} onClick={() => upd(p.colaborador_id, 'tambem_caixa', !p.tambem_caixa)} title="Também opera o caixa">Faz caixa</Pill>
                <Pill on={!!p.tambem_online} onClick={() => upd(p.colaborador_id, 'tambem_online', !p.tambem_online)} title="Também cobre o Online nos dias sem perfumaria (ex.: domingo)">Faz online</Pill>
                <Pill on={!!p.moto_taxi} onClick={() => upd(p.colaborador_id, 'moto_taxi', !p.moto_taxi)} title="É o moto-táxi: sai do rodízio da escala e cobre as entregas (aparece 🏍️ Moto-táxi no dia do entregador)">🏍️ Moto-táxi</Pill>
                {p.ativo === false
                  ? <Pill on onClick={() => restaurar(p)} title="Trazer de volta p/ a escala">↩ Restaurar</Pill>
                  : <Pill on={false} onClick={() => excluir(p)} title="Excluir da escala">✕ Excluir</Pill>}
              </div>
            </div>
          );
        })}
      </div>}
    </div>
  );
}

// TIMELINE visual do dia (Joe 2026-12-12): horário de funcionamento da loja + turnos como fatias
// coloridas com o nº de pessoas, 1 barra por dia da semana. "Buraco" claro = faixa sem turno cobrindo.
function TurnosTimeline({ loja, turmas }) {
  if (!loja || !loja.config) return null;
  const cfg = loja.config;
  const toMin = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  const fmt = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const totalMin = t => Object.values(t.min_func || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  const abertos = [0, 1, 2, 3, 4, 5, 6].filter(d => cfg.abre && cfg.abre[d]);
  const aberturas = abertos.map(d => toMin(cfg.abertura[d])).filter(x => x != null);
  const fechamentos = abertos.map(d => toMin(cfg.fechamento[d])).filter(x => x != null);
  const faixasDe = t => (t.faixas && t.faixas.length) ? t.faixas : [{ inicio: t.inicio, fim: t.fim }];
  const allFx = turmas.flatMap(faixasDe);
  const tMin = allFx.map(f => toMin(f.inicio)).filter(x => x != null);
  const tMax = allFx.map(f => toMin(f.fim)).filter(x => x != null);
  if (!aberturas.length && !tMin.length) return null;
  let a = Math.min(...aberturas, ...tMin); let b = Math.max(...fechamentos, ...tMax);
  if (!isFinite(a) || !isFinite(b) || b <= a) { a = 6 * 60; b = 22 * 60; }
  a = Math.floor(a / 60) * 60; b = Math.ceil(b / 60) * 60; const span = b - a || 1;
  const pct = m => Math.max(0, Math.min(100, ((m - a) / span) * 100));
  const ticks = []; for (let h = a; h <= b; h += 120) ticks.push(h);
  return (
    <div style={{ ...UI.card, marginBottom: 12, background: '#fbfdfc' }}>
      <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 2 }}>🕐 {loja.apelido || loja.nome} — horário de funcionamento e turnos</div>
      <div style={{ fontSize: 11, color: CORES.suave, marginBottom: 10 }}>A barra azul-clara é o horário que a loja abre; os blocos coloridos são os turnos (o número é quantas pessoas no turno). <b>Buraco claro dentro do azul = faixa do dia sem turno cobrindo.</b></div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
        {turmas.map((t, i) => <span key={t.id || i} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}><span style={{ width: 11, height: 11, borderRadius: 3, background: LOJA_CORES[i % LOJA_CORES.length], opacity: t.opcional ? .5 : 1 }} />{t.nome || 'turno'} <span style={{ color: CORES.suave }}>{faixasDe(t).map(f => `${f.inicio}–${f.fim}`).join(' + ')} · <b>{totalMin(t)}</b>{t.oficial ? ' · 🔒 oficial' : (t.opcional ? ' · opc.' : '')}</span></span>)}
        {!turmas.length && <span style={{ fontSize: 11, color: CORES.suave }}>Sem turnos ainda — crie abaixo e eles aparecem aqui.</span>}
      </div>
      <div style={{ position: 'relative', height: 13, marginLeft: 42 }}>
        {ticks.map(h => <span key={h} style={{ position: 'absolute', left: pct(h) + '%', transform: 'translateX(-50%)', fontSize: 9, color: CORES.fraco }}>{fmt(h)}</span>)}
      </div>
      {[0, 1, 2, 3, 4, 5, 6].map(d => {
        const abre = cfg.abre && cfg.abre[d]; const oa = toMin(cfg.abertura[d]); const of = toMin(cfg.fechamento[d]);
        return (
          <div key={d} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
            <span style={{ width: 36, fontSize: 11, fontWeight: 700, color: abre ? CORES.texto : CORES.fraco }}>{SEM[d]}</span>
            <div style={{ position: 'relative', flex: 1, height: 20, background: '#eef2f6', borderRadius: 4, overflow: 'hidden' }}>
              {abre && oa != null && of != null && <div title={`Aberta ${fmt(oa)}–${fmt(of)}`} style={{ position: 'absolute', left: pct(oa) + '%', width: (pct(of) - pct(oa)) + '%', top: 0, bottom: 0, background: '#dbeafe' }} />}
              {abre && turmas.map((t, i) => { if (!(t.dias && t.dias[d])) return null; const cor = LOJA_CORES[i % LOJA_CORES.length]; return faixasDe(t).map((f, fi) => { const ti = toMin(f.inicio), tf = toMin(f.fim); if (ti == null || tf == null) return null; return (
                <div key={(t.id || i) + '-' + fi} title={`${t.nome}: ${f.inicio}–${f.fim} · ${totalMin(t)} pessoa(s)${t.opcional ? ' · opcional (extra)' : ''}`} style={{ position: 'absolute', left: pct(ti) + '%', width: Math.max(1.5, pct(tf) - pct(ti)) + '%', top: 2, bottom: 2, background: cor + (t.opcional ? '55' : 'dd'), border: t.opcional ? `1px dashed ${cor}` : 'none', borderRadius: 3, color: t.opcional ? cor : '#fff', fontSize: 9.5, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{totalMin(t) || ''}</div>
              ); }); })}
              {!abre && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9.5, color: CORES.fraco }}>fechada</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CadTurmas({ API, cidade, opc }) {
  const [lojas, setLojas] = useState([]);
  const [lojaSel, setLojaSel] = useState('');
  const [turmas, setTurmas] = useState([]);
  const [sug, setSug] = useState({ disponivel: false, produtividade: 22, mapa: {} });
  const [buscandoSug, setBuscandoSug] = useState(false);
  const [plan, setPlan] = useState(null); // prévia da planilha padrão { total, lojas, plano, busy }

  const abrirPlan = () => { setPlan({ busy: true }); API.get('/escala-trabalho/turmas-padrao/preview', { params: { cidade } }).then(r => setPlan({ ...r.data, busy: false })).catch(e => { alert(e.response?.data?.erro || 'Erro'); setPlan(null); }); };
  const aplicarPlan = () => { if (!window.confirm('Isto APAGA as turmas atuais das lojas da planilha e recria pelo padrão. Continuar?')) return; setPlan(p => ({ ...p, busy: true })); API.post('/escala-trabalho/turmas-padrao/aplicar', { cidade }).then(r => { alert('✅ ' + r.data.criadas + ' turma(s) aplicada(s) em ' + r.data.lojas + ' loja(s). Ajuste as quantidades e marque 🔒 Oficial nas cruciais.'); setPlan(null); carregarTurmas(lojaSel); }).catch(e => { alert(e.response?.data?.erro || 'Erro'); setPlan(p => ({ ...p, busy: false })); }); };

  const carregarLojas = useCallback(() => {
    API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => {
      const ls = r.data.lojas || []; setLojas(ls);
      setLojaSel(s => s || (ls[0] && ls[0].loja_id) || '');
    }).catch(() => {});
  }, [API, cidade]);
  useEffect(() => { carregarLojas(); }, [carregarLojas]);

  const carregarTurmas = useCallback((loja) => {
    if (!loja) { setTurmas([]); return; }
    API.get('/escala-trabalho/turmas', { params: { loja } }).then(r => setTurmas(r.data.turmas || [])).catch(() => {});
    setBuscandoSug(true);
    API.get('/escala-trabalho/turmas-sugestao', { params: { loja } }).then(r => {
      const mapa = {}; (r.data.turmas || []).forEach(t => { mapa[t.id] = t; });
      setSug({ disponivel: r.data.disponivel, produtividade: r.data.produtividade, mapa });
    }).catch(() => setSug({ disponivel: false, produtividade: 22, mapa: {} })).finally(() => setBuscandoSug(false));
  }, [API]);
  useEffect(() => { carregarTurmas(lojaSel); }, [lojaSel, carregarTurmas]);

  const updT = (idx, k, v) => setTurmas(ts => ts.map((t, i) => i === idx ? { ...t, [k]: v, _dirty: true } : t));
  const updMin = (idx, func, v) => setTurmas(ts => ts.map((t, i) => i === idx ? { ...t, min_func: { ...t.min_func, [func]: v }, _dirty: true } : t));
  const toggleDia = (idx, d) => setTurmas(ts => ts.map((t, i) => { if (i !== idx) return t; const dias = t.dias.slice(); dias[d] = dias[d] ? 0 : 1; return { ...t, dias, _dirty: true }; }));
  const updFaixa = (idx, fi, k, v) => setTurmas(ts => ts.map((t, i) => i === idx ? { ...t, faixas: (t.faixas || []).map((f, j) => j === fi ? { ...f, [k]: v } : f), _dirty: true } : t));
  const addFaixa = (idx) => setTurmas(ts => ts.map((t, i) => { if (i !== idx) return t; const fx = (t.faixas || []).slice(); if (fx.length >= 4) return t; const last = fx[fx.length - 1] || { inicio: '13:00', fim: '17:00' }; fx.push({ inicio: last.fim, fim: last.fim }); return { ...t, faixas: fx, _dirty: true }; }));
  const delFaixa = (idx, fi) => setTurmas(ts => ts.map((t, i) => { if (i !== idx) return t; const fx = (t.faixas || []).filter((_, j) => j !== fi); return { ...t, faixas: fx.length ? fx : [{ inicio: '07:00', fim: '13:00' }], _dirty: true }; }));
  const setNivel = (idx, nivel) => setTurmas(ts => ts.map((t, i) => i === idx ? { ...t, oficial: nivel === 'oficial', opcional: nivel === 'opcional', _dirty: true } : t));
  const nova = () => setTurmas(ts => [...ts, { nome: '', faixas: [{ inicio: '07:00', fim: '13:00' }], oficial: false, opcional: false, dias: [1, 1, 1, 1, 1, 1, 0], min_func: {}, _novo: true, _dirty: true }]);
  // NÃO recarrega a lista (senão apaga o que foi digitado nos OUTROS cards) — só limpa o pendente deste. [[dev]]
  const salvar = (t, idx) => { const { _dirty, _novo, ...rest } = t; API.post('/escala-trabalho/turmas', { ...rest, loja_id: lojaSel }).then(r => setTurmas(ts => ts.map((x, i) => i === idx ? { ...x, _dirty: false, _novo: false, id: x.id || (r.data && r.data.id) } : x))).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const salvarTudo = () => { turmas.forEach((t, idx) => { if (t._dirty) salvar(t, idx); }); };
  const excluir = (t, idx) => { if (t._novo) { setTurmas(ts => ts.filter((_, i) => i !== idx)); return; } if (!window.confirm('Excluir a turma "' + t.nome + '"?')) return; API.delete('/escala-trabalho/turmas/' + t.id).then(() => setTurmas(ts => ts.filter((_, i) => i !== idx))).catch(() => {}); };

  const totalMin = (t) => Object.entries(t.min_func || {}).reduce((a, [k, b]) => a + (k === 'Estágio' ? 0 : (Number(b) || 0)), 0); // estágio é mão-extra, não entra no total operacional
  const selInp = { ...UI.inp, padding: '5px 7px', fontSize: 12 };

  return (
    <div style={UI.card}>
      <div style={{ fontSize: 11.5, color: CORES.suave, marginBottom: 10 }}>A loja abre de X a X; as <b>turmas</b> cobrem faixas desse horário e os <b>volantes</b> cobrem quem falta. Defina o mínimo <b>por função</b> em cada turma — ex.: cobrir 1 caixa o dia todo = 1 caixa em cada turma (3 turmas = 3 pessoas/estagiários se revezando). O <b>ERP sugere</b> o total pela curva de movimento ÷ produtividade (ajuste a produtividade na aba Regras).</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
        <label style={UI.fld}>Loja
          <select style={{ ...UI.inp, minWidth: 200 }} value={lojaSel} onChange={e => setLojaSel(e.target.value)}>
            {lojas.map(l => <option key={l.loja_id} value={l.loja_id}>{l.apelido || l.nome}</option>)}
          </select>
        </label>
        <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={nova}>+ Nova turma</button>
        <button style={{ ...UI.btn }} onClick={abrirPlan} title="Cria as turmas padrão (seg–sex, sábado e domingo) das lojas desta cidade a partir da planilha embutida. Mostra a prévia antes de aplicar.">📥 Aplicar turmas da planilha</button>
        {turmas.some(t => t._dirty) && <button onClick={salvarTudo} style={{ ...UI.btn, background: '#15803d', color: '#fff', borderColor: 'transparent' }}>💾 Salvar tudo ({turmas.filter(t => t._dirty).length})</button>}
        <div style={{ fontSize: 11.5, color: CORES.suave, paddingBottom: 7 }}>
          {sug.disponivel ? `Produtividade: ${sug.produtividade} vendas/h por pessoa` : (buscandoSug ? 'Buscando movimento do ERP…' : 'Movimento do ERP indisponível — sugestão desligada')}
        </div>
      </div>

      {plan && <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => !plan.busy && setPlan(null)}>
        <div style={{ background: '#fff', borderRadius: 12, maxWidth: 820, width: '100%', maxHeight: '86vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #eef2f6', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ fontWeight: 800, flex: 1 }}>📥 Turmas padrão da planilha {plan.total != null && <span style={{ fontWeight: 600, color: CORES.suave }}>· {plan.total} turma(s) · {(plan.lojas || []).join(', ')}</span>}</div>
            <button style={{ ...UI.btn, padding: '4px 9px' }} onClick={() => !plan.busy && setPlan(null)}>Fechar</button>
          </div>
          <div style={{ padding: 12, overflowY: 'auto' }}>
            {plan.busy && !plan.plano ? <div style={{ padding: 20, color: CORES.suave }}>Carregando prévia…</div> : (
              <table style={{ ...UI.tabela, fontSize: 11.5 }}>
                <thead><tr><th style={UI.th}>Loja</th><th style={UI.th}>Dia</th><th style={UI.th}>Turma</th><th style={UI.th}>Função</th><th style={{ ...UI.th, textAlign: 'center' }}>Qtd</th><th style={UI.th}>Horário</th></tr></thead>
                <tbody>{(plan.plano || []).map((p, i) => (
                  <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                    <td style={UI.td}>{p.loja}</td>
                    <td style={UI.td}><span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: p.dia === 'Domingo' ? '#fee2e2' : p.dia === 'Sábado' ? '#fef9c3' : '#dcfce7', color: '#334155' }}>{p.dia}</span></td>
                    <td style={{ ...UI.td, fontWeight: 600 }}>{p.nome}</td>
                    <td style={UI.td}>{p.func}</td>
                    <td style={{ ...UI.td, textAlign: 'center', fontWeight: 700 }}>{p.qtd}</td>
                    <td style={{ ...UI.td, color: CORES.suave }}>{p.faixas}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
          <div style={{ padding: '12px 16px', borderTop: '1px solid #eef2f6', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ fontSize: 11, color: CORES.suave, flex: 1 }}>Aplicar <b>apaga</b> as turmas atuais dessas lojas e recria pelo padrão. Entram como <b>normais</b> (min pré-preenchido) — ajuste a quantidade e marque 🔒 Oficial nas cruciais.</div>
            <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} disabled={plan.busy || !plan.total} onClick={aplicarPlan}>{plan.busy ? '⏳ Aplicando…' : '✅ Aplicar turmas'}</button>
          </div>
        </div>
      </div>}

      {turmas.length === 0 && <div style={{ fontSize: 13, color: CORES.suave }}>Nenhuma turma nesta loja. Clique em “+ Nova turma”.</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 12 }}>
        {turmas.map((t, idx) => {
          const s = sug.mapa[t.id]; const tot = totalMin(t);
          const abaixo = s && s.sugerido != null && tot < s.sugerido;
          return (
            <div key={t.id || ('novo' + idx)} style={{ border: `1px solid ${t._dirty ? CORES.marca : CORES.borda}`, borderRadius: 12, padding: 12, background: '#fff' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <input style={{ ...selInp, fontWeight: 700, flex: 1 }} value={t.nome} placeholder="Nome (ex.: Manhã)" onChange={e => updT(idx, 'nome', e.target.value)} />
                <button onClick={() => salvar(t, idx)} style={{ ...UI.btn, padding: '5px 10px', fontSize: 12, ...(t._dirty ? { background: CORES.marca, color: '#fff', borderColor: CORES.marca } : { color: CORES.fraco }) }}>{t._dirty ? '✓ Salvar' : 'Salvo'}</button>
                <button onClick={() => excluir(t, idx)} title="Excluir turma" style={{ ...UI.btn, padding: '5px 8px', fontSize: 12, color: '#b91c1c' }}>🗑</button>
              </div>
              <div style={{ fontSize: 10.5, color: CORES.suave, fontWeight: 700, marginBottom: 3 }}>Faixas de horário <span style={{ fontWeight: 400 }}>(até 4 — ex.: manhã + tarde com intervalo)</span></div>
              {(t.faixas || []).map((f, fi) => (
                <div key={fi} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 5 }}>
                  <input type="time" style={{ ...selInp, width: 95 }} value={f.inicio} onChange={e => updFaixa(idx, fi, 'inicio', e.target.value)} />
                  <span style={{ color: CORES.fraco, fontSize: 11 }}>às</span>
                  <input type="time" style={{ ...selInp, width: 95 }} value={f.fim} onChange={e => updFaixa(idx, fi, 'fim', e.target.value)} />
                  {(t.faixas || []).length > 1 && <button onClick={() => delFaixa(idx, fi)} title="Remover faixa" style={{ ...UI.btn, padding: '3px 8px', fontSize: 13, color: '#b91c1c' }}>×</button>}
                </div>
              ))}
              {(t.faixas || []).length < 4 && <button onClick={() => addFaixa(idx)} style={{ ...UI.btn, padding: '3px 9px', fontSize: 11, marginBottom: 8 }}>+ faixa de horário</button>}
              <div style={{ fontSize: 10.5, color: CORES.suave, fontWeight: 700, margin: '2px 0 4px' }}>Tipo da turma</div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 3 }}>
                {[['oficial', '🔒 Oficial'], ['normal', 'Normal'], ['opcional', '➕ Opcional']].map(([kk, lbl]) => {
                  const atual = t.oficial ? 'oficial' : (t.opcional ? 'opcional' : 'normal');
                  return <button key={kk} onClick={() => setNivel(idx, kk)} style={{ flex: 1, border: `1px solid ${atual === kk ? CORES.marca : CORES.bordaInp}`, background: atual === kk ? CORES.marca : '#fff', color: atual === kk ? '#fff' : CORES.suave, borderRadius: 7, padding: '4px 6px', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{lbl}</button>;
                })}
              </div>
              <div style={{ fontSize: 10, color: CORES.fraco, marginBottom: 8 }}>{t.oficial ? 'Crucial — o sistema GARANTE o mínimo nessa faixa.' : (t.opcional ? 'Extra — não obriga; só preenche se sobrar gente.' : 'Normal — conta no alerta de turno descoberto.')}</div>
              <div style={{ fontSize: 10.5, color: CORES.suave, fontWeight: 700, marginBottom: 3 }}>Dias</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
                {SEM.map((d, di) => <Pill key={d} on={!!t.dias[di]} onClick={() => toggleDia(idx, di)}>{d}</Pill>)}
              </div>
              <div style={{ fontSize: 10.5, color: CORES.suave, fontWeight: 700, marginBottom: 4 }}>Mínimo por função</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px,1fr))', gap: 6 }}>
                {opc.funcoes.map(f => (
                  <label key={f} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: CORES.suave }}>
                    <span style={{ flex: 1 }}>{f}</span>
                    <input type="number" min="0" style={{ ...selInp, width: 46, padding: '3px 5px' }} value={t.min_func && t.min_func[f] != null ? t.min_func[f] : ''} placeholder="0" onChange={e => updMin(idx, f, e.target.value === '' ? 0 : Number(e.target.value))} />
                  </label>
                ))}
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#7c3aed' }} title="Estagiário é mão-extra: não cobre a necessidade operacional. Este número é o alvo de estagiários do turno — se faltar, o sistema só AVISA (alerta leve), não trava a escala.">
                  <span style={{ flex: 1 }}>🎓 Estágio</span>
                  <input type="number" min="0" style={{ ...selInp, width: 46, padding: '3px 5px', borderColor: '#ddd6fe' }} value={t.min_func && t.min_func['Estágio'] != null ? t.min_func['Estágio'] : ''} placeholder="0" onChange={e => updMin(idx, 'Estágio', e.target.value === '' ? 0 : Number(e.target.value))} />
                </label>
              </div>
              <div style={{ fontSize: 10, color: '#7c3aed', marginTop: 4 }}>🎓 Estágio = mão-extra: só avisa se faltar (não trava, não entra no "turno descoberto").</div>
              <div style={{ marginTop: 10, borderTop: `1px solid ${CORES.borda}`, paddingTop: 8, fontSize: 11.5 }}>
                <span style={{ color: CORES.suave }}>Cadastrado: <b style={{ color: CORES.texto }}>{tot}</b> pessoa(s)</span>
                {s && s.sugerido != null && <span style={{ marginLeft: 10, color: abaixo ? '#b45309' : '#15803d' }}>ERP sugere <b>{s.sugerido}</b> (pico {s.pico} v/h){abaixo ? ' ⚠️' : ' ✓'}</span>}
                {s && s.sugerido != null && <button onClick={() => updMin(idx, 'Balcão', Math.max(0, s.sugerido - (tot - (Number(t.min_func && t.min_func['Balcão']) || 0))))} style={{ ...UI.btn, padding: '2px 8px', fontSize: 11, marginLeft: 8 }} title="Preenche o Balcão para bater o total sugerido">usar sugestão</button>}
              </div>
            </div>
          );
        })}
      </div>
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

function CadMotoTaxi({ API, cidade }) {
  const [lista, setLista] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [novo, setNovo] = useState({ nome: '', loja_id: '', telefone: '' });
  const carregar = useCallback(() => {
    API.get('/escala-trabalho/moto-taxi', { params: { cidade } }).then(r => setLista(r.data.motoTaxi || [])).catch(() => {});
    API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => setLojas(r.data.lojas || [])).catch(() => {});
  }, [API, cidade]);
  useEffect(() => { carregar(); }, [carregar]);
  const apLoja = {}; lojas.forEach(l => { apLoja[l.loja_id] = l.apelido || l.nome; });
  const add = () => { if (!novo.nome.trim()) return; API.post('/escala-trabalho/moto-taxi', { ...novo, cidade }).then(() => { setNovo({ nome: '', loja_id: '', telefone: '' }); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro')); };
  const toggle = (m) => API.post('/escala-trabalho/moto-taxi', { ...m, ativo: !m.ativo }).then(carregar).catch(() => {});
  const del = (id) => { if (!window.confirm('Excluir este moto-táxi?')) return; API.delete(`/escala-trabalho/moto-taxi/${id}`).then(carregar).catch(() => {}); };
  return (
    <div style={UI.card}>
      <div style={{ fontSize: 12, color: CORES.suave, marginBottom: 10 }}>🏍️ Cadastre o moto-táxi que cobre a rota quando o <b>entregador folga</b> (serviço externo, não é do ERP). Na escala, a folga do entregador mostra <b>“🏍️ Moto-táxi Fulano”</b> pra equipe saber quem está entregando. Loja em branco = atende a cidade toda.</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
        <label style={UI.fld}>Nome<input style={UI.inp} value={novo.nome} placeholder="Ex.: João moto-táxi" onChange={e => setNovo({ ...novo, nome: e.target.value })} /></label>
        <label style={UI.fld}>Loja (opcional)<select style={UI.inp} value={novo.loja_id} onChange={e => setNovo({ ...novo, loja_id: e.target.value })}><option value="">Cidade toda</option>{lojas.map(l => <option key={l.loja_id} value={l.loja_id}>{l.apelido || l.nome}</option>)}</select></label>
        <label style={UI.fld}>Telefone (opcional)<input style={UI.inp} value={novo.telefone} placeholder="(00) 00000-0000" onChange={e => setNovo({ ...novo, telefone: e.target.value })} /></label>
        <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={add}>Adicionar</button>
      </div>
      <table style={UI.tabela}><thead><tr><th style={UI.th}>Nome</th><th style={UI.th}>Loja</th><th style={UI.th}>Telefone</th><th style={UI.th}>Ativo</th><th style={UI.th}></th></tr></thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={5} style={{ ...UI.td, color: CORES.suave, padding: 12 }}>Nenhum moto-táxi cadastrado nesta cidade.</td></tr>}
          {lista.map(m => <tr key={m.id} style={{ opacity: m.ativo ? 1 : .5 }}>
            <td style={{ ...UI.td, fontWeight: 600 }}>{m.nome}</td>
            <td style={UI.td}>{m.loja_id ? (apLoja[m.loja_id] || m.loja_id) : <span style={{ color: CORES.fraco }}>Cidade toda</span>}</td>
            <td style={UI.td}>{m.telefone || '—'}</td>
            <td style={UI.td}><button style={{ ...UI.btn, padding: '3px 8px', ...(m.ativo ? { background: '#15803d', color: '#fff', borderColor: '#15803d' } : { color: CORES.fraco }) }} onClick={() => toggle(m)}>{m.ativo ? 'Ativo' : 'Inativo'}</button></td>
            <td style={UI.td}><button style={{ ...UI.btn, color: CORES.alerta, padding: '3px 8px' }} onClick={() => del(m.id)}>Excluir</button></td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
}

function CadFeriados({ API, cidade, ano }) {
  const [fer, setFer] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [novo, setNovo] = useState({ data: '', nome: '', tipo: 'permitido', abrem: [] });
  const carregar = useCallback(() => {
    API.get('/escala-trabalho/feriados', { params: { ano } }).then(r => setFer(r.data.feriados || [])).catch(() => {});
    API.get('/escala-trabalho/lojas', { params: { cidade } }).then(r => setLojas(r.data.lojas || [])).catch(() => {});
  }, [API, cidade, ano]);
  useEffect(() => { carregar(); }, [carregar]);
  const toggleAbre = (id) => setNovo(n => ({ ...n, abrem: n.abrem.includes(id) ? n.abrem.filter(x => x !== id) : [...n.abrem, id] }));
  const add = () => {
    if (!novo.data) return;
    // Quem abre = plantão (entra no rodízio de quem trabalhou no último domingo); os demais = fechada.
    // Se não escolher loja, deixa o backend aplicar o padrão do tipo.
    const body = { data: novo.data, nome: novo.nome, tipo: novo.tipo };
    if (novo.abrem.length) body.lojas = lojas.map(l => ({ loja_id: l.loja_id, situacao: novo.abrem.includes(l.loja_id) ? 'plantao' : 'fechada' }));
    API.post('/escala-trabalho/feriados', body).then(() => { setNovo({ data: '', nome: '', tipo: 'permitido', abrem: [] }); carregar(); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  };
  const setSit = (f, lojaId, situacao) => { const lojasUp = lojas.map(l => ({ loja_id: l.loja_id, situacao: l.loja_id === lojaId ? situacao : (f.lojas.find(s => s.loja_id === l.loja_id)?.situacao || 'normal') })); API.post('/escala-trabalho/feriados', { ...f, lojas: lojasUp }).then(carregar).catch(() => {}); };
  const del = (id) => API.delete(`/escala-trabalho/feriados/${id}`).then(carregar).catch(() => {});
  return (
    <div style={UI.card}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
        <label style={UI.fld}>Data<input style={UI.inp} type="date" value={novo.data} onChange={e => setNovo({ ...novo, data: e.target.value })} /></label>
        <label style={UI.fld}>Nome<input style={UI.inp} value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} /></label>
        <label style={UI.fld}>Tipo<select style={UI.inp} value={novo.tipo} onChange={e => setNovo({ ...novo, tipo: e.target.value })}><option value="permitido">Permitido (R$110)</option><option value="vedado">Vedado (só plantão, R$130)</option></select></label>
        <div style={{ ...UI.fld }}>Qual loja abre? <span style={{ fontWeight: 400, color: CORES.fraco, fontSize: 10 }}>(plantão · as outras fecham)</span>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
            {lojas.map(l => { const on = novo.abrem.includes(l.loja_id); return (
              <button key={l.loja_id} type="button" onClick={() => toggleAbre(l.loja_id)} style={{ ...UI.btn, padding: '4px 9px', fontSize: 11, ...(on ? { background: CORES.marca, color: '#fff', borderColor: CORES.marca } : { color: CORES.suave }) }}>{on ? '✓ ' : ''}{l.apelido || l.nome}</button>
            ); })}
          </div>
        </div>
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

function RegraNum({ lbl, k, r, set }) {
  return <label style={UI.fld}>{lbl}<input style={{ ...UI.inp, width: 90 }} type="number" value={r[k]} onChange={e => set(k, Number(e.target.value))} /></label>;
}
function SecaoTitulo({ children }) {
  return <div style={{ fontSize: 11, fontWeight: 800, color: CORES.marcaEsc, textTransform: 'uppercase', letterSpacing: .4, margin: '2px 0 8px' }}>{children}</div>;
}
function CadRegras({ API }) {
  const [r, setR] = useState(null);
  useEffect(() => { API.get('/escala-trabalho/regras').then(x => setR(x.data.regras)).catch(() => {}); }, [API]);
  if (!r) return null;
  const set = (k, v) => setR({ ...r, [k]: v });
  const salvar = () => API.put('/escala-trabalho/regras', r).then(x => { setR(x.data.regras); alert('Regras salvas.'); }).catch(e => alert(e.response?.data?.erro || 'Erro'));
  const linha = { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' };
  return (
    <div>
      <div style={UI.card}>
        <SecaoTitulo>Regime e limites</SecaoTitulo>
        <div style={linha}>
          <label style={UI.fld}>Regime<select style={UI.inp} value={r.regime} onChange={e => set('regime', e.target.value)}><option value="5x2">5x2 (2 folgas)</option><option value="6x1">6x1 (1 folga)</option></select></label>
          <RegraNum lbl="Máx. dias seguidos" k="max_dias_seguidos" r={r} set={set} />
          <RegraNum lbl="Máx. domingos seguidos" k="max_domingos_seguidos" r={r} set={set} />
          <RegraNum lbl="Domingos compensáveis/mês" k="domingos_compensaveis_mes" r={r} set={set} />
          <RegraNum lbl="Jornada máx dom/feriado (h)" k="jornada_max_dom_fer" r={r} set={set} />
          <RegraNum lbl="Descanso mínimo (h)" k="descanso_min_horas" r={r} set={set} />
          <label style={{ ...UI.fld, flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={!!r.preferir_domingos_alternados} onChange={e => set('preferir_domingos_alternados', e.target.checked)} />Preferir domingos alternados</label>
        </div>
      </div>
      <div style={UI.card}>
        <SecaoTitulo>Abonos</SecaoTitulo>
        <div style={linha}>
          <RegraNum lbl="Abono domingo (R$)" k="abono_domingo" r={r} set={set} />
          <RegraNum lbl="Abono feriado permitido" k="abono_feriado_permitido" r={r} set={set} />
          <RegraNum lbl="Abono feriado vedado" k="abono_feriado_vedado" r={r} set={set} />
        </div>
      </div>
      <div style={UI.card}>
        <SecaoTitulo>Carga e produtividade</SecaoTitulo>
        <div style={linha}>
          <RegraNum lbl="Carga semanal (h) — 5x2" k="carga_semanal_horas" r={r} set={set} />
          <RegraNum lbl="Intervalo/almoço (h)" k="intervalo_horas" r={r} set={set} />
          <RegraNum lbl="Produtividade (vendas/h por pessoa)" k="vendas_hora_pessoa" r={r} set={set} />
        </div>
        <div style={{ fontSize: 11, color: CORES.suave, marginTop: 6 }}>A produtividade alimenta a sugestão de pessoas por turma na aba Turmas (pico de vendas/h ÷ este número).</div>
      </div>
      <button style={{ ...UI.btn, background: CORES.marca, color: '#fff', borderColor: 'transparent' }} onClick={salvar}>Salvar regras</button>
      <div style={{ fontSize: 11, color: CORES.suave, marginTop: 8 }}>Base: CF art. 7º XIII; CLT arts. 66, 67, 386; Lei 10.101/2000; CCT cl. 7ª/8ª; Portaria MTE 1.316/2026.</div>
    </div>
  );
}

// ───────────────────────── PREVISÃO DE FÉRIAS ─────────────────────────
// LOTAÇÃO DO GRUPO (Joe 2026-12-12): em que loja cada pessoa trabalha em cada dia-da-semana (Seg..Dom).
// Vazio = loja-base. Salva por célula; o gerador usa como "loja do dia". Depois é só Gerar escala.
function Lotacao({ API, cidade }) {
  const [data, setData] = useState(null);
  const [busca, setBusca] = useState('');
  const [salvo, setSalvo] = useState(0);
  const carregar = useCallback(() => { if (!cidade) return; API.get('/escala-trabalho/lotacao', { params: { cidade } }).then(r => setData(r.data)).catch(() => setData(null)); }, [API, cidade]);
  useEffect(() => { carregar(); }, [carregar]);
  if (!cidade) return <div style={UI.card}><div style={{ color: CORES.suave }}>Escolha uma cidade no topo.</div></div>;
  if (!data) return <div style={UI.card}><div style={{ color: CORES.suave }}>Carregando…</div></div>;
  const lojaNome = {}; (data.lojas || []).forEach(l => { lojaNome[l.id] = l.apelido || l.nome; });
  const setDia = (cid, dow, loja) => {
    API.put('/escala-trabalho/lotacao', { colaborador_id: cid, dow, loja_id: loja }).then(() => {
      setSalvo(s => s + 1);
      setData(d => ({ ...d, pessoas: d.pessoas.map(p => { if (p.colaborador_id !== cid) return p; const lo = { ...p.lotacao }; if (loja) lo[dow] = loja; else delete lo[dow]; return { ...p, lotacao: lo }; }) }));
    }).catch(e => alert(e.response?.data?.erro || 'Erro ao salvar'));
  };
  const setSemana = (cid, loja) => {
    API.put('/escala-trabalho/lotacao/semana', { colaborador_id: cid, loja_id: loja }).then(() => {
      setSalvo(s => s + 1);
      setData(d => ({ ...d, pessoas: d.pessoas.map(p => { if (p.colaborador_id !== cid) return p; const lo = {}; if (loja) for (let i = 0; i < 7; i++) lo[i] = loja; return { ...p, lotacao: lo }; }) }));
    }).catch(e => alert(e.response?.data?.erro || 'Erro ao salvar'));
  };
  const pessoas = (data.pessoas || []).filter(p => !busca || p.nome.toLowerCase().includes(busca.toLowerCase()));
  return (
    <div>
      <div style={{ ...UI.card, marginBottom: 12 }}>
        <div style={{ fontSize: 13, color: CORES.suave }}>Diga em que loja cada pessoa trabalha em cada dia. <b>Sem marcação</b>, a pessoa fica na <b>loja-base</b> dela. Depois de mexer, clique em <b>Gerar escala</b> (aba Grade) pra aplicar.</div>
        {salvo > 0 && <div style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700, marginTop: 4 }}>✓ {salvo} alteração(ões) salva(s) — gere a escala pra aplicar.</div>}
      </div>
      <div style={{ ...UI.card, overflowX: 'auto' }}>
        <input style={{ ...UI.inp, marginBottom: 10, maxWidth: 280 }} placeholder="🔎 Buscar pessoa" value={busca} onChange={e => setBusca(e.target.value)} />
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr>
            <th style={{ ...UI.th, textAlign: 'left', minWidth: 160 }}>Pessoa</th>
            {SEM.map((s, i) => <th key={i} style={{ ...UI.th, textAlign: 'center', minWidth: 104 }}>{s}</th>)}
            <th style={{ ...UI.th, textAlign: 'center', minWidth: 130 }}>A semana toda</th>
          </tr></thead>
          <tbody>
            {pessoas.length === 0 && <tr><td colSpan={9} style={{ ...UI.td, color: CORES.suave, padding: 12 }}>Ninguém encontrado nesta cidade.</td></tr>}
            {pessoas.map(p => (
              <tr key={p.colaborador_id} style={{ borderTop: '1px solid #f1f3f5' }}>
                <td style={{ ...UI.td, fontWeight: 600, whiteSpace: 'nowrap' }}>{p.nome}<span style={{ fontSize: 9.5, color: CORES.fraco, marginLeft: 5 }}>{p.funcao}</span><div style={{ fontSize: 9.5, color: CORES.suave }}>🏠 {lojaNome[p.loja_base_id] || '—'}</div></td>
                {SEM.map((s, dow) => { const v = p.lotacao[dow] || ''; const fora = v && v !== p.loja_base_id; return (
                  <td key={dow} style={{ ...UI.td, textAlign: 'center', padding: 3 }}>
                    <select value={v} onChange={e => setDia(p.colaborador_id, dow, e.target.value)} style={{ ...UI.inp, padding: '4px 6px', fontSize: 11.5, width: '100%', background: fora ? '#ecfeff' : '#fff', fontWeight: fora ? 700 : 400 }}>
                      <option value="">🏠 base</option>
                      {(data.lojas || []).map(l => <option key={l.id} value={l.id}>{l.apelido || l.nome}</option>)}
                    </select>
                  </td>
                ); })}
                <td style={{ ...UI.td, textAlign: 'center', padding: 3 }}>
                  <select value="" onChange={e => { const val = e.target.value; if (!val) return; setSemana(p.colaborador_id, val === '__base' ? '' : val); }} style={{ ...UI.inp, padding: '4px 6px', fontSize: 11.5, width: '100%' }}>
                    <option value="">escolher…</option>
                    <option value="__base">🏠 base (limpar)</option>
                    {(data.lojas || []).map(l => <option key={l.id} value={l.id}>{l.apelido || l.nome}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Previsao({ API, cidade, ano }) {
  const [p, setP] = useState(null);
  useEffect(() => { if (cidade) API.get('/escala-trabalho/previsao-ferias', { params: { cidade, ano } }).then(r => setP(r.data)).catch(() => setP(null)); }, [API, cidade, ano]);
  if (!p) return <div style={UI.card}><div style={{ color: CORES.suave }}>Carregando…</div></div>;
  const mesesCriticos = p.meses.filter(m => m.pessoasAMais > 0).length;
  return (
    <div>
      <KpiGrid>
        <Kpi label="👥 Pessoas ativas" valor={p.ativos} sub={`${cidade} · ${ano}`} />
        <Kpi label="📊 Necessidade semanal" valor={p.necessidadeSemanal} sub={`${p.diasPorPessoa} dias/pessoa`} />
        <Kpi label="🧮 Sobra da equipe" valor={`${p.sobraSemana}/sem`} cor={p.sobraSemana >= 0 ? CORES.ok : CORES.alerta} sub={p.sobraSemana >= 0 ? 'folga de gente' : 'já falta gente'} />
        <Kpi label="🏖️ Meses que apertam" valor={mesesCriticos} cor={mesesCriticos ? CORES.alerta : CORES.ok} sub="precisam de reforço" />
      </KpiGrid>
      <div style={UI.card}>
      <table style={UI.tabela}>
        <thead><tr><th style={UI.th}>Mês</th><th style={{ ...UI.th, textAlign: 'right' }}>Dias de férias</th><th style={{ ...UI.th, textAlign: 'right' }}>Pessoas a mais necessárias</th></tr></thead>
        <tbody>{p.meses.map(m => <tr key={m.mes} style={{ background: m.pessoasAMais > 0 ? '#fff7ed' : '#fff' }}>
          <td style={UI.td}>{MESES[m.mes]}</td><td style={{ ...UI.td, textAlign: 'right' }}>{Math.round(m.diasFerias)}</td>
          <td style={{ ...UI.td, textAlign: 'right', fontWeight: 700, color: m.pessoasAMais > 0 ? CORES.alerta : CORES.ok }}>{m.pessoasAMais > 0 ? `+${m.pessoasAMais}` : '0'}</td>
        </tr>)}</tbody>
      </table>
      </div>
    </div>
  );
}

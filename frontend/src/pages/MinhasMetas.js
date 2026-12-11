import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import { ModalAceite } from './Premiacao';

const MESES = ['', 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const brl = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = v => Number(v || 0).toLocaleString('pt-BR');

// Explicações dos indicadores (padrão "Ver explicação" das telas de setor: significa / medido / calculado / de onde vem).
const EXPLICA = {
  identificacao: { significa: 'O percentual das suas vendas em que o cliente foi identificado (CPF/cadastro).', medido: 'Vendas com cliente vinculado ÷ total das suas vendas no mês.', calculado: 'Do ERP: em cada venda sua, verifica se há cliente ligado ao orçamento/venda.', acesso: 'ERP A7 — suas vendas do mês.' },
  vitaminas: { significa: 'Unidades vendidas de produtos do plano de Vitaminas.', medido: 'Soma das unidades (quantidade) das embalagens que estão no plano de remuneração "Vitaminas".', calculado: 'Do ERP: itens de venda cuja embalagem está no plano Vitaminas.', acesso: 'ERP A7 — plano de remuneração Vitaminas.', premia: 'Cada unidade paga um valor que sobe por faixa — veja a escada de vitaminas.' },
  pbm: { significa: 'Sua aderência ao PBM: dos itens elegíveis a algum PBM, quantos você efetivamente passou pelo PBM.', medido: 'Itens passados por PBM ÷ itens elegíveis (embalagem em programa PBM ativo). Não conta PEC (fidelidade).', calculado: 'Do ERP: item de venda com PBM preenchido × embalagens elegíveis a PBM.', acesso: 'ERP A7 — programas PBM e itens de venda.', premia: 'Entra na trava da premiação: precisa chegar à tolerância da meta para liberar 4%/5%.' },
  cadastro: { significa: 'Sua taxa de conversão de sugestões do PDV+ (Trivio): das sugestões exibidas no caixa, quantas viraram venda.', medido: 'Sugestões convertidas ÷ sugestões exibidas.', calculado: 'Da Trivio (painel do PDV+), casando pelo seu nome na loja.', acesso: 'Trivio — PDV+ (Taxa de Conversão).' },
  campanha: { significa: 'Unidades vendidas dos itens dos cadernos de oferta selecionados para a campanha.', medido: 'Soma das unidades dos itens dos cadernos de oferta ativos.', calculado: 'Do ERP: itens com embalagem nos cadernos de oferta selecionados.', acesso: 'ERP A7 — cadernos de oferta.' },
  conduta: { significa: 'Sua conduta no mês: começa em 100 e cai a cada ocorrência lançada pelo supervisor (atraso/horário, tarefa atrasada, etc.).', medido: '100 menos a soma das deduções das ocorrências do mês.', calculado: 'Lançada pelo supervisor na Supervisão › Conduta; já conta no ato. Deixa de contar só se a ocorrência for excluída.', acesso: 'Sistema — módulo de Supervisão.', premia: 'Entra na trava da premiação: precisa chegar à tolerância, senão a premiação fica no piso (3%).' },
};

// api/usuario podem vir por prop (portal do colaborador, por CPF) ou do contexto (app autenticado).
// semAceite esconde o botão de aceite do termo (no portal não há o fluxo de selfie/termo). (Joe 2026-12-10)
export default function MinhasMetas({ embutido = false, api: apiProp, usuario: usuarioProp, semAceite = false }) {
  const ctx = useAuth() || {};
  const API = apiProp || ctx.API;
  const usuario = usuarioProp || ctx.usuario || {};
  const [metas, setMetas] = useState([]);
  const [alvo, setAlvo] = useState(null);
  const [premio, setPremio] = useState(null);
  const [explica, setExplica] = useState(null);   // modal de explicação de indicador
  const [pbmAberto, setPbmAberto] = useState(false); // modal de justificativa do PBM
  const [atualizadoEm, setAtualizadoEm] = useState(null);

  const carregar = useCallback(() => {
    API.get('/metas/minhas').then(r => setMetas(r.data.metas || []));
    API.get('/vendas/meu-premio').then(r => setPremio(r.data)).catch(() => setPremio(null))
      .finally(() => setAtualizadoEm(new Date()));
  }, [API]);
  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 120000);
    const onVis = () => { if (document.visibilityState === 'visible') carregar(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [carregar]);

  return (
    <div style={embutido ? s.wrapEmbutido : s.wrap}>
      {!embutido && <Banner emoji="🎯" titulo="Meus Alvos" cor="verde" sub="Sua premiação ao vivo, o que falta pra subir e onde você ainda pode ganhar mais" />}

      <MinhaPosicao API={API} />

      {/* Gráfico da meta + "quanto vender hoje" — logo no topo (Joe 2026-12-05). */}
      {metas.length === 0 && !(premio && premio.tem && ((premio.meta_oficial && premio.meta_oficial.meta_rs > 0) || premio.meta_rs > 0 || (premio.eh_perfumista && premio.perfumista && premio.perfumista.tem_meta))) && <div style={s.card}><div style={{ fontSize: 12, color: '#999' }}>Você ainda não tem metas lançadas.</div></div>}

      {metas.map(m => {
        const aceita = m.status_aceite === 'aceito';
        return (
          <div key={m.id} style={s.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{m.campanha_nome || 'Meta individual'}</div>
                <div style={{ fontSize: 12, color: '#666' }}>{MESES[m.mes]} de {m.ano} · {m.loja_nome}</div>
              </div>
              {m.eh_premiacao && <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, background: aceita ? '#EAF3DE' : '#FBF6E9', color: aceita ? '#3B6D11' : '#8a6d00' }}>{aceita ? 'termo aceito ✓' : 'premiação'}</span>}
            </div>
            {m.progresso ? (
              <Progresso p={m.progresso} unidade={m.unidade} />
            ) : (
              <div style={{ fontSize: 12, color: '#888', marginTop: 8 }}>Meta lançada — o acompanhamento aparece conforme você vende no mês.</div>
            )}
            {m.eh_premiacao && !aceita && !semAceite && (
              <div style={{ fontSize: 11, color: '#777', marginTop: 10, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                💡 Campanha de premiação — se quiser, registre o aceite do termo (opcional).
                <button style={{ ...s.btn, marginTop: 0, padding: '4px 10px', fontSize: 12 }} onClick={() => setAlvo(m)}>Aceitar termo</button>
              </div>
            )}
          </div>
        );
      })}

      {/* Competições ativas (gamificação) — pódio ao vivo, logo abaixo das metas. */}
      <MinhasCompeticoes API={API} usuario={usuario} />

      {/* Perfumista: a premiação dos grupos dela é o foco. */}
      {premio && premio.tem && premio.eh_perfumista && premio.perfumista && <PremioPerfumista p={premio} />}

      {premio && premio.tem && <PremioPrevisto p={premio} atualizadoEm={atualizadoEm} onExplica={setExplica} />}

      {premio && premio.tem && <EscadaVitaminas e={premio.vitaminas_escada} onExplica={() => setExplica('vitaminas')} />}

      {premio && premio.tem && <DeixandoNaMesa p={premio} onPbm={() => setPbmAberto(true)} />}

      <div style={s.info}>
        💡 Toque em qualquer indicador para ver <strong>como ele é calculado</strong>. A premiação de vendas incide sobre o
        líquido do plano <strong>Premiação</strong>; para subir de nível (4% na meta, 5% na super) <strong>todos os indicadores precisam bater</strong>.
      </div>

      {alvo && <ModalAceite API={API} usuario={usuario} meta={{ ...alvo, nome_campanha: alvo.campanha_nome }} onFechar={() => setAlvo(null)} onAceito={() => { setAlvo(null); carregar(); }} />}
      {explica && <ModalExplica chave={explica} onFechar={() => setExplica(null)} />}
      {pbmAberto && <ModalPbm API={API} mes={premio.mes} ano={premio.ano} onFechar={() => setPbmAberto(false)} />}
    </div>
  );
}

// 🏁 Competições ativas — pódio ao vivo na página do vendedor (Joe 2026-12-05):
// toggle "Minha loja / Geral", destacando "você". Puxa /competicoes/minhas + /:id/ranking.
function MinhasCompeticoes({ API, usuario }) {
  const [comps, setComps] = useState(null);
  useEffect(() => { API.get('/competicoes/minhas').then(r => setComps(r.data.competicoes || [])).catch(() => setComps([])); }, [API]);
  if (!comps || comps.length === 0) return null;
  return (
    <div style={{ ...s.card, borderTop: '3px solid #BA8B2E' }}>
      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 2 }}>🏁 Competições ativas</div>
      <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 8 }}>Pódio ao vivo — veja onde você está e quanto pode ganhar.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {comps.map(c => <CompeticaoCard key={c.id} API={API} usuario={usuario} c={c} />)}
      </div>
    </div>
  );
}
function CompeticaoCard({ API, usuario, c }) {
  const [r, setR] = useState(null);
  const [visao, setVisao] = useState('loja'); // 'loja' | 'geral'
  useEffect(() => { API.get(`/competicoes/${c.id}/ranking`).then(x => setR(x.data)).catch(() => setR(false)); }, [API, c.id]);
  const brlf = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const medalha = p => p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : `${p}º`;
  const ehGer = ['Gerente', 'Subgerente'].includes(usuario.funcao) || usuario.premiacao_gestao === 'gerente';
  const souVend = c.publico === 'vendedor' || c.publico === 'ambos';
  const souGer = (c.publico === 'gerente' || c.publico === 'ambos') && ehGer;
  if (r === false) return <div style={{ border: '1px solid #eee', borderRadius: 10, padding: 10, fontSize: 12, color: '#999' }}>{c.nome}: não foi possível apurar.</div>;
  const valOf = x => (r && r.medida === 'valor') ? brlf(x.rs) : `${Number(x.un).toLocaleString('pt-BR')} un`;
  // monta a lista exibida conforme visão
  let itens = [], titulo = '';
  if (r && !r.erro) {
    if (souGer && !souVend) {
      itens = r.gerente || []; titulo = 'Ranking de lojas';
    } else if (visao === 'geral') {
      itens = r.vendedor_rede || []; titulo = 'Geral (rede)';
    } else {
      const minhaLoja = (r.vendedor_loja || []).find(l => l.loja_id === usuario.loja_id);
      itens = minhaLoja ? minhaLoja.itens : []; titulo = 'Minha loja';
    }
  }
  const euIdx = itens.findIndex(x => (x.colaborador_id && x.colaborador_id === usuario.id) || (x.loja_id && x.loja_id === usuario.loja_id));
  const eu = euIdx >= 0 ? itens[euIdx] : null;
  const Linha = ({ x, destaque }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 7, background: destaque ? '#FFF6DA' : (x.pos <= 3 ? '#FBF7EC' : 'transparent'), fontWeight: destaque ? 700 : 400, opacity: x.qualificou === false ? 0.55 : 1 }}>
      <span style={{ width: 32, fontSize: 14 }}>{medalha(x.pos)}</span>
      <span style={{ flex: 1, fontSize: 12.5 }}>{destaque ? 'Você' : x.nome}{x.loja_nome && x.loja_nome !== x.nome ? <span style={{ color: '#999' }}> · {x.loja_nome}</span> : ''}</span>
      <span style={{ fontSize: 12, color: '#555', width: 100, textAlign: 'right' }}>{valOf(x)}</span>
      <span style={{ fontSize: 12, fontWeight: 700, color: x.premio > 0 ? '#15803d' : '#bbb', width: 80, textAlign: 'right' }}>{x.premio > 0 ? brlf(x.premio) : '—'}</span>
    </div>
  );
  return (
    <div style={{ border: '1px solid #eee', borderRadius: 10, padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <span style={{ fontWeight: 700, fontSize: 13.5 }}>{c.nome}</span>
        {c.vinculo_label && <span style={{ fontSize: 11, color: '#64748b' }}>· {c.vinculo_label}</span>}
        <span style={{ fontSize: 10.5, color: '#94a3b8' }}>· até {(c.periodo_fim || '').slice(0, 10)}</span>
        {souVend && !souGer && (
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
            {[['loja', '🏪 Minha loja'], ['geral', '🌐 Geral']].map(([v, l]) => (
              <button key={v} onClick={() => setVisao(v)} style={{ fontSize: 10.5, fontWeight: 600, padding: '4px 9px', borderRadius: 12, cursor: 'pointer', border: `1px solid ${visao === v ? '#BA8B2E' : '#ddd'}`, background: visao === v ? '#FBF3E0' : '#fff', color: visao === v ? '#9a6f12' : '#888' }}>{l}</button>
            ))}
          </span>
        )}
      </div>
      {!r ? <div style={{ fontSize: 12, color: '#999' }}>apurando…</div>
        : r.erro ? <div style={{ fontSize: 12, color: '#b45309' }}>{r.erro}</div>
          : itens.length === 0 ? <div style={{ fontSize: 12, color: '#999' }}>sem venda no período ainda.</div>
            : (
              <>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748b', marginBottom: 2 }}>{titulo}</div>
                {itens.slice(0, 5).map((x, i) => <Linha key={i} x={x} destaque={i === euIdx} />)}
                {eu && euIdx >= 5 && (<><div style={{ textAlign: 'center', color: '#ccc', fontSize: 11 }}>⋯</div><Linha x={eu} destaque /></>)}
                {!eu && souVend && !souGer && <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 4 }}>Você ainda não pontuou nesta competição.</div>}
                {c.min_para_valer ? <div style={{ fontSize: 10, color: '#b8a062', marginTop: 4 }}>Pra ganhar: vender ≥ {r.medida === 'valor' ? brlf(c.min_para_valer) : Number(c.min_para_valer).toLocaleString('pt-BR') + ' un'}.</div> : null}
              </>
            )}
    </div>
  );
}

// Minha posição no mês — só a própria colocação.
function MinhaPosicao({ API }) {
  const hoje = new Date();
  const [d, setD] = useState(null);
  useEffect(() => { API.get('/certificados/minha-posicao', { params: { mes: hoje.getMonth() + 1, ano: hoje.getFullYear() } }).then(r => setD(r.data)).catch(() => setD(false)); }, [API]);
  if (!d || !d.posicao) return null;
  const pos = d.posicao;
  const cor = pos === 1 ? '#8a6d00' : pos <= 3 ? '#185FA5' : '#3B6D11';
  const frase = pos === 1 ? 'Você lidera o mês! 🥇' : pos <= 3 ? 'Você está no pódio do mês 🏅' : `Faltam ${pos - 3} para o pódio. Bora subir! 🚀`;
  return (
    <div style={{ ...s.card, borderLeft: `4px solid ${cor}`, display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{ fontSize: 34, fontWeight: 800, color: cor, minWidth: 52, textAlign: 'center' }}>{pos}º</div>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700 }}>Sua posição no mês</div>
        <div style={{ fontSize: 12, color: '#555' }}>{frase}</div>
        <div style={{ fontSize: 10, color: '#aaa', marginTop: 2 }}>Entre {d.total} no mês · você vê apenas a sua posição.</div>
      </div>
    </div>
  );
}

// Premiação prevista + escada 3/4/5% + indicadores clicáveis.
function PremioPrevisto({ p, atualizadoEm, onExplica }) {
  const cor = n => (n == null ? '#999' : n >= 95 ? '#3B6D11' : n >= 80 ? '#BA7517' : '#993C1D');
  const metaCor = pct => (pct >= 100 ? '#3B6D11' : pct >= 90 ? '#BA7517' : '#993C1D'); // cor do % da meta
  // Prefere a META OFICIAL (lançada por vendedor em Faturamento › Metas) — mesmo % do Acompanhamento;
  // sem ela (ou ERP fora), cai no pct por rateio da meta da loja.
  // O gráfico é SEMPRE do MÊS e SEMPRE a meta OFICIAL (venda do mês ÷ meta mensal lançada por vendedor) —
  // o MESMO % do Acompanhamento. Nunca o rateio da meta da loja (dava um % diferente, ex. 91% vs 33%). Sem
  // meta oficial no momento (ERP piscando), mostra "…" em vez de um número enganoso. (Joe 2026-12-10)
  const mo = p.meta_oficial || null;
  const mMeta = mo ? mo.meta_rs : p.meta_rs;
  const mPctMeta = mo ? mo.pct_meta : null;
  const mPctSuper = mo ? mo.pct_super : null;
  const mDiaMeta = mo ? mo.meta_dia_rs : null;
  const mDiaSuper = mo ? mo.super_dia_rs : null;
  const mBatida = mo ? mo.meta_mes_batida : false;
  const mTemVenda = mo ? !!mo.tem_venda : false; // sem meta oficial / ERP piscando → % em "…" (não mostra rateio)
  const item = (label, val, sub) => (
    <div style={{ flex: 1, minWidth: 130, background: '#fff', border: '1px solid #eee', borderRadius: 10, padding: '10px 12px' }}>
      <div style={{ fontSize: 11, color: '#666' }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: '#3B6D11' }}>{brl(val)}</div>
      {sub && <div style={{ fontSize: 10, color: '#999' }}>{sub}</div>}
    </div>
  );
  const esc = p.escada_premiacao;
  const perf = p.eh_perfumista;
  return (
    <div style={{ ...s.card, borderLeft: '4px solid #3B6D11' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>💵 Premiação prevista no mês</div>
          <div style={{ fontSize: 11, color: '#999' }}>🔄 Atualiza sozinho conforme você vende{atualizadoEm ? ` · ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#3B6D11' }}>{brl(p.total_previsto)}</div>
          <div style={{ fontSize: 10, color: '#999' }}>total previsto</div>
        </div>
      </div>

      {/* Meta do mês em % + quanto precisa vender HOJE (R$). Nunca mostra o valor já vendido.
          Prefere a META OFICIAL (lançada pela gestão por vendedor) — mesmo % do Acompanhamento. */}
      {mMeta > 0 && (
        <div style={{ background: '#F6FAF4', border: '1px solid #DDEBD6', borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>
          {/* Gráfico: onde você está em relação à META e à SUPER META */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 140 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: 11, color: '#666' }}>Meta do mês</span>
                <span style={{ fontSize: 22, fontWeight: 800, color: metaCor(mPctMeta) }}>{(!mTemVenda || mPctMeta == null) ? '…' : mPctMeta + '%'}</span>
              </div>
              <div style={{ height: 8, background: '#e7efe3', borderRadius: 5, overflow: 'hidden', marginTop: 4 }}>
                <div style={{ height: '100%', width: `${Math.min(100, mPctMeta || 0)}%`, background: metaCor(mPctMeta) }} />
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 140 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: 11, color: '#666' }}>Super meta</span>
                <span style={{ fontSize: 22, fontWeight: 800, color: metaCor(mPctSuper) }}>{(!mTemVenda || mPctSuper == null) ? '…' : mPctSuper + '%'}</span>
              </div>
              <div style={{ height: 8, background: '#e7efe3', borderRadius: 5, overflow: 'hidden', marginTop: 4 }}>
                <div style={{ height: '100%', width: `${Math.min(100, mPctSuper || 0)}%`, background: metaCor(mPctSuper) }} />
              </div>
            </div>
          </div>
          {/* Quanto precisa vender HOJE — META e SUPER META, sempre (vem da meta, não da venda do dia) */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
            {!mBatida && mDiaMeta > 0 && (
              <div style={{ flex: 1, minWidth: 150, background: '#fff', border: '1px solid #DDEBD6', borderRadius: 8, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: '#666' }}>Venda hoje pra bater a <b>meta</b></div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#3B6D11' }}>{brl(mDiaMeta)}<span style={{ fontSize: 11, fontWeight: 500, color: '#999' }}> /dia</span></div>
              </div>
            )}
            {mDiaSuper > 0 && (
              <div style={{ flex: 1, minWidth: 150, background: '#fff', border: '1px solid #EBDCB6', borderRadius: 8, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: '#666' }}>Venda hoje pra bater a <b>super meta</b></div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#BA7517' }}>{brl(mDiaSuper)}<span style={{ fontSize: 11, fontWeight: 500, color: '#999' }}> /dia</span></div>
              </div>
            )}
            {mBatida && !(mDiaSuper > 0) && (
              <div style={{ flex: 1, fontSize: 12.5, color: '#3B6D11', fontWeight: 700, alignSelf: 'center' }}>🏆 Super meta batida! Excelente.</div>
            )}
          </div>
          {!mTemVenda && <div style={{ fontSize: 10.5, color: '#999', marginTop: 6 }}>⏳ Atualizando sua venda do mês — a meta e o quanto vender por dia já estão certos.</div>}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {item('Premiação de vendas', p.premiacao_valor, perf ? `${p.premiacao_pct}% (travado)` : `${p.premiacao_pct}% · meta ${mPctMeta == null ? '—' : mPctMeta + '%'} · super ${mPctSuper == null ? '—' : mPctSuper + '%'}`)}
        {item('Vitaminas', p.vitaminas_valor, `${p.vitaminas_un} un`)}
        {item('Unidades vendidas', p.uv_valor, null)}
      </div>

      {/* Escada 3/4/5% — onde ele está e quanto vale cada nível (não se aplica à perfumista: plano travado) */}
      {!perf && esc && esc.niveis && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Sua escada da premiação de vendas</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {esc.niveis.map(n => {
              const ehSuper = /super/i.test(n.rotulo);           // Super 5% → % da super meta; resto → % da meta
              const pctNivel = ehSuper ? mPctSuper : mPctMeta;
              const alvoLbl = ehSuper ? 'da super meta' : 'da meta';
              return (
              <div key={n.pct} title={n.cond} style={{ flex: 1, minWidth: 120, borderRadius: 10, padding: '9px 11px', border: n.atual ? '2px solid #3B6D11' : '1px solid #eee', background: n.atual ? '#EAF3DE' : '#fff' }}>
                <div style={{ fontSize: 11, color: n.atual ? '#3B6D11' : '#777', fontWeight: n.atual ? 700 : 500 }}>{n.rotulo}{n.atual ? ' • você' : ''}</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: n.atual ? '#3B6D11' : '#444' }}>{brl(n.valor)}</div>
                {pctNivel != null && <div style={{ fontSize: 10.5, fontWeight: 700, color: metaCor(pctNivel), marginTop: 2 }}>{pctNivel}% {alvoLbl}</div>}
              </div>
            ); })}
          </div>
        </div>
      )}

      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Seus indicadores <span style={{ fontWeight: 400, color: p.indicadores_trava_ok === false ? '#993C1D' : '#999' }}>{p.indicadores_trava_ok === false ? '(falta bater um indicador — por isso a premiação está no piso)' : '(todos precisam bater p/ liberar 4% / 5%)'}</span></div>
      {/* Todos os cards na MESMA linha e alinhados: rótulo no topo (altura fixa p/ caber 2 linhas), número e
          "feito/meta" sempre na mesma altura entre os cards — nada solto dentro do grid. (Joe 2026-12-10) */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${p.indicadores.length || 1}, minmax(0,1fr))`, gap: 6, alignItems: 'stretch' }}>
        {p.indicadores.map(i => (
          <button key={i.indicador} onClick={() => onExplica(i.indicador)} title="Toque para ver como é calculado"
            style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', background: '#fff', border: '1px solid #eee', borderRadius: 8, padding: '8px 9px', cursor: 'pointer', minHeight: 74 }}>
            <div style={{ fontSize: 10.5, color: '#444', lineHeight: 1.15, minHeight: 26, display: 'flex', alignItems: 'flex-start', gap: 3 }}>
              <span>{i.label}</span><span style={{ color: '#bbb', flexShrink: 0 }}>ⓘ</span>
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: cor(i.nota), lineHeight: 1.1, margin: '3px 0 2px' }}>{i.nota == null ? '—' : i.nota}</div>
            <div style={{ fontSize: 9, color: '#aaa', marginTop: 'auto' }}>{i.meta != null ? `feito ${num(i.realizado)} / meta ${num(i.meta)}` : 'sem meta definida'}</div>
          </button>
        ))}
      </div>

      {!!(p.conduta_ocorrencias && p.conduta_ocorrencias.length) && (
        <div style={{ marginTop: 10, background: '#fdf6f5', border: '1px solid #f3dcd8', borderRadius: 8, padding: '8px 10px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#993C1D', marginBottom: 4 }}>🧭 Suas ocorrências de conduta neste mês ({p.conduta_ocorrencias.length})</div>
          {p.conduta_ocorrencias.map(o => (
            <div key={o.id} style={{ fontSize: 11.5, color: '#64524f', display: 'flex', justifyContent: 'space-between', gap: 8, padding: '2px 0' }}>
              <span>{o.data.slice(8, 10)}/{o.data.slice(5, 7)} · {o.motivo}{o.obs ? ` — ${o.obs}` : ''}</span>
              <span style={{ fontWeight: 700, color: '#C0392B', whiteSpace: 'nowrap' }}>−{o.deducao}</span>
            </div>
          ))}
          <div style={{ fontSize: 10, color: '#a08984', marginTop: 4 }}>Registradas pelo supervisor. Fale com ele se discordar de alguma.</div>
        </div>
      )}
    </div>
  );
}

// Rótulos dos grupos de venda (iguais aos do cadastro de metas).
const GRUPO_LABEL = { generico: 'Genérico', similar: 'Similar', perfumaria: 'Perfumaria', varejo: 'Varejo', conveniencia: 'Conveniência', propagado: 'Propagado', vitaminas: 'Vitaminas e Suplementos' };

// Perfumista: premiação sobre as vendas DOS GRUPOS dela (1%/1,5%/2%) + escada própria.
function PremioPerfumista({ p }) {
  const pf = p.perfumista;
  const g = pf.escada_grupos;
  const nomes = (pf.grupos || []).map(k => GRUPO_LABEL[k] || k).join(' · ');
  return (
    <div style={{ ...s.card, borderLeft: '4px solid #8E44AD' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>✨ Premiação dos seus grupos (perfumista)</div>
          <div style={{ fontSize: 11, color: '#999' }}>Seu foco: <strong>{nomes || 'defina os grupos na sua meta'}</strong></div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#8E44AD' }}>{brl(pf.premiacao_grupos_valor)}</div>
          <div style={{ fontSize: 10, color: '#999' }}>{pf.premiacao_grupos_pct}% sobre suas vendas nos grupos</div>
        </div>
      </div>

      {!pf.tem_meta && (
        <div style={{ background: '#F6EEFB', border: '1px solid #E4D1F0', borderRadius: 8, padding: '9px 11px', fontSize: 12.5, color: '#6C3483', marginBottom: 10 }}>
          Sua meta dos grupos ainda não foi lançada — assim que a gestão lançar, sua premiação de grupos aparece aqui.
        </div>
      )}

      {pf.tem_meta && (
        <div style={{ display: 'flex', gap: 16, marginBottom: 10 }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 11, color: '#666' }}>Meta dos grupos</span>
              <span style={{ fontSize: 20, fontWeight: 800, color: pf.pct_meta_grupos >= 100 ? '#3B6D11' : pf.pct_meta_grupos >= 90 ? '#BA7517' : '#993C1D' }}>{pf.pct_meta_grupos}%</span>
            </div>
            <div style={{ height: 8, background: '#eee', borderRadius: 5, overflow: 'hidden' }}><div style={{ height: '100%', width: `${Math.min(100, pf.pct_meta_grupos)}%`, background: '#8E44AD' }} /></div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 11, color: '#666' }}>Super meta</span>
              <span style={{ fontSize: 20, fontWeight: 800, color: pf.pct_super_grupos >= 100 ? '#3B6D11' : '#999' }}>{pf.pct_super_grupos}%</span>
            </div>
            <div style={{ height: 8, background: '#eee', borderRadius: 5, overflow: 'hidden' }}><div style={{ height: '100%', width: `${Math.min(100, pf.pct_super_grupos)}%`, background: '#C39BD3' }} /></div>
          </div>
        </div>
      )}

      {/* Perfumista: quanto precisa vender HOJE nos grupos (R$) — nunca o valor já vendido. */}
      {pf.tem_meta && (pf.pct_meta_grupos < 100 ? (
        <div style={{ fontSize: 12.5, color: '#6C3483', marginBottom: 10 }}>Pra bater a <strong>meta dos grupos</strong>, venda hoje <strong style={{ fontSize: 15 }}>{brl(pf.ritmo_dia)}</strong></div>
      ) : pf.ritmo_super_dia > 0 ? (
        <div style={{ fontSize: 12.5, color: '#8E44AD', marginBottom: 10 }}>🎉 Meta batida! Pra chegar na <strong>super meta</strong>, venda hoje <strong style={{ fontSize: 15 }}>{brl(pf.ritmo_super_dia)}</strong></div>
      ) : null)}

      {g && g.niveis && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: g.proximo ? 10 : 0 }}>
          {g.niveis.map(n => (
            <div key={n.pct} title={n.cond} style={{ flex: 1, minWidth: 120, borderRadius: 10, padding: '9px 11px', border: n.atual ? '2px solid #8E44AD' : '1px solid #eee', background: n.atual ? '#F6EEFB' : '#fff' }}>
              <div style={{ fontSize: 11, color: n.atual ? '#8E44AD' : '#777', fontWeight: n.atual ? 700 : 500 }}>{n.rotulo}{n.atual ? ' • você' : ''}</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: n.atual ? '#8E44AD' : '#444' }}>{brl(n.valor)}</div>
            </div>
          ))}
        </div>
      )}

      {g && g.proximo && g.proximo.ganho_extra > 0 && (
        <div style={{ background: '#F6EEFB', border: '1px solid #E4D1F0', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#6C3483' }}>
          Você está em <strong>{pf.premiacao_grupos_pct}%</strong>. Chegando em <strong>{g.proximo.rotulo}</strong> ({g.proximo.cond.toLowerCase()}), sua premiação dos grupos sobe para <strong>{brl(g.proximo.valor)}</strong> — são <strong>+{brl(g.proximo.ganho_extra)}</strong> a mais. 💜
        </div>
      )}

      <div style={{ fontSize: 11, color: '#999', marginTop: 10 }}>
        💡 Como perfumista, seu foco são os seus grupos: a premiação sobre eles escala <strong>{pf.faixas.piso}% → {pf.faixas.meta}% → {pf.faixas.sup}%</strong>. O plano <strong>Premiação</strong> geral fica em <strong>{pf.premiacao_fixa_pct}%</strong> (travado), de propósito, pra manter seu foco nos grupos.
      </div>
    </div>
  );
}

// Escada de vitaminas — faixa atual + quanto falta pra próxima faixa (R$/un sobe).
function EscadaVitaminas({ e, onExplica }) {
  if (!e || !e.faixas || !e.faixas.length) return null;
  return (
    <div style={{ ...s.card, borderLeft: '4px solid #BA7517' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>💊 Escada de vitaminas</div>
        <button onClick={onExplica} style={{ ...s.link }}>como funciona ⓘ</button>
      </div>
      <div style={{ fontSize: 12, color: '#555', marginBottom: 10 }}>
        Você vendeu <strong>{e.unidades} un</strong> no mês{e.atual.valor_un > 0 ? <> — a {e.unidades >= (e.atual.min || 0) ? `R$ ${Number(e.atual.valor_un).toLocaleString('pt-BR')}/un` : ''}, isso já são <strong>{brl(e.atual.total)}</strong></> : ' — ainda sem premiação de vitaminas'}.
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: e.proxima ? 10 : 0 }}>
        {e.faixas.filter(f => f.min > 0).map(f => (
          <div key={f.min} style={{ flex: 1, minWidth: 92, borderRadius: 9, padding: '7px 9px', border: f.atual ? '2px solid #BA7517' : '1px solid #eee', background: f.atual ? '#FBF6E9' : '#fff' }}>
            <div style={{ fontSize: 10, color: '#777' }}>≥ {f.min} un</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: f.atual ? '#BA7517' : '#555' }}>R$ {Number(f.valor_un).toLocaleString('pt-BR')}<span style={{ fontSize: 10, fontWeight: 500 }}>/un</span></div>
          </div>
        ))}
      </div>
      {e.proxima && (
        <div style={{ background: '#FBF6E9', border: '1px solid #EBDCB6', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#8a6d00' }}>
          Faltam <strong>{e.proxima.falta_un} un</strong> pra faixa <strong>≥ {e.proxima.min} un</strong>, onde cada unidade passa a valer <strong>R$ {Number(e.proxima.valor_un).toLocaleString('pt-BR')}</strong> — aí a premiação de vitaminas vira <strong>{brl(e.proxima.total_se_bater)}</strong>. 🚀
        </div>
      )}
    </div>
  );
}

// "Quanto você ainda pode ganhar" — subir de nível (3→4→5%) + PBM que deixou de passar.
function DeixandoNaMesa({ p, onPbm }) {
  const prox = p.escada_premiacao && p.escada_premiacao.proximo;
  const pbm = p.pbm;
  const temPbm = pbm && pbm.deixou > 0;
  if (!prox && !temPbm) return null;
  return (
    <div style={{ ...s.card, borderLeft: '4px solid #185FA5' }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>📈 Onde você ainda pode ganhar mais</div>

      {prox && prox.ganho_extra > 0 && (
        <div style={{ background: '#E6F1FB', border: '1px solid #CFE0F2', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#185FA5', marginBottom: temPbm ? 10 : 0 }}>
          Você está em <strong>{p.premiacao_pct}%</strong>. Chegando em <strong>{prox.rotulo}</strong> ({prox.cond.toLowerCase()}), sua premiação de vendas sobe para <strong>{brl(prox.valor)}</strong> — são <strong>+{brl(prox.ganho_extra)}</strong> a mais. 💪
        </div>
      )}

      {temPbm && (
        <div style={{ background: '#FDF3F0', border: '1px solid #F3D9D0', borderRadius: 8, padding: '10px 12px' }}>
          <div style={{ fontSize: 13, color: '#993C1D', marginBottom: 6 }}>
            <strong>{pbm.deixou}</strong> {pbm.deixou === 1 ? 'item elegível a PBM' : 'itens elegíveis a PBM'} {pbm.deixou === 1 ? 'não passou' : 'não passaram'} pelo PBM este mês
            {pbm.eleg ? <> (aderência {pbm.aderencia}% — {pbm.via}/{pbm.eleg})</> : null}. Isso derruba seu indicador de PBM, um dos que travam sua premiação.
          </div>
          <button onClick={onPbm} style={{ ...s.btn, marginTop: 0, background: '#993C1D' }}>Ver itens e me justificar</button>
        </div>
      )}
    </div>
  );
}

// Modal: itens elegíveis a PBM que o vendedor não passou — justificar item a item.
function ModalPbm({ API, mes, ano, onFechar }) {
  const [d, setD] = useState(null);
  const [salvando, setSalvando] = useState('');
  const carregar = useCallback(() => { API.get('/vendas/meu-pbm', { params: { mes, ano } }).then(r => setD(r.data)).catch(() => setD({ itens: [], motivos: [] })); }, [API, mes, ano]);
  useEffect(() => { carregar(); }, [carregar]);

  const salvar = (it, motivo_id, texto) => {
    setSalvando(it.itemid);
    API.post('/vendas/pbm-justificar', { mes, ano, itemid: it.itemid, vendaid: it.vendaid, embalagemid: it.embalagemid, produto: it.produto, valor: it.valor, motivo_id, texto })
      .then(() => carregar()).finally(() => setSalvando(''));
  };

  return (
    <div onClick={onFechar} style={s.overlay}>
      <div onClick={e => e.stopPropagation()} style={{ ...s.modal, maxWidth: 640 }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: '#1c2a2e' }}>PBM que deixei de passar</div>
        <div style={{ fontSize: 12, color: '#777', marginBottom: 12 }}>
          {d ? <>{d.itens.length} {d.itens.length === 1 ? 'item elegível' : 'itens elegíveis'} que não passaram pelo PBM{d.itens.length ? <> · {d.justificados} já justificado(s)</> : ''}. Diga o motivo de cada um — isso ajuda a gestão a entender e não conta contra você injustamente.</> : 'Carregando…'}
        </div>
        {d && d.itens.length === 0 && <div style={{ fontSize: 13, color: '#3B6D11', padding: '8px 0' }}>✅ Nenhum item elegível ficou sem PBM este mês. Mandou bem!</div>}
        {d && d.itens.map(it => {
          const j = it.justificativa;
          return (
            <div key={it.itemid} style={{ border: '1px solid #eee', borderRadius: 10, padding: '10px 12px', marginBottom: 8, background: j ? '#F4F8EE' : '#fff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{it.produto}</div>
                <div style={{ fontSize: 12, color: '#777', whiteSpace: 'nowrap' }}>{it.data.split('-').reverse().join('/')}</div>
              </div>
              <div style={{ fontSize: 11, color: '#999', marginBottom: 6 }}>{num(it.quantidade)} un · {brl(it.valor)}</div>
              <JustificarItem it={it} motivos={d.motivos} atual={j} salvando={salvando === it.itemid} onSalvar={salvar} />
            </div>
          );
        })}
        <div style={{ textAlign: 'right', marginTop: 6 }}>
          <button onClick={onFechar} style={{ ...s.btn, marginTop: 0 }}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

function JustificarItem({ it, motivos, atual, salvando, onSalvar }) {
  const [motivo, setMotivo] = useState(atual ? atual.motivo_id || '' : '');
  const [texto, setTexto] = useState(atual ? atual.texto || '' : '');
  const mudou = String(motivo || '') !== String((atual && atual.motivo_id) || '') || (texto || '') !== ((atual && atual.texto) || '');
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <select value={motivo} onChange={e => setMotivo(e.target.value)} style={{ ...s.inp, minWidth: 220, flex: 1 }}>
        <option value="">Escolha o motivo…</option>
        {motivos.map(m => <option key={m.id} value={m.id}>{m.rotulo}</option>)}
      </select>
      <input value={texto} onChange={e => setTexto(e.target.value)} placeholder="observação (opcional)" style={{ ...s.inp, minWidth: 160, flex: 1 }} />
      <button disabled={!motivo || !mudou || salvando} onClick={() => onSalvar(it, motivo, texto)}
        style={{ ...s.btn, marginTop: 0, padding: '7px 12px', fontSize: 12, opacity: (!motivo || !mudou || salvando) ? 0.5 : 1, background: '#3B6D11' }}>
        {salvando ? '…' : atual ? 'Atualizar' : 'Salvar'}
      </button>
      {atual && !mudou && <span style={{ fontSize: 11, color: '#3B6D11' }}>✓ justificado</span>}
    </div>
  );
}

// Modal de explicação de um indicador (padrão significa / medido / calculado / de onde vem).
function ModalExplica({ chave, onFechar }) {
  const e = EXPLICA[chave];
  if (!e) return null;
  const Bloco = ({ t, children }) => <div style={{ marginBottom: 10 }}><div style={{ fontSize: 11, fontWeight: 700, color: '#789', textTransform: 'uppercase', letterSpacing: .3, marginBottom: 2 }}>{t}</div><div style={{ fontSize: 13, color: '#223', lineHeight: 1.45 }}>{children}</div></div>;
  const titulos = { identificacao: 'Identificação', vitaminas: 'Vitaminas', pbm: 'PBM', cadastro: 'PDV+ (Conversão)', campanha: 'Campanha (cadernos)' };
  return (
    <div onClick={onFechar} style={s.overlay}>
      <div onClick={ev => ev.stopPropagation()} style={{ ...s.modal, maxWidth: 520 }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: '#1c2a2e' }}>{titulos[chave] || chave}</div>
        <div style={{ fontSize: 12, color: '#999', marginBottom: 10 }}>⚙️ automático do sistema</div>
        <Bloco t="O que significa">{e.significa}</Bloco>
        {e.medido && <Bloco t="Como é medido">{e.medido}</Bloco>}
        {e.calculado && <Bloco t="Como é calculado">{e.calculado}</Bloco>}
        {e.premia && <Bloco t="Como premia">{e.premia}</Bloco>}
        {e.acesso && <Bloco t="De onde vem">{e.acesso}</Bloco>}
        <div style={{ textAlign: 'right', marginTop: 6 }}><button onClick={onFechar} style={{ ...s.btn, marginTop: 0 }}>Fechar</button></div>
      </div>
    </div>
  );
}

// Acompanhamento do colaborador: só % e quanto vender hoje. NUNCA o valor vendido acumulado.
function Progresso({ p, unidade }) {
  const cor = pct => (pct >= 100 ? '#3B6D11' : pct >= 90 ? '#BA7517' : '#993C1D');
  const fmt = v => (unidade ? Number(v || 0).toLocaleString('pt-BR') + ' un' : 'R$ ' + Number(v || 0).toLocaleString('pt-BR'));
  const Barra = ({ pct }) => (
    <div style={{ height: 8, background: '#eee', borderRadius: 5, overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${Math.min(100, pct)}%`, background: cor(pct) }} />
    </div>
  );
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', gap: 16, marginBottom: 8 }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: 11, color: '#666' }}>Meta</span>
            <span style={{ fontSize: 22, fontWeight: 800, color: cor(p.pct_meta) }}>{p.pct_meta}%</span>
          </div>
          <Barra pct={p.pct_meta} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: 11, color: '#666' }}>Super meta</span>
            <span style={{ fontSize: 22, fontWeight: 800, color: cor(p.pct_super) }}>{p.pct_super}%</span>
          </div>
          <Barra pct={p.pct_super} />
        </div>
      </div>
      <div style={{ fontSize: 11, color: '#999', marginBottom: 8 }}>Dia {p.dia_atual} de {p.dias_mes}</div>

      {!p.bateu_meta ? (
        <div style={{ background: '#FDF3F0', border: '1px solid #F3D9D0', borderRadius: 8, padding: '10px 12px' }}>
          <div style={{ fontSize: 12, color: '#993C1D' }}>Para bater a <strong>meta</strong>, você precisa vender hoje</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#993C1D' }}>{fmt(p.precisa_hoje_meta)}</div>
        </div>
      ) : !p.bateu_super ? (
        <div style={{ background: '#FBF6E9', border: '1px solid #EBDCB6', borderRadius: 8, padding: '10px 12px' }}>
          <div style={{ fontSize: 12, color: '#3B6D11' }}>🎉 Meta batida! Para chegar na <strong>super meta</strong>, venda hoje</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#BA7517' }}>{fmt(p.precisa_hoje_super)}</div>
        </div>
      ) : (
        <div style={{ background: '#EAF3DE', border: '1px solid #CFE3B8', borderRadius: 8, padding: '10px 12px', fontSize: 13, fontWeight: 700, color: '#3B6D11' }}>
          🏆 Super meta batida! Excelente trabalho.
        </div>
      )}
    </div>
  );
}

const s = {
  wrap: { padding: '1rem', maxWidth: 820, margin: '0 auto', fontFamily: 'system-ui, sans-serif' },
  wrapEmbutido: { fontFamily: 'system-ui, sans-serif' },
  titulo: { fontSize: 20, fontWeight: 700 }, sub: { fontSize: 12, color: '#666', marginBottom: 14 },
  card: { background: '#fff', border: '1px solid #edf0f4', borderRadius: 14, boxShadow: '0 1px 2px rgba(16,24,40,.05)', padding: '1rem', marginBottom: 10 },
  btn: { fontSize: 13, padding: '8px 14px', background: '#111', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', marginTop: 10 },
  link: { background: 'none', border: 'none', color: '#789', fontSize: 11.5, cursor: 'pointer', padding: 0 },
  inp: { fontSize: 12.5, padding: '7px 9px', border: '1px solid #ddd', borderRadius: 8, outline: 'none' },
  info: { background: '#E6F1FB', borderLeft: '3px solid #185FA5', borderRadius: '0 8px 8px 0', padding: '10px 12px', fontSize: 12, color: '#185FA5', lineHeight: 1.6 },
  overlay: { position: 'fixed', inset: 0, background: 'rgba(16,40,45,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 70, padding: 16 },
  modal: { background: '#fff', borderRadius: 16, padding: 22, width: '100%', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.3)' },
};

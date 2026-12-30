const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../db/connection');
const { auth, exigePerfil } = require('../middleware/auth');
const { gerarTarefa } = require('./tarefas');
const calc = require('../lib/calculosVendas');
const { GRUPOS_VENDA } = require('../lib/gruposVenda');
const vendasErp = require('../lib/vendasErp');
const indicadoresErp = require('../lib/indicadoresErp');
const trivioPdv = require('../lib/trivioPdv');

router.use(auth);
// Cache serve-stale do ERP (Joe 2026-11-14): keyUser=true (chave inclui o usuário) porque GETs usam
// `req.query.loja_id || req.usuario.loja_id` e há rota /meu-*. Abre na hora e só bate o Alpha ~1x/h.
const { cacheMiddleware: _erpCache, invalidarMiddleware: _erpInval, wrapCache: _wrapCache } = require('../lib/erpCache');
// Cache por usuário em quase tudo; MAS a lista de cadernos de oferta é a MESMA pra todos (dado do ERP,
// não do usuário) → fica num cache COMPARTILHADO (wrapCache abaixo), pra o último snapshot servir
// qualquer um na 1ª abertura mesmo com o ERP piscando. (Joe 2026-12-10)
router.use(_erpCache('vendas', { keyUser: true, skip: req => req.path === '/cadernos-oferta' || req.path === '/campanha-cadernos' }));
router.use(_erpInval('vendas'));

const GESTAO = ['Diretor Geral', 'Gestor Geral', 'Supervisor', 'Gerente'];

// Helpers de vendedor (pesos, metas, realizado, fotografia) — compartilhados com painel.js
const {
  pesosVendedor, metaColaboradorInd, realizadoInd, ratiosIndicadores,
  faixasVitaminas, fotoVendedor, ocultarValores, vendedoresDaLoja, metaLojaDoPeriodo,
} = require('../lib/fotoVendedor');

// ─── INDICADORES DA LOJA (AO VIVO DO ERP) ─────────────────────────────────────
// GET /vendas/indicadores-loja?loja_id=&mes=&ano=
// Vitaminas, kits, nº clientes, ticket médio, CMV, representatividade gen/sim e ético.
router.get('/indicadores-loja', async (req, res) => {
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const lojaId = req.query.loja_id || req.usuario.loja_id;
  const ind = await indicadoresErp.indicadoresLojaMes(lojaId, mes, ano);
  res.json({ loja_id: lojaId, mes, ano, indicadores: ind, disponivel: !!ind });
});

// ─── RANKING DA LOJA ──────────────────────────────────────────────────────────
// GET /vendas/ranking?loja_id=&mes=&ano=
router.get('/ranking', async (req, res) => {
  const { empresa_id, funcao_nome } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const lojaId = req.query.loja_id || req.usuario.loja_id;
  await vendasErp.prewarmLoja(lojaId, mes, ano); // vendas ao vivo do ERP
  await indicadoresErp.prewarmIndicadoresVendedores(lojaId, mes, ano); // indicadores por vendedor (ERP)
  await trivioPdv.prewarmPdv(mes, ano); // PDV+ (Taxa de Conversão) da Trivio

  const metaRow = metaLojaDoPeriodo(empresa_id, lojaId, mes, ano);
  const metaLoja = metaRow ? metaRow.valor_meta : 0;

  const vendedores = vendedoresDaLoja(empresa_id, lojaId, mes, ano);
  const somaPesos = vendedores.reduce((a, v) => a + v.peso, 0) || 1;
  const pesos = pesosVendedor(empresa_id);

  let lista = vendedores.map(v => fotoVendedor(empresa_id, lojaId, mes, ano, v, somaPesos, metaLoja, pesos));
  lista.sort((a, b) => b.pct_meta - a.pct_meta);

  const totalVendido = lista.reduce((a, v) => a + v.vendido, 0);
  const loja = {
    meta: metaLoja,
    super_meta: metaRow ? metaRow.valor_super_meta : Math.round(metaLoja * 1.1),
    vendido: totalVendido,
    pct_meta: calc.pct(totalVendido, metaLoja),
    dia_atual: calc.diaCorrente(mes, ano),
    dias_mes: calc.diasNoMes(mes, ano),
    meta_aprovada: metaRow ? metaRow.status_aprovacao === 'aprovado' : false,
    na_meta: lista.filter(v => v.pct_meta >= 90).length,
    abaixo: lista.filter(v => v.pct_meta < 80).length,
    total_vendedores: lista.length,
  };

  // Vendedor não vê valores absolutos
  if (funcao_nome === 'Vendedor') {
    lista = lista.map(ocultarValores);
    delete loja.meta; delete loja.super_meta; delete loja.vendido;
  }

  res.json({ mes, ano, loja, ranking: lista, pesos });
});

// ─── MEU PAINEL (vendedor) ────────────────────────────────────────────────────
// GET /vendas/meu-painel?mes=&ano=
router.get('/meu-painel', async (req, res) => {
  const { empresa_id, id: userId, loja_id } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  await vendasErp.prewarmLoja(loja_id, mes, ano); // vendas ao vivo do ERP
  await indicadoresErp.prewarmIndicadoresVendedores(loja_id, mes, ano); // indicadores por vendedor (ERP)
  await trivioPdv.prewarmPdv(mes, ano); // PDV+ (Taxa de Conversão) da Trivio

  const metaRow = metaLojaDoPeriodo(empresa_id, loja_id, mes, ano);
  const metaLoja = metaRow ? metaRow.valor_meta : 0;
  const vendedores = vendedoresDaLoja(empresa_id, loja_id, mes, ano);
  const somaPesos = vendedores.reduce((a, v) => a + v.peso, 0) || 1;
  const eu = vendedores.find(v => v.colaborador_id === userId);
  if (!eu) return res.status(404).json({ erro: 'Você não é um vendedor com meta neste período.' });

  const foto = fotoVendedor(empresa_id, loja_id, mes, ano, eu, somaPesos, metaLoja, pesosVendedor(empresa_id));

  // Regra: vendedor vê % da meta e super meta, não o valor total
  const painel = {
    nome: foto.nome,
    pct_meta: foto.pct_meta,
    pct_super: foto.pct_super,
    nota_indicadores: foto.nota_indicadores,
    avaliacoes: foto.avaliacoes,
    premiacao_pct: foto.premiacao_pct,
    vitaminas_unidades: foto.vitaminas_unidades,
    premiacao_vitamina_un: foto.premiacao_vitamina_un,
    conquistas: foto.conquistas,
    dia_atual: calc.diaCorrente(mes, ano),
    dias_mes: calc.diasNoMes(mes, ano),
  };
  res.json({ mes, ano, painel });
});

// ─── MINHA PREMIAÇÃO PREVISTA (vendedor) ──────────────────────────────────────
// GET /vendas/meu-premio?mes=&ano= — prévia da premiação do próprio colaborador.
// Premiação de vendas = % (3/4/5) sobre o LÍQUIDO do plano "Premiação" + bônus de
// vitaminas (R$/un) + Unidades Vendidas (R$/un). Mostra também os indicadores.
router.get('/meu-premio', async (req, res) => {
  const { empresa_id, id: userId, loja_id } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  res.json(await montarMeuPremio(empresa_id, userId, loja_id, mes, ano));
});

// Monta a prévia da premiação de um colaborador. Compartilhado por /meu-premio (logado)
// e pelo portal público por CPF. Retorna { tem:false } se a pessoa não é vendedor na loja.
async function montarMeuPremio(empresa_id, userId, loja_id, mes, ano) {
  await vendasErp.prewarmLoja(loja_id, mes, ano);
  await indicadoresErp.prewarmIndicadoresVendedores(loja_id, mes, ano);
  await trivioPdv.prewarmPdv(mes, ano); // PDV+ (Taxa de Conversão) da Trivio

  const metaRow = metaLojaDoPeriodo(empresa_id, loja_id, mes, ano);
  const metaLoja = metaRow ? metaRow.valor_meta : 0;
  const vendedores = vendedoresDaLoja(empresa_id, loja_id, mes, ano);
  const somaPesos = vendedores.reduce((a, v) => a + v.peso, 0) || 1;
  const eu = vendedores.find(v => v.colaborador_id === userId);
  if (!eu) return { tem: false };

  const foto = fotoVendedor(empresa_id, loja_id, mes, ano, eu, somaPesos, metaLoja, pesosVendedor(empresa_id));
  const base = await indicadoresErp.premiacaoBaseVendedor(userId, mes, ano);
  const r2 = v => Math.round((v || 0) * 100) / 100;
  const premiacaoValor = r2((foto.premiacao_pct / 100) * base.premiacao_liquido);
  const vitaminasValor = r2(foto.premiacao_vitamina_total);
  const uvValor = r2(base.uv_remuneracao);
  const gruposValor = foto.perfumista ? r2(foto.perfumista.premiacao_grupos_valor) : 0;
  const total = r2(premiacaoValor + vitaminasValor + uvValor + gruposValor);

  // Indicadores detalhados (realizado ÷ meta → nota) — os que impactam a premiação.
  // Indicadores DESLIGADOS p/ esta pessoa (gestão de pessoas) não aparecem nem contam (item 7).
  const _excl = require('../lib/fotoVendedor').indicadoresExcluidos(empresa_id, userId);
  const indicadores = pesosVendedor(empresa_id).filter(c => !_excl.has(c.indicador)).map(c => {
    // Conduta: meta implícita 100 — a nota é a própria conduta (100 − deduções lançadas).
    if (c.indicador === 'conduta') {
      const real = realizadoInd(empresa_id, userId, c.indicador, mes, ano);
      return { indicador: 'conduta', label: c.label, peso: c.peso, realizado: real, meta: 100, nota: real };
    }
    const metaC = metaColaboradorInd(empresa_id, loja_id, c.indicador, mes, ano);
    const real = realizadoInd(empresa_id, userId, c.indicador, mes, ano);
    const nota = calc.notaIndicador(c.indicador, real, metaC);
    return { indicador: c.indicador, label: c.label, peso: c.peso, realizado: real, meta: metaC ?? null, nota };
  });
  // Ocorrências de conduta do mês (só informativo — já contam; sem ciência).
  const conduta_ocorrencias = require('../lib/conduta').lancamentosColaborador(empresa_id, userId, mes, ano);

  // ── Escada de vitaminas (R$/un por faixa) + próxima faixa ──────────────────
  const cfgPrem = require('../lib/premiacaoConfig').getVendedor(empresa_id);
  const faixasVit = faixasVitaminas(empresa_id);
  const faixasVitList = (faixasVit.length ? faixasVit : calc.FAIXAS_VITAMINAS.map(f => ({ min: f.min, valor: f.valor })))
    .slice().sort((a, b) => a.min - b.min);
  const vitUn = foto.vitaminas_unidades || 0;
  const ordDesc = faixasVitList.slice().sort((a, b) => b.min - a.min);
  const faixaAtual = ordDesc.find(f => vitUn >= f.min) || { min: 0, valor: 0 };
  const proxVit = faixasVitList.find(f => f.min > vitUn) || null;
  const vitaminas_escada = {
    unidades: vitUn,
    faixas: faixasVitList.map(f => ({ min: f.min, valor_un: f.valor, atual: f.min === faixaAtual.min })),
    atual: { min: faixaAtual.min, valor_un: faixaAtual.valor, total: r2(faixaAtual.valor * vitUn) },
    proxima: proxVit ? { min: proxVit.min, valor_un: proxVit.valor, falta_un: proxVit.min - vitUn, total_se_bater: r2(proxVit.valor * proxVit.min) } : null,
  };

  // ── Escada da premiação de vendas (3/4/5% sobre o líquido do plano Premiação) ──
  const liquido = base.premiacao_liquido || 0;
  const escada_premiacao = {
    liquido,
    atual_pct: foto.premiacao_pct,
    niveis: [
      { pct: cfgPrem.parcial, rotulo: `Piso ${cfgPrem.parcial}%`, cond: 'Abaixo da meta de venda — ou bateu a venda mas faltou um indicador' },
      { pct: cfgPrem.meta, rotulo: `Meta ${cfgPrem.meta}%`, cond: 'Bateu a meta de venda + todos os indicadores' },
      { pct: cfgPrem.sup, rotulo: `Super ${cfgPrem.sup}%`, cond: 'Bateu a super meta + todos os indicadores' },
    ].map(n => ({ ...n, valor: r2((n.pct / 100) * liquido), atual: n.pct === foto.premiacao_pct })),
  };
  // Próximo nível alcançável e quanto a MAIS ele ganharia (o que está "deixando na mesa").
  const proxNivel = escada_premiacao.niveis.find(n => n.pct > foto.premiacao_pct) || null;
  escada_premiacao.proximo = proxNivel
    ? { ...proxNivel, ganho_extra: r2(proxNivel.valor - premiacaoValor) }
    : null;
  // Perfumista: o plano "Premiação" fica TRAVADO no piso (não escala) — sem "próximo nível".
  if (foto.eh_perfumista) { escada_premiacao.travada = true; escada_premiacao.proximo = null; }

  // ── Perfumista: escada própria sobre as vendas dos GRUPOS dela (1%/1,5%/2%) ─
  let perfumista = null;
  if (foto.perfumista) {
    const p = foto.perfumista;
    const niveisG = [
      { pct: p.faixas.piso, rotulo: `Piso ${p.faixas.piso}%`, cond: 'Abaixo da meta dos seus grupos — ou faltou um indicador' },
      { pct: p.faixas.meta, rotulo: `Meta ${p.faixas.meta}%`, cond: 'Bateu a meta dos seus grupos + indicadores' },
      { pct: p.faixas.sup, rotulo: `Super ${p.faixas.sup}%`, cond: 'Bateu a super meta dos seus grupos + indicadores' },
    ].map(n => ({ ...n, valor: r2((n.pct / 100) * p.venda_grupos), atual: n.pct === p.premiacao_grupos_pct }));
    const proxG = niveisG.find(n => n.pct > p.premiacao_grupos_pct) || null;
    // Ritmo diário da PERFUMARIA (quanto precisa vender por dia útil restante p/ bater a meta dos grupos).
    // Mesmos dias não úteis que o geral usa (dias_nao_uteis da loja) → ritmo consistente.
    const ferPf = (() => { try { return db.prepare(`SELECT data FROM dias_nao_uteis WHERE empresa_id=? AND loja_id=? AND CAST(strftime('%m', data) AS INTEGER)=? AND CAST(strftime('%Y', data) AS INTEGER)=?`).all(empresa_id, loja_id, mes, ano).map(r => r.data); } catch (_) { return []; } })();
    const ritmoPfDia = r2(calc.ritmoPonderado(p.meta_grupos, p.venda_grupos, mes, ano, ferPf));
    const ritmoPfSuperDia = r2(calc.ritmoPonderado(p.super_grupos, p.venda_grupos, mes, ano, ferPf));
    perfumista = {
      tem_meta: p.tem_meta,
      grupos: p.grupos,
      venda_grupos: r2(p.venda_grupos), meta_grupos: p.meta_grupos, super_grupos: p.super_grupos,
      falta_grupos: p.falta_grupos, pct_meta_grupos: p.pct_meta_grupos, pct_super_grupos: p.pct_super_grupos,
      ritmo_dia: ritmoPfDia, ritmo_super_dia: ritmoPfSuperDia,
      premiacao_grupos_pct: p.premiacao_grupos_pct, premiacao_grupos_valor: gruposValor,
      premiacao_fixa_pct: p.premiacao_fixa_pct, faixas: p.faixas,
      escada_grupos: {
        venda: r2(p.venda_grupos), atual_pct: p.premiacao_grupos_pct, niveis: niveisG,
        proximo: proxG ? { ...proxG, ganho_extra: r2(proxG.valor - gruposValor) } : null,
      },
    };
  }

  // ── PBM que o vendedor deixou de passar (eleg − via, do ERP), já com o perdão do
  //    supervisor aplicado (itens perdoados contam como passados) — Joe 2026-12-08 ──
  const pbmDet = indicadoresErp.pbmAderenciaAjustadaSync(empresa_id, loja_id, mes, ano, userId)
    || indicadoresErp.pbmDeixouSync(loja_id, mes, ano, userId);

  // ── Meta em R$ + ritmo diário + "deixando de ganhar" (Joe 2026-12-08) ──────
  // Meta/super em R$, quanto falta vender e quanto PRECISA vender por dia útil restante.
  const meta_rs = r2(foto.meta), super_rs = r2(foto.super_meta);
  const falta_meta_rs = r2(foto.falta_meta), falta_super_rs = r2(Math.max(0, foto.super_meta - foto.vendido));
  const meta_dia_rs = r2(foto.ritmo_meta_dia), super_dia_rs = r2(foto.ritmo_super_dia);
  // "Destino do dia": quanto a pessoa PRECISA vender hoje (ritmo) e quanto JÁ vendeu hoje.
  // Só faz sentido no mês corrente; em mês fechado fica nulo (sem "hoje").
  const agora = new Date();
  let vendido_hoje = null, pct_meta_dia = null, pct_super_dia = null;
  if (mes === agora.getMonth() + 1 && ano === agora.getFullYear()) {
    const ymd = `${ano}-${String(mes).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    vendido_hoje = r2(await vendasErp.totalVendedorDia(userId, ymd));
    pct_meta_dia = meta_dia_rs > 0 ? Math.round((vendido_hoje / meta_dia_rs) * 100) : null;
    pct_super_dia = super_dia_rs > 0 ? Math.round((vendido_hoje / super_dia_rs) * 100) : null;
  }
  // "Deixando de ganhar" = quanto a MAIS daria no teto (5% + indicadores) vs. o previsto hoje.
  const tetoNivel = escada_premiacao.niveis[escada_premiacao.niveis.length - 1] || null;
  const premio_teto = tetoNivel ? tetoNivel.valor : premiacaoValor;
  const deixa_de_ganhar = r2(Math.max(0, premio_teto - premiacaoValor));

  // ── Meta OFICIAL (a que a gestão lança por vendedor em Faturamento › Metas) ──
  // É ela que o Acompanhamento (metas-equipe) usa e que o Joe enxerga. Quando existe uma meta
  // individual lançada, o acompanhamento do colaborador mostra ESTE % (venda × meta individual),
  // não o rateio por peso da meta da loja. Casa colaborador→pessoaId→usuarioId→faturamento_meta.
  // Robusto: ERP fora / sem meta individual → null, e a tela cai no pct_meta por rateio. (Joe 2026-12-10)
  let meta_oficial = null;
  try {
    const col = db.prepare('SELECT erp_pessoa_id, erp_usuario_id FROM colaboradores WHERE id=?').get(userId);
    const pid = col && col.erp_pessoa_id != null ? Number(col.erp_pessoa_id) : null;
    if (pid != null) {
      const fatMetas = require('../lib/faturamentoMetas');
      const ec = require('../lib/erpCache');
      const comp = `${ano}-${String(mes).padStart(2, '0')}`;
      // PERÍODO = mês até hoje (mês corrente) ou o mês inteiro (mês fechado) — o MESMO do Acompanhamento.
      // Sem isso, faturamento() usa o DEFAULT de 30 dias (inclui parte do mês anterior) e a venda fica MAIOR
      // que a do mês → o % dava 100% no portal × 34% no Acompanhamento. (Joe 2026-12-10)
      const _hoje = new Date();
      const _ehMesAtual = (mes === _hoje.getMonth() + 1 && ano === _hoje.getFullYear());
      const _ultDia = String(new Date(ano, mes, 0).getDate()).padStart(2, '0');
      const periodoIni = `${comp}-01`;
      const periodoFim = _ehMesAtual ? _hoje.toISOString().slice(0, 10) : `${comp}-${_ultDia}`;
      // 0) usuarioId já resolvido antes e gravado no colaborador → local, instantâneo, sem ERP.
      let usuarioId = (col && col.erp_usuario_id != null && col.erp_usuario_id !== '') ? Number(col.erp_usuario_id) : null;
      let vendaLive = null;
      // 1) ERP no ar: pega venda (mês até hoje) + mapa pessoaId→usuarioId e GUARDA o mapa (resiste ao pisca do ERP).
      let fat = null; try { fat = await Promise.race([require('../lib/faturamentoErp').faturamento(empresa_id, { lojaId: loja_id, ini: periodoIni, fim: periodoFim }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout faturamento')), 20000))]); } catch (_) { fat = null; }
      if (fat && fat.erp !== false && Array.isArray(fat.porVendedor)) {
        const mapa = {}; fat.porVendedor.forEach(v => { if (v.pessoaId != null && v.usuarioId != null) mapa[v.pessoaId] = v.usuarioId; });
        try { ec.gravar('vendmap', empresa_id, { loja: loja_id }, mapa); } catch (_) { /* cache opcional */ }
        const vrow = fat.porVendedor.find(v => v.pessoaId === pid);
        if (vrow) { if (usuarioId == null && vrow.usuarioId != null) usuarioId = vrow.usuarioId; vendaLive = vrow.venda != null ? r2(vrow.venda) : null; }
      }
      // 2) ERP fora / não achou: usa o mapa salvo da loja p/ ainda resolver a meta (local).
      if (usuarioId == null) { try { const st = ec.lerStale('vendmap', empresa_id, { loja: loja_id }); if (st && st.payload && st.payload[pid] != null) usuarioId = st.payload[pid]; } catch (_) { /* sem mapa */ } }
      // 3) mapa GLOBAL pessoa→usuário (tabela `usuario` do ERP, estável): serve o salvo NA HORA; só consulta o
      //    ERP 1x (com teto de 8s) quando nunca foi salvo. Pega qualquer colaborador, de qualquer loja. (Joe 2026-12-10)
      if (usuarioId == null) {
        try {
          let mapU = null; const stU = ec.lerStale('usuariomap', empresa_id, {});
          if (stU && stU.payload) mapU = stU.payload;
          else {
            const rows = await Promise.race([
              require('../db/erp').erpQuery('SELECT id, pessoaid FROM usuario WHERE pessoaid IS NOT NULL'),
              new Promise((_, rej) => setTimeout(() => rej(new Error('timeout usuariomap')), 8000)),
            ]);
            mapU = {}; rows.forEach(r => { if (r.pessoaid != null && r.id != null) mapU[Number(r.pessoaid)] = Number(r.id); });
            try { ec.gravar('usuariomap', empresa_id, {}, mapU); } catch (_) { /* cache opcional */ }
          }
          if (mapU && mapU[pid] != null) usuarioId = Number(mapU[pid]);
        } catch (_) { /* ERP fora e sem mapa salvo ainda */ }
      }
      // Resolveu? grava no colaborador pra próxima vez ser local (0) — sem bater no ERP de novo.
      if (usuarioId != null && (!col || col.erp_usuario_id == null || col.erp_usuario_id === '')) {
        try { db.prepare('UPDATE colaboradores SET erp_usuario_id=? WHERE id=?').run(String(usuarioId), userId); } catch (_) { /* opcional */ }
      }
      if (usuarioId != null) {
        const alvo = String(usuarioId);
        const metaV = fatMetas.metaEfetiva(empresa_id, { canal: 'todos', escopo: 'vendedor', alvo, competencia: comp, indicador: 'venda' });
        const superV = fatMetas.metaEfetiva(empresa_id, { canal: 'todos', escopo: 'vendedor', alvo, competencia: comp, indicador: 'venda_super' });
        if (metaV != null && Number(metaV) > 0) {
          const mV = Number(metaV), sV = superV != null ? Number(superV) : null;
          // venda: SÓ a venda do porVendedor (faturamento) — a MESMA fonte do Acompanhamento. NUNCA foto.vendido,
          // que usa outra regra de atribuição e diverge (dava 100% no portal × 34% no Acompanhamento). Sem ela
          // agora (ERP piscou), venda = null → o % fica "…" (não um número de outra fonte). (Joe 2026-12-10)
          const vendOf = vendaLive != null ? vendaLive : null;
          const temVenda = vendOf != null;
          const vBase = temVenda ? vendOf : 0;
          const ferOf = (() => { try { return db.prepare(`SELECT data FROM dias_nao_uteis WHERE empresa_id=? AND loja_id=? AND CAST(strftime('%m', data) AS INTEGER)=? AND CAST(strftime('%Y', data) AS INTEGER)=?`).all(empresa_id, loja_id, mes, ano).map(r => r.data); } catch (_) { return []; } })();
          meta_oficial = {
            meta_rs: r2(mV), super_rs: sV != null ? r2(sV) : null,
            vendido_rs: temVenda ? vendOf : null, tem_venda: temVenda,       // meta/super sempre; venda pode faltar no pisca
            pct_meta: temVenda ? Math.round((vBase / mV) * 100) : null,
            pct_super: (temVenda && sV) ? Math.round((vBase / sV) * 100) : null,
            meta_dia_rs: r2(calc.ritmoPonderado(mV, vBase, mes, ano, ferOf)),  // "venda hoje p/ a meta" — sempre
            super_dia_rs: sV ? r2(calc.ritmoPonderado(sV, vBase, mes, ano, ferOf)) : null,
            meta_mes_batida: temVenda && vBase >= mV,
          };
        }
      }
    }
  } catch (e) { console.error('[montarMeuPremio] meta_oficial:', e.message); }

  return {
    tem: true, mes, ano, meta_oficial,
    pct_meta: foto.pct_meta, pct_super: foto.pct_super, nota_indicadores: foto.nota_indicadores,
    indicadores_trava_ok: foto.indicadores_trava_ok,
    meta_rs, super_rs, falta_meta_rs, falta_super_rs, vendido_rs: r2(foto.vendido),
    meta_dia_rs, super_dia_rs, vendido_hoje, pct_meta_dia, pct_super_dia,
    meta_mes_batida: falta_meta_rs <= 0,
    premio_teto, deixa_de_ganhar,
    premiacao_pct: foto.premiacao_pct, premiacao_valor: premiacaoValor,
    vitaminas_un: foto.vitaminas_unidades, vitaminas_valor: vitaminasValor,
    uv_valor: uvValor, total_previsto: total, indicadores,
    vitaminas_escada, escada_premiacao, pbm: pbmDet,
    eh_perfumista: foto.eh_perfumista, perfumista,
    conduta_ocorrencias,
  };
}
router.montarMeuPremio = montarMeuPremio;

// GET /vendas/meu-pbm?mes=&ano= — itens elegíveis a PBM que o vendedor NÃO passou,
// com a justificativa já registrada (se houver) e a lista de motivos cadastrados.
router.get('/meu-pbm', router.meuPbmHandler = async (req, res) => {
  const { empresa_id, id: userId } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const itens = await indicadoresErp.pbmItensNaoPassados(userId, mes, ano);
  const motivos = db.prepare('SELECT id, rotulo FROM pbm_justificativa_motivo WHERE empresa_id=? AND ativo=1 ORDER BY ordem, id').all(empresa_id);
  const jrows = db.prepare('SELECT erp_itemvenda_id, motivo_id, texto, perdoado FROM pbm_justificativa WHERE empresa_id=? AND colaborador_id=? AND mes=? AND ano=?')
    .all(empresa_id, userId, mes, ano);
  const jmap = {}; jrows.forEach(j => { jmap[j.erp_itemvenda_id] = { motivo_id: j.motivo_id, texto: j.texto, perdoado: !!j.perdoado }; });
  const comJust = itens.map(i => ({ ...i, justificativa: jmap[i.itemid] || null }));
  res.json({ mes, ano, itens: comJust, motivos, total_valor: itens.reduce((a, i) => a + i.valor, 0), justificados: jrows.length, perdoados: jrows.filter(j => j.perdoado).length });
});

// POST /vendas/pbm-justificar — o vendedor registra/atualiza a justificativa de um item.
// Body: { mes, ano, itemid, vendaid, embalagemid, produto, valor, motivo_id, texto }
router.post('/pbm-justificar', router.pbmJustificarHandler = (req, res) => {
  const { empresa_id, id: userId, nome } = req.usuario;
  const b = req.body || {};
  if (!b.itemid) return res.status(400).json({ erro: 'itemid obrigatório' });
  const mes = parseInt(b.mes), ano = parseInt(b.ano);
  db.prepare(`INSERT INTO pbm_justificativa
      (empresa_id, colaborador_id, mes, ano, erp_itemvenda_id, erp_venda_id, erp_embalagem_id, produto, valor, motivo_id, texto, criado_por, criado_em)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))
     ON CONFLICT(empresa_id, erp_itemvenda_id) DO UPDATE SET
       motivo_id=excluded.motivo_id, texto=excluded.texto, criado_por=excluded.criado_por, criado_em=datetime('now'),
       mes=excluded.mes, ano=excluded.ano, colaborador_id=excluded.colaborador_id`)
    .run(empresa_id, userId, mes, ano, String(b.itemid), b.vendaid ? String(b.vendaid) : null,
      b.embalagemid ? String(b.embalagemid) : null, b.produto || null,
      b.valor != null ? Number(b.valor) : null, b.motivo_id ? Number(b.motivo_id) : null, b.texto || null, nome || null);
  res.json({ ok: true });
});

// GET /vendas/pbm-fora-equipe?loja_id=&mes=&ano= — visão do GERENTE/supervisão:
// quem está passando itens FORA do PBM (eleg − via) por vendedor, com quantos já se
// justificaram. Gerente → só a própria loja; supervisão → a loja escolhida (ou todas).
router.get('/pbm-fora-equipe', exigePerfil('Gerente', 'Subgerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), async (req, res) => {
  const { empresa_id, funcao_nome, loja_id: userLoja } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  let lojasAlvo;
  if (funcao_nome === 'Gerente' || funcao_nome === 'Subgerente') lojasAlvo = [userLoja];
  else if (req.query.loja_id) lojasAlvo = [req.query.loja_id];
  else lojasAlvo = db.prepare('SELECT id FROM lojas WHERE empresa_id=? AND ativa=1 ORDER BY nome').all(empresa_id).map(l => l.id);

  const jcount = db.prepare('SELECT colaborador_id, COUNT(*) n FROM pbm_justificativa WHERE empresa_id=? AND mes=? AND ano=? GROUP BY colaborador_id');
  const jmap = {}; jcount.all(empresa_id, mes, ano).forEach(r => { jmap[r.colaborador_id] = r.n; });

  const linhas = [];
  for (const lojaId of lojasAlvo) {
    await indicadoresErp.prewarmIndicadoresVendedores(lojaId, mes, ano);
    const lojaNome = db.prepare('SELECT nome FROM lojas WHERE id=?').get(lojaId)?.nome;
    const vendedores = vendedoresDaLoja(empresa_id, lojaId, mes, ano);
    for (const v of vendedores) {
      const d = indicadoresErp.pbmDeixouSync(lojaId, mes, ano, v.colaborador_id);
      if (!d || d.eleg === 0) continue;
      linhas.push({
        loja_id: lojaId, loja: lojaNome, colaborador_id: v.colaborador_id, nome: v.nome,
        eleg: d.eleg, via: d.via, deixou: d.deixou, aderencia: d.aderencia,
        justificados: jmap[v.colaborador_id] || 0,
      });
    }
  }
  linhas.sort((a, b) => b.deixou - a.deixou);
  res.json({ mes, ano, linhas });
});

// GET /vendas/pbm-justificativas?colaborador_id=&mes=&ano= — as justificativas que o
// vendedor registrou (p/ o SUPERVISOR revisar e perdoar). Joe 2026-12-08.
router.get('/pbm-justificativas', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const { empresa_id } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const colab = req.query.colaborador_id;
  if (!colab) return res.status(400).json({ erro: 'colaborador_id obrigatório' });
  const rows = db.prepare(`
    SELECT j.id, j.erp_itemvenda_id, j.produto, j.valor, j.texto, j.criado_por, j.criado_em,
           j.perdoado, j.perdoado_por, j.perdoado_em, m.rotulo AS motivo
      FROM pbm_justificativa j
      LEFT JOIN pbm_justificativa_motivo m ON m.id = j.motivo_id
     WHERE j.empresa_id=? AND j.colaborador_id=? AND j.mes=? AND j.ano=?
     ORDER BY j.perdoado ASC, j.criado_em DESC`).all(empresa_id, colab, mes, ano);
  res.json({ mes, ano, colaborador_id: colab, itens: rows.map(r => ({ ...r, perdoado: !!r.perdoado })) });
});

// GET /vendas/pbm-itens-equipe?colaborador_id=&mes=&ano= — os ITENS (produtos) que o vendedor
// deixou de passar no PBM (do ERP), com a justificativa/perdão mesclados. Pra o GERENTE/supervisão
// VER quais produtos não passaram (não só os justificados). Gerente/Subgerente → só a própria loja.
router.get('/pbm-itens-equipe', exigePerfil('Gerente', 'Subgerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), async (req, res) => {
  const { empresa_id, funcao_nome, loja_id: userLoja } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const colab = req.query.colaborador_id;
  if (!colab) return res.status(400).json({ erro: 'colaborador_id obrigatório' });
  const col = db.prepare('SELECT id, loja_id, nome FROM colaboradores WHERE id=? AND empresa_id=?').get(colab, empresa_id);
  if (!col) return res.status(404).json({ erro: 'colaborador não encontrado' });
  if ((funcao_nome === 'Gerente' || funcao_nome === 'Subgerente') && col.loja_id !== userLoja)
    return res.status(403).json({ erro: 'Sem acesso a colaborador de outra loja.' });
  const itens = await indicadoresErp.pbmItensNaoPassados(colab, mes, ano);
  const jrows = db.prepare(`SELECT j.id, j.erp_itemvenda_id, j.texto, j.perdoado, j.perdoado_por, m.rotulo AS motivo
      FROM pbm_justificativa j LEFT JOIN pbm_justificativa_motivo m ON m.id = j.motivo_id
     WHERE j.empresa_id=? AND j.colaborador_id=? AND j.mes=? AND j.ano=?`).all(empresa_id, colab, mes, ano);
  const jmap = {}; jrows.forEach(j => { jmap[j.erp_itemvenda_id] = { id: j.id, motivo: j.motivo, texto: j.texto, perdoado: !!j.perdoado, perdoado_por: j.perdoado_por }; });
  const comJust = itens.map(i => ({ ...i, justificativa: jmap[i.itemid] || null }));
  res.json({ mes, ano, colaborador_id: colab, nome: col.nome, itens: comJust, total_valor: itens.reduce((a, i) => a + i.valor, 0) });
});

// GET /vendas/itens-indicador-equipe?colaborador_id=&indicador=&mes=&ano= — os PRODUTOS que
// entraram num indicador do vendedor no mês (vitaminas/campanha = os que contaram; pbm = os que
// NÃO passaram, já com justificativa). Pra a "visão única" do drill do Acompanhamento. Joe 2026-12-17.
router.get('/itens-indicador-equipe', exigePerfil('Gerente', 'Subgerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), async (req, res) => {
  const { empresa_id, funcao_nome, loja_id: userLoja } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const colab = req.query.colaborador_id;
  const indicador = String(req.query.indicador || '');
  if (!colab || !indicador) return res.status(400).json({ erro: 'colaborador_id e indicador obrigatórios' });
  const col = db.prepare('SELECT id, loja_id, nome FROM colaboradores WHERE id=? AND empresa_id=?').get(colab, empresa_id);
  if (!col) return res.status(404).json({ erro: 'colaborador não encontrado' });
  if ((funcao_nome === 'Gerente' || funcao_nome === 'Subgerente') && col.loja_id !== userLoja)
    return res.status(403).json({ erro: 'Sem acesso a colaborador de outra loja.' });
  // Conduta = ocorrências lançadas pelo supervisor (app, sem ERP): motivo, dedução, data, obs.
  if (indicador === 'conduta') {
    const rows = db.prepare(`SELECT l.id, l.data, l.deducao, l.obs, COALESCE(m.motivo, l.motivo_txt, 'Ocorrência') motivo, l.criado_por
        FROM conduta_lancamentos l LEFT JOIN conduta_motivos m ON m.id = l.motivo_id
       WHERE l.empresa_id=? AND l.colaborador_id=?
         AND CAST(strftime('%m', l.data) AS INTEGER)=? AND CAST(strftime('%Y', l.data) AS INTEGER)=?
       ORDER BY l.data DESC, l.id DESC`).all(empresa_id, colab, mes, ano);
    const itens = rows.map(r => ({ itemid: 'cond-' + r.id, produto: r.motivo, data: r.data, quantidade: 1, valor: 0, deducao: r.deducao, obs: r.obs, criado_por: r.criado_por }));
    return res.json({ mes, ano, colaborador_id: colab, indicador, itens, total_valor: 0, total_un: itens.length, total_deducao: itens.reduce((a, i) => a + (i.deducao || 0), 0) });
  }
  try {
    const itens = await indicadoresErp.itensIndicador(colab, indicador, mes, ano);
    let comJust = itens;
    if (indicador === 'pbm') {
      const jrows = db.prepare(`SELECT j.id, j.erp_itemvenda_id, j.texto, j.perdoado, j.perdoado_por, m.rotulo AS motivo
          FROM pbm_justificativa j LEFT JOIN pbm_justificativa_motivo m ON m.id = j.motivo_id
         WHERE j.empresa_id=? AND j.colaborador_id=? AND j.mes=? AND j.ano=?`).all(empresa_id, colab, mes, ano);
      const jmap = {}; jrows.forEach(j => { jmap[j.erp_itemvenda_id] = { id: j.id, motivo: j.motivo, texto: j.texto, perdoado: !!j.perdoado, perdoado_por: j.perdoado_por }; });
      comJust = itens.map(i => ({ ...i, justificativa: jmap[i.itemid] || null }));
    }
    res.json({ mes, ano, colaborador_id: colab, indicador, itens: comJust, total_valor: itens.reduce((a, i) => a + (i.valor || 0), 0), total_un: itens.reduce((a, i) => a + (i.quantidade || 0), 0) });
  } catch (e) { res.status(500).json({ erro: e.message }); }
});

// POST /vendas/pbm-perdoar — o SUPERVISOR aceita a justificativa e PERDOA o item (ou desfaz).
// Body: { id, perdoar:true|false }. Item perdoado volta a contar como passado (aderência/trava).
router.post('/pbm-perdoar', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const { empresa_id, nome } = req.usuario;
  const b = req.body || {};
  const id = parseInt(b.id);
  if (!id) return res.status(400).json({ erro: 'id obrigatório' });
  const perdoar = b.perdoar !== false; // default true
  const info = perdoar
    ? db.prepare(`UPDATE pbm_justificativa SET perdoado=1, perdoado_por=?, perdoado_em=datetime('now') WHERE id=? AND empresa_id=?`).run(nome || null, id, empresa_id)
    : db.prepare(`UPDATE pbm_justificativa SET perdoado=0, perdoado_por=NULL, perdoado_em=NULL WHERE id=? AND empresa_id=?`).run(id, empresa_id);
  if (!info.changes) return res.status(404).json({ erro: 'Justificativa não encontrada' });
  res.json({ ok: true, perdoado: perdoar });
});

// ─── PREMIAÇÃO DA EQUIPE (gestão/supervisão) ─────────────────────────────────
// GET /vendas/premiacao-equipe?loja_id=&funcao=&mes=&ano=
// Supervisor/Diretor: todas as lojas (ou uma). Gerente: só a dele. Traz a premiação
// prevista de cada vendedor + o total acumulado.
router.get('/premiacao-equipe', exigePerfil('Gerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), async (req, res) => {
  const { empresa_id, funcao_nome, loja_id: userLoja } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const funcaoFiltro = req.query.funcao || '';
  const r2 = v => Math.round((v || 0) * 100) / 100;

  let lojasAlvo;
  if (funcao_nome === 'Gerente') lojasAlvo = [userLoja];
  else if (req.query.loja_id) lojasAlvo = [req.query.loja_id];
  else lojasAlvo = db.prepare('SELECT id FROM lojas WHERE empresa_id=? AND ativa=1 ORDER BY nome').all(empresa_id).map(l => l.id);

  const linhas = [];
  for (const lojaId of lojasAlvo) {
    await vendasErp.prewarmLoja(lojaId, mes, ano);
    await indicadoresErp.prewarmIndicadoresVendedores(lojaId, mes, ano);
    await trivioPdv.prewarmPdv(mes, ano); // PDV+ (Taxa de Conversão) da Trivio
    const base = await indicadoresErp.premiacaoBaseVendedoresLoja(lojaId, mes, ano);
    const metaRow = metaLojaDoPeriodo(empresa_id, lojaId, mes, ano);
    const metaLoja = metaRow ? metaRow.valor_meta : 0;
    const vendedores = vendedoresDaLoja(empresa_id, lojaId, mes, ano);
    const somaPesos = vendedores.reduce((a, v) => a + v.peso, 0) || 1;
    const pesos = pesosVendedor(empresa_id);
    const lojaNome = db.prepare('SELECT nome FROM lojas WHERE id=?').get(lojaId)?.nome;
    for (const v of vendedores) {
      const foto = fotoVendedor(empresa_id, lojaId, mes, ano, v, somaPesos, metaLoja, pesos);
      const b = base[v.colaborador_id] || { premiacao_liquido: 0, uv_remuneracao: 0 };
      const premiacaoValor = r2((foto.premiacao_pct / 100) * b.premiacao_liquido);
      const vitaminasValor = r2(foto.premiacao_vitamina_total);
      const uvValor = r2(b.uv_remuneracao);
      const total = r2(premiacaoValor + vitaminasValor + uvValor);
      linhas.push({
        loja_id: lojaId, loja: lojaNome, colaborador_id: v.colaborador_id, nome: v.nome, funcao: 'Vendedor',
        pct_meta: foto.pct_meta, pct_super: foto.pct_super, nota_indicadores: foto.nota_indicadores,
        premiacao_pct: foto.premiacao_pct, premiacao_valor: premiacaoValor,
        vitaminas_valor: vitaminasValor, uv_valor: uvValor, total,
      });
    }
  }
  const filtradas = funcaoFiltro ? linhas.filter(l => l.funcao === funcaoFiltro) : linhas;
  filtradas.sort((a, b) => b.total - a.total);
  res.json({
    mes, ano, escopo: funcao_nome === 'Gerente' ? 'loja' : (req.query.loja_id ? 'loja' : 'rede'),
    linhas: filtradas,
    total_acumulado: r2(filtradas.reduce((a, l) => a + l.total, 0)),
    premiacao_total: r2(filtradas.reduce((a, l) => a + l.premiacao_valor, 0)),
    vitaminas_total: r2(filtradas.reduce((a, l) => a + l.vitaminas_valor, 0)),
    uv_total: r2(filtradas.reduce((a, l) => a + l.uv_valor, 0)),
    funcoes: [...new Set(linhas.map(l => l.funcao))],
  });
});

// ─── LANÇAR VENDA ─────────────────────────────────────────────────────────────
// POST /vendas  { colaborador_id, valor, data_venda }
router.post('/', exigePerfil('Gerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const { colaborador_id, valor, data_venda, loja_id, grupo } = req.body;
  if (!colaborador_id || !valor || !data_venda) {
    return res.status(400).json({ erro: 'Colaborador, valor e data obrigatórios.' });
  }
  const vend = db.prepare('SELECT loja_id FROM colaboradores WHERE id = ? AND empresa_id = ?')
    .get(colaborador_id, req.usuario.empresa_id);
  if (!vend) return res.status(404).json({ erro: 'Colaborador não encontrado.' });

  db.prepare(`INSERT INTO vendas (id,empresa_id,loja_id,colaborador_id,valor,data_venda,grupo,lancado_por_id,criado_em) VALUES (?,?,?,?,?,?,?,?,datetime('now'))`)
    .run(uuidv4(), req.usuario.empresa_id, loja_id || vend.loja_id, colaborador_id, valor, data_venda, grupo || null, req.usuario.id);

  res.status(201).json({ mensagem: 'Venda lançada.' });
});

// GET /vendas?colaborador_id=&mes=&ano=  (lista lançamentos)
router.get('/', (req, res) => {
  const { empresa_id, funcao_nome, id: userId } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  let q = `
    SELECT v.*, c.nome as vendedor_nome FROM vendas v
    JOIN colaboradores c ON c.id = v.colaborador_id
    WHERE v.empresa_id = ?
      AND CAST(strftime('%m', v.data_venda) AS INTEGER) = ?
      AND CAST(strftime('%Y', v.data_venda) AS INTEGER) = ?
  `;
  const params = [empresa_id, mes, ano];
  if (funcao_nome === 'Vendedor') { q += ' AND v.colaborador_id = ?'; params.push(userId); }
  else if (req.query.colaborador_id) { q += ' AND v.colaborador_id = ?'; params.push(req.query.colaborador_id); }
  q += ' ORDER BY v.data_venda DESC';
  res.json({ vendas: db.prepare(q).all(...params) });
});

// ─── INDICADORES COMERCIAIS DO VENDEDOR ───────────────────────────────────────
// GET /vendas/indicadores/:colaboradorId?mes=&ano=
router.get('/indicadores/:colaboradorId', (req, res) => {
  const { empresa_id, funcao_nome, id: userId } = req.usuario;
  if (funcao_nome === 'Vendedor' && req.params.colaboradorId !== userId) {
    return res.status(403).json({ erro: 'Sem permissão.' });
  }
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();

  const pesos = pesosVendedor(empresa_id);
  const rows = db.prepare(`
    SELECT indicador, avaliacao, valor_num FROM indicadores_vendedor
    WHERE colaborador_id = ? AND mes = ? AND ano = ?
  `).all(req.params.colaboradorId, mes, ano);

  const mapa = {};
  rows.forEach(r => { mapa[r.indicador] = { avaliacao: r.avaliacao, valor_num: r.valor_num }; });
  const avaliacoes = {};
  Object.entries(mapa).forEach(([k, v]) => avaliacoes[k] = v.avaliacao);

  res.json({
    mes, ano,
    pesos,
    indicadores: pesos.map(p => ({
      indicador: p.indicador, label: p.label, peso: p.peso,
      avaliacao: mapa[p.indicador]?.avaliacao || null,
      valor_num: mapa[p.indicador]?.valor_num || 0,
    })),
    nota: calc.calcNotaIndicadores(avaliacoes, pesos),
  });
});

// ── Liga/desliga de indicador POR colaborador (Joe 2026-12-30, itens 7/8) ─────
// Só a GESTÃO DE PESSOAS (dono + allowlist, ex. Weleson) decide; vale no Acompanhamento e no Portal.
const { exigeGestaoPessoas } = require('../lib/gestaoPessoas');
// GET: lista os indicadores do vendedor com o flag "ativo" (ligado) por colaborador.
router.get('/indicadores-ativos/:colaboradorId', (req, res) => {
  const { empresa_id } = req.usuario;
  const pesos = pesosVendedor(empresa_id);
  const excl = new Set(db.prepare('SELECT indicador FROM vendedor_indicador_excluido WHERE empresa_id=? AND colaborador_id=?')
    .all(empresa_id, req.params.colaboradorId).map(r => r.indicador));
  res.json({
    pode_editar: !!req.usuario.gestao_pessoas || require('../lib/gestaoPessoas').ehGestaoPessoas(req.usuario),
    indicadores: pesos.map(p => ({ indicador: p.indicador, label: p.label, ativo: !excl.has(p.indicador) })),
  });
});
// POST: grava o conjunto de indicadores ATIVOS (ligados) do colaborador; o resto fica excluído.
router.post('/indicadores-ativos/:colaboradorId', exigeGestaoPessoas, (req, res) => {
  const { empresa_id, id: quem } = req.usuario;
  const vend = db.prepare('SELECT id FROM colaboradores WHERE id=? AND empresa_id=?').get(req.params.colaboradorId, empresa_id);
  if (!vend) return res.status(404).json({ erro: 'Colaborador não encontrado.' });
  const validas = new Set(pesosVendedor(empresa_id).map(p => p.indicador));
  const ativos = new Set((Array.isArray(req.body.ativos) ? req.body.ativos : []).filter(i => validas.has(i)));
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM vendedor_indicador_excluido WHERE empresa_id=? AND colaborador_id=?').run(empresa_id, req.params.colaboradorId);
    const ins = db.prepare('INSERT OR IGNORE INTO vendedor_indicador_excluido (empresa_id, colaborador_id, indicador, excluido_por) VALUES (?,?,?,?)');
    for (const ind of validas) if (!ativos.has(ind)) ins.run(empresa_id, req.params.colaboradorId, ind, quem);
  });
  tx();
  res.json({ ok: true, ativos: [...ativos], desligados: [...validas].filter(i => !ativos.has(i)) });
});

// POST /vendas/indicadores/:colaboradorId — gerente/supervisor avalia
// body: { mes, ano, avaliacoes: { identificacao:'bom', ... }, vitaminas_unidades }
router.post('/indicadores/:colaboradorId', exigePerfil('Gerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const { empresa_id } = req.usuario;
  const hoje = new Date();
  const mes = parseInt(req.body.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.body.ano) || hoje.getFullYear();
  const { avaliacoes = {}, vitaminas_unidades = 0 } = req.body;

  const vend = db.prepare(`SELECT id, nome, loja_id FROM colaboradores WHERE id = ? AND empresa_id = ? AND funcao_id = 'func-vendedor'`)
    .get(req.params.colaboradorId, empresa_id);
  if (!vend) return res.status(404).json({ erro: 'Vendedor não encontrado.' });

  const pesos = pesosVendedor(empresa_id);
  const validas = new Set(pesos.map(p => p.indicador));
  const upsert = db.prepare(`
    INSERT INTO indicadores_vendedor (id,empresa_id,loja_id,colaborador_id,mes,ano,indicador,avaliacao,valor_num,lancado_por_id,criado_em,atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))
    ON CONFLICT(colaborador_id, mes, ano, indicador)
    DO UPDATE SET avaliacao = excluded.avaliacao, valor_num = excluded.valor_num, lancado_por_id = excluded.lancado_por_id, atualizado_em = datetime('now')
  `);

  const ruins = [];
  for (const [ind, av] of Object.entries(avaliacoes)) {
    if (!validas.has(ind)) continue;
    if (!['bom', 'regular', 'ruim'].includes(av)) continue;
    const valorNum = ind === 'vitaminas' ? (vitaminas_unidades || 0) : 0;
    upsert.run(uuidv4(), empresa_id, vend.loja_id, vend.id, mes, ano, ind, av, valorNum, req.usuario.id);
    if (av === 'ruim') ruins.push(ind);
  }

  // Regra universal: evento que exige ação gera tarefa no Kanban.
  // Indicador 'ruim' → tarefa corretiva para o gerente da loja.
  let tarefa_gerada = false;
  if (ruins.length) {
    const gerente = db.prepare(`SELECT id FROM colaboradores WHERE empresa_id = ? AND loja_id = ? AND funcao_id = 'func-gerente' AND ativo = 1 LIMIT 1`)
      .get(empresa_id, vend.loja_id);
    if (gerente) {
      const labels = ruins.map(r => pesos.find(p => p.indicador === r)?.label || r).join(', ');
      gerarTarefa({
        empresa_id, loja_id: vend.loja_id, tipo: 'tarefa', origem: 'indicador',
        titulo: `Plano de melhoria — ${vend.nome}`,
        descricao: `Indicadores avaliados como RUIM: ${labels}. Defina ação corretiva com o vendedor.`,
        responsavel_id: gerente.id, urgente: 1, sla_horas: 48, criado_por: req.usuario.id,
      });
      tarefa_gerada = true;
    }
  }

  // Recalcula nota
  const rows = db.prepare(`SELECT indicador, avaliacao FROM indicadores_vendedor WHERE colaborador_id = ? AND mes = ? AND ano = ?`)
    .all(vend.id, mes, ano);
  const av = {}; rows.forEach(r => av[r.indicador] = r.avaliacao);
  res.json({ mensagem: 'Indicadores salvos.', nota: calc.calcNotaIndicadores(av, pesos), tarefa_gerada });
});

// ── Calendário de vendas (dias não úteis) — definido pela SUPERVISÃO ──
// GET /vendas/calendario?loja_id=&mes=&ano=
router.get('/calendario', (req, res) => {
  const { loja_id } = req.query;
  const mes = parseInt(req.query.mes), ano = parseInt(req.query.ano);
  const dias = db.prepare(`SELECT id, data, tipo FROM dias_nao_uteis WHERE empresa_id=? AND loja_id=?
    AND CAST(strftime('%m', data) AS INTEGER)=? AND CAST(strftime('%Y', data) AS INTEGER)=? ORDER BY data`)
    .all(req.usuario.empresa_id, loja_id, mes, ano);
  res.json({ dias });
});

// POST /vendas/calendario — supervisão marca um feriado/dia fechado
router.post('/calendario', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const { loja_id, data, tipo } = req.body;
  if (!loja_id || !data) return res.status(400).json({ erro: 'Loja e data obrigatórios.' });
  try {
    db.prepare(`INSERT INTO dias_nao_uteis (id,empresa_id,loja_id,data,tipo) VALUES (?,?,?,?,?)`)
      .run(require('uuid').v4(), req.usuario.empresa_id, loja_id, data, tipo || 'feriado');
  } catch (e) { /* já existe */ }
  res.status(201).json({ mensagem: 'Dia marcado.' });
});

// DELETE /vendas/calendario/:id — supervisão remove
router.delete('/calendario/:id', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  db.prepare('DELETE FROM dias_nao_uteis WHERE id=? AND empresa_id=?').run(req.params.id, req.usuario.empresa_id);
  res.json({ mensagem: 'Removido.' });
});

// ─────────── Indicadores comerciais por META + lançamento de realizado ───────────
// Lista vendedores ativos da loja (para mostrar todos de uma vez)
// (renomeada de vendedoresDaLoja: havia COLISÃO com a função de 4 args acima, que
//  retorna colaborador_id/peso — a redeclaração sobrescrevia a outra em todo o arquivo.)
function vendedoresSimples(empresaId, lojaId) {
  return db.prepare(`SELECT id, nome FROM colaboradores WHERE empresa_id=? AND loja_id=? AND funcao_id='func-vendedor' AND ativo=1 ORDER BY nome`).all(empresaId, lojaId);
}

// GET /vendas/indicador-metas?loja_id=&mes=&ano= — meta da loja e do colaborador por indicador
router.get('/indicador-metas', (req, res) => {
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const lojaId = req.query.loja_id || req.usuario.loja_id;
  const eid = req.usuario.empresa_id;
  const indicadores = pesosVendedor(eid).map(c => {
    const ml = db.prepare(`SELECT meta_valor, unidade FROM indicador_metas WHERE empresa_id=? AND loja_id=? AND indicador=? AND mes=? AND ano=? AND escopo='loja'`).get(eid, lojaId, c.indicador, mes, ano);
    const mc = db.prepare(`SELECT meta_valor, unidade FROM indicador_metas WHERE empresa_id=? AND loja_id=? AND indicador=? AND mes=? AND ano=? AND escopo='colaborador'`).get(eid, lojaId, c.indicador, mes, ano);
    return {
      indicador: c.indicador, label: c.label, peso: c.peso,
      meta_loja: ml?.meta_valor ?? '', meta_colaborador: mc?.meta_valor ?? '',
      unidade: mc?.unidade || ml?.unidade || 'percentual',
    };
  });
  res.json({ mes, ano, loja_id: lojaId, indicadores });
});

// POST /vendas/indicador-metas — define meta de loja e/ou colaborador de um indicador
// body: { loja_id, mes, ano, indicador, unidade, meta_loja, meta_colaborador }
router.post('/indicador-metas', exigePerfil('Gerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const eid = req.usuario.empresa_id;
  const { loja_id, indicador, unidade } = req.body;
  const hoje = new Date();
  const mes = parseInt(req.body.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.body.ano) || hoje.getFullYear();
  if (!loja_id || !indicador) return res.status(400).json({ erro: 'Loja e indicador obrigatórios.' });
  const un = ['percentual', 'unidade', 'reais'].includes(unidade) ? unidade : 'percentual';
  const upsert = (escopo, valor) => {
    if (valor === '' || valor === null || valor === undefined) return;
    db.prepare(`INSERT INTO indicador_metas (id,empresa_id,loja_id,indicador,mes,ano,escopo,meta_valor,unidade,criado_em)
      VALUES (?,?,?,?,?,?,?,?,?,datetime('now'))
      ON CONFLICT(empresa_id,loja_id,indicador,mes,ano,escopo) DO UPDATE SET meta_valor=excluded.meta_valor, unidade=excluded.unidade`)
      .run(uuidv4(), eid, loja_id, indicador, mes, ano, escopo, Number(valor), un);
  };
  upsert('loja', req.body.meta_loja);
  upsert('colaborador', req.body.meta_colaborador);
  res.json({ mensagem: 'Meta do indicador salva.' });
});

// ── Config da loja: marcação de Farmácia Popular (afeta o indicador PBM) ─────
router.get('/loja-config', (req, res) => {
  const lojaId = req.query.loja_id || req.usuario.loja_id;
  const l = db.prepare('SELECT tem_farmacia_popular FROM lojas WHERE id=?').get(lojaId) || {};
  res.json({ loja_id: lojaId, tem_farmacia_popular: !!l.tem_farmacia_popular });
});
router.post('/loja-config', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const { loja_id, tem_farmacia_popular } = req.body;
  if (!loja_id) return res.status(400).json({ erro: 'Loja obrigatória.' });
  db.prepare('UPDATE lojas SET tem_farmacia_popular=? WHERE id=?').run(tem_farmacia_popular ? 1 : 0, loja_id);
  res.json({ mensagem: 'Loja atualizada.' });
});

// ── Cadernos de oferta que alimentam o indicador "Campanhas" ─────────────────
// GET /vendas/cadernos-oferta — lista os cadernos do ERP (para escolher). Cache COMPARTILHADO
// (wrapCache, sem keyUser): mesmo caminho que a tela de Competições usa, e o último snapshot salvo
// serve qualquer usuário quando o ERP cai (resposta vem com cache:{stale, atualizado_em}). (Joe 2026-12-10)
// SWR + teto de 12s: depois que a lista carrega 1x, aparece SEMPRE na hora (último salvo) e atualiza por
// baixo — ERP no ar ou não. Sem snapshot ainda, espera no máx. 12s (o ERP oscilando leva 60–80s em
// fallback e o proxy derruba a conexão = "Network Error"). Mata a assimetria Gamificação×Supervisão. (Joe 2026-12-10)
router.get('/cadernos-oferta', _wrapCache('cadernos-oferta', { deadlineMs: 12000, swr: true })(async req =>
  ({ cadernos: await indicadoresErp.listarCadernosOferta(req.query.desde) })));
// Auto-inclui na seleção de Campanhas os cadernos com VIGÊNCIA no mês atual que ainda não estão lá e
// que NÃO foram tirados pelo usuário (campanha_cadernos_excluidos). ERP fora → não mexe. (Joe 2026-12-11)
async function sincronizarCadernosMes(eid) {
  let vig;
  const h = new Date();
  try { vig = await indicadoresErp.cadernosVigentesMes(h.getMonth() + 1, h.getFullYear()); }
  catch (_) { return; }
  if (!vig || !vig.length) return;
  const excl = new Set(db.prepare('SELECT caderno_id FROM campanha_cadernos_excluidos WHERE empresa_id=?').all(eid).map(r => r.caderno_id));
  const pres = new Set(db.prepare('SELECT caderno_id FROM campanha_cadernos WHERE empresa_id=?').all(eid).map(r => r.caderno_id));
  const ins = db.prepare('INSERT OR IGNORE INTO campanha_cadernos (id,empresa_id,caderno_id,nome) VALUES (?,?,?,?)');
  const tx = db.transaction(() => {
    for (const c of vig) { const id = String(c.id); if (!excl.has(id) && !pres.has(id)) ins.run(uuidv4(), eid, id, c.nome || null); }
  });
  tx();
}

// GET /vendas/campanha-cadernos — cadernos selecionados (que contam no indicador Campanhas).
// Auto-inclui os vigentes no mês (mantendo os que você tirou de fora). Marca `auto` = vigente no mês.
router.get('/campanha-cadernos', async (req, res) => {
  const eid = req.usuario.empresa_id;
  await sincronizarCadernosMes(eid);
  let vigIds = new Set();
  try { const h = new Date(); (await indicadoresErp.cadernosVigentesMes(h.getMonth() + 1, h.getFullYear())).forEach(c => vigIds.add(String(c.id))); } catch (_) { /* ERP fora */ }
  const rows = db.prepare('SELECT caderno_id, nome FROM campanha_cadernos WHERE empresa_id=? ORDER BY nome').all(eid);
  res.json({ selecionados: rows.map(r => ({ ...r, auto: vigIds.has(String(r.caderno_id)) })) });
});
// POST /vendas/campanha-cadernos { cadernos: [{id, nome}] } — substitui a seleção. Um caderno vigente no
// mês que você TIRAR da lista é lembrado como excluído (não volta sozinho); se reincluir, sai da exclusão.
router.post('/campanha-cadernos', exigePerfil('Gerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), async (req, res) => {
  const eid = req.usuario.empresa_id;
  const lista = Array.isArray(req.body.cadernos) ? req.body.cadernos : [];
  const idsNaLista = new Set(lista.filter(c => c && c.id != null).map(c => String(c.id)));
  let vig = [];
  try { const h = new Date(); vig = await indicadoresErp.cadernosVigentesMes(h.getMonth() + 1, h.getFullYear()); } catch (_) { /* ERP fora: não mexe nas exclusões */ }
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM campanha_cadernos WHERE empresa_id=?').run(eid);
    const ins = db.prepare('INSERT OR IGNORE INTO campanha_cadernos (id,empresa_id,caderno_id,nome) VALUES (?,?,?,?)');
    for (const c of lista) { if (c && c.id != null) ins.run(uuidv4(), eid, String(c.id), c.nome || null); }
    const insEx = db.prepare('INSERT OR IGNORE INTO campanha_cadernos_excluidos (empresa_id, caderno_id) VALUES (?,?)');
    const delEx = db.prepare('DELETE FROM campanha_cadernos_excluidos WHERE empresa_id=? AND caderno_id=?');
    for (const c of vig) { const id = String(c.id); if (idsNaLista.has(id)) delEx.run(eid, id); else insEx.run(eid, id); }
  });
  tx();
  res.json({ mensagem: 'Cadernos do indicador Campanhas atualizados.', total: lista.length });
});

// GET /vendas/indicador-realizado?loja_id=&mes=&ano= — todos os vendedores × indicadores (realizado + nota proporcional)
router.get('/indicador-realizado', async (req, res) => {
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const lojaId = req.query.loja_id || req.usuario.loja_id;
  const eid = req.usuario.empresa_id;
  await indicadoresErp.prewarmIndicadoresVendedores(lojaId, mes, ano); // vitaminas/identificação/campanhas do ERP
  await trivioPdv.prewarmPdv(mes, ano); // PDV+ (Taxa de Conversão) da Trivio
  const temCadernos = indicadoresErp.cadernosSelecionados().length > 0;
  const inds = pesosVendedor(eid).map(c => ({
    indicador: c.indicador, label: c.label, peso: c.peso,
    // vem automático (não editável). 'campanha' só é auto com cadernos; 'cadastro' (PDV+) vem da Trivio.
    auto_erp: c.indicador === 'campanha' ? temCadernos
      : c.indicador === 'cadastro' ? trivioPdv.habilitado()
      : indicadoresErp.INDICADORES_ERP.has(c.indicador),
    auto_fonte: c.indicador === 'cadastro' ? 'Trivio' : 'ERP',
    meta_colaborador: metaColaboradorInd(eid, lojaId, c.indicador, mes, ano) ?? null,
    unidade: db.prepare(`SELECT unidade FROM indicador_metas WHERE empresa_id=? AND loja_id=? AND indicador=? AND mes=? AND ano=? AND escopo='colaborador'`).get(eid, lojaId, c.indicador, mes, ano)?.unidade || 'percentual',
  }));
  const colaboradores = vendedoresSimples(eid, lojaId).map(v => {
    const valores = {};
    inds.forEach(i => {
      const real = realizadoInd(eid, v.id, i.indicador, mes, ano);
      const nota = calc.notaIndicador(i.indicador, real, i.meta_colaborador);
      valores[i.indicador] = { realizado: real, nota };
    });
    return { colaborador_id: v.id, nome: v.nome, valores };
  });
  res.json({ mes, ano, loja_id: lojaId, indicadores: inds, colaboradores });
});

// POST /vendas/indicador-lancamentos — lança o realizado de um período (total) para vários colaboradores
// body: { loja_id, data_inicio, data_fim, lancamentos: [{ colaborador_id, indicador, valor }] }
router.post('/indicador-lancamentos', exigePerfil('Gerente', 'Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const eid = req.usuario.empresa_id;
  const { loja_id, data_inicio, data_fim, lancamentos = [] } = req.body;
  if (!loja_id || !data_inicio || !lancamentos.length) return res.status(400).json({ erro: 'Loja, data e lançamentos obrigatórios.' });
  const d = new Date(data_inicio + 'T00:00:00');
  const mes = d.getMonth() + 1, ano = d.getFullYear();
  const ins = db.prepare(`INSERT INTO indicador_lancamentos (id,empresa_id,loja_id,colaborador_id,indicador,mes,ano,data_inicio,data_fim,valor,criado_por,criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`);
  let n = 0;
  for (const l of lancamentos) {
    if (!l.colaborador_id || !l.indicador || l.valor === '' || l.valor === null || l.valor === undefined) continue;
    ins.run(uuidv4(), eid, loja_id, l.colaborador_id, l.indicador, mes, ano, data_inicio, data_fim || data_inicio, Number(l.valor), req.usuario.id);
    n++;
  }
  res.json({ mensagem: `${n} lançamento(s) registrado(s). Avaliação atualizada automaticamente.`, lancados: n });
});

// GET /vendas/metas-grupos?loja_id=&mes=&ano= — modo (geral/grupo) e grupos com meta de cada vendedor
router.get('/metas-grupos', (req, res) => {
  const hoje = new Date();
  const mes = parseInt(req.query.mes) || hoje.getMonth() + 1;
  const ano = parseInt(req.query.ano) || hoje.getFullYear();
  const lojaId = req.query.loja_id || req.usuario.loja_id;
  const eid = req.usuario.empresa_id;
  const colaboradores = vendedoresSimples(eid, lojaId).map(v => {
    const m = db.prepare(`SELECT id, modo FROM metas WHERE empresa_id=? AND colaborador_id=? AND mes=? AND ano=?`).get(eid, v.id, mes, ano);
    const grupos = m && m.modo === 'grupo'
      ? db.prepare(`SELECT g.grupo, g.valor_meta FROM meta_grupos g WHERE g.meta_id=?`).all(m.id).map(g => g.grupo)
      : [];
    return { colaborador_id: v.id, nome: v.nome, modo: m?.modo || 'geral', grupos };
  });
  res.json({ mes, ano, loja_id: lojaId, grupos_disponiveis: GRUPOS_VENDA, colaboradores });
});

module.exports = router;

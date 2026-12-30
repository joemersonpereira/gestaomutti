// Helpers compartilhados de vendedor: pesos, metas, realizado por indicador e a
// "fotografia" do vendedor no período (vendido, meta, nota, premiações).
// Usado por routes/vendas.js e routes/painel.js — mantém a MESMA lógica de premiação
// no ranking, na premiação da equipe (supervisor) e no painel do gerente.
const db = require('../db/connection');
const calc = require('./calculosVendas');
const vendasErp = require('./vendasErp');
const indicadoresErp = require('./indicadoresErp');
const trivioPdv = require('./trivioPdv');
const conduta = require('./conduta');

// Carrega pesos dos indicadores do vendedor (config por empresa)
function pesosVendedor(empresaId) {
  return db.prepare(`
    SELECT indicador, label, peso, ordem FROM config_indicadores
    WHERE empresa_id = ? AND funcao_id = 'func-vendedor' AND ativo = 1
    ORDER BY ordem
  `).all(empresaId);
}

// Meta do indicador no escopo 'colaborador' (igual para todos) — usada na avaliação automática
function metaColaboradorInd(empresaId, lojaId, indicador, mes, ano) {
  return db.prepare(`SELECT meta_valor FROM indicador_metas WHERE empresa_id=? AND loja_id=? AND indicador=? AND mes=? AND ano=? AND escopo='colaborador'`)
    .get(empresaId, lojaId, indicador, mes, ano)?.meta_valor;
}

// Realizado do mês de um colaborador num indicador.
// Vitaminas, Identificação, PBM e Campanhas vêm AUTOMÁTICOS do ERP (cache pré-aquecido pela rota);
// os demais indicadores (Pdv+) continuam manuais (indicador_lancamentos).
function realizadoInd(empresaId, colaboradorId, indicador, mes, ano) {
  if (indicador === 'conduta') return conduta.nota(empresaId, colaboradorId, mes, ano);
  if (indicadoresErp.INDICADORES_ERP.has(indicador)) {
    const col = db.prepare('SELECT loja_id FROM colaboradores WHERE id=?').get(colaboradorId);
    let v = col && indicadoresErp.indicadorVendedorSync(col.loja_id, mes, ano, colaboradorId, indicador);
    // Perdão PBM (Joe 2026-12-30): o valor EXIBIDO (Supervisão e Portal CPF) também tem que refletir
    // o perdão — itens perdoados contam como passados → aderência sobe (p/ 100% se tudo foi perdoado).
    if (indicador === 'pbm' && col) {
      const aj = indicadoresErp.pbmAderenciaAjustadaSync(empresaId, col.loja_id, mes, ano, colaboradorId);
      if (aj && aj.perdoados > 0 && aj.aderencia_ajustada != null) v = aj.aderencia_ajustada;
    }
    if (v !== undefined && v !== null && v !== false) return v;
  }
  // PDV+ (Taxa de Conversão de sugestões) vem AUTOMÁTICO da Trivio (cache pré-aquecido pela rota)
  if (indicador === 'cadastro') {
    const v = trivioPdv.pdvConversaoSync(colaboradorId, mes, ano);
    if (v !== null && v !== undefined) return v;
  }
  return db.prepare(`SELECT COALESCE(SUM(valor),0) v FROM indicador_lancamentos WHERE empresa_id=? AND colaborador_id=? AND indicador=? AND mes=? AND ano=?`)
    .get(empresaId, colaboradorId, indicador, mes, ano).v;
}

// Indicadores DESLIGADOS para um colaborador (Joe 2026-12-30, item 7). Ausência = todos ativos.
// Só a gestão de pessoas edita; vale no Acompanhamento/premiação E no Portal (mesmo caminho).
function indicadoresExcluidos(empresaId, colaboradorId) {
  try {
    const rows = db.prepare('SELECT indicador FROM vendedor_indicador_excluido WHERE empresa_id=? AND colaborador_id=?').all(empresaId, colaboradorId);
    return new Set(rows.map(r => r.indicador));
  } catch (_) { return new Set(); }
}

// Ratios (0–1) por indicador a partir de realizado÷meta (avaliação proporcional automática)
function ratiosIndicadores(empresaId, lojaId, colaboradorId, mes, ano) {
  const overrides = {};
  const excl = indicadoresExcluidos(empresaId, colaboradorId);
  for (const c of pesosVendedor(empresaId)) {
    if (excl.has(c.indicador)) continue; // indicador desligado p/ esta pessoa: não conta nem trava
    // Conduta (Joe 2026-12-08): começa em 100 e o supervisor lança ocorrências que
    // baixam a nota; meta fixa 100, sem meta cadastrada. Entra na trava dos 5%.
    if (c.indicador === 'conduta') {
      overrides.conduta = calc.ratioIndicador('conduta', conduta.nota(empresaId, colaboradorId, mes, ano), 100);
      continue;
    }
    const meta = metaColaboradorInd(empresaId, lojaId, c.indicador, mes, ano);
    // indicador normal sem meta não pontua; invertido (encomendas) usa teto padrão
    if (!meta && !calc.INDICADORES_INVERTIDOS.has(c.indicador)) continue;
    let real = realizadoInd(empresaId, colaboradorId, c.indicador, mes, ano);
    // Perdão PBM (Joe 2026-12-08): itens que o supervisor perdoou contam como passados,
    // então a trava usa a aderência JÁ ajustada (via+perdoados)/eleg.
    if (c.indicador === 'pbm') {
      const aj = indicadoresErp.pbmAderenciaAjustadaSync(empresaId, lojaId, mes, ano, colaboradorId);
      if (aj && aj.perdoados > 0 && aj.aderencia_ajustada != null) real = aj.aderencia_ajustada;
    }
    const r = calc.ratioIndicador(c.indicador, real, meta);
    if (r != null) overrides[c.indicador] = r;
  }
  return overrides;
}

// Faixas de premiação de vitaminas cadastradas (R$/un por quantidade). Vazio → usa padrão.
function faixasVitaminas(empresaId) {
  return db.prepare('SELECT min_un AS min, valor FROM premiacao_vitaminas WHERE empresa_id=? ORDER BY min_un').all(empresaId);
}

// Monta a fotografia de um vendedor no período (vendido, meta, nota, premiações)
function fotoVendedor(empresaId, lojaId, mes, ano, vendedor, somaPesos, metaLoja, pesos) {
  const faixasVit = faixasVitaminas(empresaId);
  const cfgPrem = require('./premiacaoConfig').getVendedor(empresaId);
  // Vendido AO VIVO do ERP (cache pré-aquecido pela rota); fallback: tabela local.
  const vendido = vendasErp.totalVendedorMesSync(vendedor.colaborador_id, mes, ano);

  // dias não úteis (feriados/fechados) definidos pela supervisão, para a divisão diária
  const feriados = db.prepare(`SELECT data FROM dias_nao_uteis WHERE empresa_id=? AND loja_id=?
    AND CAST(strftime('%m', data) AS INTEGER)=? AND CAST(strftime('%Y', data) AS INTEGER)=?`)
    .all(empresaId, lojaId, mes, ano).map(r => r.data);

  const meta = calc.metaIndividual(metaLoja, vendedor.peso, somaPesos);
  const superMeta = Math.round(meta * 1.05);
  const pctMeta = calc.pct(vendido, meta);
  const pctSuper = calc.pct(vendido, superMeta);

  // Indicadores do mês
  const indRows = db.prepare(`
    SELECT indicador, avaliacao, valor_num FROM indicadores_vendedor
    WHERE colaborador_id = ? AND mes = ? AND ano = ?
  `).all(vendedor.colaborador_id, mes, ano);
  const avaliacoes = {};
  let vitUnid = 0;
  indRows.forEach(r => { avaliacoes[r.indicador] = r.avaliacao; if (r.indicador === 'vitaminas') vitUnid = r.valor_num; });
  // Unidades de vitaminas para a premiação: usa o ERP (cache pré-aquecido) quando disponível.
  const vitErp = indicadoresErp.indicadorVendedorSync(lojaId, mes, ano, vendedor.colaborador_id, 'vitaminas');
  if (vitErp !== undefined && vitErp !== null) vitUnid = vitErp;
  const overridesInd = ratiosIndicadores(empresaId, lojaId, vendedor.colaborador_id, mes, ano);
  const nota = calc.calcNotaIndicadores(avaliacoes, pesos, overridesInd);
  // Trava da premiação: cada indicador (identificação/vitaminas/PBM/campanhas) precisa
  // chegar à tolerância da sua meta; senão o vendedor cai para o piso (3%). (Joe 2026-12-05)
  const indOk = calc.travaIndicadoresOk(overridesInd, (cfgPrem?.tol ?? 90) / 100);

  // ── Perfumista: meta e premiação só sobre os GRUPOS de foco dela (Joe 2026-12-05) ──
  // Os grupos e a meta vêm da META DELA (metas.modo='perfumista', grupos_sel) — mesma
  // fonte do acompanhamento em /metas/minhas — NÃO de config nova nem de rateio por peso.
  // A meta dos grupos é apurada com a MESMA premissa dos indicadores (realizado÷meta, com
  // tolerância via indOk). Premiação sobre essas vendas = faixa própria (piso 1%/meta
  // 1,5%/super 2%, cadastrável); e o plano "Premiação" (líquido) fica TRAVADO no piso.
  let perfumista = null;
  let premiacaoPctFinal = calc.premiacaoVendas(pctMeta, pctSuper, indOk, cfgPrem);
  if (vendedor.eh_perfumista) {
    const cfgPerf = require('./premiacaoConfig').getPerfumista(empresaId);
    premiacaoPctFinal = cfgPerf.premiacao_fixa; // plano "Premiação" sempre travado no piso p/ a perfumista
    // meta da perfumista no período (valor em R$). Os GRUPOS vêm da cadeia única:
    // cadastro da pessoa → seletor PADRÃO da empresa → meta antiga → [perfumaria,vitaminas].
    const metaP = db.prepare(`SELECT valor_meta, valor_super_meta, grupos_sel FROM metas
        WHERE empresa_id=? AND colaborador_id=? AND mes=? AND ano=? AND modo='perfumista'
        ORDER BY criado_em DESC LIMIT 1`).get(empresaId, vendedor.colaborador_id, mes, ano);
    const grupos = require('./gruposVenda').resolverGruposPerfumista(empresaId, vendedor.colaborador_id, metaP && metaP.grupos_sel);
    const mapa = vendasErp.mapaGruposVendedoresLojaMesSync(lojaId, mes, ano);
    const meuG = (mapa[vendedor.colaborador_id] && mapa[vendedor.colaborador_id].grupos) || {};
    const vendaGrupos = grupos.reduce((a, g) => a + (Number(meuG[g]) || 0), 0);
    const metaGrupos = metaP ? (metaP.valor_meta || 0) : 0;
    const superGrupos = metaP ? (metaP.valor_super_meta || Math.round((metaP.valor_meta || 0) * 1.05)) : 0;
    const pctMetaGrupos = calc.pct(vendaGrupos, metaGrupos);
    const pctSuperGrupos = calc.pct(vendaGrupos, superGrupos);
    const premGruposPct = metaP ? calc.premiacaoPerfumistaGrupos(pctMetaGrupos, pctSuperGrupos, indOk, cfgPerf) : 0;
    perfumista = {
      tem_meta: !!metaP,
      grupos,
      venda_grupos: vendaGrupos,
      meta_grupos: metaGrupos,
      super_grupos: superGrupos,
      falta_grupos: Math.max(0, metaGrupos - vendaGrupos),
      pct_meta_grupos: pctMetaGrupos,
      pct_super_grupos: pctSuperGrupos,
      premiacao_grupos_pct: premGruposPct,
      premiacao_grupos_valor: Math.round(vendaGrupos * premGruposPct) / 100,
      premiacao_fixa_pct: cfgPerf.premiacao_fixa,
      faixas: { piso: cfgPerf.piso, meta: cfgPerf.meta, sup: cfgPerf.sup },
      indicadores_trava_ok: indOk,
    };
  }

  const conquistas = db.prepare(`SELECT COUNT(*) as n FROM certificados WHERE colaborador_id = ?`).get(vendedor.colaborador_id).n;

  return {
    colaborador_id: vendedor.colaborador_id,
    nome: vendedor.nome,
    peso: vendedor.peso,
    vendido,
    meta,
    super_meta: superMeta,
    falta_meta: Math.max(0, meta - vendido),
    pct_meta: pctMeta,
    pct_super: pctSuper,
    ritmo_meta_dia: calc.ritmoPonderado(meta, vendido, mes, ano, feriados),
    ritmo_super_dia: calc.ritmoPonderado(superMeta, vendido, mes, ano, feriados),
    nota_indicadores: nota,
    indicadores_ok: calc.indicadoresOk(avaliacoes),
    avaliacoes,
    vitaminas_unidades: vitUnid,
    premiacao_pct: premiacaoPctFinal,
    indicadores_trava_ok: indOk,
    eh_perfumista: !!vendedor.eh_perfumista,
    perfumista,
    premiacao_vitamina_un: calc.premiacaoVitaminas(vitUnid, faixasVit),
    premiacao_vitamina_total: calc.premiacaoVitaminas(vitUnid, faixasVit) * vitUnid,
    conquistas,
  };
}

// Remove só os VALORES TOTAIS da meta (vendedor vê % e "quanto vender hoje", nunca o total)
function ocultarValores(foto) {
  const { meta, super_meta, falta_meta, ...resto } = foto;
  return { ...resto, valores_ocultos: true };
}

// Carrega vendedores de uma loja com seus pesos (da tabela metas, tipo 'auto')
function vendedoresDaLoja(empresaId, lojaId, mes, ano) {
  return db.prepare(`
    SELECT c.id as colaborador_id, c.nome, COALESCE(m.peso, 1.0) as peso,
           COALESCE(c.perfumista, 0) as eh_perfumista
    FROM colaboradores c
    LEFT JOIN metas m ON m.colaborador_id = c.id AND m.mes = ? AND m.ano = ? AND m.loja_id = ?
    WHERE c.empresa_id = ? AND c.loja_id = ? AND c.ativo = 1
      AND (c.funcao_id = 'func-vendedor' OR m.colaborador_id IS NOT NULL)
    ORDER BY c.nome
  `).all(mes, ano, lojaId, empresaId, lojaId);
}

function metaLojaDoPeriodo(empresaId, lojaId, mes, ano) {
  const m = db.prepare(`
    SELECT valor_meta, valor_super_meta, status_aprovacao FROM metas
    WHERE empresa_id = ? AND loja_id = ? AND colaborador_id IS NULL AND mes = ? AND ano = ?
    ORDER BY criado_em DESC LIMIT 1
  `).get(empresaId, lojaId, mes, ano);
  return m || null;
}

module.exports = {
  pesosVendedor, metaColaboradorInd, realizadoInd, ratiosIndicadores, indicadoresExcluidos,
  faixasVitaminas, fotoVendedor, ocultarValores, vendedoresDaLoja, metaLojaDoPeriodo,
};

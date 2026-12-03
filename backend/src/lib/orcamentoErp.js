// orcamentoErp.js — leitura do ERP A7 (SOMENTE SELECT) para o módulo Orçamento.
// A verba de cada loja é a conta corrente "Orçamento - <loja>" (tipo C). O ESCRITÓRIO credita
// (Entrada de Transferência) e o GERENTE gasta (Lançamento de Saída / Pagamento de Conta).
// Por loja: verba (créditos) × gasto (débitos) × saldo. ERP SOMENTE LEITURA.
const { erpQuery } = require('../db/erp');

const BASE_FROM = `
  FROM movimentacaocontacorrente m
  JOIN contacorrente cc ON cc.id = m.contacorrenteid AND cc.status='A' AND cc.nome ILIKE 'Or_amento%'
  JOIN tipomovimentacaocontacorrente tm ON tm.id = m.tipomovimentacaocontacorrenteid`;

// Plano de contas do gasto: 1º pelo lançamento financeiro direto (saída/lançamento manual); se o gasto
// foi BAIXADO pelo Contas a Pagar (movimento "Pagamento de Conta"), o lançamento não tem plano — ele
// mora na DUPLICATA (contapagar.planocontasid). Puxa via a ponte retiradapgtocontapagar →
// itempgtocontapagar → contapagar. (Joe 2026-12-03: o orçamento tem que trazer o plano do ERP.)
// A retirada pode ligar ao ITEM pago (itempgtocontapagarid) OU só ao LOTE de pagamento (pgtocontapagarid,
// quando o lançamento quita várias contas de uma vez) — cobre os dois. Se a duplicata estiver SEM plano
// (o comprador às vezes esquece de escolher), p2.nome fica null → a tela mostra "— sem plano —".
const PLANO_LATERAL = `
  LEFT JOIN LATERAL (SELECT p.nome FROM lancamentofinanceiro lf JOIN planocontas p ON p.id=lf.planocontasid WHERE lf.movimentacaocontacorrenteid=m.id LIMIT 1) pl ON TRUE
  LEFT JOIN LATERAL (
    SELECT p2.nome FROM retiradapgtocontapagar rpc
    JOIN itempgtocontapagar ipc ON (ipc.id = rpc.itempgtocontapagarid OR (rpc.itempgtocontapagarid IS NULL AND ipc.pgtocontapagarid = rpc.pgtocontapagarid))
    JOIN contapagar cp ON cp.id = ipc.contapagarid
    JOIN planocontas p2 ON p2.id = cp.planocontasid
    WHERE rpc.movimentacaocontacorrenteid = m.id
    ORDER BY ipc.valorpagamento DESC NULLS LAST LIMIT 1) cpp ON TRUE`;
const PLANO_EXPR = `COALESCE(pl.nome, cpp.nome)`;

function periodo(params, de, ate, alias = 'm.datahora') {
  let w = '';
  if (de) { params.push(de); w += ` AND ${alias} >= $${params.length}::date`; }
  if (ate) { params.push(ate); w += ` AND ${alias} < ($${params.length}::date + interval '1 day')`; }
  return w;
}

// Resumo por conta orçamentária (loja): verba e gasto DO PERÍODO (mês), mas SALDO = all-time (soma de
// TODOS os movimentos da conta) — é assim que o Alpha 7 mostra o "Saldo" da conta, então bate com o ERP.
// (O saldoinicial NÃO entra — conferido: o Saldo do ERP é a soma dos movimentos.) Sem HAVING: conta sem
// gasto no mês ainda aparece com o saldo.
async function orcamentoResumo(unis, { de, ate } = {}) {
  const params = [unis];
  const pf = periodo(params, de, ate); // período aplicado SÓ em verba/gasto/n_gastos (via FILTER)
  return erpQuery(`
    SELECT cc.id AS conta_id, cc.nome AS conta, cc.unidadenegocioid AS loja_erp,
      COALESCE(SUM(m.valor) FILTER (WHERE tm.credito${pf}),0) AS verba,
      COALESCE(ABS(SUM(m.valor) FILTER (WHERE NOT tm.credito${pf})),0) AS gasto,
      COALESCE(SUM(m.valor),0) AS saldo,
      COUNT(*) FILTER (WHERE NOT tm.credito${pf}) AS n_gastos
    ${BASE_FROM}
    WHERE cc.unidadenegocioid = ANY($1::bigint[])
    GROUP BY cc.id, cc.nome, cc.unidadenegocioid
    ORDER BY cc.nome`, params);
}

// Movimento detalhado de uma ou mais contas orçamentárias.
async function orcamentoMovimento(unis, { de, ate, contas } = {}) {
  const params = [unis]; let w = `cc.unidadenegocioid = ANY($1::bigint[])`;
  const lista = (Array.isArray(contas) ? contas : String(contas || '').split(',')).map(c => String(c).trim()).filter(Boolean);
  if (lista.length) { params.push(lista); w += ` AND cc.id = ANY($${params.length}::bigint[])`; }
  w += periodo(params, de, ate);
  return erpQuery(`
    SELECT m.id::text AS mov_id, to_char(m.datahora,'YYYY-MM-DD') AS data, cc.nome AS conta, cc.unidadenegocioid AS loja_erp,
      tm.descricao AS tipo, tm.credito, m.valor, m.descricao, m.numerodocumento,
      COALESCE(pu.nome, u.login) AS usuario, ${PLANO_EXPR} AS plano_contas
    ${BASE_FROM}
    LEFT JOIN usuario u ON u.id = m.usuarioid LEFT JOIN pessoa pu ON pu.id = u.pessoaid
    ${PLANO_LATERAL}
    WHERE ${w}
    ORDER BY m.datahora DESC LIMIT 2000`, params);
}

// Despesas (débitos) lançadas na conta "Orçamento - <loja>" em UM dia (data = fechamento).
// Cada item traz o id do movimento do Alpha 7 (mov_id) p/ ligar à comprovação (anexo) da tesouraria.
async function orcamentoDespesasDia(unis, { data } = {}) {
  if (!data) return [];
  const params = [unis, data];
  return erpQuery(`
    SELECT m.id::text AS mov_id, to_char(m.datahora,'YYYY-MM-DD') AS data,
      to_char(m.datahora,'HH24:MI') AS hora, cc.unidadenegocioid AS loja_erp, cc.nome AS conta,
      ABS(m.valor) AS valor, m.descricao, m.numerodocumento,
      COALESCE(pu.nome, u.login) AS usuario, ${PLANO_EXPR} AS plano_contas
    ${BASE_FROM}
    LEFT JOIN usuario u ON u.id = m.usuarioid LEFT JOIN pessoa pu ON pu.id = u.pessoaid
    ${PLANO_LATERAL}
    WHERE cc.unidadenegocioid = ANY($1::bigint[]) AND NOT tm.credito
      AND m.datahora >= $2::date AND m.datahora < ($2::date + interval '1 day')
    ORDER BY m.datahora`, params);
}

// Gastos agrupados por plano de contas (categoria) — para o BI.
async function orcamentoPorPlano(unis, { de, ate } = {}) {
  const params = [unis]; let w = `cc.unidadenegocioid = ANY($1::bigint[])` + periodo(params, de, ate);
  return erpQuery(`
    SELECT COALESCE(${PLANO_EXPR},'— sem plano —') AS plano,
      ABS(SUM(m.valor)) AS total, COUNT(*) AS n
    ${BASE_FROM}
    ${PLANO_LATERAL}
    WHERE ${w} AND NOT tm.credito
    GROUP BY COALESCE(${PLANO_EXPR},'— sem plano —') ORDER BY total DESC LIMIT 40`, params);
}

module.exports = { orcamentoResumo, orcamentoMovimento, orcamentoPorPlano, orcamentoDespesasDia };

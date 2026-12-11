// lib/pilaresSeed.js — SEMENTE pura (sem dependência de banco) dos pilares/indicadores do Gerente.
// Usada pelo setup.js (para popular as tabelas) e pelo lib/pilares.js (fallback).
// Composição REAL (Joe 2026-12-11): os indicadores que a empresa de fato usa, distribuídos nos 4 pilares.
// Os comerciais (identificacao/pbm/vitaminas/campanha/cadastro/conduta) têm nota = média da loja (média
// dos vendedores, mesma conta da tela de vendas). Filipeta/Vencidos/Transferências = acompanhamento.
const DEFAULT_PILARES = [
  { id: 'resultado', nome: 'Resultado', cor: '#185FA5', peso: 30, indicadores: [
    { id: 'identificacao', nome: 'Identificação do cliente', min: 90, fonte: 'live', acao: 'Identificação abaixo da meta — reforçar captação de CPF/cliente no caixa.' },
    { id: 'pbm', nome: 'PBM', min: 75, fonte: 'live', acao: 'PBM abaixo da meta — treinar a equipe no passo a passo dos convênios.' },
    { id: 'vitaminas', nome: 'Vitaminas', min: 80, fonte: 'live', acao: null },
    { id: 'campanha', nome: 'Campanhas', min: 80, fonte: 'live', acao: null },
  ] },
  { id: 'performance', nome: 'Performance', cor: '#3B6D11', peso: 30, indicadores: [
    { id: 'cadastro', nome: 'Pdv+ (conversão)', min: 80, fonte: 'live', acao: 'Conversão de sugestões PDV+ baixa — treinar a equipe no oferecimento.' },
    { id: 'filipeta', nome: 'Filipeta (conversão)', min: 70, fonte: 'live', acao: 'Conversão das filipetas abaixo do aceitável — alinhar oferta e divulgação.' },
  ] },
  { id: 'qualidade', nome: 'Qualidade', cor: '#856404', peso: 25, indicadores: [
    { id: 'conduta', nome: 'Conduta', min: 95, fonte: 'live', acao: 'Ocorrências de conduta no mês — acompanhar com a equipe.' },
    { id: 'vencidos', nome: 'Produtos vencidos (perda %)', min: 85, fonte: 'live', acao: 'Perda por vencimento acima do aceitável — girar/remanejar os itens vencendo.' },
    { id: 'cancelamentos', nome: 'Cancelamentos (% vendas)', min: 85, fonte: 'live', acao: 'Cancelamentos acima da meta — verificar operadores e situações fora do horário.' },
    { id: 'estornos', nome: 'Estornos (% vendas)', min: 90, fonte: 'live', acao: 'Estornos acima da meta — revisar processo de pagamento/cartão.' },
    { id: 'erros_cartao', nome: 'Erros de cartão (% vendas)', min: 85, fonte: 'live', acao: 'Trocas de forma de pagamento acima da meta — treinar operadores na modalidade correta.' },
  ] },
  { id: 'organizacao', nome: 'Organização', cor: '#3C3489', peso: 15, indicadores: [
    { id: 'pedidos_transf', nome: 'Pedidos de transferência', min: 85, fonte: 'live', acao: 'Pedidos de transferência atrasados — cobrar a separação/finalização.' },
    { id: 'transf_pendentes', nome: 'Transferências pendentes', min: 85, fonte: 'live', acao: 'Transferências em execução atrasadas — finalizar o recebimento no ERP.' },
  ] },
];

module.exports = { DEFAULT_PILARES };

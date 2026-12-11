// lib/indicadoresCatalogo.js — catálogo dos indicadores EXISTENTES que o sistema já calcula para os
// pilares do gerente. Os `id` são EXATAMENTE as chaves do mapa `live` do calcularGerente (painel.js):
// vincular um indicador ao pilar = criar um `indicadores_def` com ESTE id e fonte 'live', e aí a nota
// sai automática. Serve pro cadastro de Pilares oferecer uma LISTA pronta (em vez de nome digitado) e
// pra marcar como "sem fonte" os indicadores antigos que não existem mais. (Joe 2026-12-11)
const CATALOGO_PILARES = [
  // ── Indicadores REAIS usados hoje (compõem os pilares por padrão) ──
  { id: 'identificacao', nome: 'Identificação do cliente', descr: '% de vendas com cliente identificado — média da loja (vendedores).' },
  { id: 'pbm', nome: 'PBM', descr: '% PBM/convênio — média da loja (vendedores).' },
  { id: 'vitaminas', nome: 'Vitaminas', descr: 'Unidades de Vitaminas vs. meta — média da loja (vendedores).' },
  { id: 'campanha', nome: 'Campanhas', descr: 'Unidades dos cadernos de campanha vs. meta — média da loja.' },
  { id: 'cadastro', nome: 'Pdv+ (conversão)', descr: 'Taxa de conversão de sugestões — média da loja (vendedores).' },
  { id: 'filipeta', nome: 'Filipeta (conversão)', descr: 'Conversão das filipetas (Trivio) × valor aceitável cadastrado.' },
  { id: 'conduta', nome: 'Conduta', descr: 'Conduta (ocorrências) — média da loja (vendedores).' },
  { id: 'vencidos', nome: 'Produtos vencidos (perda %)', descr: '% de perda por vencimento × meta de Compras (vencido_perda_max).' },
  { id: 'pedidos_transf', nome: 'Pedidos de transferência', descr: '% de pedidos de transferência no prazo (meta de dias de Compras).' },
  { id: 'transf_pendentes', nome: 'Transferências pendentes', descr: '% de transferências em execução no prazo (Suporte).' },
  { id: 'cancelamentos', nome: 'Cancelamentos (% vendas)', descr: '% de vendas canceladas × meta de Tesouraria.' },
  { id: 'estornos', nome: 'Estornos (% vendas)', descr: '% de estornos × meta de Tesouraria.' },
  { id: 'erros_cartao', nome: 'Erros de cartão (% vendas)', descr: '% de trocas de forma de pagamento × meta de Tesouraria.' },
  // ── Outros que o sistema também calcula (disponíveis p/ vincular, se quiser) ──
  { id: 'meta_vendas', nome: 'Meta de vendas', descr: 'Venda da loja vs. a meta do mês.' },
  { id: 'metas_equipe', nome: 'Metas da equipe', descr: '% de vendedores que bateram a meta.' },
  { id: 'generico', nome: 'Genéricos', descr: 'Indicador de genéricos do vendedor.' },
  { id: 'encomendas', nome: 'Encomendas', descr: 'Encomendas pendentes.' },
  { id: 'auditoria', nome: 'Auditoria do supervisor', descr: 'Nota das auditorias do mês.' },
  { id: 'nps', nome: 'Pesquisa de satisfação', descr: 'Avaliação dos clientes (QR/NPS).' },
  { id: 'checklist', nome: 'Checklist diário', descr: 'Média dos checklists (check-in/out).' },
  { id: 'tarefas_prazo', nome: 'Tarefas no prazo', descr: '% de tarefas concluídas no prazo.' },
  { id: 'farmaceutico', nome: 'Avaliação — Farmacêutico', descr: 'Avaliação da função farmacêutico.' },
  { id: 'estagiarios', nome: 'Avaliação — Estagiários', descr: 'Avaliação da função estagiário.' },
  { id: 'conferencia', nome: 'Conferência de mercadorias', descr: 'Recebimento/conferência (conferente).' },
  { id: 'ocorrencias_rh', nome: 'Ocorrências de RH', descr: 'Ocorrências de RH zeradas.' },
  { id: 'caixa', nome: 'Caixa', descr: 'Nota do caixa (diferença/kits).' },
  { id: 'limpeza', nome: 'Limpeza mensal', descr: 'Checklist da categoria limpeza.' },
  { id: 'disciplina', nome: 'Disciplina operacional', descr: 'Faltas de reposição (ponto).' },
];
const IDS = new Set(CATALOGO_PILARES.map(c => c.id));
const existe = id => IDS.has(id);
module.exports = { CATALOGO_PILARES, existe };

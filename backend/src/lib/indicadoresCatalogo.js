// lib/indicadoresCatalogo.js — catálogo dos indicadores EXISTENTES que o sistema já calcula para os
// pilares do gerente. Os `id` são EXATAMENTE as chaves do mapa `live` do calcularGerente (painel.js):
// vincular um indicador ao pilar = criar um `indicadores_def` com ESTE id e fonte 'live', e aí a nota
// sai automática. Serve pro cadastro de Pilares oferecer uma LISTA pronta (em vez de nome digitado) e
// pra marcar como "sem fonte" os indicadores antigos que não existem mais. (Joe 2026-12-11)
const CATALOGO_PILARES = [
  { id: 'meta_vendas', nome: 'Meta de vendas', descr: 'Venda da loja vs. a meta do mês.' },
  { id: 'metas_equipe', nome: 'Metas da equipe', descr: '% de vendedores que bateram a meta.' },
  { id: 'vitaminas', nome: 'Vitaminas vendidas', descr: 'Unidades do plano Vitaminas (ERP), média dos vendedores.' },
  { id: 'pbm', nome: 'PBM / identificação', descr: '% de vendas com cliente identificado (ERP).' },
  { id: 'generico', nome: 'Genéricos', descr: 'Indicador de genéricos do vendedor.' },
  { id: 'pdvplus', nome: 'PDV+ (conversão)', descr: 'Taxa de conversão de sugestões (Trivio).' },
  { id: 'campanhas_cumpridas', nome: 'Campanhas (comprovação)', descr: 'Campanhas comprovadas pela loja.' },
  { id: 'campanhas_ciencia', nome: 'Campanhas (ciência)', descr: 'Ciência das campanhas pela loja.' },
  { id: 'acoes_loja', nome: 'Ações de loja', descr: 'Ações da loja comprovadas.' },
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

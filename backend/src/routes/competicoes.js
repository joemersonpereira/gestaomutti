// routes/competicoes.js — Gamificação FASE 2: competições/ranking (Joe 2026-12-05).
// FATIA 1: CRUD do cadastro (criar/listar/editar/excluir/mudar status). A apuração ao vivo
// do ERP e o pódio visual (ranking por vendedor/gerente) vêm na FATIA 2.
// Schema: migration 438_competicao.js (premio_config é JSON por modelo — nada de valor fixo no código).
const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../db/connection');
const { auth, exigePerfil } = require('../middleware/auth');
const vendasErp = require('../lib/vendasErp');
const { lerStale: cacheLerStale, gravar: cacheGravar, comMeta: cacheComMeta } = require('../lib/erpCache');

router.use(auth);

const VINCULOS = ['laboratorio', 'marca', 'fornecedor', 'produto', 'grupo_remarcacao', 'caderno', 'livre'];
const ESCOPOS = ['loja', 'rede'];
const PUBLICOS = ['vendedor', 'gerente', 'ambos'];
const MEDIDAS = ['unidades', 'valor', 'crescimento']; // crescimento = % de crescimento da venda vs. período-base (lojas de tamanhos diferentes competem justo)
const MODELOS = ['podio', 'por_unidade', 'meta_un_valor', 'pct_valor', 'meta_rs_valor', 'meta_cresc_valor'];
const STATUS = ['rascunho', 'ativa', 'encerrada'];

// normaliza premio_config conforme o modelo (descarta lixo, garante números)
function normConfig(modelo, cfg) {
  cfg = cfg || {};
  if (modelo === 'podio') {
    const pos = Array.isArray(cfg.posicoes) ? cfg.posicoes : [];
    return { posicoes: pos.map(p => ({ pos: Number(p.pos) || 0, valor: Number(p.valor) || 0, brinde: p.brinde ? String(p.brinde).trim().slice(0, 120) : '' })).filter(p => p.pos > 0).sort((a, b) => a.pos - b.pos) };
  }
  if (modelo === 'por_unidade') return { valor: Number(cfg.valor) || 0 };
  if (modelo === 'meta_un_valor') return { un: Number(cfg.un) || 0, valor: Number(cfg.valor) || 0 };
  if (modelo === 'pct_valor') return { pct: Number(cfg.pct) || 0 };
  if (modelo === 'meta_rs_valor') return { rs: Number(cfg.rs) || 0, valor: Number(cfg.valor) || 0 };
  if (modelo === 'meta_cresc_valor') return { pct: Number(cfg.pct) || 0, valor: Number(cfg.valor) || 0 }; // cresceu >= pct% → valor
  return {};
}

function saida(r) {
  if (!r) return r;
  let cfg = {};
  try { cfg = r.premio_config ? JSON.parse(r.premio_config) : {}; } catch { cfg = {}; }
  return { ...r, premio_config: cfg, lojas_sel: r.lojas_sel ? r.lojas_sel.split(',').filter(Boolean) : [], min_para_valer: r.min_para_valer != null ? Number(r.min_para_valer) : null };
}

// GET /competicoes — lista as competições da empresa (filtro opcional ?status=)
router.get('/', (req, res) => {
  const { empresa_id } = req.usuario;
  const status = STATUS.includes(req.query.status) ? req.query.status : null;
  const rows = status
    ? db.prepare('SELECT * FROM competicao WHERE empresa_id=? AND status=? ORDER BY criado_em DESC').all(empresa_id, status)
    : db.prepare('SELECT * FROM competicao WHERE empresa_id=? ORDER BY criado_em DESC').all(empresa_id);
  res.json({ competicoes: rows.map(saida) });
});

// GET /competicoes/minhas — competições ATIVAS e VIGENTES p/ o colaborador logado (página do vendedor).
// Filtra por status='ativa', hoje dentro do período, e loja do colaborador no escopo (lojas_sel vazio = todas).
router.get('/minhas', router.minhasHandler = (req, res) => {
  const { empresa_id, loja_id } = req.usuario;
  const hoje = new Date().toISOString().slice(0, 10);
  const rows = db.prepare(`SELECT * FROM competicao WHERE empresa_id=? AND status='ativa'
      AND (periodo_ini IS NULL OR periodo_ini <= ?) AND (periodo_fim IS NULL OR periodo_fim >= ?)
      ORDER BY periodo_fim ASC`).all(empresa_id, hoje, hoje);
  const minhas = rows.map(saida).filter(c => !c.lojas_sel.length || c.lojas_sel.includes(loja_id));
  res.json({ competicoes: minhas });
});

// GET /competicoes/:id
router.get('/:id', (req, res) => {
  const r = db.prepare('SELECT * FROM competicao WHERE id=? AND empresa_id=?').get(req.params.id, req.usuario.empresa_id);
  if (!r) return res.status(404).json({ erro: 'Competição não encontrada.' });
  res.json(saida(r));
});

function montarCampos(body) {
  const vinculo_tipo = VINCULOS.includes(body.vinculo_tipo) ? body.vinculo_tipo : 'livre';
  const escopo = ESCOPOS.includes(body.escopo) ? body.escopo : 'loja';
  const publico = PUBLICOS.includes(body.publico) ? body.publico : 'vendedor';
  const medida = MEDIDAS.includes(body.medida) ? body.medida : 'unidades';
  const premio_modelo = MODELOS.includes(body.premio_modelo) ? body.premio_modelo : 'podio';
  const lojas_sel = Array.isArray(body.lojas_sel) ? body.lojas_sel.filter(Boolean).join(',') : (body.lojas_sel || '');
  return {
    nome: String(body.nome || '').trim(),
    vinculo_tipo,
    vinculo_ref: body.vinculo_ref ? String(body.vinculo_ref) : null,
    vinculo_label: body.vinculo_label ? String(body.vinculo_label) : null,
    escopo, publico, medida,
    periodo_ini: body.periodo_ini || null,
    periodo_fim: body.periodo_fim || null,
    base_ini: body.base_ini || null, // período-base retroativo (só p/ medida 'crescimento')
    base_fim: body.base_fim || null,
    premio_modelo,
    premio_config: JSON.stringify(normConfig(premio_modelo, body.premio_config)),
    lojas_sel,
    min_para_valer: (body.min_para_valer === '' || body.min_para_valer == null) ? null : (Number(body.min_para_valer) || 0),
    status: STATUS.includes(body.status) ? body.status : 'rascunho',
  };
}

// POST /competicoes — cria (gestão)
router.post('/', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const c = montarCampos(req.body);
  if (!c.nome) return res.status(400).json({ erro: 'Informe o nome da competição.' });
  if (!c.periodo_ini || !c.periodo_fim) return res.status(400).json({ erro: 'Informe o período (início e fim).' });
  const id = uuidv4();
  db.prepare(`INSERT INTO competicao
    (id, empresa_id, nome, vinculo_tipo, vinculo_ref, vinculo_label, escopo, publico, medida, periodo_ini, periodo_fim, base_ini, base_fim, premio_modelo, premio_config, lojas_sel, min_para_valer, status, criado_por)
    VALUES (@id,@empresa_id,@nome,@vinculo_tipo,@vinculo_ref,@vinculo_label,@escopo,@publico,@medida,@periodo_ini,@periodo_fim,@base_ini,@base_fim,@premio_modelo,@premio_config,@lojas_sel,@min_para_valer,@status,@criado_por)`)
    .run({ id, empresa_id: req.usuario.empresa_id, criado_por: req.usuario.id, ...c });
  res.json({ mensagem: 'Competição criada.', ...saida(db.prepare('SELECT * FROM competicao WHERE id=?').get(id)) });
});

// PATCH /competicoes/:id — edita (gestão)
router.patch('/:id', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const atual = db.prepare('SELECT * FROM competicao WHERE id=? AND empresa_id=?').get(req.params.id, req.usuario.empresa_id);
  if (!atual) return res.status(404).json({ erro: 'Competição não encontrada.' });
  const c = montarCampos({ ...atual, premio_config: (() => { try { return JSON.parse(atual.premio_config || '{}'); } catch { return {}; } })(), lojas_sel: atual.lojas_sel, ...req.body });
  if (!c.nome) return res.status(400).json({ erro: 'Informe o nome da competição.' });
  db.prepare(`UPDATE competicao SET nome=@nome, vinculo_tipo=@vinculo_tipo, vinculo_ref=@vinculo_ref, vinculo_label=@vinculo_label,
    escopo=@escopo, publico=@publico, medida=@medida, periodo_ini=@periodo_ini, periodo_fim=@periodo_fim, base_ini=@base_ini, base_fim=@base_fim,
    premio_modelo=@premio_modelo, premio_config=@premio_config, lojas_sel=@lojas_sel, min_para_valer=@min_para_valer, status=@status WHERE id=@id`)
    .run({ id: req.params.id, ...c });
  res.json({ mensagem: 'Competição atualizada.', ...saida(db.prepare('SELECT * FROM competicao WHERE id=?').get(req.params.id)) });
});

// DELETE /competicoes/:id — exclui (gestão)
router.delete('/:id', exigePerfil('Supervisor', 'Gestor Geral', 'Diretor Geral'), (req, res) => {
  const r = db.prepare('DELETE FROM competicao WHERE id=? AND empresa_id=?').run(req.params.id, req.usuario.empresa_id);
  if (!r.changes) return res.status(404).json({ erro: 'Competição não encontrada.' });
  res.json({ mensagem: 'Competição excluída.' });
});

// GET /competicoes/aux/fabricantes?q= — busca laboratórios/marcas (fabricante) p/ o seletor
router.get('/aux/fabricantes', async (req, res) => {
  res.json({ itens: await vendasErp.buscarFabricantes(req.query.q || '') });
});
// GET /competicoes/aux/produtos?q= — busca produto por descrição/código
router.get('/aux/produtos', async (req, res) => {
  res.json({ itens: await vendasErp.buscarProdutos(req.query.q || '') });
});
// GET /competicoes/aux/grupos-remarcacao?q= — busca grupo de remarcação
router.get('/aux/grupos-remarcacao', async (req, res) => {
  res.json({ itens: await vendasErp.buscarGruposRemarcacao(req.query.q || '') });
});

// GET /competicoes/:id/ranking — apura o pódio/ranking ao vivo do ERP (vendedor e/ou gerente)
router.get('/:id/ranking', router.rankingHandler = async (req, res) => {
  const emp = req.usuario.empresa_id;
  const r = db.prepare('SELECT * FROM competicao WHERE id=? AND empresa_id=?').get(req.params.id, emp);
  if (!r) return res.status(404).json({ erro: 'Competição não encontrada.' });
  // Cache de resiliência (Joe 2026-12-14): quando o ERP cai, a apuração vinha com card de erro e a aba
  // ficava cega. Agora salva cada apuração boa e, se o ERP estiver fora, serve a ÚLTIMA salva (avisada),
  // igual ao Acompanhamento. Snapshot por competição (chave estável, sem a data).
  const q = { id: req.params.id };
  const servirSalvo = () => { try { const st = cacheLerStale('comp-rank', emp, q); if (st) { res.json(cacheComMeta(st.payload, { atualizado_em: st.atualizado_em, deCache: true, stale: true, erro: 'ERP indisponível' })); return true; } } catch (_) { /* sem snapshot */ } return false; };
  try {
    const rank = await vendasErp.competicaoRanking(saida(r));
    const payload = { competicao: saida(r), ...rank };
    // ERP fora: a função não lança — devolve rank.erro "Falha ao apurar no ERP". Serve o último salvo.
    if (rank.erro && /Falha ao apurar no ERP/i.test(rank.erro)) { if (servirSalvo()) return; return res.json(payload); }
    if (!rank.erro) { const at = cacheGravar('comp-rank', emp, q, payload); return res.json(cacheComMeta(payload, { atualizado_em: at, deCache: false })); }
    return res.json(payload); // erro de configuração (fornecedor/crescimento/sem seleção): mostra a mensagem, não cacheia
  } catch (e) { if (servirSalvo()) return; res.status(500).json({ erro: e.message }); }
});

module.exports = router;

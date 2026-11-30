// escalaTrabalho.js — rota do módulo Escala de Trabalho (5x2/6x1). Cadastros (fatia 1).
// Gerador, alertas e previsão de férias entram nas próximas fatias.
const express = require('express');
const router = express.Router();
const { auth, exigePerfil } = require('../middleware/auth');
const esc = require('../lib/escalaTrabalho');
const gen = require('../lib/escalaGerador');
const al = require('../lib/escalaAlertas');

router.use(auth);
const GESTAO = ['Diretor Geral', 'Gestor Geral', 'RH', 'Supervisor', 'Gerente', 'Subgerente'];
const emp = req => req.usuario.empresa_id;
const ok = (res, fn) => { try { res.json(fn()); } catch (e) { res.status(400).json({ erro: e.message }); } };

// opções/listas base
router.get('/opcoes', (req, res) => ok(res, () => ({
  cidades: esc.cidades(emp(req)), funcoes: esc.FUNCOES_ESCALA, dias: esc.DIAS,
})));

// lojas (config por dia)
router.get('/lojas', (req, res) => ok(res, () => ({ lojas: esc.listarLojas(emp(req), req.query.cidade || undefined) })));
router.put('/lojas/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarLoja(emp(req), req.params.id, req.body)));

// pessoas (vêm de colaboradores; aqui só a config de escala)
router.get('/pessoas', (req, res) => ok(res, () => ({ pessoas: esc.listarPessoas(emp(req), req.query.cidade || undefined) })));
router.put('/pessoas/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarPessoa(emp(req), req.params.id, req.body)));

// férias
router.get('/ferias', (req, res) => ok(res, () => ({ ferias: esc.listarFerias(emp(req)) })));
router.post('/ferias', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarFerias(emp(req), req.body)));
router.delete('/ferias/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.excluirFerias(emp(req), req.params.id)));

// feriados (+ situação por loja)
router.get('/feriados', (req, res) => ok(res, () => ({ feriados: esc.listarFeriados(emp(req), req.query.ano || undefined) })));
router.post('/feriados', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.salvarFeriado(emp(req), req.body)));
router.delete('/feriados/:id', exigePerfil(...GESTAO), (req, res) => ok(res, () => esc.excluirFeriado(emp(req), req.params.id)));

// regras (parâmetros editáveis)
router.get('/regras', (req, res) => ok(res, () => ({ regras: esc.getRegra(emp(req)) })));
router.put('/regras', exigePerfil(...GESTAO), (req, res) => ok(res, () => ({ regras: esc.salvarRegra(emp(req), req.body) })));

// ── grade: gerar / ler / alertas / ajuste manual / previsão de férias ─────────────────────
const CAM = (req, k) => req.query[k] || (req.body && req.body[k]);
const alvo = req => ({ cidade: CAM(req, 'cidade'), ano: Number(CAM(req, 'ano')), mes: Number(CAM(req, 'mes')) });

router.post('/gerar', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const a = alvo(req); if (!a.cidade || !a.ano || !a.mes) throw new Error('cidade, ano e mês são obrigatórios');
  return gen.gerar(emp(req), a.cidade, a.ano, a.mes, { iteracoes: Number(req.body.iteracoes) || undefined, manterManuais: req.body.manterManuais !== false });
}));
router.get('/grade', (req, res) => ok(res, () => {
  const a = alvo(req); const g = gen.carregarGrade(emp(req), a.cidade, a.ano, a.mes);
  return g ? { temGrade: true, gerado_em: g.gerado_em, ...g.payload } : { temGrade: false };
}));
router.get('/alertas', (req, res) => ok(res, () => { const a = alvo(req); return al.alertas(emp(req), a.cidade, a.ano, a.mes); }));
router.put('/grade/ajuste', exigePerfil(...GESTAO), (req, res) => ok(res, () => {
  const a = alvo(req); return gen.ajusteManual(emp(req), a.cidade, a.ano, a.mes, req.body);
}));
router.get('/previsao-ferias', (req, res) => ok(res, () => al.previsaoFerias(emp(req), req.query.cidade, Number(req.query.ano))));

module.exports = router;

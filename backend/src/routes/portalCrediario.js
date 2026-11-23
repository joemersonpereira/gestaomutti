// portalCrediario.js — PORTAL PÚBLICO (sem login) do crediário: a pessoa captada no evento abre o link
// (token) e preenche a ficha + anexa os documentos. A gestão revisa pelo CRM (aba Captação). Joe 2026-11-23.
const express = require('express');
const router = express.Router();
const leads = require('../lib/eventoLeads');

// Dados mínimos pra tela saber de quem é o link (nome convidado, evento) e se já foi enviado.
router.get('/publico/:token', (req, res) => {
  const p = leads.publico(req.params.token);
  if (!p) return res.status(404).json({ erro: 'Link inválido ou expirado.' });
  res.json(p);
});

// Envio da ficha + documentos (base64). Reenvio sobrescreve enquanto a gestão não fechar.
router.post('/publico/:token', (req, res) => {
  try { res.status(201).json(leads.salvarFicha(req.params.token, req.body || {})); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});

// ── Link de captação PÚBLICO (sem login): o balcão do evento capta contatos sem ter conta. ──
router.get('/captar/:token', (req, res) => {
  const info = leads.captacaoInfo(req.params.token);
  if (!info) return res.status(404).json({ erro: 'Link inválido.' });
  res.json(info);
});
router.post('/captar/:token', (req, res) => {
  try { res.status(201).json(leads.captarPublico(req.params.token, req.body || {})); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});

module.exports = router;

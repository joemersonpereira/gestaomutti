require('dotenv').config();
const express = require('express');
const cors = require('cors');

// Rede de segurança: um erro assíncrono não tratado (ex.: ECONNRESET de IMAP/ERP) NÃO pode
// derrubar o sistema inteiro. Loga e segue — o servidor continua no ar.
process.on('uncaughtException', (e) => { console.error('[uncaughtException]', e && e.message ? e.message : e); });
process.on('unhandledRejection', (e) => { console.error('[unhandledRejection]', e && e.message ? e.message : e); });

const app = express();
const PORT = process.env.PORT || 3001;

// Middlewares globais
app.use(cors({ origin: '*', methods: ['GET','POST','PUT','PATCH','DELETE'] }));
app.use(express.json({ limit: '12mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));

// Log de requisições em desenvolvimento
if (process.env.NODE_ENV === 'development') {
  app.use((req, res, next) => {
    console.log(`${new Date().toLocaleTimeString('pt-BR')} ${req.method} ${req.path}`);
    next();
  });
}

// Rotas
app.use('/api/auth', require('./routes/auth'));
app.use('/api/tarefas', require('./routes/tarefas'));
app.use('/api/colaboradores', require('./routes/colaboradores'));
app.use('/api/folgas', require('./routes/folgas'));
app.use('/api/assinaturas', require('./routes/assinaturas'));
app.use('/api/escala', require('./routes/escala'));
app.use('/api/escala-trabalho', require('./routes/escalaTrabalho'));
app.use('/api/ocorrencias', require('./routes/ocorrencias'));
app.use('/api/operacional', require('./routes/operacional'));
app.use('/api/pilares', require('./routes/pilares'));
app.use('/api/referencias', require('./routes/referencias'));
app.use('/api/indicadores', require('./routes/indicadores'));
app.use('/api/regras', require('./routes/regras'));
app.use('/api/acessos', require('./routes/acessos'));
app.use('/api/colab-indicadores', require('./routes/colabIndicadores'));
app.use('/api/capacitacao', require('./routes/capacitacao'));
app.use('/api/caixa', require('./routes/caixa'));
app.use('/api/vendas', require('./routes/vendas'));
app.use('/api/metas', require('./routes/metas'));
app.use('/api/competicoes', require('./routes/competicoes'));
app.use('/api/painel', require('./routes/painel'));
app.use('/api/checklist', require('./routes/checklist'));
app.use('/api/avaliacao-admin', require('./routes/avaliacaoAdmin'));
app.use('/api/auditoria', require('./routes/auditoria'));
app.use('/api/avaliacoes', require('./routes/avaliacoes'));
app.use('/api/marketing', require('./routes/marketing'));
app.use('/api/meu-rh', require('./routes/meurh'));
app.use('/api/aprovacoes', require('./routes/aprovacoes'));
app.use('/api/certificados', require('./routes/certificados'));
app.use('/api/relatorios', require('./routes/relatorios'));
app.use('/api/config', require('./routes/config'));
app.use('/api/satisfacao', require('./routes/satisfacao'));
app.use('/api/devolucoes', require('./routes/devolucoes'));
app.use('/api/recebimento', require('./routes/recebimento'));
app.use('/api/documentos', require('./routes/documentos'));
app.use('/api/mural', require('./routes/mural'));
app.use('/api/faltas', require('./routes/faltas'));
app.use('/api/autocadastro', require('./routes/autocadastro'));
app.use('/api/mercado', require('./routes/mercado'));
app.use('/api/beneficios', require('./routes/beneficios'));
app.use('/api/pontos', require('./routes/pontos'));
app.use('/api/desligamentos', require('./routes/desligamentos'));
app.use('/api/painel-rh', require('./routes/painelRh'));
app.use('/api/avisos', require('./routes/avisos'));
app.use('/api/clima', require('./routes/clima'));
app.use('/api/pesquisas', require('./routes/pesquisas'));
app.use('/api/kudos', require('./routes/kudos'));
app.use('/api/compras', require('./routes/compras'));
app.use('/api/faturamento', require('./routes/faturamento'));
app.use('/api/precificacao', require('./routes/precificacao'));
app.use('/api/suporte-loja', require('./routes/suporteLoja'));
app.use('/api/meu-setor-area', require('./routes/meuSetorArea'));
app.use('/api/setor-obs', require('./routes/setorObs'));
app.use('/api/hoptodesk', require('./routes/hoptodesk'));
app.use('/api/crm', require('./routes/crm'));
app.use('/api/financeiro', require('./routes/financeiro'));
app.use('/api/tesouraria', require('./routes/tesouraria'));
app.use('/api/diretoria', require('./routes/diretoria'));
app.use('/api/contas-receber', require('./routes/contasReceber'));
app.use('/api/convenio', require('./routes/convenio'));
app.use('/api/conciliacao-cartao', require('./routes/conciliacaoCartao'));
app.use('/api/entrega', require('./routes/entrega'));
app.use('/api/etiquetas', require('./routes/etiquetas'));
app.use('/api/mkt', require('./routes/mkt'));
app.use('/api/formulas', require('./routes/formulas'));
app.use('/api/patrimonio', require('./routes/patrimonio'));
app.use('/api/rhia', require('./routes/rhia'));
app.use('/api/pedemeia', require('./routes/pedemeia'));
app.use('/api/acordos', require('./routes/acordos'));
app.use('/api/trademkt', require('./routes/trademkt'));
app.use('/api/validacao-financeira', require('./routes/validacaoFinanceira'));
app.use('/api/premiacao-fechamento', require('./routes/premiacaoFechamento'));
app.use('/api/ponto', require('./routes/ponto'));
app.use('/api/pontorep', require('./routes/pontoRepp'));
app.use('/api/estagios', require('./routes/estagios'));
app.use('/api/estagio', require('./routes/estagioRh'));
app.use('/api/publico', require('./routes/publico'));
app.use('/api/credi', require('./routes/portalCrediario'));
app.use('/api/portal', require('./routes/portalCaixa'));
app.use('/api/suporte', require('./routes/suporte'));
app.use('/api/controladoria', require('./routes/controladoria'));
app.use('/api/contabilidade', require('./routes/contabilidade'));
app.use('/api/integracoes', require('./routes/integracoes'));
app.use('/api/servicos-farmaceuticos', require('./routes/servicosFarmaceuticos'));
app.use('/api/termos', require('./routes/termos'));
app.use('/api/email', require('./routes/email'));
app.use('/api/feiras', require('./routes/feiras'));
app.use('/api/botvendas', require('./routes/botvendas'));
app.use('/api/ecomm-conversao', require('./routes/ecommConversao'));

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', versao: '1.0.0', hora: new Date().toISOString() }));

// 404 apenas para rotas de API
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// Link curto do trade: /t/<codigo> → redireciona pro acompanhamento (link enxuto p/ WhatsApp).
app.get('/t/:codigo', (req, res, next) => {
  try {
    const db = require('./db/connection');
    const v = db.prepare('SELECT token FROM tmkt_vendas WHERE token_curto=? LIMIT 1').get(req.params.codigo);
    if (v && v.token) return res.redirect(302, '/trade.html?t=' + v.token + '&v=' + Date.now()); // &v= fura cache do navegador (trade.html não some mais em branco)
  } catch (e) { /* cai no SPA */ }
  next();
});

// ── Frontend em produção ──────────────────────────────────────────────
// Se existir o build do React, o backend serve a aplicação no mesmo endereço
// (serviço único). Qualquer rota que não seja /api devolve o index.html (SPA).
const path = require('path');
const fs = require('fs');
const buildDir = process.env.FRONTEND_BUILD_DIR || path.join(__dirname, '..', '..', 'frontend', 'build');
if (fs.existsSync(buildDir)) {
  // Assets com hash no nome podem ser cacheados forte; o index.html NUNCA (senão o navegador
  // fica preso numa versão velha da tela mesmo após novo build).
  app.use(express.static(buildDir, {
    setHeaders: (res, p) => { if (p.endsWith('.html')) res.set('Cache-Control', 'no-cache, no-store, must-revalidate'); },
  }));
  app.get(/^(?!\/api\/).*/, (req, res) => {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(buildDir, 'index.html'));
  });
  console.log(`🌐 Servindo frontend de: ${buildDir}`);
}

// Error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ erro: 'Erro interno do servidor.' });
});

app.listen(PORT, () => {
  console.log(`\n✅ Servidor Mutti rodando na porta ${PORT}`);
  console.log(`   http://localhost:${PORT}/api/health\n`);
});

// Popula as tarefas de encomendas pendentes logo após o boot (não bloqueia).
// Depois disso, o Painel do Gerente re-sincroniza sozinho (throttled a cada 15 min).
setTimeout(() => {
  try {
    const db = require('./db/connection');
    const { sincronizarEncomendas } = require('./lib/encomendasSync');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => sincronizarEncomendas(eid, true)
      .then(r => { if (r && r.ok) console.log(`[encomendas] ${eid}: ${r.criadas} criada(s), ${r.fechadas} encerrada(s), ${r.pendentes} pendente(s)`); })
      .catch(() => {}));
  } catch { /* ignora */ }
}, 8000);

// Sincroniza os ATENDIMENTOS do BotVendas (tempos do Online: 1ª resposta / atendimento) no boot e a
// cada 60 min — só se configurado no .env (BOTVENDAS_*). Assim os tempos ficam atualizados sozinhos.
setTimeout(function syncBotVendas() {
  const proximo = () => setTimeout(syncBotVendas, 60 * 60 * 1000);
  try {
    const api = require('./lib/botvendasApi');
    if (!api.habilitado()) return proximo();
    const sync = require('./lib/botvendasSync');
    const db = require('./db/connection');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => {
      sync.sincronizarAtendimentos(eid, { statuses: [4] })
        .then(r => { if (r && r.ok) { console.log(`[botvendas] ${eid}: ${r.sincronizados || 0} atendimento(s) sincronizado(s)`); return sync.processarConversas(eid, { limite: 60 }); } })
        .catch(() => {});
      // CSAT (satisfação) — fonte real da média de avaliação do Online. Incremental (só os novos).
      sync.sincronizarSatisfacao(eid, { dias: 30 })
        .then(r => { if (r && r.ok) console.log(`[botvendas] ${eid}: ${r.gravados || 0} avaliação(ões) CSAT (${r.periodo})`); })
        .catch(() => {});
      // VENDAS — finalizados de TODOS os setores (não só televendas) p/ encher venda/ticket/conversão
      // do Online. sectorIds:[] = sem filtro de setor. Upsert por order_id (não duplica).
      sync.sincronizarAtendimentos(eid, { statuses: [4], sectorIds: [], maxPaginas: 10 })
        .then(r => { if (r && r.ok) console.log(`[botvendas] ${eid}: ${r.sincronizados || 0} finalizado(s) (vendas, todos setores)`); })
        .catch(() => {});
    });
  } catch { /* ignora */ }
  proximo();
}, 15000);

// Backfill de CPF do ERP: preenche o CPF de quem tem vínculo (erp_pessoa_id/erp_usuario_id) mas
// está sem CPF. Idempotente — depois de preencher, as próximas execuções não acham candidatos.
// Correção única no boot (após 12s); dali em diante o sync do Alpha mantém.
setTimeout(() => {
  try {
    const db = require('./db/connection');
    const { backfillCpf } = require('./lib/syncColaboradoresErp');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => backfillCpf(eid)
      .then(r => { if (r && r.preenchidos) console.log(`[backfill-cpf] ${eid}: ${r.preenchidos} CPF(s) preenchido(s) do ERP`); })
      .catch(() => {}));
  } catch { /* ignora */ }
}, 12000);

// Caderno de oferta novo no ERP → tarefa de Marketing "criar filipeta" (Joe 2026-11-15).
// Roda no boot (após 20s) e a cada 3h. Idempotente (dedup por referência) — só cria p/ caderno novo.
function _syncCadernosFilipeta() {
  try {
    const db = require('./db/connection');
    const { sincronizarCadernosFilipeta } = require('./lib/crmCadernoFilipeta');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => sincronizarCadernosFilipeta(eid)
      .then(r => { if (r && r.criadas) console.log(`[caderno-filipeta] ${eid}: ${r.criadas} tarefa(s) de filipeta criada(s) p/ caderno novo`); })
      .catch(() => {}));
  } catch { /* ignora */ }
}
setTimeout(_syncCadernosFilipeta, 20000);
setInterval(_syncCadernosFilipeta, 3 * 60 * 60 * 1000);

// Atualização geral ÚNICA: importa os cadastros ativos do Alpha 7 que ainda não estão no app
// (idempotente, pula quem já existe; entram com a loja/função sugeridas do ERP, sem login).
// Guardada por flag em configuracoes — roda só 1x; depois o RH usa a tela de Conferência.
setTimeout(() => {
  try {
    const db = require('./db/connection');
    const { importar, reativarAtivosErp } = require('./lib/syncColaboradoresErp');
    const jaFez = db.prepare("SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave='alpha_sync_bootstrap2'");
    const marca = db.prepare("INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,'alpha_sync_bootstrap2','1') ON CONFLICT(empresa_id,chave) DO UPDATE SET valor='1'");
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => {
      if (jaFez.get(eid)) return;
      importar(eid)
        .then(async r => {
          if (r) console.log(`[alpha-import] ${eid}: ${r.importados} cadastro(s) importado(s) do Alpha 7`);
          const rr = await reativarAtivosErp(eid).catch(() => null);
          if (rr) console.log(`[alpha-reativar] ${eid}: ${rr.reativados} reativado(s) (ativos no ERP)`);
          try { marca.run(eid); } catch { /* */ }
        })
        .catch(() => {});
    });
  } catch { /* ignora */ }
}, 15000);

// Dono = Diretor Geral: garante no boot que o login do dono entre como Diretor Geral (o registro dele
// estava como Operador de Loja e a Supervisão/Painel da Gestão não apareciam). 1x por empresa, idempotente.
setTimeout(() => {
  try {
    const db = require('./db/connection');
    const { garantirDonoDiretor } = require('./lib/ownerSeed');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => { try { garantirDonoDiretor(eid); } catch (e) { console.error('[owner-seed]', eid, e.message); } });
  } catch { /* ignora */ }
}, 14000);

// Escala: semeia os HORÁRIOS-BASE + TURMAS (abertura/fechamento, mín. por função) a partir da planilha
// padrão embutida no deploy — "os turnos sobem sozinhos", sem upload manual (Joe 2026-12-09). 1x por
// empresa (flag própria), idempotente; só preenche o que está vazio, nunca sobrescreve edição da gestão.
setTimeout(() => {
  try {
    const db = require('./db/connection');
    const seed = require('./lib/escalaSeedHorario');
    const gen = require('./lib/escalaGerador');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    // Flag do GERADOR (independente do seed): bumpar quando a LÓGICA do gerador muda, pra regerar a grade
    // no boot SEM re-semear turmas. v2 (Joe 2026-12-10): volante só trabalha pra cobrir folga (acaba o
    // "turno fantasma"/sem cobertura). Regenera MANTENDO ajustes manuais (gerar c/ manterManuais) e sem
    // apagar a grade — só reotimiza as células não-travadas com o custo novo.
    // v3 (Joe 2026-12-12): roster de domingo semeado do quadro oficial + não-volante preso à base +
    // horário estável + "sem substituto" pela turma mínima. Flag nova força regenerar no boot.
    const GENFLAG = 'escala_grade_regen_v6'; // v6: Rio Real horários + turmas oficiais + rodízio de sábado (sistema) → regerar
    const dom = require('./lib/escalaDomingos');
    empresas.forEach(eid => {
      try {
        const seedNovo = !db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(eid, seed.FLAG);
        seed.semearSePreciso(eid);
        const regenFeito = !!db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(eid, GENFLAG);
        // Regenera quando o seed é novo (turmas novas) OU quando a lógica do gerador mudou (flag nova).
        if (seedNovo || !regenFeito) {
          const now = new Date(); const ano = now.getFullYear(); const mes = now.getMonth() + 1;
          const cidades = db.prepare(`SELECT DISTINCT l.cidade FROM esc_turma t JOIN lojas l ON l.id=t.loja_id
            WHERE t.empresa_id=? AND l.cidade IS NOT NULL`).all(eid).map(x => x.cidade);
          // semeia rodízio de domingo + sábado + folgas (do quadro oficial) antes de regenerar — só se ainda não tem.
          const sab = require('./lib/escalaSabados');
          const fer = require('./lib/escalaFeriados');
          const folgasImp = require('./lib/escalaFolgasImport');
          const rr = require('./lib/escalaRioReal');
          // Rio Real (loja nova): cadastra função/volante dos colaboradores ANTES de semear/regerar,
          // e deriva as turmas (Abertura/Fechamento) dos horários já cadastrados em prod.
          try { rr.semearPadraoSePreciso(eid); } catch (e) { console.error('[escala-riorreal-funcoes]', e.message); }
          try { rr.semearHorariosSePreciso(eid); } catch (e) { console.error('[escala-riorreal-horarios]', e.message); }
          try { rr.semearTurmasRioRealSePreciso(eid); } catch (e) { console.error('[escala-riorreal-turmas]', e.message); }
          try { rr.semearSabadoRioRealSePreciso(eid); } catch (e) { console.error('[escala-riorreal-sabado]', e.message); }
          // Farma Rocha (Inhambupe): re-marca os 37 (equipe espalhada) pra loja-farmarocha + funções + turmas oficiais.
          const fr = require('./lib/escalaFarmaRocha');
          try { fr.semearPadraoSePreciso(eid); } catch (e) { console.error('[escala-farmarocha-funcoes]', e.message); }
          try { fr.semearTurmasSePreciso(eid); } catch (e) { console.error('[escala-farmarocha-turmas]', e.message); }
          cidades.forEach(cid => {
            try { dom.semearPadraoSePreciso(eid, cid); } catch (e) { console.error('[escala-domingo-seed]', cid, e.message); }
            try { sab.semearPadraoSePreciso(eid, cid); } catch (e) { console.error('[escala-sabado-seed]', cid, e.message); }
            try { fer.semearPadraoSePreciso(eid, cid); } catch (e) { console.error('[escala-feriado-seed]', cid, e.message); }
            try { folgasImp.semearFolgasSePreciso(eid, cid); } catch (e) { console.error('[escala-folgas-seed]', cid, e.message); }
          });
          // folgas de Rio Real (lista inline, 1 folga/pessoa em dez/2026).
          try { folgasImp.semearFolgasRioRealSePreciso(eid); } catch (e) { console.error('[escala-folgas-riorreal]', e.message); }
          // recalcula as cidades DEPOIS dos seeds: pega lojas novas (Rio Real/Inhambupe) cujas turmas
          // acabaram de ser criadas neste boot — senão não entrariam na regeneração da grade.
          const cidadesRegen = db.prepare(`SELECT DISTINCT l.cidade FROM esc_turma t JOIN lojas l ON l.id=t.loja_id
            WHERE t.empresa_id=? AND l.cidade IS NOT NULL`).all(eid).map(x => x.cidade);
          cidadesRegen.forEach(cid => {
            try {
              gen.gerar(eid, cid, ano, mes, {}); // manterManuais=true: preserva células travadas pela gestão
              console.log(`[escala] grade ${cid} ${mes}/${ano} regerada no boot (lógica nova do gerador)`);
            } catch (e) { console.error('[escala-regen]', cid, e.message); }
          });
          db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?)
            ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(eid, GENFLAG, new Date().toISOString().slice(0, 10));
        }
      } catch (e) { console.error('[escala-seed]', eid, e.message); }
    });
  } catch { /* ignora */ }
}, 16000);

// Pendências de ponto (Tangerino): cria tarefa p/ o colaborador corrigir e desconta pontos a cada 24h sem correção.
// Roda no boot (após 20s) e a cada 1h.
function rodarPendenciasPonto() {
  try {
    const db = require('./db/connection');
    const { processar } = require('./lib/pontoPendencias');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => processar(eid)
      .then(r => { if (r && r.ok && (r.criadas || r.descontos)) console.log(`[ponto] ${eid}: ${r.criadas} tarefa(s), ${r.descontos} desconto(s) (${r.pontosDescontados} pts)`); })
      .catch(() => {}));
  } catch { /* ignora */ }
}
setTimeout(rodarPendenciasPonto, 20000);
setInterval(rodarPendenciasPonto, 3600 * 1000);

// Avaliação trimestral T&D: no início de cada trimestre abre a tarefa p/ gerente e subgerente.
// Roda no boot (após 30s) e a cada 12h (idempotente por trimestre/avaliador).
function rodarAvaliacaoTrimestral() {
  try {
    const db = require('./db/connection');
    const { abrirTrimestre } = require('./lib/avaliacaoTrimestral');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => { const r = abrirTrimestre(eid); if (r && r.ok && r.criadas) console.log(`[avaliacao-td] ${eid}: ${r.criadas} tarefa(s) de avaliação abertas (${r.trimestre}º tri/${r.ano})`); });
  } catch { /* ignora */ }
}
setTimeout(rodarAvaliacaoTrimestral, 30000);
setInterval(rodarAvaliacaoTrimestral, 12 * 3600 * 1000);

// E-mail → Tarefa: lê a caixa (IMAP) e cria tarefa p/ remetentes cadastrados. Roda no boot (após 40s) e a cada 5 min.
function rodarEmailInbox() {
  try {
    const { habilitado, sincronizar, sincronizarContas } = require('./lib/emailInbox');
    const db = require('./db/connection');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    // Conta padrão do grupo: cria tarefas de remetentes cadastrados + encadeia threads.
    if (habilitado()) {
      empresas.forEach(eid => sincronizar(eid)
        .then(r => { if (r && r.ok && r.criadas) console.log(`[email] ${eid}: ${r.criadas} tarefa(s) de e-mail criada(s) (${r.verificados} verificados)`); })
        .catch(() => {}));
    }
    // Contas próprias dos colaboradores: a RESPOSTA que volta na caixa deles cai na mesma tarefa.
    empresas.forEach(eid => sincronizarContas(eid)
      .then(r => { if (r && r.ok && r.anexadas) console.log(`[email] ${eid}: ${r.anexadas} resposta(s) anexada(s) de ${r.contas} conta(s) própria(s)`); })
      .catch(() => {}));
  } catch { /* ignora */ }
}
setTimeout(rodarEmailInbox, 40000);
setInterval(rodarEmailInbox, 3 * 60 * 1000);

// Retrato DIÁRIO da premiação às 15:00 (horário da Bahia): tira o monitor do "ao vivo" pesado.
// Grava o snapshot do mês corrente (puxarDoErp) 1x/dia após as 15h; e no boot se ainda não houver
// retrato. Não mexe em mês FECHADO nem em mês populado por Excel (base sem carimbo de retrato do ERP).
function rodarSnapshotPremiacao() {
  try {
    const db = require('./db/connection');
    const pf = require('./lib/premiacaoFechamento');
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]));
    const hoje = `${p.year}-${p.month}-${p.day}`, hora = Number(p.hour), mes = Number(p.month), ano = Number(p.year);
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => {
      try {
        if (pf.status(eid, mes, ano).fechado) return;                       // mês fechado: congelado, não mexe
        const temBase = db.prepare('SELECT 1 FROM premiacao_base WHERE empresa_id=? AND mes=? AND ano=? LIMIT 1').get(eid, mes, ano);
        const snapTs = db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(eid, `premiacao_snap_ts|${mes}|${ano}`);
        if (temBase && !snapTs) return;                                     // base veio do Excel (sem retrato do ERP): não sobrescrever
        const feito = db.prepare("SELECT valor FROM configuracoes WHERE empresa_id=? AND chave='premiacao_snap_dia'").get(eid);
        const jaHoje = feito && feito.valor === hoje;
        if (!((hora >= 15 && !jaHoje) || !temBase)) return;                 // 1x/dia após 15h, ou se ainda não há retrato
        pf.puxarDoErp(eid, { mes, ano }).then(r => {
          if (r && r.ok) console.log(`[premiacao-snapshot] ${eid}: ${r.linhas} linha(s) ${String(mes).padStart(2, '0')}/${ano}`);
          if (hora >= 15) db.prepare("INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,'premiacao_snap_dia',?) ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor").run(eid, hoje);
        }).catch(() => {});
      } catch { /* ignora por empresa */ }
    });
  } catch { /* ignora */ }
}
setTimeout(rodarSnapshotPremiacao, 25000);            // boot: garante um retrato inicial (tela leve)
setInterval(rodarSnapshotPremiacao, 10 * 60 * 1000); // checa a cada 10 min; roda 1x/dia após 15h

// Comprovação periódica das ações de trade EM VEICULAÇÃO: cria um lembrete (tarefa) quando a ação
// está há >7 dias sem foto de comprovação — pra dar credibilidade ao fornecedor de que está rodando.
function rodarComprovacaoTradePeriodica() {
  try {
    const db = require('./db/connection');
    const { gerarTarefa } = require('./routes/tarefas');
    const INTERVALO = 7; // dias
    const hoje = new Date().toISOString().slice(0, 10);
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => {
      const vends = db.prepare(`SELECT id, codigo, fornecedor_nome, loja_id, criado_por, vigencia_ini, vigencia_fim
        FROM tmkt_vendas WHERE empresa_id=? AND status='vigente' AND COALESCE(nao_ocupa,0)=0 AND COALESCE(uso_interno,0)=0`).all(eid);
      vends.forEach(v => {
        const ini = v.vigencia_ini ? String(v.vigencia_ini).slice(0, 10) : null;
        const fim = v.vigencia_fim ? String(v.vigencia_fim).slice(0, 10) : null;
        if (ini && ini > hoje) return;            // ainda não começou
        if (fim && fim < hoje) return;            // já acabou
        const ult = db.prepare("SELECT MAX(criado_em) m FROM tmkt_venda_briefing WHERE venda_id=? AND tipo='comprovacao'").get(v.id).m;
        const dias = ult ? Math.floor((Date.now() - new Date(ult).getTime()) / 864e5) : 999;
        if (dias < INTERVALO) return;             // comprovação recente, ok
        const temAberta = db.prepare("SELECT 1 FROM tarefas WHERE empresa_id=? AND origem='trade-comprovacao' AND referencia_id=? AND status<>'concluido' LIMIT 1").get(eid, v.id);
        if (temAberta) return;                    // já há um lembrete aberto
        gerarTarefa({ empresa_id: eid, loja_id: v.loja_id || null, tipo: 'tarefa', origem: 'trade-comprovacao', referencia_id: v.id,
          titulo: `📸 Comprovar a ação em veiculação — ${v.fornecedor_nome || ''} (${v.codigo || ''})`,
          descricao: `A ação está em veiculação e sem comprovação há ${ult ? dias + ' dias' : 'nenhum registro'}. Suba a foto da execução (Material & briefing → marque "comprovação") pra mostrar ao fornecedor que está rodando.`,
          responsavel_id: v.criado_por || null });
      });
    });
  } catch (e) { /* best-effort */ }
}
setTimeout(rodarComprovacaoTradePeriodica, 35000);
setInterval(rodarComprovacaoTradePeriodica, 12 * 3600 * 1000); // a cada 12h

// Gatilho automático do funil de prospecção (CRM de trade): a cada R$100 mil comprados de um
// fornecedor (volume do Alpha 7, janela de 365 dias) abre uma prospecção "automática" na coluna Novo
// pra alguém da gestão assumir e fazer contato. Na 1ª vez que vê o fornecedor, só grava a linha-base
// (não enxurrada de cards); depois, cada novo marco de 100k vira um card — mas nunca empilha se já há
// um card aberto (não ganho/perdido) pra aquele fornecedor.
function rodarGatilhoProspeccao() {
  try {
    const trademkt = require('./routes/trademkt');
    if (typeof trademkt.sincronizarProspeccoes !== 'function') return;
    trademkt.sincronizarProspeccoes()
      .then(r => { if (r && r.ok && r.criadas) console.log(`[prospeccao-auto] ${r.criadas} card(s) criado(s)`); })
      .catch(() => { /* ERP fora do ar */ });
  } catch { /* best-effort */ }
}
setTimeout(rodarGatilhoProspeccao, 50000);
setInterval(rodarGatilhoProspeccao, 6 * 3600 * 1000); // a cada 6h

// Foto MENSAL dos indicadores de compra (ruptura/cobertura/excesso/vencendo) por comprador.
// Sobrescreve o mês corrente a cada rodada; quando o mês vira, a última foto fica congelada.
function rodarSnapshotCompras() {
  try {
    const { capturarSnapshot } = require('./lib/eficienciaCompradorErp');
    const { habilitado } = require('./db/erp');
    if (!habilitado()) return;
    const db = require('./db/connection');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => capturarSnapshot(eid)
      .then(r => { if (r && r.ok) console.log(`[snapshot-compras] ${eid}: ${r.capturados} comprador(es) capturado(s) p/ ${r.mes}/${r.ano}`); })
      .catch(() => {}));
  } catch { /* ignora */ }
}
setTimeout(rodarSnapshotCompras, 90000);              // no boot (após 90s)
setInterval(rodarSnapshotCompras, 12 * 60 * 60 * 1000); // 2x/dia

// PONTO REP-P: apura o mês corrente sozinho (batida × escala → atraso/HE/banco/inconsistências).
function rodarApuracaoPonto() {
  try {
    const { apurarPeriodo } = require('./lib/pontorepColeta');
    const db = require('./db/connection');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    const hoje = new Date().toISOString().slice(0, 10);
    const ini = hoje.slice(0, 8) + '01';
    let tot = 0;
    empresas.forEach(eid => { try { const r = apurarPeriodo(eid, { dataIni: ini, dataFim: hoje }); tot += r.diasApurados || 0; } catch (e) { /* ignora */ } });
    if (tot) console.log(`[apuracao-ponto] mês corrente apurado (${tot} dia-colaborador)`);
  } catch { /* ignora */ }
}
setTimeout(rodarApuracaoPonto, 100000);              // no boot (após 100s)
setInterval(rodarApuracaoPonto, 6 * 60 * 60 * 1000);  // a cada 6h

// Varredura Colaboradores × Alpha 7: 1x/dia desativa no app quem está INATIVO no ERP (por CPF).
// Só desativa (reativar=false); quem não tem vínculo no ERP é deixado. Roda no boot (após 2 min) e a cada 24h.
function rodarSyncAlpha() {
  try {
    const { habilitado } = require('./db/erp');
    if (!habilitado()) return;
    const syncErp = require('./lib/syncColaboradoresErp');
    const db = require('./db/connection');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => Promise.resolve(syncErp.aplicar(eid, { reativar: false }))
      .then(r => {
        if (r && r.desativados) console.log(`[sync-alpha] ${eid}: ${r.desativados} colaborador(es) desativado(s) (inativos no Alpha)`);
        if (r && r.marcadosEstagio) console.log(`[sync-alpha] ${eid}: ${r.marcadosEstagio} marcado(s) como estagiário (grupo ESTAGIO do Alpha) + ficha criada`);
      })
      .catch(() => {}));
  } catch { /* ignora */ }
}
setTimeout(rodarSyncAlpha, 120000);            // no boot (após 2 min)
setInterval(rodarSyncAlpha, 24 * 60 * 60 * 1000); // 1x/dia

// Feiras: tarefa "faltam N dias — segure a compra p/ a feira" p/ compradores + Diretor. Boot (50s) + a cada 12h.
function rodarTarefasFeira() {
  try {
    const db = require('./db/connection');
    const { gerarTarefasFeira } = require('./routes/feiras');
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => { const r = gerarTarefasFeira(eid); if (r && r.criadas) console.log(`[feiras] ${eid}: ${r.criadas} tarefa(s) de feira criadas`); });
  } catch { /* ignora */ }
}
setTimeout(rodarTarefasFeira, 50000);
setInterval(rodarTarefasFeira, 12 * 3600 * 1000);

// Conciliação NF×XML (Fiscal): chama o Espião de hora em hora e guarda no cache, pra tela abrir já com o
// resultado do mês atual (sem o usuário clicar "conferir" e esperar). Boot (3 min) + a cada 1h.
function rodarConciliacaoFiscal() {
  try {
    const { habilitado } = require('./db/erp');
    if (!habilitado()) return;
    const contab = require('./routes/contabilidade');
    if (typeof contab.atualizarCacheConciliacao !== 'function') return;
    const db = require('./db/connection');
    const competencia = new Date().toISOString().slice(0, 7);
    const empresas = [...new Set(db.prepare('SELECT empresa_id FROM lojas').all().map(r => r.empresa_id))];
    empresas.forEach(eid => Promise.resolve(contab.atualizarCacheConciliacao(eid, competencia))
      .then(r => { if (r && r.ok) console.log(`[conciliacao-fiscal] ${eid} ${competencia}: ${r.totalFaltantes} nota(s) faltando em ${r.lojas} loja(s)` + (r.errosLojas ? `, ${r.errosLojas} loja(s) com erro no Espião` : '')); })
      .catch(() => {}));
  } catch { /* ignora */ }
}
setTimeout(rodarConciliacaoFiscal, 180000);            // no boot (após 3 min)
setInterval(rodarConciliacaoFiscal, 60 * 60 * 1000);   // a cada 1h

// Conversão Giro/E-commerce × ERP: 1x/dia no horário configurado (padrão 18:00) cruza os checkouts
// pendentes com as vendas do A7 (cliente por telefone/nome + mesmo produto ou variação) e registra
// as vendas na API do e-commerce. Checa a cada 5 min; se o servidor subir depois do horário, roda no mesmo dia.
function rodarConversaoEcomm() {
  try {
    const { talvezExecutar, setConfig } = require('./lib/ecommConversao');
    const db = require('./db/connection');
    const empresas = db.prepare('SELECT DISTINCT empresa_id FROM ecomm_conversao_config').all().map(r => r.empresa_id);
    empresas.forEach(eid => talvezExecutar(eid)
      .then(r => {
        if (!r) return;
        if (!r.ok) { setConfig(eid, 'ultima_execucao', ''); console.error(`[conversao-ecomm] ${eid}: ${r.motivo}`); return; }
        const s = r.resumo;
        console.log(`[conversao-ecomm] ${eid}: ${r.analisados} checkout(s) — ${s.registrada} venda(s) registrada(s), ${s.apontada} apontada(s), ${s.visita} visita(s), ${s.erro} erro(s)`);
      })
      .catch(e => { setConfig(eid, 'ultima_execucao', ''); console.error(`[conversao-ecomm] ${eid}:`, e.message); }));
  } catch { /* tabela ainda não criada (migration 204) */ }
}
setTimeout(rodarConversaoEcomm, 60000);
setInterval(rodarConversaoEcomm, 5 * 60 * 1000);

// Trade Marketing — cobrança automática (opt-in por empresa): reenvia e-mail das parcelas vencidas
// em aberto que não foram cobradas na janela configurada. Boot (90s) + 1x/dia. Só roda onde a gestão ligou.
function rodarCobrancaTrade() {
  try {
    const { rodarCobrancaAuto } = require('./lib/cobranca');
    rodarCobrancaAuto().catch(e => console.error('[cobrancaAuto]', e.message));
  } catch { /* lib ou tabela ainda não disponível */ }
}
setTimeout(rodarCobrancaTrade, 90000);
setInterval(rodarCobrancaTrade, 24 * 60 * 60 * 1000); // 1x/dia

// CRM proativo de Trade: X dias antes de cada ação, avisa as marcas vinculadas (e-mail)
function rodarOutreachTrade() {
  try {
    const { rodarOutreachAuto } = require('./lib/trade-outreach');
    rodarOutreachAuto().catch(e => console.error('[outreachAuto]', e.message));
  } catch { /* lib ou tabela ainda não disponível */ }
}
setTimeout(rodarOutreachTrade, 110000);
setInterval(rodarOutreachTrade, 24 * 60 * 60 * 1000); // 1x/dia

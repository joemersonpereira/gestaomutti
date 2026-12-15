// escalaFolgasImport.js — importa a planilha de FOLGAS já liberada (xlsx) e trava as folgas na grade.
// Joe 2026-12-02: "só travar as folgas" (quem folga); o substituto o gerador resolve no 5x2.
// Formato da planilha (aba "Folgas"): header "Data | <colunas por loja/função>"; cada célula = "Nome>Substituto"
// (Nome = quem FOLGA), vários por vírgula, "-" = ninguém. Datas DD.MM (Dez=ano base, Jan=ano+1).
const XLSX = require('xlsx');
const db = require('../db/connection');
const esc = require('./escalaTrabalho');

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();

// De-para dos nomes da planilha (apelido/grafia/xará) → nome do cadastro. Confirmado pelo Joe (02/12).
// Editável: é só normalização de nome. O lado direito é casado por "contém" no cadastro de colaboradores.
const ALIAS = {
  'andreia': 'andrea alves dos santos', 'cleidison': 'cleidson ribeiro cardoso',
  'evely': 'evelly carvalho ferreira', 'jenifer': 'jennnfer de melo', 'kauany': 'kauanny santos vidal',
  'manaia': 'wilian santana manaia', 'thifany': 'thiffany jamille', 'maira': 'maira lima de almeida',
  'debora': 'debora silva santos', 'thiago': 'thiago dos reis santos', 'alexandre': 'alexandre augusto alves da silva',
  'joao': 'joao pereira santos filho', 'joao l': 'joao lucas', 'luiz': 'luiz ryan rocha dos santos',
  'bel': 'maria isabel', 'lurdinha': 'maria de lourdes oliveira dos santos', 'piedade': 'thiago batista da piedade',
  'edivania': 'edvania carvalho ferreira', 'nathiele': 'natiely', 'kauny': 'kauanny santos vidal',
  'jennifer': 'jennnfer de melo',
  // Esplanada — apelidos do quadro × nome do cadastro (Joe 2026-12-14):
  'gleice': 'greice kelly', 'greici': 'greice kelly', 'jucy': 'lucilene', 'kalyane': 'isabelly',
  // novatas (acham por busca do primeiro nome na produção):
  'heloisa': 'heloisa', 'raelma': 'raelma',
};

// nomes que são SUBSTITUTO/anotação, nunca folga — ignorar se aparecerem soltos
const IGNORAR = new Set(['estagio', 'suporte estagio', 'suporte', 'praca', 'heloisa no lugar']);

function nomesQueFolgam(cell) {
  const c = String(cell || '').trim();
  if (!c || c === '-' || /feriado/i.test(c)) return [];
  return c.split(',').map(seg => {
    let n = seg.split('>')[0];                          // antes do ">" = quem folga
    n = n.replace(/\(.*?\)/g, '').replace(/\d{1,2}:\d{2}.*$/, '').replace(/\s+e\s+.*$/i, '').trim();
    return n;
  }).filter(n => n && n.length > 1 && !IGNORAR.has(norm(n)) && !/estagio|suporte/i.test(n));
}

// casa um nome da planilha com um colaborador ativo. Retorna {id, nome} | null | {ambiguo:[...]}.
// Nome com DE-PARA explícito (ALIAS) casa SÓ pelo nome do mapa (estrito: startsWith→includes); não cai no
// "primeiro nome" (senão pegaria a Maria errada). Nome livre tenta primeiro nome + inicial do 2º.
// opts.estrito: quando o nome da planilha traz sobrenome mas NENHUM candidato do mesmo 1º nome tem
// sobrenome compatível, NÃO chuta (retorna null). Evita "Lucas Samy"→"Lucas Vinícius", "Julia Silveira"→
// "Julia Oliveira" etc. no import de horários. Default (folgas) mantém o comportamento antigo.
function casar(nomePlan, colabs, opts = {}) {
  const aliased = norm(nomePlan) in ALIAS;
  const alvo = ALIAS[norm(nomePlan)] || norm(nomePlan);
  const q = norm(alvo), parts = q.split(' ');
  const cand = arr => arr.map(x => ({ id: x.id, nome: x.nome })); // xará: devolve id+nome p/ o usuário escolher na tela
  let c = colabs.filter(x => norm(x.nome).startsWith(q)); if (c.length === 1) return c[0]; if (c.length > 1) return { ambiguo: cand(c) };
  c = colabs.filter(x => norm(x.nome).includes(q)); if (c.length === 1) return c[0]; if (c.length > 1) return { ambiguo: cand(c) };
  if (aliased) return null; // de-para explícito não achou → fica de fora (ex.: novata ainda não cadastrada)
  // nome livre: primeiro nome + (se informado) sobrenome(s)
  const fn = parts[0];
  let p = colabs.filter(x => norm(x.nome).split(' ')[0] === fn);
  if (parts.length > 1) {
    const sobren = parts.slice(1);                       // 2º nome em diante da planilha
    const p2 = p.filter(x => { const w = norm(x.nome).split(' ').slice(1); return sobren.some(s => w.some(t => t.startsWith(s))); });
    if (p2.length === 1) return p2[0];
    if (p2.length > 1) return { ambiguo: cand(p2) };
    if (opts.estrito) return null;                       // sobrenome informado e nenhum bateu → não chuta
  }
  if (p.length === 1) return p[0];
  if (p.length > 1) return { ambiguo: cand(p) };
  return null;
}

// Parseia o xlsx (buffer) → folgas por data + relatório de casamento. anoBaseDez = ano do mês de dezembro.
// cidade: restringe o casamento aos colaboradores daquela cidade (loja), pra não travar a pessoa errada
// (xará de outra loja). Sem cidade, usa todos.
// resolucoes: { nomePlan: colaborador_id } — escolha do usuário p/ os nomes ambíguos (xará). Quando presente,
// a folga do nome ambíguo é aplicada à pessoa escolhida em vez de ficar de fora.
function parse(empresaId, buffer, { anoBaseDez, cidade, resolucoes } = {}) {
  const resol = resolucoes || {};
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const aba = wb.SheetNames.find(n => /folga/i.test(n)) || wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, raw: false, defval: '' });
  // Pool = PESSOAS DA ESCALA da cidade (por loja base) — quem realmente pode ter folga travada. Evita xará
  // de outra loja. Sem cidade, cai no cadastro inteiro.
  const colabs = cidade
    ? esc.listarPessoas(empresaId, cidade).map(p => ({ id: p.colaborador_id, nome: p.nome }))
    : db.prepare("SELECT id, nome FROM colaboradores WHERE empresa_id=? AND ativo=1").all(empresaId);
  // acha a linha de header (tem "Data")
  let hi = rows.findIndex(r => (r || []).some(c => /^\s*data\s*$/i.test(String(c))));
  if (hi < 0) hi = 3;
  const folgas = [];            // {iso, colaborador_id, nome, planilha}
  const cache = {};             // nome plan → resultado casar
  const naoCasou = new Set(), ambiguos = {};
  for (let i = hi + 1; i < rows.length; i++) {
    const dcell = String((rows[i] || [])[0] || '').trim();
    const m = dcell.match(/^(\d{1,2})[./-](\d{1,2})$/); if (!m) continue;
    const dia = m[1].padStart(2, '0'), mesN = Number(m[2]);
    const ano = mesN === 1 ? (anoBaseDez + 1) : anoBaseDez; // jan = ano seguinte
    const iso = `${ano}-${String(mesN).padStart(2, '0')}-${dia}`;
    for (let col = 1; col < rows[i].length; col++) {
      for (const nomePlan of nomesQueFolgam(rows[i][col])) {
        if (!(nomePlan in cache)) cache[nomePlan] = casar(nomePlan, colabs);
        const r = cache[nomePlan];
        if (!r) naoCasou.add(nomePlan);
        else if (r.ambiguo) {
          const esc = resol[nomePlan];                        // o usuário escolheu quem é o xará?
          const cand = (esc != null && esc !== '') ? r.ambiguo.find(x => String(x.id) === String(esc)) : null;
          if (cand) folgas.push({ iso, colaborador_id: cand.id, nome: cand.nome, planilha: nomePlan });
          else ambiguos[nomePlan] = r.ambiguo;                // sem escolha → fica de fora e vai p/ a tela resolver
        }
        else folgas.push({ iso, colaborador_id: r.id, nome: r.nome, planilha: nomePlan });
      }
    }
  }
  const pessoasCasadas = [...new Map(folgas.map(f => [f.colaborador_id, f.nome])).entries()].map(([id, nome]) => ({ id, nome }));
  return { aba, folgas, pessoasCasadas, naoCasou: [...naoCasou], ambiguos };
}

// ---- SEED das folgas (Joe 2026-12-12: "sobe considerando as folgas, não precisa subir planilha") -----
// Planilha de folgas do mês embutida no repo; aplica no boot (trava as folgas como células manuais) se
// ainda não aplicada. Reaproveita parse() + gen.importarFolgas (o mesmo caminho da tela). Mês específico
// (Dez/2026→08.01.2027): a cada mês novo, sobe-se a planilha do mês pela tela. v2.0: mesma ideia em Postgres.
const path = require('path');
const fs = require('fs');
const ARQ_FOLGAS = path.join(__dirname, '..', 'db', 'seeds', 'escala', 'folgas-dezembro-2026.xlsx');
const FLAG_FOLGAS = 'escala_seed_folgas_dez2026_v1';
const ANO_BASE_FOLGAS = 2026;

function semearFolgasSePreciso(empresaId, cidade) {
  try {
    if (db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_FOLGAS)) return { pulou: 'ja-feito' };
    if (!fs.existsSync(ARQ_FOLGAS)) return { pulou: 'sem-arquivo' };
    const buf = fs.readFileSync(ARQ_FOLGAS);
    const r = parse(empresaId, buf, { anoBaseDez: ANO_BASE_FOLGAS, cidade });
    if (!r.folgas.length) return { pulou: 'sem-folgas' };
    const porMes = {};  // "ano-mes" → { colaborador_id: Set(iso) }
    for (const f of r.folgas) { const [ano, mes] = f.iso.split('-'); const k = ano + '-' + mes; (porMes[k] = porMes[k] || {}); (porMes[k][f.colaborador_id] = porMes[k][f.colaborador_id] || new Set()).add(f.iso); }
    const gen = require('./escalaGerador');
    let aplicadas = 0;
    for (const k of Object.keys(porMes)) { const [ano, mes] = k.split('-').map(Number); const r2 = gen.importarFolgas(empresaId, cidade, ano, mes, porMes[k]); aplicadas += r2.aplicadas; }
    db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?)
      ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG_FOLGAS, new Date().toISOString().slice(0, 10));
    console.log(`✅ escala: folgas semeadas (${cidade}) — ${aplicadas} folga(s).`);
    if ((r.naoCasou || []).length) console.log('   ⚠️ folgas não casaram (substitutos/novatas):', r.naoCasou.join(', '));
    return { ok: true, aplicadas, naoCasou: r.naoCasou };
  } catch (e) { console.error('escala: seed de folgas falhou —', e.message); return { erro: e.message }; }
}

// ---- FOLGAS de Rio Real (Joe 2026-12-12, lista colada: 1 folga/pessoa em dez/2026) -------------------
// Loja nova; folgas inline (nome → data). "Alexandre/Daniele/Adelson" em 2 tokens pra fugir do alias de
// Entre Rios e do token único. Ana Clara = "FR" (férias) → fora. Michelly → Michelle. v2.0: mesma ideia.
const FOLGAS_RIOREAL = {
  'Marilene': '2026-12-15', 'Adelson Rocha': '2026-12-14', 'Alexandre Santos': '2026-12-21',
  'Aline': '2026-12-09', 'Caroline': '2026-12-15', 'Daniele Costa': '2026-12-11',
  'Dariana': '2026-12-08', 'Davi': '2026-12-11', 'Edcarlos': '2026-12-14',
  'Izabelle': '2026-12-10', 'Jacieli': '2026-12-19', 'Jossiane': '2026-12-09',
  'Kayky': '2026-12-02', 'Luzinete': '2026-12-14', 'Mileide': '2026-12-17',
  'Pricila': '2026-12-10', 'Rose Maria': '2026-12-10', 'Rui': '2026-12-07',
  'Gustavo': '2026-12-15', 'Michelle': '2026-12-18',
};
const CID_RR = 'Rio Real-BA';
const FLAG_FOLGAS_RR = 'escala_folgas_riorreal_dez2026_v1';
function semearFolgasRioRealSePreciso(empresaId) {
  try {
    if (db.prepare('SELECT 1 FROM configuracoes WHERE empresa_id=? AND chave=?').get(empresaId, FLAG_FOLGAS_RR)) return { pulou: 'ja-feito' };
    const esc = require('./escalaTrabalho');
    const colabs = esc.listarPessoas(empresaId, CID_RR).map(p => ({ id: p.colaborador_id, nome: p.nome }));
    if (!colabs.length) return { pulou: 'sem-colaboradores' };
    const porId = {}, naoCasou = [];
    for (const [nome, iso] of Object.entries(FOLGAS_RIOREAL)) {
      const r = casar(nome, colabs, { estrito: true });
      if (!r || r.ambiguo) { naoCasou.push(nome + (r && r.ambiguo ? ' (ambíguo)' : '')); continue; }
      (porId[String(r.id)] = porId[String(r.id)] || new Set()).add(iso);
    }
    const gen = require('./escalaGerador');
    const r2 = gen.importarFolgas(empresaId, CID_RR, 2026, 12, porId);
    db.prepare(`INSERT INTO configuracoes (empresa_id,chave,valor) VALUES (?,?,?)
      ON CONFLICT(empresa_id,chave) DO UPDATE SET valor=excluded.valor`).run(empresaId, FLAG_FOLGAS_RR, new Date().toISOString().slice(0, 10));
    console.log(`✅ escala: folgas de Rio Real semeadas — ${r2.aplicadas} folga(s).`);
    if (naoCasou.length) console.log('   ⚠️ folga Rio Real não casou (novatas):', naoCasou.join(', '));
    return { ok: true, aplicadas: r2.aplicadas, naoCasou };
  } catch (e) { console.error('escala: seed folgas Rio Real falhou —', e.message); return { erro: e.message }; }
}

module.exports = { parse, casar, nomesQueFolgam, ALIAS, semearFolgasSePreciso, semearFolgasRioRealSePreciso, FLAG_FOLGAS };

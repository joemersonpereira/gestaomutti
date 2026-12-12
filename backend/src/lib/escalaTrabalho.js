// escalaTrabalho.js — Cadastros do módulo de Escala de Trabalho (5x2/6x1).
// REAPROVEITA colaboradores/lojas/funcoes: pessoas e lojas vêm desses cadastros; aqui só a config de
// escala (esc_*). Nada escreve no ERP. Toda regra legal e geração ficam em libs separadas (fatias 2 e 3).
const db = require('../db/connection');
const { randomUUID } = require('crypto');
const { erpQuery, habilitado } = require('../db/erp');

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const FUNCOES_ESCALA = ['Balcão', 'Caixa', 'Perfumaria', 'Entregador', 'Online', 'Aux. de loja'];

// ---- helpers de arrays de 7 dias (guardados em JSON) --------------------------------------------
function parse7(json, def) {
  try { const a = JSON.parse(json); if (Array.isArray(a) && a.length === 7) return a; } catch { /* usa default */ }
  return Array.isArray(def) ? def.slice() : Array(7).fill(def);
}
function norm7(v, def) {
  if (!Array.isArray(v)) return Array(7).fill(def);
  const a = v.slice(0, 7); while (a.length < 7) a.push(def);
  return a;
}
const S = v => (v == null ? '' : String(v));

// ---- CIDADES (vêm das lojas) --------------------------------------------------------------------
function cidades(empresaId) {
  return db.prepare(`SELECT DISTINCT cidade FROM lojas WHERE empresa_id=? AND ativa=1 AND cidade IS NOT NULL AND cidade<>'' ORDER BY cidade`)
    .all(empresaId).map(r => r.cidade);
}

// ---- LOJAS (lojas + config de escala) -----------------------------------------------------------
const DEF_LOJA = {
  atividade: 'farmacia',
  abre: [1, 1, 1, 1, 1, 1, 0],
  abertura: Array(7).fill('07:30'),
  fechamento: Array(7).fill('19:30'),
  necessidade: Array(7).fill(0),
  min_caixa: Array(7).fill(0),
  min_perfumista: Array(7).fill(0),
  min_entregador: Array(7).fill(0),
  min_online: Array(7).fill(0),
  fecham_noite: Array(7).fill(0),
  moto_taxi_entregador: Array(7).fill(0),
};

function cfgLoja(row) {
  if (!row) return null;
  return {
    atividade: row.atividade || DEF_LOJA.atividade,
    abre: parse7(row.abre_json, DEF_LOJA.abre),
    abertura: parse7(row.abertura_json, DEF_LOJA.abertura),
    fechamento: parse7(row.fechamento_json, DEF_LOJA.fechamento),
    necessidade: parse7(row.necessidade_json, DEF_LOJA.necessidade),
    min_caixa: parse7(row.min_caixa_json, DEF_LOJA.min_caixa),
    min_perfumista: parse7(row.min_perfumista_json, DEF_LOJA.min_perfumista),
    min_entregador: parse7(row.min_entregador_json, DEF_LOJA.min_entregador),
    min_online: parse7(row.min_online_json, DEF_LOJA.min_online),
    fecham_noite: parse7(row.fecham_noite_json, DEF_LOJA.fecham_noite),
    moto_taxi_entregador: parse7(row.moto_taxi_entregador_json, DEF_LOJA.moto_taxi_entregador),
  };
}

function listarLojas(empresaId, cidade) {
  const where = cidade ? ' AND l.cidade=?' : '';
  const params = cidade ? [empresaId, cidade] : [empresaId];
  const rows = db.prepare(`
    SELECT l.id, l.nome, l.apelido, l.cidade, l.ativa, e.*
    FROM lojas l LEFT JOIN esc_loja e ON e.loja_id=l.id
    WHERE l.empresa_id=? AND l.ativa=1${where} ORDER BY l.cidade, l.nome`).all(...params);
  return rows.map(r => ({
    loja_id: r.id, nome: r.nome, apelido: r.apelido || '', cidade: r.cidade || '',
    configurada: !!r.empresa_id,
    config: cfgLoja(r.empresa_id ? r : null) || { ...DEF_LOJA },
  }));
}

function salvarLoja(empresaId, lojaId, b) {
  b = b || {};
  // Correção da CIDADE da loja (fonte do agrupamento da escala). Vem de `lojas.cidade` — master data.
  if (b.cidade != null && String(b.cidade).trim()) {
    db.prepare('UPDATE lojas SET cidade=? WHERE id=? AND empresa_id=?').run(String(b.cidade).trim(), lojaId, empresaId);
  }
  const c = {
    atividade: b.atividade === 'comercio' ? 'comercio' : 'farmacia',
    abre: norm7(b.abre, 0), abertura: norm7(b.abertura, ''), fechamento: norm7(b.fechamento, ''),
    necessidade: norm7(b.necessidade, 0), min_caixa: norm7(b.min_caixa, 0),
    min_perfumista: norm7(b.min_perfumista, 0), min_entregador: norm7(b.min_entregador, 0),
    min_online: norm7(b.min_online, 0),
    fecham_noite: norm7(b.fecham_noite, 0),
    moto_taxi_entregador: norm7(b.moto_taxi_entregador, 0),
  };
  db.prepare(`INSERT INTO esc_loja
    (loja_id, empresa_id, atividade, abre_json, abertura_json, fechamento_json, necessidade_json,
     min_caixa_json, min_perfumista_json, min_entregador_json, min_online_json, fecham_noite_json, moto_taxi_entregador_json, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(loja_id) DO UPDATE SET atividade=excluded.atividade, abre_json=excluded.abre_json,
      abertura_json=excluded.abertura_json, fechamento_json=excluded.fechamento_json,
      necessidade_json=excluded.necessidade_json, min_caixa_json=excluded.min_caixa_json,
      min_perfumista_json=excluded.min_perfumista_json, min_entregador_json=excluded.min_entregador_json,
      min_online_json=excluded.min_online_json, fecham_noite_json=excluded.fecham_noite_json,
      moto_taxi_entregador_json=excluded.moto_taxi_entregador_json, atualizado_em=datetime('now')`)
    .run(lojaId, empresaId, c.atividade, JSON.stringify(c.abre), JSON.stringify(c.abertura),
      JSON.stringify(c.fechamento), JSON.stringify(c.necessidade), JSON.stringify(c.min_caixa),
      JSON.stringify(c.min_perfumista), JSON.stringify(c.min_entregador), JSON.stringify(c.min_online), JSON.stringify(c.fecham_noite),
      JSON.stringify(c.moto_taxi_entregador));
  return { ok: true };
}

// ---- PESSOAS (colaboradores + extensão de escala) -----------------------------------------------
// Estagiários AGORA entram na escala (Joe 2026-12-02) com regime próprio (6x1, 5h, pode domingo) e
// ficam FORA da necessidade CLT da loja (mão extra). O flag estagiário sai de esc_pessoa, com default
// do cadastro (colaboradores.is_estagiario).
function listarPessoas(empresaId, cidade) {
  // filtra por cidade da LOJA BASE (esc_pessoa.loja_base_id) ou, na falta, da loja do colaborador.
  const rows = db.prepare(`
    SELECT c.id, c.nome, c.loja_id AS loja_colab, c.perfumista, c.is_estagiario, f.nome AS funcao_cadastro,
      p.loja_base_id, p.volante, p.funcao_escala, p.horario_semana, p.fecha_noite,
      p.domingo_quinzenal, p.tambem_caixa, p.ativo AS esc_ativo,
      p.regime, p.carga_semanal_horas, p.pode_domingo, p.estagiario, p.cobre_efetivo, p.turma_id, p.tambem_online, p.disponibilidade, p.moto_taxi,
      lb.cidade AS cidade_base, lc.cidade AS cidade_colab
    FROM colaboradores c
    LEFT JOIN funcoes f ON f.id=c.funcao_id
    LEFT JOIN esc_pessoa p ON p.colaborador_id=c.id
    LEFT JOIN lojas lb ON lb.id=p.loja_base_id
    LEFT JOIN lojas lc ON lc.id=c.loja_id
    WHERE c.empresa_id=? AND c.ativo=1
    ORDER BY c.nome`).all(empresaId);
  const lista = rows.map(r => {
    const volante = r.volante == null ? 0 : r.volante;
    const lojaBase = r.loja_base_id || (volante ? null : r.loja_colab);
    const cid = volante ? (r.cidade_base || r.cidade_colab) : (r.cidade_base || r.cidade_colab);
    const estag = r.estagiario != null ? !!r.estagiario : !!r.is_estagiario; // esc_pessoa manda; default do cadastro
    return {
      colaborador_id: r.id, nome: r.nome, funcao_cadastro: r.funcao_cadastro || '',
      configurada: r.loja_base_id != null || r.volante != null || r.funcao_escala != null,
      loja_base_id: lojaBase, volante: !!volante,
      funcao_escala: r.funcao_escala || (r.perfumista ? 'Perfumaria' : ''),
      horario_semana: r.horario_semana || '',
      fecha_noite: !!r.fecha_noite, domingo_quinzenal: !!r.domingo_quinzenal,
      tambem_caixa: !!r.tambem_caixa, tambem_online: !!r.tambem_online, ativo: r.esc_ativo == null ? true : !!r.esc_ativo,
      estagiario: estag,
      regime: r.regime || (estag ? '6x1' : ''),               // estagiário default 6x1; '' = usa o global
      carga_semanal_horas: r.carga_semanal_horas != null ? Number(r.carga_semanal_horas) : (estag ? 30 : null),
      pode_domingo: r.pode_domingo != null ? !!r.pode_domingo : estag, // estagiário pode domingo por padrão
      cobre_efetivo: !!r.cobre_efetivo, // estagiário volante: pode assumir vaga de efetivo (conta na necessidade)
      turma_id: r.turma_id != null ? Number(r.turma_id) : null, // turma (faixa de horário) da loja base
      disponibilidade: r.disponibilidade || '', // janela(s) de horário em que cobre (volante/estagiário)
      moto_taxi: !!r.moto_taxi, // é o moto-táxi: fora do rodízio, entra no pool que cobre entrega
      cidade: cid || '',
    };
  });
  return cidade ? lista.filter(p => p.cidade === cidade) : lista;
}

function salvarPessoa(empresaId, colaboradorId, b) {
  b = b || {};
  const volante = b.volante ? 1 : 0;
  const nNull = v => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
  db.prepare(`INSERT INTO esc_pessoa
    (colaborador_id, empresa_id, loja_base_id, volante, funcao_escala, horario_semana, fecha_noite,
     domingo_quinzenal, tambem_caixa, ativo, regime, carga_semanal_horas, pode_domingo, estagiario, cobre_efetivo, turma_id, tambem_online, disponibilidade, moto_taxi, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(colaborador_id) DO UPDATE SET loja_base_id=excluded.loja_base_id, volante=excluded.volante,
      funcao_escala=excluded.funcao_escala, horario_semana=excluded.horario_semana,
      fecha_noite=excluded.fecha_noite, domingo_quinzenal=excluded.domingo_quinzenal,
      tambem_caixa=excluded.tambem_caixa, ativo=excluded.ativo, regime=excluded.regime,
      carga_semanal_horas=excluded.carga_semanal_horas, pode_domingo=excluded.pode_domingo,
      estagiario=excluded.estagiario, cobre_efetivo=excluded.cobre_efetivo, turma_id=excluded.turma_id,
      tambem_online=excluded.tambem_online, disponibilidade=excluded.disponibilidade, moto_taxi=excluded.moto_taxi, atualizado_em=datetime('now')`)
    .run(colaboradorId, empresaId, (b.loja_base_id || null), volante,
      S(b.funcao_escala), S(b.horario_semana), b.fecha_noite ? 1 : 0,
      b.domingo_quinzenal ? 1 : 0, b.tambem_caixa ? 1 : 0, b.ativo === false ? 0 : 1,
      (b.regime === '5x2' || b.regime === '6x1') ? b.regime : null, nNull(b.carga_semanal_horas),
      b.pode_domingo ? 1 : 0, b.estagiario ? 1 : 0, b.cobre_efetivo ? 1 : 0, nNull(b.turma_id), b.tambem_online ? 1 : 0, S(b.disponibilidade), b.moto_taxi ? 1 : 0);
  return { ok: true };
}

// ---- FÉRIAS -------------------------------------------------------------------------------------
function listarFerias(empresaId) {
  return db.prepare(`
    SELECT fe.id, fe.colaborador_id, c.nome, fe.inicio, fe.fim
    FROM esc_ferias fe JOIN colaboradores c ON c.id=fe.colaborador_id
    WHERE fe.empresa_id=? ORDER BY fe.inicio`).all(empresaId);
}
function salvarFerias(empresaId, b) {
  b = b || {};
  if (!b.colaborador_id || !b.inicio || !b.fim) throw new Error('colaborador, início e fim são obrigatórios');
  if (b.inicio > b.fim) throw new Error('início não pode ser depois do fim');
  const id = b.id || randomUUID();
  db.prepare(`INSERT INTO esc_ferias (id, empresa_id, colaborador_id, inicio, fim) VALUES (?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET colaborador_id=excluded.colaborador_id, inicio=excluded.inicio, fim=excluded.fim`)
    .run(id, empresaId, b.colaborador_id, b.inicio, b.fim);
  return { ok: true, id };
}
function excluirFerias(empresaId, id) {
  db.prepare('DELETE FROM esc_ferias WHERE id=? AND empresa_id=?').run(id, empresaId);
  return { ok: true };
}

// ---- MOTO-TÁXI (cobre a folga do entregador; serviço externo, não é do ERP) ---------------------
function listarMotoTaxi(empresaId, cidade) {
  const where = cidade ? 'AND cidade=?' : '';
  const args = cidade ? [empresaId, cidade] : [empresaId];
  return db.prepare(`SELECT id, cidade, nome, loja_id, telefone, ativo FROM esc_moto_taxi
    WHERE empresa_id=? ${where} ORDER BY nome`).all(...args)
    .map(r => ({ ...r, ativo: !!r.ativo }));
}
function salvarMotoTaxi(empresaId, b) {
  b = b || {};
  if (!b.cidade || !b.nome) throw new Error('cidade e nome são obrigatórios');
  const id = b.id || randomUUID();
  db.prepare(`INSERT INTO esc_moto_taxi (id, empresa_id, cidade, nome, loja_id, telefone, ativo)
    VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET cidade=excluded.cidade, nome=excluded.nome, loja_id=excluded.loja_id,
      telefone=excluded.telefone, ativo=excluded.ativo`)
    .run(id, empresaId, b.cidade, String(b.nome).trim(), b.loja_id || null, b.telefone || null, b.ativo === false ? 0 : 1);
  return { ok: true, id };
}
function excluirMotoTaxi(empresaId, id) {
  db.prepare('DELETE FROM esc_moto_taxi WHERE id=? AND empresa_id=?').run(id, empresaId);
  return { ok: true };
}

// ---- FERIADOS (+ situação por loja) -------------------------------------------------------------
function listarFeriados(empresaId, ano) {
  const where = ano ? " AND substr(data,1,4)=?" : '';
  const params = ano ? [empresaId, String(ano)] : [empresaId];
  const fer = db.prepare(`SELECT * FROM esc_feriado WHERE empresa_id=?${where} ORDER BY data`).all(...params);
  const porLoja = db.prepare('SELECT feriado_id, loja_id, situacao FROM esc_feriado_loja');
  const sits = porLoja.all();
  return fer.map(f => ({
    id: f.id, data: f.data, nome: f.nome || '', tipo: f.tipo || 'permitido', cidade: f.cidade || '',
    lojas: sits.filter(s => s.feriado_id === f.id).map(s => ({ loja_id: s.loja_id, situacao: s.situacao })),
  }));
}
function salvarFeriado(empresaId, b) {
  b = b || {};
  if (!b.data) throw new Error('data é obrigatória');
  const id = b.id || randomUUID();
  db.prepare(`INSERT INTO esc_feriado (id, empresa_id, data, nome, tipo, cidade) VALUES (?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data, nome=excluded.nome, tipo=excluded.tipo, cidade=excluded.cidade`)
    .run(id, empresaId, b.data, S(b.nome), b.tipo === 'vedado' ? 'vedado' : 'permitido', S(b.cidade));
  if (Array.isArray(b.lojas)) {
    db.prepare('DELETE FROM esc_feriado_loja WHERE feriado_id=?').run(id);
    const ins = db.prepare('INSERT OR REPLACE INTO esc_feriado_loja (feriado_id, loja_id, situacao) VALUES (?,?,?)');
    for (const s of b.lojas) {
      const sit = ['normal', 'fechada', 'plantao'].includes(s.situacao) ? s.situacao : 'normal';
      if (s.loja_id) ins.run(id, s.loja_id, sit);
    }
  }
  return { ok: true, id };
}
function excluirFeriado(empresaId, id) {
  db.prepare('DELETE FROM esc_feriado WHERE id=? AND empresa_id=?').run(id, empresaId);
  db.prepare('DELETE FROM esc_feriado_loja WHERE feriado_id=?').run(id);
  return { ok: true };
}

// ---- REGRAS (parâmetros editáveis) --------------------------------------------------------------
const DEF_REGRA = {
  regime: '5x2', max_dias_seguidos: 6, max_domingos_seguidos: 2, preferir_domingos_alternados: 1,
  domingos_compensaveis_mes: 2, abono_domingo: 110, abono_feriado_permitido: 110, abono_feriado_vedado: 130,
  jornada_max_dom_fer: 6, descanso_min_horas: 11,
  carga_semanal_horas: 42, intervalo_horas: 1, // 5x2 = 42h (44h − 2h, diluídas nos 5 dias); almoço p/ a saída
  vendas_hora_pessoa: 22, // produtividade p/ sugerir nº por turma: pessoas = pico vendas/h da faixa ÷ este nº
};
// Jornada ALVO por dia trabalhado = carga da semana / dias do regime (5x2→5, 6x1→6). É aqui que a redução
// de 2h "se dilui": 42h / 5 = 8,4h = 8h24/dia (Joe 2026-12-02).
function cargaDia(regra, pessoa) {
  const regime = (pessoa && pessoa.regime) || regra.regime;        // regime da pessoa manda; senão o global
  const dias = (regime === '6x1') ? 6 : 5;
  const carga = (pessoa && pessoa.carga_semanal_horas != null ? Number(pessoa.carga_semanal_horas) : null)
    || Number(regra.carga_semanal_horas) || DEF_REGRA.carga_semanal_horas;
  return Math.round((carga / dias) * 10000) / 10000;
}
function getRegra(empresaId) {
  const r = db.prepare('SELECT * FROM esc_regra WHERE empresa_id=?').get(empresaId);
  if (!r) return { ...DEF_REGRA, padrao: true };
  return {
    regime: r.regime === '6x1' ? '6x1' : '5x2',
    max_dias_seguidos: r.max_dias_seguidos, max_domingos_seguidos: r.max_domingos_seguidos,
    preferir_domingos_alternados: !!r.preferir_domingos_alternados,
    domingos_compensaveis_mes: r.domingos_compensaveis_mes,
    abono_domingo: r.abono_domingo, abono_feriado_permitido: r.abono_feriado_permitido,
    abono_feriado_vedado: r.abono_feriado_vedado, jornada_max_dom_fer: r.jornada_max_dom_fer,
    descanso_min_horas: r.descanso_min_horas,
    carga_semanal_horas: r.carga_semanal_horas != null ? Number(r.carga_semanal_horas) : DEF_REGRA.carga_semanal_horas,
    intervalo_horas: r.intervalo_horas != null ? Number(r.intervalo_horas) : DEF_REGRA.intervalo_horas,
    vendas_hora_pessoa: r.vendas_hora_pessoa != null ? Number(r.vendas_hora_pessoa) : DEF_REGRA.vendas_hora_pessoa,
    padrao: false,
  };
}
function salvarRegra(empresaId, b) {
  b = b || {}; const d = DEF_REGRA;
  const n = (v, def) => (v == null || v === '' || isNaN(Number(v)) ? def : Number(v));
  db.prepare(`INSERT INTO esc_regra
    (empresa_id, regime, max_dias_seguidos, max_domingos_seguidos, preferir_domingos_alternados,
     domingos_compensaveis_mes, abono_domingo, abono_feriado_permitido, abono_feriado_vedado,
     jornada_max_dom_fer, descanso_min_horas, carga_semanal_horas, intervalo_horas, vendas_hora_pessoa, atualizado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(empresa_id) DO UPDATE SET regime=excluded.regime, max_dias_seguidos=excluded.max_dias_seguidos,
      max_domingos_seguidos=excluded.max_domingos_seguidos, preferir_domingos_alternados=excluded.preferir_domingos_alternados,
      domingos_compensaveis_mes=excluded.domingos_compensaveis_mes, abono_domingo=excluded.abono_domingo,
      abono_feriado_permitido=excluded.abono_feriado_permitido, abono_feriado_vedado=excluded.abono_feriado_vedado,
      jornada_max_dom_fer=excluded.jornada_max_dom_fer, descanso_min_horas=excluded.descanso_min_horas,
      carga_semanal_horas=excluded.carga_semanal_horas, intervalo_horas=excluded.intervalo_horas,
      vendas_hora_pessoa=excluded.vendas_hora_pessoa, atualizado_em=datetime('now')`)
    .run(empresaId, b.regime === '6x1' ? '6x1' : '5x2', n(b.max_dias_seguidos, d.max_dias_seguidos),
      n(b.max_domingos_seguidos, d.max_domingos_seguidos), b.preferir_domingos_alternados === false ? 0 : 1,
      n(b.domingos_compensaveis_mes, d.domingos_compensaveis_mes), n(b.abono_domingo, d.abono_domingo),
      n(b.abono_feriado_permitido, d.abono_feriado_permitido), n(b.abono_feriado_vedado, d.abono_feriado_vedado),
      n(b.jornada_max_dom_fer, d.jornada_max_dom_fer), n(b.descanso_min_horas, d.descanso_min_horas),
      n(b.carga_semanal_horas, d.carga_semanal_horas), n(b.intervalo_horas, d.intervalo_horas),
      n(b.vendas_hora_pessoa, d.vendas_hora_pessoa));
  return getRegra(empresaId);
}

// ---- COBERTURAS (anotação livre por dia: moto-taxi etc.) ----------------------------------------
// Mapa { 'yyyy-MM-dd': texto } das coberturas de uma cidade num mês.
function coberturas(empresaId, cidade, ano, mes) {
  const pre = `${ano}-${String(mes).padStart(2, '0')}-`;
  const rows = db.prepare('SELECT data, texto FROM esc_cobertura WHERE empresa_id=? AND cidade=? AND data LIKE ?').all(empresaId, cidade, pre + '%');
  const m = {}; rows.forEach(r => { if (r.texto) m[r.data] = r.texto; });
  return m;
}
// Grava/limpa a cobertura de um dia (texto vazio = apaga).
function setCobertura(empresaId, { cidade, data, texto, usuario } = {}) {
  if (!cidade || !/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) throw new Error('Informe cidade e data.');
  const t = String(texto || '').trim();
  if (!t) { db.prepare('DELETE FROM esc_cobertura WHERE empresa_id=? AND cidade=? AND data=?').run(empresaId, cidade, data); return { ok: true, texto: '' }; }
  db.prepare(`INSERT INTO esc_cobertura (empresa_id, cidade, data, texto, criado_por, atualizado_em)
    VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(empresa_id, cidade, data) DO UPDATE SET texto=excluded.texto, criado_por=excluded.criado_por, atualizado_em=datetime('now')`)
    .run(empresaId, cidade, data, t, (usuario && (usuario.nome || usuario.email)) || null);
  return { ok: true, texto: t };
}

// ---- TURMAS (faixas que cobrem o expediente; nº híbrido: ERP sugere pela curva, gestão ajusta) ---
function parseDias(j) { try { const a = JSON.parse(j); return Array.isArray(a) && a.length === 7 ? a.map(x => x ? 1 : 0) : [1, 1, 1, 1, 1, 1, 0]; } catch { return [1, 1, 1, 1, 1, 1, 0]; } }
function parseMinFunc(j) { try { const o = JSON.parse(j); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch { return {}; } }
const hNum = s => { const m = String(s || '').match(/(\d{1,2})/); return m ? Math.min(23, Math.max(0, Number(m[1]))) : 0; };

// Faixas de horário da turma (até 4). faixas_json tem prioridade; senão cai no inicio/fim legado.
function parseFaixas(j, inicio, fim) {
  try {
    const a = JSON.parse(j);
    if (Array.isArray(a) && a.length) {
      const out = a.filter(x => x && x.inicio && x.fim).slice(0, 4).map(x => ({ inicio: String(x.inicio), fim: String(x.fim) }));
      if (out.length) return out;
    }
  } catch { /* usa o legado */ }
  return (inicio && fim) ? [{ inicio, fim }] : [];
}
function listarTurmas(empresaId, lojaId) {
  const where = lojaId ? ' AND loja_id=?' : '';
  const params = lojaId ? [empresaId, lojaId] : [empresaId];
  return db.prepare(`SELECT * FROM esc_turma WHERE empresa_id=?${where} ORDER BY loja_id, ordem, inicio`).all(...params)
    .map(r => ({
      id: r.id, loja_id: r.loja_id, nome: r.nome, inicio: r.inicio, fim: r.fim,
      faixas: parseFaixas(r.faixas_json, r.inicio, r.fim),
      opcional: r.opcional == null ? false : !!r.opcional,
      oficial: r.oficial == null ? false : !!r.oficial,
      dias: parseDias(r.dias_json), min_func: parseMinFunc(r.min_func_json),
      ordem: r.ordem || 0, ativo: r.ativo == null ? true : !!r.ativo,
    }));
}
function salvarTurma(empresaId, b) {
  b = b || {};
  if (!b.loja_id || !b.nome) throw new Error('Informe loja e nome da turma.');
  // faixas (até 4); compat: aceita inicio/fim soltos como faixa única
  let faixas = Array.isArray(b.faixas)
    ? b.faixas.filter(f => f && f.inicio && f.fim).slice(0, 4).map(f => ({ inicio: String(f.inicio), fim: String(f.fim) }))
    : [];
  if (!faixas.length && b.inicio && b.fim) faixas = [{ inicio: String(b.inicio), fim: String(b.fim) }];
  if (!faixas.length) throw new Error('Informe ao menos uma faixa de horário (início e fim).');
  const inicio = faixas[0].inicio, fim = faixas[faixas.length - 1].fim; // span do dia (compat com código antigo)
  const faixasJson = JSON.stringify(faixas);
  const oficial = b.oficial === true || b.oficial === 1 ? 1 : 0;
  const opcional = (!oficial && (b.opcional === true || b.opcional === 1)) ? 1 : 0; // exclusivos: oficial vence
  const dias = JSON.stringify((Array.isArray(b.dias) ? b.dias : [1, 1, 1, 1, 1, 1, 0]).slice(0, 7).map(x => x ? 1 : 0));
  const minFunc = {}; const mf = b.min_func || {};
  Object.keys(mf).forEach(k => { const n = Number(mf[k]); if (n > 0) minFunc[k] = Math.round(n); });
  if (b.id) {
    db.prepare(`UPDATE esc_turma SET loja_id=?, nome=?, inicio=?, fim=?, faixas_json=?, opcional=?, oficial=?, dias_json=?, min_func_json=?, ordem=?, ativo=?, atualizado_em=datetime('now') WHERE id=? AND empresa_id=?`)
      .run(b.loja_id, String(b.nome).trim(), inicio, fim, faixasJson, opcional, oficial, dias, JSON.stringify(minFunc), Number(b.ordem) || 0, b.ativo === false ? 0 : 1, b.id, empresaId);
    return { ok: true, id: b.id };
  }
  const r = db.prepare(`INSERT INTO esc_turma (empresa_id, loja_id, nome, inicio, fim, faixas_json, opcional, oficial, dias_json, min_func_json, ordem, ativo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(empresaId, b.loja_id, String(b.nome).trim(), inicio, fim, faixasJson, opcional, oficial, dias, JSON.stringify(minFunc), Number(b.ordem) || 0, b.ativo === false ? 0 : 1);
  return { ok: true, id: r.lastInsertRowid };
}
function excluirTurma(empresaId, id) {
  db.prepare('DELETE FROM esc_turma WHERE id=? AND empresa_id=?').run(id, empresaId);
  return { ok: true };
}

// Curva de movimento do ERP: média de vendas/hora por (dow, hora) nos últimos N dias (status F/D).
// pgdow: 0=Dom..6=Sáb. ERP é SOMENTE LEITURA. Fallback gracioso: ERP off/sem unidade → disponivel:false.
async function curvaMovimentoLoja(empresaId, lojaId, janelaDias = 90) {
  const loja = db.prepare('SELECT erp_unidadenegocio_id FROM lojas WHERE id=? AND empresa_id=?').get(lojaId, empresaId);
  const uni = loja && loja.erp_unidadenegocio_id;
  if (!habilitado() || !uni) return { disponivel: false, curva: {}, janelaDias };
  try {
    const rows = await erpQuery(
      `WITH base AS (
         SELECT date_trunc('day', datahorafechamento) d,
                EXTRACT(dow  FROM datahorafechamento)::int dow,
                EXTRACT(hour FROM datahorafechamento)::int h,
                COUNT(*) ct
         FROM venda
         WHERE status IN ('F','D') AND unidadenegocioid=$1
           AND datahorafechamento >= now() - ($2::text || ' days')::interval
         GROUP BY 1,2,3)
       SELECT dow, h, ROUND(AVG(ct),1)::float AS media FROM base GROUP BY dow, h ORDER BY dow, h`,
      [Number(uni), String(janelaDias)]
    );
    const curva = {}; (rows || []).forEach(r => { (curva[r.dow] = curva[r.dow] || {})[r.h] = Number(r.media) || 0; });
    return { disponivel: true, curva, janelaDias };
  } catch (e) {
    return { disponivel: false, curva: {}, janelaDias, erro: e.message };
  }
}

// Sugere nº de pessoas por turma = pico de vendas/hora na faixa (entre os dias ativos) ÷ produtividade.
async function sugerirTurmas(empresaId, lojaId, janelaDias = 90) {
  const turmas = listarTurmas(empresaId, lojaId);
  const prod = Number(getRegra(empresaId).vendas_hora_pessoa) || DEF_REGRA.vendas_hora_pessoa;
  const mov = await curvaMovimentoLoja(empresaId, lojaId, janelaDias);
  const turmasOut = turmas.map(t => {
    if (!mov.disponivel) return { id: t.id, sugerido: null, pico: null };
    const iH = hNum(t.inicio), fH = hNum(t.fim); const fim = fH > iH ? fH : iH + 1;
    let pico = 0;
    t.dias.forEach((on, idx) => {
      if (!on) return;
      const pgdow = (idx + 1) % 7; // idx0=Seg→1 ... idx5=Sáb→6, idx6=Dom→0
      const porHora = mov.curva[pgdow] || {};
      for (let h = iH; h < fim; h++) { if ((porHora[h] || 0) > pico) pico = porHora[h]; }
    });
    const sugerido = pico > 0 ? Math.max(1, Math.ceil(pico / prod)) : 0;
    return { id: t.id, sugerido, pico: Math.round(pico) };
  });
  return { disponivel: mov.disponivel, produtividade: prod, janelaDias, turmas: turmasOut };
}

// ── LOTAÇÃO DO GRUPO: loja por pessoa por DIA-DA-SEMANA (0=Seg..6=Dom). Sem linha = loja-base. ──────
// O gerador usa isso como "loja do dia" (precomputa p.baseDia) — permite emprestar gente entre lojas.
function lotacaoMap(empresaId) {
  const map = {};
  for (const r of db.prepare('SELECT colaborador_id, dow, loja_id FROM esc_lotacao WHERE empresa_id=?').all(empresaId)) {
    (map[r.colaborador_id] = map[r.colaborador_id] || {})[r.dow] = r.loja_id;
  }
  return map;
}
function listarLotacao(empresaId, cidade) {
  const pessoas = listarPessoas(empresaId, cidade).filter(p => p.ativo && !p.volante && p.loja_base_id);
  const lojas = listarLojas(empresaId, cidade).map(l => ({ id: l.loja_id, nome: l.nome, apelido: l.apelido }));
  const map = lotacaoMap(empresaId);
  return { lojas, pessoas: pessoas.map(p => ({ colaborador_id: p.colaborador_id, nome: p.nome, funcao: p.funcao_escala || '', loja_base_id: p.loja_base_id, lotacao: map[p.colaborador_id] || {} })) };
}
function salvarLotacao(empresaId, b) {
  b = b || {};
  const cid = String(b.colaborador_id || ''); const dow = Number(b.dow);
  if (!cid || !(dow >= 0 && dow <= 6)) throw new Error('colaborador e dia-da-semana (0..6) são obrigatórios');
  const loja = b.loja_id ? String(b.loja_id) : '';
  if (!loja) { db.prepare('DELETE FROM esc_lotacao WHERE empresa_id=? AND colaborador_id=? AND dow=?').run(empresaId, cid, dow); return { ok: true, limpo: true }; }
  db.prepare(`INSERT INTO esc_lotacao (empresa_id, colaborador_id, dow, loja_id, atualizado_em)
    VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(empresa_id, colaborador_id, dow) DO UPDATE SET loja_id=excluded.loja_id, atualizado_em=datetime('now')`)
    .run(empresaId, cid, dow, loja);
  return { ok: true };
}
function salvarLotacaoSemana(empresaId, b) {
  b = b || {}; const cid = String(b.colaborador_id || '');
  if (!cid) throw new Error('colaborador é obrigatório');
  const tx = db.transaction(() => { for (let d = 0; d <= 6; d++) salvarLotacao(empresaId, { colaborador_id: cid, dow: d, loja_id: b.loja_id }); });
  tx(); return { ok: true };
}

module.exports = {
  DIAS, FUNCOES_ESCALA, coberturas, setCobertura,
  listarTurmas, salvarTurma, excluirTurma, curvaMovimentoLoja, sugerirTurmas,
  cidades, listarLojas, salvarLoja, listarPessoas, salvarPessoa,
  listarFerias, salvarFerias, excluirFerias,
  listarMotoTaxi, salvarMotoTaxi, excluirMotoTaxi,
  listarFeriados, salvarFeriado, excluirFeriado,
  getRegra, salvarRegra, cargaDia,
  lotacaoMap, listarLotacao, salvarLotacao, salvarLotacaoSemana,
};

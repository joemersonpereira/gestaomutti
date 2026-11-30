// 415_escala_trabalho.js — Módulo "Escala de Trabalho" (5x2/6x1) com gerador por recozimento, regras
// CLT/CCT, alertas e previsão de férias. Joe 2026-11-30 (spec regras-sistema-escala.md).
// REAPROVEITA os cadastros existentes: PESSOAS vêm de `colaboradores` (só a extensão esc_pessoa guarda
// os campos da escala) e LOJAS vêm de `lojas` (esc_loja guarda só a config por dia). Tabelas próprias
// (esc_*) pra não colidir com `feriado_escala`/`pontorep_*`/`escala_horario`, que são outros módulos.
// Idempotente, auto no boot.
const db = require('../connection');

// Config de ESCALA por loja (liga-se a lojas.id). Arrays de 7 posições (Seg..Dom) guardados em JSON.
db.exec(`
CREATE TABLE IF NOT EXISTS esc_loja (
  loja_id           TEXT PRIMARY KEY,         -- = lojas.id (reaproveita o cadastro de lojas)
  empresa_id        TEXT NOT NULL,
  atividade         TEXT DEFAULT 'farmacia',  -- farmacia | comercio (muda regra de feriado)
  abre_json         TEXT,                     -- [Seg..Dom] 1/0 — se abre no dia
  abertura_json     TEXT,                     -- ["07:30",...] por dia
  fechamento_json   TEXT,                     -- ["19:30",...] por dia
  necessidade_json  TEXT,                     -- [8,8,...] pessoas CLT por dia (estagiário fora)
  min_caixa_json    TEXT,                     -- mínimo de caixa por dia
  min_perfumista_json TEXT,                   -- mínimo de perfumista por dia
  min_entregador_json TEXT,                   -- mínimo de entregador por dia
  fecham_noite_json TEXT,                     -- quantas pessoas fecham à noite por dia (descanso 11h)
  atualizado_em     TEXT DEFAULT (datetime('now'))
);`);

// Extensão de ESCALA do colaborador (liga-se a colaboradores.id). Nome/CPF/estagiário/perfumista já
// vêm do cadastro; aqui só o que a escala precisa a mais.
db.exec(`
CREATE TABLE IF NOT EXISTS esc_pessoa (
  colaborador_id    TEXT PRIMARY KEY,         -- = colaboradores.id (NÃO duplica funcionário)
  empresa_id        TEXT NOT NULL,
  loja_base_id      TEXT,                     -- loja onde fica nos dias normais (null + volante=1 => volante)
  volante           INTEGER DEFAULT 0,        -- cobre qualquer loja da cidade
  funcao_escala     TEXT,                     -- Balcão | Caixa | Perfumaria | Entregador | Aux. de loja
  horario_semana    TEXT,                     -- "10:00-13:00 / 17:00-22:00" (1º horário = entrada p/ descanso 11h)
  fecha_noite       INTEGER DEFAULT 0,        -- faz o último turno
  domingo_quinzenal INTEGER DEFAULT 0,        -- domingo a cada 15 dias (art. 386 CLT)
  tambem_caixa      INTEGER DEFAULT 0,        -- pode cobrir o mínimo de caixa
  ativo             INTEGER DEFAULT 1,        -- fora da escala quando 0
  atualizado_em     TEXT DEFAULT (datetime('now'))
);`);

// Férias (período por colaborador). Nos dias de férias a pessoa fica como "Fé".
db.exec(`
CREATE TABLE IF NOT EXISTS esc_ferias (
  id             TEXT PRIMARY KEY,
  empresa_id     TEXT NOT NULL,
  colaborador_id TEXT NOT NULL,
  inicio         TEXT NOT NULL,               -- YYYY-MM-DD
  fim            TEXT NOT NULL,               -- YYYY-MM-DD
  criado_em      TEXT DEFAULT (datetime('now'))
);`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_esc_ferias_colab ON esc_ferias (colaborador_id, inicio)`);

// Feriados da escala. tipo: vedado (só plantão, sem compensar) | permitido. cidade vazio = todas.
db.exec(`
CREATE TABLE IF NOT EXISTS esc_feriado (
  id          TEXT PRIMARY KEY,
  empresa_id  TEXT NOT NULL,
  data        TEXT NOT NULL,                  -- YYYY-MM-DD
  nome        TEXT,
  tipo        TEXT DEFAULT 'permitido',       -- vedado | permitido
  cidade      TEXT DEFAULT '',                -- vazio = todas as cidades; preenchido = municipal
  criado_em   TEXT DEFAULT (datetime('now'))
);`);
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_esc_feriado ON esc_feriado (empresa_id, data, cidade)`);

// Situação de cada loja no feriado: normal (não vale ali) | fechada | plantao.
db.exec(`
CREATE TABLE IF NOT EXISTS esc_feriado_loja (
  feriado_id TEXT NOT NULL,
  loja_id    TEXT NOT NULL,
  situacao   TEXT DEFAULT 'normal',           -- normal | fechada | plantao
  PRIMARY KEY (feriado_id, loja_id)
);`);

// Parâmetros editáveis (uma linha por empresa) — nada de valor fixo no código (regra 4 do CLAUDE.md).
db.exec(`
CREATE TABLE IF NOT EXISTS esc_regra (
  empresa_id                   TEXT PRIMARY KEY,
  regime                       TEXT DEFAULT '5x2',   -- 5x2 | 6x1
  max_dias_seguidos            INTEGER DEFAULT 6,
  max_domingos_seguidos        INTEGER DEFAULT 2,
  preferir_domingos_alternados INTEGER DEFAULT 1,
  domingos_compensaveis_mes    INTEGER DEFAULT 2,
  abono_domingo                REAL DEFAULT 110,
  abono_feriado_permitido      REAL DEFAULT 110,
  abono_feriado_vedado         REAL DEFAULT 130,
  jornada_max_dom_fer          INTEGER DEFAULT 6,     -- horas
  descanso_min_horas           INTEGER DEFAULT 11,
  atualizado_em                TEXT DEFAULT (datetime('now'))
);`);

// Grade gerada (por empresa + cidade + mês). Guarda a escala e os ajustes manuais travados; os ALERTAS
// são recalculados na leitura (não são persistidos).
db.exec(`
CREATE TABLE IF NOT EXISTS esc_grade (
  id           TEXT PRIMARY KEY,
  empresa_id   TEXT NOT NULL,
  cidade       TEXT NOT NULL,
  ano          INTEGER NOT NULL,
  mes          INTEGER NOT NULL,
  payload_json TEXT,                          -- grade + ajustes manuais (travados)
  gerado_em    TEXT DEFAULT (datetime('now'))
);`);
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_esc_grade ON esc_grade (empresa_id, cidade, ano, mes)`);

console.log('✅ migration 415: escala de trabalho (esc_loja, esc_pessoa, esc_ferias, esc_feriado(+loja), esc_regra, esc_grade)');

/* === Caminho técnico v2.0 (Postgres) ===
-- PESSOAS e LOJAS reaproveitam colaboradores/lojas; as tabelas esc_* só estendem.
CREATE TABLE IF NOT EXISTS esc_loja (
  loja_id uuid PRIMARY KEY REFERENCES lojas(id) ON DELETE CASCADE, empresa_id text NOT NULL,
  atividade text DEFAULT 'farmacia',
  abre int[] , abertura text[], fechamento text[], necessidade int[],
  min_caixa int[], min_perfumista int[], min_entregador int[], fecham_noite int[],
  atualizado_em timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS esc_pessoa (
  colaborador_id uuid PRIMARY KEY REFERENCES colaboradores(id) ON DELETE CASCADE, empresa_id text NOT NULL,
  loja_base_id uuid REFERENCES lojas(id), volante boolean DEFAULT false, funcao_escala text,
  horario_semana text, fecha_noite boolean DEFAULT false, domingo_quinzenal boolean DEFAULT false,
  tambem_caixa boolean DEFAULT false, ativo boolean DEFAULT true, atualizado_em timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS esc_ferias (
  id uuid PRIMARY KEY, empresa_id text NOT NULL, colaborador_id uuid REFERENCES colaboradores(id) ON DELETE CASCADE,
  inicio date NOT NULL, fim date NOT NULL, criado_em timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS esc_feriado (
  id uuid PRIMARY KEY, empresa_id text NOT NULL, data date NOT NULL, nome text,
  tipo text DEFAULT 'permitido', cidade text DEFAULT '', criado_em timestamptz DEFAULT now(),
  UNIQUE (empresa_id, data, cidade));
CREATE TABLE IF NOT EXISTS esc_feriado_loja (
  feriado_id uuid REFERENCES esc_feriado(id) ON DELETE CASCADE, loja_id uuid REFERENCES lojas(id),
  situacao text DEFAULT 'normal', PRIMARY KEY (feriado_id, loja_id));
CREATE TABLE IF NOT EXISTS esc_regra (
  empresa_id text PRIMARY KEY, regime text DEFAULT '5x2', max_dias_seguidos int DEFAULT 6,
  max_domingos_seguidos int DEFAULT 2, preferir_domingos_alternados boolean DEFAULT true,
  domingos_compensaveis_mes int DEFAULT 2, abono_domingo numeric DEFAULT 110,
  abono_feriado_permitido numeric DEFAULT 110, abono_feriado_vedado numeric DEFAULT 130,
  jornada_max_dom_fer int DEFAULT 6, descanso_min_horas int DEFAULT 11, atualizado_em timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS esc_grade (
  id uuid PRIMARY KEY, empresa_id text NOT NULL, cidade text NOT NULL, ano int NOT NULL, mes int NOT NULL,
  payload_json jsonb, gerado_em timestamptz DEFAULT now(), UNIQUE (empresa_id, cidade, ano, mes));
*/

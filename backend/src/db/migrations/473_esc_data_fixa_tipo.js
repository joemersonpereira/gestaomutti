// 473_esc_data_fixa_tipo.js — a tabela esc_feriado_vaga passa a guardar também DOMINGOS de rodízio
// explícito por data (ex.: Rio Real manda a escala mensal com datas certas, 20/12 é CONFRA). O `tipo`
// separa 'feriado' (quem não trabalha fica em descanso de feriado) de 'domingo' (fica de folga).
const db = require('../connection');

const cols = db.prepare("PRAGMA table_info(esc_feriado_vaga)").all().map(c => c.name);
if (!cols.includes('tipo')) {
  db.prepare("ALTER TABLE esc_feriado_vaga ADD COLUMN tipo TEXT NOT NULL DEFAULT 'feriado'").run();
}

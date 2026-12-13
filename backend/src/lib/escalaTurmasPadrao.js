// escalaTurmasPadrao.js — Joe 2026-12-12 (Escala): turmas PADRÃO de Entre Rios vindas das planilhas
// 'horario padrão.xlsx' (seg–sex + domingo) e 'SABADO.xlsx'. Dataset EMBUTIDO (produção não tem o arquivo).
// Cada turma: faixas (1 ou 2), dias (dow 0=Seg..6=Dom), min por função (qtd da planilha). Estágio = mão-extra
// (min vazio). O botão 'Aplicar turmas da planilha' apaga as turmas da loja e recria a partir daqui; o Joe
// ajusta a quantidade e marca 🔒 Oficial nas cruciais. Entram como NORMAIS (geram alerta de turno descoberto).
//
// ── Caminho técnico v2.0 (Postgres) ──────────────────────────────────────────
// Seed idempotente em esc_turma a partir deste array (mesmos campos: loja_id, nome, faixas_json jsonb,
// dias_json jsonb, min_func_json jsonb, oficial/opcional boolean, ordem int). Reaplicável por cidade.
const db = require('../db/connection');
const esc = require('./escalaTrabalho');

const TURMAS_PADRAO = [
  {"loja_id":"loja-entrerioss1","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma 1","faixas":[{"inicio":"07:30","fim":"11:30"},{"inicio":"13:00","fim":"17:00"}],"funcao":"Balcão","qtd":3,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerioss1","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Entrada","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"15:00","fim":"19:00"}],"funcao":"Balcão","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerioss1","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Perfumista","faixas":[{"inicio":"08:00","fim":"13:00"},{"inicio":"15:00","fim":"18:00"}],"funcao":"Perfumaria","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerioss1","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Extra","faixas":[{"inicio":"08:30","fim":"13:00"},{"inicio":"15:00","fim":"18:30"}],"funcao":"Balcão","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerioss1","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma 2","faixas":[{"inicio":"07:30","fim":"13:00"},{"inicio":"17:00","fim":"19:30"}],"funcao":"Balcão","qtd":3,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-ultraentrerios","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma 1","faixas":[{"inicio":"07:30","fim":"11:30"},{"inicio":"13:00","fim":"17:00"}],"funcao":"Balcão","qtd":2,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-ultraentrerios","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Perfumista","faixas":[{"inicio":"07:30","fim":"13:00"},{"inicio":"15:30","fim":"18:00"}],"funcao":"Perfumaria","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-ultraentrerios","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Entrada","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"14:00","fim":"18:00"}],"funcao":"Balcão","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-ultraentrerios","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma 2","faixas":[{"inicio":"08:00","fim":"13:00"},{"inicio":"15:30","fim":"18:30"}],"funcao":"Balcão","qtd":2,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma 1","faixas":[{"inicio":"07:00","fim":"11:00"},{"inicio":"13:00","fim":"17:00"}],"funcao":"Balcão","qtd":4,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Bel","faixas":[{"inicio":"07:00","fim":"13:00"}],"funcao":"Perfumaria","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno extra","faixas":[{"inicio":"09:00","fim":"13:00"},{"inicio":"16:00","fim":"20:00"}],"funcao":"Balcão","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno extra #2","faixas":[{"inicio":"14:00","fim":"22:00"}],"funcao":"Balcão","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma 2","faixas":[{"inicio":"10:00","fim":"13:00"},{"inicio":"17:00","fim":"22:00"}],"funcao":"Balcão","qtd":4,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Entrada","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"15:00","fim":"19:00"}],"funcao":"Balcão","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Perfumista 1","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"14:00","fim":"18:00"}],"funcao":"Perfumaria","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Perfumista 2","faixas":[{"inicio":"09:00","fim":"13:00"},{"inicio":"16:00","fim":"20:00"}],"funcao":"Perfumaria","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma Online 1","faixas":[{"inicio":"07:00","fim":"11:00"},{"inicio":"13:00","fim":"17:00"}],"funcao":"Online","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Irys","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"15:00","fim":"19:00"}],"funcao":"Online","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turno Extra Online","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"15:00","fim":"19:00"}],"funcao":"Online","qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma Online 2","faixas":[{"inicio":"10:00","fim":"13:00"},{"inicio":"17:00","fim":"22:00"}],"funcao":"Online","qtd":2,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma E.1","faixas":[{"inicio":"07:00","fim":"11:00"},{"inicio":"13:00","fim":"17:00"}],"funcao":null,"qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma E.Extra","faixas":[{"inicio":"08:00","fim":"11:30"},{"inicio":"13:30","fim":"18:00"}],"funcao":null,"qtd":1,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"segsex","diaLabel":"Seg–Sex","nome":"Turma E.2","faixas":[{"inicio":"10:00","fim":"13:00"},{"inicio":"17:00","fim":"22:00"}],"funcao":null,"qtd":2,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO T. 1","faixas":[{"inicio":"08:00","fim":"11:00"},{"inicio":"14:00","fim":"19:30"}],"funcao":"Balcão","qtd":2,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO T. 2","faixas":[{"inicio":"08:00","fim":"14:00"},{"inicio":"17:00","fim":"20:00"}],"funcao":"Balcão","qtd":2,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO APOIO","faixas":[{"inicio":"08:00","fim":"13:00"},{"inicio":"16:30","fim":"19:30"}],"funcao":"Balcão","qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO T. 1 Online","faixas":[{"inicio":"08:00","fim":"11:00"},{"inicio":"14:00","fim":"19:30"}],"funcao":"Online","qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO T. 2 Online","faixas":[{"inicio":"08:00","fim":"14:00"},{"inicio":"17:00","fim":"20:00"}],"funcao":"Online","qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO T. Ex Online","faixas":[{"inicio":"08:00","fim":"13:30"},{"inicio":"17:00","fim":"20:00"}],"funcao":"Online","qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO Estagio 1","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO Estagio 2","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO Estagio 3","faixas":[{"inicio":"13:00","fim":"18:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO Estagio 4","faixas":[{"inicio":"15:00","fim":"20:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO T. 1 Entrega 1","faixas":[{"inicio":"09:00","fim":"14:00"},{"inicio":"17:00","fim":"20:00"}],"funcao":"Entregador","qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO T. 1 Entrega 2","faixas":[{"inicio":"11:00","fim":"15:00"},{"inicio":"16:00","fim":"20:00"}],"funcao":"Entregador","qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerios2","dia":"domingo","diaLabel":"Domingo","nome":"DOMINGO Entrega Apoio","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"14:00","fim":"18:00"}],"funcao":"Entregador","qtd":1,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Balcao 07:30-13:00","faixas":[{"inicio":"07:30","fim":"13:00"}],"funcao":"Balcão","qtd":3,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Balcao 08:00-13:00","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":"Balcão","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Perfumista 07:30-13:00","faixas":[{"inicio":"07:30","fim":"13:00"}],"funcao":"Perfumaria","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Caixa 07:30-13:00","faixas":[{"inicio":"07:30","fim":"13:00"}],"funcao":"Caixa","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Estágio 08:00-13:00","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":"Balcão","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Caixa 08:00-14:00","faixas":[{"inicio":"08:00","fim":"14:00"}],"funcao":"Caixa","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Entrada 09:00-14:00","faixas":[{"inicio":"09:00","fim":"14:00"}],"funcao":"Balcão","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Balcao 13:00-19:00","faixas":[{"inicio":"13:00","fim":"19:00"}],"funcao":"Balcão","qtd":2,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerioss1","dia":"sabado","diaLabel":"Sábado","nome":"Caixa 14:00-19:00","faixas":[{"inicio":"14:00","fim":"19:00"}],"funcao":"Caixa","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Balcao 07:00-14:30","faixas":[{"inicio":"07:00","fim":"14:30"}],"funcao":"Balcão","qtd":4,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Balcao 14:30-22:00","faixas":[{"inicio":"14:30","fim":"22:00"}],"funcao":"Balcão","qtd":4,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Entrada 09:00-14:00","faixas":[{"inicio":"09:00","fim":"14:00"}],"funcao":"Balcão","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Perfumaria 08:00-14:00","faixas":[{"inicio":"08:00","fim":"14:00"}],"funcao":"Perfumaria","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Perfumaria 15:00-21:00","faixas":[{"inicio":"15:00","fim":"21:00"}],"funcao":"Perfumaria","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Caixa 07:00-14:30","faixas":[{"inicio":"07:00","fim":"14:30"}],"funcao":"Caixa","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Caixa 14:30-22:00","faixas":[{"inicio":"14:30","fim":"22:00"}],"funcao":"Caixa","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Online 07:00-14:30","faixas":[{"inicio":"07:00","fim":"14:30"}],"funcao":"Online","qtd":3,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Online 14:30-22:00","faixas":[{"inicio":"14:30","fim":"22:00"}],"funcao":"Online","qtd":2,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Sup Entrega 17:00-22:00","faixas":[{"inicio":"17:00","fim":"22:00"}],"funcao":null,"qtd":2,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Sup Entrega 08:00-13:00","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Entregador 07:00-14:29","faixas":[{"inicio":"07:00","fim":"14:29"}],"funcao":"Entregador","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Entregador 07:00-14:30","faixas":[{"inicio":"07:00","fim":"14:30"}],"funcao":"Entregador","qtd":2,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Entregador 14:30-22:00","faixas":[{"inicio":"14:30","fim":"22:00"}],"funcao":"Entregador","qtd":2,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Entrega 07:00-13:00","faixas":[{"inicio":"07:00","fim":"13:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Entrega 13:00-18:00","faixas":[{"inicio":"13:00","fim":"18:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Entrega 17:00-22:00","faixas":[{"inicio":"17:00","fim":"22:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Geral 08:00-13:00","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Geral 13:00-17:00","faixas":[{"inicio":"13:00","fim":"17:00"}],"funcao":null,"qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-entrerios2","dia":"sabado","diaLabel":"Sábado","nome":"Estagio-Geral 17:00-22:00","faixas":[{"inicio":"17:00","fim":"22:00"}],"funcao":null,"qtd":2,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-ultraentrerios","dia":"sabado","diaLabel":"Sábado","nome":"Balcao 07:30-14:00","faixas":[{"inicio":"07:30","fim":"14:00"}],"funcao":"Balcão","qtd":3,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-ultraentrerios","dia":"sabado","diaLabel":"Sábado","nome":"Balcao 07:30-13:00","faixas":[{"inicio":"07:30","fim":"13:00"}],"funcao":"Balcão","qtd":3,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-ultraentrerios","dia":"sabado","diaLabel":"Sábado","nome":"Entrada 08:00-13:00","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":"Balcão","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-ultraentrerios","dia":"sabado","diaLabel":"Sábado","nome":"Perfumista 07:30-12:30","faixas":[{"inicio":"07:30","fim":"12:30"}],"funcao":"Perfumaria","qtd":1,"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-ultraentrerios","dia":"sabado","diaLabel":"Sábado","nome":"Estagio 08:00-13:00","faixas":[{"inicio":"08:00","fim":"13:00"}],"funcao":null,"qtd":2,"dias":[0,0,0,0,0,1,0]},

  // ── RIO REAL (loja nova) — 7 turnos: 3 semana + estágio + 2 sábado + domingo. Joe 2026-12-12.
  // Horários reais da tela do Pulsy (seg a sex, com intervalo). Sábado = 2 turnos (rodízio pelo sistema).
  // Domingo = 08:00–12:00 (era o bug: sem turno de domingo, a grade puxava o horário de semana).
  {"loja_id":"loja-rioreal","dia":"segsex","diaLabel":"Seg–Sex","nome":"Abertura","faixas":[{"inicio":"07:00","fim":"11:00"},{"inicio":"13:00","fim":"17:00"}],"minFunc":{"Balcão":3,"Caixa":1,"Perfumaria":2,"Entregador":1},"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-rioreal","dia":"segsex","diaLabel":"Seg–Sex","nome":"Intermediário","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"14:00","fim":"18:00"}],"minFunc":{"Balcão":1,"Operador Loja":1},"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-rioreal","dia":"segsex","diaLabel":"Seg–Sex","nome":"Fechamento","faixas":[{"inicio":"09:00","fim":"13:00"},{"inicio":"17:00","fim":"21:00"}],"minFunc":{"Balcão":4,"Caixa":2,"Perfumaria":1,"Entregador":1},"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-rioreal","dia":"segsex","diaLabel":"Seg–Sex","nome":"Estágio","faixas":[{"inicio":"15:00","fim":"20:00"}],"minFunc":{"Estágio":1},"oficial":0,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-rioreal","dia":"sabado","diaLabel":"Sábado","nome":"Sábado manhã","faixas":[{"inicio":"07:00","fim":"13:00"}],"minFunc":{"Balcão":3,"Caixa":1,"Perfumaria":1},"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-rioreal","dia":"sabado","diaLabel":"Sábado","nome":"Sábado tarde","faixas":[{"inicio":"13:00","fim":"20:00"}],"minFunc":{"Balcão":3,"Caixa":1,"Perfumaria":1},"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-rioreal","dia":"domingo","diaLabel":"Domingo","nome":"Domingo","faixas":[{"inicio":"08:00","fim":"12:00"}],"minFunc":{"Balcão":2,"Caixa":1},"dias":[0,0,0,0,0,0,1]},

  // ── FARMA ROCHA (Inhambupe) — loja 07:00–22:00. Joe 2026-12-12. Janelas reais da tela do Pulsy.
  // Semana: Abertura 07-11/13-17, Intermediário 08-12/14-18, Fechamento 10-13/17-22, estágios 13-18 e 17-22.
  // Domingo = 7 turnos (do detalhe do domingo da loja). Qtd por função é um ponto de partida — ajuste na tela.
  {"loja_id":"loja-farmarocha","dia":"segsex","diaLabel":"Seg–Sex","nome":"Abertura","faixas":[{"inicio":"07:00","fim":"11:00"},{"inicio":"13:00","fim":"17:00"}],"minFunc":{"Balcão":3,"Caixa":1,"Entregador":1},"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-farmarocha","dia":"segsex","diaLabel":"Seg–Sex","nome":"Intermediário","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"14:00","fim":"18:00"}],"minFunc":{"Balcão":1,"Operador Loja":1,"Farmacêutico":1},"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-farmarocha","dia":"segsex","diaLabel":"Seg–Sex","nome":"Fechamento","faixas":[{"inicio":"10:00","fim":"13:00"},{"inicio":"17:00","fim":"22:00"}],"minFunc":{"Balcão":3,"Caixa":1,"Perfumaria":1},"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-farmarocha","dia":"segsex","diaLabel":"Seg–Sex","nome":"Estágio tarde","faixas":[{"inicio":"13:00","fim":"18:00"}],"minFunc":{"Estágio":2},"oficial":0,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-farmarocha","dia":"segsex","diaLabel":"Seg–Sex","nome":"Estágio noite","faixas":[{"inicio":"17:00","fim":"22:00"}],"minFunc":{"Estágio":1},"oficial":0,"dias":[1,1,1,1,1,0,0]},
  {"loja_id":"loja-farmarocha","dia":"sabado","diaLabel":"Sábado","nome":"Sábado manhã","faixas":[{"inicio":"07:00","fim":"14:00"}],"minFunc":{"Balcão":3,"Caixa":1},"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-farmarocha","dia":"sabado","diaLabel":"Sábado","nome":"Sábado tarde","faixas":[{"inicio":"14:00","fim":"22:00"}],"minFunc":{"Balcão":3,"Caixa":1},"dias":[0,0,0,0,0,1,0]},
  {"loja_id":"loja-farmarocha","dia":"domingo","diaLabel":"Domingo","nome":"Domingo T.1","faixas":[{"inicio":"08:00","fim":"11:00"},{"inicio":"14:00","fim":"21:00"}],"minFunc":{"Balcão":1},"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-farmarocha","dia":"domingo","diaLabel":"Domingo","nome":"Domingo T.2","faixas":[{"inicio":"08:00","fim":"14:00"},{"inicio":"17:00","fim":"21:00"}],"minFunc":{"Balcão":1},"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-farmarocha","dia":"domingo","diaLabel":"Domingo","nome":"Domingo T.3","faixas":[{"inicio":"08:00","fim":"13:00"},{"inicio":"16:00","fim":"21:00"}],"minFunc":{"Balcão":1},"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-farmarocha","dia":"domingo","diaLabel":"Domingo","nome":"Domingo Caixa","faixas":[{"inicio":"08:00","fim":"10:00"},{"inicio":"14:00","fim":"21:00"}],"minFunc":{"Caixa":1},"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-farmarocha","dia":"domingo","diaLabel":"Domingo","nome":"Domingo Entrega","faixas":[{"inicio":"08:00","fim":"12:00"},{"inicio":"17:00","fim":"21:00"}],"minFunc":{"Entregador":1},"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-farmarocha","dia":"domingo","diaLabel":"Domingo","nome":"Domingo Estágio 1","faixas":[{"inicio":"10:00","fim":"15:00"}],"minFunc":{"Estágio":1},"oficial":0,"dias":[0,0,0,0,0,0,1]},
  {"loja_id":"loja-farmarocha","dia":"domingo","diaLabel":"Domingo","nome":"Domingo Estágio 2","faixas":[{"inicio":"16:00","fim":"21:00"}],"minFunc":{"Estágio":1},"oficial":0,"dias":[0,0,0,0,0,0,1]}
];

function _plano(empresaId, cidade) {
  const lojasCid = new Set(esc.listarLojas(empresaId, cidade).map(l => l.loja_id));
  const alvo = TURMAS_PADRAO.filter(t => lojasCid.has(t.loja_id));
  const ord = {};
  return alvo.map(t => {
    ord[t.loja_id] = ord[t.loja_id] || 0;
    // Duas formas de definir o mínimo da turma:
    //  • funcao + qtd        → mínimo de UMA função (ex.: Balcão 3). Entra OFICIAL (operacional).
    //  • minFunc {f:n,…}     → mínimo de VÁRIAS funções no mesmo turno (ex.: Abertura = Balcão 3, Caixa 1…).
    // oficial pode vir explícito no item (ex.: estágio = Normal). Default: operacional=Oficial, estágio=Normal.
    const min_func = t.minFunc ? t.minFunc : (t.funcao ? { [t.funcao]: t.qtd } : { 'Estágio': t.qtd });
    const oficial = t.oficial != null ? t.oficial : ((t.funcao || t.minFunc) ? 1 : 0);
    const totalQtd = t.minFunc ? Object.values(t.minFunc).reduce((a, b) => a + b, 0) : t.qtd;
    const funcLabel = t.minFunc ? Object.entries(t.minFunc).map(([k, v]) => `${k} ${v}`).join(' · ') : (t.funcao || 'Estágio (extra)');
    return {
      loja_id: t.loja_id, nome: t.nome, faixas: t.faixas, dias: t.dias,
      min_func,
      opcional: 0, oficial, ordem: ord[t.loja_id]++, ativo: true,
      _dia: t.diaLabel, _func: funcLabel, _qtd: totalQtd,
    };
  });
}
function preview(empresaId, cidade) {
  const plano = _plano(empresaId, cidade);
  const ap = {}; esc.listarLojas(empresaId, cidade).forEach(l => { ap[l.loja_id] = l.apelido || l.nome; });
  return {
    total: plano.length,
    lojas: [...new Set(plano.map(p => ap[p.loja_id] || p.loja_id))],
    plano: plano.map(p => ({ loja: ap[p.loja_id] || p.loja_id, dia: p._dia, nome: p.nome, func: p._func, qtd: p._qtd, faixas: p.faixas.map(f => f.inicio + '-' + f.fim).join(' / ') })),
  };
}
function aplicar(empresaId, cidade) {
  const plano = _plano(empresaId, cidade);
  if (!plano.length) throw new Error('Nenhuma loja desta cidade tem turma padrão na planilha.');
  const lojas = [...new Set(plano.map(p => p.loja_id))];
  const tx = db.transaction(() => {
    for (const lid of lojas) db.prepare('DELETE FROM esc_turma WHERE empresa_id=? AND loja_id=?').run(empresaId, lid);
    for (const p of plano) esc.salvarTurma(empresaId, p);
  });
  tx();
  return { ok: true, criadas: plano.length, lojas: lojas.length };
}
module.exports = { TURMAS_PADRAO, preview, aplicar };

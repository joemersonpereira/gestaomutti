// components/graficoAcessivel.js — Acessibilidade para DALTÔNICO (Joe é daltônico, 2026-12-30).
// Regra: nenhum gráfico pode depender SÓ de cor. Cada série ganha um segundo e terceiro sinal:
//   • cor da paleta SEGURA (Okabe-Ito, distinguível por quase todos os tipos de daltonismo)
//   • TRAÇO (strokeDasharray) diferente
//   • FORMA do marcador (círculo/quadrado/triângulo/losango/…)
// E barras de entrada/saída (verde/vermelho) ganham POSIÇÃO (acima/abaixo do zero) + HACHURA + ▲/▼.
// Ver [[feedback-daltonico-graficos]]. v2.0: é só frontend, não tem schema.
import React from 'react';

// Paleta Okabe-Ito (ordem fixa; nunca ciclar como arco-íris). Evita o par verde×vermelho.
export const PALETA_SEGURA = [
  '#0072B2', // azul
  '#E69F00', // laranja
  '#CC79A7', // roxo-rosado
  '#009E73', // verde-azulado
  '#56B4E9', // azul-céu
  '#D55E00', // vermelho-alaranjado
  '#F0E442', // amarelo
  '#000000', // preto
];
// Cinza neutro para séries "parado/sem giro/contexto" (não entra na paleta de distinção).
export const COR_NEUTRA = '#8a8a8a';

// Traço e forma por índice de série (combina com a cor para dar 3 sinais).
const DASHES = ['none', '9 5', '2 5', '11 4 2 4', '6 3', '1 6'];
const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'cross', 'wye'];
export const SIMBOLO = { circle: '●', square: '■', triangle: '▲', diamond: '◆', cross: '✚', wye: 'Y' };

// Estilo completo de uma série pelo índice: { cor, dash, shape, simbolo }.
export function estiloSerie(i, { neutra = false } = {}) {
  const idx = ((i % PALETA_SEGURA.length) + PALETA_SEGURA.length) % PALETA_SEGURA.length;
  const shape = SHAPES[i % SHAPES.length];
  return { cor: neutra ? COR_NEUTRA : PALETA_SEGURA[idx], dash: DASHES[i % DASHES.length], shape, simbolo: SIMBOLO[shape] };
}

// Marcador por FORMA (não só cor). Use dentro de um <svg>.
export function MarcaForma({ shape, cx, cy, r = 4, fill, stroke = '#fff', onClick, style }) {
  const common = { fill, stroke, strokeWidth: 1.2, onClick, style };
  if (shape === 'square') return <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} {...common} />;
  if (shape === 'triangle') return <polygon points={`${cx},${cy - r * 1.15} ${cx - r},${cy + r * 0.85} ${cx + r},${cy + r * 0.85}`} {...common} />;
  if (shape === 'diamond') return <polygon points={`${cx},${cy - r * 1.25} ${cx + r * 1.1},${cy} ${cx},${cy + r * 1.25} ${cx - r * 1.1},${cy}`} {...common} />;
  if (shape === 'cross') return <path d={`M${cx - r},${cy} H${cx + r} M${cx},${cy - r} V${cy + r}`} fill="none" stroke={fill} strokeWidth={r * 0.9} onClick={onClick} style={style} />;
  if (shape === 'wye') return <path d={`M${cx},${cy} V${cy + r} M${cx},${cy} L${cx - r * 0.9},${cy - r * 0.6} M${cx},${cy} L${cx + r * 0.9},${cy - r * 0.6}`} fill="none" stroke={fill} strokeWidth={r * 0.8} onClick={onClick} style={style} />;
  return <circle cx={cx} cy={cy} r={r} {...common} />;
}

// <defs> com uma hachura (listras diagonais) para pintar barras "negativas/saída" sem depender da cor.
// Use: <HachuraDefs id="hx" cor="#D55E00" /> e depois fill="url(#hx)".
export function HachuraDefs({ id, cor, fundo = 'transparent' }) {
  return (
    <defs>
      <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
        <rect width="6" height="6" fill={fundo} />
        <line x1="0" y1="0" x2="0" y2="6" stroke={cor} strokeWidth="3" />
      </pattern>
    </defs>
  );
}

// Par de cores para subiu/caiu (entrada/saída) seguras p/ daltônico: azul (sobe) × laranja (cai).
// Sempre acompanhar de ▲/▼ e/ou posição/hachura — nunca a cor sozinha.
export const SOBE = '#0072B2';   // azul
export const CAI = '#D55E00';    // vermelho-alaranjado (distinto do azul p/ daltônico)
export const seta = v => (Number(v) >= 0 ? '▲' : '▼');

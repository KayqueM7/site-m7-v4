/* =====================================================================
   M7 GROUP · v4 — formações
   Cada formação é uma lista de N alvos (x,y,z) num espaço local pequeno,
   mais ou menos dentro de [-1, 1]. O mundo decide onde ela fica, o tamanho
   e a rotação; os grânulos só perseguem os alvos.

   As silhuetas 2D saem de um canvas: desenha-se a forma, lê-se os pixels
   preenchidos e sorteiam-se pontos dentro deles.
   ===================================================================== */
import { R, HALF } from "./capsule.js";
import { rng } from "./studio.js";

const TAU = Math.PI * 2;

/* contorno do Brasil em lon/lat — Natural Earth (domínio público), 1:110m */
const BRASIL = [[-57.63,-30.22],[-56.29,-28.85],[-55.16,-27.88],[-54.49,-27.47],[-53.65,-26.92],[-53.63,-26.12],[-54.13,-25.55],[-54.63,-25.74],[-54.43,-25.16],[-54.29,-24.57],[-54.29,-24.02],[-54.65,-23.84],[-55.03,-24],[-55.4,-23.96],[-55.52,-23.57],[-55.61,-22.66],[-55.8,-22.36],[-56.47,-22.09],[-56.88,-22.28],[-57.94,-22.09],[-57.87,-20.73],[-58.17,-20.18],[-57.85,-19.97],[-57.95,-19.4],[-57.68,-18.96],[-57.5,-18.17],[-57.73,-17.55],[-58.28,-17.27],[-58.39,-16.88],[-58.24,-16.3],[-60.16,-16.26],[-60.54,-15.09],[-60.25,-15.08],[-60.26,-14.65],[-60.46,-14.35],[-60.5,-13.78],[-61.08,-13.48],[-61.71,-13.49],[-62.13,-13.2],[-62.8,-13],[-63.2,-12.63],[-64.32,-12.46],[-65.4,-11.57],[-65.32,-10.9],[-65.44,-10.51],[-65.34,-9.76],[-66.65,-9.93],[-67.17,-10.31],[-68.05,-10.71],[-68.27,-11.01],[-68.79,-11.04],[-69.53,-10.95],[-70.09,-11.12],[-70.55,-11.01],[-70.48,-9.49],[-71.3,-10.08],[-72.18,-10.05],[-72.56,-9.52],[-73.23,-9.46],[-73.02,-9.03],[-73.57,-8.42],[-73.99,-7.52],[-73.72,-7.34],[-73.72,-6.92],[-73.12,-6.63],[-73.22,-6.09],[-72.96,-5.74],[-72.89,-5.27],[-71.75,-4.59],[-70.93,-4.4],[-70.79,-4.25],[-69.89,-4.3],[-69.44,-1.56],[-69.42,-1.12],[-69.58,-0.55],[-70.02,-0.19],[-70.02,0.54],[-69.45,0.71],[-69.25,0.6],[-69.22,0.99],[-69.8,1.09],[-69.82,1.71],[-67.87,1.69],[-67.54,2.04],[-67.26,1.72],[-67.07,1.13],[-66.88,1.25],[-66.33,0.72],[-65.55,0.79],[-65.35,1.1],[-64.61,1.33],[-64.2,1.49],[-64.08,1.92],[-63.37,2.2],[-63.42,2.41],[-64.27,2.5],[-64.41,3.13],[-64.37,3.8],[-64.82,4.06],[-64.63,4.15],[-63.89,4.02],[-63.09,3.77],[-62.8,4.01],[-62.09,4.16],[-60.97,4.54],[-60.6,4.92],[-60.73,5.2],[-60.21,5.24],[-59.98,5.01],[-60.11,4.57],[-59.77,4.42],[-59.54,3.96],[-59.82,3.61],[-59.97,2.76],[-59.72,2.25],[-59.65,1.79],[-59.03,1.32],[-58.54,1.27],[-58.43,1.46],[-58.11,1.51],[-57.66,1.68],[-57.34,1.95],[-56.78,1.86],[-56.54,1.9],[-56,1.82],[-55.91,2.02],[-56.07,2.22],[-55.97,2.51],[-55.57,2.42],[-55.1,2.52],[-54.52,2.31],[-54.09,2.11],[-53.78,2.38],[-53.55,2.33],[-53.42,2.05],[-52.94,2.12],[-52.56,2.5],[-52.25,3.24],[-51.66,4.16],[-51.32,4.2],[-51.07,3.65],[-50.51,1.9],[-49.97,1.74],[-49.95,1.05],[-50.7,0.22],[-50.39,-0.08],[-48.62,-0.24],[-48.58,-1.24],[-47.82,-0.58],[-46.57,-0.94],[-44.91,-1.55],[-44.42,-2.14],[-44.58,-2.69],[-43.42,-2.38],[-41.47,-2.91],[-39.98,-2.87],[-38.5,-3.7],[-37.22,-4.82],[-36.45,-5.11],[-35.6,-5.15],[-35.24,-5.46],[-34.9,-6.74],[-34.73,-7.34],[-35.13,-9],[-35.64,-9.65],[-37.05,-11.04],[-37.68,-12.17],[-38.42,-13.04],[-38.67,-13.06],[-38.95,-13.79],[-38.88,-15.67],[-39.16,-17.21],[-39.27,-17.87],[-39.58,-18.26],[-39.76,-19.6],[-40.77,-20.9],[-40.94,-21.94],[-41.75,-22.37],[-41.99,-22.97],[-43.07,-22.97],[-44.65,-23.35],[-45.35,-23.8],[-46.47,-24.09],[-47.65,-24.89],[-48.5,-25.88],[-48.64,-26.62],[-48.47,-27.18],[-48.66,-28.19],[-48.89,-28.67],[-49.59,-29.22],[-50.7,-30.98],[-51.58,-31.78],[-52.26,-32.25],[-52.71,-33.2],[-53.37,-33.77],[-53.65,-33.2],[-53.21,-32.73],[-53.79,-32.05],[-54.57,-31.49],[-55.6,-30.85],[-55.97,-30.88],[-56.98,-30.11],[-57.63,-30.22]];
const BR = { lon: -54.36, lat: -14.26, kx: 0.969, s: 118 / 19.5 };
const brXY = (lon, lat) => [(lon - BR.lon) * BR.kx * BR.s, -(lat - BR.lat) * BR.s];   // espaço de desenho (y para baixo)
const SP = brXY(-46.63, -23.55);

/* ---------------------------------------------------------------
   Amostragem de máscara: desenha em [-128,128] e devolve N pontos em
   [-1,1] (y para cima) dentro do que foi pintado.
   --------------------------------------------------------------- */
function mask(draw, size = 320) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const c = cv.getContext("2d", { willReadFrequently: true });
  c.translate(size / 2, size / 2);
  c.scale(size / 256, size / 256);
  c.fillStyle = c.strokeStyle = "#fff";
  c.lineCap = c.lineJoin = "round";
  draw(c);
  const data = c.getImageData(0, 0, size, size).data;
  const pix = [];
  for (let i = 0; i < size * size; i++) if (data[i * 4 + 3] > 110) pix.push(i);
  return { pix, size };
}

function fromMask(m, out, from, to, rnd, depth) {
  const { pix, size } = m;
  if (!pix.length) return;
  for (let i = from; i < to; i++) {
    const p = pix[(rnd() * pix.length) | 0];
    out[i * 3] = ((p % size) + rnd()) / size * 2 - 1;
    out[i * 3 + 1] = 1 - (((p / size) | 0) + rnd()) / size * 2;
    out[i * 3 + 2] = (rnd() - 0.5) * 2 * depth;
  }
}

const line = (c, x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };

/* ---------------------------------------------------------------
   Os seis símbolos da estrutura
   --------------------------------------------------------------- */
const ICONS = [
  /* 01 · medicamentos injetáveis — seringa */
  c => {
    c.rotate(-Math.PI / 4); c.scale(1.2, 1.2); c.translate(12, 0);
    c.lineWidth = 9;
    c.beginPath(); c.roundRect(-58, -23, 106, 46, 8); c.stroke();     // corpo
    c.fillRect(-50, -15, 50, 30);                                      // líquido
    c.lineWidth = 6;
    line(c, 14, -23, 14, -9); line(c, 32, -23, 32, -9);                // graduação
    c.lineWidth = 10;
    line(c, 48, -37, 48, 37);                                          // aba
    line(c, 48, 0, 94, 0);                                             // haste
    line(c, 94, -26, 94, 26);                                          // apoio do polegar
    c.fillRect(-76, -10, 19, 20);                                      // canhão
    c.lineWidth = 5;
    line(c, -76, 0, -124, 0);                                          // agulha
  },
  /* 02 · terapias metabólicas — chama */
  c => {
    c.translate(0, 2);
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(0, 108);
    c.bezierCurveTo(-62, 108, -94, 56, -74, 4);
    c.bezierCurveTo(-64, -22, -48, -34, -46, -60);
    c.bezierCurveTo(-28, -46, -18, -30, -20, -8);
    c.bezierCurveTo(-4, -40, 6, -84, -12, -116);
    c.bezierCurveTo(46, -86, 88, -30, 78, 30);
    c.bezierCurveTo(72, 78, 42, 108, 0, 108);
    c.closePath(); c.stroke();
    c.beginPath();
    c.moveTo(2, 88);
    c.bezierCurveTo(-28, 88, -40, 62, -26, 38);
    c.bezierCurveTo(-18, 24, -4, 18, 0, -6);
    c.bezierCurveTo(22, 20, 40, 42, 34, 66);
    c.bezierCurveTo(30, 80, 18, 88, 2, 88);
    c.fill();
  },
  null,   /* 03 · medicina personalizada — dupla hélice, gerada em 3D */
  null,   /* 04 · logística — caixa, gerada em 3D */
  /* 05 · marketing médico — megafone */
  c => {
    c.rotate(-0.2); c.translate(-14, 0);
    c.lineWidth = 10;
    c.beginPath();
    c.moveTo(-86, -20); c.lineTo(-30, -20); c.lineTo(44, -68); c.lineTo(44, 68); c.lineTo(-30, 20); c.lineTo(-86, 20);
    c.closePath(); c.stroke();
    line(c, -30, -20, -30, 20);
    c.beginPath(); c.moveTo(-72, 20); c.lineTo(-58, 76); c.lineTo(-28, 76); c.lineTo(-40, 20); c.closePath(); c.fill();
    c.lineWidth = 9;
    c.beginPath(); c.arc(44, 0, 36, -0.78, 0.78); c.stroke();
    c.beginPath(); c.arc(44, 0, 66, -0.72, 0.72); c.stroke();
  },
  /* 06 · compliance e governança — escudo com check */
  c => {
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(0, -110); c.lineTo(84, -78); c.lineTo(84, -4);
    c.bezierCurveTo(84, 54, 44, 94, 0, 114);
    c.bezierCurveTo(-44, 94, -84, 54, -84, -4);
    c.lineTo(-84, -78); c.closePath(); c.stroke();
    c.lineWidth = 18;
    c.beginPath(); c.moveTo(-38, 2); c.lineTo(-10, 32); c.lineTo(42, -30); c.stroke();
  }
];

function helix(N, rnd) {
  const out = new Float32Array(N * 3);
  const RAD = 0.36, TURNS = 2.3, RUNGS = 20;
  for (let i = 0; i < N; i++) {
    const k = rnd();
    let x, y, z;
    if (k < 0.8) {
      const u = rnd() * 2 - 1;
      const a = u * Math.PI * TURNS + (k < 0.4 ? 0 : Math.PI);
      x = Math.cos(a) * RAD; y = u * 0.98; z = Math.sin(a) * RAD;
    } else {
      const u = -1 + (((rnd() * RUNGS) | 0) + 0.5) / RUNGS * 2;
      const a = u * Math.PI * TURNS;
      const s = (rnd() * 2 - 1) * 0.9;
      x = Math.cos(a) * RAD * s; y = u * 0.98; z = Math.sin(a) * RAD * s;
    }
    const j = k < 0.8 ? 0.034 : 0.016;
    out[i * 3] = x + (rnd() - 0.5) * j * 2;
    out[i * 3 + 1] = y + (rnd() - 0.5) * j * 2;
    out[i * 3 + 2] = z + (rnd() - 0.5) * j * 2;
  }
  return out;
}

function box(N, rnd) {
  const out = new Float32Array(N * 3);
  const h = 0.6;
  const sgn = () => (rnd() < 0.5 ? -1 : 1);
  for (let i = 0; i < N; i++) {
    const k = rnd();
    let p;
    if (k < 0.5) {                         // arestas
      const ax = (rnd() * 3) | 0;
      p = [sgn() * h, sgn() * h, sgn() * h];
      p[ax] = (rnd() * 2 - 1) * h;
    } else if (k < 0.8) {                  // faces, ralas
      const ax = (rnd() * 3) | 0;
      p = [(rnd() * 2 - 1) * h, (rnd() * 2 - 1) * h, (rnd() * 2 - 1) * h];
      p[ax] = sgn() * h;
    } else {                               // fita: cruza o topo e desce pelas laterais
      const s = (rnd() * 2 - 1) * 0.085;
      const t = rnd() * 4;
      if (t < 2) p = [s, h, (t - 1) * h];
      else if (t < 3) p = [s, (1 - (t - 2) * 2) * h, h];
      else p = [s, (1 - (t - 3) * 2) * h, -h];
    }
    out[i * 3] = p[0] + (rnd() - 0.5) * 0.02;
    out[i * 3 + 1] = p[1] + (rnd() - 0.5) * 0.02;
    out[i * 3 + 2] = p[2] + (rnd() - 0.5) * 0.02;
  }
  return out;
}

/* ---------------------------------------------------------------
   FORMAÇÕES
   --------------------------------------------------------------- */
export function makeFormations(N) {
  const rnd = rng(7);
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;      // ≈ [-1, 1], concentrado no meio
  const F = {};

  /* cápsula — dentro da metade transparente (espaço local da tampa) */
  {
    const out = new Float32Array(N * 3);
    const r = R * 0.9, top = HALF + r;
    let i = 0;
    while (i < N) {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * r;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.012 + rnd() * top;
      if (y > HALF && x * x + z * z + (y - HALF) * (y - HALF) > r * r) continue;
      out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; i++;
    }
    F.capsula = out;
  }

  /* anel — oco no meio, onde o manifesto é lido */
  {
    const out = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const rr = 0.76 + Math.pow(rnd(), 1.35) * 0.62;
      const arm = (i % 3) * (TAU / 3);
      const th = rnd() < 0.72 ? arm + rr * 2.6 + gauss() * 0.42 : rnd() * TAU;
      out[i * 3] = Math.cos(th) * rr;
      out[i * 3 + 1] = Math.sin(th) * rr;
      out[i * 3 + 2] = gauss() * (1.25 - rr * 0.55);
    }
    F.anel = out;
  }

  /* os seis símbolos */
  F.icones = ICONS.map((draw, k) => {
    if (k === 2) return helix(N, rnd);
    if (k === 3) return box(N, rnd);
    const out = new Float32Array(N * 3);
    fromMask(mask(draw), out, 0, N, rnd, 0.07);
    return out;
  });

  /* órbitas — disco em torno da molécula (unidades locais dela) */
  {
    const out = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const band = rnd();
      let rr = 4.75 + Math.pow(rnd(), 1.3) * 1.5;
      if (band < 0.3) rr = 4.85 + gauss() * 0.08;             // dois anéis mais densos
      else if (band < 0.52) rr = 5.65 + gauss() * 0.1;
      const th = rnd() * TAU;
      out[i * 3] = Math.cos(th) * rr;
      out[i * 3 + 1] = gauss() * 0.06;
      out[i * 3 + 2] = Math.sin(th) * rr;
    }
    F.orbitas = out;
  }

  /* Brasil — miolo ralo, contorno denso */
  {
    const out = new Float32Array(N * 3);
    const path = c => { c.beginPath(); BRASIL.forEach(([lo, la], i) => { const [x, y] = brXY(lo, la); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); };
    const fill = mask(c => { path(c); c.fill(); });
    const edge = mask(c => { path(c); c.lineWidth = 3.2; c.stroke(); });
    const cut = Math.round(N * 0.7);
    fromMask(fill, out, 0, cut, rnd, 0.035);
    fromMask(edge, out, cut, N, rnd, 0.05);
    F.brasil = out;
    F.sp = [SP[0] / 128, -SP[1] / 128];
  }

  /* infinito — recalculado a cada quadro para os grânulos correrem */
  {
    const out = new Float32Array(N * 3);
    const u = new Float32Array(N), off = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      u[i] = rnd() * TAU;
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * 0.085;
      off[i * 3] = Math.cos(a) * d; off[i * 3 + 1] = Math.sin(a) * d; off[i * 3 + 2] = gauss() * 0.07;
    }
    F.infinito = out;
    F.fluir = t => {
      for (let i = 0; i < N; i++) {
        const a = u[i] + t * 0.22;
        const s = Math.sin(a), c = Math.cos(a), d = 1 + s * s;
        out[i * 3] = c / d + off[i * 3];
        out[i * 3 + 1] = (s * c / d) * 1.2 + off[i * 3 + 1];
        out[i * 3 + 2] = s * 0.24 + off[i * 3 + 2];
      }
    };
    F.fluir(0);
  }

  /* poeira — espalhada pela tela inteira */
  {
    const out = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) out[i] = rnd() * 2 - 1;
    F.poeira = out;
  }

  /* "M7" */
  {
    const out = new Float32Array(N * 3);
    const m = mask(c => {
      c.font = '700 152px "Space Grotesk", "Inter", sans-serif';
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("M7", 0, 8);
    }, 384);
    fromMask(m, out, 0, N, rnd, 0.09);
    F.logo = out;
  }

  return F;
}

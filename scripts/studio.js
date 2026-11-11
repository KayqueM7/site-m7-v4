/* =====================================================================
   M7 GROUP · v4 — estúdio
   Environment map equiretangular pintado em canvas: softboxes no alto,
   brasa laranja na lateral. É o reflexo de estúdio no verniz das cápsulas
   e da molécula, sem baixar nenhum HDRI.
   ===================================================================== */
import * as THREE from "three";

function studioEnvTexture({ ember = 0.6 } = {}) {
  const cv = document.createElement("canvas");
  cv.width = 1024; cv.height = 512;
  const c = cv.getContext("2d");

  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.34, "#8e8e96");
  g.addColorStop(0.55, "#26262c");
  g.addColorStop(1, "#050506");
  c.fillStyle = g; c.fillRect(0, 0, 1024, 512);

  const blob = (x, y, rx, ry, col) => {
    const r = Math.max(rx, ry);
    const rg = c.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    c.save();
    c.translate(x, y); c.scale(rx / r, ry / r); c.translate(-x, -y);
    c.fillStyle = rg; c.fillRect(0, 0, 1024, 512);
    c.restore();
  };
  blob(250, 90, 230, 130, "rgba(255,255,255,1)");                 // softbox principal
  blob(760, 130, 180, 110, "rgba(255,246,238,.9)");               // softbox secundária
  blob(520, 300, 300, 190, `rgba(233,78,27,${ember})`);           // brasa da marca
  blob(60, 330, 220, 150, `rgba(255,122,61,${ember * 0.64})`);

  const tex = new THREE.CanvasTexture(cv);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Gera o environment já pré-filtrado e descarta os intermediários. */
export function applyStudioEnv(renderer, scene, opts) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const src = studioEnvTexture(opts);
  scene.environment = pmrem.fromEquirectangular(src).texture;
  src.dispose();
  pmrem.dispose();
}

/** Clareia/escurece um hex por uma porcentagem. */
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const cl = v => Math.max(0, Math.min(255, v));
  const r = cl((n >> 16) + amt * 2.55);
  const g = cl(((n >> 8) & 255) + amt * 2.55);
  const b = cl((n & 255) + amt * 2.55);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

/** Gerador pseudoaleatório com semente: as formas saem iguais a cada visita. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

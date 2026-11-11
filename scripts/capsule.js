/* =====================================================================
   M7 GROUP · v4 — cápsulas
   Geometria própria (UV linear na altura, para o "M7" não entortar no
   corpo cilíndrico), as peles da chuva de cápsulas e a protagonista: uma
   cápsula de duas metades, a de baixo laranja com a marca e a de cima
   transparente, cheia de grânulos.
   ===================================================================== */
import * as THREE from "three";
import { shade } from "./studio.js";

export const R = 0.42;          // raio
export const LEN = 1.15;        // corpo cilíndrico
export const HALF = LEN / 2;
export const TOTAL = LEN + 2 * R;

/* Monta a malha a partir de um perfil {y, r, ny, nr} girado em torno de Y. */
function lathe(prof, radSeg, yMin, total) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let p = 0; p < prof.length; p++) {
    const pt = prof[p];
    const v = (pt.y - yMin) / total;
    for (let s = 0; s <= radSeg; s++) {
      const th = (s / radSeg) * Math.PI * 2;
      const c = Math.cos(th), sn = Math.sin(th);
      pos.push(pt.r * c, pt.y, pt.r * sn);
      nor.push(pt.nr * c, pt.ny, pt.nr * sn);
      uv.push(1 - s / radSeg, v);          // U invertido: a marca é lida de fora
    }
  }
  const ring = radSeg + 1;
  for (let p = 0; p < prof.length - 1; p++) {
    for (let s = 0; s < radSeg; s++) {
      const a = p * ring + s, b = a + ring;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Cápsula inteira, centrada na origem. */
export function capsuleGeometry(capSeg, radSeg, bodySeg) {
  const prof = [];
  for (let i = 0; i <= capSeg; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / capSeg);
    prof.push({ y: -HALF + Math.sin(a) * R, r: Math.cos(a) * R, ny: Math.sin(a), nr: Math.cos(a) });
  }
  for (let i = 1; i < bodySeg; i++) prof.push({ y: -HALF + LEN * (i / bodySeg), r: R, ny: 0, nr: 1 });
  for (let i = 0; i <= capSeg; i++) {
    const a = (Math.PI / 2) * (i / capSeg);
    prof.push({ y: HALF + Math.sin(a) * R, r: Math.cos(a) * R, ny: Math.sin(a), nr: Math.cos(a) });
  }
  return lathe(prof, radSeg, -HALF - R, TOTAL);
}

/** Meia cápsula: calota embaixo, boca aberta em y = 0. */
export function halfCapsuleGeometry(capSeg, radSeg, bodySeg, radius = R) {
  const prof = [];
  for (let i = 0; i <= capSeg; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / capSeg);
    prof.push({ y: -HALF + Math.sin(a) * radius, r: Math.cos(a) * radius, ny: Math.sin(a), nr: Math.cos(a) });
  }
  for (let i = 1; i <= bodySeg; i++) prof.push({ y: -HALF + HALF * (i / bodySeg), r: radius, ny: 0, nr: 1 });
  return lathe(prof, radSeg, -HALF - radius, HALF + radius);
}

/* ---------------------------------------------------------------
   PELES — textura em canvas na proporção da superfície desenrolada
   --------------------------------------------------------------- */
function coat(map, extra) {
  return new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.24,
    metalness: 0,
    clearcoat: 1,                 // é o que faz parecer gelatina e não plástico fosco
    clearcoatRoughness: 0.15,     // reflexo um pouco aberto: brilho de verniz, sem ponto estourado
    sheen: 0.35,
    sheenColor: new THREE.Color("#ffb37d"),
    envMapIntensity: 1.15,
    ...extra
  });
}

function finish(cv, renderer) {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/** Pele das cápsulas da chuva: duas metades, encaixe e a marca 3x em volta. */
export function pillSkin(renderer, { top, bottom, mark }) {
  const W = 1024;
  const H = Math.round(W * TOTAL / (2 * Math.PI * R));
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  const mid = H * 0.5;

  const gt = c.createLinearGradient(0, 0, W, mid);
  gt.addColorStop(0, shade(top, -14)); gt.addColorStop(0.42, top); gt.addColorStop(1, shade(top, -8));
  c.fillStyle = gt; c.fillRect(0, 0, W, mid);

  const gb = c.createLinearGradient(0, mid, W, H);
  gb.addColorStop(0, shade(bottom, -12)); gb.addColorStop(0.45, bottom); gb.addColorStop(1, shade(bottom, -6));
  c.fillStyle = gb; c.fillRect(0, mid, W, H - mid);

  c.fillStyle = "rgba(0,0,0,.30)"; c.fillRect(0, mid - H * 0.012, W, H * 0.024);
  c.fillStyle = "rgba(255,255,255,.16)"; c.fillRect(0, mid - H * 0.02, W, H * 0.006);

  c.fillStyle = mark;
  c.textAlign = "center"; c.textBaseline = "middle";
  c.font = `700 ${Math.round(H * 0.22)}px "Space Grotesk", "Inter", sans-serif`;
  for (let i = 0; i < 3; i++) c.fillText("M7", (W / 3) * (i + 0.5), mid * 0.55);

  return coat(finish(cv, renderer));
}

/* ---------------------------------------------------------------
   PROTAGONISTA
   group
   ├─ body   metade de baixo, laranja, com a marca (boca em y = 0)
   └─ cap    metade de cima: os grânulos moram no espaço local dela
      ├─ shell  só reflexo (albedo preto + blending aditivo = vidro)
      └─ rim    brilho de borda, para o contorno aparecer contra o fundo
   --------------------------------------------------------------- */
export function buildHeroCapsule(renderer, { segs = 1 } = {}) {
  const group = new THREE.Group();

  /* --- metade laranja --- */
  const W = 2048, H = Math.round(W * (HALF + R) / (2 * Math.PI * R));
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, shade("#F05A22", -12)); g.addColorStop(0.45, "#F05A22"); g.addColorStop(1, shade("#F05A22", -7));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // v = 1 (boca) é o topo do canvas: faixa de encaixe logo ali
  c.fillStyle = "rgba(0,0,0,.26)"; c.fillRect(0, 0, W, H * 0.035);
  c.fillStyle = "rgba(255,255,255,.2)"; c.fillRect(0, H * 0.035, W, H * 0.008);
  c.fillStyle = "#FFFFFF";
  c.textAlign = "center"; c.textBaseline = "middle";
  c.font = `700 ${Math.round(H * 0.4)}px "Space Grotesk", "Inter", sans-serif`;
  c.fillText("M7", W * 0.25, H * 0.33);
  c.fillText("M7", W * 0.75, H * 0.33);

  const bodyGeo = halfCapsuleGeometry(22 * segs, 56 * segs, 3);
  const body = new THREE.Mesh(bodyGeo, coat(finish(cv, renderer), { side: THREE.DoubleSide }));
  group.add(body);

  // anel do encaixe: dá espessura à boca quando a cápsula abre
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(R * 1.004, 0.018, 10, 72),
    new THREE.MeshPhysicalMaterial({ color: 0xC93C10, roughness: 0.3, clearcoat: 1, envMapIntensity: 1.2 })
  );
  lip.rotation.x = Math.PI / 2;
  body.add(lip);

  /* --- metade transparente --- */
  const cap = new THREE.Group();
  group.add(cap);

  const capGeo = halfCapsuleGeometry(22 * segs, 56 * segs, 3, R * 1.012);
  const shell = new THREE.Mesh(capGeo, new THREE.MeshPhysicalMaterial({
    color: 0x000000, roughness: 0.05, metalness: 0, ior: 1.9,
    clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.45,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  shell.rotation.x = Math.PI;       // calota para cima
  shell.renderOrder = 3;
  cap.add(shell);

  const rim = new THREE.Mesh(capGeo, new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color("#FFB37D") }, uPower: { value: 2.4 }, uGain: { value: 0.5 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uPower; uniform float uGain;
      varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
        gl_FragColor = vec4(uColor * (f * uGain + 0.035), 1.0);
      }`
  }));
  rim.rotation.x = Math.PI;
  rim.renderOrder = 2;
  cap.add(rim);

  const capLip = new THREE.Mesh(
    new THREE.TorusGeometry(R * 1.016, 0.012, 8, 72),
    new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.1, clearcoat: 1, envMapIntensity: 2.4,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    })
  );
  capLip.rotation.x = Math.PI / 2;
  capLip.renderOrder = 3;
  cap.add(capLip);

  return { group, body, cap, shell };
}

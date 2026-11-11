/* =====================================================================
   M7 GROUP · v4 — O MUNDO
   Um único WebGL atrás do site inteiro. Tudo o que é 3D mora aqui:

     · chuva de cápsulas ao fundo (instanciada, reage ao ponteiro)
     · a cápsula protagonista, que abre conforme a página rola
     · os grânulos, que saem dela e viram anel, símbolos, órbitas,
       o mapa do Brasil, um infinito e, no fim, o "M7"
     · a molécula do ecossistema

   O site não manda "animações" para cá: manda o estado da rolagem
   (capítulo, passo, quanto a cápsula abriu) e os retângulos dos palcos.
   A cena se arruma sozinha em torno disso a cada quadro.

   Pós-processamento: bloom + uma passada final que faz tone mapping
   (ACES), aberração cromática nas bordas e grão — tudo num shader só.
   ===================================================================== */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { applyStudioEnv } from "./studio.js";
import { capsuleGeometry, pillSkin, buildHeroCapsule, TOTAL } from "./capsule.js";
import { Beads } from "./beads.js";
import { makeFormations } from "./shapes.js";
import { createMolecule } from "./molecule.js";

export const CH = { hero: 0, manifesto: 1, estrutura: 2, eco: 3, stats: 4, parceria: 5, equipe: 6, cta: 7, footer: 8 };

const BG = 0x08080A;
const CAM_Z = 16, FOV = 36;
const TAN = Math.tan((FOV * Math.PI) / 360);

/* quanto da chuva de cápsulas aparece em cada capítulo */
const RAIN = [1, 0.45, 0.16, 0.14, 0.2, 0.24, 0.3, 0.85, 0.5];

const FinalShader = {
  name: "M7Final",
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uCA: { value: 0.004 },
    uGrain: { value: 0.045 },
    uExposure: { value: 1.15 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uCA, uGrain, uExposure;
    varying vec2 vUv;

    // ACES filmic (ajuste de Stephen Hill), o mesmo do three
    vec3 rrtOdt(vec3 v){
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }
    vec3 aces(vec3 c){
      const mat3 A_IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 A_OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      c *= uExposure / 0.6;
      return clamp(A_OUT * rrtOdt(A_IN * c), 0.0, 1.0);
    }
    vec3 toSrgb(vec3 c){
      return mix(pow(c, vec3(0.41666)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main(){
      vec2 d = vUv - 0.5;
      vec2 off = d * dot(d, d) * uCA * 4.0;      // cresce para as bordas
      vec3 c;
      c.r = texture2D(tDiffuse, vUv - off).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv + off).b;
      c = toSrgb(aces(c));
      c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * uGrain;
      gl_FragColor = vec4(c, 1.0);
    }`
};

export async function createWorld(canvas, { ecoView, onFocus, onHover }) {
  /* ---------------------------------------------------------------
     ORÇAMENTO
     --------------------------------------------------------------- */
  const coarse = matchMedia("(pointer: coarse)").matches;
  const mobile = coarse || Math.min(innerWidth, innerHeight) < 600;
  const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const tier = mobile || weak ? 1 : 2;
  const Q = {
    tier,
    dpr: Math.min(devicePixelRatio || 1, tier === 2 ? 1.75 : 1.5),
    msaa: mobile ? 0 : tier === 2 ? 4 : 2,
    bloom: true,
    beads: tier === 2 ? 7000 : mobile ? 3000 : 4500,
    pills: tier === 2 ? 26 : mobile ? 10 : 16,
    steps: 0                     // quantas vezes o regulador já cortou
  };

  /* a marca nas texturas precisa da fonte; mas nunca espera para sempre */
  try {
    await Promise.race([
      document.fonts.load('700 200px "Space Grotesk"'),
      new Promise(r => setTimeout(r, 1800))
    ]);
  } catch (_) { /* segue com a fonte de sistema */ }

  /* ---------------------------------------------------------------
     RENDERER · CENA · CÂMERA
     --------------------------------------------------------------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Q.dpr);
  renderer.setClearColor(BG, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 17, 36);        // some com o que está longe: profundidade de graça

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
  camera.position.set(0, 0, CAM_Z);

  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xfff2e8, 2.6); key.position.set(4, 8, 7); scene.add(key);
  const rimL = new THREE.DirectionalLight(0xff6a2a, 2.2); rimL.position.set(-7, -2, 4); scene.add(rimL);
  const fill = new THREE.DirectionalLight(0x88a0ff, 0.5); fill.position.set(-3, 5, -6); scene.add(fill);
  /* luz que acompanha o ponteiro: é ela que faz a cena "sentir" o mouse */
  const torch = new THREE.PointLight(0xffc9a8, 0, 14, 1.6);
  scene.add(torch);

  applyStudioEnv(renderer, scene);

  let W = 0, H = 0, spanX = 20, spanY = 2 * TAN * CAM_Z;

  /* ---------------------------------------------------------------
     CHUVA DE CÁPSULAS — 4 peles, 4 draw calls
     --------------------------------------------------------------- */
  const rand = (a, b) => a + Math.random() * (b - a);
  const pillGeo = capsuleGeometry(mobile ? 9 : 13, mobile ? 20 : 28, 3);
  const skins = [
    { top: "#E94E1B", bottom: "#F4F2EE", mark: "#FFFFFF" },
    { top: "#FF7A3D", bottom: "#E94E1B", mark: "#FFFFFF" },
    { top: "#F4F2EE", bottom: "#E94E1B", mark: "#E94E1B" },
    { top: "#E94E1B", bottom: "#C93C10", mark: "#FFE9DF" }
  ].map(o => pillSkin(renderer, o));
  const per = Math.ceil(Q.pills / 4);
  const inst = skins.map(m => {
    const im = new THREE.InstancedMesh(pillGeo, m, per);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    scene.add(im);
    return im;
  });
  const halfW = z => spanX * 0.5 * (CAM_Z - z) / CAM_Z;
  const halfH = z => spanY * 0.5 * (CAM_Z - z) / CAM_Z;
  const pills = [];
  for (let i = 0; i < per * 4; i++) {
    const z = rand(-13, -1.6);
    pills.push({
      im: inst[i % 4], idx: (i / 4) | 0, z, u: rand(-1, 1), y: rand(-1, 1.3) * halfH(z),
      dx: 0, dy: 0, vx: 0, vy: 0,
      rx: rand(0, 6.28), ry: rand(0, 6.28), rz: rand(0, 6.28),
      sx: rand(-0.9, 0.9), sy: rand(-1.1, 1.1), sz: rand(-0.7, 0.7),
      fall: rand(0.5, 1.3), sway: rand(0.25, 0.75), phase: rand(0, 6.28),
      scale: rand(0.55, 1.2), s: 0, thr: (i + 0.5) / (per * 4), kick: 0
    });
  }
  // embaralha os limiares: quem some primeiro não pode ser sempre a mesma pele
  for (let i = pills.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const t = pills[i].thr; pills[i].thr = pills[j].thr; pills[j].thr = t;
  }
  const dummy = new THREE.Object3D();

  /* ---------------------------------------------------------------
     PROTAGONISTA · GRÂNULOS · MOLÉCULA
     --------------------------------------------------------------- */
  const hero = buildHeroCapsule(renderer, { segs: mobile ? 0.6 : 1 });
  scene.add(hero.group);

  const F = makeFormations(Q.beads);
  const beads = new Beads(Q.beads, { fog: scene.fog });
  scene.add(beads.points);

  /* ---------------------------------------------------------------
     POEIRA DE LENTE — discos desfocados colados na câmera. Não custam
     nada (uma dúzia de pontos) e são o que dá a sensação de que há ar
     entre quem olha e a cena: movem-se mais que o fundo com o ponteiro
     e com a rolagem.
     --------------------------------------------------------------- */
  const moteN = mobile ? 7 : 14;
  const mP = new Float32Array(moteN * 3), mS = new Float32Array(moteN), mA = new Float32Array(moteN), mH = new Float32Array(moteN);
  for (let i = 0; i < moteN; i++) {
    mP[i * 3] = rand(-1, 1); mP[i * 3 + 1] = rand(-1, 1); mP[i * 3 + 2] = rand(6, 11.5);
    mS[i] = rand(30, 110); mA[i] = rand(0.016, 0.042); mH[i] = rand(0, 6.28);
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(mP, 3));
  moteGeo.setAttribute("aSize", new THREE.BufferAttribute(mS, 1));
  moteGeo.setAttribute("aAlpha", new THREE.BufferAttribute(mA, 1));
  moteGeo.setAttribute("aPhase", new THREE.BufferAttribute(mH, 1));
  const moteU = { uTime: { value: 0 }, uScroll: { value: 0 }, uScale: { value: 1 }, uSpan: { value: new THREE.Vector2(20, 10) }, uColor: { value: new THREE.Color("#FF8A4C") } };
  const motes = new THREE.Points(moteGeo, new THREE.ShaderMaterial({
    uniforms: moteU, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */`
      attribute float aSize, aAlpha, aPhase;
      uniform float uTime, uScroll, uScale;
      uniform vec2 uSpan;
      varying float vA;
      void main(){
        vec3 p = position;
        float near = (16.0 - p.z) / 16.0;                       // o que está perto enxerga menos mundo
        p.x = p.x * uSpan.x * 0.56 * near + sin(uTime * 0.13 + aPhase) * 0.22 * near;
        float y = p.y + uScroll * (0.3 + aPhase * 0.05) + uTime * 0.006;
        p.y = (fract(y * 0.5 + 0.5) * 2.0 - 1.0) * uSpan.y * 0.66 * near;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uScale;
        vA = aAlpha;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        // disco de bokeh: miolo liso, borda um pouco mais acesa
        float a = smoothstep(1.0, 0.6, d) * (0.62 + 0.38 * smoothstep(0.35, 0.9, d));
        gl_FragColor = vec4(uColor * a * vA, 1.0);
      }`
  }));
  motes.frustumCulled = false;
  motes.renderOrder = 10;
  scene.add(motes);

  const molecule = createMolecule({
    renderer, camera, view: ecoView, onFocus, onHover,
    reduced: false, getSize: () => ({ w: W, h: H }), texW: tier === 2 ? 2048 : 1024
  });
  scene.add(molecule.group);
  // a luz do núcleo fica na raiz da cena, não dentro do grupo: luz que some
  // junto com o grupo muda a contagem de luzes e recompila todo material
  scene.add(molecule.glow);

  /* ---------------------------------------------------------------
     PÓS-PROCESSAMENTO
     --------------------------------------------------------------- */
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.msaa });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.44, 0.62, 0.98);
  composer.addPass(bloom);
  const final = new ShaderPass(FinalShader);
  composer.addPass(final);

  /* ---------------------------------------------------------------
     TAMANHO
     --------------------------------------------------------------- */
  function resize(force) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (!force && w === W && h === H)) return;
    W = w; H = h;
    renderer.setPixelRatio(Q.dpr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(Q.dpr);
    composer.setSize(W, H);
    // o bloom não precisa da resolução cheia: é borrão
    const bs = tier === 2 ? 0.75 : 0.5;
    bloom.setSize(W * Q.dpr * bs, H * Q.dpr * bs);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    spanY = 2 * TAN * CAM_Z;
    spanX = spanY * camera.aspect;
    beads.uniforms.uPx.value = (H * Q.dpr * 0.5) / TAN;
    moteU.uSpan.value.set(spanX, spanY);
    moteU.uScale.value = (H * Q.dpr) / 900;
  }
  resize(true);
  /* medir o canvas a cada quadro forçaria layout; o observer avisa só quando muda */
  let dirty = false;
  if ("ResizeObserver" in window) new ResizeObserver(() => { dirty = true; }).observe(canvas);
  addEventListener("resize", () => { dirty = true; }, { passive: true });

  /* ---------------------------------------------------------------
     REGULADOR — se o quadro passar de ~21 ms de forma sustentada, corta
     custo em degraus (resolução, bloom, quantidade). Só desce: subir de
     volta faria a qualidade ficar oscilando na cara de quem está vendo.
     --------------------------------------------------------------- */
  let gWarm = 0, gAcc = 0, gN = 0, gBad = 0;
  function governor(raw) {
    if (raw > 0.1) return;                       // aba voltando do fundo não conta
    if ((gWarm += raw) < 3) return;
    gAcc += raw;
    if (++gN < 90) return;
    const avg = gAcc / gN;
    gAcc = gN = 0;
    if (avg > 0.0215) { if (++gBad >= 2) { gBad = 0; degrade(); } }
    else gBad = 0;
  }
  function degrade() {
    if (Q.dpr > 1.01) { Q.dpr = Math.max(1, Q.dpr - 0.25); resize(true); }
    else if (Q.bloom) { Q.bloom = false; bloom.enabled = false; }
    else if (Q.steps < 8) {
      beads.N = Math.max(1200, (beads.N * 0.7) | 0);
      beads.points.geometry.setDrawRange(0, beads.N);
    } else return;
    Q.steps++;
  }

  /* ---------------------------------------------------------------
     ÂNCORAS — retângulo do DOM (px) -> plano z = 0 do mundo
     --------------------------------------------------------------- */
  const mk = () => ({ x: 0, y: 0, w: 1, h: 1, on: false });
  const aHero = mk(), aCta = mk(), aIcon = mk(), aEco = mk(), aBr = mk(), aInf = mk(), aLogo = mk();
  function anchor(r, out) {
    if (!r || !r.w) { out.on = false; return out; }
    out.w = (r.w / W) * spanX;
    out.h = (r.h / H) * spanY;
    out.x = ((r.x + r.w / 2) / W - 0.5) * spanX;
    out.y = -((r.y + r.h / 2) / H - 0.5) * spanY;
    out.on = r.y < H * 1.2 && r.y + r.h > -H * 0.2;
    return out;
  }

  /* ---------------------------------------------------------------
     FORMAÇÕES — onde cada uma fica e como se move
     --------------------------------------------------------------- */
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4();
  const P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
  const Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  const trs = (x, y, z, q, s) => M.compose(P.set(x, y, z), q, S.setScalar(s)).elements;

  const iconM = (t, k) => {
    const a = aIcon.on ? aIcon : { x: 0, y: 0, w: spanX * 0.7, h: spanY * 0.6 };
    const size = Math.min(a.w, a.h) * 0.46;
    if (k === 2) Qa.setFromEuler(E.set(0.16, 0, 0.4)).multiply(Qb.setFromAxisAngle(Y, t * 0.6));
    else if (k === 3) Qa.setFromEuler(E.set(0.5, 0, 0.1)).multiply(Qb.setFromAxisAngle(Y, t * 0.45));
    else Qa.setFromEuler(E.set(Math.sin(t * 0.4) * 0.07, Math.sin(t * 0.6) * 0.4, 0));
    return trs(a.x, a.y, 0, Qa, size);
  };

  const FORMS = {
    capsula: { pts: F.capsula, k: 46, c: 9, wobble: 0, swirl: 1.2, lock: true, gain: 1.05, size: 0.8,
      m: () => hero.cap.matrixWorld.elements },
    anel: { pts: F.anel, k: 20, c: 5.2, wobble: 0.16, swirl: 2.2, gain: 0.95, size: 1.2,
      m: t => M.makeRotationZ(t * 0.045).premultiply(M2.makeScale(spanX * 0.5, spanY * 0.5, 2.2)).setPosition(0, 0, -1.2).elements },
    orbitas: { pts: F.orbitas, k: 30, c: 7, wobble: 0.04, swirl: 1.6, gain: 0.6, size: 0.7,
      // o disco fica abaixo do equador da molécula e quase deitado: passa por
      // baixo dos nomes, nunca na frente deles
      m: t => M.copy(molecule.group.matrixWorld).multiply(M2.makeTranslation(0, -0.62, 0)).multiply(M3.makeRotationX(0.1)).multiply(M2.makeRotationY(t * 0.1)).elements },
    brasil: { pts: F.brasil, k: 34, c: 7.5, wobble: 0.022, swirl: 2.2, gain: 1, size: 0.66,
      m: t => trs(aBr.x, aBr.y, 0, Qa.setFromEuler(E.set(-0.1 + Math.sin(t * 0.3) * 0.04, Math.sin(t * 0.45) * 0.26, 0)), Math.min(aBr.w, aBr.h) * 0.5) },
    infinito: { pts: F.infinito, k: 36, c: 8, wobble: 0.02, swirl: 1.4, gain: 0.95, size: 0.8,
      m: t => trs(aInf.x, aInf.y, 0, Qa.setFromEuler(E.set(0.3, Math.sin(t * 0.4) * 0.3, 0)), Math.min(aInf.w * 0.46, aInf.h * 1.15)) },
    poeira: { pts: F.poeira, k: 9, c: 3.4, wobble: 0.5, swirl: 0.6, gain: 0.42, size: 1.25,
      m: t => M.makeRotationY(t * 0.015).premultiply(M2.makeScale(spanX * 0.95, spanY * 0.95, 9)).setPosition(0, 0, -7).elements },
    logo: { pts: F.logo, k: 32, c: 7.5, wobble: 0.025, swirl: 2.4, gain: 1.05, size: 0.72,
      m: t => trs(aLogo.x, aLogo.y, 0, Qa.setFromEuler(E.set(Math.sin(t * 0.35) * 0.05, Math.sin(t * 0.5) * 0.24, 0)), Math.min(aLogo.w * 0.5, aLogo.h * 1.05)) }
  };
  F.icones.forEach((pts, k) => {
    FORMS["icone" + k] = { pts, k: 34, c: 7.5, wobble: 0.03, swirl: 2.6, gain: 1, size: 0.62, m: t => iconM(t, k) };
  });

  function pick(s) {
    switch (s.chapter) {
      case CH.hero: return s.open > 0.38 ? "anel" : "capsula";
      case CH.manifesto: return "anel";
      case CH.estrutura: return "icone" + (s.hover >= 0 ? s.hover : s.step);
      case CH.eco: return "orbitas";
      case CH.stats: return "brasil";
      case CH.parceria: return "infinito";
      case CH.equipe: return "poeira";
      case CH.cta: return "capsula";
      default: return "logo";
    }
  }

  /* ---------------------------------------------------------------
     ESTADO DO QUADRO
     --------------------------------------------------------------- */
  let mx = 0, my = 0, vel = 0, boost = 0, rain = 1;
  let last = performance.now(), time = 0;
  let enterT = -1, spin = 0, capScale = 0;
  let cur = "capsula", curT = 0, snapped = false, gain = 1, bsize = 0.8;
  const ENTER = 1.9;
  const ndc = new THREE.Vector2(), caster = new THREE.Raycaster();
  const ray = { on: false, ox: 0, oy: 0, oz: CAM_Z, dx: 0, dy: 0, dz: -1, radius: 1.5, force: 70, shock: 0 };
  const pin = { x: 0, y: 0, on: false };
  const v3 = new THREE.Vector3();
  let pendingShock = 0;

  function frame(s) {
    const now = performance.now();
    const raw = (now - last) / 1000;
    last = now;
    if (raw <= 0) return;
    governor(raw);
    const dt = Math.min(raw, 1 / 30);
    time += dt;
    const t = time;

    if (dirty) { dirty = false; resize(false); }

    /* --- entradas, suavizadas --- */
    const nx = (s.ptr.x / W) * 2 - 1, ny = (s.ptr.y / H) * 2 - 1;
    const ea = 1 - Math.exp(-dt * 5);
    mx += (nx - mx) * ea; my += (ny - my) * ea;
    const sv = s.vel / 1000;                               // ~ telas por segundo
    vel += (sv - vel) * (1 - Math.exp(-dt * 8));
    boost += (Math.min(Math.abs(sv) * 1.4, 4) - boost) * (1 - Math.exp(-dt * 4));
    rain += (RAIN[s.chapter] - rain) * (1 - Math.exp(-dt * 2.2));

    /* --- câmera: respira com o ponteiro e recua quando a rolagem acelera --- */
    camera.position.set(mx * 0.7, -my * 0.45, CAM_Z + Math.min(Math.abs(vel) * 0.35, 0.9));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    /* --- raio do ponteiro --- */
    caster.setFromCamera(ndc.set(nx, -ny), camera);
    const o = caster.ray.origin, d = caster.ray.direction;
    ray.on = s.ptr.on; ray.ox = o.x; ray.oy = o.y; ray.oz = o.z; ray.dx = d.x; ray.dy = d.y; ray.dz = d.z;
    ray.shock = pendingShock; pendingShock = 0;
    const tl = (3.2 - o.z) / d.z;
    torch.position.set(o.x + d.x * tl, o.y + d.y * tl, 3.2);
    torch.intensity += ((s.ptr.on ? 24 : 0) - torch.intensity) * ea;

    /* --- âncoras --- */
    const st = s.stage;
    anchor(st.hero, aHero); anchor(st.cta, aCta); anchor(st.icon, aIcon); anchor(st.eco, aEco);
    anchor(st.brasil, aBr); anchor(st.infinito, aInf); anchor(st.logo, aLogo);

    /* --- protagonista --- */
    const late = s.chapter >= CH.equipe;
    const a = late ? aCta : aHero;
    const len = late ? Math.min(a.w * 0.5, a.h * 0.9) : Math.min(a.h * 0.66, a.w * 1.3);
    const sc = len / TOTAL;
    capScale = capScale ? capScale + (sc - capScale) * (1 - Math.exp(-dt * 6)) : sc;
    let e = 0;
    if (enterT >= 0) {
      if (enterT < 1) enterT = Math.min(1, enterT + dt / ENTER);
      e = 1 - Math.pow(1 - enterT, 3.4);                   // desacelera no fim da queda
    }
    const open = late ? 0 : s.open;
    hero.group.position.set(a.x + mx * 0.3, a.y + Math.sin(t * 0.75) * 0.2 + (1 - e) * (spanY * 1.1 + 5), 0);
    spin += dt * (0.42 + (1 - e) * 7 + Math.min(Math.abs(vel), 3) * 0.5);
    Qa.setFromEuler(E.set(0.32 + Math.sin(t * 0.55) * 0.1 + my * 0.16, 0, (late ? -0.66 : -0.5) + Math.cos(t * 0.45) * 0.07 + (1 - e) * 2.4));
    hero.group.quaternion.copy(Qa).multiply(Qb.setFromAxisAngle(Y, spin));
    hero.group.scale.setScalar(capScale);
    hero.cap.position.set(open * 0.22, open * 1.3, 0);
    hero.cap.rotation.z = open * -0.42;
    hero.body.position.y = -open * 0.5;
    hero.group.visible = a.on;
    hero.group.updateMatrixWorld(true);

    /* --- chuva --- */
    const damp = Math.exp(-dt * 2.6), back = Math.exp(-dt * 0.9), grow = 1 - Math.exp(-dt * 4);
    for (const p of pills) {
      const hw = halfW(p.z), hh = halfH(p.z);
      p.y -= (p.fall * (1 + (p.z + 13) * 0.035) + boost * 0.7) * dt * 1.5;
      if (p.y < -hh - 2.4) {
        p.y = hh + rand(1.6, 6); p.u = rand(-1, 1); p.dx = p.dy = p.vx = p.vy = 0;
      }
      let x = p.u * hw * 1.06 + Math.sin(t * p.sway + p.phase) * 0.5 + p.dx;
      let y = p.y + p.dy;

      if (ray.on || ray.shock > 0) {                      // desvia do ponteiro
        const wx = x - ray.ox, wy = y - ray.oy, wz = p.z - ray.oz;
        const pr = wx * ray.dx + wy * ray.dy + wz * ray.dz;
        const rx = wx - ray.dx * pr, ry = wy - ray.dy * pr;
        const d2 = rx * rx + ry * ry, RR = 2.6;
        if (d2 < RR * RR && d2 > 1e-4) {
          const dd = Math.sqrt(d2), q = 1 - dd / RR;
          const f = (ray.on ? q * q * 34 * dt : 0) + (ray.shock > 0 ? q * ray.shock * 0.9 : 0);
          p.vx += (rx / dd) * f; p.vy += (ry / dd) * f; p.kick += f * 0.5;
        }
      }
      p.dx += p.vx * dt; p.dy += p.vy * dt;
      p.vx *= damp; p.vy *= damp; p.dx *= back; p.dy *= back; p.kick *= damp;

      const sp = (1 + boost * 0.8 + p.kick) * dt;
      p.rx += p.sx * sp; p.ry += p.sy * sp; p.rz += p.sz * sp;
      p.s += ((rain > p.thr ? p.scale : 0) - p.s) * grow;

      dummy.position.set(x, y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      p.im.setMatrixAt(p.idx, dummy.matrix);
    }
    for (const im of inst) im.instanceMatrix.needsUpdate = true;

    /* --- molécula --- */
    molecule.update(dt, t, aEco, s.wide);

    /* --- grânulos --- */
    const want = pick(s);
    if (want !== cur) {
      if (cur === "capsula") {
        // estouro: saem pela boca da cápsula, no sentido do eixo dela
        v3.set(0, 1, 0).transformDirection(hero.cap.matrixWorld);
        const c = hero.cap.matrixWorld.elements;
        beads.burst(c[12], c[13], c[14], v3.x, v3.y, v3.z, 4.2);
      }
      beads.locked.fill(0);
      cur = want; curT = 0;
    }
    curT += dt;
    const f = FORMS[cur];
    if (cur === "infinito") F.fluir(t);
    f.mNow = f.m(t);
    if (!snapped) { beads.snap(f.pts, f.mNow); snapped = true; }
    beads.step(dt, t, { pts: f.pts, m: f.mNow, k: f.k, c: f.c, wobble: f.wobble, swirl: f.swirl, lock: !!f.lock }, ray);
    gain += (f.gain - gain) * (1 - Math.exp(-dt * 3));
    bsize += (f.size - bsize) * (1 - Math.exp(-dt * 3));
    beads.uniforms.uGain.value = gain;
    beads.uniforms.uSize.value = 0.045 * bsize;

    /* --- alfinete de São Paulo: projeta o ponto 3D de volta para px --- */
    if (cur === "brasil" && curT > 1.1 && aBr.on) {
      v3.set(F.sp[0], F.sp[1], 0.05).applyMatrix4(M).project(camera);
      pin.x = (v3.x * 0.5 + 0.5) * W; pin.y = (-v3.y * 0.5 + 0.5) * H; pin.on = true;
    } else pin.on = false;

    /* --- render --- */
    moteU.uTime.value = t;
    moteU.uScroll.value = (s.sy || 0) / H;
    final.uniforms.uTime.value = t;
    final.uniforms.uCA.value = 0.0035 + Math.min(Math.abs(vel), 3) * 0.006;
    composer.render();
  }

  /* sobe todas as texturas já: sem isto, cada uma seria enviada à GPU no
     primeiro quadro em que aparece — um engasgo bem no meio da rolagem */
  scene.traverse(o => {
    const m = o.material;
    if (!m) return;
    if (m.map) renderer.initTexture(m.map);
    if (m.emissiveMap) renderer.initTexture(m.emissiveMap);
  });

  /* COMPILAR SEM TRAVAR A PÁGINA
     O three escolhe a variante de cada shader pelo destino do render (tela
     ou render target). Compilar "para a tela" e depois desenhar no alvo do
     composer faz tudo ser compilado de novo — e dessa vez de forma síncrona,
     travando a thread principal por segundos numa primeira visita (sem
     cache de shader). Então: compila já com o alvo certo ligado, em
     paralelo (KHR_parallel_shader_compile), e só segue quando estiver pronto. */
  const quad = new THREE.PlaneGeometry(2, 2);
  const passes = new THREE.Scene();          // materiais do bloom: desenham em render target
  [bloom.materialHighPassFilter, ...(bloom.separableBlurMaterials || []), bloom.compositeMaterial, bloom.blendMaterial]
    .filter(Boolean).forEach(m => passes.add(new THREE.Mesh(quad, m)));
  const toScreen = new THREE.Scene();        // passada final: desenha na tela
  toScreen.add(new THREE.Mesh(quad, final.material));
  try {
    renderer.setRenderTarget(composer.readBuffer);
    const a = renderer.compileAsync(scene, camera);
    const b = renderer.compileAsync(passes, camera);
    renderer.setRenderTarget(null);
    const c = renderer.compileAsync(toScreen, camera);
    await Promise.all([a, b, c]);
  } catch (_) { renderer.setRenderTarget(null); /* compila no primeiro render */ }
  quad.dispose();

  /* quadro de aquecimento com TUDO visível (a molécula inclusive): cria
     buffers de geometria e variantes de shader agora, atrás da abertura,
     em vez de no instante em que cada coisa entra em cena */
  molecule.group.visible = true;
  hero.group.visible = true;
  composer.render();
  molecule.group.visible = false;

  return {
    frame, resize, Q, pin, molecule, scene, camera, renderer, beads,
    /** a abertura terminou: solta a queda da protagonista */
    enter() { if (enterT < 0) enterT = 0; },
    /** clique: onda de choque a partir do ponteiro */
    shock(power = 9) { pendingShock = power; },
    get formation() { return cur; },
    debug: { settle() { enterT = 1; }, forms: FORMS, degrade }
  };
}

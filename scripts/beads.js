/* =====================================================================
   M7 GROUP · v4 — grânulos
   Milhares de esferinhas que saem da cápsula e se rearranjam ao longo do
   site. Duas decisões:

   1. A simulação roda na CPU. São poucas contas por grânulo (uma mola até
      o alvo, amortecimento, o empurrão do ponteiro) e um Float32Array
      enviado por quadro — custa menos de 1 ms e, em troca, qualquer troca
      de alvo no meio do caminho continua suave, sem estado na GPU.
   2. Cada grânulo é um ponto, não uma malha: o fragment shader pinta a
      esfera (normal reconstruída do gl_PointCoord + luz de estúdio). Sete
      mil esferas iluminadas numa única draw call.
   ===================================================================== */
import * as THREE from "three";
import { rng } from "./studio.js";

const VERT = /* glsl */`
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aGlow;
  uniform float uPx;        // altura do buffer / (2·tan(fov/2))
  uniform float uSize;      // raio no mundo
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vColor;
  varying float vGlow;
  varying float vFog;
  varying float vPx;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(-mv.z, 0.1);
    vPx = max(aSize * uSize * uPx / d * 2.0, 1.6);
    gl_PointSize = vPx;
    vColor = aColor;
    vGlow = aGlow;
    vFog = smoothstep(uFogNear, uFogFar, d);
  }`;

const FRAG = /* glsl */`
  uniform float uGain;
  uniform vec3 uFogColor;
  uniform vec3 uRim;
  varying vec3 vColor;
  varying float vGlow;
  varying float vFog;
  varying float vPx;
  void main(){
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    p.y = -p.y;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;
    float r = sqrt(r2);
    vec3 n = vec3(p, sqrt(1.0 - r2));

    // luz de estúdio no espaço da câmera: chave em cima à direita
    vec3 L = normalize(vec3(0.42, 0.74, 0.52));
    float diff = max(dot(n, L), 0.0) * 0.82 + 0.2;
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(dot(n, H), 0.0), 56.0);
    float rim = pow(1.0 - n.z, 2.6);

    vec3 col = vColor * diff + vec3(1.0) * spec * 0.55 + uRim * rim * 0.45;
    col += vColor * vGlow;                       // alguns brilham: é o que o bloom pega
    col *= uGain;
    col = mix(col, uFogColor, vFog);

    float aa = 1.0 - smoothstep(1.0 - 3.0 / vPx, 1.0, r);
    gl_FragColor = vec4(col, aa);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const PALETTE = [
  ["#E94E1B", 0.44], ["#FF7A3D", 0.22], ["#FFB37D", 0.09], ["#F4F2EE", 0.2], ["#4A4A58", 0.05]
];

export class Beads {
  constructor(N, { radius = 0.045, fog }) {
    this.N = N;
    this.pos = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.stiff = new Float32Array(N);
    this.phase = new Float32Array(N);
    this.locked = new Uint8Array(N);

    const rnd = rng(42);
    const size = new Float32Array(N), color = new Float32Array(N * 3), glow = new Float32Array(N);
    const cols = PALETTE.map(([hex]) => new THREE.Color(hex));
    for (let i = 0; i < N; i++) {
      this.stiff[i] = 0.55 + rnd() * 0.9;
      this.phase[i] = rnd() * 6.283;
      size[i] = 0.55 + Math.pow(rnd(), 2.2) * 1.25;
      let k = rnd(), ci = 0;
      for (; ci < PALETTE.length - 1; ci++) { k -= PALETTE[ci][1]; if (k <= 0) break; }
      const c = cols[ci];
      color[i * 3] = c.r; color[i * 3 + 1] = c.g; color[i * 3 + 2] = c.b;
      // poucos e brandos: muitos grânulos acesos piscam ao se cruzar
      glow[i] = ci < 3 && rnd() < 0.08 ? 0.7 + rnd() * 0.9 : 0;
    }

    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.pos, 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", this.attr);
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
    geo.setAttribute("aGlow", new THREE.BufferAttribute(glow, 1));

    this.uniforms = {
      uPx: { value: 1000 },
      uSize: { value: radius },
      uGain: { value: 1 },
      uFogColor: { value: fog.color },
      uFogNear: { value: fog.near },
      uFogFar: { value: fog.far },
      uRim: { value: new THREE.Color("#FF6A2A") }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      // fica na fila opaca (escreve profundidade), mas com alpha na borda:
      // CustomBlending é o que mantém o blending ligado fora da fila transparente
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: true, depthTest: true
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
  }

  /** Coloca todo mundo direto no alvo, sem viagem. */
  snap(pts, m) {
    const { pos, vel, N } = this;
    for (let i = 0, j = 0; i < N; i++, j += 3) {
      const x = pts[j], y = pts[j + 1], z = pts[j + 2];
      pos[j] = m[0] * x + m[4] * y + m[8] * z + m[12];
      pos[j + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      pos[j + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      vel[j] = vel[j + 1] = vel[j + 2] = 0;
    }
    this.locked.fill(1);
    this.attr.needsUpdate = true;
  }

  /** Empurrão para fora a partir de um ponto: o estouro da cápsula. */
  burst(cx, cy, cz, ax, ay, az, power) {
    const { pos, vel, N, phase } = this;
    for (let i = 0, j = 0; i < N; i++, j += 3) {
      let dx = pos[j] - cx, dy = pos[j + 1] - cy, dz = pos[j + 2] - cz;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const k = power * (0.35 + ((phase[i] * 7.3) % 1));
      vel[j] += (dx / d + ax * 1.4) * k;
      vel[j + 1] += (dy / d + ay * 1.4) * k;
      vel[j + 2] += (dz / d + az * 1.4) * k;
    }
    this.locked.fill(0);
  }

  /**
   * Um passo. f = { pts, m, k, c, wobble, swirl, lock }
   * ray = { on, ox,oy,oz, dx,dy,dz, radius, force, shock }
   */
  step(dt, t, f, ray) {
    const { pos, vel, stiff, phase, locked, N } = this;
    const pts = f.pts, m = f.m;
    const m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4], m5 = m[5], m6 = m[6],
      m8 = m[8], m9 = m[9], m10 = m[10], m12 = m[12], m13 = m[13], m14 = m[14];
    const k = f.k, damp = Math.exp(-f.c * dt), wob = f.wobble, swirl = f.swirl, lock = f.lock;
    const t1 = t * 0.7, t2 = t * 0.9, t3 = t * 0.5;

    const rOn = ray.on && !lock, R = ray.radius, R2 = R * R, force = ray.force * dt;
    const shock = ray.shock, SR = 4.2, SR2 = SR * SR;
    const ox = ray.ox, oy = ray.oy, oz = ray.oz, dx = ray.dx, dy = ray.dy, dz = ray.dz;

    for (let i = 0, j = 0; i < N; i++, j += 3) {
      const lx = pts[j], ly = pts[j + 1], lz = pts[j + 2];
      let tx = m0 * lx + m4 * ly + m8 * lz + m12;
      let ty = m1 * lx + m5 * ly + m9 * lz + m13;
      let tz = m2 * lx + m6 * ly + m10 * lz + m14;

      let x = pos[j], y = pos[j + 1], z = pos[j + 2];

      if (lock && locked[i]) {            // dentro da cápsula: rígido, sem mola
        pos[j] = tx; pos[j + 1] = ty; pos[j + 2] = tz;
        continue;
      }

      if (wob > 0) {
        const ph = phase[i];
        tx += Math.sin(t1 + ph) * wob;
        ty += Math.cos(t2 + ph * 1.31) * wob;
        tz += Math.sin(t3 + ph * 0.73) * wob;
      }

      const ex = tx - x, ey = ty - y, ez = tz - z;
      let vx = vel[j], vy = vel[j + 1], vz = vel[j + 2];
      const ki = k * stiff[i] * dt;
      vx += ex * ki - ey * swirl * dt;      // a parcela "swirl" curva o caminho:
      vy += ey * ki + ex * swirl * dt;      // eles chegam em espiral, não em linha reta
      vz += ez * ki;

      if (rOn || shock > 0) {
        // distância até o raio do ponteiro
        const wx = x - ox, wy = y - oy, wz = z - oz;
        const pr = wx * dx + wy * dy + wz * dz;
        const rx = wx - dx * pr, ry = wy - dy * pr, rz = wz - dz * pr;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (rOn && d2 < R2 && d2 > 1e-5) {
          const d = Math.sqrt(d2), q = 1 - d / R, s = q * q * force / d;
          vx += rx * s; vy += ry * s; vz += rz * s;
        }
        if (shock > 0 && d2 < SR2 && d2 > 1e-5) {
          const d = Math.sqrt(d2), q = 1 - d / SR, s = q * shock / d;
          vx += rx * s; vy += ry * s; vz += rz * s * 0.6;
        }
      }

      vx *= damp; vy *= damp; vz *= damp;
      x += vx * dt; y += vy * dt; z += vz * dt;

      if (lock && ex * ex + ey * ey + ez * ez < 0.012) locked[i] = 1;

      pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
      vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz;
    }
    this.attr.needsUpdate = true;
  }
}

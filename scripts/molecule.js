/* =====================================================================
   M7 GROUP · v4 — MOLÉCULA DO ECOSSISTEMA
   Núcleo M7 com quatro protagonistas em geometria tetraédrica — a mesma
   do metano — ligados por condutos por onde corre energia até o centro.

   Ela não tem canvas próprio: é um grupo dentro do mundo único. O palco
   da seção (#ecoView) é a área de toque, e o mundo diz a cada quadro
   onde esse retângulo está.

   Anatomia
   ├─ núcleo      esfera laranja com a marca, dentro de uma casca de vidro
   ├─ giroscópio  três anéis de aço em volta do núcleo — é "o centro da
   │              engrenagem" do texto, literalmente
   ├─ nós         esferas de grafite acetinado; cada uma traz o próprio
   │              símbolo e o nome, autoiluminados, e vira devagar para
   │              encarar quem olha (o texto nunca fica de costas)
   ├─ órbitas     um elétron por nó, com rastro de cometa
   ├─ condutos    do nó ao núcleo, com pulsos de luz correndo para dentro
   └─ gaiola      fios finos ligando os nós entre si: todo mundo conectado

   Interação: arrastar gira (com inércia), pinça / botões / Ctrl+roda
   aproximam, clicar num nó traz ele para a frente e os outros recuam.
   A roda sozinha continua rolando a página.
   ===================================================================== */
import * as THREE from "three";

export const MOL_EXT_X = 6.3;     // meia-largura a enquadrar (inclui o disco de grânulos)
export const MOL_EXT_Y = 2.9;

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const backOut = x => { const c1 = 1.70158, c3 = c1 + 1, k = x - 1; return 1 + c3 * k * k * k + c1 * k * k; };
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------------------------------------------------------------
   SÍMBOLOS — traço simples, desenhado em torno de (0,0), caixa ±60
   --------------------------------------------------------------- */
const ICONS = {
  /* médicos: estetoscópio */
  med(c) {
    c.translate(-12, 2);
    c.beginPath(); c.moveTo(-24, -56); c.lineTo(-24, -16); c.arc(0, -16, 24, Math.PI, 0, true); c.lineTo(24, -56); c.stroke();
    c.beginPath(); c.moveTo(0, 8); c.lineTo(0, 30); c.arc(22, 30, 22, Math.PI, 0, true); c.lineTo(44, 20); c.stroke();
    c.beginPath(); c.arc(44, 6, 13, 0, Math.PI * 2); c.stroke();
  },
  /* clínicas: fachada com cruz */
  cli(c) {
    c.beginPath(); c.roundRect(-48, -48, 96, 100, 10); c.stroke();
    c.fillRect(-9, -30, 18, 50); c.fillRect(-25, -14, 50, 18);
    c.beginPath(); c.moveTo(-14, 52); c.lineTo(-14, 34); c.lineTo(14, 34); c.lineTo(14, 52); c.stroke();
  },
  /* empresas: dois prédios */
  emp(c) {
    c.beginPath(); c.roundRect(-46, -56, 52, 108, 6); c.stroke();
    c.beginPath(); c.roundRect(6, -12, 40, 64, 6); c.stroke();
    for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) c.fillRect(-36 + k * 20, -42 + r * 26, 11, 13);
    c.fillRect(17, 2, 11, 13); c.fillRect(17, 26, 11, 13);
    c.beginPath(); c.moveTo(-60, 52); c.lineTo(60, 52); c.stroke();
  },
  /* parceiros: dois elos encaixados */
  par(c) {
    c.rotate(-Math.PI / 4);
    c.beginPath(); c.roundRect(-62, -21, 76, 42, 21); c.stroke();
    c.beginPath(); c.roundRect(-14, -21, 76, 42, 21); c.stroke();
  }
};

/* vértice comum aos materiais próprios */
const VERT = /* glsl */`
  varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main(){
    vUv = uv; vP = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

export function createMolecule({ renderer, camera, view, reduced, onFocus, onHover, getSize, texW = 2048 }) {
  const stage = view.closest(".eco__stage");
  const labelHost = view.querySelector(".eco__labels");

  const NODES = [
    { id: "med", label: "Médicos", tag: "Profissionais", title: "Médicos",
      desc: "Conhecimento técnico, visão de mercado e experiência prática para apoiar decisões cada vez mais consistentes na prática clínica." },
    { id: "cli", label: "Clínicas", tag: "Operações", title: "Clínicas",
      desc: "Nenhuma clínica possui exatamente os mesmos desafios. Escuta primeiro, proposta depois — alinhada aos objetivos de longo prazo." },
    { id: "emp", label: "Empresas", tag: "Mercado da saúde", title: "Empresas da saúde",
      desc: "Logística especializada, marketing voltado ao mercado médico e processos orientados por compliance e governança." },
    { id: "par", label: "Parceiros", tag: "Parceiros comerciais", title: "Parceiros comerciais",
      desc: "Medicamentos injetáveis, terapias metabólicas e soluções para medicina personalizada, com suporte que sustenta a operação." }
  ];
  const CORE = {
    id: "m7", label: "M7", tag: "M7 Group", title: "O centro da engrenagem",
    desc: "A M7 reúne diferentes especialidades que atuam de forma integrada para apoiar médicos, clínicas e empresas do mercado da saúde."
  };

  const group = new THREE.Group();
  group.visible = false;

  /* ---------------------------------------------------------------
     TEXTURAS
     A esfera usa UV equiretangular. Em vez de um canvas 2:1 cobrindo a
     esfera inteira, cada rótulo é desenhado UMA vez num canvas pequeno e
     o transform da textura faz o resto: repeat.x = 2 imprime o rótulo em
     duas faces opostas (u = 0.25 é a face +Z, a que encara a câmera) e
     repeat.y = 2 com clamp recorta só a faixa do equador. Um quarto da
     memória, mesma nitidez.

     LEGIBILIDADE — o texto não é pintado no albedo: vai no emissiveMap.
     Letra iluminada pela cena varia com a luz, ganha reflexo por cima e
     estoura no bloom; letra emissiva tem sempre o mesmo brilho, logo
     abaixo do limiar do bloom. É a diferença entre tinta e letreiro.
     --------------------------------------------------------------- */
  const K = texW / 2048;
  const TW = texW / 2, TH = texW / 4;         // meia volta × faixa central
  const FONT = px => `700 ${Math.floor(px)}px "Space Grotesk", "Inter", sans-serif`;
  function band(bg, paint) {
    const cv = document.createElement("canvas");
    cv.width = TW; cv.height = TH;
    const c = cv.getContext("2d");
    bg(c);
    c.textAlign = "center"; c.textBaseline = "middle";
    c.lineCap = c.lineJoin = "round";
    c.translate(TW / 2, TH / 2);
    paint(c);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(2, 2);
    tex.offset.set(0, -0.5);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }
  const flat = color => c => { c.fillStyle = color; c.fillRect(0, 0, TW, TH); };
  const probe = document.createElement("canvas").getContext("2d");
  const widthAt100 = text => { probe.font = FONT(100); return probe.measureText(text).width; };

  const GLOW = 0.86;                    // brilho das letras: logo abaixo do limiar do bloom (0.98)

  /* ---------------------------------------------------------------
     NÚCLEO
     --------------------------------------------------------------- */
  const CORE_R = 1.32;
  const M7_PX = Math.min(330 * K, 100 * (TW * 0.37) / widthAt100("M7"));
  const drawM7 = color => c => { c.fillStyle = color; c.font = FONT(M7_PX); c.fillText("M7", 0, 6 * K); };
  const coreMat = new THREE.MeshPhysicalMaterial({
    // albedo: degradê laranja com a marca em silhueta escura — sem isso o
    // laranja iluminado somaria por baixo do branco e a letra sairia rosada
    map: band(c => {
      const g = c.createLinearGradient(0, 0, 0, TH);
      g.addColorStop(0, "#F5662A"); g.addColorStop(0.5, "#E94E1B"); g.addColorStop(1, "#BE3C0F");
      c.fillStyle = g; c.fillRect(0, 0, TW, TH);
    }, drawM7("#2e0e04")),
    emissiveMap: band(flat("#3a1003"), drawM7("#FFFFFF")),
    emissive: 0xffffff, emissiveIntensity: GLOW,
    // verniz bem mais fosco que o das cápsulas: reflexo largo e baixo, que
    // não vira um ponto estourado em cima da marca
    roughness: 0.36, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.24,
    sheen: 0.3, sheenColor: new THREE.Color("#ffb37d"),
    envMapIntensity: 0.75, fog: false
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(CORE_R, 64, 40), coreMat);
  group.add(core);

  /* casca de vidro: albedo preto + blending aditivo = só o reflexo. Fica
     discreta de propósito: forte, ela vira névoa branca na frente da marca */
  const shellGeo = new THREE.SphereGeometry(CORE_R * 1.2, 56, 36);
  const shell = new THREE.Mesh(shellGeo, new THREE.MeshPhysicalMaterial({
    color: 0x000000, roughness: 0.03, metalness: 0, ior: 1.4,
    envMapIntensity: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  shell.renderOrder = 4;
  group.add(shell);
  const rimU = { uColor: { value: new THREE.Color("#FF8A4C") }, uGain: { value: 0.14 } };
  const rim = new THREE.Mesh(shellGeo, new THREE.ShaderMaterial({
    uniforms: rimU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uGain;
      varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
        gl_FragColor = vec4(uColor * f * uGain, 1.0);
      }`
  }));
  rim.renderOrder = 3;
  group.add(rim);

  /* o núcleo ilumina os nós por dentro da molécula. Quem cria o mundo põe
     esta luz na RAIZ da cena e ela fica sempre ligada (intensidade 0 fora
     de cena): se ela sumisse junto com o grupo, a contagem de luzes mudaria
     e todo material iluminado seria recompilado ao entrar e ao sair. */
  const glow = new THREE.PointLight(0xff6a2a, 0, 7.5, 1.8);

  /* ---------------------------------------------------------------
     GIROSCÓPIO — três anéis de aço escovado, cada um com um rolamento.
     São filhos do NÚCLEO, que encara a câmera: oscilam em torno de uma
     inclinação fixa em vez de tombar livres. Com isso nenhum anel fica de
     perfil na frente da marca — a elipse passa sempre por fora do "M7".
     (cos rx · cos ry ≥ 0.5 em qualquer instante: semi-eixo menor ≥ r/2.)
     --------------------------------------------------------------- */
  const steel = new THREE.MeshPhysicalMaterial({
    color: 0x9a9aa8, roughness: 0.36, metalness: 1, envMapIntensity: 0.95, fog: false
  });
  /* brasa: abaixo do limiar do bloom, então é um ponto aceso e não um clarão */
  const emberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.72, 0.3), fog: false });
  const beadGeo = new THREE.SphereGeometry(1, 14, 10);
  const gyros = [
    { r: 1.74, rx: 0.8, ry: 0.05, sx: 0.5, sy: 0.37, sp: 0.9 },
    { r: 1.93, rx: -0.45, ry: 0.7, sx: 0.41, sy: 0.53, sp: -0.7 },
    { r: 2.12, rx: 0.3, ry: -0.75, sx: 0.33, sy: 0.45, sp: 0.55 }
  ].map(d => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.02, 10, 128), steel);
    const bead = new THREE.Mesh(beadGeo, emberMat);
    bead.scale.setScalar(0.055);
    ring.add(bead);
    ring.userData = { ...d, bead };
    core.add(ring);
    return ring;
  });

  /* ---------------------------------------------------------------
     NÓS — vértices de um tetraedro
     --------------------------------------------------------------- */
  const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(v => new THREE.Vector3(...v).normalize());
  const FLAT = 0.45;                    // achata em Y: o palco é panorâmico
  const ORBIT = 3.55;
  const NODE_R = 0.94;
  const nodeGeo = new THREE.SphereGeometry(NODE_R, 48, 30);
  const bondGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
  const up = new THREE.Vector3(0, 1, 0);

  /* conduto: tubo escuro com cometas de luz correndo do nó para o núcleo.
     uv.y = 1 na ponta do nó; somar o tempo empurra o padrão para o centro. */
  const conduit = phase => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uPhase: { value: phase }, uActive: { value: 0 }, uDim: { value: 1 },
      uBase: { value: new THREE.Color(0x3b3b4a) }, uHot: { value: new THREE.Color(2.1, 0.95, 0.36) }
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uTime, uPhase, uActive, uDim;
      uniform vec3 uBase, uHot;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float f = fract(vUv.y * 1.6 + uTime * (0.42 + uActive * 0.5) + uPhase);
        float comet = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.05, 0.6, f));
        vec3 col = uBase * (0.3 + 0.9 * fres) * uDim;
        col += uHot * comet * (0.3 + 1.0 * uActive) * uDim;
        col += uHot * 0.06 * uActive;
        gl_FragColor = vec4(col, 1.0);
      }`
  });

  /* órbita: fio quase invisível + rastro de cometa atrás do elétron.
     O ângulo sai da posição no fragmento — interpolado no vértice ele
     daria um risco na emenda do anel. */
  const orbit = () => new THREE.ShaderMaterial({
    uniforms: { uAngle: { value: 0 }, uGain: { value: 1 }, uColor: { value: new THREE.Color("#FFA468") } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uAngle, uGain; uniform vec3 uColor;
      varying vec3 vP;
      void main(){
        float d = mod(uAngle - atan(vP.y, vP.x), 6.2831853);
        gl_FragColor = vec4(uColor * (0.04 + exp(-d * 3.0) * 0.7) * uGain, 1.0);
      }`
  });

  /* todos os nomes no MESMO corpo: o maior deles ocupa 40% da meia volta */
  const NODE_COL = new THREE.Color(0x1e1e26);
  const LABEL_PX = Math.min(150 * K, 100 * (TW * 0.4) / Math.max(...NODES.map(n => widthAt100(n.label))));

  NODES.forEach((n, i) => {
    n.home = TETRA[i].clone().multiplyScalar(ORBIT);
    n.home.y *= FLAT;
    n.phase = i * 1.7 + 0.4;

    n.mat = new THREE.MeshPhysicalMaterial({
      color: NODE_COL.clone(),
      // símbolo em cima, nome embaixo, o conjunto centrado no equador —
      // tudo emissivo: lê igual de frente, de lado, na luz ou na sombra
      emissiveMap: band(flat("#000000"), c => {
        c.save();
        c.translate(0, -80 * K); c.scale(1.12 * K, 1.12 * K);
        c.strokeStyle = c.fillStyle = "#FF8A4C"; c.lineWidth = 10;
        ICONS[n.id](c);
        c.restore();
        c.fillStyle = "#FFFFFF";
        c.font = FONT(LABEL_PX);
        c.fillText(n.label, 0, 90 * K);
      }),
      emissive: 0xffffff, emissiveIntensity: GLOW,
      // grafite acetinado: o reflexo existe, mas é largo e baixo
      roughness: 0.44, metalness: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.28,
      // o foco aparece como um contorno laranja suave (sheen), não como
      // brilho por cima do nome. Nunca zera: ligar/desligar recompila o shader
      sheen: 0.02, sheenColor: new THREE.Color("#FF6A2A"), sheenRoughness: 0.5,
      envMapIntensity: 0.7, fog: false
    });
    n.lum = 1;                               // luminosidade suavizada (profundidade / foco)
    n.mesh = new THREE.Mesh(nodeGeo, n.mat);
    n.mesh.userData.node = n;
    group.add(n.mesh);

    n.bond = new THREE.Mesh(bondGeo, conduit(i * 0.27));
    group.add(n.bond);

    /* a órbita é filha do nó: como o nó encara a câmera, o anel mantém
       sempre a mesma inclinação para quem olha — o arco da frente passa
       por baixo do nome, o de trás some atrás da esfera */
    n.ringR = NODE_R * 1.42;
    n.ring = new THREE.Mesh(new THREE.TorusGeometry(n.ringR, 0.011, 6, 96), orbit());
    n.ring.rotation.set(-0.9, 0, (i - 1.5) * 0.24);
    n.ring.renderOrder = 5;
    n.mesh.add(n.ring);
    n.electron = new THREE.Mesh(beadGeo, emberMat);
    n.electron.scale.setScalar(0.058);
    n.ring.add(n.electron);
    n.speed = 0.9 + i * 0.17;
    n.angle = i * 1.9;
    n.act = 0;                               // 0..1, suavizado: quanto este nó está em foco
    n.s = 1;                                 // escala lógica (foco / hover), sem a montagem
  });
  const nodeMeshes = NODES.map(n => n.mesh);

  /* gaiola: os seis fios entre os nós */
  const linkMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGain: { value: 0 }, uColor: { value: new THREE.Color("#FF9A5C") } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uTime, uGain; uniform vec3 uColor;
      varying vec2 vUv;
      void main(){
        float dash = smoothstep(0.42, 0.5, fract(vUv.y * 9.0 - uTime * 0.22));
        gl_FragColor = vec4(uColor * (0.035 + dash * 0.075) * uGain, 1.0);
      }`
  });
  const links = [];
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
    const mesh = new THREE.Mesh(bondGeo, linkMat);
    mesh.renderOrder = 2;
    group.add(mesh);
    links.push({ a: NODES[a], b: NODES[b], mesh });
  }

  const dA = new THREE.Vector3(), dMid = new THREE.Vector3(), dQ = new THREE.Quaternion();
  const layBond = (mesh, from, to, radius) => {
    dA.copy(to).sub(from);
    const len = dA.length();
    dMid.copy(from).add(to).multiplyScalar(0.5);
    mesh.position.copy(dMid);
    mesh.scale.set(radius, len, radius);
    dQ.setFromUnitVectors(up, dA.normalize());
    mesh.quaternion.copy(dQ);
  };

  /* ---------------------------------------------------------------
     ACESSIBILIDADE — o texto é pixel na esfera; o equivalente vive em
     botões fora da tela, navegáveis por teclado.
     --------------------------------------------------------------- */
  if (labelHost) {
    labelHost.innerHTML = "";
    [CORE, ...NODES].forEach(item => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "eco-jump";
      el.textContent = item.title;
      el.addEventListener("focus", () => focusOn(item));
      el.addEventListener("click", () => focusOn(item));
      labelHost.appendChild(el);
    });
  }

  /* ---------------------------------------------------------------
     FOCO
     --------------------------------------------------------------- */
  let active = null;
  function focus(item) {
    if (!item || item === active) return;
    active = item;
    onFocus && onFocus(item, item === CORE);
  }

  let rotY = 0.4, rotX = 0.16;          // ângulos acumulados
  let velY = 0.16, velX = 0;            // rad/s
  let zoom = 1;                         // multiplicador de escala
  const ZOOM_MIN = 0.6, ZOOM_MAX = 1.75;
  let alvo = null;                      // {rotY, rotX, zoom} enquanto viaja
  let travado = null;                   // nó em foco: enquanto houver, não gira sozinha
  let snapFaces = false;

  const curto = a => Math.atan2(Math.sin(a), Math.cos(a));
  const clampZ = z => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

  function focusOn(item) {
    focus(item);
    if (!item || item === CORE) {
      travado = null;
      alvo = { rotY: rotY + curto(0.4 - rotY), rotX: 0.16, zoom: 1 };
    } else {
      travado = item;
      /* para o nó (x,y,z) encarar a câmera: girar em Y até x'=0 e em X até
         y''=0. Sai direto da rotação inversa — sem busca, sem iteração. */
      const h = item.home, r = Math.hypot(h.x, h.z);
      alvo = {
        rotY: rotY + curto(Math.atan2(-h.x, h.z) - rotY),
        rotX: Math.max(-0.9, Math.min(0.9, Math.atan2(h.y, r))),
        zoom: 1.16
      };
      velY = velX = 0;
    }
    if (reduced && alvo) { rotY = alvo.rotY; rotX = alvo.rotX; zoom = alvo.zoom; alvo = null; snapFaces = true; }
  }

  /* ---------------------------------------------------------------
     CONTROLES — os eventos vêm do palco da seção, não do canvas
     --------------------------------------------------------------- */
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2(-9, -9);
  let hovering = false, dragging = false, moved = 0, lastX = 0, lastY = 0, idle = 0;

  const toNdc = (cx, cy) => { const s = getSize(); ptr.set((cx / s.w) * 2 - 1, -(cy / s.h) * 2 + 1); };
  const isUi = e => e.target.closest && e.target.closest("button, a");

  view.addEventListener("pointerdown", e => {
    if (isUi(e)) return;
    dragging = true; moved = 0; idle = 0;
    lastX = e.clientX; lastY = e.clientY;
    toNdc(e.clientX, e.clientY);
    stage && stage.classList.add("is-grabbing");
  });
  view.addEventListener("pointermove", e => {
    toNdc(e.clientX, e.clientY);
    hovering = true;
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    // no toque, um gesto vertical é rolagem de página: só o horizontal gira
    const touch = e.pointerType === "touch";
    rotY += dx * 0.008;
    if (!touch) rotX = Math.max(-0.9, Math.min(0.9, rotX + dy * 0.006));
    velY = dx * 0.025;
    velX = touch ? 0 : dy * 0.01;
    idle = 0;
  }, { passive: true });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    stage && stage.classList.remove("is-grabbing");
    if (moved < 8) {                    // mal saiu do lugar: foi clique
      ray.setFromCamera(ptr, camera);
      const its = ray.intersectObjects(nodeMeshes, false);
      focusOn(its.length ? its[0].object.userData.node : CORE);
    }
  };
  view.addEventListener("pointerup", endDrag);
  view.addEventListener("pointercancel", () => { dragging = false; stage && stage.classList.remove("is-grabbing"); });
  view.addEventListener("pointerleave", () => { endDrag(); ptr.set(-9, -9); hovering = false; });

  /* Ctrl/⌘ + roda dá zoom; a roda sozinha continua rolando a página */
  view.addEventListener("wheel", e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    alvo = null;
    zoom = clampZ(zoom * (e.deltaY > 0 ? 0.9 : 1.1));
  }, { passive: false });

  /* pinça */
  const touches = new Map();
  let pinch0 = 0, zoom0 = 1;
  view.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch") return;
    touches.set(e.pointerId, e);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      zoom0 = zoom; dragging = false;
    }
  });
  view.addEventListener("pointermove", e => {
    if (e.pointerType !== "touch" || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, e);
    if (touches.size === 2 && pinch0) {
      const [a, b] = [...touches.values()];
      alvo = null;
      zoom = clampZ(zoom0 * (Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch0));
    }
  }, { passive: true });
  const dropTouch = e => { touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0; };
  view.addEventListener("pointerup", dropTouch);
  view.addEventListener("pointercancel", dropTouch);

  stage && stage.querySelectorAll("[data-eco]").forEach(b => {
    b.addEventListener("click", () => {
      const a = b.dataset.eco;
      if (a === "in") { alvo = null; zoom = clampZ(zoom * 1.2); }
      else if (a === "out") { alvo = null; zoom = clampZ(zoom / 1.2); }
      else focusOn(CORE);
    });
  });

  /* ---------------------------------------------------------------
     QUADRO
     --------------------------------------------------------------- */
  const camLocal = new THREE.Vector3();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vDir = new THREE.Vector3(), vW = new THREE.Vector3();
  const qTo = new THREE.Quaternion(), mTmp = new THREE.Matrix4();
  function faceCamera(mesh, lerp) {
    mTmp.lookAt(camLocal, mesh.position, up);
    qTo.setFromRotationMatrix(mTmp);
    mesh.quaternion.slerp(qTo, snapFaces ? 1 : lerp);
  }

  let drawn = 0;                        // escala já aplicada
  let asm = 0;                          // montagem: 0 = tudo dentro do núcleo
  let coreAct = 1, lastHit = null;

  /** aw = retângulo do palco em unidades de mundo {x, y, w, h, on} */
  function update(dt, t, aw, wide) {
    /* enquadramento: cabe no palco, deslocada para a direita quando o
       painel flutua por cima (telas largas). Calculado mesmo fora da tela,
       porque os grânulos em órbita usam esta matriz. */
    const shift = wide ? aw.w * 0.1 : 0;
    // palco estreito (celular): enquadra só os nós e deixa o disco de grânulos
    // vazar pelas laterais — senão a molécula vira miniatura
    const extX = aw.w < aw.h * 1.25 ? 4.1 : MOL_EXT_X;
    const fit = Math.min((aw.w / 2 - shift) / extX, (aw.h / 2) / MOL_EXT_Y);
    const goal = fit * zoom * (aw.on ? 1 : 0.6);
    drawn += (goal - drawn) * (1 - Math.exp(-dt * 5));
    group.position.set(aw.x + shift, aw.y, 0);
    group.scale.setScalar(Math.max(drawn, 0.0001));
    group.rotation.set(rotX, rotY, 0);
    group.updateMatrixWorld(true);
    group.visible = aw.on;
    glow.position.copy(group.position);
    if (!aw.on) {                        // fora de cena: desmonta, para remontar ao voltar
      asm = 0; glow.intensity = 0;
      if (lastHit) { lastHit = null; onHover && onHover(null); }
      return;
    }
    asm = Math.min(2, asm + dt / (reduced ? 0.01 : 1.15));

    /* rotação: arrasto manda, inércia decai, e depois de um tempo parada
       ela volta a girar sozinha para não parecer travada */
    if (dragging) {
      alvo = null; travado = null;
    } else if (alvo) {
      const a = 1 - Math.exp(-dt * 6);
      rotY += (alvo.rotY - rotY) * a;
      rotX += (alvo.rotX - rotX) * a;
      zoom += (alvo.zoom - zoom) * a;
      velY = velX = 0;
      if (Math.abs(alvo.rotY - rotY) < 0.004 && Math.abs(alvo.rotX - rotX) < 0.004 && Math.abs(alvo.zoom - zoom) < 0.004) alvo = null;
    } else if (!travado) {
      idle += dt;
      velY *= Math.exp(-dt * 3.6); velX *= Math.exp(-dt * 6);
      const auto = reduced ? 0 : (hovering ? 0.03 : 0.13);
      if (idle > 1.4) velY += (auto - velY) * (1 - Math.exp(-dt * 1.2));
      rotY += velY * dt;
      rotX = Math.max(-0.9, Math.min(0.9, rotX + velX * dt));
      if (idle > 2.5) rotX += (0.16 - rotX) * (1 - Math.exp(-dt * 0.6));
    }
    group.rotation.set(rotX, rotY, 0);
    group.updateMatrixWorld(true);
    group.worldToLocal(camLocal.copy(camera.position));

    /* ponteiro */
    let hit = null;
    if (ptr.x > -8 && !dragging) {
      ray.setFromCamera(ptr, camera);
      const its = ray.intersectObjects(nodeMeshes, false);
      if (its.length) hit = its[0].object.userData.node;
      else if (ray.intersectObject(core, false).length) hit = CORE;
    }
    if (hit && !travado) focus(hit);
    if (hit !== lastHit) { lastHit = hit; onHover && onHover(hit ? hit.label : null); }
    state.hit = hit;

    const ease = 1 - Math.exp(-dt * 7);

    /* núcleo: respira, encara quem olha e acende mais quando é o foco */
    coreAct += ((active === CORE ? 1 : 0) - coreAct) * ease;
    const beat = Math.sin(t * 1.5);
    const k0 = Math.max(0.0001, backOut(clamp01(asm / 0.7)));
    core.scale.setScalar((1 + beat * 0.018) * k0);
    shell.scale.setScalar(k0); rim.scale.setScalar(k0);
    // o brilho da marca é constante: quem pulsa é a borda e a luz interna
    rimU.uGain.value = 0.13 + beat * 0.03 + coreAct * 0.1;
    glow.intensity = (2.6 + beat * 0.5 + coreAct * 1.6) * clamp01(asm);
    faceCamera(core, 0.08);

    /* giroscópio: oscila em torno da inclinação de cada anel, sem tombar */
    gyros.forEach((g, i) => {
      const d = g.userData;
      g.rotation.set(d.rx + Math.sin(t * d.sx + i) * 0.18, d.ry + Math.cos(t * d.sy + i * 2) * 0.15, 0);
      const a = t * d.sp + i * 2.1;
      d.bead.position.set(Math.cos(a) * d.r, Math.sin(a) * d.r, 0);
      g.scale.setScalar(Math.max(0.0001, backOut(clamp01((asm - 0.2 - i * 0.12) / 0.75))));
    });

    /* nós */
    const apagado = travado ? 0.42 : 1;
    const reach = ORBIT * Math.max(drawn, 0.001);
    NODES.forEach((n, i) => {
      const on = active === n;
      n.act += ((on ? 1 : 0) - n.act) * ease;
      const k = backOut(clamp01((asm - 0.12 - i * 0.1) / 0.8));       // saem do núcleo, um por vez
      n.mesh.position.copy(n.home).multiplyScalar(k);
      n.mesh.position.y += Math.sin(t * 0.8 + n.phase) * 0.1 * k;
      faceCamera(n.mesh, 0.07);

      const hov = hit === n ? 0.05 : 0;
      const alvoS = (on ? 1.1 : (travado ? 0.82 : 1)) + hov;
      n.s += (alvoS - n.s) * ease;
      n.mesh.scale.setScalar(Math.max(0.0001, n.s * (0.3 + 0.7 * k)));     // nasce pequeno e cresce no caminho

      /* quem está atrás escurece um pouco: profundidade sem névoa */
      vW.copy(n.mesh.position).applyMatrix4(group.matrixWorld);
      const depth = 0.64 + 0.36 * smooth(-0.9, 0.45, (vW.z - group.position.z) / reach);
      const brilho = on ? 1 : apagado * depth;

      const mat = n.mat;
      n.lum += (Math.max(0.5, brilho) - n.lum) * ease;
      mat.emissiveIntensity = GLOW * n.lum;              // o nome recua junto, mas nunca some
      mat.envMapIntensity = 0.7 * n.lum;
      mat.color.copy(NODE_COL).multiplyScalar(0.55 + 0.45 * n.lum);
      mat.sheen = 0.02 + n.act * 0.38;

      /* conduto, com folga nas pontas; some enquanto o nó ainda está no núcleo */
      const dist = n.mesh.position.length();
      if (dist > CORE_R + NODE_R * 0.7) {
        vDir.copy(n.mesh.position).multiplyScalar(1 / dist);
        vA.copy(vDir).multiplyScalar(CORE_R * 1.1);
        vB.copy(n.mesh.position).addScaledVector(vDir, -NODE_R * 0.9 * n.mesh.scale.x);
        layBond(n.bond, vA, vB, 0.058 + n.act * 0.02);
        n.bond.visible = true;
      } else n.bond.visible = false;
      const bu = n.bond.material.uniforms;
      bu.uTime.value = t; bu.uActive.value = n.act; bu.uDim.value = Math.max(0.5, brilho);

      /* elétron: acelera com o foco e com o ponteiro em cima */
      n.angle += dt * n.speed * (1 + n.act * 1.6 + (hit === n ? 1.2 : 0));
      n.electron.position.set(Math.cos(n.angle) * n.ringR, Math.sin(n.angle) * n.ringR, 0);
      const ru = n.ring.material.uniforms;
      ru.uAngle.value = n.angle;
      ru.uGain.value = (0.55 + n.act * 0.9) * Math.max(0.45, brilho) * clamp01(asm - 0.9);
      n.electron.visible = asm > 0.9;
    });

    /* gaiola: aparece por último, quando todos chegaram */
    linkMat.uniforms.uTime.value = t;
    linkMat.uniforms.uGain.value = clamp01((asm - 1.15) / 0.6) * (travado ? 0.5 : 1);
    for (const l of links) layBond(l.mesh, l.a.mesh.position, l.b.mesh.position, 0.011);

    snapFaces = false;
  }

  const state = {
    group, glow, update, focusOn, CORE, NODES, hit: null,
    get dragging() { return dragging; },
    get debug() { return { rotY, rotX, zoom, asm, travado: travado && travado.id, active: active && active.id }; }
  };
  focus(CORE);
  return state;
}

/* =====================================================================
   M7 GROUP · v4 — abertura, rolagem e interações
   Este arquivo cuida do DOM e é o "diretor" da cena 3D: mede os palcos,
   lê a rolagem e entrega ao mundo (world.js), a cada quadro, um estado
   pequeno: capítulo, passo, quanto a cápsula abriu e onde está cada palco.

   Um único requestAnimationFrame move tudo — rolagem suave, cena 3D,
   cursor, letreiro — para nada disputar o mesmo quadro.

   Se o WebGL, a CDN ou o próprio módulo 3D falharem, o site inteiro
   continua de pé: só o fundo vira estático (html.no3d).
   ===================================================================== */
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const html = document.documentElement;
const fine = matchMedia("(hover:hover) and (pointer:fine)").matches;
// sem a classe "js", o relógio do index.html já desistiu da abertura e a página
// está à mostra, estática: chegar atrasado não pode rearrumar o que alguém já lê
const late = !html.classList.contains("js");
const reduced = late || matchMedia("(prefers-reduced-motion:reduce)").matches;
const { gsap, SplitText, Lenis } = window;
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

$("#year") && ($("#year").textContent = new Date().getFullYear());

/* =================================================================
   SPLIT — headline do hero e do CTA, letra a letra.
   O atraso de cada letra vai numa variável CSS: a animação em si é uma
   transition comum, que roda no compositor.
   ================================================================= */
$$("[data-split]").forEach(line => {
  line.setAttribute("aria-label", line.textContent);
  const tokens = [];
  [...line.childNodes].forEach(node => {
    const em = node.nodeName === "EM";
    [...(node.textContent || "")].forEach(ch => tokens.push({ ch, em }));
  });
  const frag = document.createDocumentFragment();
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].ch === " ") { frag.appendChild(document.createTextNode(" ")); i++; continue; }
    const word = document.createElement("span");
    let isEm = false;
    while (i < tokens.length && tokens[i].ch !== " ") {
      const c = document.createElement("span");
      c.className = "char";
      c.textContent = tokens[i].ch;
      c.setAttribute("aria-hidden", "true");
      if (tokens[i].em) isEm = true;
      word.appendChild(c);
      i++;
    }
    word.className = "word" + (isEm ? " word--em" : "");
    frag.appendChild(word);
  }
  line.innerHTML = "";
  line.appendChild(frag);
});
$$(".hero__title, .cta__title").forEach(t => $$(".char", t).forEach((c, i) => c.style.setProperty("--i", i)));

/* =================================================================
   ESTADO que o mundo 3D lê a cada quadro
   ================================================================= */
const state = {
  chapter: 0, step: 0, sub: 0, hover: -1, open: 0, vel: 0, wide: innerWidth > 1100,
  ptr: { x: innerWidth * 0.72, y: innerHeight * 0.42, on: false },
  stage: {}
};
let world = null;

/* =================================================================
   ABERTURA
   ================================================================= */
const intro = $("#intro"), introWord = $("#introWord"), nav = $("#nav"), rail = $("#rail");
let opened = false, fireHeroCounters = null;

if (introWord) {
  const txt = introWord.textContent.trim();
  introWord.textContent = "";
  [...txt].forEach((ch, i) => {
    const s = document.createElement("span");
    s.textContent = ch;
    s.style.animationDelay = (i * 0.028).toFixed(3) + "s";
    introWord.appendChild(s);
  });
  // dispara com a fonte pronta, mas nunca espera de verdade
  let fired = false;
  const go = () => { if (!fired) { fired = true; introWord.classList.add("go"); } };
  document.fonts && document.fonts.ready ? document.fonts.ready.then(go) : go();
  setTimeout(go, 700);
}

function openSite(fast) {
  if (opened) return;
  opened = true;
  timing.opened = Math.round(performance.now());
  intro && intro.classList.add("open");
  setTimeout(() => intro && intro.classList.add("gone"), 1400);
  nav && nav.classList.add("live");
  rail && rail.classList.add("live");
  world && world.enter();

  const title = $(".hero__title");
  const bits = $$(".hero [data-hero]");
  bits.forEach((el, i) => (el.style.transitionDelay = i * 0.08 + "s"));
  setTimeout(() => title && title.classList.add("go"), fast ? 60 : 420);
  setTimeout(() => bits.forEach(el => el.classList.add("in")), fast ? 160 : 700);
  setTimeout(() => {
    bits.forEach(el => (el.style.transitionDelay = ""));
    fireHeroCounters && fireHeroCounters();
  }, fast ? 700 : 1500);
}

const timing = { opened: 0, world: 0, gap: 0, run: 0, hiddenAtLoad: document.hidden };
let worldSettled = false, minPassed = false;
const tryOpen = () => { if (minPassed && worldSettled) openSite(false); };

if (reduced) {
  openSite(true);
} else {
  const run = () => {
    timing.run = Math.round(performance.now());
    setTimeout(() => { minPassed = true; tryOpen(); }, 1900);     // a marca precisa de ~2 s
    setTimeout(() => openSite(false), 3200);                      // e nada trava a página: o 3D entra depois, se atrasar
  };
  // aberta em segundo plano? segura a apresentação até alguém estar olhando
  if (document.hidden) {
    document.addEventListener("visibilitychange", function onVis() {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", onVis);
      if (intro) { intro.style.display = "none"; void intro.offsetWidth; intro.style.display = ""; }
      run();
    });
  } else run();
  // qualquer gesto adianta a abertura
  ["wheel", "touchstart", "keydown", "pointerdown"].forEach(ev =>
    addEventListener(ev, () => openSite(true), { once: true, passive: true })
  );
}
clearTimeout(window.__m7guard);   // daqui em diante a abertura tem hora para sair

/* =================================================================
   ROLAGEM SUAVE
   ================================================================= */
let lenis = null;
if (Lenis && !reduced) {
  lenis = new Lenis({ lerp: 0.105, smoothWheel: true, wheelMultiplier: 1, autoRaf: false });
}
const scrollToY = (y, dur = 1.4) => {
  if (lenis) lenis.scrollTo(y, { duration: dur });
  else scrollTo({ top: y, behavior: reduced ? "auto" : "smooth" });
};
$$('a[href^="#"]').forEach(a => a.addEventListener("click", e => {
  const id = a.getAttribute("href");
  const el = id.length > 1 && $(id);
  if (!el) return;
  e.preventDefault();
  closeMenu();
  const y = id === "#top" ? 0 : el.getBoundingClientRect().top + scrollY - (el.classList.contains("manifesto") || el.classList.contains("struct") ? 0 : 60);
  scrollToY(Math.max(0, y));
  // o foco acompanha a rolagem, para quem navega por teclado
  if (id !== "#top") { el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true }); }
}));

/* =================================================================
   MEDIDAS — tudo o que depende de layout é lido aqui, uma vez, e não
   dentro do quadro. O quadro só faz conta.
   ================================================================= */
const chapters = $$("[data-chapter]").map(el => ({ el, id: el.dataset.chapter, top: 0, h: 0 }));
const stages = {};
$$("[data-stage]").forEach(el => {
  stages[el.dataset.stage] = { el, x: 0, top: 0, w: 0, h: 0, off: 0, sticky: !!el.closest(".struct__sticky") };
  state.stage[el.dataset.stage] = { x: 0, y: -9999, w: 0, h: 0 };
});
const track = $("#structTrack"), stickyEl = $(".struct__sticky"), mani = $("#manifesto");
const geo = { vh: innerHeight, trackTop: 0, trackH: 1, stickyH: 1, maniTop: 0, maniH: 1, doc: 1 };

function measure() {
  const sy = scrollY;
  geo.vh = innerHeight;
  state.wide = innerWidth > 1100;
  chapters.forEach(c => { const r = c.el.getBoundingClientRect(); c.top = r.top + sy; c.h = r.height; });
  const tr = track.getBoundingClientRect(), sr = stickyEl.getBoundingClientRect(), mr = mani.getBoundingClientRect();
  geo.trackTop = tr.top + sy; geo.trackH = tr.height; geo.stickyH = sr.height;
  geo.maniTop = mr.top + sy; geo.maniH = mr.height;
  for (const k in stages) {
    const st = stages[k], r = st.el.getBoundingClientRect();
    st.x = r.left; st.w = r.width; st.h = r.height;
    if (st.sticky) st.off = r.top - sr.top; else st.top = r.top + sy;
  }
  geo.doc = Math.max(1, html.scrollHeight - geo.vh);
  ticker.half = ticker.row ? ticker.row.scrollWidth / 2 : 0;
}
let measureQueued = false;
const queueMeasure = () => {
  if (measureQueued) return;
  measureQueued = true;
  requestAnimationFrame(() => { measureQueued = false; measure(); });
};

/* =================================================================
   NAV · MENU · TRILHO
   ================================================================= */
const burger = $("#burger"), mMenu = $("#mMenu");
function closeMenu() {
  if (!burger || !burger.classList.contains("open")) return;
  burger.classList.remove("open");
  mMenu.classList.remove("open");
  mMenu.setAttribute("aria-hidden", "true");
  burger.setAttribute("aria-expanded", "false");
  lenis ? lenis.start() : (document.body.style.overflow = "");
}
burger && burger.addEventListener("click", () => {
  const open = burger.classList.toggle("open");
  mMenu.classList.toggle("open", open);
  mMenu.setAttribute("aria-hidden", String(!open));
  burger.setAttribute("aria-expanded", String(open));
  if (lenis) open ? lenis.stop() : lenis.start();
  else document.body.style.overflow = open ? "hidden" : "";
});
addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });

const railLinks = $$("[data-rail]");
const navLinks = $$(".nav__links a");
const NAV_OF = { estrutura: "#estrutura", eco: "#ecossistema", parceria: "#parceria", equipe: "#equipe", cta: "#contato", footer: "#contato" };
let shownChapter = -1;
function markChapter(ci) {
  if (ci === shownChapter) return;
  shownChapter = ci;
  const id = chapters[ci].id;
  railLinks.forEach(a => a.classList.toggle("is-on", a.dataset.rail === (id === "footer" ? "cta" : id)));
  navLinks.forEach(a => a.classList.toggle("is-on", a.getAttribute("href") === NAV_OF[id]));
}

/* =================================================================
   CURSOR · MAGNÉTICO · TILT
   ================================================================= */
const cur = { el: $("#cursor"), dot: $(".cursor__dot"), ring: $(".cursor__ring"), label: $(".cursor__label"), x: 0, y: 0, rx: 0, ry: 0, seen: false };
if (cur.label) cur.label.innerHTML = "<span></span>";
const curText = cur.label && cur.label.firstChild;

addEventListener("pointermove", e => {
  const p = state.ptr;
  p.x = e.clientX; p.y = e.clientY;
  if (e.pointerType !== "touch") p.on = true;
  if (fine) {
    cur.x = e.clientX; cur.y = e.clientY;
    if (!cur.seen) { cur.seen = true; cur.rx = cur.x; cur.ry = cur.y; }
    cur.dot.style.transform = `translate3d(${cur.x}px,${cur.y}px,0)`;
  }
}, { passive: true });
addEventListener("pointerdown", e => {
  state.ptr.x = e.clientX; state.ptr.y = e.clientY;
  if (e.pointerType === "touch") state.ptr.on = true;
  cur.el && cur.el.classList.add("down");
  if (opened && world && !e.target.closest("a,button,input,textarea,iframe")) world.shock();
}, { passive: true });
const ptrUp = e => { cur.el && cur.el.classList.remove("down"); if (e.pointerType === "touch") state.ptr.on = false; };
addEventListener("pointerup", ptrUp, { passive: true });
addEventListener("pointercancel", ptrUp, { passive: true });
html.addEventListener("pointerleave", () => { state.ptr.on = false; });

if (fine) {
  const hoverables = "a,button,.tilt,[data-cursor]";
  document.addEventListener("pointerover", e => {
    const el = e.target.closest && e.target.closest(hoverables);
    if (!el) { cur.el.classList.remove("hover", "label"); return; }
    const t = el.getAttribute("data-cursor");
    if (t) { curText.textContent = t; cur.el.classList.add("label"); cur.el.classList.remove("hover"); }
    else { cur.el.classList.add("hover"); cur.el.classList.remove("label"); }
  }, { passive: true });
}

if (fine && !reduced) {
  // o retângulo é lido uma vez, ao entrar: nada de layout dentro do mousemove
  $$(".magnetic").forEach(el => {
    let r = null;
    el.addEventListener("pointerenter", () => { r = el.getBoundingClientRect(); });
    el.addEventListener("pointermove", e => {
      if (!r) r = el.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
      el.style.transform = `translate(${x * 0.15}px,${y * 0.2}px)`;
    });
    el.addEventListener("pointerleave", () => { el.style.transform = ""; r = null; });
  });
  $$(".tilt").forEach(el => {
    const card = $(".member__card", el) || el;
    let r = null;
    el.addEventListener("pointerenter", () => { r = el.getBoundingClientRect(); });
    el.addEventListener("pointermove", e => {
      if (!r) r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      card.style.transform = `rotateY(${(px - 0.5) * 6}deg) rotateX(${(0.5 - py) * 6}deg) translateY(-4px)`;
      card.style.setProperty("--gx", px * 100 + "%");
      card.style.setProperty("--gy", py * 100 + "%");
    });
    el.addEventListener("pointerleave", () => { card.style.transform = ""; r = null; });
  });
}

/* =================================================================
   REVEALS
   ================================================================= */
const hasIO = "IntersectionObserver" in window;

/* títulos de seção: linhas mascaradas com SplitText (hoje gratuito).
   autoSplit refaz a quebra se a fonte carregar depois ou a tela mudar. */
if (SplitText && gsap && hasIO && !reduced) {
  gsap.registerPlugin(SplitText);
  const tio = new IntersectionObserver(es => es.forEach(en => {
    if (!en.isIntersecting) return;
    const el = en.target;
    tio.unobserve(el);
    el.style.visibility = "";
    SplitText.create(el, {
      type: "lines", mask: "lines", linesClass: "sl", autoSplit: true,
      ignore: ".nb",          // palavra em destaque + ponto final andam juntos, nunca quebram
      onSplit: self => gsap.from(self.lines, { yPercent: 118, duration: 1.1, ease: "expo.out", stagger: 0.1 })
    });
  }), { rootMargin: "0px 0px -10% 0px" });
  $$(".sec-title[data-reveal]").forEach(el => {
    el.removeAttribute("data-reveal");
    el.style.visibility = "hidden";
    tio.observe(el);
  });
}

const revealEls = $$("[data-reveal]");
if (hasIO && !reduced) {
  const ro = new IntersectionObserver(es => es.forEach(en => {
    if (en.isIntersecting) { en.target.classList.add("in"); ro.unobserve(en.target); }
  }), { rootMargin: "0px 0px -8% 0px" });
  revealEls.forEach(el => ro.observe(el));
} else revealEls.forEach(el => el.classList.add("in"));

const ctaTitle = $(".cta__title");
if (ctaTitle) {
  if (hasIO && !reduced) {
    const cio = new IntersectionObserver(es => {
      if (es[0].isIntersecting) { ctaTitle.classList.add("go"); cio.disconnect(); }
    }, { threshold: 0.2 });
    cio.observe(ctaTitle);
  } else ctaTitle.classList.add("go");
}

/* =================================================================
   CONTADORES — os do hero esperam a abertura
   ================================================================= */
const setFinal = el => {
  el.textContent = (el.dataset.prefix || "") + el.dataset.count + (el.dataset.suffix || "");
  el.closest(".stat") && el.closest(".stat").classList.add("in");
};
const runCounter = el => {
  if (el.dataset.ran) return;
  el.dataset.ran = "1";
  const tgt = +el.dataset.count, pre = el.dataset.prefix || "", suf = el.dataset.suffix || "";
  const dur = 1700, st = performance.now();
  el.closest(".stat") && el.closest(".stat").classList.add("in");
  const step = now => {
    const t = Math.min(1, (now - st) / dur), e = 1 - Math.pow(1 - t, 3);
    el.textContent = pre + Math.round(tgt * e) + suf;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
const heroCounters = $$(".hero [data-count]");
const pageCounters = $$("[data-count]").filter(el => !el.closest(".hero"));
if (hasIO && !reduced) {
  const io = new IntersectionObserver(es => es.forEach(en => {
    if (!en.isIntersecting) return;
    runCounter(en.target);
    io.unobserve(en.target);
  }), { threshold: 0.5 });
  // o HTML traz o número final, para quem ficar sem JS; aqui ele volta a zero e conta
  pageCounters.forEach(c => { c.textContent = (c.dataset.prefix || "") + "0" + (c.dataset.suffix || ""); io.observe(c); });
  fireHeroCounters = () => heroCounters.forEach(runCounter);
} else {
  pageCounters.forEach(setFinal);
  heroCounters.forEach(setFinal);
}

/* =================================================================
   MANIFESTO — a rolagem acende palavra por palavra
   ================================================================= */
const mText = $("#manifestoText"), mSign = $("#manifestoSign");
let mWords = [], mLit = -1;
if (mText) {
  const words = mText.textContent.trim().split(/\s+/);
  mText.setAttribute("aria-label", words.join(" "));
  mText.innerHTML = words.map(w =>
    `<span class="w${/conectar|pessoas|saúde/i.test(w) ? " hl-word" : ""}" aria-hidden="true">${w}</span>`
  ).join(" ");
  mWords = $$(".w", mText);
  if (reduced) { mWords.forEach(w => w.classList.add("lit")); mSign && mSign.classList.add("in"); }
}
function updateManifesto(p) {
  const n = Math.round(clamp01((p - 0.1) / 0.56) * mWords.length);
  if (n !== mLit) {
    const lo = Math.min(n, mLit < 0 ? 0 : mLit), hi = Math.max(n, mLit < 0 ? mWords.length : mLit);
    for (let i = lo; i < hi; i++) mWords[i].classList.toggle("lit", i < n);
    mLit = n;
  }
  mSign && mSign.classList.toggle("in", p > 0.7);
}

/* =================================================================
   ESTRUTURA — seis passos presos à rolagem
   ================================================================= */
const sItems = $$(".sitem"), sGhost = $("#structGhost"), sMeter = $("#structMeter");
let shownStep = -1, ghostTimer = 0;
function updateStruct(step, sub, sp) {
  if (step !== shownStep) {
    sItems.forEach((li, i) => {
      li.classList.toggle("is-active", i === step);
      li.classList.toggle("is-done", i < step);
      if (i !== step) li.firstElementChild.style.setProperty("--p", i < step ? 1 : 0);
    });
    if (sGhost && shownStep >= 0) {
      sGhost.classList.add("swap");
      clearTimeout(ghostTimer);
      ghostTimer = setTimeout(() => { sGhost.textContent = "0" + (step + 1); sGhost.classList.remove("swap"); }, 260);
    } else if (sGhost) sGhost.textContent = "0" + (step + 1);
    shownStep = step;
  }
  sItems[step] && sItems[step].firstElementChild.style.setProperty("--p", sub.toFixed(3));
  if (sMeter) sMeter.style.transform = `scaleX(${sp.toFixed(4)})`;
}
sItems.forEach((li, i) => {
  const b = li.firstElementChild;
  // passar o mouse antecipa o símbolo; clicar leva a rolagem até o passo
  b.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") state.hover = i; });
  b.addEventListener("pointerleave", () => { state.hover = -1; });
  b.addEventListener("focus", () => { state.hover = i; });
  b.addEventListener("blur", () => { state.hover = -1; });
  b.addEventListener("click", () => {
    state.hover = -1;
    scrollToY(geo.trackTop + (geo.trackH - geo.vh) * ((i + 0.5) / 6), 1.1);
  });
});

/* =================================================================
   ECOSSISTEMA — o painel acompanha o nó em foco na molécula
   ================================================================= */
const eco = { tag: $("#ecoTag"), title: $("#ecoTitle"), desc: $("#ecoDesc"), wrap: $("#ecoPanel") };
function onFocus(item, isCore) {
  if (!eco.wrap) return;
  eco.tag.textContent = item.tag;
  eco.title.textContent = item.title;
  eco.desc.textContent = item.desc;
  eco.wrap.style.borderColor = isCore ? "var(--orange)" : "rgba(233,78,27,.45)";
  eco.wrap.classList.remove("flip");
  void eco.wrap.offsetWidth;                 // reinicia a animação de troca
  eco.wrap.classList.add("flip");
}

/* o cursor diz o nome da esfera sob o ponteiro; fora delas, convida a girar */
const ecoViewEl = $("#ecoView");
function onHover(name) {
  if (!ecoViewEl) return;
  const txt = name ? name.toLowerCase() : "girar";
  ecoViewEl.setAttribute("data-cursor", txt);
  if (curText && cur.el.classList.contains("label") && ecoViewEl.matches(":hover")) curText.textContent = txt;
}

/* =================================================================
   MAPA — o iframe só recebe o ponteiro depois de um clique. Solto, ele
   engoliria a roda do mouse e a página pararia de rolar em cima dele.
   ================================================================= */
const mapBox = $(".cta__map");
if (mapBox) {
  mapBox.addEventListener("click", e => { if (!e.target.closest("a")) mapBox.classList.add("live"); });
  mapBox.addEventListener("pointerleave", () => mapBox.classList.remove("live"));
}

/* =================================================================
   LETREIRO — anda sozinho; a rolagem acelera, inclina e inverte
   ================================================================= */
const ticker = { row: $("#tickerRow"), x: 0, half: 0, skew: 0, dir: 1, on: true };
if (ticker.row && hasIO) {
  new IntersectionObserver(es => (ticker.on = es[0].isIntersecting), { rootMargin: "120px" }).observe(ticker.row.parentElement);
}
function updateTicker(dt, vel) {
  if (!ticker.on || !ticker.half || reduced) return;
  if (vel < -40) ticker.dir = -1; else if (vel > 40) ticker.dir = 1;
  ticker.x -= (70 + Math.min(Math.abs(vel), 4000) * 0.22) * ticker.dir * dt;
  if (ticker.x <= -ticker.half) ticker.x += ticker.half;
  if (ticker.x > 0) ticker.x -= ticker.half;
  const k = Math.max(-9, Math.min(9, vel * 0.004));
  ticker.skew += (k - ticker.skew) * (1 - Math.exp(-dt * 8));
  ticker.row.style.transform = `translate3d(${ticker.x.toFixed(1)}px,0,0) skewX(${(-ticker.skew).toFixed(2)}deg)`;
}

/* =================================================================
   O QUADRO
   ================================================================= */
const progressBar = $("#progressBar");
const cssProgress = window.CSS && CSS.supports && CSS.supports("animation-timeline: scroll()");
const pinEl = $("#spPin");
let lastNow = performance.now(), lastSy = scrollY, navAcc = 0, pinOn = false, wasScrolled = null, wasAway = false;

function tick(now) {
  requestAnimationFrame(tick);
  if (now - lastNow > timing.gap) timing.gap = Math.round(now - lastNow);   // maior travada da thread principal
  const dt = Math.min((now - lastNow) / 1000, 0.1);
  lastNow = now;
  if (dt <= 0) return;

  if (lenis) lenis.raf(now);
  const sy = lenis ? lenis.animatedScroll : scrollY;
  const dy = sy - lastSy;
  lastSy = sy;
  state.vel += (dy / dt - state.vel) * 0.35;
  state.sy = sy;

  /* --- capítulo --- */
  const mid = sy + geo.vh * 0.55;
  let ci = 0;
  for (let i = 1; i < chapters.length; i++) if (chapters[i].top <= mid) ci = i;
  state.chapter = ci;
  markChapter(ci);

  /* --- a cápsula abre conforme o hero sai de cena --- */
  state.open = smooth(0.14, 0.8, (sy - chapters[0].top) / (geo.vh * 0.9));

  /* --- manifesto e estrutura: progresso dentro do trecho preso --- */
  if (!reduced) {
    updateManifesto(clamp01((sy - geo.maniTop) / Math.max(1, geo.maniH - geo.vh)));
    const sp = clamp01((sy - geo.trackTop) / Math.max(1, geo.trackH - geo.vh));
    const step = Math.min(5, (sp * 6) | 0);
    state.step = step; state.sub = sp * 6 - step;
    updateStruct(step, Math.min(1, state.sub), sp);
  }

  /* --- palcos: posição de cada retângulo na tela, sem tocar no layout --- */
  const tv = geo.trackTop - sy;
  const stickyTop = tv >= 0 ? tv : Math.min(0, tv + geo.trackH - geo.stickyH);
  for (const k in stages) {
    const st = stages[k], r = state.stage[k];
    r.x = st.x; r.w = st.w; r.h = st.h;
    r.y = st.sticky ? stickyTop + st.off : st.top - sy;
  }

  /* --- nav: recolhe ao descer, volta ao subir --- */
  const scrolled = sy > 30;
  if (scrolled !== wasScrolled) { wasScrolled = scrolled; nav.classList.toggle("scrolled", scrolled); }
  navAcc = dy > 0 === navAcc > 0 ? navAcc + dy : dy;
  const away = sy > geo.vh * 0.7 && (navAcc > 60 || (wasAway && navAcc > -60)) && !(burger && burger.classList.contains("open"));
  if (away !== wasAway) { wasAway = away; nav.classList.toggle("away", away); }

  if (!cssProgress && progressBar) progressBar.style.transform = `scaleX(${clamp01(sy / geo.doc).toFixed(4)})`;

  updateTicker(dt, state.vel);

  if (fine && cur.seen) {
    const a = 1 - Math.exp(-dt * 14);
    cur.rx += (cur.x - cur.rx) * a; cur.ry += (cur.y - cur.ry) * a;
    const tf = `translate3d(${cur.rx.toFixed(1)}px,${cur.ry.toFixed(1)}px,0)`;
    cur.ring.style.transform = tf;
    cur.label.style.transform = tf;
  }

  /* --- mundo 3D --- */
  if (world) {
    world.frame(state);
    const p = world.pin;
    if (p.on) {
      const r = state.stage.brasil;
      pinEl.style.transform = `translate3d(${(p.x - r.x).toFixed(1)}px,${(p.y - r.y).toFixed(1)}px,0)`;
    }
    if (p.on !== pinOn) { pinOn = p.on; pinEl.classList.toggle("on", pinOn); }
  }
}

/* =================================================================
   PARTIDA
   ================================================================= */
measure();
addEventListener("resize", queueMeasure, { passive: true });
addEventListener("load", queueMeasure);
document.fonts && document.fonts.ready && document.fonts.ready.then(queueMeasure);
if ("ResizeObserver" in window) new ResizeObserver(queueMeasure).observe(document.body);
requestAnimationFrame(tick);

const canvas = $("#world");
const webgl = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch (_) { return false; } };
const flat = () => {
  // o plano B encurta a página. Com gente lendo: espera a rolagem parar e
  // mantém no lugar o texto que está mais perto do meio da tela
  if (opened && lenis && lenis.isScrolling) { setTimeout(flat, 150); return; }
  const mid = innerHeight / 2, near = !opened ? [] : $$("main :is(h1,h2,h3,p,li), .footer__row")
    .map(el => { const r = el.getBoundingClientRect(); return { el, y: r.top, d: Math.abs(r.top + r.height / 2 - mid), h: r.height }; })
    .filter(t => t.h).sort((a, b) => a.d - b.d);
  html.style.overflowAnchor = "none";
  html.classList.add("no3d");
  const ref = near.find(t => t.el.getBoundingClientRect().height);   // o que some junto com o 3D não serve de apoio
  const dy = ref ? ref.el.getBoundingClientRect().top - ref.y : 0;
  if (dy) scrollTo(0, scrollY + dy);
  setTimeout(() => (html.style.overflowAnchor = ""), 100);
  worldSettled = true;
  tryOpen();
};

// ?flat na URL força o modo sem 3D: serve para conferir o plano B
if (reduced || !canvas || !webgl() || new URLSearchParams(location.search).has("flat")) {
  flat();
} else {
  // o three vem de CDN: se ela não responder em 12 s, vale o plano B em vez de
  // deixar os palcos do 3D vazios
  const stalled = new Promise((_, no) => setTimeout(() => no(new Error("a CDN não respondeu")), 12000));
  Promise.race([import("./world.js"), stalled])
    .then(m => m.createWorld(canvas, { ecoView: ecoViewEl, onFocus, onHover }))
    .then(w => {
      world = w;
      timing.world = Math.round(performance.now());
      w.frame(state);                         // primeiro quadro ainda atrás da abertura
      html.classList.add("is3d");
      worldSettled = true;
      if (opened) w.enter(); else tryOpen();
      canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); world = null; html.classList.remove("is3d"); html.classList.add("no3d"); });
    })
    .catch(err => { console.warn("[m7] 3D indisponível:", err); flat(); });
}

/* inspeção no console: __m7.world, __m7.state, __m7.go("stats") */
window.__m7 = {
  state, geo, chapters, stages, lenis, timing,
  get world() { return world; },
  go(id) { const c = chapters.find(c => c.id === id); c && scrollTo(0, c.top + 2); },
  open: () => openSite(true)
};

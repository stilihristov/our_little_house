// Shmuland — the coin-toss pop-up: black and white, a coin thrown into the basin,
// you take the coin from its pedestal and throw it into the water yourself; mist rises and the answer comes up on a tarot card.
// Opened by clicking the basin in the house (scene/basin.js).

const RM = matchMedia("(prefers-reduced-motion:reduce)").matches;
const D = RM ? 0.2 : 1; // every duration below is multiplied by this (reduced motion: much shorter)
const SINK = 2800 * D,
  BS = 1.35,
  WL = 0.86,
  FL = 0.64,
  CR = 0.34,
  CT = 0.055,
  HOLD_Y = 1.9,
  PED_TOP = 1.14,
  VMIN = 4; // sink time, basin scale, water level, basin floor, coin size, hold height, pedestal top, least flick speed (world units/s)
const CARD_AT = 5800 * D,
  FLIP_AT = CARD_AT + 3400 * D,
  DONE_AT = FLIP_AT + 3000 * D; // after the coin lands: the card rises out of the mist, turns over, the button comes back
const INK = "#0b0b0b",
  PAPER = "#e8e8e8";

/* ---------- the tarot cards (SVG, line art) ---------- */
const f1 = (n) => n.toFixed(1);
const rays = (n, r1, r2, cx, cy) => {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      r = i % 2 ? r2 - 7 : r2;
    d += `M${f1(cx + Math.cos(a) * r1)} ${f1(cy + Math.sin(a) * r1)}L${f1(cx + Math.cos(a) * r)} ${f1(cy + Math.sin(a) * r)}`;
  }
  return d;
};
const star = (x, y, s) =>
  `<path d="M${x} ${y - s}L${x + s * 0.22} ${y - s * 0.22}L${x + s} ${y}L${x + s * 0.22} ${y + s * 0.22}L${x} ${y + s}L${x - s * 0.22} ${y + s * 0.22}L${x - s} ${y}L${x - s * 0.22} ${y - s * 0.22}Z" fill="${PAPER}"/>`;
const WAVES = `<path d="M34 226c8-6 16-6 24 0s16 6 24 0 16-6 24 0 16 6 24 0 16-6 24 0" fill="none" stroke="${PAPER}" stroke-width="1.2"/><path d="M46 238c8-5 14-5 22 0s14 5 22 0 14-5 22 0 14 5 22 0" fill="none" stroke="${PAPER}" stroke-width=".8" opacity=".7"/>`;
function card(num, title, art) {
  return `<svg viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<rect x="5" y="5" width="190" height="290" fill="${INK}" stroke="${PAPER}" stroke-width="1.8"/>
<rect x="13" y="13" width="174" height="274" fill="none" stroke="${PAPER}" stroke-width=".7"/>
<g stroke="${PAPER}" stroke-width=".8" fill="none"><path d="M13 30l17-17M187 30l-17-17M13 270l17 17M187 270l-17 17"/></g>
<text x="100" y="42" text-anchor="middle" class="tn">${num}</text>
<path d="M70 52h60" stroke="${PAPER}" stroke-width=".8"/>
${art}${WAVES}
<path d="M70 252h60" stroke="${PAPER}" stroke-width=".8"/>
<text x="100" y="272" text-anchor="middle" class="tt">${title}</text></svg>`;
}
const SUNART = `<g fill="none" stroke="${PAPER}"><circle cx="100" cy="146" r="40" stroke-width=".8" stroke-dasharray="1.5 4"/><path d="${rays(16, 32, 52, 100, 146)}" stroke-width="1.6" stroke-linecap="round"/></g><circle cx="100" cy="146" r="22" fill="${PAPER}"/>${star(46, 98, 5)}${star(156, 104, 4)}${star(150, 196, 4)}`;
const MOONART = `<mask id="mm"><rect width="200" height="300" fill="#fff"/><circle cx="117" cy="136" r="32" fill="#000"/></mask><circle cx="100" cy="148" r="40" fill="${PAPER}" mask="url(#mm)"/>${star(152, 102, 6)}${star(150, 168, 3.5)}${star(52, 112, 4)}${star(60, 186, 3)}`;
const HEADS = card("I", "HEADS", SUNART),
  TAILS = card("II", "TAILS", MOONART);
const BACK = `<svg viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
<pattern id="hx" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="11" stroke="${PAPER}" stroke-width=".7"/></pattern>
<pattern id="hy" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="11" stroke="${PAPER}" stroke-width=".7"/></pattern></defs>
<rect x="5" y="5" width="190" height="290" fill="${INK}" stroke="${PAPER}" stroke-width="1.8"/><rect x="13" y="13" width="174" height="274" fill="none" stroke="${PAPER}" stroke-width=".7"/>
<rect x="22" y="22" width="156" height="256" fill="url(#hx)" opacity=".5"/><rect x="22" y="22" width="156" height="256" fill="url(#hy)" opacity=".5"/>
<circle cx="100" cy="150" r="40" fill="${INK}" stroke="${PAPER}" stroke-width="1.2"/><circle cx="100" cy="150" r="32" fill="none" stroke="${PAPER}" stroke-width=".7"/>${star(100, 150, 24)}</svg>`;

/* ---------- the pop-up ---------- */
const root = document.createElement("div");
root.id = "toss";
root.hidden = true;
root.setAttribute("role", "dialog");
root.setAttribute("aria-modal", "true");
root.setAttribute("aria-label", "Coin toss");
root.innerHTML = `<div class="tbox"><button class="tx" type="button" aria-label="Close">×</button>
<div class="tstage"><canvas class="tcv"></canvas><div class="tfog"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="tsay" aria-live="polite"></div></div>
<div class="tvig"></div><div class="tflash"></div><div class="tbar t1"></div><div class="tbar t2"></div>
<div class="tside"><div class="tcard"><div class="tin"><div class="tb">${BACK}</div><div class="tf"></div></div></div><button class="tagain" type="button" disabled>throw again</button></div></div>`;
document.body.appendChild(root);
const $t = (s) => root.querySelector(s),
  cv = $t(".tcv"),
  say = $t(".tsay"),
  cardEl = $t(".tcard"),
  face = $t(".tf"),
  again = $t(".tagain"),
  fog = $t(".tfog"),
  box = $t(".tbox"),
  flash = $t(".tflash");
function kick(c, ms) {
  box.classList.remove(c);
  void box.offsetWidth;
  box.classList.add(c);
  setTimeout(() => box.classList.remove(c), ms);
}
function pop(c, ms) {
  flash.classList.remove(c);
  void flash.offsetWidth;
  flash.classList.add(c);
  setTimeout(() => flash.classList.remove(c), ms);
}

/* ---------- 3D: basin, pedestal and coin on their own little stage ---------- */
let R = null,
  scene3,
  cam3,
  COIN,
  HALO,
  PED,
  rings,
  drops = [],
  wisps = [],
  raf = 0,
  lastT = 0,
  mistTexture = null,
  acc = 0;
// state: idle (coin rests on the pedestal) → held (you carry it) → fly → sink → … done; return/appear/reset are the gentle in-betweens
let state = "idle",
  toss = null,
  hold = null,
  samples = [],
  ret = null,
  appearT = 0,
  zoom = 1,
  zoomT = 1,
  PEDX = 0,
  PEDZ = 0,
  hintTimer = 0,
  resetTimer = 0,
  hideTimer = 0,
  lamp = 0;
const REST = new THREE.Vector3(),
  TARGET = new THREE.Vector3(0, 0.8, 0),
  yW = WL * BS;
// what the coin looks like once it has hit the water: both faces melt into the same soft, unreadable smudge, so the card is the only place the answer is shown
function blurTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#cfcfcf";
  x.fillRect(0, 0, 256, 256);
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 124);
  g.addColorStop(0, "rgba(34,34,34,.38)");
  g.addColorStop(0.35, "rgba(34,34,34,.3)");
  g.addColorStop(0.7, "rgba(34,34,34,.38)");
  g.addColorStop(1, "rgba(34,34,34,.12)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
const caps = [];
let BLURRED = null;
function smudge(on) {
  if (!BLURRED) BLURRED = blurTex();
  caps.forEach((c) => {
    c.m.map = on ? BLURRED : c.map;
  });
}
function coinTex(kind) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#cfcfcf";
  x.fillRect(0, 0, 256, 256);
  x.strokeStyle = "#2a2a2a";
  x.lineWidth = 8;
  x.beginPath();
  x.arc(128, 128, 114, 0, 6.2832);
  x.stroke();
  x.lineWidth = 2.5;
  x.beginPath();
  x.arc(128, 128, 100, 0, 6.2832);
  x.stroke();
  x.fillStyle = x.strokeStyle = "#222";
  if (kind === "sun") {
    x.beginPath();
    x.arc(128, 128, 34, 0, 6.2832);
    x.fill();
    x.lineWidth = 8;
    x.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.2832;
      x.beginPath();
      x.moveTo(128 + Math.cos(a) * 50, 128 + Math.sin(a) * 50);
      x.lineTo(128 + Math.cos(a) * (i % 2 ? 66 : 76), 128 + Math.sin(a) * (i % 2 ? 66 : 76));
      x.stroke();
    }
  } else {
    x.beginPath();
    x.arc(128, 128, 64, 0, 6.2832);
    x.fill();
    x.fillStyle = "#cfcfcf";
    x.beginPath();
    x.arc(154, 112, 54, 0, 6.2832);
    x.fill();
  }
  return new THREE.CanvasTexture(c);
}
function mistTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d"),
    g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,.9)");
  g.addColorStop(0.5, "rgba(255,255,255,.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function build() {
  if (R) return;
  R = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  scene3 = new THREE.Scene();
  scene3.background = new THREE.Color(0x0b0b0b);
  cam3 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  scene3.add(new THREE.HemisphereLight(0xcfcfcf, 0x303030, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  key.position.set(-4, 7, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  key.shadow.bias = -0.0006;
  scene3.add(key);
  const glow = new THREE.PointLight(0xffffff, 0.9, 9, 1.6);
  glow.position.set(0, 3.2, 0);
  scene3.add(glow);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(9, 56).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 1 }),
  );
  ground.position.y = -0.002;
  ground.receiveShadow = true;
  scene3.add(ground);
  mistTexture = mistTex();
  const B = new THREE.Group();
  B.scale.setScalar(BS);
  scene3.add(B);
  const mat = (c) =>
    new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.9,
      flatShading: true,
      side: THREE.DoubleSide,
    });
  const part = (g, m, y, grp = B) => {
    const o = new THREE.Mesh(g, m);
    o.position.y = y;
    o.castShadow = o.receiveShadow = true;
    grp.add(o);
  };
  part(new THREE.CylinderGeometry(0.72, 0.78, 0.1, 36), mat(0xcfcfcf), 0.05);
  part(new THREE.CylinderGeometry(0.3, 0.46, 0.46, 24), mat(0xbdbdbd), 0.33);
  part(
    new THREE.LatheGeometry(
      [
        [0, 0.5],
        [0.46, 0.5],
        [0.8, 0.62],
        [0.96, 0.88],
        [1, 1],
        [0.9, 1],
        [0.84, 0.96],
        [0.78, 0.84],
        [0.5, 0.66],
        [0, 0.64],
      ].map((p) => new THREE.Vector2(p[0], p[1])),
      40,
    ),
    mat(0xe4e4e4),
    0,
  );
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.79, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x3a4650,
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  water.position.y = WL;
  B.add(water);
  rings = [0, 1, 2].map(() => {
    const m = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const o = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56).rotateX(-Math.PI / 2), m);
    o.visible = false;
    o.position.y = WL + 0.004;
    B.add(o);
    return { o, m, t0: -1e9 };
  });
  // the pedestal the coin rests on (placed beside the basin in fit())
  PED = new THREE.Group();
  scene3.add(PED);
  part(new THREE.CylinderGeometry(0.62, 0.7, 0.14, 32), mat(0xc4c4c4), 0.07, PED);
  part(new THREE.CylinderGeometry(0.3, 0.4, 0.9, 24), mat(0xb3b3b3), 0.59, PED);
  part(new THREE.CylinderGeometry(0.52, 0.46, 0.1, 32), mat(0xd6d6d6), 1.09, PED);
  COIN = new THREE.Group();
  COIN.add(
    Object.assign(
      new THREE.Mesh(
        new THREE.CylinderGeometry(CR, CR, CT, 48, 1, true),
        new THREE.MeshStandardMaterial({
          color: 0xb5b5b5,
          roughness: 0.4,
          metalness: 0.2,
          side: THREE.DoubleSide,
        }),
      ),
      { castShadow: true },
    ),
  );
  const cap = (k, rx, y) => {
    const mat = new THREE.MeshStandardMaterial({ map: coinTex(k), roughness: 0.5, metalness: 0.1 });
    caps.push({ m: mat, map: mat.map });
    const m = new THREE.Mesh(new THREE.CircleGeometry(CR, 48), mat);
    m.rotation.x = rx;
    m.position.y = y;
    m.castShadow = true;
    COIN.add(m);
  };
  cap("sun", -Math.PI / 2, CT / 2 + 0.0008);
  cap("moon", Math.PI / 2, -CT / 2 - 0.0008); // sun = heads on top, moon = tails underneath
  COIN.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 8, 6),
      new THREE.MeshBasicMaterial({ visible: false }),
    ),
  ); // generous grab area
  scene3.add(COIN);
  HALO = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mistTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  HALO.scale.set(1.8, 1.8, 1);
  scene3.add(HALO);
}
function fit() {
  if (!R) return;
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (!w || !h) return;
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.setSize(w, h, false);
  const a = w / h,
    r = Math.SQRT1_2;
  if (a >= 1.1) {
    PEDX = r * 3.9;
    PEDZ = -r * 3.9;
  } else {
    PEDX = r * 4.2;
    PEDZ = r * 4.2;
  } // pedestal to the right of the basin; below it on tall screens
  PED.position.set(PEDX, 0, PEDZ);
  REST.set(PEDX, PED_TOP + CT / 2 + 0.004, PEDZ);
  TARGET.set(PEDX / 2, 0.8, PEDZ / 2);
  camAim();
}
function camAim() {
  if (!R) return;
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (!w || !h) return;
  const a = w / h,
    hh = Math.max(4.1, 3.6 / a) * zoom,
    hw = hh * a;
  Object.assign(cam3, { left: -hw, right: hw, top: hh, bottom: -hh });
  cam3.updateProjectionMatrix();
  const EL = 0.6155,
    AZ = Math.PI / 4;
  cam3.position.set(
    TARGET.x + 40 * Math.cos(EL) * Math.sin(AZ),
    TARGET.y + 40 * Math.sin(EL),
    TARGET.z + 40 * Math.cos(EL) * Math.cos(AZ),
  );
  cam3.lookAt(TARGET);
}

/* ---------- hints ---------- */
function hint(t) {
  say.textContent = t;
  say.classList.add("on");
}
function unhint() {
  say.classList.remove("on");
}

/* ---------- taking and throwing the coin ---------- */
const ndc = new THREE.Vector2(),
  rc = new THREE.Raycaster(),
  hp = new THREE.Plane(new THREE.Vector3(0, 1, 0), -HOLD_Y),
  hv = new THREE.Vector3();
function setRay(e) {
  const b = cv.getBoundingClientRect();
  ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
  rc.setFromCamera(ndc, cam3);
}
function overCoin(e) {
  setRay(e);
  return COIN.visible && rc.intersectObject(COIN, true).length > 0;
}
function planePt(e) {
  setRay(e);
  return rc.ray.intersectPlane(hp, hv) ? hv : null;
}
function clampPt(p) {
  return { x: Math.max(-7, Math.min(7, p.x)), z: Math.max(-7, Math.min(7, p.z)) };
}
cv.addEventListener("pointerdown", (e) => {
  if (state !== "idle" || !R || !overCoin(e)) return;
  e.preventDefault();
  state = "held";
  clearTimeout(hintTimer);
  cv.setPointerCapture(e.pointerId);
  cv.style.cursor = "grabbing";
  const p = clampPt(planePt(e) || { x: REST.x, z: REST.z });
  hold = { target: new THREE.Vector3(p.x, HOLD_Y, p.z) };
  samples = [{ t: performance.now(), x: p.x, z: p.z }];
  hint("now throw it into the water");
});
cv.addEventListener("pointermove", (e) => {
  if (!R) return;
  if (state === "held" && hold) {
    const n = performance.now();
    // the browser may merge several moves into one event: read each of them, with its own timestamp, so a quick flick is measured properly
    for (const ce of (e.getCoalescedEvents ? e.getCoalescedEvents() : []).concat([e])) {
      const q = planePt(ce);
      if (!q) continue;
      const p = clampPt(q);
      hold.target.set(p.x, HOLD_Y, p.z);
      samples.push({ t: ce === e ? n : Math.min(n, ce.timeStamp), x: p.x, z: p.z });
    }
    while (samples.length && n - samples[0].t > 300) samples.shift();
  } else if (state === "idle") cv.style.cursor = overCoin(e) ? "grab" : "default";
});
function vel() {
  const n = performance.now(),
    s = samples.filter((p) => n - p.t < 200);
  if (s.length < 2) return { x: 0, z: 0, s: 0 };
  const a = s[0],
    b = s[s.length - 1],
    dt = Math.max(0.016, (b.t - a.t) / 1000),
    x = (b.x - a.x) / dt,
    z = (b.z - a.z) / dt;
  return { x, z, s: Math.hypot(x, z) };
}
function release() {
  if (state !== "held") return;
  const v = vel();
  hold = null;
  cv.style.cursor = "default";
  if (v.s < VMIN) {
    state = "return";
    ret = { t0: performance.now(), from: COIN.position.clone() };
    hint("a firmer flick");
    hintTimer = setTimeout(unhint, 2600);
    return;
  }
  launch(v);
}
cv.addEventListener("pointerup", release);
cv.addEventListener("pointercancel", release);
// The throw decides nothing: heads or tails is drawn here, at random, when the coin leaves your hand; the throw only shapes the flight.
function launch(v) {
  const heads = (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 0,
    k = 4 + Math.floor(Math.random() * 4);
  const T = RM ? 500 : Math.max(3200, Math.min(4600, 4600 - v.s * 80)),
    lx = (Math.random() - 0.5) * 0.5,
    lz = (Math.random() - 0.5) * 0.5;
  toss = {
    t0: performance.now(),
    T,
    heads,
    n: RM ? (heads ? 0 : 1) : 2 * k + (heads ? 0 : 1),
    yaw0: COIN.rotation.y,
    yaw: COIN.rotation.y + (Math.random() - 0.5) * 0.9,
    lx,
    lz,
    x0: COIN.position.x,
    z0: COIN.position.z,
    y0: COIN.position.y,
    sp: 0,
    mist: 0,
    shown: 0,
    flipped: 0,
    done: 0,
    sw: Math.random() < 0.5 ? 1 : -1,
  };
  state = "fly";
  unhint();
  clearTimeout(hintTimer);
}

function pose(e) {
  const T = toss,
    yL = yW + CT / 2;
  let x, y, z, ax, wz, yaw;
  if (e < T.T) {
    const u0 = e / T.T,
      u = u0 + (0.62 * Math.sin(2 * Math.PI * u0)) / (2 * Math.PI);
    x = T.x0 + (T.lx - T.x0) * u;
    z = T.z0 + (T.lz - T.z0) * u;
    y = T.y0 + (yL - T.y0) * u + 15 * u * (1 - u);
    ax = T.n * Math.PI * u;
    wz = 0.22 * T.sw * Math.sin(u * 9) * (1 - u);
    yaw = T.yaw0 + (T.yaw - T.yaw0) * u;
  } else {
    const v = Math.min(1, (e - T.T) / SINK),
      s = 1 - Math.pow(1 - v, 2.2),
      f = Math.pow(1 - v, 1.5),
      yF = FL * BS + CT / 2 + 0.003;
    x = T.lx + 0.06 * T.sw * Math.sin(v * 5) * f;
    z = T.lz + 0.06 * Math.cos(v * 4) * f;
    y = yL + (yF - yL) * s;
    ax = T.n * Math.PI + 0.45 * Math.sin(v * 7) * f;
    wz = 0.5 * T.sw * Math.sin(v * 9 + 0.5) * f;
    yaw = T.yaw;
  }
  COIN.position.set(x, y, z);
  COIN.rotation.set(ax, yaw, wz);
}
const dropGeo = new THREE.SphereGeometry(0.03, 6, 4),
  dropMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
function splash(t) {
  toss.sp = 1;
  rings.forEach((r, i) => {
    r.t0 = t + i * 320;
    r.o.position.x = toss.lx / BS;
    r.o.position.z = toss.lz / BS;
  });
  for (let i = 0; i < (RM ? 16 : 44); i++) {
    const m = new THREE.Mesh(dropGeo, dropMat),
      a = Math.random() * 6.2832,
      s = 0.2 + Math.random() * 0.35;
    m.position.set(toss.lx, yW, toss.lz);
    m.userData = { vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 1.6 + Math.random() * 1.8 };
    scene3.add(m);
    drops.push(m);
  }
}
// mist rising out of the water
function wisp() {
  if (wisps.length > 110) return;
  const m = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: mistTexture,
      color: 0xdcdcdc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  m.position.set((Math.random() - 0.5) * 1.5, yW + 0.05, (Math.random() - 0.5) * 1.5);
  m.userData = {
    life: 0,
    max: 3.4 + Math.random() * 2.4,
    vy: 0.28 + Math.random() * 0.3,
    vx: (Math.random() - 0.5) * 0.25,
    vz: (Math.random() - 0.5) * 0.25,
    s0: 0.9 + Math.random() * 0.6,
    s1: 2.8 + Math.random() * 2.2,
    peak: 0.22 + Math.random() * 0.2,
  };
  scene3.add(m);
  wisps.push(m);
}

function frame(t) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000));
  lastT = t;
  const now = performance.now(),
    k10 = 1 - Math.exp(-dt * 10);
  zoom += (zoomT - zoom) * (1 - Math.exp(-dt * (RM ? 8 : 0.5)));
  camAim();
  if (!RM && state === "fly" && toss) {
    const e = performance.now() - toss.t0,
      u = e / toss.T;
    if (u > 0.55) zoomT = 1 - 0.1 * Math.min(1, (u - 0.55) / 0.45);
    else zoomT = 1;
  }
  let haloT = 0;
  if (state === "idle") {
    COIN.position.set(REST.x, REST.y + Math.sin(t * 0.0017) * 0.012, REST.z);
    COIN.rotation.set(0, COIN.rotation.y + dt * 0.15, 0);
    haloT = 0.28 + 0.14 * Math.sin(t * 0.003);
  } else if (state === "held" && hold) {
    COIN.position.lerp(hold.target, k10);
    COIN.rotation.set(Math.sin(t * 0.004) * 0.07, COIN.rotation.y, Math.cos(t * 0.0033) * 0.07);
    haloT = 0.45;
  } else if (state === "return") {
    const k = Math.min(1, (now - ret.t0) / (1100 * D)),
      e = 1 - Math.pow(1 - k, 3);
    COIN.position.lerpVectors(ret.from, REST, e);
    COIN.position.y += Math.sin(k * Math.PI) * 0.25;
    COIN.rotation.x *= 0.9;
    COIN.rotation.z *= 0.9;
    if (k >= 1) state = "idle";
  } else if (state === "appear") {
    const k = Math.min(1, (now - appearT) / (1400 * D));
    COIN.position.copy(REST);
    COIN.rotation.set(0, COIN.rotation.y + dt * 0.15, 0);
    COIN.scale.setScalar(0.01 + k * 0.99);
    haloT = 0.4 * k;
    if (k >= 1) {
      COIN.scale.setScalar(1);
      state = "idle";
      hintTimer = setTimeout(
        () => {
          if (state === "idle") hint("take the coin");
        },
        RM ? 100 : 900,
      );
    }
  } else if (toss) {
    const e = now - toss.t0;
    pose(e);
    if (!toss.smudged && e >= toss.T * 0.93) {
      toss.smudged = 1;
      smudge(true);
    }
    if (e >= toss.T && !toss.sp) {
      splash(t);
      state = "sink";
      if (!RM) {
        pop("hit", 900);
        kick("shake", 900);
        zoomT = 0.86;
        setTimeout(() => {
          if (toss) zoomT = 1;
        }, 1600);
      }
    }
    if (e >= toss.T + SINK) COIN.visible = false;
    if (e >= toss.T + 700 * D && !toss.mist) {
      toss.mist = 1;
      fog.classList.add("on");
      box.classList.add("dark");
    }
    if (toss.mist && e < toss.T + 4600 * D) {
      acc += dt * (RM ? 60 : 34);
      while (acc >= 1) {
        acc--;
        wisp();
      }
    }
    if (e >= toss.T + CARD_AT && !toss.shown) {
      toss.shown = 1;
      face.innerHTML = toss.heads ? HEADS : TAILS;
      cardEl.classList.add("show");
      if (!RM) kick("rumble", 2400);
    } // the card rises face down out of the mist…
    if (e >= toss.T + FLIP_AT && !toss.flipped) {
      toss.flipped = 1;
      cardEl.classList.add("flip");
      fog.classList.add("thin");
      box.classList.remove("dark");
      box.classList.add("lit");
      zoomT = 0.9;
      if (!RM) {
        setTimeout(() => {
          pop("reveal", 2600);
          kick("shake", 900);
        }, 900);
      }
    } // …and turns over; the mist thins to a haze
    if (e >= toss.T + DONE_AT && !toss.done) {
      toss.done = 1;
      state = "done";
      again.disabled = false;
    }
  }
  HALO.material.opacity += (haloT - HALO.material.opacity) * k10;
  HALO.position.copy(COIN.position);
  rings.forEach((r) => {
    const k = (t - r.t0) / 3200;
    if (k >= 0 && k <= 1) {
      const s = 0.08 + 0.72 * k;
      r.o.visible = true;
      r.o.scale.set(s, 1, s);
      r.m.opacity = 0.7 * Math.pow(1 - k, 1.6);
    } else r.o.visible = false;
  });
  for (let i = drops.length - 1; i >= 0; i--) {
    const m = drops[i],
      u = m.userData;
    u.vy -= 8 * dt;
    m.position.x += u.vx * dt;
    m.position.z += u.vz * dt;
    m.position.y += u.vy * dt;
    if (m.position.y < yW && u.vy < 0) {
      scene3.remove(m);
      drops.splice(i, 1);
    }
  }
  for (let i = wisps.length - 1; i >= 0; i--) {
    const m = wisps[i],
      u = m.userData;
    u.life += dt;
    const k = u.life / u.max;
    if (k >= 1) {
      scene3.remove(m);
      m.material.dispose();
      wisps.splice(i, 1);
      continue;
    }
    m.position.x += u.vx * dt;
    m.position.y += u.vy * dt;
    m.position.z += u.vz * dt;
    const s = u.s0 + (u.s1 - u.s0) * k;
    m.scale.set(s, s, 1);
    m.material.opacity = u.peak * Math.sin(k * Math.PI);
  }
  R.render(scene3, cam3);
}

/* ---------- open / close / again ---------- */
function resetRound() {
  again.disabled = true;
  state = "reset";
  clearTimeout(resetTimer);
  cardEl.classList.remove("show", "flip");
  fog.classList.remove("on", "thin");
  box.classList.remove("dark", "lit");
  zoomT = 1;
  unhint();
  resetTimer = setTimeout(
    () => {
      if (root.hidden) return;
      toss = null;
      hold = null;
      COIN.visible = true;
      smudge(false);
      COIN.rotation.set(0, 0, 0);
      COIN.scale.setScalar(0.01);
      COIN.position.copy(REST);
      appearT = performance.now();
      state = "appear";
    },
    RM ? 100 : 2800,
  );
}
export function openToss() {
  if (!root.hidden) return;
  build();
  clearTimeout(hideTimer);
  clearTimeout(resetTimer);
  clearTimeout(hintTimer);
  root.hidden = false;
  root.setAttribute("aria-hidden", "false");
  document.body.classList.add("tossing");
  state = "idle";
  toss = null;
  hold = null;
  COIN.visible = true;
  smudge(false);
  COIN.scale.setScalar(1);
  COIN.rotation.set(0, 0, 0);
  wisps.forEach((m) => {
    scene3.remove(m);
    m.material.dispose();
  });
  wisps = [];
  cardEl.classList.remove("show", "flip");
  fog.classList.remove("on", "thin");
  box.classList.remove("dark", "lit");
  again.disabled = true;
  unhint();
  cv.style.cursor = "default";
  zoom = RM ? 1 : 1.14;
  zoomT = 1;
  setTimeout(() => {
    root.classList.add("on");
    fit();
  }, 30);
  cancelAnimationFrame(raf);
  lastT = performance.now();
  raf = requestAnimationFrame(frame);
  hintTimer = setTimeout(
    () => {
      if (state === "idle") hint("take the coin");
    },
    RM ? 100 : 2600,
  );
  root.tabIndex = -1;
  root.focus({ preventScroll: true });
} // focus the dialog itself, so Space / Enter can throw the coin
function close() {
  if (root.hidden) return;
  root.classList.remove("on");
  document.body.classList.remove("tossing");
  root.setAttribute("aria-hidden", "true");
  clearTimeout(hintTimer);
  clearTimeout(resetTimer);
  hold = null;
  hideTimer = setTimeout(
    () => {
      if (!root.classList.contains("on")) {
        root.hidden = true;
        cancelAnimationFrame(raf);
      }
    },
    RM ? 0 : 1100,
  );
}
$t(".tx").onclick = close;
again.onclick = resetRound;
root.addEventListener("pointerdown", (e) => {
  if (e.target === root) close();
});
addEventListener("keydown", (e) => {
  if (root.hidden || !root.classList.contains("on")) return;
  if (e.key === "Escape") {
    close();
    e.preventDefault();
  } else if (
    (e.key === " " || e.key === "Enter") &&
    !(e.target.closest && e.target.closest("button"))
  ) {
    // keyboard alternative to grabbing: a gentle automatic throw
    if (state === "idle") {
      COIN.position.copy(REST);
      launch({ s: 8 });
    } else if (state === "done") resetRound();
    e.preventDefault();
  }
});
addEventListener("resize", () => {
  if (!root.hidden) fit();
});

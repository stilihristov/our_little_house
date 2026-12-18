import { createBasin } from "./basin.js";
import { createDog } from "./dog.js";
import { createFurniture } from "./furniture.js";
import { ROOMS as roomDefinitions } from "../rooms.js";

export function createHouse({ openRoom, closeRoom, swipeSeen, unlocked, activeRoom }) {
  const ROOMS = roomDefinitions.map((room) => ({ ...room }));
  const $ = (selector) => document.querySelector(selector);
  function hash(s) {
    let h = 2166136261;
    for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return (h >>> 0) / 4294967295;
  }

  /* ---------- 3D ---------- */
  const canvas = $("#scene");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const BG = 0x141210;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = null;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const hemi = new THREE.HemisphereLight(0x9fa8c8, 0x2a2018, 0.16);
  scene.add(hemi);
  // the mouse is a lamp: warm light that follows the cursor over the house
  const lamp = new THREE.PointLight(0xffffff, 0, 6.5, 1.6);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.002;
  lamp.position.set(0, 2, 0);
  scene.add(lamp);
  // far reach of the same lamp: the basin stands outside the house, so this faint twin (same spot, long range, own shadow) makes its shadow fan out from the bulb like the house's
  const lampFar = new THREE.PointLight(0xffffff, 0, 17, 3);
  lampFar.castShadow = true;
  lampFar.shadow.mapSize.set(512, 512);
  lampFar.shadow.bias = -0.003;
  lampFar.shadow.camera.far = 17;
  scene.add(lampFar);
  const lampT = new THREE.Vector3(0, 2, 0);
  let lampOn = 0;
  // dangling pendant: anchor follows the mouse high up, bulb swings below on a cord
  const anchor = new THREE.Vector3(0, 3.4, 0),
    bulbP = new THREE.Vector3(0, 2.2, 0),
    bulbV = new THREE.Vector3();
  const CORD = 1.25,
    HOOK = new THREE.Vector3(0, 16, 0);
  // cord from the ceiling hook down to the hand that grabs it
  const upper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 1, 5),
    new THREE.MeshBasicMaterial({ color: 0x2a2622 }),
  );
  scene.add(upper);
  const grip = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x111111 }),
  );
  scene.add(grip);
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 1, 5),
    new THREE.MeshBasicMaterial({ color: 0x2a2622 }),
  );
  scene.add(cord);
  const pendant = new THREE.Group();
  scene.add(pendant);
  const shade = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.2, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x2b2724, roughness: 0.6, side: THREE.DoubleSide }),
  );
  shade.position.y = 0.06;
  pendant.add(shade);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
  );
  bulb.position.y = -0.03;
  pendant.add(bulb);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: (() => {
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const x = c.getContext("2d");
        const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, "rgba(255,200,130,.9)");
        gr.addColorStop(1, "rgba(255,160,80,0)");
        x.fillStyle = gr;
        x.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
      })(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.scale.set(0.9, 0.9, 1);
  halo.position.y = -0.03;
  pendant.add(halo);
  const sun = new THREE.DirectionalLight(0xc8d0ff, 0.1);
  sun.position.set(-7, 11, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  scene.add(sun);

  const mats = {};
  function M(c) {
    return (
      mats[c] ||
      (mats[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, flatShading: true }))
    );
  }
  const PL = 0xefebe3,
    PL2 = 0xdcd5c8,
    PL3 = 0xc8c0b1,
    INK = 0x1d1c1a,
    WOOD = 0xa98a63;
  function box(w, h, d, c, x, y, z, p = scene, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    p.add(m);
    return m;
  }

  // ground + plinth
  const g = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), M(0xd9d3c6));
  g.rotation.x = -Math.PI / 2;
  g.position.y = -0.4;
  g.receiveShadow = true;
  scene.add(g);
  box(8.8, 0.4, 8.8, PL2, 0, -0.2, 0);

  // rooms as stepped terraces
  const picks = [];
  const STEP = 0.22;
  ROOMS.forEach((r) => {
    const y = r.lvl * STEP;
    const grp = new THREE.Group();
    grp.position.set(r.x * 2, y, r.z * 2);
    scene.add(grp);
    r.group = grp;
    r.y = y;
    const fl = box(3.96, 0.16 + y, 3.96, PL, 0, -y / 2, 0, grp);
    fl.userData.room = r;
    picks.push(fl);
    // accent inlay
    box(1.1, 0.02, 0.18, r.acc, -1.2 + hash(r.id) * 0.6, 0.09, 1.6 - hash(r.id + "i") * 0.4, grp);
    r.glow = new THREE.PointLight(0xffb870, 0, 6, 1.8);
    r.glow.position.set(0, 1.5, 0);
    r.glow.castShadow = true;
    r.glow.shadow.mapSize.set(512, 512);
    grp.add(r.glow);
  });

  // grotto walls: overlapping tilted planes along back and left
  const wallStart = scene.children.length;
  for (let i = 0; i < 7; i++) {
    const h = 1.6 + hash("b" + i) * 1.8,
      w = 1 + hash("bw" + i) * 1.4;
    box(
      w,
      h,
      0.12,
      i % 3 ? PL : PL2,
      -3.6 + i * 1.2,
      h / 2,
      -4.1 + hash("bz" + i) * 0.2,
      scene,
      0,
      (hash("br" + i) - 0.5) * 0.35,
      (hash("bt" + i) - 0.5) * 0.25,
    );
  }
  for (let i = 0; i < 6; i++) {
    const h = 1.2 + hash("l" + i) * 1.6,
      w = 1 + hash("lw" + i) * 1.4;
    box(
      0.12,
      h,
      w,
      i % 2 ? PL : PL2,
      -4.1 + hash("lz" + i) * 0.2,
      h / 2,
      3.6 - i * 1.35,
      scene,
      (hash("lt" + i) - 0.5) * 0.25,
      (hash("lr" + i) - 0.5) * 0.3,
      0,
    );
  }
  // a few colour panels slotted into the walls, Merz-style
  box(0.7, 1.1, 0.04, 0xb5452f, -1.6, 1.4, -3.95, scene, 0, 0.08, -0.06);
  box(0.9, 0.5, 0.04, 0x2f4fa8, 1.9, 2.1, -3.95, scene, 0, -0.1, 0.04);
  box(0.04, 0.8, 0.6, 0xc9952f, -3.95, 1.1, -0.8, scene);
  box(0.4, 0.4, 0.04, INK, 0.4, 2.6, -3.9, scene, 0, 0, 0.3);
  // low dividers between rooms: offset slabs, not full walls
  box(3.2, 0.7, 0.1, PL3, -1.9, 0.35, 0, scene, 0, 0.04, 0);
  box(1.6, 1.1, 0.1, PL, 2.6, 0.55 + STEP, -0.05);
  box(0.1, 0.9, 2.6, PL3, 0, 0.45, 2.3);
  box(0.1, 1.4, 1.8, PL, 0.05, 0.7 + STEP * 2, -2.6);
  // cantilevered roof fragments
  box(3.4, 0.08, 1.6, PL, -2.4, 2.9, -3.1, scene, 0.05, 0.1, 0);
  box(1.8, 0.08, 2.6, PL2, -3.2, 2.4, 1.4, scene, 0, -0.08, 0.06);
  // the same grotto along the front and right, so whichever sides end up behind always have walls standing
  for (let i = 0; i < 7; i++) {
    const h = 1.6 + hash("f" + i) * 1.8,
      w = 1 + hash("fw" + i) * 1.4;
    box(
      w,
      h,
      0.12,
      i % 3 ? PL2 : PL,
      3.6 - i * 1.2,
      h / 2,
      4.1 - hash("fz" + i) * 0.2,
      scene,
      0,
      (hash("fr" + i) - 0.5) * 0.35,
      (hash("ft" + i) - 0.5) * 0.25,
    );
  }
  for (let i = 0; i < 6; i++) {
    const h = 1.2 + hash("r" + i) * 1.6,
      w = 1 + hash("rw" + i) * 1.4;
    box(
      0.12,
      h,
      w,
      i % 2 ? PL2 : PL,
      4.1 - hash("rz" + i) * 0.2,
      h / 2,
      -3.6 + i * 1.35,
      scene,
      (hash("rt" + i) - 0.5) * 0.25,
      (hash("rr" + i) - 0.5) * 0.3,
      0,
    );
  }
  box(0.8, 0.9, 0.04, 0x2f4fa8, 1.2, 1.3, 3.95, scene, 0, -0.06, 0.05);
  box(0.5, 0.5, 0.04, INK, -2.2, 2.3, 3.9, scene, 0, 0.1, -0.2);
  box(0.04, 1, 0.5, 0xb5452f, 3.95, 1.5, 1.4, scene);
  box(0.04, 0.6, 0.9, 0xc9952f, 3.95, 2, -2.2, scene, 0.06, 0, 0);
  box(3, 0.08, 1.4, PL, 2.4, 2.8, 3.1, scene, -0.05, -0.1, 0);
  box(1.6, 0.08, 2.4, PL2, 3.2, 2.5, -1.6, scene, 0, 0.08, -0.06);
  // outer walls and roofs sink away when they turn to face the camera (dollhouse cutaway) and rise again behind; low dividers stay
  const walls = scene.children
    .slice(wallStart)
    .filter((m) => m.isMesh && Math.hypot(m.position.x, m.position.z) > 3.2);
  const nearCam = (u, th) => u.nx * Math.sin(th) + u.nz * Math.cos(th) > 0.35;
  walls.forEach((m, i) => {
    const l = Math.hypot(m.position.x, m.position.z),
      u = m.userData;
    Object.assign(u, {
      nx: m.position.x / l,
      nz: m.position.z / l,
      y0: m.position.y,
      thin: m.geometry.parameters.height < 0.1,
      rate: 0.04 + hash("wr" + i) * 0.06,
    });
    u.s = nearCam(u, Math.PI / 4) ? 0.04 : 1;
    if (u.thin) {
      m.scale.setScalar(u.s);
      m.visible = u.s > 0.06;
    } else {
      m.scale.y = u.s;
      m.position.y = u.y0 * u.s;
    }
  });

  function roomAt(x, z) {
    return ROOMS.find((r) => Math.sign(x || 1) === r.x && Math.sign(z || 1) === r.z);
  }
  const { pieces, column, paperTo, paperTick, tvStatic } = createFurniture({
    scene,
    rooms: ROOMS,
    box,
    M,
    PL,
    PL2,
    PL3,
    INK,
    WOOD,
  });
  const colSegs = [];
  for (let i = 0; i < 22; i++) {
    const s = 1 - i * 0.028,
      h = 0.18 + hash("ch" + i) * 0.22;
    const c = i % 5 === 3 ? [0xb5452f, 0x2f4fa8, 0xc9952f, INK][i % 4] : i % 2 ? PL : PL2;
    const m = new THREE.Mesh(
      i % 3 === 1
        ? new THREE.CylinderGeometry(0.42 * s, 0.42 * s, h, 3)
        : new THREE.BoxGeometry(0.7 * s, h, 0.7 * s),
      M(c),
    );
    m.rotation.y = hash("cr" + i) * Math.PI;
    m.position.x = (hash("cx" + i) - 0.5) * 0.18;
    m.position.z = (hash("cz" + i) - 0.5) * 0.18;
    m.castShadow = m.receiveShadow = true;
    m.userData.h = h;
    m.scale.setScalar(0.001);
    column.add(m);
    colSegs.push(m);
  }
  let colVisible = 0;
  // room spires: grow with ticked-off items in that room
  const spireSpots = {
    movies: [1.5, -1.5],
    food: [1.5, 0.9],
    dates: [1.4, 1.4],
    trips: [-1.5, 1.4],
  };
  ROOMS.forEach((r) => {
    const sp = new THREE.Group();
    const s = spireSpots[r.id];
    sp.position.set(s[0], 0.08, s[1]);
    r.group.add(sp);
    r.spire = sp;
    r.spireN = -1;
  });
  function buildSpire(r, n) {
    if (n === r.spireN) return;
    const old = r.spireN < 0 ? 0 : r.spireN;
    r.spireN = n;
    while (r.spire.children.length > n) {
      const block = r.spire.children[n];
      r.spire.remove(block);
      block.geometry.dispose();
    }
    let y = r.spire.children.reduce((a, m) => a + m.userData.h, 0);
    for (let i = r.spire.children.length; i < Math.min(n, 24); i++) {
      const h = 0.12 + hash(r.id + i) * 0.1,
        w = 0.32 - i * 0.008;
      const c = i % 4 === 2 ? r.acc : i % 2 ? PL : PL3;
      const m = box(
        w,
        h,
        w,
        c,
        (hash(r.id + "x" + i) - 0.5) * 0.06,
        y + h / 2,
        (hash(r.id + "z" + i) - 0.5) * 0.06,
        r.spire,
        0,
        hash(r.id + "r" + i) * 1.6,
        0,
      );
      m.userData.h = h;
      if (i >= old) {
        m.scale.setScalar(0.001);
        m.userData.grow = 1;
      }
      y += h;
    }
  }

  // shards in the garden: one per ticked-off item anywhere
  const shardG = new THREE.Group();
  ROOMS[3].group.add(shardG);
  const SC = [0xb5452f, 0x2f4fa8, 0xc9952f, 0x1d1c1a, 0xefebe3];
  let shardKey = "";
  function growShards(done) {
    const key = done.map((i) => i.id).join();
    if (key === shardKey) return;
    const had = new Set(shardG.children.map((c) => c.userData.id));
    shardKey = key;
    for (const shard of [...shardG.children]) {
      shardG.remove(shard);
      shard.geometry.dispose();
    }
    done.slice(0, 60).forEach((i) => {
      let x = -1.7 + hash(i.id) * 3.4,
        z = -1.7 + hash(i.id + "z") * 3.4;
      if (Math.hypot(x - 0.5, z + 0.5) < 0.7) {
        x = x < 0.5 ? x - 0.7 : x + 0.7;
      }
      const t = new THREE.Mesh(
        new THREE.TetrahedronGeometry(0.08 + hash(i.id + "s") * 0.1),
        M(SC[Math.floor(hash(i.id + "c") * SC.length)]),
      );
      t.position.set(x, 0.12, z);
      t.rotation.set(hash(i.id + "a") * 3, hash(i.id + "b") * 3, 0);
      t.castShadow = true;
      t.userData.id = i.id;
      if (!had.has(i.id)) {
        t.scale.setScalar(0.001);
        t.userData.grow = 1;
      }
      shardG.add(t);
    });
  }

  /* ---------- turning + felt gravity ----------
   The camera orbits, but things react as if the house itself turned under them: angular acceleration pushes them
   sideways, speed flings them outward, and a damped spring pulls them home (used by the dog). */
  let W = 0,
    AL = 0;

  function sway(u, x, z) {
    u.ox ??= 0;
    u.oz ??= 0;
    u.vx ??= 0;
    u.vz ??= 0;
    const m = u.mass || 1;
    const fx = (AL * z * 0.3 + W * W * x * 0.18) * m,
      fz = (-AL * x * 0.3 + W * W * z * 0.18) * m;
    u.vx += fx - u.ox * 0.05 - u.vx * 0.11;
    u.vz += fz - u.oz * 0.05 - u.vz * 0.11;
    u.ox = Math.max(-0.3, Math.min(0.3, u.ox + u.vx));
    u.oz = Math.max(-0.3, Math.min(0.3, u.oz + u.vz));
  }

  function updateGrowth(items, started) {
    const days = started ? Math.max(0, (Date.now() - started) / 864e5) : 0;
    colVisible = Math.min(colSegs.length, 3 + Math.floor(Math.sqrt(days) * 2.2));
    ROOMS.forEach((r) => buildSpire(r, items.filter((i) => i.room === r.id && i.done).length));
    const done = items.filter((i) => i.done).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    growShards(done);
  }

  let azV = 0,
    prevW = 0;
  let az = Math.PI / 4,
    azT = az,
    dist = 14,
    target = new THREE.Vector3(0, 0.4, 0),
    tTarget = target.clone(),
    tDist = dist;
  function place() {
    const EL = 0.6155,
      c = Math.cos(EL),
      s = Math.sin(EL); // true isometric elevation (35.26°); az turns with E / Q
    camera.position.set(
      target.x + 60 * c * Math.sin(az),
      target.y + 60 * s,
      target.z + 60 * c * Math.cos(az),
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const a = innerWidth / innerHeight,
      hh = (dist * 0.36) / (a < 0.8 ? a * 1.1 : 1),
      hw = hh * a;
    vS += ((innerWidth < 700 && (activeRoom() || anim) ? 0.34 : 0) - vS) * 0.08;
    Object.assign(camera, {
      left: -hw,
      right: hw,
      top: hh * (1 - 2 * vS),
      bottom: -hh * (1 + 2 * vS),
    });
    camera.updateProjectionMatrix();
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  function resize() {
    const w = innerWidth,
      h = innerHeight;
    renderer.setSize(w, h, false);
    tDist = activeRoom() ? roomDist() : basin.layout();
  }

  // E / Q turn the axonometric view by 90°
  addEventListener("keydown", (e) => {
    if (
      !unlocked() ||
      document.body.classList.contains("tossing") ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      (e.target.closest && e.target.closest("#panel.open"))
    )
      return;
    const k = e.key.toLowerCase();
    if (!activeRoom() && !anim && /^[1-4]$/.test(k)) enterRoom(ROOMS[Number(k) - 1]);
    else if (k === "e") azT += Math.PI / 2;
    else if (k === "q") azT -= Math.PI / 2;
  });
  const roomDist = () => (innerWidth < 700 ? 9.5 : 7.5); // a little further back on a phone, where the sheet covers most of the screen
  let vS = 0; // how far the view is shifted up (fraction of the screen height) so the open room shows above the phone sheet
  let drag = null,
    sw = null,
    moved = 0,
    anim = null;
  const ray = new THREE.Raycaster(),
    v2 = new THREE.Vector2(),
    plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    hit = new THREE.Vector3();
  // The lamp is the cursor: everything that is hovered or clicked is whatever lies under the bulb on screen (LP),
  // wherever it has swung to. Only while a room panel is open (bulb hidden) does the real mouse take over.
  const dividers = scene.children
    .slice(wallStart)
    .filter((mesh) => mesh.isMesh && !walls.includes(mesh));
  const dog = createDog({
    scene,
    camera,
    obstacles: [...pieces, ...dividers],
    roomAt,
    aim,
    ray,
    sway,
  });
  const basin = createBasin({
    scene,
    sun,
    canvas,
    aim,
    ray,
    M,
    PL,
    PL2,
    PL3,
    visible: () => !activeRoom() && !anim,
    unlocked,
  });
  addEventListener("resize", resize);
  resize();
  dist = tDist;
  const mouse = { x: innerWidth / 2, y: innerHeight / 2 },
    LP = { x: innerWidth / 2, y: innerHeight / 2 };
  let inside = false;
  function aim(e) {
    const real = e && e.clientX != null && (activeRoom() || e.pointerType === "touch");
    const p = real ? { x: e.clientX, y: e.clientY } : activeRoom() ? mouse : LP;
    aimXY(p.x, p.y);
  }
  function aimXY(X, Y) {
    v2.set((X / innerWidth) * 2 - 1, (-Y / innerHeight) * 2 + 1);
    const o = new THREE.Vector3(v2.x, v2.y, -1).unproject(camera),
      f = new THREE.Vector3(v2.x, v2.y, 1).unproject(camera);
    ray.ray.origin.copy(o);
    ray.ray.direction.copy(f.sub(o).normalize());
    ray.near = 0;
    ray.far = Infinity;
    ray.camera = camera;
  }
  function pick(e) {
    aim(e);
    const h = ray.intersectObjects(picks)[0];
    return h && h.object.userData.room;
  }
  function roomUnder(e) {
    aim(e);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    if (Math.abs(hit.x) > 4 || Math.abs(hit.z) > 4) return null;
    return roomAt(hit.x, hit.z);
  }
  // fireflies / warm embers released when a room is opened
  const EMB = [];
  const emberGeo = new THREE.SphereGeometry(0.035, 6, 4);
  function release(r) {
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(
        emberGeo,
        new THREE.MeshBasicMaterial({
          color: i % 3 ? 0xffcf8a : 0xff9a52,
          transparent: true,
          opacity: 0,
          fog: false,
        }),
      );
      m.position.set(
        r.x * 2 + (Math.random() - 0.5) * 3,
        r.y + 0.1 + Math.random() * 0.3,
        r.z * 2 + (Math.random() - 0.5) * 3,
      );
      m.userData = {
        v: 0.004 + Math.random() * 0.008,
        ph: Math.random() * 6.28,
        life: 0,
        max: 120 + Math.random() * 120,
        d: Math.random() * 18,
      };
      scene.add(m);
      EMB.push(m);
    }
  }
  canvas.addEventListener("pointerdown", (e) => {
    moved = 0;
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY };
    sw = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (e.pointerType === "touch") hover(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      moved += Math.abs(dx) + Math.abs(dy);
      drag = { x: e.clientX, y: e.clientY };
    }
    hover(e);
  });
  canvas.addEventListener("pointerleave", () => {
    inside = false;
  });
  canvas.addEventListener("pointerup", (e) => {
    // a quick sideways swipe turns the house by 90° (like E / Q): swipe left = E, swipe right = Q
    if (
      sw &&
      !activeRoom() &&
      !anim &&
      unlocked() &&
      !document.body.classList.contains("tossing")
    ) {
      const dx = e.clientX - sw.x,
        dy = e.clientY - sw.y;
      if (
        Math.abs(dx) > 56 &&
        Math.abs(dx) > Math.abs(dy) * 1.4 &&
        performance.now() - sw.t < 900
      ) {
        azT += dx < 0 ? Math.PI / 2 : -Math.PI / 2;
        drag = sw = null;
        swipeSeen();
        return;
      }
    }
    sw = null;
    if (moved < 6 && basin.click(e)) {
      drag = null;
      return;
    }
    if (moved < 6 && !anim) {
      if (dog.poke(e)) {
        drag = null;
        return;
      }
      const r = roomUnder(e) || pick(e);
      if (r && r.id !== activeRoom()) enterRoom(r);
      else if (!r && activeRoom()) closeRoom();
    }
    drag = null;
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      tDist = Math.min(24, Math.max(5, tDist + e.deltaY * 0.01));
    },
    { passive: true },
  );
  let hov = null;
  function hover(e) {
    inside = true;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    aimXY(mouse.x, mouse.y);
    plane.constant = -(3.4 - CORD);
    if (ray.ray.intersectPlane(plane, hit)) {
      anchor.set(hit.x, 3.4, hit.z);
    }
    plane.constant = 0; // hinge above the point where the bulb would hang at rest
    canvas.style.cursor = activeRoom() ? "default" : "none";
  }
  // every frame, after the bulb has swung: where is the bulb on screen, and what is under it?
  const veilEl = $("#veil"),
    vLast = { x: -9, y: -9 };
  function track() {
    const v = bulbP.clone().project(camera);
    LP.x = (v.x * 0.5 + 0.5) * innerWidth;
    LP.y = (-v.y * 0.5 + 0.5) * innerHeight;
    const r = activeRoom() ? null : roomUnder();
    hov = r;
    lampOn = inside ? (r ? 1 : 0.35) : 0;
    basin.hover();
    canvas.style.cursor = activeRoom() ? "default" : "none";
    // the warm glow over the screen only needs repainting when the bulb has actually moved (it's a full-screen gradient)
    if (Math.abs(LP.x - vLast.x) + Math.abs(LP.y - vLast.y) > 1.5) {
      vLast.x = LP.x;
      vLast.y = LP.y;
      veilEl.style.setProperty("--vx", (LP.x / innerWidth) * 100 + "%");
      veilEl.style.setProperty("--vy", (LP.y / innerHeight) * 100 + "%");
    }
  }
  function enterRoom(r) {
    if (activeRoom()) closeRoom();
    anim = { r, t: 0 };
    release(r);
    $("#veil").classList.add("on");
    tTarget.set(r.x * 2, r.y + 0.3, r.z * 2);
    tDist = roomDist();
    setTimeout(() => {
      if (unlocked()) openRoom(r.id);
      anim = null;
    }, 1100);
  }

  function loop(t) {
    azV += (azT - az) * 0.014;
    azV *= 0.84;
    az += azV;
    AL = azV - prevW;
    W = prevW = azV;
    target.lerp(tTarget, anim ? 0.045 : 0.08);
    dist += (tDist - dist) * (anim ? 0.04 : 0.08);
    place();
    {
      walls.forEach((m) => {
        const u = m.userData;
        u.s += ((nearCam(u, az) ? 0.04 : 1) - u.s) * u.rate;
        if (u.thin) {
          m.scale.setScalar(Math.max(u.s, 0.001));
          m.visible = u.s > 0.06;
        } else {
          m.scale.y = u.s;
          m.position.y = u.y0 * u.s;
        }
      });
    }
    {
      const rest = anchor.clone();
      rest.y -= CORD;
      bulbV.addScaledVector(rest.sub(bulbP), 0.035);
      bulbV.multiplyScalar(0.9);
      bulbP.add(bulbV);
      const d = bulbP.clone().sub(anchor).setLength(CORD);
      bulbP.copy(anchor).add(d);
      cord.position.copy(anchor).add(bulbP).multiplyScalar(0.5);
      cord.scale.y = CORD;
      cord.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        anchor.clone().sub(bulbP).normalize(),
      );
      {
        const top = HOOK.clone();
        top.x = anchor.x * 0.25;
        top.z = anchor.z * 0.25;
        const L = top.distanceTo(anchor);
        upper.position.copy(top).add(anchor).multiplyScalar(0.5);
        upper.scale.y = L;
        upper.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          top.sub(anchor).normalize(),
        );
        grip.position.copy(anchor);
        upper.visible = grip.visible = !activeRoom();
      }
      pendant.position.copy(bulbP);
      pendant.quaternion.copy(cord.quaternion);
      lampT.copy(bulbP);
      lampT.y -= 0.1;
      const vis = activeRoom() ? 0 : 1;
      pendant.visible = cord.visible = vis > 0;
      halo.material.opacity = 0.4 + lampOn * 0.6;
    }
    track();
    lamp.position.copy(lampT);
    lamp.intensity += ((activeRoom() ? 0 : lampOn * 2.2) - lamp.intensity) * 0.12;
    lampFar.position.copy(lamp.position);
    lampFar.intensity = lamp.intensity * 0.3;
    ROOMS.forEach((r) => {
      const on = activeRoom() === r.id,
        a = anim && anim.r === r,
        h = hov === r && !activeRoom();
      const tgt = a
        ? 2.6 + Math.sin(t * 0.02) * 0.15
        : on
          ? 1.9 + Math.sin(t * 0.003) * 0.12
          : h
            ? 1.1
            : 0;
      r.glow.intensity += (tgt - r.glow.intensity) * (a ? 0.06 : 0.1);
      r.spire.children.forEach((m) => {
        if (m.userData.grow) {
          const s = m.scale.x + (1 - m.scale.x) * 0.08;
          m.scale.setScalar(s);
          if (s > 0.99) m.userData.grow = 0;
        }
      });
    });
    hemi.intensity += ((activeRoom() || anim ? 0.26 : 0.16) - hemi.intensity) * 0.04;
    for (let i = EMB.length - 1; i >= 0; i--) {
      const m = EMB[i],
        u = m.userData;
      if (u.d > 0) {
        u.d--;
        continue;
      }
      u.life++;
      m.position.y += u.v;
      m.position.x += Math.sin(t * 0.002 + u.ph) * 0.004;
      m.position.z += Math.cos(t * 0.0017 + u.ph) * 0.004;
      const k = u.life / u.max;
      m.material.opacity = Math.min(1, k * 5) * (1 - k);
      if (u.life > u.max) {
        scene.remove(m);
        m.material.dispose();
        EMB.splice(i, 1);
      }
    }
    let y = 0;
    colSegs.forEach((m, i) => {
      const tg = i < colVisible ? 1 : 0.001;
      const s = m.scale.x + (tg - m.scale.x) * (0.03 + i * 0.002);
      m.scale.setScalar(s);
      m.position.y = y + (m.userData.h * s) / 2;
      y += m.userData.h * s;
    });
    column.rotation.y = Math.sin(t * 0.0002) * 0.05;
    shardG.children.forEach((c) => {
      if (c.userData.grow) {
        const s = c.scale.x + (1 - c.scale.x) * 0.06;
        c.scale.setScalar(s);
        if (s > 0.99) c.userData.grow = 0;
      }
    });
    dog(t, az, unlocked());
    tvStatic(t);
    paperTick();
    basin.update();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return {
    updateGrowth,
    paperTo,
    resetView() {
      $("#veil").classList.remove("on");
      tTarget.set(0, 0.4, 0);
      resize();
    },
  };
}

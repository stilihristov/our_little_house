export function createFurniture({ scene, rooms, box, M, PL, PL2, PL3, INK, WOOD }) {
  const pieces = [];
  function piece(name, roomId, x, z, build) {
    const room = rooms.find((room) => room.id === roomId);
    const group = new THREE.Group();
    group.name = name;
    group.position.set(room.x * 2 + x, room.y, room.z * 2 + z);
    build(group);
    scene.add(group);
    pieces.push(group);
  }
  function mesh(geo, c, x, y, z, p, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, M(c));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    p.add(m);
    return m;
  }
  // living room
  // the TV is always on: a little patch of static that glows in the dark and catches the eye
  const TVW = 64,
    TVH = 40,
    tvC = document.createElement("canvas");
  tvC.width = TVW;
  tvC.height = TVH;
  const tvX = tvC.getContext("2d"),
    tvI = tvX.createImageData(TVW, TVH),
    tvT = new THREE.CanvasTexture(tvC);
  tvT.magFilter = tvT.minFilter = THREE.NearestFilter;
  tvT.generateMipmaps = false;
  let tvLast = 0,
    tvBand = 0;
  function tvScreen(p) {
    const dark = new THREE.MeshBasicMaterial({ color: 0x050505 }),
      face = new THREE.MeshBasicMaterial({ map: tvT, color: 0xd8d8d8 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 0.03), [
      dark,
      dark,
      dark,
      dark,
      face,
      dark,
    ]);
    m.position.set(0.05, 0.82, 0.06);
    m.rotation.set(-0.08, 0.12, 0);
    p.add(m);
  }
  function tvStatic(t) {
    if (t - tvLast < 85) return;
    tvLast = t;
    tvBand = (tvBand + 1.1) % (TVH + 14);
    const d = tvI.data;
    for (let y = 0; y < TVH; y++) {
      const band = Math.max(0, 1 - Math.abs(y - tvBand + 7) / 6),
        flick = 0.92 + 0.08 * Math.random();
      for (let x = 0; x < TVW; x++) {
        const i = (y * TVW + x) * 4,
          v = Math.min(255, (Math.random() * 215 + 25) * flick + band * 50);
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
    }
    tvX.putImageData(tvI, 0, 0);
    tvT.needsUpdate = true;
  }
  piece("screen", "movies", 0, -1.5, (p) => {
    box(1.9, 1.1, 0.06, INK, 0, 0.8, 0, p, -0.08, 0.12, 0);
    tvScreen(p);
  });
  piece("bench", "movies", -0.1, 0.9, (p) => box(2.2, 0.28, 0.6, PL3, 0, 0.22, 0, p, 0, -0.06, 0));
  piece("cube", "movies", 1.3, 0.6, (p) => box(0.6, 0.6, 0.6, PL2, 0, 0.38, 0, p, 0, 0.3, 0));
  // Map room
  piece("counter", "food", -0.6, -1.4, (p) => {
    box(2.4, 0.12, 0.8, PL3, 0.4, 0.75, 0, p);
    box(0.6, 0.7, 0.6, PL2, -0.5, 0.35, 0, p);
  });
  piece("cylinder", "food", 1.3, -1.2, (p) =>
    mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.4, 24), 0xc9952f, 0, 0.7, 0, p),
  );
  // an unfolded paper street map on the map room's table; it scrolls along with the real map in the panel (map.js calls paperTo)
  const paperTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = "#d6d3cb";
    x.fillRect(0, 0, 256, 256);
    x.fillStyle = "#b9b6ad";
    [
      [20, 20, 46, 30],
      [90, 12, 40, 40],
      [150, 24, 52, 26],
      [30, 150, 44, 44],
      [100, 170, 38, 30],
      [170, 150, 60, 40],
      [210, 70, 30, 50],
      [8, 90, 34, 36],
    ].forEach((b) => x.fillRect(...b)); // built-up blocks
    x.strokeStyle = "#2a2a2a";
    x.lineCap = "round";
    const L = (a, b, w) => {
      x.lineWidth = w;
      for (const dx of [-256, 0, 256])
        for (const dy of [-256, 0, 256]) {
          x.beginPath();
          x.moveTo(a[0] + dx, a[1] + dy);
          x.lineTo(b[0] + dx, b[1] + dy);
          x.stroke();
        }
    };
    [
      [0, 70],
      [0, 140],
      [0, 214],
    ].forEach((p, k) => L(p, [256, p[1] + (k - 1) * 6], k === 1 ? 3.2 : 1.6));
    [
      [60, 0],
      [128, 0],
      [200, 0],
    ].forEach((p, k) => L(p, [p[0] + (k - 1) * 8, 256], k === 1 ? 3.2 : 1.6));
    L([0, 0], [256, 256], 2.4);
    L([40, 0], [120, 40], 1.2);
    L([160, 256], [230, 200], 1.2);
    L([20, 180], [70, 214], 1.2);
    x.strokeStyle = "#8f8c84";
    x.lineWidth = 14;
    x.beginPath();
    for (let i = 0; i <= 256; i += 4) {
      const y = 118 + 30 * Math.sin((i / 256) * 6.2832);
      i ? x.lineTo(i, y) : x.moveTo(i, y);
    }
    x.stroke(); // river
    x.strokeStyle = "#2a2a2a";
    x.lineWidth = 1;
    x.beginPath();
    for (let i = 0; i <= 256; i += 4) {
      const y = 111 + 30 * Math.sin((i / 256) * 6.2832);
      i ? x.lineTo(i, y) : x.moveTo(i, y);
    }
    x.stroke();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1.6, 1.2);
    return t;
  })();
  let paperT = { x: 0, y: 0 },
    paperC = { x: 0, y: 0 };
  const paperTo = (px, py, kick) => {
    paperT.x = px;
    paperT.y = py;
    if (kick) {
      paperC.x = px + 0.9;
      paperC.y = py - 0.55;
    }
  }; // kick: the paper slides in when the room opens
  function paperTick() {
    const k = 0.07;
    paperC.x += (paperT.x - paperC.x) * k;
    paperC.y += (paperT.y - paperC.y) * k;
    paperTex.offset.set(paperC.x, paperC.y);
  }
  function tablePaper(p) {
    const g = new THREE.Group();
    g.position.set(0, 0.595, 0);
    g.rotation.y = 0.62;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 0.8).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: paperTex, roughness: 0.95 }),
    );
    m.receiveShadow = true;
    g.add(m);
    const crease = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }); // the fold lines of an unfolded map
    [
      [0.006, 0.8, 0, 0],
      [0.006, 0.8, 0.35, 0],
      [1.05, 0.006, 0, 0.0],
      [1.05, 0.006, 0, -0.27],
    ].forEach(([w, d, x, z]) => {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), crease);
      c.position.set(x, 0.002, z);
      g.add(c);
    });
    p.add(g);
  }
  piece("table", "food", -0.2, 0.5, (p) => {
    box(1.2, 0.08, 1.2, WOOD, 0, 0.55, 0, p, 0, 0.4, 0);
    box(0.12, 0.5, 0.12, INK, 0, 0.27, 0, p);
    tablePaper(p);
  });
  // bedroom
  piece("stair", "dates", -0.6, 0.1, (p) => {
    for (let i = 0; i < 5; i++)
      box(0.9, 0.18 * (i + 1), 0.4, i % 2 ? PL : PL2, 0, 0.09 * (i + 1), 0.8 - i * 0.4, p);
  });
  piece("sphere", "dates", 0.9, 0.1, (p) =>
    mesh(new THREE.SphereGeometry(0.38, 20, 14), 0xb5452f, 0, 0.46, 0, p),
  );
  piece("bed", "dates", 0.5, -1.1, (p) => box(1.4, 0.3, 1.8, PL, 0, 0.15, 0, p, 0, -0.2, 0));
  // garden: the growing Merz column
  const column = new THREE.Group();
  piece("column", "trips", 0.5, -0.5, (p) => p.add(column));

  return { pieces, column, paperTo, paperTick, tvStatic };
}

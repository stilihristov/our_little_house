import { openToss } from "../toss.js";

export function createBasin({ scene, sun, canvas, aim, ray, M, PL, PL2, PL3, visible, unlocked }) {
  const GY = -0.4,
    BS = 0.9,
    WL = 0.86; // ground height, basin scale, water level

  /* ---- basin: foot, pedestal, lathe-turned bowl, translucent water ---- */
  const BAS = new THREE.Group(),
    pick = [];
  BAS.scale.setScalar(BS);
  scene.add(BAS);
  const stone = new THREE.MeshStandardMaterial({
    color: PL,
    roughness: 0.92,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  function part(geo, mat, y) {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = m.receiveShadow = true;
    BAS.add(m);
    pick.push(m);
  }
  part(new THREE.CylinderGeometry(0.72, 0.78, 0.1, 28), M(PL2), 0.05);
  part(new THREE.CylinderGeometry(0.3, 0.46, 0.46, 18), M(PL3), 0.33);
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
      28,
    ),
    stone,
    0,
  );
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.79, 40).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x2c3a48,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );
  water.position.y = WL;
  water.receiveShadow = true;
  BAS.add(water);
  pick.push(water);
  const BL = new THREE.PointLight(0xffb870, 0, 5.5, 1.8);
  scene.add(BL); // warm glow over the basin when hovered
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
  sun.shadow.camera.updateProjectionMatrix(); // the basin sits outside the house, keep it inside the shadow map

  // invisible, generous click target around the whole basin (bowl, pedestal and a margin)
  const hitArea = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 1.3, 1.7, 20),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitArea.position.y = 0.8;
  BAS.add(hitArea);
  pick.push(hitArea);

  let hovB = false,
    HW = 8,
    MODE = "side";
  // the basin stands at a fixed spot in the world: the place that is left of the house (below it on tall screens) in the opening view.
  // It does not follow the camera, so turning the house with E / Q carries it around the house.
  const A0 = Math.PI / 4;
  function placeBasin() {
    const rx = Math.cos(A0),
      rz = -Math.sin(A0),
      fx = Math.sin(A0),
      fz = Math.cos(A0);
    let x, z;
    if (MODE === "side") {
      const L = Math.min(HW - 1.3, 10);
      x = -L * rx;
      z = -L * rz;
    } else {
      const L = Math.min(HW - 1.3, 4.8),
        M = 5.1 / 0.577;
      x = -L * rx + M * fx;
      z = -L * rz + M * fz;
    }
    BAS.position.set(x, GY, z);
    BL.position.set(x, GY + 2.4, z);
  }
  function coinTick() {
    const vis = visible();
    BAS.visible = vis;
    BL.intensity += ((vis ? (hovB ? 1.3 : 0.7) : 0) - BL.intensity) * 0.1;
    if (vis) placeBasin();
  }

  /* ---- picking + layout ---- */
  function basinHit(e) {
    if (!visible() || !unlocked() || !BAS.visible || document.body.classList.contains("tossing"))
      return false;
    aim(e);
    return ray.intersectObjects(pick, false).length > 0;
  }
  // Wide screens: basin at the far left, house fills the middle. Tall screens: basin under the house. Zooms out as needed so nothing falls off-screen.
  function layout() {
    const w = innerWidth,
      a = w / innerHeight,
      base = w < 600 ? 15 : 14,
      unit = 0.36 / (a < 0.8 ? a * 1.1 : 1);
    let d;
    if (a >= 1.2) {
      d = Math.min(20, Math.max(base, 8.7 / (unit * a)));
      MODE = "side";
    } else {
      d = Math.min(20, Math.max(base, 6.5 / (unit * a), 6.2 / unit));
      MODE = "bottom";
    }
    d *= 1.2; // the opening view sits 20% further back
    HW = unit * d * a;
    return d;
  }

  canvas.addEventListener("pointerleave", () => {
    hovB = false;
  });
  return {
    layout,
    update: coinTick,
    hover() {
      hovB = basinHit();
    },
    click(event) {
      if (!basinHit(event) && (event.pointerType === "touch" || !hovB)) return false;
      openToss();
      return true;
    },
  };
}

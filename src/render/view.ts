// Draws the game. Reads state, never changes it.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { DT } from "../data/tuning.ts";
import { HOLD, MISSIONS } from "../data/missions.ts";
import { beaconAt, board, current } from "../sim/missions.ts";
import { eyePosition } from "../sim/flight.ts";
import type { EnemyKind, Game, GameEvent, V3 } from "../types.ts";
import { SUN, buildGround, buildReflections, buildSky, buildSpire, buildTowers, haze, shared } from "./city.ts";
import { CYAN, DANGER, EMBER, SMOKE, WHITE, buildMotes, buildParticles, buildPool, buildRings, buildTrail } from "./effects.ts";
import { hollow } from "./models.ts";
import { buildPlaces } from "./places.ts";
import { buildSuit } from "./suit.ts";

export interface Frame {
  yaw: number;
  pitch: number;
  alpha: number; // how far between two simulation steps
  dt: number; // real seconds since the last frame
  cinematic: boolean;
  frozen: boolean;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const KINDS = Object.keys(hollow) as EnemyKind[];
const CAPS: Record<EnemyKind, number> = { mite: 40, interceptor: 24, lancer: 24, siege: 10, warden: 1, pylon: 3 };

export function createView(canvas: HTMLCanvasElement, city: Game["city"], fixedQuality?: number) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, 1, 0.3, 3800);
  scene.add(new THREE.HemisphereLight(0x7d78cf, 0x241a30, 1.35));
  const sun = new THREE.DirectionalLight(0xff8a4c, 2.6);
  sun.position.copy(SUN).setY(0.34);
  const rim = new THREE.DirectionalLight(0x6fa8ff, 0.8);
  rim.position.set(0.6, 0.5, 0.7);
  scene.add(sun, rim, buildSky(), buildGround(), buildTowers(city));
  const spire = buildSpire();
  const suit = buildSuit(buildReflections(renderer));
  const places = buildPlaces(city);
  scene.add(places.group, spire.group, suit.root, ...suit.flames);

  const drones = {} as Record<EnemyKind, { body: ReturnType<typeof buildPool>; glow: ReturnType<typeof buildPool> }>;
  const hull = haze(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x1a1020 }));
  const light = new THREE.MeshBasicMaterial({ vertexColors: true });
  for (const kind of KINDS) {
    drones[kind] = { body: buildPool(hollow[kind]!.body(), CAPS[kind], hull), glow: buildPool(hollow[kind]!.glow(), CAPS[kind], light) };
    scene.add(drones[kind].body.mesh, drones[kind].glow.mesh);
  }
  const bolts = buildPool(new THREE.BoxGeometry(0.11, 0.11, 8), 160);
  const orbs = buildPool(new THREE.IcosahedronGeometry(0.8, 1), 260);
  const missiles = buildPool(new THREE.ConeGeometry(0.22, 1.3, 5).rotateX(-Math.PI / 2), 40, new THREE.MeshBasicMaterial());
  const cells = buildPool(new THREE.OctahedronGeometry(0.55), 240);
  const portals = buildPool(new THREE.TorusGeometry(1, 0.05, 4, 32), 100);
  const lines = buildPool(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), 90);
  const beam = buildPool(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), 4);
  const columns = buildPool(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), 12);
  const hoops = buildPool(new THREE.TorusGeometry(1, 0.055, 6, 48), 40);
  const shield = buildPool(new THREE.IcosahedronGeometry(1, 1), 1, new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const pools = [bolts, orbs, missiles, cells, portals, lines, beam, shield, columns, hoops];
  scene.add(...pools.map((p) => p.mesh));
  const particles = buildParticles();
  const rings = buildRings();
  const trails = [buildTrail(), buildTrail()];
  const motes = buildMotes();
  scene.add(particles.mesh, rings.mesh, motes.mesh, ...trails.map((t) => t.mesh));

  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.5, 0.9);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // 0 is glow at full sharpness, 1 drops the glow, 2 and 3 lower the resolution.
  let quality = fixedQuality ?? 0;
  let slow = 0;
  let width = 1;
  let height = 1;
  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const ratio = Math.min(devicePixelRatio, quality >= 3 ? 0.75 : quality >= 2 ? 1.1 : 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    camera.aspect = width / height;
    particles.material.uniforms.uScale!.value = (height * ratio) / 1.35;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const eye = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const colour = new THREE.Color();
  const zero = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  let reach = 9;
  let shake = 0;
  let wide = 0;
  let time = 0;
  let spireHurt = 0;
  let lastSpire = 1;
  let smokeClock = 0;

  /** Turns simulation events into light. */
  function react(events: GameEvent[], moving: V3 = zero) {
    for (const e of events) {
      if (e.type === "say") continue;
      const p = e.pos;
      switch (e.type) {
        case "bolt":
          particles.add(suit.palm(e.size > 0 ? 1 : -1), moving, CYAN, 1.3, 0.06, 0);
          break;
        case "hit":
          particles.burst(p, 4, 16, CYAN, 0.7, 0.25);
          break;
        case "armour":
          particles.burst(p, 4, 22, EMBER, 0.45, 0.3);
          break;
        case "shield":
          particles.burst(p, 3, 14, DANGER, 0.7, 0.3);
          break;
        case "kill": {
          const big = e.size;
          particles.burst(p, 14 + big * 5, 14 + big * 5, EMBER, 0.8 + big * 0.14, 0.9);
          particles.burst(p, 8 + big * 2, 8 + big * 3, DANGER, 1 + big * 0.2, 0.6);
          particles.burst(p, 3, 2, WHITE, 5 + big * 2.2, 0.16);
          rings.add(p, 4 + big * 3.4, 0.45, EMBER);
          if (e.kind === "siege" || e.kind === "warden" || e.kind === "pylon") {
            rings.add(p, big * 7, 0.9, DANGER);
            shake = Math.max(shake, Math.min(1, 160 / (40 + pos.distanceTo(new THREE.Vector3(p.x, p.y, p.z)))) * 0.6);
          }
          if (e.kind === "warden") for (let i = 0; i < 6; i++) rings.add({ x: p.x, y: p.y + (i - 3) * 6, z: p.z }, 60 + i * 26, 1.6 + i * 0.35, i % 2 ? EMBER : WHITE, true);
          break;
        }
        case "boom":
          particles.burst(p, 12, 20, EMBER, 0.9, 0.5);
          particles.burst(p, 2, 1, WHITE, 5, 0.12);
          rings.add(p, 8, 0.35, CYAN);
          break;
        case "crash":
          particles.burst(p, 2 + e.size * 6, 8 + e.size * 8, EMBER, 0.45, 0.4);
          break;
        case "dash":
          rings.add(p, 5, 0.35, CYAN);
          particles.burst(p, 16, 12, CYAN, 0.6, 0.4);
          break;
        case "hurt":
          shake = Math.max(shake, 0.35 + e.size * 0.02);
          particles.burst(pos, 14, 14, DANGER, 0.7, 0.5);
          break;
        case "evade":
          rings.add(pos, 2.4, 0.22, CYAN);
          break;
        case "portal":
          rings.add(p, 16, 0.8, DANGER);
          break;
        case "charge":
          rings.add(p, 7, 0.3, DANGER);
          break;
        case "orb":
          particles.burst(p, 6, 9, DANGER, 1.1, 0.25);
          break;
        case "pylons":
          for (let i = 0; i < 3; i++) rings.add(p, 24 + i * 14, 0.7 + i * 0.25, e.size > 1 ? CYAN : DANGER);
          shake = Math.max(shake, 0.4);
          break;
        case "overheat":
          particles.burst(p, 18, 7, EMBER, 0.6, 0.7);
          break;
        case "lose":
          particles.burst(p, 90, 40, EMBER, 2, 1.8);
          for (let i = 0; i < 4; i++) rings.add(p, 20 + i * 22, 1 + i * 0.3, i % 2 ? DANGER : EMBER);
          shake = 1;
          break;
        case "ignite":
          suit.burst("ignite", 0.24);
          rings.add(p, 6, 0.3, CYAN);
          shake = Math.max(shake, 0.28);
          break;
        case "roll":
        case "flip":
        case "rise":
          rings.add(p, 4.5, 0.3, CYAN);
          break;
        case "comet":
          rings.add(p, 8, 0.35, CYAN);
          shake = Math.max(shake, 0.25);
          break;
        case "strike":
          particles.burst(p, 26, 38, EMBER, 1.1, 0.5);
          particles.burst(p, 3, 1, WHITE, 7, 0.14);
          rings.add(p, 10 + e.size * 2, 0.4, WHITE);
          rings.add(p, 18 + e.size * 2, 0.55, EMBER);
          shake = Math.max(shake, 0.75);
          break;
        case "deflect":
          particles.burst(p, 8, 20, CYAN, 0.8, 0.3);
          rings.add(p, 3, 0.2, WHITE);
          break;
        case "perfect":
          rings.add(p, 9, 0.4, CYAN);
          break;
        case "ring":
          for (let i = 0; i < 2; i++) rings.add(p, 24 + i * 14, 0.5 + i * 0.2, EMBER);
          particles.burst(p, 30, 26, EMBER, 1, 0.7);
          break;
        case "slam":
          suit.burst("land", 0.3);
          rings.add(p, 26, 0.6, CYAN, true);
          rings.add(p, 15, 0.4, WHITE, true);
          particles.burst(p, 36, 24, SMOKE, 3, 0.9);
          shake = Math.max(shake, 0.7);
          break;
        case "bump":
          particles.burst(p, 10 + e.size * 0.25, 10 + e.size * 0.25, EMBER, 0.5, 0.45);
          rings.add(p, 5 + e.size * 0.08, 0.3, WHITE);
          shake = Math.max(shake, Math.min(0.85, 0.25 + e.size / 120));
          break;
        case "win":
          for (let i = 0; i < 5; i++) rings.add({ x: 0, y: 30 + i * 40, z: 0 }, 160, 1.6 + i * 0.3, CYAN, true);
          break;
      }
    }
  }

  function draw(g: Game, f: Frame) {
    const dt = f.frozen ? 0 : f.dt;
    time += dt;
    const back = (1 - f.alpha) * DT;
    const at = (o: THREE.Object3D, p: V3, v?: V3) => o.position.set(p.x - (v?.x ?? 0) * back, p.y - (v?.y ?? 0) * back, p.z - (v?.z ?? 0) * back);
    const s = g.suit;
    pos.set(s.prev.x, s.prev.y, s.prev.z).lerp(look.set(s.pos.x, s.pos.y, s.pos.z), f.alpha);

    // Camera.
    const boosting = s.mode === "boost" ? 1 : 0;
    wide += ((calm.matches ? 0 : boosting + (s.dashTime > 0 ? 0.8 : s.move?.kind === "comet" ? 1.3 : 0)) - wide) * (1 - Math.exp(-5 * f.dt));
    if (f.cinematic) {
      const a = time * 0.09 + 0.6;
      const d = 7.5 + Math.sin(time * 0.17) * 2.2;
      const want = { x: pos.x + Math.cos(a) * d, y: pos.y + 1.4 + Math.sin(time * 0.23) * 2, z: pos.z + Math.sin(a) * d };
      eye.set(want.x, Math.max(3, want.y), want.z);
      camera.position.copy(eye);
      // Keep the suit clear of the words: to the right on wide screens, above them on tall ones.
      const shift = camera.aspect > 1 ? d * 0.42 : 0;
      camera.lookAt(pos.x - Math.sin(a) * shift, pos.y + (camera.aspect > 1 ? 0.4 : -1.8), pos.z + Math.cos(a) * shift);
    } else {
      const want = eyePosition(g, pos, f.yaw, f.pitch);
      const pivot = look.set(pos.x, pos.y + 2.7, pos.z);
      eye.set(want.x, want.y, want.z);
      const room = eye.distanceTo(pivot);
      // Come in at once when a wall is behind, ease back out after.
      reach = room < reach ? room : reach + (room - reach) * (1 - Math.exp(-4 * f.dt));
      eye.sub(pivot).setLength(Math.max(0.01, reach)).add(pivot);
      camera.position.copy(eye);
      camera.rotation.set(f.pitch, f.yaw, 0, "YXZ");
      shake = Math.max(0, shake - f.dt * 1.7);
      if (!calm.matches && !f.frozen) {
        const k = shake * shake * 0.05 + wide * 0.0012;
        camera.rotation.x += Math.sin(time * 71) * k;
        camera.rotation.y += Math.sin(time * 53) * k;
        camera.rotation.z = Math.sin(time * 37) * k;
      }
    }
    const base = 68 + wide * 16;
    // Tall screens get a taller view, so the sides are not lost.
    const forWidth = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(25 + wide * 5)) / camera.aspect));
    camera.fov = Math.min(98, Math.max(base, forWidth));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // City.
    const power = g.spire.hp / g.spire.maxHp;
    if (power < lastSpire - 1e-6) spireHurt = 1;
    lastSpire = power;
    spireHurt = Math.max(0, spireHurt - dt * 2);
    shared.uTime.value = time;
    shared.uPower.value += (power - shared.uPower.value) * Math.min(1, f.dt * 2);
    spire.update(time, power, spireHurt);
    places.update(time, power);

    // Suit.
    suit.update(g, pos, f.yaw, f.pitch, Math.max(dt, 1e-4), time);
    suit.root.updateMatrixWorld();
    const alive = g.phase !== "gameover" || s.hp > 0;
    if (!alive) suit.root.visible = false;
    const speed = Math.hypot(s.vel.x, s.vel.y, s.vel.z);
    if (dt > 0) {
      const tips = suit.tips();
      const strength = alive ? Math.min(1.3, Math.max(0, (speed - 30) / 40)) : 0;
      trails.forEach((t, i) => t.update(tips[i]!, strength, dt, camera));
      smokeClock += dt;
      while (smokeClock > 0.02) {
        smokeClock -= 0.02;
        if (alive)
          for (const { at: p, out, power } of suit.exhaust()) particles.add(p, { x: s.vel.x * 0.4 + out.x * 16, y: s.vel.y * 0.4 + out.y * 16, z: s.vel.z * 0.4 + out.z * 16 }, [0.12, 0.42, 0.85], 0.3 + power * 0.2, 0.22);
        if (s.skim > 0) particles.add({ x: pos.x + (Math.random() - 0.5) * 4, y: pos.y + (Math.random() - 0.5) * 4, z: pos.z + (Math.random() - 0.5) * 4 }, { x: s.vel.x * 0.92, y: s.vel.y * 0.92, z: s.vel.z * 0.92 }, CYAN, 0.5, 0.35, 0);
        for (const m of g.missiles) if (m.age > 0) {
          particles.add(m.pos, { x: Math.random() - 0.5, y: Math.random() - 0.5, z: Math.random() - 0.5 }, SMOKE, 0.9, 0.75, 1, 1.6);
          particles.add(m.pos, zero, EMBER, 0.7, 0.1);
        }
      }
    }
    motes.update(camera.position, s.vel);

    // Drones.
    for (const kind of KINDS) {
      drones[kind].body.begin();
      drones[kind].glow.begin();
    }
    for (const p of pools) p.begin();
    for (const e of g.enemies) {
      const { body, glow } = drones[e.kind];
      const place = (o: THREE.Object3D) => {
        at(o, e.pos, e.vel);
        o.quaternion.setFromRotationMatrix(matrix.lookAt(zero, look.set(e.face.x, e.face.y, e.face.z), o.up));
        if (e.kind === "mite") o.rotateZ(Math.sin(time * 9 + e.id) * 0.4);
        if (e.kind === "lancer") o.rotateZ(time * (e.state === "aim" ? 7 : 0.8));
        if (e.kind === "warden") o.rotateZ(time * 0.16);
        if (e.kind === "pylon") o.rotateY(time * 1.6);
        if (e.kind === "interceptor") o.rotateZ(e.state === "charge" ? time * 16 : e.state === "stunned" ? Math.sin(time * 20) : 0);
      };
      const hit = e.flash > 0 ? 5 : 1;
      body.put(place, [hit, hit, hit]);
      const pulse = e.state === "aim" ? 2.4 + Math.sin(time * 40) : e.state === "charge" ? 3 : e.state === "stunned" ? 0.3 : e.state === "exposed" ? 2.6 + Math.sin(time * 12) : 1.4;
      glow.put(place, [pulse, pulse, pulse]);
      if (e.state === "aim") {
        // The line thickens and brightens as the shot gets closer.
        const lead = 1 - Math.max(0, e.timer) / (e.kind === "interceptor" ? 0.85 : 0.7);
        const fixed = e.kind === "interceptor" && e.timer < 0.26;
        lines.put((o) => {
          at(o, e.pos, e.vel);
          o.lookAt(o.position.x + e.face.x, o.position.y + e.face.y, o.position.z + e.face.z);
          const w = fixed ? 0.5 : 0.05 + lead * 0.09;
          o.scale.set(w, w, e.kind === "interceptor" ? 100 : 60);
        }, fixed ? [2.4, 0.9, 0.9] : [0.5 + lead, 0.08, 0.14]);
      }
      if (e.state === "drain" || e.kind === "warden") {
        lines.put((o) => {
          at(o, e.pos, e.vel);
          const y = Math.min(150, Math.max(24, e.pos.y));
          const d = Math.hypot(e.pos.x, y - e.pos.y, e.pos.z);
          o.lookAt(0, y, 0);
          const w = (0.1 + e.r * 0.035) * (1 + 0.4 * Math.sin(time * 18 + e.id));
          o.scale.set(w, w, Math.max(1, d - 7));
        }, [0.8, 0.03, 0.12]);
      }
      if (e.state === "shielded") {
        const k = 0.28 + 0.1 * Math.sin(time * 4);
        shield.put((o) => {
          at(o, e.pos, e.vel);
          o.rotation.set(time * 0.2, time * 0.3, 0);
          o.scale.setScalar(17);
        }, [2 * k, 0.25 * k, 0.6 * k]);
        for (const p of g.enemies) if (p.kind === "pylon") lines.put((o) => {
          at(o, p.pos, p.vel);
          o.lookAt(e.pos.x, e.pos.y, e.pos.z);
          o.scale.set(0.2, 0.2, 18);
        }, [1.1, 0.1, 0.3]);
      }
    }
    for (const kind of KINDS) {
      drones[kind].body.end();
      drones[kind].glow.end();
    }

    const aimed = (o: THREE.Object3D, p: V3, v: V3) => {
      at(o, p, v);
      o.lookAt(o.position.x + v.x, o.position.y + v.y, o.position.z + v.z);
    };
    for (const b of g.bolts) bolts.put((o) => aimed(o, b.pos, b.vel), [0.7, 2, 2.6]);
    for (const b of g.orbs) {
      orbs.put((o) => void at(o, b.pos, b.vel), [1.7, 0.2, 0.75]);
      orbs.put((o) => {
        at(o, b.pos, b.vel);
        o.scale.setScalar(1.5 + Math.sin(time * 25) * 0.15);
      }, [0.22, 0.01, 0.1]);
    }
    for (const m of g.missiles) if (m.age >= 0) missiles.put((o) => {
      aimed(o, m.pos, m.vel);
      o.rotateY(Math.PI);
    }, 0xf2ead8);
    for (const c of g.cells) cells.put((o) => {
      at(o, c.pos, c.vel);
      o.rotation.set(0, time * 4 + c.pos.x, 0);
      o.scale.setScalar(0.8 + c.value * 0.22);
    }, [0.4, 1.7, 1.9]);
    for (const p of g.portals) {
      const big = p.kind === "warden" ? 18 : p.kind === "siege" ? 9 : 4;
      const t = Math.min(1, Math.max(0, 1 - p.timer / 1.5));
      for (const [k, spin] of [[1, 2], [0.7, -3]] as const) portals.put((o) => {
        o.position.set(p.pos.x, p.pos.y, p.pos.z);
        o.quaternion.copy(camera.quaternion);
        o.rotateY(Math.sin(time * spin) * 0.7);
        o.scale.setScalar(big * k * (0.25 + t * 0.9));
      }, [1 + t * 1.6, 0.12, 0.3]);
    }
    // Mission beacons, rings and relays, all in the same warm gold.
    // Without the glow pass, see-through light adds up brighter, so it starts dimmer.
    const dim = quality > 0 ? 0.55 : 1;
    const gold = (k: number): [number, number, number] => [1.5 * k * dim, 1.05 * k * dim, 0.4 * k * dim];
    const flat = (x: number, y: number, z: number, r: number, k: number) => hoops.put((o) => {
      o.position.set(x, y, z);
      o.rotation.x = Math.PI / 2;
      o.scale.setScalar(r);
    }, gold(k));
    if (g.phase === "patrol" || g.phase === "brief")
      for (const i of board(g)) {
        const b = beaconAt(i);
        const boss = MISSIONS[i]!.kind === "boss";
        for (const [r, k] of [[13, 0.028], [6, 0.035], [0.8, 0.3]] as const) columns.put((o) => {
          o.position.set(b.x, 0, b.z);
          o.scale.set(r, 420, r);
        }, boss ? [2.4 * k, 0.1 * k, 0.3 * k] : gold(k));
        if (!boss) for (let n = 0; n < 4; n++) {
          const t = (time * 0.16 + n / 4) % 1;
          flat(b.x, 10 + t * 190, b.z, 13, 0.55 * (1 - t));
        }
      }
    const mission = g.phase === "wave" ? current(g) : undefined;
    if (mission?.kind === "race")
      g.targets.slice(g.reached, g.reached + 4).forEach((p, i, list) => {
        // Each ring faces along the course.
        const before = i ? list[i - 1]! : { x: pos.x, y: pos.y, z: pos.z };
        const k = i ? 0.35 - i * 0.08 : 1.2 + 0.3 * Math.sin(time * 6);
        for (const r of i ? [11] : [11, 9.6]) hoops.put((o) => {
          o.position.set(p.x, p.y, p.z);
          o.lookAt(i ? before.x : p.x + (p.x - (list[1] ?? before).x), p.y, i ? before.z : p.z + (p.z - (list[1] ?? before).z));
          o.scale.setScalar(r);
        }, gold(k));
      });
    if (mission?.kind === "relay")
      g.targets.forEach((p, i) => {
        const up = i < g.reached;
        const now = i === g.reached && g.hold > 0;
        if (up) columns.put((o) => (o.position.set(p.x, p.y, p.z), o.scale.set(0.5, 260, 0.5)), [0.08, 0.36, 0.45]);
        else {
          columns.put((o) => (o.position.set(p.x, p.y, p.z), o.scale.set(10, 13, 10)), gold(0.05));
          flat(p.x, p.y + 0.6, p.z, 10, 0.9);
          if (now) flat(p.x, p.y + 0.6 + (g.hold / HOLD) * 12, p.z, 10, 2);
        }
      });
    if (g.lance.on) {
      const b = g.lance.to;
      const from = suit.palm(1);
      const length = from.distanceTo(look.set(b.x, b.y, b.z));
      const thick = g.marks.lance >= 2 ? 1.6 : 1;
      for (const [w, c] of [[0.05, [2, 2.5, 2.7]], [0.12, [0.2, 0.9, 1.2]], [0.26, [0.02, 0.14, 0.2]]] as const) beam.put((o) => {
        o.position.copy(from);
        o.lookAt(b.x, b.y, b.z);
        const k = w * thick * (1 + Math.sin(time * 60) * 0.12);
        o.scale.set(k, k, length);
      }, [...c]);
      if (dt > 0) {
        particles.add(from, s.vel, CYAN, 0.9, 0.06, 0);
        particles.burst(b, 2, 18, CYAN, 0.8, 0.3);
        shake = Math.max(shake, 0.2);
      }
    }
    for (const p of pools) p.end();
    particles.update(dt);
    rings.update(dt, camera);

    renderer.info.reset();
    if (quality === 0) composer.render(f.dt);
    else renderer.render(scene, camera);

    // Step quality down when frames keep running slow. Pauses and tab switches do not count.
    if (fixedQuality === undefined && f.dt < 0.25 && quality < 3) {
      slow = f.dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.6);
      if (slow > 50) {
        quality++;
        slow = 0;
        resize();
      }
    }
  }

  const projected = new THREE.Vector3();
  return {
    draw,
    react,
    camera,
    reset() {
      trails.forEach((t) => t.clear());
      reach = 2;
      shake = 0;
      lastSpire = 1;
    },
    /** Screen position in CSS pixels, plus whether the point is in front of the camera. */
    project(p: V3) {
      projected.set(p.x, p.y, p.z).applyMatrix4(camera.matrixWorldInverse);
      const ahead = projected.z < 0;
      projected.applyMatrix4(camera.projectionMatrix);
      return { x: (projected.x * 0.5 + 0.5) * width, y: (-projected.y * 0.5 + 0.5) * height, ahead };
    },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality, colour }),
  };
}
export type View = ReturnType<typeof createView>;

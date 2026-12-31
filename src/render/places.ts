// Dresses the landmarks, the harbour and the rooftops. Solid pieces come from the simulation, so what you see is what you hit.
import * as THREE from "three";
import { BOWL, CRANES, CROSSING, DOME, LIGHTHOUSE, SHIP } from "../sim/places.ts";
import type { Box, City } from "../types.ts";
import { haze } from "./city.ts";
import { assemble, type Part } from "./models.ts";

type Point = [number, number, number];
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const PAINT = { glass: 0x2e3346, stone: 0xa39a94, concrete: 0x5c5a66, steel: 0x8b93a3, hull: 0x2b3550, rock: 0x3b3442, cargo: 0 };
// Containers stay clear of cyan and red, which mean friend and foe.
const CARGO = [0x9a5a30, 0x3f5170, 0x5f6b3c, 0x8d8468, 0x57486b, 0x77706c];
const WARM = 0xffb765;
const PALE = 0xfff0d2;
const VIOLET = 0xa27bff;
const chance = (x: number, z: number, k = 0) => Math.abs(Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453) % 1;

/** A straight bar between two points. */
function strut(a: Point, b: Point, wide: number, colour: number): Part {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const o = new THREE.Object3D();
  o.position.copy(from).lerp(to, 0.5);
  o.lookAt(to);
  o.updateMatrix();
  return { geo: box(wide, wide, from.distanceTo(to)).applyMatrix4(o.matrix), colour };
}

function solid(b: Box): Part[] {
  const { min, max, round } = b;
  const [w, h, d] = [max.x - min.x, max.y - min.y, max.z - min.z];
  const at: Point = [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2];
  if (b.part === "cargo") {
    const levels = Math.round(h / 2.7);
    const across = Math.max(1, Math.round(w / 6.3));
    return Array.from({ length: levels * across }, (_, n): Part => {
      const i = n % across;
      const y = Math.floor(n / across);
      return { geo: box(w / across - 0.35, 2.5, d - 0.2), colour: CARGO[Math.floor(chance(at[0] + i * 3.1, at[2], y) * CARGO.length)]!, at: [min.x + (w / across) * (i + 0.5), min.y + 1.3 + y * 2.7, at[2]] };
    });
  }
  const colour = PAINT[b.part ?? "stone"];
  if (b.part === "rock") return [{ geo: new THREE.CylinderGeometry(w * 0.45, w * 0.56, h, 9), colour, at }];
  if (round) return [{ geo: new THREE.CylinderGeometry(w / 2, w / 2, h, 32), colour, at }];
  return [{ geo: box(w, h, d), colour, at }];
}

function crossing(parts: Part[], lamps: Part[]) {
  const { z, deck, from, to, towers, top } = CROSSING;
  const [left, right] = towers as [number, number];
  const mid = (left + right) / 2;
  const half = (right - left) / 2;
  const low = deck + 7;
  /** Height of the main cable: it sags between the towers and runs down to the ends. */
  const sag = (x: number) => {
    if (x >= left && x <= right) return low + (top - low) * ((x - mid) / half) ** 2;
    const t = x < left ? (x - from) / (left - from) : (to - x) / (to - right);
    return deck + 3 + (top - deck - 3) * t ** 1.35;
  };
  const step = 7;
  for (const side of [-9.5, 9.5]) {
    for (let x = from; x < to; x += step) {
      const next = Math.min(to, x + step);
      parts.push(strut([x, sag(x), z + side], [next, sag(next), z + side], 0.75, PAINT.steel));
      if (sag(x) > deck + 5) parts.push({ geo: box(0.22, sag(x) - deck - 3, 0.22), colour: PAINT.steel, at: [x, (sag(x) + deck + 3) / 2, z + side * 0.68] });
      lamps.push({ geo: new THREE.OctahedronGeometry(0.5), colour: PALE, at: [x, sag(x) + 0.6, z + side] });
    }
    parts.push({ geo: box(to - from, 1.4, 0.4), colour: 0x6b7383, at: [(from + to) / 2, deck + 3.6, z + side * 0.68] });
    lamps.push({ geo: box(to - from, 0.18, 0.18), colour: 0x9a5f2c, at: [(from + to) / 2, deck - 0.1, z + side * 0.68] });
  }
  for (const x of [left, right]) {
    for (const [a, b] of [[14, 40], [62, 88]] as const)
      for (const s of [1, -1]) parts.push(strut([x, a, z - 8 * s], [x, b, z + 8 * s], 1.3, PAINT.steel));
    for (const s of [1, -1]) lamps.push({ geo: new THREE.OctahedronGeometry(1.3), colour: WARM, at: [x, top + 2, z + s * 9.5] });
  }
}

function dock(parts: Part[], lamps: Part[]) {
  for (const [x, z] of CRANES) {
    const mast: Point = [x, 74, z];
    parts.push(strut([x, 52, z], mast, 1.8, PAINT.steel), strut(mast, [x, 56, z - 61], 0.5, PAINT.steel), strut(mast, [x, 56, z - 32], 0.5, PAINT.steel), strut(mast, [x, 56, z + 10], 0.5, PAINT.steel));
    for (const s of [1, -1]) {
      parts.push(strut([x - 10, 10, z + 7 * s], [x + 10, 44, z + 7 * s], 0.8, PAINT.steel), strut([x + 10, 10, z + 7 * s], [x - 10, 44, z + 7 * s], 0.8, PAINT.steel));
      lamps.push({ geo: box(0.7, 0.4, 0.7), colour: PALE, at: [x + 10 * s, 47.4, z - 8.6] });
    }
    // Cab and hook, hanging from the arm.
    const reach = z - 26 - chance(x, z) * 26;
    parts.push({ geo: box(4, 3.4, 4), colour: 0xb9a184, at: [x, 50, reach] }, strut([x, 48, reach], [x, 38, reach], 0.25, 0x222630));
    lamps.push({ geo: box(3.2, 1, 0.2), colour: WARM, at: [x, 50.2, reach - 2.05] }, { geo: new THREE.OctahedronGeometry(0.9), colour: WARM, at: [x, 75, z] });
  }
  // Lamps along the quay and the piers.
  const lamp = (x: number, z: number) => {
    parts.push({ geo: box(0.3, 7, 0.3), colour: 0x30323c, at: [x, 7.5, z] });
    lamps.push({ geo: box(1.2, 0.35, 1.2), colour: PALE, at: [x, 11, z] });
  };
  for (let x = -154; x <= 96; x += 19) lamp(x, -293.5);
  for (const x of [-111, 71]) for (let z = -336; z > -402; z -= 17) lamp(x, z);
  // The ship: a lit bridge, a funnel and a waterline.
  const { x, z, wide, long } = SHIP;
  for (const y of [17, 22, 27]) lamps.push({ geo: box(0.2, 1.1, 11), colour: WARM, at: [x + 30.4, y, z] }, { geo: box(8, 1.1, wide - 2.8), colour: 0x8a5a28, at: [x + 36, y, z] });
  parts.push({ geo: new THREE.CylinderGeometry(1.8, 2.2, 8, 10), colour: 0xb8622c, at: [x + 38, 34, z] }, { geo: box(long, 1, wide + 0.3), colour: 0x8a4a2a, at: [x, 1.2, z] });
  parts.push(strut([x + 33, 31, z], [x + 33, 42, z], 0.4, PAINT.steel));
  lamps.push({ geo: new THREE.OctahedronGeometry(0.6), colour: PALE, at: [x + 33, 42.4, z] });
  // Lighthouse, on the eastern headland.
  parts.push({ geo: new THREE.CylinderGeometry(3, 4.6, 36, 12), colour: 0xd8d0c4, at: [LIGHTHOUSE.x, 59, LIGHTHOUSE.z] }, { geo: new THREE.ConeGeometry(3.8, 4, 12), colour: 0x3a3f4e, at: [LIGHTHOUSE.x, 83, LIGHTHOUSE.z] });
  lamps.push({ geo: new THREE.CylinderGeometry(2.4, 2.4, 4, 12), colour: PALE, at: [LIGHTHOUSE.x, 79, LIGHTHOUSE.z] });
}

function sights(parts: Part[], lamps: Part[]) {
  // The Bowl: a lit pitch, a bright rim and four masts.
  lamps.push({ geo: box(33, 0.1, 34), colour: 0x1d5a2c, at: [BOWL.x, 0.3, BOWL.z] }, { geo: box(0.4, 0.12, 34), colour: 0x9fb8a0, at: [BOWL.x, 0.35, BOWL.z] });
  for (const s of [1, -1]) {
    lamps.push({ geo: box(48.4, 0.5, 0.5), colour: PALE, at: [BOWL.x, 14.6, BOWL.z + s * 24.6] }, { geo: box(0.5, 0.5, 49.4), colour: PALE, at: [BOWL.x + s * 24.3, 14.6, BOWL.z] });
    for (const t of [1, -1]) {
      parts.push(strut([BOWL.x + s * 23, 15, BOWL.z + t * 23], [BOWL.x + s * 21, 34, BOWL.z + t * 21], 0.7, PAINT.steel));
      lamps.push({ geo: box(4, 2.4, 0.5), colour: PALE, at: [BOWL.x + s * 21, 35, BOWL.z + t * 21], turn: [t * 0.5, s * t * 0.78, 0] });
    }
  }
  // The Observatory: a dome with its slot open.
  parts.push({ geo: new THREE.SphereGeometry(15, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), colour: 0xc9c2bd, at: [DOME.x, 30.2, DOME.z] });
  lamps.push({ geo: new THREE.TorusGeometry(15.1, 0.5, 4, 16, Math.PI * 0.42).rotateY(0.7), colour: WARM, at: [DOME.x, 30.2, DOME.z] }, { geo: new THREE.TorusGeometry(20.1, 0.25, 4, 40).rotateX(Math.PI / 2), colour: WARM, at: [DOME.x, 28.6, DOME.z] });
  // The Gate: light under the arch, so the gap reads as a way through.
  for (const s of [1, -1]) lamps.push({ geo: box(20, 0.4, 0.5), colour: PALE, at: [128, 97.8, s * 12.6] }, { geo: box(0.5, 96, 0.4), colour: 0x9a6a38, at: [117, 49, s * 13.4] }, { geo: box(0.5, 96, 0.4), colour: 0x9a6a38, at: [139, 49, s * 13.4] });
}

/** Plant, tanks, masts and signs on the towers. Too small to fly into, so they only need drawing. */
function rooftops(city: City, parts: Part[], lamps: Part[]) {
  const towers = city.boxes.filter((b) => b.kind === "tower");
  for (const b of towers) {
    const { min, max } = b;
    const x = (min.x + max.x) / 2;
    const z = (min.z + max.z) / 2;
    const y = max.y;
    if (towers.some((o) => o !== b && o.min.y >= y - 0.5 && Math.abs((o.min.x + o.max.x) / 2 - x) < 1 && Math.abs((o.min.z + o.max.z) / 2 - z) < 1)) continue;
    const reach = Math.min(max.x - min.x, max.z - min.z) * (b.round ? 0.3 : 0.36);
    const kind = Math.floor(chance(x, z) * 4);
    const s = chance(x, z, 1) > 0.5 ? 1 : -1;
    parts.push({ geo: box(3.2, 1.8, 2.4), colour: 0x4a4756, at: [x + reach * 0.8 * s, y + 0.9, z - reach * 0.7] }, { geo: box(2.2, 1.3, 3), colour: 0x575363, at: [x - reach * 0.8 * s, y + 0.65, z - reach * 0.8] });
    if (kind === 0) parts.push({ geo: new THREE.CylinderGeometry(1.7, 1.7, 3.2, 10), colour: 0x6b4c3a, at: [x + reach * s, y + 3.6, z + reach * 0.8] }, { geo: new THREE.ConeGeometry(1.9, 1.3, 10), colour: 0x43333a, at: [x + reach * s, y + 5.8, z + reach * 0.8] }, { geo: box(2, 2, 2), colour: 0x2d2a36, at: [x + reach * s, y + 1, z + reach * 0.8] });
    if (kind === 1 || y > 75) {
      const tall = 9 + chance(x, z, 2) * 11;
      parts.push({ geo: new THREE.CylinderGeometry(0.12, 0.4, tall, 5), colour: 0x7d7a8a, at: [x - reach * s, y + tall / 2, z + reach] });
      lamps.push({ geo: new THREE.OctahedronGeometry(0.55), colour: WARM, at: [x - reach * s, y + tall, z + reach] });
    }
    if (kind === 2 && reach > 6) lamps.push({ geo: new THREE.TorusGeometry(3.6, 0.16, 4, 24).rotateX(Math.PI / 2), colour: PALE, at: [x - reach * 0.4, y + 0.15, z + reach * 0.4] });
    if (kind === 3 && !b.round && y - min.y > 14) {
      // A sign down the side: a column of lit squares.
      const colour = chance(x, z, 3) > 0.5 ? VIOLET : WARM;
      for (let i = 0; i < 4; i++) lamps.push({ geo: box(0.4, 2, 2), colour, at: [s > 0 ? max.x + 0.5 : min.x - 0.5, y - 3 - i * 2.7, z + reach * 0.6] });
    }
  }
}

export function buildPlaces(city: City) {
  const group = new THREE.Group();
  const parts = city.boxes.filter((b) => b.part && b.part !== "glass" && !(b.part === "stone" && b.min.y > 0)).flatMap(solid); // the dome stands in for the steps that make up its shape
  const lamps: Part[] = [];
  crossing(parts, lamps);
  dock(parts, lamps);
  sights(parts, lamps);
  rooftops(city, parts, lamps);
  const matt = haze(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), {
    // The quay's lamps warm whatever stands near the ground.
    emissive: "totalEmissiveRadiance += vColor.rgb * (vec3(.1, .1, .15) + vec3(.75, .4, .16) * smoothstep(26., 0., vWorld.y) * .55 * uPower);",
  });
  const glow = haze(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const bodies = new THREE.Mesh(assemble(parts), matt);
  const lights = new THREE.Mesh(assemble(lamps), glow);
  group.add(bodies, lights);

  // Cars on the bridge and small boats in the basin.
  const { z, deck, from, to } = CROSSING;
  const cars = new THREE.InstancedMesh(box(2.4, 0.5, 1.1), new THREE.MeshBasicMaterial({ color: WARM }), 44);
  const boats = new THREE.InstancedMesh(assemble([{ geo: box(7, 1.4, 2.6), colour: 0x6d6a78, at: [0, 0.7, 0] }, { geo: box(2.4, 1.6, 1.9), colour: 0xffc27a, at: [-0.8, 2.1, 0] }]), haze(new THREE.MeshBasicMaterial({ vertexColors: true })), 7);
  cars.frustumCulled = boats.frustumCulled = false;
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(9, 230, 16, 1, true).translate(0, -115, 0).rotateZ(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: PALE, transparent: true, opacity: 0.018, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.position.set(LIGHTHOUSE.x, 79, LIGHTHOUSE.z);
  group.add(cars, boats, beam);
  const o = new THREE.Object3D();
  return {
    group,
    update(time: number, power: number) {
      for (let i = 0; i < 44; i++) {
        const way = i % 2 ? 1 : -1;
        const along = (((i * 21.3 + time * (13 + (i % 5)) * way) % (to - from)) + (to - from)) % (to - from);
        o.position.set(from + along, deck + 3.6, z + way * 2.8);
        o.rotation.set(0, 0, 0);
        o.updateMatrix();
        cars.setMatrixAt(i, o.matrix);
      }
      for (let i = 0; i < 7; i++) {
        // Each goes round its own long loop, outside the ship.
        const a = time * (0.025 + (i % 3) * 0.007) * (i % 2 ? 1 : -1) + i * 1.9;
        o.position.set(-20 + Math.cos(a) * (150 + i * 9), Math.sin(time * 1.3 + i) * 0.15, -474 - (i % 3) * 16 + Math.sin(a) * 12);
        o.rotation.set(Math.sin(time + i) * 0.04, Math.atan2(-Math.cos(a) * 12, -Math.sin(a) * 150) + (i % 2 ? 0 : Math.PI), 0);
        o.updateMatrix();
        boats.setMatrixAt(i, o.matrix);
      }
      cars.instanceMatrix.needsUpdate = boats.instanceMatrix.needsUpdate = true;
      beam.rotation.y = time * 0.45;
      glow.color.setScalar(0.35 + 0.95 * Math.min(1, power * 1.6));
    },
  };
}

// Every model, built from simple solids. Models face -Z.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

type Triple = [number, number, number];
export interface Part {
  geo: THREE.BufferGeometry;
  colour: number;
  at?: Triple;
  turn?: Triple;
  size?: Triple;
}

const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const cone = (r: number, h: number, sides: number, top = 0) => new THREE.CylinderGeometry(top, r, h, sides);
const gem = (r: number) => new THREE.OctahedronGeometry(r);
const hoop = (r: number, tube: number, sides: number) => new THREE.TorusGeometry(r, tube, 4, sides);

/** Merges parts into one mesh with colours baked in, so a model costs one draw call. `smooth` rounds off all but the sharp edges. */
export function assemble(parts: Part[], smooth = false): THREE.BufferGeometry {
  const all = parts.map(({ geo, colour, at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] }) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(...size),
      ),
    );
    g.deleteAttribute("uv");
    if (smooth) g = toCreasedNormals(g, 0.7);
    else g.computeVertexNormals();
    const c = new THREE.Color(colour);
    const count = g.getAttribute("position").count;
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(data, 3));
    return g;
  });
  return mergeGeometries(all);
}

/** Mirrors parts from the right side to the left. */
const both = (parts: Part[]): Part[] =>
  parts.flatMap((p) => {
    const [x, y, z] = p.at ?? [0, 0, 0];
    const [a, b, c] = p.turn ?? [0, 0, 0];
    return [p, { ...p, at: [-x, y, z] as Triple, turn: [a, -b, -c] as Triple }];
  });

/** One slice through a limb or the body: height, half width, half depth, then how far it sits forward or back, and how square it is. */
type Slice = [y: number, x: number, z: number, back?: number, square?: number];

/**
 * A smooth skin over a stack of slices. With `from` and `to` (angles, 0 is the front, a quarter turn is the right)
 * and `thick`, it is a curved plate that wraps part of the way round, floating `gap` above the skin.
 */
function loft(slices: Slice[], { from = 0, to = Math.PI * 2, gap = 0, thick = 0, around = 20, fine = 3 } = {}): THREE.BufferGeometry {
  const at = (row: number, k: number) => {
    const s = (i: number) => slices[Math.max(0, Math.min(slices.length - 1, i))]![k] ?? (k === 4 ? 2 : 0);
    const i = Math.min(slices.length - 2, Math.floor(row));
    const t = row - i;
    if (!k) return s(i) + (s(i + 1) - s(i)) * t;
    const [a, b, c, d] = [s(i - 1), s(i), s(i + 1), s(i + 2)];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  };
  const whole = !thick;
  const rows = (slices.length - 1) * fine;
  const cols = whole ? around : Math.max(3, Math.ceil(((to - from) / (Math.PI * 2)) * around * 1.4));
  const point = (r: number, c: number, out: number) => {
    const row = r / fine;
    const a = from + ((to - from) * c) / cols;
    const e = 2 / at(row, 4);
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    return [Math.sign(sin) * Math.abs(sin) ** e * (at(row, 1) + out), at(row, 0), at(row, 3) - Math.sign(cos) * Math.abs(cos) ** e * (at(row, 2) + out)];
  };
  const tris: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => tris.push(...a, ...b, ...c, ...a, ...c, ...d);
  const outer = gap + thick;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      quad(point(r, c, outer), point(r + 1, c, outer), point(r + 1, c + 1, outer), point(r, c + 1, outer));
      if (!whole) quad(point(r, c + 1, gap), point(r + 1, c + 1, gap), point(r + 1, c, gap), point(r, c, gap));
    }
  for (let c = 0; c < cols; c++)
    for (const r of [0, rows]) {
      const [a, b] = r ? [c, c + 1] : [c + 1, c];
      if (whole) tris.push(...point(r, a, outer), 0, at(r / fine, 0), at(r / fine, 3), ...point(r, b, outer));
      else quad(point(r, a, outer), point(r, a, gap), point(r, b, gap), point(r, b, outer));
    }
  if (!whole)
    for (let r = 0; r < rows; r++)
      for (const c of [0, cols]) {
        const [a, b] = c ? [r, r + 1] : [r + 1, r];
        quad(point(a, c, outer), point(b, c, outer), point(b, c, gap), point(a, c, gap));
      }
  const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(tris, 3));
  // Slices may be listed top down or bottom up. Either way the outside must face out.
  return slices[0]![0] < slices[slices.length - 1]![0] ? geo : flipFaces(geo);
}

function flipFaces(geo: THREE.BufferGeometry) {
  for (const { array, itemSize } of Object.values(geo.attributes) as THREE.BufferAttribute[])
    for (let i = 0; i < array.length; i += itemSize * 3)
      for (let k = 0; k < itemSize; k++) [array[i + k], array[i + itemSize + k]] = [array[i + itemSize + k]!, array[i + k]!];
  return geo;
}

/** The left-hand version of a right-hand part. */
function mirror(geo: THREE.BufferGeometry) {
  const g = geo.clone();
  for (const name of ["position", "normal"]) {
    const a = g.getAttribute(name);
    for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i));
  }
  return flipFaces(g);
}

const slab = (x: number, y: number, z: number, r = 0.02) => new RoundedBoxGeometry(x, y, z, 2, r);
const ball = (r: number) => new THREE.SphereGeometry(r, 18, 12);
const forge = (parts: Part[]) => assemble(parts, true);
/** Parts on the centre line, plus right-hand parts and their mirror image. */
const pair = (middle: Part[], right: Part[]) => {
  const side = forge(right);
  return mergeGeometries([forge(middle), side, mirror(side)]);
};
/** The right-hand part for side 1, the left-hand one for side -1. */
const handed = (geo: THREE.BufferGeometry, side: number) => (side > 0 ? geo : mirror(geo));

// The shader reads brightness as finish: dark is satin undersuit, mid is brushed plate, bright is polished.
const SUIT = 0x0d0e12;
const PLATING = 0x858c9c;
const DEEP = 0x434857;
const COPPER = 0xff6a13;
const POLISH = 0xa4acba;

const BODY: Slice[] = [
  [0.93, 0.095, 0.1], [0.86, 0.13, 0.12], [0.79, 0.29, 0.175, 0, 2.4], [0.66, 0.37, 0.225, 0, 3], [0.48, 0.345, 0.225, 0, 2.9],
  [0.28, 0.265, 0.18, 0, 2.5], [0.1, 0.205, 0.15], [-0.04, 0.21, 0.155], [-0.2, 0.25, 0.18, 0, 2.2], [-0.36, 0.17, 0.14],
];
/** The part of the body between two heights. */
const span = (slices: Slice[], top: number, low: number): Slice[] => {
  const cut = (y: number): Slice => {
    const i = Math.max(0, slices.findIndex((_, n) => n + 1 >= slices.length || slices[n + 1]![0] <= y));
    const [a, b] = [slices[i]!, slices[i + 1] ?? slices[i]!];
    const t = a[0] === b[0] ? 0 : (a[0] - y) / (a[0] - b[0]);
    const mix = (k: number, or: number) => (a[k] ?? or) + ((b[k] ?? or) - (a[k] ?? or)) * t;
    return [y, mix(1, 0), mix(2, 0), mix(3, 0), mix(4, 2)];
  };
  return [cut(top), ...slices.filter((s) => s[0] < top - 0.01 && s[0] > low + 0.01), cut(low)];
};
const plate = (slices: Slice[], top: number, low: number, from: number, to: number, colour: number, gap = 0.012, thick = 0.03): Part => ({
  geo: loft(span(slices, top, low), { from, to, gap, thick }), colour,
});

const HEAD: Slice[] = [
  [1.275, 0.03, 0.04, 0.01], [1.25, 0.08, 0.1, 0.01], [1.19, 0.122, 0.152, 0.005], [1.1, 0.136, 0.168, 0, 2.2], [1.01, 0.122, 0.15, -0.005, 2.3], [0.94, 0.088, 0.112, -0.015], [0.91, 0.06, 0.08, -0.02],
];
const UPPER: Slice[] = [[0.04, 0.09, 0.09], [-0.1, 0.115, 0.12, 0, 2.5], [-0.24, 0.112, 0.118, 0, 2.5], [-0.42, 0.085, 0.085]];
const FORE: Slice[] = [[0.03, 0.09, 0.09, 0, 2.6], [-0.05, 0.13, 0.135, 0, 3], [-0.16, 0.138, 0.144, 0, 3.2], [-0.32, 0.116, 0.12, 0, 3], [-0.45, 0.09, 0.092, 0, 2.6]];
const THIGH: Slice[] = [[0.08, 0.12, 0.13], [-0.06, 0.162, 0.175, 0, 2.6], [-0.22, 0.16, 0.172, 0, 2.8], [-0.4, 0.134, 0.145, 0, 2.8], [-0.57, 0.105, 0.112]];
const CALF: Slice[] = [[0.02, 0.1, 0.105], [-0.12, 0.13, 0.145, 0.015, 2.8], [-0.25, 0.132, 0.152, 0.022, 2.8], [-0.42, 0.11, 0.122, 0.01, 2.8], [-0.6, 0.096, 0.105, 0, 2.6]];

/**
 * The Kestrel: heavy plate over a dark undersuit, with copper showing in the seams.
 * The core sits on the spine, where the player can always see it.
 */
export const kestrel = {
  torso: () =>
    pair(
      [
        { geo: loft(BODY, { around: 28 }), colour: SUIT },
        { geo: loft(HEAD, { around: 24 }), colour: PLATING },
        // Collar, belt and the plates down the middle.
        plate(BODY, 0.86, 0.79, 0, Math.PI * 2, DEEP, 0.015, 0.03),
        plate(BODY, 0.005, -0.075, 0, Math.PI * 2, DEEP, 0.012, 0.03),
        plate(BODY, -0.09, -0.35, -0.5, 0.5, PLATING, 0.016, 0.034),
        { geo: slab(0.09, 0.07, 0.03), colour: COPPER, at: [0, -0.035, -0.205] },
        // Spine: stacked guards under the core's housing.
        ...[0.2, 0.1, 0].map((y): Part => ({ geo: slab(0.13, 0.085, 0.07), colour: POLISH, at: [0, y, 0.215], turn: [0.12, 0, 0] })),
        { geo: slab(0.24, 0.46, 0.12, 0.045), colour: DEEP, at: [0, 0.52, 0.275] },
        // Beak and crest.
        { geo: cone(0.062, 0.17, 4, 0.02), colour: DEEP, at: [0, 0.985, -0.165], turn: [-2.3, 0.785, 0], size: [1, 1, 0.8] },
        { geo: slab(0.036, 0.05, 0.3, 0.014), colour: COPPER, at: [0, 1.262, 0.0], turn: [0.06, 0, 0] },
      ],
      [
        // Chest: one great plate a side, with a second folded under it.
        plate(BODY, 0.785, 0.5, 0.004, 1.3, PLATING, 0.022, 0.05),
        plate(BODY, 0.475, 0.4, 0.002, 1.2, DEEP, 0.014, 0.036),
        plate(BODY, 0.505, 0.47, 0, 1.36, COPPER, 0.02, 0.034),
        plate(BODY, 0.78, 0.08, 0, 0.02, COPPER, 0.01, 0.022),
        // Stomach.
        plate(BODY, 0.385, 0.29, 0.003, 0.62, PLATING),
        plate(BODY, 0.275, 0.185, 0.003, 0.62, PLATING),
        plate(BODY, 0.17, 0.08, 0.004, 0.6, PLATING),
        plate(BODY, 0.39, 0.07, 0.64, 0.84, COPPER, 0.006, 0.018),
        plate(BODY, 0.39, 0.09, 0.86, 1.62, DEEP),
        // Back and hips.
        plate(BODY, 0.77, 0.44, 1.72, 2.74, PLATING, 0.02, 0.042),
        plate(BODY, 0.42, 0.14, 1.72, 2.72, DEEP, 0.014, 0.034),
        plate(BODY, -0.09, -0.31, 0.72, 1.5, PLATING, 0.024, 0.036),
        plate(BODY, -0.09, -0.29, 1.62, 2.9, PLATING, 0.018, 0.036),
        // Slope from neck to shoulder.
        { geo: slab(0.25, 0.075, 0.25, 0.03), colour: PLATING, at: [0.21, 0.8, 0.015], turn: [0, 0, -0.36] },
        // Back jets.
        { geo: cone(0.115, 0.34, 14, 0.07), colour: DEEP, at: [0.215, 0.42, 0.285], turn: [-0.3, 0, 0.12] },
        { geo: cone(0.108, 0.05, 14, 0.112), colour: POLISH, at: [0.234, 0.25, 0.335], turn: [-0.3, 0, 0.12] },
        // Helmet: brow, cheek and swept fin.
        { geo: loft(span(HEAD, 1.2, 1.09), { from: 0, to: 1.25, gap: 0.004, thick: 0.022 }), colour: PLATING },
        { geo: loft(span(HEAD, 1.055, 0.925), { from: 0.42, to: 1.5, gap: 0.004, thick: 0.02 }), colour: DEEP },
        { geo: loft(span(HEAD, 1.17, 1.0), { from: 1.6, to: 2.8, gap: 0.004, thick: 0.02 }), colour: DEEP },
        { geo: cone(0.045, 0.34, 3), colour: COPPER, at: [0.142, 1.16, 0.12], turn: [1.2, 0.1, 0], size: [0.6, 1, 1] },
      ],
    ),
  core: () => assemble([{ geo: new THREE.CylinderGeometry(0.105, 0.105, 0.05, 4), colour: 0xffffff, at: [0, 0.53, 0.325], turn: [Math.PI / 2, 0, 0], size: [0.72, 1, 1.75] }]),
  /** Four red eyes, two a side, stacked and slanted. */
  eyes: () =>
    assemble(
      both([
        { geo: box(0.1, 0.022, 0.03), colour: 0xffffff, at: [0.068, 1.068, -0.158], turn: [0, -0.42, 0.24] },
        { geo: box(0.055, 0.015, 0.03), colour: 0xffffff, at: [0.072, 1.022, -0.142], turn: [0, -0.5, 0.24] },
      ]),
    ),
  /** A slab-sided cap over layered guards. `side` 1 is the right. */
  shoulder: (side: number) => {
    const cap: Slice[] = [[0.06, 0.2, 0.21, 0, 2.3], [-0.04, 0.2, 0.215, 0, 2.3], [-0.16, 0.17, 0.19, 0, 2.2], [-0.26, 0.14, 0.16]];
    return handed(
      forge([
        { geo: ball(0.15), colour: SUIT },
        { geo: loft([[0.2, 0.1, 0.12, 0, 3], [0.185, 0.16, 0.18, 0, 3.4], [0.1, 0.215, 0.225, 0, 3.6], [0, 0.235, 0.24, 0, 3.6]], { around: 28 }), colour: PLATING, at: [0.035, 0, 0], turn: [0, 0, -0.2] },
        { geo: loft([[0.01, 0.215, 0.22, 0, 3.6], [-0.03, 0.215, 0.22, 0, 3.6]], { around: 28, fine: 1 }), colour: COPPER, at: [0.03, 0, 0], turn: [0, 0, -0.2] },
        { geo: loft(span(cap, -0.04, -0.14), { from: 0.25, to: 2.89, gap: 0.03, thick: 0.03 }), colour: PLATING, at: [0.015, 0, 0] },
        { geo: loft(span(cap, -0.13, -0.24), { from: 0.4, to: 2.74, gap: 0.02, thick: 0.028 }), colour: DEEP, at: [0.01, 0, 0] },
        { geo: cone(0.07, 0.09, 14, 0.055), colour: POLISH, at: [0.03, 0.07, 0.235], turn: [-Math.PI / 2, 0, 0] },
      ]),
      side,
    );
  },
  upperArm: (side: number) =>
    handed(
      forge([
        { geo: loft(UPPER), colour: SUIT },
        plate(UPPER, -0.15, -0.35, -0.9, 0.95, PLATING, 0.008, 0.026),
        plate(UPPER, -0.15, -0.35, 1.1, 2.9, DEEP, 0.008, 0.026),
        { geo: ball(0.092), colour: DEEP, at: [0, -0.42, 0] },
        { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.21, 16), colour: POLISH, at: [0, -0.42, 0], turn: [0, 0, Math.PI / 2] },
      ]),
      side,
    ),
  /** A heavy gauntlet, widest below the elbow. */
  forearm: (side: number) =>
    handed(
      forge([
        { geo: loft(FORE), colour: SUIT },
        plate(FORE, -0.03, -0.37, 0.25, 1.62, PLATING, 0.012, 0.036),
        plate(FORE, -0.03, -0.37, 1.76, 3.1, PLATING, 0.012, 0.036),
        plate(FORE, -0.05, -0.36, 1.6, 1.78, COPPER, 0.014, 0.026),
        plate(FORE, -0.06, -0.35, 3.25, 6.1, DEEP, 0.008, 0.026),
        plate(FORE, -0.385, -0.45, 0, Math.PI * 2, POLISH, 0.012, 0.026),
      ]),
      side,
    ),
  /** Palm, four fingers and a thumb. `curl` 0 is open, 1 is a fist. */
  hand: (curl: number, side: number) => {
    const fingers = [-0.054, -0.018, 0.018, 0.054].flatMap((z, i): Part[] => {
      const long = [0.09, 0.105, 0.1, 0.08][i]!;
      const bend = 0.18 + curl * 1.35;
      const y = -0.15 - (Math.cos(bend) * long) / 2;
      const x = -Math.sin(bend) * long * 0.5;
      const tipBend = bend + 0.2 + curl * 1.1;
      return [
        { geo: slab(0.036, long, 0.032, 0.01), colour: PLATING, at: [x, y, z], turn: [0, 0, -bend] },
        {
          geo: slab(0.03, long * 0.85, 0.027, 0.009),
          colour: DEEP,
          at: [x * 2 - Math.sin(tipBend) * long * 0.4, -0.15 - Math.cos(bend) * long - Math.cos(tipBend) * long * 0.4, z],
          turn: [0, 0, -tipBend],
        },
      ];
    });
    return handed(
      forge([
        { geo: slab(0.07, 0.15, 0.15, 0.022), colour: SUIT, at: [0, -0.085, 0] },
        { geo: slab(0.03, 0.12, 0.135, 0.012), colour: PLATING, at: [0.038, -0.08, 0] },
        { geo: slab(0.036, 0.11, 0.038, 0.012), colour: PLATING, at: [-0.028, -0.11, -0.1], turn: [0.6, 0, -curl * 0.6] },
        ...fingers,
      ]),
      side,
    );
  },
  thigh: (side: number) =>
    handed(
      forge([
        { geo: loft(THIGH), colour: SUIT },
        plate(THIGH, -0.05, -0.47, -0.75, 0.95, PLATING, 0.012, 0.036),
        plate(THIGH, -0.04, -0.4, 1.1, 2.1, PLATING, 0.012, 0.036),
        plate(THIGH, -0.06, -0.44, 0.93, 1.13, COPPER, 0.014, 0.026),
        plate(THIGH, -0.08, -0.44, 2.25, 3.9, DEEP, 0.008, 0.028),
        { geo: new THREE.CylinderGeometry(0.075, 0.085, 0.05, 18), colour: POLISH, at: [0.2, 0.0, 0], turn: [0, 0, -Math.PI / 2] },
      ]),
      side,
    ),
  shin: (side: number) =>
    handed(
      forge([
        { geo: ball(0.112), colour: DEEP },
        { geo: loft([[0.11, 0.07, 0.09], [0.03, 0.11, 0.125], [-0.09, 0.09, 0.12]], { from: -1, to: 1, gap: 0.012, thick: 0.036 }), colour: POLISH },
        { geo: loft(CALF), colour: SUIT },
        // Shin guard with a raised ridge, then a full calf at the back.
        plate(CALF, -0.08, -0.5, -1.05, -0.04, PLATING, 0.012, 0.038),
        plate(CALF, -0.08, -0.5, 0.04, 1.05, PLATING, 0.012, 0.038),
        plate(CALF, -0.1, -0.48, -0.06, 0.06, COPPER, 0.02, 0.036),
        plate(CALF, -0.09, -0.44, 1.2, 2.75, PLATING, 0.01, 0.032),
        plate(CALF, -0.09, -0.44, 3.53, 5.08, PLATING, 0.01, 0.032),
        plate(CALF, -0.52, -0.6, 0, Math.PI * 2, DEEP, 0.014, 0.034),
        { geo: cone(0.062, 0.2, 14, 0.045), colour: POLISH, at: [0, -0.3, 0.2], turn: [-0.2, 0, 0] },
      ]),
      side,
    ),
  /** Heavy boot with a heel, an arch and a toe. Points down when flying. */
  foot: () =>
    forge([
      { geo: cone(0.105, 0.1, 16, 0.092), colour: DEEP, at: [0, -0.01, 0] },
      { geo: slab(0.165, 0.12, 0.19, 0.035), colour: PLATING, at: [0, -0.09, 0.045] },
      { geo: slab(0.17, 0.1, 0.24, 0.035), colour: PLATING, at: [0, -0.095, -0.12], turn: [-0.16, 0, 0] },
      { geo: slab(0.16, 0.075, 0.13, 0.032), colour: POLISH, at: [0, -0.125, -0.262] },
      { geo: slab(0.06, 0.03, 0.2, 0.012), colour: COPPER, at: [0, -0.04, -0.13], turn: [-0.16, 0, 0] },
    ]),
};

const HULL = 0x3a2f45;
const PLATE = 0x5a4560;
const DARK = 0x1c1826;
const RED = 0xff2a3c;
const HOT = 0xff5a6a;

/** Hostile machines: dark violet hulls, red light. `glow` is drawn unlit. */
export const hollow: Record<string, { body: () => THREE.BufferGeometry; glow: () => THREE.BufferGeometry }> = {
  mite: {
    body: () =>
      assemble([
        { geo: gem(1), colour: PLATE, size: [0.9, 0.7, 1.3] },
        ...both([
          { geo: cone(0.3, 1.9, 3), colour: HULL, at: [1, 0.35, 0.5], turn: [0.7, 0, -1.05] },
          { geo: cone(0.22, 1.4, 3), colour: DARK, at: [0.8, -0.5, 0.4], turn: [0.8, 0, -2.1] },
        ]),
      ]),
    glow: () => assemble([{ geo: gem(0.42), colour: HOT, at: [0, 0.05, -0.95] }, { geo: gem(0.26), colour: RED, at: [0, 0, 1.2] }]),
  },
  interceptor: {
    body: () =>
      assemble([
        { geo: cone(0.75, 4.4, 4), colour: PLATE, at: [0, 0, -0.7], turn: [-Math.PI / 2, Math.PI / 4, 0], size: [1, 1, 1] },
        { geo: box(0.9, 0.8, 1.4), colour: HULL, at: [0, 0, 1.6] },
        ...both([
          { geo: cone(0.55, 3.2, 3), colour: HULL, at: [1.5, 0.2, 1.5], turn: [0.75, 0, -1.35], size: [1, 1, 0.3] },
          { geo: cone(0.3, 1.8, 3), colour: DARK, at: [0.6, -0.9, 1.6], turn: [0.9, 0, -2.7], size: [1, 1, 0.4] },
        ]),
      ]),
    glow: () => assemble([{ geo: gem(0.4), colour: RED, at: [0, 0, 2.4], size: [1, 1, 1.6] }, { geo: box(0.12, 0.14, 2.2), colour: HOT, at: [0, 0.5, -0.4], turn: [-0.17, 0, 0] }]),
  },
  lancer: {
    body: () =>
      assemble([
        { geo: hoop(1.9, 0.26, 8), colour: PLATE },
        { geo: new THREE.IcosahedronGeometry(0.85, 0), colour: HULL },
        { geo: cone(0.3, 2.2, 6, 0.22), colour: DARK, at: [0, 0, -1.3], turn: [Math.PI / 2, 0, 0] },
        ...[0, 1, 2, 3].map((i) => ({
          geo: box(0.2, 1.3, 0.3),
          colour: HULL,
          at: [Math.sin((i * Math.PI) / 2) * 1.3, Math.cos((i * Math.PI) / 2) * 1.3, 0] as Triple,
          turn: [0, 0, (-i * Math.PI) / 2] as Triple,
        })),
      ]),
    glow: () => assemble([{ geo: gem(0.36), colour: HOT, at: [0, 0, -2.35] }, { geo: hoop(1.55, 0.06, 8), colour: RED }]),
  },
  siege: {
    body: () =>
      assemble([
        { geo: box(4.6, 3.2, 6.4), colour: HULL, at: [0, 0, 0.6] },
        // Armour at the front, open vents at the back.
        { geo: box(6.4, 5, 0.9), colour: PLATE, at: [0, 0, -3.2], turn: [0, 0, 0] },
        { geo: box(4.4, 6.8, 0.8), colour: PLATE, at: [0, 0, -3.7] },
        ...both([
          { geo: box(1, 4.4, 5.6), colour: PLATE, at: [3.2, 0, -0.6], turn: [0, -0.16, 0] },
          { geo: cone(0.8, 5, 4), colour: DARK, at: [2.8, -2.4, 2], turn: [0.4, 0, 2.7] },
        ]),
      ]),
    glow: () =>
      assemble([
        { geo: box(3.4, 0.5, 0.3), colour: HOT, at: [0, 0.8, 3.85] },
        { geo: box(3.4, 0.5, 0.3), colour: HOT, at: [0, -0.1, 3.85] },
        { geo: box(3.4, 0.5, 0.3), colour: HOT, at: [0, -1, 3.85] },
        { geo: box(2.6, 0.22, 0.2), colour: RED, at: [0, 0.6, -4.15] },
        { geo: gem(0.9), colour: RED, at: [0, -2.4, 0.4] },
      ]),
  },
  warden: {
    body: () =>
      assemble([
        { geo: hoop(10, 1.3, 12), colour: PLATE },
        { geo: hoop(7.4, 0.5, 6), colour: DARK, turn: [0, 0, 0.5] },
        { geo: new THREE.IcosahedronGeometry(3.6, 0), colour: HULL, at: [0, 0, 1] },
        ...Array.from({ length: 6 }, (_, i) => {
          const a = (i * Math.PI) / 3;
          return [
            { geo: cone(1.3, 7.5, 4), colour: HULL, at: [Math.sin(a) * 12.5, Math.cos(a) * 12.5, 1.5] as Triple, turn: [0.45, 0, -a] as Triple },
            { geo: box(0.9, 5.4, 1), colour: DARK, at: [Math.sin(a) * 6.6, Math.cos(a) * 6.6, 0.4] as Triple, turn: [0, 0, -a] as Triple },
          ];
        }).flat(),
      ]),
    glow: () =>
      assemble([
        { geo: new THREE.IcosahedronGeometry(2.3, 0), colour: HOT, at: [0, 0, -2.1] },
        { geo: hoop(8.6, 0.16, 24), colour: RED, at: [0, 0, -0.6] },
        { geo: hoop(11, 0.14, 24), colour: RED, at: [0, 0, -1] },
      ]),
  },
  pylon: {
    body: () => assemble([{ geo: gem(1.7), colour: PLATE, size: [1, 1.9, 1] }, { geo: hoop(2.7, 0.24, 6), colour: HULL, turn: [Math.PI / 2, 0, 0] }]),
    glow: () => assemble([{ geo: gem(1), colour: HOT, size: [1.2, 0.6, 1.8] }, { geo: hoop(2.3, 0.1, 6), colour: RED, turn: [Math.PI / 2, 0, 0] }]),
  },
};

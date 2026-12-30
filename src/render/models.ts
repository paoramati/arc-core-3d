// Every model, built from simple solids. Models face -Z.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Triple = [number, number, number];
interface Part {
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

/** Merges parts into one mesh with colours baked in, so a model costs one draw call. */
export function assemble(parts: Part[]): THREE.BufferGeometry {
  const all = parts.map(({ geo, colour, at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(...size),
      ),
    );
    g.deleteAttribute("uv");
    g.computeVertexNormals();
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

const IVORY = 0xf2ead8;
const SHADE = 0xb9b2a6;
const ORANGE = 0xf08a24;
const JOINT = 0x2b2f3a;

/** The Kestrel. The core sits on the spine, where the player can always see it. */
export const kestrel = {
  torso: () =>
    assemble([
      { geo: cone(0.42, 0.85, 6, 0.62), colour: IVORY, at: [0, 0.35, 0], size: [1, 1, 0.72] },
      { geo: cone(0.36, 0.4, 6, 0.4), colour: JOINT, at: [0, -0.2, 0], size: [1, 1, 0.75] },
      { geo: box(0.5, 0.26, 0.42), colour: IVORY, at: [0, -0.42, 0] },
      { geo: box(0.2, 0.62, 0.16), colour: JOINT, at: [0, 0.32, 0.4] },
      // Head: a hawk's profile, crest swept back.
      { geo: cone(0.2, 0.42, 5, 0.13), colour: IVORY, at: [0, 0.98, -0.02], size: [1, 1, 1.15] },
      { geo: cone(0.1, 0.36, 4), colour: ORANGE, at: [0, 0.96, -0.3], turn: [-1.75, 0.78, 0] },
      { geo: cone(0.09, 0.62, 3), colour: ORANGE, at: [0, 1.18, 0.24], turn: [1.15, 0, 0] },
      ...both([
        { geo: box(0.36, 0.24, 0.5), colour: ORANGE, at: [0.68, 0.68, 0.02], turn: [0, 0, -0.35] },
        { geo: box(0.22, 0.5, 0.14), colour: SHADE, at: [0.27, 0.34, 0.36], turn: [0.1, 0, 0.18] },
      ]),
    ]),
  core: () => assemble([{ geo: new THREE.CylinderGeometry(0.17, 0.17, 0.1, 6), colour: 0xffffff, at: [0, 0.42, 0.5], turn: [Math.PI / 2, 0, 0] }]),
  visor: () => assemble(both([{ geo: box(0.13, 0.045, 0.05), colour: 0xffffff, at: [0.09, 1.0, -0.21], turn: [0, -0.35, 0.2] }])),
  arm: () =>
    assemble([
      { geo: box(0.17, 0.42, 0.19), colour: JOINT, at: [0, -0.2, 0] },
      { geo: cone(0.17, 0.56, 5, 0.12), colour: IVORY, at: [0, -0.6, 0], turn: [Math.PI, 0, 0] },
      { geo: box(0.1, 0.44, 0.22), colour: ORANGE, at: [0.1, -0.58, 0.03] },
      { geo: box(0.14, 0.16, 0.18), colour: JOINT, at: [0, -0.94, 0] },
    ]),
  leg: () =>
    assemble([
      { geo: cone(0.15, 0.55, 5, 0.21), colour: IVORY, at: [0, -0.28, 0] },
      { geo: box(0.17, 0.16, 0.2), colour: JOINT, at: [0, -0.6, 0] },
      { geo: cone(0.23, 0.6, 5, 0.14), colour: IVORY, at: [0, -0.92, 0.03] },
      { geo: box(0.08, 0.5, 0.2), colour: ORANGE, at: [0, -0.9, 0.2], turn: [0.12, 0, 0] },
      { geo: cone(0.17, 0.16, 6, 0.21), colour: JOINT, at: [0, -1.28, 0.03] },
    ]),
  /** One feather of the wing. Three a side fan out in boost. */
  vane: () =>
    assemble([
      { geo: box(0.06, 0.06, 0.3), colour: JOINT, at: [0.05, 0, 0] },
      { geo: cone(0.19, 1.5, 3), colour: IVORY, at: [0.78, 0, 0.05], turn: [0, 0, -Math.PI / 2], size: [1, 1, 0.24] },
      { geo: cone(0.11, 0.6, 3), colour: ORANGE, at: [1.28, 0.02, 0.05], turn: [0, 0, -Math.PI / 2], size: [1, 1, 0.34] },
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

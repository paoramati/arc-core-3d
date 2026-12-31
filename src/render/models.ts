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

/** A thin shell turned inside out. Only its far side shows, which reads as an inked edge. */
function shell(g: THREE.BufferGeometry, width: number, ink: THREE.Color) {
  const pos = g.getAttribute("position");
  const normal = g.getAttribute("normal");
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
  for (let i = 0; i < pos.count; i++) {
    const n = sum.get(key(i)) ?? new THREE.Vector3();
    sum.set(key(i), n.add(new THREE.Vector3().fromBufferAttribute(normal, i)));
  }
  const out = g.clone();
  const p = out.getAttribute("position");
  const n = out.getAttribute("normal");
  const c = out.getAttribute("color");
  for (let i = 0; i < pos.count; i += 3)
    [0, 2, 1].forEach((from, to) => {
      const away = sum.get(key(i + from))!.clone().normalize();
      p.setXYZ(i + to, pos.getX(i + from) + away.x * width, pos.getY(i + from) + away.y * width, pos.getZ(i + from) + away.z * width);
      n.setXYZ(i + to, -away.x, -away.y, -away.z);
      c.setXYZ(i + to, ink.r, ink.g, ink.b);
    });
  return out;
}

/** Merges parts into one mesh with colours baked in, so a model costs one draw call, outline included. */
export function assemble(parts: Part[], outline = 0, ink = 0x000000): THREE.BufferGeometry {
  const all = parts.flatMap(({ geo, colour, at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] }) => {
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
    return outline ? [g, shell(g, outline, new THREE.Color(ink))] : [g];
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

const BLACK = 0x2a2c36;
const COAL = 0x14151c;
const ORANGE = 0xff6a13;
const STEEL = 0x5b606e;
const INK = 0x050508;
const EDGE = 0.016;
const ink = (parts: Part[]) => assemble(parts, EDGE, INK);

/** The Kestrel: close-fitting black plate, orange seams. The core sits on the spine, where the player can always see it. */
export const kestrel = {
  torso: () =>
    ink([
      // Chest, ribs, waist and hips, each a tapered shell that follows the body.
      { geo: cone(0.25, 0.4, 8, 0.4), colour: BLACK, at: [0, 0.54, 0], size: [1, 1, 0.62] },
      { geo: cone(0.19, 0.3, 8, 0.25), colour: BLACK, at: [0, 0.2, 0], size: [1, 1, 0.72] },
      { geo: cone(0.2, 0.14, 8, 0.185), colour: COAL, at: [0, -0.01, 0], size: [1, 1, 0.76] },
      { geo: cone(0.17, 0.26, 8, 0.25), colour: BLACK, at: [0, -0.2, 0], size: [1, 1, 0.74] },
      { geo: cone(0.36, 0.12, 8, 0.12), colour: BLACK, at: [0, 0.8, 0], size: [1, 1, 0.6] },
      // Spine.
      { geo: box(0.1, 0.62, 0.09), colour: STEEL, at: [0, 0.36, 0.22] },
      ...both([
        { geo: box(0.035, 0.27, 0.05), colour: ORANGE, at: [0.13, 0.56, -0.225], turn: [0.14, 0, 0.55] },
        { geo: box(0.03, 0.2, 0.05), colour: ORANGE, at: [0.22, 0.5, -0.19], turn: [0.14, 0, 0.55] },
        { geo: box(0.025, 0.24, 0.05), colour: ORANGE, at: [0.17, 0.16, -0.09], turn: [0, 0, -0.2] },
        { geo: box(0.03, 0.2, 0.18), colour: ORANGE, at: [0.215, -0.19, 0], turn: [0, 0, -0.3] },
        // Flush back jets either side of the core.
        { geo: cone(0.085, 0.3, 6, 0.06), colour: STEEL, at: [0.17, 0.4, 0.22], turn: [-0.3, 0, 0.12] },
      ]),
      // Neck and head: narrow, swept back.
      { geo: cone(0.09, 0.14, 6, 0.08), colour: COAL, at: [0, 0.89, 0.02] },
      { geo: cone(0.115, 0.17, 8, 0.14), colour: BLACK, at: [0, 1.0, -0.01], size: [0.88, 1, 1.12] },
      { geo: cone(0.14, 0.14, 8, 0.07), colour: BLACK, at: [0, 1.15, 0.01], size: [0.88, 1, 1.12] },
      { geo: cone(0.075, 0.22, 4), colour: COAL, at: [0, 0.98, -0.16], turn: [-1.9, 0.78, 0], size: [1, 1, 0.8] },
      ...both([{ geo: cone(0.035, 0.34, 3), colour: ORANGE, at: [0.095, 1.13, 0.14], turn: [1.2, 0.14, 0] }]),
    ]),
  core: () => assemble([{ geo: new THREE.CylinderGeometry(0.1, 0.1, 0.05, 4), colour: 0xffffff, at: [0, 0.5, 0.275], turn: [Math.PI / 2, 0, 0], size: [0.7, 1, 1.9] }]),
  /** Four red eyes, two a side, stacked and slanted. */
  eyes: () =>
    assemble(
      both([
        { geo: box(0.095, 0.022, 0.03), colour: 0xffffff, at: [0.075, 1.055, -0.145], turn: [0, -0.5, 0.3] },
        { geo: box(0.055, 0.016, 0.03), colour: 0xffffff, at: [0.085, 1.005, -0.14], turn: [0, -0.5, 0.3] },
      ]),
    ),
  shoulder: () =>
    ink([
      { geo: new THREE.IcosahedronGeometry(0.165, 1), colour: BLACK, at: [0.02, 0, 0], size: [1, 1.05, 1] },
      { geo: box(0.03, 0.2, 0.2), colour: ORANGE, at: [0.165, 0.0, 0], turn: [0, 0, -0.12] },
      { geo: cone(0.06, 0.07, 6, 0.045), colour: STEEL, at: [0.03, 0.02, 0.15], turn: [-Math.PI / 2, 0, 0] },
    ]),
  upperArm: () => ink([{ geo: cone(0.075, 0.42, 7, 0.105), colour: COAL, at: [0, -0.21, 0] }]),
  forearm: () =>
    ink([
      { geo: cone(0.075, 0.44, 7, 0.115), colour: BLACK, at: [0, -0.22, 0] },
      { geo: box(0.025, 0.36, 0.07), colour: ORANGE, at: [0.1, -0.19, 0.01], turn: [0, 0, -0.09] },
      { geo: cone(0.09, 0.06, 7, 0.085), colour: STEEL, at: [0, -0.44, 0] },
    ]),
  /** Palm, four fingers and a thumb. `curl` 0 is open, 1 is a fist. */
  hand: (curl: number) => {
    const fingers = [-0.045, -0.015, 0.015, 0.045].flatMap((z, i): Part[] => {
      const long = [0.085, 0.1, 0.095, 0.075][i]!;
      const bend = 0.18 + curl * 1.35;
      const y = -0.135 - (Math.cos(bend) * long) / 2;
      const x = -Math.sin(bend) * long * 0.5;
      const tipBend = bend + 0.2 + curl * 1.1;
      return [
        { geo: box(0.026, long, 0.024), colour: BLACK, at: [x, y, z], turn: [0, 0, -bend] },
        {
          geo: box(0.022, long * 0.8, 0.02),
          colour: STEEL,
          at: [x * 2 - Math.sin(tipBend) * long * 0.4, -0.135 - Math.cos(bend) * long - Math.cos(tipBend) * long * 0.4, z],
          turn: [0, 0, -tipBend],
        },
      ];
    });
    return assemble(
      [
        { geo: box(0.055, 0.13, 0.125), colour: BLACK, at: [0, -0.075, 0] },
        { geo: box(0.02, 0.08, 0.08), colour: ORANGE, at: [0.034, -0.07, 0] },
        { geo: box(0.028, 0.1, 0.03), colour: STEEL, at: [-0.025, -0.1, -0.085], turn: [0.6, 0, -curl * 0.6] },
        ...fingers,
      ],
      EDGE * 0.6,
      INK,
    );
  },
  thigh: () =>
    ink([
      { geo: cone(0.105, 0.56, 8, 0.155), colour: BLACK, at: [0, -0.28, 0] },
      { geo: box(0.025, 0.36, 0.06), colour: ORANGE, at: [0.135, -0.26, 0], turn: [0, 0, -0.09] },
    ]),
  shin: () =>
    ink([
      { geo: new THREE.IcosahedronGeometry(0.105, 1), colour: STEEL, at: [0, 0, -0.01] },
      // Calf: fuller at the back, tight at the ankle.
      { geo: cone(0.075, 0.5, 8, 0.125), colour: BLACK, at: [0, -0.33, 0.015], size: [0.92, 1, 1.12] },
      { geo: box(0.05, 0.34, 0.03), colour: ORANGE, at: [0, -0.27, -0.118], turn: [-0.08, 0, 0] },
      { geo: cone(0.05, 0.16, 6, 0.035), colour: STEEL, at: [0, -0.3, 0.14], turn: [-0.2, 0, 0] },
    ]),
  /** Boot with a heel, an arch and a toe. Points down when flying. */
  foot: () =>
    ink([
      { geo: cone(0.085, 0.1, 7, 0.078), colour: STEEL, at: [0, -0.01, 0] },
      { geo: box(0.125, 0.09, 0.14), colour: BLACK, at: [0, -0.09, 0.035] },
      { geo: box(0.13, 0.075, 0.19), colour: BLACK, at: [0, -0.1, -0.11], turn: [-0.16, 0, 0] },
      { geo: box(0.115, 0.05, 0.09), colour: STEEL, at: [0, -0.12, -0.235] },
      { geo: box(0.05, 0.02, 0.16), colour: ORANGE, at: [0, -0.055, -0.115], turn: [-0.16, 0, 0] },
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

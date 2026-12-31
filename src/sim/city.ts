// Meridian: where the buildings are, and what touching them means.
import type { Box, City, V3 } from "../types.ts";
import { buildHarbour, buildLandmarks } from "./places.ts";
import { clamp, random, v } from "./vec.ts";

const PITCH = 64; // distance between city blocks
const ISLAND = 285;
export const SPIRE_TOP = 205;

export function buildCity(seed = 11): City {
  const rng = { s: seed };
  const r = (lo: number, hi: number) => lo + random(rng) * (hi - lo);
  const boxes: Box[] = [
    { min: v(-15, 0, -15), max: v(15, 34, 15), kind: "spire" },
    { min: v(-9, 34, -9), max: v(9, 150, 9), kind: "spire" },
    { min: v(-4, 150, -4), max: v(4, SPIRE_TOP, 4), kind: "spire" },
  ];
  const tops = new Map<string, { h: number; w: number; d: number }>();
  const joined = new Set<string>();
  const block = (cx: number, cz: number, w: number, d: number, h: number) => {
    // Taller towers step inwards, so there are ledges and gaps to fly around.
    const tiers = h > 80 ? 3 : h > 48 ? 2 : 1;
    let y = 0;
    for (let i = 0; i < tiers; i++) {
      const top = i === tiers - 1 ? h : (h * (i + 1)) / tiers + r(-6, 6);
      const k = 1 - i * 0.2;
      boxes.push({
        min: v(cx - (w * k) / 2, y, cz - (d * k) / 2),
        max: v(cx + (w * k) / 2, top, cz + (d * k) / 2),
        kind: "tower",
      });
      y = top;
    }
  };
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const cx = i * PITCH;
      const cz = j * PITCH;
      const away = Math.hypot(cx, cz);
      if (Math.abs(i) + Math.abs(j) < 2 || away > ISLAND || random(rng) < 0.07) continue;
      const tall = clamp(1.15 - away / 330, 0.2, 1);
      if (random(rng) < 0.68) {
        const w = r(26, 40);
        const d = r(26, 40);
        const h = r(34, 60) + tall * r(10, 68);
        block(cx, cz, w, d, h);
        tops.set(`${i},${j}`, { h, w, d });
      } else {
        for (const [ox, oz] of [[-13, -13], [13, -13], [-13, 13], [13, 13]] as const) {
          if (random(rng) < 0.85) block(cx + ox, cz + oz, r(12, 17), r(12, 17), r(16, 42) + tall * 22);
        }
      }
    }
  }
  // Sky bridges join some neighbouring towers. You can fly under them.
  for (const [key, a] of tops) {
    const [i, j] = key.split(",").map(Number) as [number, number];
    for (const [di, dj] of [[1, 0], [0, 1]] as const) {
      const b = tops.get(`${i + di},${j + dj}`);
      if (!b || random(rng) > 0.4) continue;
      const y = Math.min(a.h, b.h) * 0.3;
      if (y < 14) continue;
      joined.add(key).add(`${i + di},${j + dj}`);
      const cx = i * PITCH;
      const cz = j * PITCH;
      boxes.push(
        di
          ? { min: v(cx + a.w / 2 - 2, y, cz - 3), max: v(cx + PITCH - b.w / 2 + 2, y + 4, cz + 3), kind: "bridge" }
          : { min: v(cx - 3, y, cz + a.d / 2 - 2), max: v(cx + 3, y + 4, cz + PITCH - b.d / 2 + 2), kind: "bridge" },
      );
    }
  }
  // Some of the towers that stand alone are round. They only ever lose width, so nothing gets in the way of a mission.
  for (const [key] of tops) {
    const [i, j] = key.split(",").map(Number) as [number, number];
    if (joined.has(key) || (i * 7 + j * 5 + 70) % 5 > 2) continue;
    for (const b of boxes) {
      if (b.kind !== "tower" || (b.min.x + b.max.x) / 2 !== i * PITCH || Math.abs((b.min.z + b.max.z) / 2 - j * PITCH) > 0.01) continue;
      const half = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
      Object.assign(b, { round: true, min: v(i * PITCH - half, b.min.y, j * PITCH - half), max: v(i * PITCH + half, b.max.y, j * PITCH + half) });
    }
  }
  boxes.push(...buildLandmarks(), ...buildHarbour());
  return { boxes };
}

/** The nearest point of a building to `p`, which is `p` itself when it is inside. */
function closest({ min, max, round }: Box, p: V3): V3 {
  const y = clamp(p.y, min.y, max.y);
  if (!round) return v(clamp(p.x, min.x, max.x), y, clamp(p.z, min.z, max.z));
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const out = Math.hypot(p.x - cx, p.z - cz);
  const k = Math.min(1, (max.x - min.x) / 2 / (out || 1));
  return out < 1e-9 ? v(cx, y, cz) : v(cx + (p.x - cx) * k, y, cz + (p.z - cz) * k);
}

/** Pushes a sphere out of the ground and buildings, and removes only the speed going into them. */
export function collide(city: City, pos: V3, vel: V3, r: number): boolean {
  let touched = false;
  const push = (nx: number, ny: number, nz: number, depth: number) => {
    pos.x += nx * depth;
    pos.y += ny * depth;
    pos.z += nz * depth;
    const into = vel.x * nx + vel.y * ny + vel.z * nz;
    if (into < 0) {
      vel.x -= nx * into;
      vel.y -= ny * into;
      vel.z -= nz * into;
    }
    touched = true;
  };
  for (let pass = 0; pass < 2; pass++) {
    for (const box of city.boxes) {
      const { min, max } = box;
      if (pos.x < min.x - r || pos.x > max.x + r || pos.z < min.z - r || pos.z > max.z + r) continue;
      if (pos.y < min.y - r || pos.y > max.y + r) continue;
      const near = closest(box, pos);
      const dx = pos.x - near.x;
      const dy = pos.y - near.y;
      const dz = pos.z - near.z;
      const d = Math.hypot(dx, dy, dz);
      if (d >= r) continue;
      if (d > 1e-6) {
        push(dx / d, dy / d, dz / d, r - d);
        continue;
      }
      // The centre is inside: leave by the nearest face.
      const faces: [number, number, number, number][] = [[0, 1, 0, max.y - pos.y]];
      if (box.round) {
        const x = pos.x - (min.x + max.x) / 2;
        const z = pos.z - (min.z + max.z) / 2;
        const out = Math.hypot(x, z);
        faces.push([out ? x / out : 1, 0, out ? z / out : 0, (max.x - min.x) / 2 - out]);
      } else faces.push([-1, 0, 0, pos.x - min.x], [1, 0, 0, max.x - pos.x], [0, 0, -1, pos.z - min.z], [0, 0, 1, max.z - pos.z]);
      if (min.y > r * 2) faces.push([0, -1, 0, pos.y - min.y]);
      const out = faces.reduce((a, b) => (b[3] < a[3] ? b : a));
      push(out[0], out[1], out[2], out[3] + r);
    }
    if (pos.y < r) push(0, 1, 0, r - pos.y);
  }
  return touched;
}

/** How far along a to b the first wall or the ground is: 0 to 1, or 1 when the way is clear. */
export function castRay(city: City, a: V3, b: V3, pad = 0, hit?: { box: Box | null }): number {
  let best = 1;
  if (hit) hit.box = null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  if (b.y < pad && dy < 0) best = clamp((pad - a.y) / dy, 0, 1);
  for (const box of city.boxes) {
    let near = 0;
    let far = best;
    const axis = (o: number, d: number, lo: number, hi: number) => {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) far = -1;
        return;
      }
      const t1 = (lo - o) / d;
      const t2 = (hi - o) / d;
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
    };
    axis(a.x, dx, box.min.x - pad, box.max.x + pad);
    if (far < near) continue;
    axis(a.z, dz, box.min.z - pad, box.max.z + pad);
    if (box.round && far >= near) {
      // Where the line enters and leaves the circle, seen from above.
      const x = a.x - (box.min.x + box.max.x) / 2;
      const z = a.z - (box.min.z + box.max.z) / 2;
      const radius = (box.max.x - box.min.x) / 2 + pad;
      const flat = dx * dx + dz * dz;
      const half = x * dx + z * dz;
      const inside = x * x + z * z - radius * radius;
      const root = half * half - flat * inside;
      if (flat < 1e-9 ? inside > 0 : root < 0) continue;
      if (flat >= 1e-9) {
        near = Math.max(near, (-half - Math.sqrt(root)) / flat);
        far = Math.min(far, (-half + Math.sqrt(root)) / flat);
      }
    }
    if (far < near) continue;
    axis(a.y, dy, box.min.y - pad, box.max.y + pad);
    if (far < near || near >= best) continue;
    best = near;
    if (hit) hit.box = box;
  }
  return best;
}

export const canSee = (city: City, a: V3, b: V3) => castRay(city, a, b) >= 1;

export function nearestWall(city: City, p: V3): number {
  let best = Infinity;
  for (const box of city.boxes) {
    const near = closest(box, p);
    best = Math.min(best, (p.x - near.x) ** 2 + (p.y - near.y) ** 2 + (p.z - near.z) ** 2);
  }
  return Math.sqrt(best);
}

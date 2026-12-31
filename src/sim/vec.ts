import type { V3 } from "../types.ts";

export const v = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const add = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 1e-6 ? scale(a, 1 / l) : v(0, 0, -1);
};
export const mix = (a: V3, b: V3, t: number): V3 => add(scale(a, 1 - t), b, t);
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Moves `a` in place by `vel` over `dt`. */
export function advance(a: V3, vel: V3, dt: number) {
  a.x += vel.x * dt;
  a.y += vel.y * dt;
  a.z += vel.z * dt;
}

/** Yaw 0 looks along -Z. Positive pitch looks up. */
export const forward = (yaw: number, pitch: number): V3 => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});
export const rightOf = (yaw: number): V3 => ({ x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) });

/** Distance from point p to the segment ab. */
export function segmentDistance(p: V3, a: V3, b: V3) {
  const ab = sub(b, a);
  const t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1);
  return dist(p, add(a, ab, t));
}

/** Seeded random number from 0 up to 1. */
export function random(rng: { s: number }) {
  rng.s = (rng.s + 0x6d2b79f5) | 0;
  let t = Math.imul(rng.s ^ (rng.s >>> 15), 1 | rng.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// What the suit is pointing at.
import { WEAPONS } from "../data/tuning.ts";
import type { Enemy, Game } from "../types.ts";
import { canSee, castRay } from "./city.ts";
import { eyePosition } from "./flight.ts";
import { add, clamp, dist, dot, forward, len, sub } from "./vec.ts";

export const missileSlots = (g: Game) => [4, 4, 5, 6, 6][g.marks.missiles] ?? 4;

export function acquire(g: Game) {
  const { suit } = g;
  const eye = eyePosition(g);
  const look = forward(suit.yaw, suit.pitch);
  const cone = (g.tuning.lockAngle * Math.PI) / 180;
  const seen: { e: Enemy; angle: number }[] = [];
  for (const e of g.enemies) {
    const to = sub(e.pos, eye);
    const d = len(to);
    if (d > WEAPONS.range || dot(sub(e.pos, suit.pos), look) <= 0) continue;
    // Big targets are easier to lock: measure to their edge, not their centre.
    const angle = Math.max(0, Math.acos(clamp(dot(to, look) / d, -1, 1)) - Math.atan(e.r / d) * 0.6);
    if (angle < cone * 2.4 && canSee(g.city, suit.pos, e.pos)) seen.push({ e, angle });
  }
  seen.sort((a, b) => a.angle - b.angle);

  // Shielded Wardens are poor targets. Prefer anything else in the cone.
  const inCone = seen.filter((s) => s.angle < cone);
  const best = inCone.find((s) => s.e.state !== "shielded") ?? inCone[0];
  const held = seen.find((s) => s.e.id === g.lock);
  const keep = held && held.angle < cone * 1.35 && held.e.state !== "shielded";
  if (!keep || (best && best.angle < held.angle * 0.55 - 0.01)) g.lock = best?.e.id ?? 0;
  g.missileLocks = seen
    .filter((s) => s.e.state !== "shielded")
    .slice(0, missileSlots(g))
    .map((s) => s.e.id);

  // Where the reticle lands: the first drone or wall along the view.
  const end = add(eye, look, 400);
  let reach = 400 * castRay(g.city, eye, end);
  for (const { e } of seen) {
    const along = dot(sub(e.pos, eye), look);
    if (along > 0 && along < reach && dist(add(eye, look, along), e.pos) < e.r + 0.5) reach = along;
  }
  g.aim = add(eye, look, Math.max(reach, g.tuning.cameraDistance + 12));
}

export const find = (g: Game, id: number) => (id ? g.enemies.find((e) => e.id === id) : undefined);

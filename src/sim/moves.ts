// Acrobatics: roll, flip, rise and comet.
import { DT, MOVES } from "../data/tuning.ts";
import type { Game, MoveKind, V3 } from "../types.ts";
import { canSee } from "./city.ts";
import { emit } from "./events.ts";
import { find } from "./targeting.ts";
import { add, dist, dot, forward, len, mix, norm, rightOf, scale, sub, v } from "./vec.ts";
import { blast, damage, power } from "./weapons.ts";

/** Different moves in a row build flow, which raises damage. Repeating one only keeps it alive. */
function build(g: Game, kind: MoveKind) {
  const s = g.suit;
  if (kind !== s.lastMove || s.flow === 0) s.flow = Math.min(MOVES.flowMax, s.flow + 1);
  s.flowTime = MOVES.flowTime;
  s.lastMove = kind;
}

/** Dodging a hit that would have landed pays energy and flow, once per dodge. */
export function perfect(g: Game) {
  const s = g.suit;
  s.evade = 0;
  s.energy = Math.min(100, s.energy + MOVES.perfectEnergy);
  s.flow = Math.min(MOVES.flowMax, s.flow + 1);
  s.flowTime = MOVES.flowTime;
  emit(g, "perfect", s.pos);
}

/** The locked drone, or else the nearest one ahead, so strikes can chain faster than the lock updates. */
function prey(g: Game, look: V3) {
  const s = g.suit;
  const locked = find(g, g.lock);
  const near = g.enemies
    .filter((e) => e.hp > 0 && dist(e.pos, s.pos) < MOVES.cometRange && dot(norm(sub(e.pos, s.pos)), look) > 0.6)
    .sort((a, b) => dist(a.pos, s.pos) - dist(b.pos, s.pos));
  return [locked, ...near].find((e) => e && dist(e.pos, s.pos) < MOVES.cometRange && canSee(g.city, s.pos, e.pos));
}

export function startMove(g: Game, kind: MoveKind, look: V3) {
  const s = g.suit;
  if (s.move || s.moveCool > 0) return;
  let target = 0;
  let dir: V3;
  const flat = norm(v(look.x, 0, look.z));
  if (kind === "comet") {
    const foe = prey(g, look);
    // Nothing to hit: climb instead, so the same flick always does something.
    if (!foe) return startMove(g, "rise", look);
    target = foe.id;
    dir = norm(sub(foe.pos, s.pos));
  } else if (kind === "flip") dir = scale(flat, -1);
  else if (kind === "rise") dir = v(0, 1, 0);
  else dir = scale(rightOf(s.yaw), kind === "rollRight" ? 1 : -1);
  const rule = MOVES[kind === "rollLeft" || kind === "rollRight" ? "roll" : kind];
  const again = kind === s.lastMove && s.flowTime > 0;
  s.move = { kind, time: 0, length: rule.length, dir, target };
  s.moveCool = rule.length + MOVES.cooldown + (again ? MOVES.repeatRest : 0);
  s.dashTime = 0;
  s.invuln = Math.max(s.invuln, rule.invuln);
  s.evade = rule.invuln;
  build(g, kind);
  emit(g, kind === "rollLeft" || kind === "rollRight" ? "roll" : kind, s.pos);
}

export function runMove(g: Game) {
  const s = g.suit;
  const m = s.move!;
  m.time += DT;
  const t = Math.min(1, m.time / m.length);
  if (m.kind === "flip") {
    // Swings through the reversal instead of stopping dead.
    const goal = scale(m.dir, MOVES.flip.speed);
    s.vel = mix(s.vel, add(goal, v(0, 1, 0), 16 * (1 - t)), 0.13);
  } else if (m.kind === "rise") {
    s.vel = mix(s.vel, v(s.vel.x * 0.98, MOVES.rise.speed * (1 - t * 0.55), s.vel.z * 0.98), 0.3);
  } else if (m.kind === "comet") {
    strike(g);
  } else {
    // Keep the speed you had and slide sideways across it.
    const along = add(s.vel, m.dir, -dot(s.vel, m.dir));
    s.vel = add(along, m.dir, MOVES.roll.speed * Math.sin(Math.PI * (0.25 + 0.7 * t)));
    deflect(g);
  }
  if (t >= 1) s.move = null;
}

function strike(g: Game) {
  const s = g.suit;
  const m = s.move!;
  const foe = find(g, m.target);
  s.invuln = Math.max(s.invuln, MOVES.comet.invuln);
  if (foe) m.dir = norm(mix(m.dir, norm(sub(foe.pos, s.pos)), 0.4));
  s.vel = mix(s.vel, scale(m.dir, MOVES.comet.speed), 0.3);
  if (!foe || dist(foe.pos, s.pos) > foe.r + 3.2) return;
  const at = add(foe.pos, m.dir, -foe.r);
  damage(g, foe, MOVES.cometDamage * power(g), m.dir, at);
  blast(g, at, 7, 18 * power(g));
  emit(g, "strike", at, foe.r);
  // Spring off the target. A kill readies the next move at once, so strikes can chain.
  s.vel = add(scale(m.dir, -24), v(0, 1, 0), 34);
  s.move = null;
  s.moveCool = foe.hp <= 0 ? 0 : MOVES.cooldown;
  if (foe.hp <= 0) s.dashCool = 0;
  s.invuln = 0.25;
}

/** A roll bats nearby orbs back at whoever is closest. */
function deflect(g: Game) {
  const s = g.suit;
  g.orbs = g.orbs.filter((o) => {
    if (dist(o.pos, s.pos) > MOVES.deflectRadius) return true;
    let foe = g.enemies[0];
    for (const e of g.enemies) if (e.state !== "shielded" && dist(e.pos, o.pos) < dist(foe!.pos, o.pos)) foe = e;
    const dir = foe ? norm(sub(foe.pos, o.pos)) : norm(len(o.vel) ? scale(o.vel, -1) : forward(s.yaw, s.pitch));
    g.bolts.push({ pos: o.pos, vel: scale(dir, 190), life: 1.2, damage: MOVES.deflectDamage * power(g), target: foe?.id ?? 0 });
    emit(g, "deflect", o.pos);
    if (s.evade > 0) perfect(g);
    return false;
  });
}

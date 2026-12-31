// Everything the suit fires.
import { DT, ENEMIES, MOVES, WEAPONS } from "../data/tuning.ts";
import { MISSIONS } from "../data/missions.ts";
import type { Enemy, Game, Input, V3 } from "../types.ts";
import { castRay } from "./city.ts";
import { emit, say } from "./events.ts";
import { find, missileSlots } from "./targeting.ts";
import { add, advance, copy, dist, dot, forward, len, mix, norm, random, rightOf, scale, segmentDistance, sub, v } from "./vec.ts";

export const power = (g: Game) => (1 + g.stats.output / 100) * (1 + g.suit.flow * MOVES.flowDamage);
const rate = (g: Game) => 1 + g.stats.cycle / 100;

/** Hits a drone. `from` is the direction the shot travels, which matters for Siege armour. */
export function damage(g: Game, e: Enemy, amount: number, from: V3 | null, at: V3 = e.pos) {
  if (e.hp <= 0) return;
  if (e.state === "shielded") {
    if (from) emit(g, "shield", at);
    return;
  }
  const front = e.kind === "siege" && from && dot(from, e.face) < -0.25;
  e.hp -= amount * (front ? 0.35 : 1);
  if (e.flash < 0.03) e.flash = 0.09;
  if (from) emit(g, front ? "armour" : "hit", at, 1, e.kind);
  if (e.hp <= 0) kill(g, e);
}

function kill(g: Game, e: Enemy) {
  emit(g, "kill", e.pos, e.r, e.kind);
  g.tally.kills++;
  if (MISSIONS[g.mission]?.quarry?.kind === e.kind) g.kills++;
  let left = ENEMIES[e.kind].cells;
  while (left > 0) {
    const value = left >= 12 ? 4 : left >= 6 ? 2 : 1;
    left -= value;
    const out = v(random(g.rng) - 0.5, random(g.rng) - 0.2, random(g.rng) - 0.5);
    g.cells.push({ pos: copy(e.pos), vel: scale(norm(out), 8 + random(g.rng) * 10), value, age: 0 });
  }
}

export function blast(g: Game, pos: V3, radius: number, amount: number) {
  for (const e of g.enemies) {
    const d = dist(e.pos, pos) - e.r;
    if (d < radius) damage(g, e, amount * (1 - Math.max(0, d) / (radius * 1.6)), null);
  }
}

/** Aim ahead of a moving target so the bolt meets it. */
export function lead(from: V3, target: V3, vel: V3, speed: number): V3 {
  let t = dist(from, target) / speed;
  t = dist(from, add(target, vel, t)) / speed;
  return add(target, vel, t);
}

/** Roughly where an outstretched hand is. 1 is the right, -1 the left. */
function handPosition(g: Game, hand: number): V3 {
  const s = g.suit;
  return add(add(add(s.pos, rightOf(s.yaw), hand * 0.6), forward(s.yaw, s.pitch), 1.4), v(0, 0.95, 0));
}

export function shoot(g: Game, input: Input) {
  const s = g.suit;
  const target = find(g, g.lock);
  const side = rightOf(s.yaw);

  s.boltCool -= DT;
  if ((input.fire || (input.autoFire && target)) && s.boltCool <= 0 && !g.lance.on) {
    s.boltCool = WEAPONS.boltEvery / rate(g);
    s.boltSide = s.boltSide === 1 ? -1 : 1;
    const hands = g.marks.bolts >= 3 ? [1, -1] : [s.boltSide];
    for (const hand of hands) {
      const from = handPosition(g, hand);
      const to = target ? lead(from, target.pos, target.vel, WEAPONS.boltSpeed) : g.aim;
      g.bolts.push({
        pos: from,
        vel: scale(norm(sub(to, from)), WEAPONS.boltSpeed),
        life: WEAPONS.range / WEAPONS.boltSpeed,
        damage: WEAPONS.boltDamage * power(g) * (g.marks.bolts >= 2 ? 1.3 : 1) * (hands.length > 1 ? 0.72 : 1),
        target: target?.id ?? 0,
      });
      emit(g, "bolt", from, hand);
    }
  }

  lance(g, input, target);

  s.missileCool = Math.max(0, s.missileCool - DT * rate(g));
  if (input.missile) {
    if (s.missileCool > 0 || !g.missileLocks.length) emit(g, "deny", s.pos);
    else {
      s.missileCool = WEAPONS.missileCooldown * (g.marks.missiles >= 3 ? 0.75 : 1);
      const locks = g.missileLocks;
      const total = missileSlots(g) * (g.marks.missiles >= 4 ? 2 : 1);
      for (let i = 0; i < total; i++) {
        const spread = i - (total - 1) / 2;
        const out = add(add(scale(side, spread * 0.5), forward(s.yaw, s.pitch), 0.4), v(0, 1, 0), 0.9);
        g.missiles.push({
          id: g.nextId++,
          pos: add(s.pos, side, Math.sign(spread || 1) * 0.8),
          vel: add(scale(norm(out), 34), s.vel, 0.5),
          age: -i * 0.03,
          target: locks[i % locks.length]!,
        });
      }
      emit(g, "missile", s.pos);
    }
  }
}

function lance(g: Game, input: Input, target: Enemy | undefined) {
  const s = g.suit;
  if (s.overheated && s.energy >= WEAPONS.lanceRestart) s.overheated = false;
  g.lance.on = input.lance && !s.overheated && s.energy > 0;
  if (!g.lance.on) {
    s.energyWait -= DT;
    if (s.energyWait <= 0) s.energy = Math.min(100, s.energy + g.tuning.energyRegen * rate(g) * DT);
    return;
  }
  s.energyWait = 0.5;
  s.energy -= WEAPONS.lanceDrain * (g.marks.lance >= 3 ? 0.7 : 1) * DT;
  if (s.energy <= 0) {
    s.energy = 0;
    s.overheated = true;
    emit(g, "overheat", s.pos);
    say(g, "Core drained. Skim a tower to recharge.");
  }
  const from = handPosition(g, 1);
  // The lock bends the beam gently on to its target.
  const dir = norm(mix(norm(sub(g.aim, from)), norm(sub(target?.pos ?? g.aim, from)), target ? 0.85 : 0));
  const end = add(from, dir, WEAPONS.range);
  const to = mix(from, end, castRay(g.city, from, end));
  g.lance.from = from;
  g.lance.to = to;
  const width = WEAPONS.lanceWidth * (g.marks.lance >= 2 ? 1.8 : 1);
  const dps = WEAPONS.lanceDps * power(g) * (g.marks.lance >= 2 ? 1.35 : 1);
  for (const e of g.enemies) {
    if (segmentDistance(e.pos, from, to) > e.r + width) continue;
    const alive = e.hp > 0;
    if (e.state === "shielded" && Math.floor(g.time * 8) !== Math.floor((g.time - DT) * 8)) emit(g, "shield", e.pos);
    damage(g, e, dps * DT, null);
    if (alive && e.hp <= 0 && g.marks.lance >= 4) s.energy = Math.min(100, s.energy + 9);
  }
}

export function moveShots(g: Game) {
  g.bolts = g.bolts.filter((b) => {
    b.life -= DT;
    if (b.life <= 0) return false;
    const target = find(g, b.target);
    if (target) {
      const want = norm(sub(lead(b.pos, target.pos, target.vel, WEAPONS.boltSpeed), b.pos));
      const now = norm(b.vel);
      if (dot(want, now) > 0.7) b.vel = scale(norm(mix(now, want, 0.12)), WEAPONS.boltSpeed);
    }
    const from = copy(b.pos);
    advance(b.pos, b.vel, DT);
    const hit = g.enemies.find((e) => e.hp > 0 && segmentDistance(e.pos, from, b.pos) < e.r + 0.7);
    const wall = castRay(g.city, from, b.pos);
    if (hit && (wall >= 1 || dist(from, hit.pos) - hit.r < wall * dist(from, b.pos))) {
      const at = add(hit.pos, norm(b.vel), -hit.r);
      damage(g, hit, b.damage, norm(b.vel), at);
      if (g.marks.bolts >= 4) blast(g, at, 5, b.damage * 0.5);
      return false;
    }
    if (wall < 1) {
      emit(g, "crash", mix(from, b.pos, wall), 0.4);
      return false;
    }
    return true;
  });

  g.missiles = g.missiles.filter((m) => {
    m.age += DT;
    if (m.age < 0) return true;
    let target = find(g, m.target);
    if (!target) {
      const next = g.missileLocks.length ? find(g, g.missileLocks[m.id % g.missileLocks.length]!) : undefined;
      if (next) m.target = next.id;
      target = next;
    }
    const speed = Math.min(WEAPONS.missileSpeed, len(m.vel) + 110 * DT);
    let dir = norm(m.vel);
    if (target && m.age > 0.18) {
      const want = norm(sub(lead(m.pos, target.pos, target.vel, speed), m.pos));
      dir = norm(mix(dir, want, Math.min(0.35, 0.05 + m.age * 0.12)));
    }
    m.vel = scale(dir, speed);
    const from = copy(m.pos);
    advance(m.pos, m.vel, DT);
    const hit = g.enemies.find((e) => e.hp > 0 && segmentDistance(e.pos, from, m.pos) < e.r + 1);
    if (!hit && castRay(g.city, from, m.pos) >= 1 && m.age < 5) return true;
    emit(g, "boom", m.pos, 1);
    blast(g, m.pos, WEAPONS.missileSplash, WEAPONS.missileDamage * power(g));
    return false;
  });
}

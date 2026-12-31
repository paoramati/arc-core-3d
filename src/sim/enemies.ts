// The Hollow: how each drone thinks.
import { DT, ENEMIES, FLIGHT } from "../data/tuning.ts";
import type { Box, Enemy, EnemyKind, Game, V3 } from "../types.ts";
import { canSee, castRay, collide } from "./city.ts";
import { emit, say } from "./events.ts";
import { perfect } from "./moves.ts";
import { blast, lead } from "./weapons.ts";
import { add, advance, clamp, copy, dist, dot, len, mix, norm, random, scale, sub, v } from "./vec.ts";

const ORB_SPEED = 60;
const REACH = 150; // drones further than this from the suit go for the Spire

export function spawn(g: Game, kind: EnemyKind, pos: V3, slot = 0): Enemy {
  const base = ENEMIES[kind];
  const hp = base.hp * (kind === "warden" || kind === "pylon" ? 1 : 1 + g.done.length * 0.14);
  const e: Enemy = {
    id: g.nextId++,
    kind,
    pos: copy(pos),
    vel: v(),
    face: norm(sub(g.suit.pos, pos)),
    hp,
    maxHp: hp,
    r: base.r,
    state: "move",
    timer: 0,
    cool: 0.6 + random(g.rng) * 1.2,
    flash: 0,
    slot,
  };
  g.enemies.push(e);
  if (kind === "warden") raisePylons(g, e);
  return e;
}

export function hurtSuit(g: Game, amount: number, from: V3) {
  const s = g.suit;
  if (g.phase !== "wave" || s.hp <= 0) return;
  if (s.invuln > 0) {
    emit(g, "evade", s.pos);
    if (s.evade > 0) perfect(g);
    return;
  }
  if (g.tuning.invulnerable) return;
  s.hp -= amount;
  s.sinceHurt = 0;
  s.invuln = 0.12;
  if (!s.move) s.vel = add(s.vel, norm(sub(s.pos, from)), amount * FLIGHT.knock);
  g.tally.hits++;
  emit(g, "hurt", from, amount);
  if (s.hp > 0 && s.hp < 30 + g.stats.hull * 0.3 && s.hp + amount >= 30 + g.stats.hull * 0.3) say(g, "Integrity critical. Break away.", true);
}

export function hurtSpire(g: Game, amount: number) {
  if (g.phase !== "wave" || g.tuning.invulnerable) return;
  const { spire } = g;
  spire.hp = Math.max(0, spire.hp - amount);
  const left = spire.hp / spire.maxHp;
  const step = left < 0.25 ? 3 : left < 0.5 ? 2 : left < 0.85 ? 1 : 0;
  if (step > spire.warned) {
    spire.warned = step;
    say(g, ["", "They are draining the Spire.", "Spire at half power.", "The Spire is nearly dark. Get back there."][step]!, step > 1);
    emit(g, "spire", v(0, 100, 0));
  }
}

/** Steers towards a point, going over or around whatever is in the way. */
function seek(g: Game, e: Enemy, goal: V3, speed: number, grip = 3) {
  const to = sub(goal, e.pos);
  const d = len(to);
  let dir = norm(to);
  const hit: { box: Box | null } = { box: null };
  const probe = add(e.pos, dir, Math.min(34, d));
  if (castRay(g.city, e.pos, probe, e.r + 1, hit) < 1 && hit.box) {
    const { min, max } = hit.box;
    if (max.y - e.pos.y < 34) dir = norm(v(dir.x * 0.35, 1, dir.z * 0.35));
    else {
      // Follow the wall in whichever direction is closer to the goal.
      const nx = e.pos.x - clamp(e.pos.x, min.x, max.x);
      const nz = e.pos.z - clamp(e.pos.z, min.z, max.z);
      const alongX = Math.abs(nz) > Math.abs(nx);
      const middle = alongX ? (min.x + max.x) / 2 : (min.z + max.z) / 2;
      const own = alongX ? e.pos.x : e.pos.z;
      const turn = own >= middle ? 1 : -1;
      dir = norm(add(alongX ? v(turn, 0.35, 0) : v(0, 0.35, turn), norm(v(nx, 0, nz)), 0.25));
    }
  } else if (hit.box === null && e.pos.y < 6) dir = norm(add(dir, v(0, 1, 0), 0.5));
  const want = scale(dir, speed * Math.min(1, d / 6));
  for (const o of g.enemies) {
    if (o === e || o.kind === "warden") continue;
    const gap = dist(o.pos, e.pos);
    const room = (o.r + e.r) * 1.7;
    if (gap < room && gap > 0.01) Object.assign(want, add(want, sub(e.pos, o.pos), ((room - gap) / gap) * 5));
  }
  e.vel = mix(e.vel, want, 1 - Math.exp(-grip * DT));
}

function turnTo(e: Enemy, point: V3, perSecond: number) {
  e.face = norm(mix(e.face, norm(sub(point, e.pos)), 1 - Math.exp(-perSecond * DT)));
}

function touch(g: Game, e: Enemy, amount: number): boolean {
  if (dist(e.pos, g.suit.pos) > e.r + FLIGHT.radius + 0.5) return false;
  hurtSuit(g, amount, e.pos);
  return true;
}

function fireOrb(g: Game, from: V3, dir: V3, damage: number, speed = ORB_SPEED) {
  g.orbs.push({ pos: copy(from), vel: scale(dir, speed), life: 5, damage });
}

/** Flies to the Spire and feeds on it. */
function feed(g: Game, e: Enemy, speed: number, radius: number, height: number) {
  const a = Math.atan2(e.pos.z, e.pos.x);
  const close = Math.hypot(e.pos.x, e.pos.z) < radius + 5 && e.pos.y < 150;
  const swing = close ? a + 0.25 : a;
  seek(g, e, v(Math.cos(swing) * radius, close ? e.pos.y : height, Math.sin(swing) * radius), close ? speed * 0.25 : speed);
  e.state = close ? "drain" : "move";
  if (close) hurtSpire(g, ENEMIES[e.kind].drain * DT);
}

const think: Record<EnemyKind, (g: Game, e: Enemy) => void> = {
  mite(g, e) {
    const s = g.suit;
    const base = ENEMIES.mite;
    if (dist(e.pos, s.pos) > REACH) {
      feed(g, e, base.speed, 22, 40 + (e.id % 9) * 11);
      turnTo(e, v(0, e.pos.y, 0), 5);
      return;
    }
    e.state = "move";
    const wobble = v(Math.sin(g.time * 3 + e.id) * 5, Math.cos(g.time * 2.3 + e.id * 2) * 4, Math.sin(g.time * 2.7 + e.id * 3) * 5);
    const near = clamp(dist(e.pos, s.pos) / 40, 0, 1);
    seek(g, e, add(s.pos, wobble, near), e.cool > 0 ? base.speed * 0.6 : base.speed, 2.6);
    turnTo(e, s.pos, 8);
    if (e.cool <= 0 && touch(g, e, base.damage)) {
      e.cool = 1.1;
      e.vel = scale(norm(sub(e.pos, s.pos)), 42);
    }
  },

  interceptor(g, e) {
    const s = g.suit;
    const base = ENEMIES.interceptor;
    const d = dist(e.pos, s.pos);
    if (e.state === "aim") {
      e.vel = scale(e.vel, 0.9);
      // The line follows you, then stops moving just before the charge. That is the moment to dash.
      if (e.timer > 0.26) turnTo(e, add(s.pos, s.vel, 0.3), 14);
      if (e.timer <= 0) {
        e.state = "charge";
        e.timer = 0.8;
        emit(g, "charge", e.pos);
      }
    } else if (e.state === "charge") {
      e.vel = scale(e.face, 125);
      if (touch(g, e, base.damage) || e.timer <= 0) {
        e.state = "move";
        e.cool = 1.9;
      }
    } else if (e.state === "stunned") {
      e.vel = scale(e.vel, 0.92);
      if (e.timer <= 0) e.state = "move";
    } else if (d > REACH * 1.25) {
      feed(g, e, base.speed, 26, 70);
    } else {
      e.state = "move";
      const around = add(s.pos, norm(v(Math.cos(e.id * 2.4 + g.time * 0.5), 0.35, Math.sin(e.id * 2.4 + g.time * 0.5))), 42);
      seek(g, e, around, base.speed);
      turnTo(e, s.pos, 5);
      if (e.cool <= 0 && d < 78 && canSee(g.city, e.pos, s.pos)) {
        e.state = "aim";
        e.timer = 0.85;
        emit(g, "aim", e.pos);
      }
    }
  },

  lancer(g, e) {
    const s = g.suit;
    const base = ENEMIES.lancer;
    const d = dist(e.pos, s.pos);
    const sees = d < REACH && canSee(g.city, e.pos, s.pos);
    if (e.state === "aim") {
      e.vel = scale(e.vel, 0.94);
      turnTo(e, s.pos, 9);
      if (e.timer <= 0) {
        e.state = "move";
        e.cool = 2.3;
        const at = lead(e.pos, s.pos, s.vel, ORB_SPEED);
        const dir = norm(sub(at, e.pos));
        const side = norm(v(-dir.z, 0, dir.x));
        for (const k of [-0.07, 0, 0.07]) fireOrb(g, add(e.pos, dir, e.r), norm(add(dir, side, k)), base.damage);
        emit(g, "orb", e.pos);
      }
    } else if (d > REACH) {
      feed(g, e, base.speed, 34, 60);
    } else {
      e.state = "move";
      const away = norm(sub(e.pos, s.pos));
      const side = v(-away.z, 0.1, away.x);
      const goal = add(add(s.pos, away, 68), side, e.id % 2 ? 26 : -26);
      goal.y = clamp(goal.y, 14, 160);
      seek(g, e, goal, base.speed);
      turnTo(e, s.pos, 6);
      if (sees && e.cool <= 0) {
        e.state = "aim";
        e.timer = 0.7;
        emit(g, "aim", e.pos);
      }
    }
  },

  siege(g, e) {
    feed(g, e, ENEMIES.siege.speed, 44, 78);
    if (e.state === "drain") e.vel = scale(e.vel, 0.9);
    turnTo(e, g.suit.pos, 0.55); // slow enough to fly round
    if (e.cool <= 0 && touch(g, e, ENEMIES.siege.damage)) e.cool = 1;
  },

  warden(g, e) {
    const base = ENEMIES.warden;
    const a = Math.atan2(e.pos.z, e.pos.x) + 0.12;
    const goal = v(Math.cos(a) * 118, 152 + Math.sin(g.time * 0.4) * 8, Math.sin(a) * 118);
    e.vel = mix(e.vel, scale(norm(sub(goal, e.pos)), base.speed), 1 - Math.exp(-DT));
    turnTo(e, g.suit.pos, 1.2);
    hurtSpire(g, base.drain * DT);
    if (e.state === "shielded" && !g.enemies.some((o) => o.kind === "pylon" && o.hp > 0)) {
      e.state = "exposed";
      e.timer = 11;
      e.cool = 3;
      emit(g, "pylons", e.pos, 3);
      say(g, "Shield down. Burn it.");
    } else if (e.state === "exposed" && e.timer <= 0) raisePylons(g, e);
    if (touch(g, e, base.damage)) g.suit.vel = scale(norm(sub(g.suit.pos, e.pos)), 60);
    if (e.cool <= 0) {
      const rage = e.hp < e.maxHp * 0.4 ? 0.65 : 1;
      e.cool = 3.6 * rage;
      e.slot++;
      const dir = norm(sub(lead(e.pos, g.suit.pos, g.suit.vel, 50), e.pos));
      const side = norm(v(-dir.z, 0, dir.x));
      const up = norm(v(-dir.y * dir.x, 1 - dir.y * dir.y, -dir.y * dir.z));
      const from = add(e.pos, dir, 9);
      if (e.slot % 2) {
        // An opening ring. The gap in the middle is safe only if you hold still, so keep moving.
        for (let i = 0; i < 18; i++) {
          const t = (i / 18) * Math.PI * 2;
          const wide = i % 2 ? 0.1 : 0.24;
          fireOrb(g, from, norm(add(add(dir, side, Math.cos(t) * wide), up, Math.sin(t) * wide)), base.damage, 50);
        }
      } else for (let i = -3; i <= 3; i++) fireOrb(g, from, norm(add(dir, side, i * 0.06)), base.damage, 66);
      emit(g, "orb", e.pos, 2);
    }
  },

  pylon(g, e) {
    const boss = g.enemies.find((o) => o.kind === "warden");
    if (!boss) {
      e.hp = 0;
      return;
    }
    const t = g.time * 0.7 + (e.slot * Math.PI * 2) / 3;
    const goal = add(boss.pos, v(Math.cos(t) * 21, Math.sin(t * 1.3) * 7, Math.sin(t) * 21));
    e.vel = scale(sub(goal, e.pos), 5);
    e.face = norm(sub(e.pos, boss.pos));
  },
};

function raisePylons(g: Game, boss: Enemy) {
  boss.state = "shielded";
  for (let i = 0; i < 3; i++) spawn(g, "pylon", boss.pos, i);
  emit(g, "pylons", boss.pos, 1);
}

export function moveEnemies(g: Game) {
  for (const e of [...g.enemies]) {
    if (e.hp <= 0) continue;
    e.timer -= DT;
    e.cool -= DT;
    e.flash = Math.max(0, e.flash - DT);
    think[e.kind](g, e);
    advance(e.pos, e.vel, DT);
    if (e.kind === "pylon" || e.kind === "warden") continue;
    if (collide(g.city, e.pos, e.vel, e.r) && e.state === "charge") {
      // Lure one into a tower and it knocks itself silly.
      e.state = "stunned";
      e.timer = 1.6;
      e.cool = 2.2;
      e.hp -= 10;
      emit(g, "crash", e.pos, 2);
      if (e.hp <= 0) e.hp = 1;
    }
  }
  if (g.suit.dashTime > 0 && g.marks.thrusters >= 3) blast(g, g.suit.pos, 9, 260 * DT * (1 + g.stats.output / 100));
  g.enemies = g.enemies.filter((e) => e.hp > 0);
}

export function moveOrbs(g: Game) {
  g.orbs = g.orbs.filter((o) => {
    o.life -= DT;
    const from = copy(o.pos);
    advance(o.pos, o.vel, DT);
    const rel = sub(o.pos, g.suit.pos);
    if (dot(rel, rel) < (FLIGHT.radius + 0.7) ** 2) {
      hurtSuit(g, o.damage, from);
      return false;
    }
    if (castRay(g.city, from, o.pos) < 1) {
      emit(g, "crash", o.pos, 0.5);
      return false;
    }
    return o.life > 0;
  });
}

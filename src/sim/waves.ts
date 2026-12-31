// Waves arriving, cells, levels, and moving between phases.
import { DT, FLIGHT, MAX_ENEMIES, SUIT_HP, TRACTOR } from "../data/tuning.ts";
import { xpForLevel } from "../data/upgrades.ts";
import { WAVES } from "../data/waves.ts";
import type { EnemyKind, Game, V3 } from "../types.ts";
import { rollPicks, stockShop } from "./armory.ts";
import { nearestWall } from "./city.ts";
import { spawn } from "./enemies.ts";
import { emit, say } from "./events.ts";
import { add, advance, dist, len, mix, norm, random, scale, sub, v } from "./vec.ts";

export const maxHp = (g: Game) => SUIT_HP + g.stats.hull;

export function startWave(g: Game, index: number) {
  const wave = WAVES[index]!;
  g.wave = index;
  g.waveTime = 0;
  g.spawnClocks = wave.groups.map((group) => group.first);
  g.phase = "wave";
  g.suit.energy = 100;
  g.suit.overheated = false;
  g.suit.missileCool = 0;
  g.suit.invuln = 1;
  g.suit.evade = 0;
  g.suit.move = null;
  emit(g, "wave", g.suit.pos);
  say(g, wave.brief);
}

function spawnPoint(g: Game, kind: EnemyKind, turn: number): V3 {
  const s = g.suit.pos;
  for (let i = 0; i < 40; i++) {
    const a = random(g.rng) * Math.PI * 2;
    let p: V3;
    if (kind === "siege") p = v(Math.cos(a + turn * Math.PI) * 235, 70 + random(g.rng) * 40, Math.sin(a + turn * Math.PI) * 235);
    else if (kind === "warden") p = v(Math.cos(a) * 118, 152, Math.sin(a) * 118);
    else {
      const d = 75 + random(g.rng) * 60;
      p = v(s.x + Math.cos(a) * d, 22 + random(g.rng) * 100, s.z + Math.sin(a) * d);
    }
    if (Math.hypot(p.x, p.z) > FLIGHT.airRadius - 20) continue;
    if (dist(p, s) >= 45 && nearestWall(g.city, p) > 8) return p;
  }
  return v(s.x > 0 ? -90 : 90, 175, s.z > 0 ? -90 : 90);
}

export function runWave(g: Game) {
  const wave = WAVES[g.wave]!;
  g.waveTime += DT;
  wave.groups.forEach((group, i) => {
    if (g.waveTime < g.spawnClocks[i]!) return;
    g.spawnClocks[i]! += group.every;
    if (wave.length && g.waveTime > wave.length - 4) return;
    const centre = spawnPoint(g, group.kind, 0);
    for (let n = 0; n < group.count; n++) {
      if (g.enemies.length + g.portals.length >= MAX_ENEMIES) return;
      // Mites arrive as a pack. Everything else picks its own place.
      const pos = group.kind === "mite" ? add(centre, v((n % 3) * 6 - 6, Math.floor(n / 3) * 6, (n % 2) * 5)) : n ? spawnPoint(g, group.kind, n) : centre;
      g.portals.push({ pos, kind: group.kind, timer: 1.5 + n * 0.08 });
    }
    emit(g, "portal", centre);
  });
  g.portals = g.portals.filter((p) => {
    p.timer -= DT;
    if (p.timer > 0) return true;
    spawn(g, p.kind, p.pos);
    return false;
  });

  if (g.suit.hp <= 0 || g.spire.hp <= 0) {
    g.phase = "gameover";
    g.lance.on = false;
    emit(g, "lose", g.suit.hp <= 0 ? g.suit.pos : v(0, 120, 0), 4);
    return;
  }
  const bossDown = !wave.length && g.waveTime > 4 && !g.portals.some((p) => p.kind === "warden") && !g.enemies.some((e) => e.kind === "warden");
  if (bossDown || (wave.length && g.waveTime >= wave.length)) endWave(g);
}

export function endWave(g: Game) {
  for (const e of g.enemies) emit(g, "kill", e.pos, e.r * 0.6, e.kind);
  // Cells left in the sky are not wasted. They double pickups next wave.
  g.bonus += g.cells.reduce((sum, c) => sum + c.value, 0);
  g.enemies = [];
  g.orbs = [];
  g.bolts = [];
  g.missiles = [];
  g.cells = [];
  g.portals = [];
  g.lance.on = false;
  g.suit.flow = 0;
  g.lock = 0;
  g.missileLocks = [];
  if (g.wave >= WAVES.length - 1) {
    g.phase = "victory";
    emit(g, "win", g.suit.pos, 4);
    return;
  }
  g.suit.hp = Math.min(maxHp(g), g.suit.hp + maxHp(g) * 0.4);
  g.wallet += 8 + g.wave * 2;
  emit(g, "level", g.suit.pos);
  if (g.pendingLevels > 0) {
    g.phase = "levelup";
    g.picks = rollPicks(g);
  } else openShop(g);
}

export function openShop(g: Game) {
  g.phase = "shop";
  g.rerolls = 0;
  stockShop(g);
}

export function gain(g: Game, value: number) {
  const extra = Math.min(g.bonus, value);
  g.bonus -= extra;
  const total = value + extra;
  g.wallet += total;
  g.xp += total;
  g.tally.cells += total;
  while (g.xp >= xpForLevel(g.level)) {
    g.xp -= xpForLevel(g.level);
    g.level++;
    g.pendingLevels++;
    emit(g, "level", g.suit.pos);
  }
}

export function moveCells(g: Game) {
  const range = TRACTOR * (1 + g.stats.tractor / 100);
  const s = g.suit;
  g.cells = g.cells.filter((c) => {
    c.age += DT;
    const to = sub(s.pos, c.pos);
    const d = len(to);
    if (d < 3) {
      gain(g, c.value);
      emit(g, "cell", s.pos);
      return false;
    }
    if (c.age > 0.35 && d < range) c.vel = mix(c.vel, scale(norm(to), 60 + len(s.vel)), 0.14);
    else c.vel = scale(c.vel, 0.96);
    advance(c.pos, c.vel, DT);
    if (c.pos.y < 2) c.pos.y = 2;
    return true;
  });
}

/** Repair ticks all the time. */
export function mend(g: Game) {
  g.suit.hp = Math.min(maxHp(g), g.suit.hp + g.stats.repair * DT);
}

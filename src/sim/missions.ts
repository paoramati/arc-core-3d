// Free flight between missions, and the rules for starting, winning and losing one.
import { DT } from "../data/tuning.ts";
import { DOWNED_COST, HOLD, MISSIONS, type Mission } from "../data/missions.ts";
import type { City, Game, V3 } from "../types.ts";
import { rollPicks } from "./armory.ts";
import { nearestWall } from "./city.ts";
import { hurtSpire } from "./enemies.ts";
import { emit, say } from "./events.ts";
import { FINDS } from "./places.ts";
import { random, segmentDistance, v } from "./vec.ts";
import { maxHp, openShop, spawnGroups } from "./waves.ts";

const BEACON_REACH = 13;
const RING_REACH = 12;
const PAD_REACH = 11;
export const BOARD = 3; // most missions on offer at once

export const current = (g: Game): Mission | undefined => MISSIONS[g.mission];

/** Missions on offer now, by index. The Warden always gets a place once it is ready. */
export function board(g: Game): number[] {
  const open = MISSIONS.map((_, i) => i).filter((i) => !g.done.includes(i) && MISSIONS[i]!.needs <= g.done.length);
  const boss = open.filter((i) => MISSIONS[i]!.kind === "boss");
  return [...open.filter((i) => !boss.includes(i)).slice(0, BOARD - boss.length), ...boss];
}

/** The top of the roof nearest a place on the map. */
export function roofNear(city: City, x: number, z: number): V3 {
  let best = v(x, 40, z);
  let near = Infinity;
  for (const b of city.boxes) {
    if (b.kind !== "tower") continue;
    const p = v((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < near - 0.01 || (d < near + 0.01 && p.y > best.y)) [near, best] = [Math.min(d, near), p];
  }
  return best;
}

export const beaconAt = (i: number) => v(MISSIONS[i]!.at[0], 0, MISSIONS[i]!.at[1]);

/** Back to open sky. Nothing hostile, a little salvage to find, and beacons to choose from. */
export function patrol(g: Game) {
  g.phase = "patrol";
  g.mission = -1;
  g.targets = [];
  g.reached = 0;
  g.waveTime = 0;
  g.refused = g.refused ?? -1;
  g.suit.hp = maxHp(g);
  g.suit.energy = 100;
  g.suit.overheated = false;
  for (let i = 0; i < 10; i++) {
    const a = random(g.rng) * Math.PI * 2;
    const d = 60 + random(g.rng) * 200;
    const p = v(Math.cos(a) * d, 24 + random(g.rng) * 90, Math.sin(a) * d);
    if (nearestWall(g.city, p) > 3) g.cells.push({ pos: p, vel: v(), value: 1, age: 0 });
  }
  for (const p of FINDS) if (!g.cells.some((c) => c.pos.x === p.x && c.pos.z === p.z)) g.cells.push({ pos: { ...p }, vel: v(), value: 1, age: 0 });
  const next = board(g);
  const boss = next.some((i) => MISSIONS[i]!.kind === "boss");
  say(g, g.done.length === 0 ? "The columns of light are missions. Fly into one." : boss ? "The Warden is here. Its column is red." : `${next.length === 1 ? "One mission" : `${next.length} missions`} waiting. Take your time.`);
}

/** While flying free: has the player gone into a beacon? */
export function runPatrol(g: Game) {
  const s = g.suit.pos;
  for (const i of board(g)) {
    const b = beaconAt(i);
    const d = Math.hypot(b.x - s.x, b.z - s.z);
    if (i === g.refused) {
      if (d > BEACON_REACH * 2) g.refused = -1;
      continue;
    }
    if (d < BEACON_REACH) {
      g.phase = "brief";
      g.mission = i;
      emit(g, "level", s);
      return;
    }
  }
}

/** Turns the mission down. Its beacon stays quiet until you have flown clear of it. */
export function decline(g: Game) {
  if (g.phase !== "brief") return;
  const was = g.mission;
  patrol(g);
  g.refused = was;
}

/** After a failure: spend what you earned, then back to the city. */
export function regroup(g: Game) {
  if (g.phase !== "failed") return;
  g.refused = g.mission;
  debrief(g);
}

/** Leaves a mission part-way. It costs nothing but the time. */
export function abandon(g: Game) {
  if (g.phase !== "wave") return;
  const was = g.mission;
  burnOut(g);
  patrol(g);
  g.refused = was;
}

function debrief(g: Game) {
  if (g.pendingLevels > 0) {
    g.phase = "levelup";
    g.picks = rollPicks(g);
  } else openShop(g);
}

export function accept(g: Game) {
  if (g.phase === "brief" || g.phase === "failed") startMission(g, g.mission);
}

export function startMission(g: Game, index: number) {
  const m = MISSIONS[index]!;
  clearSky(g);
  g.mission = index;
  g.phase = "wave";
  g.waveTime = 0;
  g.kills = 0;
  g.reached = 0;
  g.hold = 0;
  g.why = "";
  g.spireStart = g.spire.hp;
  g.spawnClocks = m.groups.map((group) => group.first);
  g.targets = m.rings ? m.rings.map(([x, y, z]) => v(x, y, z)) : (m.pads ?? []).map(([x, z]) => roofNear(g.city, x, z));
  Object.assign(g.suit, { hp: maxHp(g), energy: 100, overheated: false, missileCool: 0, invuln: 1, evade: 0, move: null });
  emit(g, "wave", g.suit.pos);
  say(g, m.brief);
}

/** One line on what is left to do. */
export function objective(g: Game): string {
  const m = current(g);
  if (!m) return "";
  if (m.kind === "race") return `Ring ${Math.min(g.reached + 1, g.targets.length)} of ${g.targets.length}`;
  if (m.kind === "relay") return `Relays ${g.reached} of ${g.targets.length}`;
  if (m.kind === "hunt") return `Destroyed ${Math.min(g.kills, m.quarry!.count)} of ${m.quarry!.count}`;
  if (m.kind === "boss") return "Destroy the Warden";
  return `${Math.max(0, Math.ceil(m.allow! - (g.spireStart - g.spire.hp)))} power to spare`;
}

export function runMission(g: Game) {
  const m = current(g)!;
  g.waveTime += DT;
  spawnGroups(g, m);

  if (g.spire.hp <= 0) {
    g.phase = "gameover";
    g.lance.on = false;
    emit(g, "lose", v(0, 120, 0), 4);
    return;
  }
  if (g.suit.hp <= 0) return fail(g, "The suit gave out.", DOWNED_COST);

  const target = g.targets[g.reached];
  if (m.kind === "race" && target && segmentDistance(target, g.suit.prev, g.suit.pos) < RING_REACH) {
    g.reached++;
    g.suit.energy = Math.min(100, g.suit.energy + 10);
    emit(g, "ring", target, g.reached);
  }
  if (m.kind === "relay") restart(g);

  const out = m.length > 0 && g.waveTime >= m.length;
  const won =
    m.kind === "race" || m.kind === "relay"
      ? g.reached >= g.targets.length
      : m.kind === "hunt"
        ? g.kills >= m.quarry!.count
        : m.kind === "boss"
          ? g.waveTime > 4 && !g.portals.some((p) => p.kind === "warden") && !g.enemies.some((e) => e.kind === "warden")
          : out;
  if (m.allow && g.spireStart - g.spire.hp > m.allow) return fail(g, "The Spire lost too much power.");
  if (won) return complete(g);
  if (out) fail(g, m.kind === "race" ? "Too slow through the rings." : m.kind === "relay" ? "The relays stayed dark." : "Too many got away.");
}

/** Relays can be done in any order. Finished ones move to the front of the list. */
function restart(g: Game) {
  const s = g.suit.pos;
  const i = g.targets.findIndex((p, n) => n >= g.reached && Math.hypot(p.x - s.x, p.z - s.z) < PAD_REACH && s.y > p.y - 2 && s.y < p.y + 14);
  if (i < 0) {
    g.hold = Math.max(0, g.hold - DT * 0.5);
    return;
  }
  const [pad] = g.targets.splice(i, 1);
  g.targets.splice(g.reached, 0, pad!);
  g.hold += DT;
  if (g.hold < HOLD) return;
  g.hold = 0;
  g.reached++;
  emit(g, "ring", pad!, g.reached);
  if (g.reached < g.targets.length) say(g, "Relay up. Next one.");
}

function clearSky(g: Game) {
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
}

function burnOut(g: Game) {
  for (const e of g.enemies) emit(g, "kill", e.pos, e.r * 0.6, e.kind);
  // Cells left in the sky are not wasted. They double later pickups.
  g.bonus += g.cells.reduce((sum, c) => sum + c.value, 0);
  clearSky(g);
}

export function complete(g: Game) {
  const m = current(g)!;
  burnOut(g);
  g.done.push(g.mission);
  if (m.kind === "boss") {
    g.phase = "victory";
    emit(g, "win", g.suit.pos, 4);
    return;
  }
  // Finishing a run early pays a little more.
  g.early = m.kind === "race" || m.kind === "relay" || m.kind === "hunt" ? Math.floor((m.length - g.waveTime) / 4) : 0;
  g.wallet += m.reward + g.early;
  emit(g, "level", g.suit.pos);
  g.why = "";
  debrief(g);
}

export function fail(g: Game, why: string, cost = 0) {
  burnOut(g);
  g.why = why;
  g.failures++;
  g.phase = "wave"; // hurtSpire only counts during a mission
  if (cost) hurtSpire(g, cost);
  g.phase = g.spire.hp > 0 ? "failed" : "gameover";
  emit(g, "lose", g.suit.pos, 2);
}

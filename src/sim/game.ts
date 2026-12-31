// The whole game in one step. Same seed and inputs, same result.
import { DEFAULT_TUNING, DT, SPIRE_HP, SUIT_HP } from "../data/tuning.ts";
import type { Game, Input, Tuning } from "../types.ts";
import { buildCity } from "./city.ts";
import { moveEnemies, moveOrbs } from "./enemies.ts";
import { fly } from "./flight.ts";
import { acquire } from "./targeting.ts";
import { v } from "./vec.ts";
import { complete, patrol, runMission, runPatrol } from "./missions.ts";
import { mend, moveCells } from "./waves.ts";
import { moveShots, shoot } from "./weapons.ts";

const CITY = buildCity();

export const idleInput = (): Input => ({
  moveX: 0, moveY: 0, rise: 0, boost: false, dash: false, fire: false,
  autoFire: false, lance: false, missile: false, move: null, yaw: 0, pitch: 0,
});

export function newGame(seed: number, tuning: Tuning = DEFAULT_TUNING): Game {
  return {
    rng: { s: seed | 0 },
    city: CITY,
    phase: "title",
    time: 0,
    suit: {
      // Opens facing the Spire with the sun behind it.
      pos: v(110, 118, 166), prev: v(110, 118, 166), vel: v(), yaw: 0.585, pitch: 0, mode: "hover",
      hp: SUIT_HP, energy: 100, energyWait: 0, overheated: false, invuln: 0,
      dashTime: 0, dashCool: 0, dashDir: v(0, 0, -1),
      boltCool: 0, boltSide: 1, missileCool: 0, skim: 0, move: null, moveCool: 0, lastMove: null, evade: 0, flow: 0, flowTime: 0, landed: 0, bumped: 0, sinceHurt: 99,
    },
    stats: { hull: 0, output: 0, cycle: 0, speed: 0, tractor: 0, repair: 0 },
    marks: { bolts: 1, lance: 1, missiles: 1, thrusters: 1 },
    spire: { hp: SPIRE_HP, maxHp: SPIRE_HP, warned: 0 },
    mission: -1, done: [], refused: -1, targets: [], reached: 0, hold: 0, kills: 0,
    spireStart: SPIRE_HP, why: "", early: 0, failures: 0, waveTime: 0, spawnClocks: [],
    enemies: [], bolts: [], orbs: [], missiles: [], cells: [], portals: [],
    lance: { on: false, from: v(), to: v() },
    lock: 0, missileLocks: [], aim: v(0, 118, 0),
    wallet: 0, xp: 0, level: 1, pendingLevels: 0, bonus: 0,
    picks: [], offers: [], rerolls: 0,
    tally: { kills: 0, cells: 0, skim: 0, topSpeed: 0, hits: 0 },
    outside: false,
    tuning: { ...tuning },
    events: [],
    nextId: 1,
  };
}

export const begin = (g: Game) => patrol(g);

export function step(g: Game, input: Input) {
  if (g.phase !== "wave" && g.phase !== "patrol") return;
  g.time += DT;
  fly(g, input);
  acquire(g);
  shoot(g, input);
  moveShots(g);
  moveEnemies(g);
  moveOrbs(g);
  moveCells(g);
  mend(g);
  if (g.phase === "patrol") runPatrol(g);
  else runMission(g);
}

export function winMission(g: Game) {
  if (g.phase === "wave") complete(g);
}

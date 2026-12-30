import assert from "node:assert/strict";
import { test } from "node:test";
import { DT, ENEMIES, MAX_ENEMIES } from "../../src/data/tuning.ts";
import { MOD_COST, STATS, rerollCost } from "../../src/data/upgrades.ts";
import { DOWNED_COST, HOLD, MISSIONS } from "../../src/data/missions.ts";
import { buy, choosePick, leaveShop, reroll, toggleLock } from "../../src/sim/armory.ts";
import { begin, idleInput, newGame, step, winMission } from "../../src/sim/game.ts";
import { spawn } from "../../src/sim/enemies.ts";
import { dist } from "../../src/sim/vec.ts";
import { abandon, accept, beaconAt, board, decline, regroup, startMission } from "../../src/sim/missions.ts";
import { nearestWall } from "../../src/sim/city.ts";
import { gain } from "../../src/sim/waves.ts";
import { pilot, play, quiet, run } from "./helpers.mjs";

const shop = (wallet = 500) => {
  const g = quiet();
  winMission(g);
  g.wallet = wallet;
  assert.equal(g.phase, "shop");
  return g;
};

test("every drone is announced by a portal, never on top of the player", () => {
  const g = newGame(5);
  startMission(g, 0);
  g.tuning.invulnerable = true;
  const portals = new Map();
  let known = new Set();
  for (let i = 0; i < 60 * 30; i++) {
    for (const p of g.portals) if (!portals.has(p)) portals.set(p, dist(p.pos, g.suit.pos));
    const count = g.portals.length;
    step(g, idleInput());
    const fresh = g.enemies.filter((e) => !known.has(e.id));
    assert.ok(fresh.length <= count);
    known = new Set(g.enemies.map((e) => e.id));
  }
  assert.ok(portals.size >= 10);
  // Packs spread a few metres round a centre that is at least 45 m away.
  assert.ok(Math.min(...portals.values()) > 35);
});

test("a defence ends on its timer, burns out survivors and banks loose cells", () => {
  const g = quiet();
  g.waveTime = MISSIONS[0].length - DT * 1.5;
  g.cells.push({ pos: { x: 200, y: 50, z: 0 }, vel: { x: 0, y: 0, z: 0 }, value: 6, age: 0 });
  run(g, DT * 3);
  assert.equal(g.phase, "shop");
  assert.equal(g.enemies.length + g.cells.length, 0);
  assert.equal(g.bonus, 6);
  const before = g.wallet;
  gain(g, 4);
  assert.equal(g.wallet, before + 8, "doubled");
  gain(g, 4);
  assert.equal(g.wallet, before + 8 + 6, "until the pool runs dry");
});

test("levels gained in a mission are chosen before the Armory opens", () => {
  const g = quiet();
  gain(g, 30);
  assert.ok(g.pendingLevels >= 1);
  const pending = g.pendingLevels;
  winMission(g);
  assert.equal(g.phase, "levelup");
  for (let i = 0; i < pending; i++) {
    const { stat, rarity } = g.picks[0];
    const was = g.stats[stat];
    assert.equal(new Set(g.picks.map((p) => p.stat)).size, 3);
    choosePick(g, 0);
    assert.equal(g.stats[stat], was + STATS[stat].add[rarity]);
  }
  assert.equal(g.phase, "shop");
});

test("buying charges once, applies once, and is refused without the cells", () => {
  const g = shop();
  const i = g.offers.findIndex((o) => o.type === "mark");
  const { weapon, cost } = g.offers[i];
  assert.ok(buy(g, i));
  assert.equal(g.marks[weapon], 2);
  assert.equal(g.wallet, 500 - cost);
  assert.ok(!buy(g, i));
  assert.equal(g.wallet, 500 - cost);
  const poor = shop(0);
  assert.ok(!buy(poor, 0));
  assert.equal(poor.wallet, 0);
});

test("locked offers survive rerolls and the next mission", () => {
  const g = shop();
  toggleLock(g, 1);
  const kept = g.offers[1];
  reroll(g);
  reroll(g);
  assert.equal(g.wallet, 500 - rerollCost(0) - rerollCost(1));
  assert.equal(g.offers[1], kept);
  leaveShop(g);
  assert.equal(g.phase, "patrol");
  startMission(g, 1);
  winMission(g);
  assert.equal(g.offers[1], kept);
});

test("the shop never offers a finished weapon or the same weapon twice", () => {
  const g = shop();
  Object.assign(g.marks, { bolts: 4, lance: 4 });
  g.wallet = 1e6;
  for (let i = 0; i < 60; i++) {
    const weapons = g.offers.filter((o) => o.type === "mark").map((o) => o.weapon);
    assert.equal(new Set(weapons).size, weapons.length);
    if (i) assert.ok(!weapons.includes("bolts") && !weapons.includes("lance"));
    assert.ok(g.offers.every((o) => o.cost > 0 && (o.type !== "mod" || (o.stat && o.cost === MOD_COST[o.rarity]))));
    reroll(g);
  }
});

test("a damaged Spire offers a repair", () => {
  const g = quiet();
  g.spire.hp = 300;
  winMission(g);
  const i = g.offers.findIndex((o) => o.type === "repair");
  g.wallet = 100;
  assert.ok(buy(g, i));
  assert.equal(g.spire.hp, 550);
});

const flyTo = (g, p) => Object.assign(g.suit.pos, p);
const clear = (g) => (g.spawnClocks = g.spawnClocks.map(() => Infinity));

test("nothing hostile arrives until the player starts a mission", () => {
  const g = newGame(3);
  begin(g);
  run(g, 90, (i) => ({ moveX: Math.sin(i / 60) }));
  assert.equal(g.phase, "patrol");
  assert.equal(g.enemies.length + g.portals.length, 0);
  assert.equal(g.spire.hp, 1000);
});

test("flying into a beacon offers its mission, which can be turned down", () => {
  const g = newGame(3);
  begin(g);
  const [first] = board(g);
  flyTo(g, { ...beaconAt(first), y: 100 });
  run(g, DT);
  assert.equal(g.phase, "brief");
  decline(g);
  flyTo(g, { ...beaconAt(first), y: 100 });
  run(g, 1);
  assert.equal(g.phase, "patrol", "does not nag while you are still inside");
  flyTo(g, { x: 0, y: 150, z: 300 });
  run(g, DT * 2);
  flyTo(g, { ...beaconAt(first), y: 100 });
  run(g, DT * 2);
  assert.equal(g.phase, "brief");
  accept(g);
  assert.equal(g.phase, "wave");
});

test("finishing missions opens more, and the Warden comes last", () => {
  const g = newGame(3);
  begin(g);
  const boss = MISSIONS.findIndex((m) => m.kind === "boss");
  for (let n = 0; n < MISSIONS.length - 1; n++) {
    const on = board(g);
    assert.ok(on.length >= 1 && on.length <= 3, `stuck after ${n}`);
    assert.equal(on.includes(boss), n >= MISSIONS[boss].needs);
    startMission(g, on[0]);
    winMission(g);
    while (g.phase === "levelup") choosePick(g, 0);
    leaveShop(g);
    assert.ok(!board(g).includes(on[0]));
  }
  assert.deepEqual(board(g), [boss]);
});

test("every beacon, ring and relay is somewhere the suit can reach", () => {
  const g = newGame(1);
  for (const [i, m] of MISSIONS.entries()) {
    const { x, z } = beaconAt(i);
    assert.ok(Math.hypot(x, z) < 330, m.name);
    assert.ok(nearestWall(g.city, { x, y: 60, z }) > 5, `${m.name} beacon`);
    startMission(g, i);
    for (const p of g.targets) {
      assert.ok(Math.hypot(p.x, p.z) < 330 && p.y < 200);
      if (m.kind === "race") assert.ok(nearestWall(g.city, p) > 6, `${m.name} ring at ${p.x}, ${p.y}, ${p.z} is ${nearestWall(g.city, p)} from a wall`);
    }
    if (m.kind === "relay") assert.equal(new Set(g.targets.map((p) => `${p.x},${p.z}`)).size, m.pads.length, "relays on different roofs");
  }
});

test("race rings count only in order, and running out of time fails", () => {
  const i = MISSIONS.findIndex((m) => m.kind === "race");
  const g = newGame(1);
  startMission(g, i);
  flyTo(g, g.targets[1]);
  run(g, DT);
  assert.equal(g.reached, 0);
  for (const p of [...g.targets]) {
    flyTo(g, p);
    if (g.phase === "wave") run(g, DT);
  }
  assert.ok(g.done.includes(i));
  startMission(g, i);
  run(g, MISSIONS[i].length + 0.1);
  assert.equal(g.phase, "failed");
  assert.equal(g.spire.hp, 1000, "being slow costs nothing else");
});

test("a relay needs you to stay, in any order", () => {
  const i = MISSIONS.findIndex((m) => m.kind === "relay");
  const g = newGame(1);
  startMission(g, i);
  clear(g);
  const pads = g.targets.map((p) => ({ ...p, y: p.y + 4 }));
  const stay = (p, t) => run(g, t, {}, () => flyTo(g, p));
  stay(pads[2], HOLD * 0.5);
  assert.equal(g.reached, 0);
  stay(pads[2], HOLD * 0.6);
  assert.equal(g.reached, 1);
  stay(pads[2], HOLD * 1.5);
  assert.equal(g.reached, 1, "the same roof does not count twice");
  stay(pads[0], HOLD * 1.1);
  stay(pads[1], HOLD * 1.1);
  assert.ok(g.done.includes(i));
});

test("a hunt counts only its quarry", () => {
  const i = MISSIONS.findIndex((m) => m.quarry?.kind === "siege");
  const g = newGame(1);
  startMission(g, i);
  clear(g);
  const shoot = (kind) => {
    spawn(g, kind, { x: g.suit.pos.x, y: g.suit.pos.y, z: g.suit.pos.z - 40 }).hp = 0.1;
    run(g, 0.5, { fire: true, yaw: 0 });
  };
  shoot("mite");
  assert.equal(g.kills, 0);
  for (let n = 0; n < MISSIONS[i].quarry.count; n++) shoot("siege");
  assert.ok(g.done.includes(i));
});

test("a wrecked suit fails the mission and costs Spire power, but the run goes on", () => {
  const g = quiet();
  g.suit.hp = 0;
  run(g, DT);
  assert.equal(g.phase, "failed");
  assert.equal(g.spire.hp, 1000 - DOWNED_COST);
  accept(g);
  assert.equal(g.phase, "wave");
  assert.equal(g.suit.hp, 100);
});

test("a dark Spire ends the run", () => {
  const g = quiet();
  g.spire.hp = 0;
  run(g, DT);
  assert.equal(g.phase, "gameover");
});

test("a good pilot can finish the campaign on every seed without failing much, and the fight stays within budget", () => {
  let most = 0;
  let steps = 0;
  const start = performance.now();
  for (const seed of [1, 2, 3, 4]) {
    const g = play(seed, (g, i) => (steps++, (most = Math.max(most, g.enemies.length)), pilot(g, i)));
    assert.equal(g.phase, "victory", `seed ${seed} ended after ${g.done.length}: ${g.why}`);
    assert.ok(g.failures <= 1);
  }
  assert.ok(most <= MAX_ENEMIES + 4, "the Warden's pylons may go over");
  assert.ok((performance.now() - start) / steps < 2, "under 2 ms a step");
});

test("a clumsy pilot fails a few times but gets further by regrouping", () => {
  for (const seed of [1, 2, 3, 4]) {
    const g = play(seed, (g, i) => pilot(g, i, true));
    assert.ok(g.failures >= 2, `only ${g.failures} failures`);
    assert.ok(g.done.length >= 6, `only ${g.done.length} missions`);
  }
});

test("failing keeps what you earned, and leaving a mission is free", () => {
  const g = quiet();
  g.wallet = 40;
  g.suit.hp = 0;
  run(g, DT);
  regroup(g);
  assert.equal(g.phase, "shop");
  assert.equal(g.wallet, 40);
  leaveShop(g);
  assert.equal(g.phase, "patrol");
  assert.equal(g.done.length, 0);
  const power = g.spire.hp;
  startMission(g, 0);
  abandon(g);
  assert.equal(g.phase, "patrol");
  assert.equal(g.spire.hp, power);
});

test("a defence cannot be won by flying away", () => {
  const list = MISSIONS.flatMap((m, i) => (m.kind === "defend" && m.needs > 0 ? [i] : []));
  for (const i of list) {
    const g = newGame(2);
    startMission(g, i);
    run(g, MISSIONS[i].length + 1, (n) => ({ boost: true, yaw: n * 0.011, pitch: g.suit.pos.y < 150 ? 0.2 : 0 }));
    assert.ok(g.phase === "failed" || g.phase === "gameover", `${MISSIONS[i].name} ended ${g.phase} with ${g.spire.hp}`);
    assert.ok(ENEMIES.siege.drain > 0);
  }
});

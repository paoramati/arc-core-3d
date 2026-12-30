import assert from "node:assert/strict";
import { test } from "node:test";
import { DT, ENEMIES, MAX_ENEMIES } from "../../src/data/tuning.ts";
import { MOD_COST, STATS, rerollCost } from "../../src/data/upgrades.ts";
import { WAVES } from "../../src/data/waves.ts";
import { buy, choosePick, leaveShop, reroll, toggleLock } from "../../src/sim/armory.ts";
import { begin, idleInput, newGame, skipWave, step } from "../../src/sim/game.ts";
import { dist } from "../../src/sim/vec.ts";
import { gain } from "../../src/sim/waves.ts";
import { pilot, play, quiet, run } from "./helpers.mjs";

const shop = (wallet = 500) => {
  const g = quiet();
  skipWave(g);
  g.wallet = wallet;
  assert.equal(g.phase, "shop");
  return g;
};

test("every drone is announced by a portal, never on top of the player", () => {
  const g = newGame(5);
  begin(g);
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

test("a wave ends on its timer, burns out survivors and banks loose cells", () => {
  const g = quiet();
  g.waveTime = WAVES[0].length - DT * 1.5;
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

test("levels gained in a wave are chosen before the Armory opens", () => {
  const g = quiet();
  gain(g, 30);
  assert.ok(g.pendingLevels >= 1);
  const pending = g.pendingLevels;
  skipWave(g);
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

test("locked offers survive rerolls and the next wave", () => {
  const g = shop();
  toggleLock(g, 1);
  const kept = g.offers[1];
  reroll(g);
  reroll(g);
  assert.equal(g.wallet, 500 - rerollCost(0) - rerollCost(1));
  assert.equal(g.offers[1], kept);
  leaveShop(g);
  assert.equal(g.wave, 1);
  skipWave(g);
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
  skipWave(g);
  const i = g.offers.findIndex((o) => o.type === "repair");
  g.wallet = 100;
  assert.ok(buy(g, i));
  assert.equal(g.spire.hp, 550);
});

test("losing the suit or the Spire ends the run", () => {
  for (const what of ["suit", "spire"]) {
    const g = quiet();
    g[what].hp = 0;
    run(g, DT);
    assert.equal(g.phase, "gameover");
  }
});

test("a good pilot can win every seed, and the fight stays within budget", () => {
  let most = 0;
  let steps = 0;
  const start = performance.now();
  for (const seed of [1, 2, 3, 4]) {
    const g = play(seed, (g, i) => (steps++, (most = Math.max(most, g.enemies.length)), pilot(g, i)));
    assert.equal(g.phase, "victory", `seed ${seed} ended in wave ${g.wave + 1}`);
  }
  assert.ok(most <= MAX_ENEMIES + 4, "the Warden's pylons may go over");
  assert.ok((performance.now() - start) / steps < 2, "under 2 ms a step");
});

test("a clumsy pilot gets past wave 1 but does not win", () => {
  for (const seed of [1, 2, 3, 4]) {
    const g = play(seed, (g, i) => pilot(g, i, true));
    assert.equal(g.phase, "gameover");
    assert.ok(g.wave >= 1);
  }
});

test("running away loses the Spire", () => {
  for (const seed of [1, 2, 3]) {
    const g = play(seed, (g, i) => ({ ...idleInput(), boost: true, yaw: i.yaw + 0.011, pitch: g.suit.pos.y < 150 ? 0.2 : 0 }));
    assert.equal(g.phase, "gameover");
    assert.equal(g.spire.hp, 0);
    assert.ok(g.suit.hp > 50);
  }
  assert.ok(ENEMIES.siege.drain > 0);
});

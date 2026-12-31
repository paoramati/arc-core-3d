import assert from "node:assert/strict";
import { test } from "node:test";
import { DT, ENEMIES, FLIGHT } from "../../src/data/tuning.ts";
import { spawn } from "../../src/sim/enemies.ts";
import { dist, len } from "../../src/sim/vec.ts";
import { quiet, run } from "./helpers.mjs";

const ahead = (g, d, x = 0, y = 0) => ({ x: g.suit.pos.x + x, y: g.suit.pos.y + y, z: g.suit.pos.z - d });
/** Holds drones still so a weapon can be measured. */
const pin = (g) => {
  const places = g.enemies.map((e) => [e, { ...e.pos }]);
  return () => places.forEach(([e, p]) => (Object.assign(e.pos, p), (e.cool = 9)));
};

test("the lock takes the drone nearest the reticle, inside the cone only", () => {
  const g = quiet();
  const side = spawn(g, "lancer", ahead(g, 60, 9));
  const middle = spawn(g, "lancer", ahead(g, 60, 1));
  run(g, DT, {});
  assert.equal(g.lock, middle.id);
  run(g, DT, { yaw: 1.5 });
  assert.equal(g.lock, 0);
  assert.notEqual(side.id, middle.id);
});

test("the lock does not flicker between two drones that are nearly equal", () => {
  const g = quiet();
  spawn(g, "lancer", ahead(g, 60, -3));
  spawn(g, "lancer", ahead(g, 60, 3));
  const hold = pin(g);
  const locks = [];
  run(g, 1, (i) => ({ yaw: Math.sin(i) * 0.012 }), () => (hold(), locks.push(g.lock)));
  assert.equal(new Set(locks).size, 1);
});

test("walls block locks, bolts and the Lance", () => {
  const g = quiet({ x: 0, y: 90, z: 40 });
  const e = spawn(g, "lancer", { x: 0, y: 90, z: -40 }); // the Spire is between
  const hold = pin(g);
  run(g, 1.2, { fire: true, lance: true }, hold);
  assert.equal(g.lock, 0);
  assert.equal(e.hp, e.maxHp);
});

test("bolts hit a moving drone the player is only roughly pointing at", () => {
  const g = quiet();
  const e = spawn(g, "lancer", ahead(g, 70, 8));
  run(g, 1.6, { fire: true }, () => Object.assign(e.vel, { x: 15 }));
  assert.ok(e.hp <= 0);
  assert.equal(g.tally.kills, 1);
});

test("auto-fire shoots only when something is locked", () => {
  const g = quiet();
  assert.equal(run(g, 0.5, { autoFire: true }).filter((e) => e.type === "bolt").length, 0);
  spawn(g, "siege", ahead(g, 70));
  assert.ok(run(g, 0.5, { autoFire: true }).filter((e) => e.type === "bolt").length > 2);
});

test("the Lance pierces, drains energy, and locks out when drained", () => {
  const g = quiet();
  const near = spawn(g, "siege", ahead(g, 40));
  const far = spawn(g, "siege", ahead(g, 80));
  const hold = pin(g);
  run(g, 1, { lance: true }, hold);
  assert.ok(near.hp < near.maxHp - 80 && far.hp < far.maxHp - 80);
  assert.ok(g.suit.energy < 70);
  const events = run(g, 3, { lance: true }, hold);
  assert.equal(events.filter((e) => e.type === "overheat").length, 1, "holding on does not stutter");
  assert.ok(g.suit.overheated && !g.lance.on);
  run(g, 3, {}, hold);
  assert.ok(!g.suit.overheated && g.suit.energy >= 25);
});

test("missiles spread over several drones and need to reload", () => {
  const g = quiet();
  for (const x of [-15, -5, 5, 15]) spawn(g, "mite", ahead(g, 60, x));
  const hold = pin(g);
  run(g, DT, {});
  assert.equal(g.missileLocks.length, 4);
  run(g, DT, { missile: true });
  assert.equal(new Set(g.missiles.map((m) => m.target)).size, 4);
  const again = run(g, DT, { missile: true });
  assert.ok(again.some((e) => e.type === "deny"));
  run(g, 3, {}, hold);
  assert.equal(g.tally.kills, 4);
});

test("Siege armour stops bolts at the front, not at the back, and never the Lance", () => {
  const shoot = (face, held) => {
    const g = quiet();
    const e = spawn(g, "siege", ahead(g, 50));
    const hold = pin(g);
    run(g, 1, held, () => (hold(), Object.assign(e.face, { x: 0, y: 0, z: face })));
    return e.maxHp - e.hp;
  };
  assert.ok(shoot(-1, { fire: true }) > shoot(1, { fire: true }) * 2);
  assert.ok(Math.abs(shoot(-1, { lance: true }) - shoot(1, { lance: true })) < 1);
});

test("an Interceptor telegraphs, and dashing sideways when it charges avoids it", () => {
  const go = (dodge) => {
    const g = quiet();
    const e = spawn(g, "interceptor", ahead(g, 55));
    e.cool = 0;
    let warned = 0;
    let charged = false;
    run(g, 2.4, () => {
      if (e.state === "aim") warned += DT;
      const dash = dodge && e.state === "charge" && !charged;
      charged ||= e.state === "charge";
      return { dash, moveX: dash ? 1 : 0 };
    });
    return { hp: g.suit.hp, warned };
  };
  assert.ok(go(false).warned > 0.7);
  assert.ok(go(false).hp < 100);
  assert.equal(go(true).hp, 100);
});

test("a charging Interceptor that hits a tower is stunned", () => {
  const g = quiet({ x: 40, y: 90, z: 0 });
  const e = spawn(g, "interceptor", { x: 25, y: 90, z: 0 });
  Object.assign(e, { state: "charge", timer: 0.8 });
  Object.assign(e.face, { x: -1, y: 0, z: 0 });
  run(g, 0.3, {});
  assert.equal(e.state, "stunned");
});

test("Lancers hold fire when a tower is in the way", () => {
  const g = quiet({ x: 0, y: 90, z: 30 });
  spawn(g, "lancer", { x: 0, y: 90, z: -40 });
  const hold = pin(g);
  assert.equal(run(g, 4, {}, () => (hold(), (g.enemies[0].cool = 0))).filter((e) => e.type === "orb").length, 0);
});

test("dash invulnerability lets an orb through without damage", () => {
  const g = quiet();
  const orb = () => g.orbs.push({ pos: { ...g.suit.pos }, vel: { x: 0, y: 0, z: 1 }, life: 1, damage: 10 });
  orb();
  assert.ok(run(g, DT, { dash: true }).some((e) => e.type === "evade"));
  assert.equal(g.suit.hp, 100);
  run(g, 0.5, {});
  orb();
  run(g, DT, {});
  assert.equal(g.suit.hp, 90);
});

test("Mites find their way round the Spire", () => {
  const g = quiet({ x: 0, y: 60, z: 45 });
  const e = spawn(g, "mite", { x: 0, y: 60, z: -45 });
  let closest = Infinity;
  run(g, 7, {}, () => (closest = Math.min(closest, dist(e.pos, g.suit.pos))));
  assert.ok(closest < 8, `got to ${closest}`);
});

test("drones you run away from drain the Spire instead", () => {
  const g = quiet({ x: 0, y: 150, z: 320 });
  for (let i = 0; i < 4; i++) spawn(g, "mite", { x: 60, y: 60 + i * 8, z: 0 });
  run(g, 8, {});
  assert.ok(g.spire.hp < g.spire.maxHp - 10);
  assert.equal(g.suit.hp, 100);
});

test("a Siege drone ignores the player and reaches the Spire", () => {
  const g = quiet({ x: 200, y: 150, z: 200 });
  const e = spawn(g, "siege", { x: 0, y: 80, z: 235 });
  run(g, 20, {});
  assert.equal(e.state, "drain");
  assert.ok(g.spire.hp < 1000);
});

test("the Warden is untouchable until its pylons fall, and raises them again later", () => {
  const g = quiet({ x: 118, y: 152, z: 70 });
  const boss = spawn(g, "warden", { x: 118, y: 152, z: 0 });
  g.tuning.invulnerable = true;
  assert.equal(boss.state, "shielded");
  run(g, 1, { lance: true });
  assert.equal(boss.hp, ENEMIES.warden.hp);
  for (const e of g.enemies) if (e.kind === "pylon") e.hp = 0;
  run(g, 0.1, {});
  assert.equal(boss.state, "exposed");
  run(g, 1, { fire: true, yaw: Math.atan2(g.suit.pos.x - boss.pos.x, g.suit.pos.z - boss.pos.z) });
  assert.ok(boss.hp < ENEMIES.warden.hp);
  run(g, 12, {});
  assert.equal(boss.state, "shielded");
});

test("kills drop cells that fly to the suit", () => {
  const g = quiet();
  spawn(g, "lancer", ahead(g, 25)).hp = 1;
  run(g, 2.5, { fire: true });
  assert.equal(g.wallet, 3);
  assert.equal(g.cells.length, 0);
  assert.ok(len(g.suit.vel) < FLIGHT.dashSpeed);
});

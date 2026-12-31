import assert from "node:assert/strict";
import { test } from "node:test";
import { DT, MOVES } from "../../src/data/tuning.ts";
import { spawn } from "../../src/sim/enemies.ts";
import { len } from "../../src/sim/vec.ts";
import { quiet, run } from "./helpers.mjs";

const once = (move, held = {}) => (i) => ({ ...held, move: i === 0 ? move : null });
const ahead = (g, d, x = 0) => ({ x: g.suit.pos.x + x, y: g.suit.pos.y, z: g.suit.pos.z - d });

test("a flip reverses the way you are flying without stopping", () => {
  const g = quiet();
  run(g, 1.5, { boost: true });
  assert.ok(g.suit.vel.z < -50);
  run(g, MOVES.flip.length + DT * 2, once("flip"));
  assert.ok(g.suit.vel.z > 50, `now ${g.suit.vel.z}`);
  assert.equal(g.suit.move, null);
});

test("a roll slides sideways and keeps forward speed", () => {
  const g = quiet();
  run(g, 1.5, { boost: true });
  const { x } = g.suit.pos;
  const forward = g.suit.vel.z;
  run(g, 0.3, once("rollRight", { boost: true }));
  assert.ok(g.suit.pos.x > x + 9);
  assert.ok(g.suit.vel.z < forward * 0.9);
});

test("a rise climbs hard from a standstill", () => {
  const g = quiet({ x: 0, y: 120, z: 200 });
  run(g, MOVES.rise.length, once("rise"));
  assert.ok(g.suit.pos.y > 138);
});

test("rolling through an orb sends it back and pays energy once", () => {
  const g = quiet();
  const foe = spawn(g, "lancer", ahead(g, 40));
  foe.cool = 99;
  g.suit.energy = 20;
  for (const x of [0, 1]) g.orbs.push({ pos: ahead(g, 5, x), vel: { x: 0, y: 0, z: 60 }, life: 3, damage: 10 });
  const events = run(g, 0.6, once("rollLeft"));
  assert.equal(events.filter((e) => e.type === "deflect").length, 2);
  assert.equal(events.filter((e) => e.type === "perfect").length, 1);
  assert.equal(g.suit.hp, 100);
  assert.ok(foe.hp < foe.maxHp);
});

test("a comet needs a lock in range, homes in, hits hard and springs off", () => {
  const g = quiet();
  run(g, DT, once("comet"));
  assert.equal(g.suit.move.kind, "rise", "nothing to hit, so it climbs");
  Object.assign(g.suit, { move: null, moveCool: 0, vel: { x: 0, y: 0, z: 0 } });
  const foe = spawn(g, "siege", ahead(g, 60, 6));
  run(g, DT, {});
  const events = run(g, 0.9, once("comet"));
  assert.ok(events.some((e) => e.type === "strike"));
  assert.ok(foe.hp < foe.maxHp);
  assert.ok(g.suit.vel.z > -5, "bounced away");
});

test("a comet kill readies the next one, so strikes chain", () => {
  const g = quiet();
  spawn(g, "mite", ahead(g, 30));
  spawn(g, "mite", ahead(g, 62, 11));
  run(g, 2, () => ({ move: g.lock ? "comet" : null }));
  assert.equal(g.tally.kills, 2);
});

test("moves need a rest between them, and longer when repeated", () => {
  const count = (kinds) => {
    const g = quiet();
    let n = 0;
    return run(g, 4, () => ({ move: kinds[n % kinds.length] }), () => g.suit.move?.time === DT && n++).filter((e) => ["roll", "flip", "rise"].includes(e.type)).length;
  };
  const mixed = count(["rollLeft", "rise", "rollRight", "flip"]);
  const same = count(["rollLeft"]);
  assert.ok(mixed > same && mixed <= 6, `${mixed} against ${same}`);
});

test("variety builds flow, flow adds damage, and it fades", () => {
  const g = quiet();
  for (const m of ["rollLeft", "rise", "rollRight"]) run(g, 1.1, once(m));
  assert.equal(g.suit.flow, 3);
  const hit = (flow) => {
    const h = quiet();
    const e = spawn(h, "siege", ahead(h, 40));
    Object.assign(h.suit, { flow, flowTime: 9 });
    run(h, 0.4, { lance: true });
    return e.maxHp - e.hp;
  };
  assert.ok(hit(5) > hit(0) * 1.2);
  run(g, MOVES.flowTime + 0.1, {});
  assert.equal(g.suit.flow, 0);
});

test("a hard landing hurts drones nearby, a gentle one does not", () => {
  const drop = (from) => {
    const g = quiet({ x: 32, y: from, z: 32 });
    g.city = { boxes: [] };
    const foe = spawn(g, "siege", { x: 40, y: 6, z: 32 });
    const hold = () => Object.assign(foe.pos, { x: 40, y: 6, z: 32 });
    const events = run(g, 1.6, from > 20 ? { boost: true, pitch: -1.5 } : { rise: -1 }, hold);
    return { slams: events.filter((e) => e.type === "slam").length, hurt: foe.maxHp - foe.hp, speed: len(g.suit.vel) };
  };
  assert.equal(drop(70).slams, 1);
  assert.ok(drop(70).hurt > 0);
  assert.equal(drop(6).slams, 0);
});

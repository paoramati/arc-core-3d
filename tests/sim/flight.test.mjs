import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { DT, FLIGHT } from "../../src/data/tuning.ts";
import { castRay } from "../../src/sim/city.ts";
import { eyePosition } from "../../src/sim/flight.ts";
import { len } from "../../src/sim/vec.ts";
import { input, quiet, run } from "./helpers.mjs";

const speed = (g) => len(g.suit.vel);

test("the simulation never touches the browser or Three.js", () => {
  const dir = new URL("../../src/sim/", import.meta.url);
  for (const f of readdirSync(dir)) {
    const code = readFileSync(new URL(f, dir), "utf8");
    assert.doesNotMatch(code, /from "three|\bdocument\.|\bwindow\.|Math\.random|Date\.now|performance\./, f);
  }
});

test("hovering strafes relative to the camera, and letting go stops the suit", () => {
  const g = quiet();
  run(g, 1.5, { moveX: 1, yaw: Math.PI / 2 }); // facing -X, so right is -Z
  assert.ok(g.suit.vel.z < -20 && Math.abs(g.suit.vel.x) < 1);
  run(g, 1.5, {});
  assert.ok(speed(g) < 0.5);
});

test("boost flies where the camera points and is over twice as fast as hover", () => {
  const g = quiet();
  run(g, 1.5, { moveY: 1 });
  const hover = speed(g);
  run(g, 1.5, { boost: true, pitch: -0.2 });
  assert.equal(g.suit.mode, "boost");
  assert.ok(speed(g) > hover * 2);
  assert.ok(g.suit.vel.y < -5);
  run(g, 0.1, {});
  assert.equal(g.suit.mode, "hover");
});

test("dash fires on the press, protects briefly, then has to recharge", () => {
  const g = quiet();
  run(g, DT, { dash: true, boost: true, moveX: -1 });
  assert.ok(speed(g) > 100, "no wind-up");
  assert.ok(g.suit.invuln > 0);
  run(g, 0.4, { boost: true });
  assert.equal(g.suit.mode, "boost", "holding on flows into boost");
  assert.equal(g.suit.invuln, 0);
  assert.equal(run(g, DT, { dash: true }).filter((e) => e.type === "dash").length, 0);
  run(g, FLIGHT.dashCooldown, {});
  assert.equal(run(g, DT, { dash: true }).filter((e) => e.type === "dash").length, 1);
});

test("the suit never ends a step inside a wall or the ground, at any angle", () => {
  for (let k = 0; k < 24; k++) {
    const g = quiet({ x: 45, y: 60, z: 200 });
    g.suit.pos.y = 40;
    run(g, 8, (i) => ({ boost: true, dash: i % 100 === 0, yaw: (k / 24) * 6.28 + Math.sin(i / 90), pitch: Math.sin(i / 50 + k) * 0.7 }), () => {
      const p = g.suit.pos;
      assert.ok(p.y >= FLIGHT.radius - 0.05);
      for (const { min, max, round } of g.city.boxes) {
        const level = p.y > min.y - 1 && p.y < max.y + 1;
        const inside = level && (round ? Math.hypot(p.x - (min.x + max.x) / 2, p.z - (min.z + max.z) / 2) < (max.x - min.x) / 2 + 1 : p.x > min.x - 1 && p.x < max.x + 1 && p.z > min.z - 1 && p.z < max.z + 1);
        assert.ok(!inside, `clipped at ${JSON.stringify(p)}`);
      }
    });
  }
});

test("flying into a wall at an angle slides along it", () => {
  const g = quiet({ x: 22, y: 90, z: 0 }); // beside the Spire's shaft, whose wall is at x = 9
  run(g, 1, { boost: true, yaw: Math.PI / 4 }); // towards -X and -Z
  assert.ok(g.suit.pos.z < -20, "kept moving along the wall");
  const h = quiet({ x: 22, y: 90, z: 0 });
  run(h, 1, { boost: true, yaw: Math.PI / 2 }); // straight in
  assert.ok(Math.abs(h.suit.pos.x - (9 + FLIGHT.radius)) < 0.2, "stopped at the surface");
  run(h, 1, { boost: true, yaw: -Math.PI / 2 });
  assert.ok(h.suit.pos.x > 40, "and is not stuck");
});

test("the edge of the airspace turns you round without a hard wall", () => {
  for (const pitch of [0, 1.3]) {
    const g = quiet();
    const said = run(g, 25, { boost: true, yaw: 2.4, pitch }).filter((e) => e.type === "say");
    assert.ok(Math.hypot(g.suit.pos.x, g.suit.pos.z) < FLIGHT.airRadius + 50);
    assert.ok(g.suit.pos.y < FLIGHT.airCeiling + 30);
    assert.equal(said.length, 1, "one warning, not a stream");
  }
});

test("skimming a tower at speed recharges energy much faster than open sky", () => {
  const near = quiet({ x: 14, y: 90, z: 60 });
  const far = quiet();
  for (const g of [near, far]) {
    g.suit.energy = 0;
    run(g, 1.6, { boost: true });
  }
  assert.ok(near.tally.skim > 0.2);
  assert.equal(far.tally.skim, 0);
  assert.ok(near.suit.energy > far.suit.energy + 6);
});

test("the camera never sits behind a wall", () => {
  const g = quiet({ x: 0, y: 90, z: 12 });
  for (let yaw = 0; yaw < 6.3; yaw += 0.2) {
    Object.assign(g.suit, { yaw, pitch: 0 });
    const from = { ...g.suit.pos, y: g.suit.pos.y + 2.7 };
    assert.equal(castRay(g.city, from, eyePosition(g)), 1);
  }
});

test("the same seed and inputs give the same game", () => {
  const go = () => {
    const g = quiet();
    g.spawnClocks = [0.5];
    run(g, 12, (i) => input({ boost: i % 90 < 40, fire: true, yaw: i / 60, moveX: 1 }));
    return JSON.stringify([g.suit, g.enemies, g.orbs, g.tally]);
  };
  assert.equal(go(), go());
});

test("diving gains speed that lasts for a while, and climbing costs it", () => {
  const top = (pitch) => {
    const g = quiet({ x: 0, y: pitch > 0 ? 60 : 210, z: 250 });
    g.city = { boxes: [] };
    run(g, 1.8, { boost: true, pitch });
    return g;
  };
  const dive = top(-1.1);
  assert.ok(speed(dive) > speed(top(0)) + 8);
  assert.ok(speed(top(1.1)) < speed(top(0)) - 4);
  const fast = speed(dive);
  run(dive, 0.5, { boost: true });
  assert.ok(speed(dive) > 68, `pulled out at ${speed(dive)} from ${fast}`);
  run(dive, 3, { boost: true });
  assert.ok(speed(dive) < 67, "but not for ever");
});

test("a dash does not make boost faster for good", () => {
  const g = quiet();
  g.city = { boxes: [] };
  run(g, DT, { dash: true, boost: true });
  run(g, 1.6, { boost: true });
  assert.ok(speed(g) < 74, `still ${speed(g)}`);
});

test("letting go of boost takes a moment to stop, but not long", () => {
  const g = quiet();
  run(g, 1.5, { boost: true });
  run(g, 0.2, {});
  assert.ok(speed(g) > 30, "momentum");
  run(g, 1.2, {});
  assert.ok(speed(g) < 3);
});

test("hitting a wall head-on bounces once, and a glancing hit slides", () => {
  const hit = (yaw) => {
    const g = quiet({ x: 40, y: 90, z: 0 });
    let back = 0;
    const bumps = run(g, 0.8, { boost: true, yaw }, () => (back = Math.max(back, g.suit.vel.x))).filter((e) => e.type === "bump").length;
    return { bumps, back };
  };
  const square = hit(Math.PI / 2);
  assert.equal(square.bumps, 1);
  assert.ok(square.back > 6, "thrown back");
  assert.equal(hit(Math.PI / 4).bumps, 0);
});

test("being hit shoves the suit away from the blow", () => {
  const g = quiet();
  const p = g.suit.pos;
  g.orbs.push({ pos: { x: p.x - 4, y: p.y, z: p.z }, vel: { x: 60, y: 0, z: 0 }, life: 1, damage: 12 });
  run(g, 0.1, {});
  assert.ok(g.suit.hp < 100 && g.suit.vel.x > 4);
});

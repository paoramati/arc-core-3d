import assert from "node:assert/strict";
import { test } from "node:test";
import { FLIGHT } from "../../src/data/tuning.ts";
import { buildCity, castRay, collide, nearestWall } from "../../src/sim/city.ts";
import { CRANES, CROSSING, FINDS, HARBOUR } from "../../src/sim/places.ts";
import { quiet, run } from "./helpers.mjs";

const city = buildCity();
const v = (x, y, z) => ({ x, y, z });

test("landmarks and the harbour stand clear of the towers", () => {
  const towers = city.boxes.filter((b) => ["tower", "bridge", "spire"].includes(b.kind));
  for (const a of city.boxes.filter((b) => b.kind === "landmark" || b.kind === "harbour"))
    for (const b of towers) {
      const apart = a.min.x >= b.max.x || a.max.x <= b.min.x || a.min.z >= b.max.z || a.max.z <= b.min.z || a.min.y >= b.max.y || a.max.y <= b.min.y;
      assert.ok(apart, `${a.part} at ${a.min.x}, ${a.min.z} overlaps ${b.kind} at ${b.min.x}, ${b.min.z}`);
    }
});

test("round towers are round: the corners are open air and the sides stop you", () => {
  const boxes = [{ min: v(-10, 0, -10), max: v(10, 50, 10), kind: "tower", round: true }];
  assert.ok(nearestWall({ boxes }, v(9.5, 20, 9.5)) > 3);
  assert.equal(castRay({ boxes }, v(9.5, 20, -40), v(9.5, 20, -8)), 1, "past the corner");
  assert.ok(Math.abs(castRay({ boxes }, v(0, 20, -40), v(0, 20, 40)) - 30 / 80) < 1e-6, "meets the front");
  assert.equal(castRay({ boxes }, v(0, 60, -40), v(0, 60, 40)), 1, "over the top");
  for (let a = 0; a < 6.3; a += 0.3) {
    const pos = v(Math.cos(a) * 10.5, 20, Math.sin(a) * 10.5);
    const vel = v(-Math.cos(a) * 30, 0, -Math.sin(a) * 30);
    collide({ boxes }, pos, vel, 1.6);
    assert.ok(Math.abs(Math.hypot(pos.x, pos.z) - 11.6) < 1e-6 && Math.hypot(vel.x, vel.z) < 1e-6);
  }
  assert.ok(city.boxes.some((b) => b.round && b.kind === "tower"));
});

test("you can fly under the bridge, between crane legs and through the Gate", () => {
  const open = (from, to) => assert.equal(castRay(city, from, to, FLIGHT.radius + 1), 1, JSON.stringify([from, to]));
  open(v(-28, 24, CROSSING.z + 40), v(-28, 24, CROSSING.z - 40));
  for (const [x, z] of CRANES) open(v(x, 30, z + 16), v(x, 30, z - 16));
  open(v(160, 60, 0), v(100, 60, 0));
  for (const p of FINDS) assert.ok(nearestWall(city, p) > 3, "salvage is within reach");
});

test("the airspace takes in the harbour, and still turns you back beyond it", () => {
  const g = quiet({ x: HARBOUR.x, y: 80, z: CROSSING.z - 40 });
  assert.equal(run(g, 1, {}).filter((e) => e.type === "say").length, 0);
  const said = run(g, 12, { boost: true }).filter((e) => e.type === "say");
  assert.equal(said.length, 1);
  assert.ok(g.suit.pos.z > HARBOUR.z - HARBOUR.radius - 50);
});

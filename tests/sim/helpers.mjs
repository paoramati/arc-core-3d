import { begin, idleInput, newGame, step } from "../../src/sim/game.ts";
import { pilot, pilotShop } from "../../src/sim/pilot.ts";

export const input = (o = {}) => ({ ...idleInput(), ...o });

/** A game in open sky with nothing arriving. */
export function quiet(at = { x: 0, y: 190, z: 200 }) {
  const g = newGame(1);
  begin(g);
  g.spawnClocks = g.spawnClocks.map(() => Infinity);
  Object.assign(g.suit.pos, at);
  g.suit.invuln = 0;
  g.events.length = 0;
  return g;
}

export function run(g, seconds, held = {}, each) {
  const all = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    step(g, input(typeof held === "function" ? held(i) : held));
    all.push(...g.events.splice(0));
    each?.(i);
  }
  return all;
}

/** Plays until the run ends. */
export function play(seed, fly) {
  const g = newGame(seed);
  begin(g);
  let i = idleInput();
  for (let n = 0; n < 60 * 1200 && ["wave", "levelup", "shop"].includes(g.phase); n++) {
    if (g.phase === "wave") step(g, (i = fly(g, i)));
    else pilotShop(g);
    g.events.length = 0;
  }
  return g;
}
export { pilot };

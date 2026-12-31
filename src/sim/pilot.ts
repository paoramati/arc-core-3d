// A simple autopilot. It flies the title screen, and the tests use it to play whole runs.
import type { Enemy, Game, Input } from "../types.ts";
import { STATS } from "../data/upgrades.ts";
import { buy, choosePick, leaveShop } from "./armory.ts";
import { canSee, castRay } from "./city.ts";
import { idleInput } from "./game.ts";
import { add, clamp, dist, dot, forward, len, norm, sub, v } from "./vec.ts";

const WORTH: Record<Enemy["kind"], number> = { siege: 90, pylon: 80, warden: 40, interceptor: 45, lancer: 35, mite: 20 };

/** `sloppy` flies like someone new: slow to turn, fires half the time, forgets to dash. */
export function pilot(g: Game, last: Input, sloppy = false): Input {
  const s = g.suit;
  const maxTurn = sloppy ? 0.022 : 0.06;
  const input = { ...idleInput(), yaw: last.yaw, pitch: last.pitch };
  let target: Enemy | undefined;
  let best = -Infinity;
  for (const e of g.enemies) {
    if (e.state === "shielded") continue;
    const score = WORTH[e.kind] + (e.state === "drain" ? 40 : 0) + (e.id === g.lock ? 25 : 0) - dist(e.pos, s.pos) * 0.5 + (canSee(g.city, s.pos, e.pos) ? 40 : 0);
    if (score > best) [best, target] = [score, e];
  }
  // Nothing to shoot: tour the city.
  const a = Math.atan2(s.pos.z, s.pos.x) + 0.5;
  const goal = target?.pos ?? v(Math.cos(a) * 120, 58 + Math.sin(g.time * 0.5) * 20, Math.sin(a) * 120);
  let to = norm(sub(goal, s.pos));
  const d = dist(goal, s.pos);
  const sees = canSee(g.city, s.pos, goal);
  if (!sees && castRay(g.city, s.pos, add(s.pos, to, 45), 3) < 1) to = norm(add(to, v(0, 1, 0), 1.4));

  const wantYaw = Math.atan2(-to.x, -to.z);
  let turn = wantYaw - s.yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  input.yaw = last.yaw + clamp(turn * 0.12, -maxTurn, maxTurn);
  input.pitch = clamp(last.pitch + clamp((Math.asin(clamp(to.y, -1, 1)) - last.pitch) * 0.12, -0.05, 0.05), -1.2, 1.2);

  const range = target ? (target.kind === "siege" || target.kind === "warden" ? 55 : 45) : 0;
  input.boost = d > range + 45 || !sees;
  if (!input.boost && target) {
    input.moveX = Math.sin(g.time * 1.3) > 0 ? 1 : -1;
    input.moveY = d > range ? 0.6 : -0.7;
    input.rise = s.pos.y < 20 ? 1 : 0;
  }
  input.fire = g.lock > 0 && (!sloppy || g.time % 1.4 < 0.8);
  const facing = target ? dot(forward(s.yaw, s.pitch), to) : 0;
  const tough = target && (target.kind === "siege" || target.kind === "warden" || target.kind === "pylon");
  input.lance = facing > 0.985 && sees && !!tough && (g.lance.on || s.energy > 60);
  input.missile = g.missileLocks.length >= (tough ? 1 : 3) && s.missileCool <= 0 && (!sloppy || g.time % 9 < 1);
  const charge = g.enemies.some((e) => e.state === "charge" && dist(e.pos, s.pos) < 45);
  const orb = g.orbs.some((o) => dist(o.pos, s.pos) < 14 && dot(sub(s.pos, o.pos), o.vel) > 0);
  if (orb && !sloppy && s.moveCool <= 0 && !s.move) {
    input.move = s.lastMove === "rollLeft" ? "rollRight" : "rollLeft";
  } else if (!sloppy && s.moveCool <= 0 && !s.move && sees && target && d < 45 && (target.kind === "mite" || target.kind === "interceptor") && s.lastMove !== "comet") {
    input.move = "comet";
  } else if ((charge || orb) && !sloppy && s.dashCool <= 0) {
    input.dash = true;
    if (len(v(input.moveX, 0, input.moveY)) < 0.2) input.moveX = 1;
  }
  return input;
}

/** Spends what it has on weapons first, then leaves. */
export function pilotShop(g: Game) {
  while (g.phase === "levelup") {
    const order = ["output", "cycle", "hull", "repair", "speed", "tractor"];
    const ranked = g.picks.map((p, i) => ({ i, rank: order.indexOf(p.stat) - (STATS[p.stat].add[p.rarity] === STATS[p.stat].add.prime ? 3 : 0) }));
    choosePick(g, ranked.sort((x, y) => x.rank - y.rank)[0]!.i);
  }
  g.offers.forEach((o, i) => o.type === "repair" && g.spire.hp < g.spire.maxHp * 0.6 && g.wallet >= o.cost && buy(g, i));
  g.offers.forEach((o, i) => o.type === "mark" && g.wallet >= o.cost && buy(g, i));
  g.offers.forEach((o, i) => !o.sold && o.type === "mod" && g.wallet >= o.cost && buy(g, i));
  leaveShop(g);
}

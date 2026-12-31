// A simple autopilot. It flies the title screen, and the tests use it to play whole runs.
import type { Enemy, Game, Input, V3 } from "../types.ts";
import { STATS } from "../data/upgrades.ts";
import { buy, choosePick, leaveShop } from "./armory.ts";
import { accept, beaconAt, board, current, regroup } from "./missions.ts";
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
  // Somewhere to be: a beacon, a ring or a relay.
  const kind = current(g)?.kind;
  const ahead = kind === "race" ? g.targets[g.reached] : kind === "relay" ? nearest(g.targets.slice(g.reached).map((p) => v(p.x, p.y + 5, p.z)), s.pos) : g.phase === "patrol" && board(g).length ? nearest(board(g).map((i) => ({ ...beaconAt(i), y: 95 })), s.pos) : undefined;
  if (ahead) return travel(g, input, ahead, kind === "relay", maxTurn, last);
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

const nearest = (points: V3[], from: V3) => points.sort((a, b) => dist(a, from) - dist(b, from))[0];

/** Flies somewhere, shooting whatever drifts into the lock on the way. */
function travel(g: Game, input: Input, goal: V3, stay: boolean, maxTurn: number, last: Input): Input {
  const s = g.suit;
  let to = norm(sub(goal, s.pos));
  const d = dist(goal, s.pos);
  if (castRay(g.city, s.pos, add(s.pos, to, Math.min(d, 50)), 2.5) < 1) to = norm(add(to, v(0, 1, 0), 1.3));
  const here = stay && d < 7;
  const foe = here ? nearest(g.enemies.filter((e) => canSee(g.city, s.pos, e.pos)).map((e) => e.pos), s.pos) : undefined;
  const face = foe ? norm(sub(foe, s.pos)) : to;
  let turn = Math.atan2(-face.x, -face.z) - s.yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  input.yaw = last.yaw + clamp(turn * 0.14, -maxTurn, maxTurn);
  input.pitch = clamp(last.pitch + clamp((Math.asin(clamp(face.y, -1, 1)) - last.pitch) * 0.14, -0.05, 0.05), -1.2, 1.2);
  // Slow down for a corner rather than orbiting the goal.
  if (!here && Math.abs(turn) < 0.7) input.boost = d > 45 || !stay;
  if (!input.boost && !here) input.moveY = Math.abs(turn) < 1.2 ? 1 : 0;
  if (!input.boost) input.rise = clamp((goal.y - s.pos.y) * 0.2, -1, 1);
  input.fire = g.lock > 0;
  input.missile = g.missileLocks.length >= 3 && s.missileCool <= 0;
  if (g.enemies.some((e) => e.state === "charge" && dist(e.pos, s.pos) < 45)) input.move = "rollLeft";
  return input;
}

/** Gets through every screen between fights. */
export function pilotMenus(g: Game) {
  if (g.phase === "failed" && g.wallet >= 60) regroup(g);
  else if (g.phase === "brief" || g.phase === "failed") accept(g);
  else pilotShop(g);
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

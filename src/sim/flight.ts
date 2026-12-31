// How the suit moves.
import { DT, FLIGHT, MOVES } from "../data/tuning.ts";
import type { Game, Input, V3 } from "../types.ts";
import { castRay, collide, nearestWall } from "./city.ts";
import { emit } from "./events.ts";
import { HARBOUR } from "./places.ts";
import { runMove, startMove } from "./moves.ts";
import { blast } from "./weapons.ts";
import { add, advance, clamp, copy, dot, forward, len, mix, norm, rightOf, scale, sub, v } from "./vec.ts";

/** Where the camera wants to be, before walls get in the way. Aiming uses it too, so shots go where the reticle points. */
export function eyePosition(g: Game, pos = g.suit.pos, yaw = g.suit.yaw, pitch = g.suit.pitch): V3 {
  const target = v(pos.x, pos.y + 2.7, pos.z);
  const want = add(target, forward(yaw, pitch), -g.tuning.cameraDistance);
  const clear = castRay(g.city, target, want, 0.5);
  return mix(target, want, Math.max(0.12, clear));
}

function moveDirection(input: Input): V3 {
  const flat = Math.min(1, Math.hypot(input.moveX, input.moveY));
  const ahead = forward(input.yaw, 0);
  // Flying forward follows the camera a little up and down, which saves reaching for the rise keys.
  const climb = input.moveY > 0 ? Math.sin(input.pitch) * input.moveY * 0.85 : 0;
  const m = add(scale(ahead, input.moveY), rightOf(input.yaw), input.moveX);
  m.y = clamp(input.rise + climb, -1, 1);
  const l = len(m);
  return l > 1 ? scale(m, Math.max(flat, 1) / l) : m;
}

/** Hover: the jets can only push so hard, so stopping from full speed takes a moment. */
function hold(vel: V3, want: V3): V3 {
  const change = scale(sub(want, vel), 1 - Math.exp(-FLIGHT.hoverGrip * DT));
  const most = FLIGHT.thrust * DT;
  const size = len(change);
  return add(vel, change, size > most ? most / size : 1);
}

/** Boost: speed is momentum. The path swings round to where you look, and speed is won and lost separately. */
function carve(vel: V3, want: V3, most: number): V3 {
  const speed = len(vel);
  const top = len(want);
  const to = norm(want);
  const along = speed > 1 ? dot(vel, to) / speed : 0;
  // Slow, or facing well away: push straight towards it.
  if (speed < 12 || top < 12 || along < 0.2) return mix(vel, want, 1 - Math.exp(-FLIGHT.boostGrip * DT));
  const path = norm(mix(scale(vel, 1 / speed), to, 1 - Math.exp(-FLIGHT.carve * DT)));
  // Only speed a dive could have given you lasts. The rest of a dash goes at once.
  const rate = speed > top && speed < most ? FLIGHT.coast : FLIGHT.boostGrip;
  const next = speed + (top - speed) * (1 - Math.exp(-rate * DT));
  return scale(path, next * (1 - (1 - along) * FLIGHT.carveCost * DT));
}

export function fly(g: Game, input: Input) {
  const s = g.suit;
  s.prev = copy(s.pos);
  s.yaw = input.yaw;
  s.pitch = input.pitch;
  s.invuln = Math.max(0, s.invuln - DT);
  s.dashCool = Math.max(0, s.dashCool - DT);
  s.dashTime = Math.max(0, s.dashTime - DT);
  s.sinceHurt += DT;
  s.evade = Math.max(0, s.evade - DT);
  s.moveCool = Math.max(0, s.moveCool - DT);
  s.landed = Math.max(0, s.landed - DT);
  s.bumped = Math.max(0, s.bumped - DT);
  s.flowTime -= DT;
  if (s.flowTime <= 0) s.flow = 0;

  const move = moveDirection(input);
  const look = forward(input.yaw, input.pitch);
  if (input.move) startMove(g, input.move, look);
  if (input.dash && s.dashCool <= 0 && !s.move) {
    s.dashDir = len(move) > 0.2 ? norm(move) : look;
    s.dashTime = FLIGHT.dashTime;
    s.invuln = FLIGHT.dashInvuln;
    s.evade = FLIGHT.dashInvuln;
    s.dashCool = FLIGHT.dashCooldown * (g.marks.thrusters >= 2 ? 0.7 : 1);
    emit(g, "dash", s.pos);
  }

  const was = s.mode;
  s.mode = input.boost && s.dashTime <= 0 && !s.move ? "boost" : "hover";
  if (s.mode === "boost" && was === "hover" && s.dashCool < FLIGHT.dashCooldown - 0.5) {
    // Lighting the boosters kicks. A tap that dashed has already had its kick.
    s.vel = add(s.vel, look, MOVES.ignite);
    emit(g, "ignite", s.pos);
  }
  const pace = 1 + g.stats.speed / 100;
  if (s.move) runMove(g);
  else if (s.dashTime > 0) {
    s.vel = scale(s.dashDir, FLIGHT.dashSpeed);
  } else {
    const boosting = s.mode === "boost";
    // Weight helps on the way down and costs on the way up.
    const slope = look.y < 0 ? -look.y * FLIGHT.dive : -look.y * FLIGHT.climb;
    const want = boosting ? scale(norm(add(look, rightOf(input.yaw), input.moveX * 0.35)), g.tuning.boostSpeed * pace * (1 + slope)) : scale(move, g.tuning.hoverSpeed * pace);
    if (boosting) want.y += input.rise * 16;
    holdInAirspace(g, want);
    s.vel = boosting ? carve(s.vel, want, g.tuning.boostSpeed * pace * (1 + FLIGHT.dive)) : hold(s.vel, want);
  }
  advance(s.pos, s.vel, DT);
  const falling = s.vel.y;
  const before = copy(s.vel);
  collide(g.city, s.pos, s.vel, FLIGHT.radius);
  if (falling < -MOVES.slamSpeed && s.vel.y > falling * 0.3 && s.landed <= 0) {
    // Come down hard on a roof or a street and the ground knows about it.
    s.landed = 0.5;
    s.vel = scale(s.vel, 0.25);
    blast(g, s.pos, MOVES.slamRadius, MOVES.slamDamage);
    emit(g, "slam", v(s.pos.x, s.pos.y - FLIGHT.radius, s.pos.z));
  } else if (s.bumped <= 0) {
    // A glancing hit slides. Head-on at speed, the suit bounces off.
    const lost = sub(before, s.vel);
    const hit = len(lost);
    if (hit > FLIGHT.bumpSpeed && hit > len(before) * 0.75) {
      const into = scale(lost, 1 / hit);
      s.bumped = 0.4;
      s.dashTime = 0;
      if (!s.move) s.vel = add(s.vel, into, -hit * FLIGHT.bounce);
      emit(g, "bump", add(s.pos, into, FLIGHT.radius), hit);
    }
  }

  const speed = len(s.vel);
  g.tally.topSpeed = Math.max(g.tally.topSpeed, speed);
  s.skim = 0;
  if (s.mode === "boost" && speed > 35) {
    const wall = Math.min(nearestWall(g.city, s.pos), s.pos.y);
    if (wall < FLIGHT.skimDistance) {
      s.skim = 1 - wall / FLIGHT.skimDistance;
      const pays = g.marks.thrusters >= 4 ? 2 : 1;
      s.energy = Math.min(100, s.energy + FLIGHT.skimEnergy * pays * DT);
      g.tally.skim += DT;
    }
  }
}

/** The edge of the airspace turns you round by cancelling, then reversing, outward speed. */
function holdInAirspace(g: Game, want: V3) {
  const { pos } = g.suit;
  const out = Math.hypot(pos.x, pos.z);
  const top = Math.max(40, g.tuning.boostSpeed * (1 + g.stats.speed / 100)) * 1.4;
  // Two circles, one round the Spire and one over the harbour. Whichever edge is nearer pushes back.
  const hx = pos.x - HARBOUR.x;
  const hz = pos.z - HARBOUR.z;
  const off = Math.hypot(hx, hz);
  const past = Math.min(out - FLIGHT.airRadius, off - HARBOUR.radius) / 45;
  if (past > 0) {
    const [x, z] = out - FLIGHT.airRadius < off - HARBOUR.radius ? [pos.x / out, pos.z / out] : [hx / off, hz / off];
    want.x -= x * past * top;
    want.z -= z * past * top;
  }
  const over = (pos.y - FLIGHT.airCeiling) / 25;
  if (over > 0) want.y -= over * top;
  const outside = past > 0 || over > 0;
  if (outside && !g.outside) g.events.push({ type: "say", text: "Leaving the airspace. Turning you back.", urgent: false });
  g.outside = outside;
}

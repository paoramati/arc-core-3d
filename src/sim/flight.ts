// How the suit moves.
import { DT, FLIGHT, MOVES } from "../data/tuning.ts";
import type { Game, Input, V3 } from "../types.ts";
import { castRay, collide, nearestWall } from "./city.ts";
import { emit } from "./events.ts";
import { runMove, startMove } from "./moves.ts";
import { blast } from "./weapons.ts";
import { add, advance, clamp, copy, forward, len, mix, norm, rightOf, scale, v } from "./vec.ts";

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

  const before = s.mode;
  s.mode = input.boost && s.dashTime <= 0 && !s.move ? "boost" : "hover";
  if (s.mode === "boost" && before === "hover" && s.dashCool < FLIGHT.dashCooldown - 0.5) {
    // Lighting the boosters kicks. A tap that dashed has already had its kick.
    s.vel = add(s.vel, look, MOVES.ignite);
    emit(g, "ignite", s.pos);
  }
  const pace = 1 + g.stats.speed / 100;
  if (s.move) runMove(g);
  else if (s.dashTime > 0) {
    s.vel = scale(s.dashDir, FLIGHT.dashSpeed);
  } else {
    let want: V3;
    let grip: number;
    if (s.mode === "boost") {
      want = scale(norm(add(look, rightOf(input.yaw), input.moveX * 0.35)), g.tuning.boostSpeed * pace);
      want.y += input.rise * 16;
      grip = FLIGHT.boostGrip;
    } else {
      want = scale(move, g.tuning.hoverSpeed * pace);
      grip = FLIGHT.hoverGrip;
    }
    holdInAirspace(g, want);
    s.vel = mix(s.vel, want, 1 - Math.exp(-grip * DT));
  }
  advance(s.pos, s.vel, DT);
  const falling = s.vel.y;
  collide(g.city, s.pos, s.vel, FLIGHT.radius);
  if (falling < -MOVES.slamSpeed && s.vel.y > falling * 0.3 && s.landed <= 0) {
    // Come down hard on a roof or a street and the ground knows about it.
    s.landed = 0.5;
    s.vel = scale(s.vel, 0.25);
    blast(g, s.pos, MOVES.slamRadius, MOVES.slamDamage);
    emit(g, "slam", v(s.pos.x, s.pos.y - FLIGHT.radius, s.pos.z));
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
  const past = (out - FLIGHT.airRadius) / 45;
  if (past > 0) {
    want.x -= (pos.x / out) * past * top;
    want.z -= (pos.z / out) * past * top;
  }
  const over = (pos.y - FLIGHT.airCeiling) / 25;
  if (over > 0) want.y -= over * top;
  const outside = past > 0 || over > 0;
  if (outside && !g.outside) g.events.push({ type: "say", text: "Leaving the airspace. Turning you back.", urgent: false });
  g.outside = outside;
}

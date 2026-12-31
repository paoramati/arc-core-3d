import type { EnemyKind, Tuning } from "../types.ts";

export const DT = 1 / 60;

// TWEAK ME: these five are also in the tuning drawer (T).
export const DEFAULT_TUNING: Tuning = {
  hoverSpeed: 26,
  boostSpeed: 64,
  cameraDistance: 9,
  lockAngle: 14,
  energyRegen: 13,
  invulnerable: false,
};

// TWEAK ME: how the suit handles.
export const FLIGHT = {
  radius: 1.6,
  hoverGrip: 5.5, // how fast velocity catches up with the stick
  boostGrip: 2.8,
  dashSpeed: 112,
  dashTime: 0.2,
  dashCooldown: 1.6,
  dashInvuln: 0.28,
  skimDistance: 9,
  skimEnergy: 34, // per second
  airRadius: 330,
  airCeiling: 230,
};

// TWEAK ME: weapons.
export const WEAPONS = {
  boltDamage: 9,
  boltEvery: 0.13,
  boltSpeed: 250,
  range: 230,
  lanceDps: 130,
  lanceDrain: 34,
  lanceWidth: 1.1,
  lanceRestart: 25,
  missileDamage: 40,
  missileSplash: 7,
  missileCooldown: 7,
  missileSpeed: 95,
};

export const SUIT_HP = 100;
export const SPIRE_HP = 1000;
export const SPIRE_REPAIR = 250;
export const MAX_ENEMIES = 36;
export const TRACTOR = 34;

// TWEAK ME: the Hollow. `drain` is Spire damage per second.
export const ENEMIES: Record<
  EnemyKind,
  { hp: number; r: number; speed: number; cells: number; damage: number; drain: number }
> = {
  mite: { hp: 18, r: 1.5, speed: 36, cells: 1, damage: 7, drain: 1.6 },
  interceptor: { hp: 34, r: 2, speed: 46, cells: 2, damage: 16, drain: 2 },
  lancer: { hp: 52, r: 2.2, speed: 26, cells: 3, damage: 11, drain: 3 },
  siege: { hp: 420, r: 5, speed: 17, cells: 7, damage: 14, drain: 11 },
  warden: { hp: 13000, r: 11, speed: 10, cells: 40, damage: 12, drain: 3 },
  pylon: { hp: 420, r: 3, speed: 0, cells: 2, damage: 0, drain: 0 },
};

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
  hoverGrip: 4.4, // how fast velocity catches up with the stick
  boostGrip: 3,
  thrust: 150, // the most the jets can change your speed in hover, in metres a second, per second
  carve: 3.6, // how fast boost swings your flight path round to where you look
  carveCost: 0.9, // speed lost in a hard turn
  dive: 0.32, // extra top speed pointing straight down
  climb: 0.16, // top speed lost pointing straight up
  coast: 0.9, // how fast speed above the top bleeds away. Lower keeps a dive's speed for longer
  bumpSpeed: 30, // hit a wall head-on faster than this to bounce
  bounce: 0.28,
  knock: 1.1, // how hard a hit shoves you, for each point of damage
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

// TWEAK ME: acrobatics. Lengths in seconds, speeds in metres a second.
export const MOVES = {
  roll: { length: 0.44, speed: 58, invuln: 0.3 },
  flip: { length: 0.52, speed: 74, invuln: 0.34 },
  rise: { length: 0.46, speed: 84, invuln: 0.22 },
  comet: { length: 0.75, speed: 135, invuln: 0.1 },
  cooldown: 0.45, // rest between two moves
  repeatRest: 0.6, // added when you repeat the same one
  cometRange: 85,
  cometDamage: 60,
  deflectRadius: 7,
  deflectDamage: 16,
  perfectEnergy: 14,
  flowMax: 5,
  flowTime: 4,
  flowDamage: 0.06, // extra damage for each level of flow
  slamSpeed: 34, // hit a flat surface faster than this to land hard
  slamRadius: 14,
  slamDamage: 30,
  ignite: 15, // the kick when boost lights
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

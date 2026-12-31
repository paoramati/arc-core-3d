// What things in the game look like. Units are metres, seconds and radians. Y is up.

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export interface Box {
  min: V3;
  max: V3;
  kind: "tower" | "bridge" | "spire" | "landmark" | "harbour";
  /** An upright cylinder, as wide as the box. Its width and depth are the same. */
  round?: boolean;
  /** What a landmark or a piece of the harbour is made of. */
  part?: "glass" | "stone" | "concrete" | "steel" | "cargo" | "hull" | "rock";
}

export interface City {
  boxes: Box[];
}

export type Phase = "title" | "patrol" | "brief" | "wave" | "failed" | "levelup" | "shop" | "victory" | "gameover";
export type StatId = "hull" | "output" | "cycle" | "speed" | "tractor" | "repair";
export type WeaponId = "bolts" | "lance" | "missiles" | "thrusters";
export type EnemyKind = "mite" | "interceptor" | "lancer" | "siege" | "warden" | "pylon";
export type Rarity = "common" | "rare" | "prime";

/** Acrobatics, named by the flick that starts them. */
export type MoveKind = "rollLeft" | "rollRight" | "flip" | "rise" | "comet";

/** One step of player intent. `dash` and `missile` are true only on the step they are pressed. */
export interface Input {
  moveX: number;
  moveY: number;
  rise: number;
  boost: boolean;
  dash: boolean;
  fire: boolean;
  autoFire: boolean;
  lance: boolean;
  missile: boolean;
  move: MoveKind | null;
  yaw: number;
  pitch: number;
}

export interface Suit {
  pos: V3;
  prev: V3;
  vel: V3;
  yaw: number;
  pitch: number;
  mode: "hover" | "boost";
  hp: number;
  energy: number;
  energyWait: number;
  overheated: boolean;
  invuln: number;
  dashTime: number;
  dashCool: number;
  dashDir: V3;
  boltCool: number;
  boltSide: 1 | -1;
  missileCool: number;
  skim: number;
  /** The move in progress. `time` counts up to `length`. */
  move: { kind: MoveKind; time: number; length: number; dir: V3; target: number } | null;
  moveCool: number;
  lastMove: MoveKind | null;
  /** While above zero, a dodged hit counts as a perfect evade. */
  evade: number;
  flow: number;
  flowTime: number;
  landed: number;
  /** Time left before another wall hit counts. */
  bumped: number;
  sinceHurt: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  pos: V3;
  vel: V3;
  face: V3;
  hp: number;
  maxHp: number;
  r: number;
  state: "move" | "aim" | "charge" | "stunned" | "drain" | "shielded" | "exposed";
  timer: number;
  cool: number;
  flash: number;
  /** Pylons only: which slot around the Warden. */
  slot: number;
}

export interface Bolt {
  pos: V3;
  vel: V3;
  life: number;
  damage: number;
  target: number;
}

export interface Orb {
  pos: V3;
  vel: V3;
  life: number;
  damage: number;
}

export interface Missile {
  id: number;
  pos: V3;
  vel: V3;
  age: number;
  target: number;
}

export interface Cell {
  pos: V3;
  vel: V3;
  value: number;
  age: number;
}

export interface Portal {
  pos: V3;
  kind: EnemyKind;
  timer: number;
}

export type Offer = { locked: boolean; sold: boolean; cost: number } & (
  | { type: "mark"; weapon: WeaponId; mark: number }
  | { type: "mod"; stat: StatId; rarity: Rarity }
  | { type: "repair" }
);

export interface Pick {
  stat: StatId;
  rarity: Rarity;
}

export interface Tuning {
  hoverSpeed: number;
  boostSpeed: number;
  cameraDistance: number;
  lockAngle: number; // degrees
  energyRegen: number; // per second
  invulnerable: boolean;
}

export type SoundName = "bolt" | "missile" | "dash" | "hit" | "armour" | "shield" | "kill" | "boom" | "cell" | "hurt" | "evade" | "portal" | "aim" | "charge" | "orb" | "spire" | "overheat" | "level" | "buy" | "deny" | "wave" | "win" | "lose" | "crash" | "pylons" | "roll" | "flip" | "rise" | "comet" | "strike" | "deflect" | "perfect" | "ignite" | "slam" | "bump" | "ring";

export type GameEvent =
  | { type: SoundName; pos: V3; size: number; kind?: EnemyKind }
  | { type: "say"; text: string; urgent: boolean };

export interface Game {
  rng: { s: number };
  city: City;
  phase: Phase;
  time: number;
  suit: Suit;
  stats: Record<StatId, number>;
  marks: Record<WeaponId, number>;
  spire: { hp: number; maxHp: number; warned: number };
  /** Which mission is running or on offer, or -1. */
  mission: number;
  /** Finished missions, by index. How many there are sets how tough the Hollow is. */
  done: number[];
  /** A beacon the player turned down, quiet until they leave it. */
  refused: number;
  /** Rings or relays, and how many are finished. */
  targets: V3[];
  reached: number;
  /** Seconds spent restarting the current relay. */
  hold: number;
  /** Quarry destroyed this mission. */
  kills: number;
  spireStart: number;
  why: string;
  early: number;
  failures: number;
  waveTime: number;
  spawnClocks: number[];
  enemies: Enemy[];
  bolts: Bolt[];
  orbs: Orb[];
  missiles: Missile[];
  cells: Cell[];
  portals: Portal[];
  lance: { on: boolean; from: V3; to: V3 };
  lock: number;
  missileLocks: number[];
  aim: V3;
  wallet: number;
  xp: number;
  level: number;
  pendingLevels: number;
  bonus: number;
  picks: Pick[];
  offers: Offer[];
  rerolls: number;
  tally: { kills: number; cells: number; skim: number; topSpeed: number; hits: number };
  outside: boolean;
  tuning: Tuning;
  events: GameEvent[];
  nextId: number;
}

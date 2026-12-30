import type { EnemyKind } from "../types.ts";

export interface Group {
  kind: EnemyKind;
  count: number;
  first: number; // seconds into the mission
  every: number; // seconds between groups
}

export interface Mission {
  name: string;
  kind: "defend" | "hunt" | "race" | "relay" | "boss";
  brief: string;
  needs: number; // missions finished before this one appears
  length: number; // seconds on the clock, 0 means none
  reward: number; // cells for finishing
  at: [x: number, z: number]; // where its beacon stands
  groups: Group[];
  /** Defend: how much Spire power may be lost. */
  allow?: number;
  /** Hunt: what to destroy, and how many. */
  quarry?: { kind: EnemyKind; count: number };
  /** Race: rings in order. */
  rings?: [x: number, y: number, z: number][];
  /** Relay: the nearest roofs to these places. */
  pads?: [x: number, z: number][];
}

const g = (kind: EnemyKind, count: number, first: number, every: number): Group => ({ kind, count, first, every });
export const HOLD = 3.5; // TWEAK ME: seconds to restart a relay
export const DOWNED_COST = 120; // TWEAK ME: Spire power spent bringing a wrecked suit home

// TWEAK ME: what there is to do, and how hard it is. Streets run at 32, 96, 160 and 224 from the middle.
export const MISSIONS: Mission[] = [
  {
    name: "First light", kind: "defend", needs: 0, length: 40, reward: 12, at: [96, 96], allow: 160,
    brief: "Mites are drifting in. Keep them off the Spire until they burn out.",
    groups: [g("mite", 5, 1, 6)],
  },
  {
    name: "Rooftop run", kind: "race", needs: 0, length: 42, reward: 26, at: [160, 32],
    brief: "Test the boosters. Every ring, in order, before the clock runs out. Skim the walls for energy.",
    groups: [],
    rings: [[160, 40, -32], [160, 34, -96], [96, 44, -96], [32, 38, -96], [32, 60, -160], [-32, 46, -160], [-32, 36, -96], [-96, 40, -96], [-96, 34, -32], [-96, 44, 32], [-32, 52, 96], [32, 70, 96]],
  },
  {
    name: "Crossfire", kind: "defend", needs: 1, length: 45, reward: 16, at: [-96, 160], allow: 160,
    brief: "Lancers. They need to see you, so put a tower in the way.",
    groups: [g("mite", 5, 1, 7), g("lancer", 3, 4, 11)],
  },
  {
    name: "Dead relays", kind: "relay", needs: 1, length: 80, reward: 30, at: [-160, -32],
    brief: "Three rooftop relays are out. Hover over each one until it restarts. The Hollow will notice.",
    groups: [g("mite", 4, 6, 10), g("lancer", 1, 14, 18)],
    pads: [[-128, 64], [64, 128], [128, -64]],
  },
  {
    name: "Red lines", kind: "hunt", needs: 2, length: 75, reward: 24, at: [32, -160], quarry: { kind: "interceptor", count: 8 },
    brief: "A pack of Interceptors. Destroy eight. When the line turns bright, dash or roll sideways.",
    groups: [g("interceptor", 3, 1, 11), g("mite", 4, 8, 14)],
  },
  {
    name: "The long pull", kind: "hunt", needs: 3, length: 85, reward: 30, at: [-160, 96], quarry: { kind: "siege", count: 4 },
    brief: "Four siege drones are heading for the Spire. Flank them, or cut through with the Lance.",
    groups: [g("siege", 2, 1, 20), g("mite", 5, 6, 10), g("lancer", 2, 12, 18)],
  },
  {
    name: "Chased", kind: "race", needs: 4, length: 48, reward: 34, at: [160, 160],
    brief: "The same trick, with company. Do not stop to fight.",
    groups: [g("interceptor", 2, 3, 9), g("mite", 5, 6, 12)],
    rings: [[96, 48, 160], [32, 40, 160], [-32, 58, 160], [-96, 40, 160], [-160, 34, 96], [-160, 44, 32], [-160, 60, -32], [-96, 34, -96], [-32, 90, -96], [32, 120, -32], [96, 60, -32], [160, 38, 32], [160, 40, 96]],
  },
  {
    name: "Roof by roof", kind: "relay", needs: 5, length: 100, reward: 40, at: [-32, -224],
    brief: "Four relays, and this time they are waiting for you.",
    groups: [g("lancer", 2, 2, 13), g("mite", 6, 5, 11), g("interceptor", 2, 14, 15)],
    pads: [[-64, -128], [-192, 0], [0, 192], [192, 64]],
  },
  {
    name: "Blackout", kind: "defend", needs: 5, length: 60, reward: 30, at: [96, -160], allow: 260,
    brief: "Everything they have left, all at once.",
    groups: [g("mite", 8, 1, 7), g("lancer", 3, 3, 11), g("interceptor", 3, 6, 11), g("siege", 1, 9, 20)],
  },
  {
    name: "The Warden", kind: "boss", needs: 7, length: 0, reward: 0, at: [-96, -96],
    brief: "It sends the rest. Break its three pylons, then burn it while it is open.",
    groups: [g("warden", 1, 1, 1e9), g("mite", 6, 10, 10), g("interceptor", 3, 18, 17), g("lancer", 2, 26, 21)],
  },
];

export const KIND_NAMES = { defend: "Defend", hunt: "Hunt", race: "Run", relay: "Relay", boss: "Boss" };

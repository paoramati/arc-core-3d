import type { EnemyKind } from "../types.ts";

export interface Group {
  kind: EnemyKind;
  count: number;
  first: number; // seconds into the wave
  every: number; // seconds between groups
}

export interface Wave {
  name: string;
  length: number; // seconds, 0 means until the Warden falls
  brief: string;
  groups: Group[];
}

const g = (kind: EnemyKind, count: number, first: number, every: number): Group => ({ kind, count, first, every });

// TWEAK ME: what arrives, and when.
export const WAVES: Wave[] = [
  { name: "First light", length: 40, brief: "Mites. Shoot them, or strike them with a comet.", groups: [g("mite", 5, 1, 6)] },
  {
    name: "Crossfire",
    length: 45,
    brief: "Lancers. They need to see you. Put a tower in the way.",
    groups: [g("mite", 5, 1, 7), g("lancer", 3, 4, 11)],
  },
  {
    name: "Red lines",
    length: 48,
    brief: "Interceptors. When the line turns bright, dash sideways.",
    groups: [g("mite", 6, 1, 8), g("interceptor", 2, 3, 9), g("lancer", 2, 12, 15)],
  },
  {
    name: "The long pull",
    length: 52,
    brief: "Siege drones want the Spire. Flank them, or cut through with the Lance.",
    groups: [g("siege", 2, 1, 20), g("mite", 6, 5, 8), g("lancer", 2, 9, 13)],
  },
  {
    name: "Swarm",
    length: 52,
    brief: "Too many to count. Missiles.",
    groups: [g("mite", 10, 1, 5.5), g("interceptor", 3, 9, 10), g("lancer", 2, 6, 14)],
  },
  {
    name: "Pincer",
    length: 56,
    brief: "Siege drones from both sides.",
    groups: [g("siege", 2, 1, 16), g("lancer", 3, 7, 12), g("interceptor", 3, 4, 10), g("mite", 6, 10, 9)],
  },
  {
    name: "Blackout",
    length: 60,
    brief: "Everything they have left.",
    groups: [g("mite", 9, 1, 6), g("lancer", 3, 3, 10), g("interceptor", 4, 6, 10), g("siege", 2, 9, 18)],
  },
  {
    name: "The Warden",
    length: 0,
    brief: "Break its three pylons, then burn it while it is open.",
    groups: [g("warden", 1, 1, 1e9), g("mite", 6, 10, 10), g("interceptor", 3, 18, 17), g("lancer", 2, 26, 21)],
  },
];

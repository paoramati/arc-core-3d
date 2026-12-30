import type { Rarity, StatId, WeaponId } from "../types.ts";

export const STATS: Record<StatId, { name: string; unit: string; about: string; add: Record<Rarity, number> }> = {
  hull: { name: "Integrity", unit: "", about: "Maximum suit integrity", add: { common: 15, rare: 25, prime: 40 } },
  output: { name: "Output", unit: "%", about: "All weapon damage", add: { common: 10, rare: 16, prime: 26 } },
  cycle: { name: "Cycle rate", unit: "%", about: "Fire rate, reload and recharge", add: { common: 8, rare: 13, prime: 20 } },
  speed: { name: "Flight speed", unit: "%", about: "Hover and boost speed", add: { common: 6, rare: 10, prime: 15 } },
  tractor: { name: "Tractor range", unit: "%", about: "Pull cells from further away", add: { common: 25, rare: 40, prime: 65 } },
  repair: { name: "Repair", unit: "/s", about: "Integrity restored each second", add: { common: 0.5, rare: 0.9, prime: 1.5 } },
};

export const WEAPON_INFO: Record<WeaponId, { name: string; marks: [string, string, string, string] }> = {
  bolts: { name: "Pulse Bolts", marks: ["Rapid fire", "+30% damage", "Fires pairs", "Bolts burst on impact"] },
  lance: { name: "Arc Lance", marks: ["Piercing beam", "Wider, +35% damage", "Uses 30% less energy", "Kills refund energy"] },
  missiles: { name: "Swarm Missiles", marks: ["4 locks", "5 locks", "6 locks, 25% faster reload", "Two missiles per target"] },
  thrusters: { name: "Thrusters", marks: ["Dash and boost", "Dash returns 30% sooner", "Dash damages nearby drones", "Skimming pays double"] },
};

export const MARK_COST = [0, 0, 28, 58, 105]; // by mark
export const MOD_COST: Record<Rarity, number> = { common: 16, rare: 25, prime: 40 };
export const REPAIR_COST = 20;
export const rerollCost = (n: number) => 3 + n * 3;
export const xpForLevel = (level: number) => 10 + level * 6;

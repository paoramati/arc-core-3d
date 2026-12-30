// Between waves: calibration picks and the shop.
import { SPIRE_REPAIR } from "../data/tuning.ts";
import { MARK_COST, MOD_COST, REPAIR_COST, STATS, rerollCost } from "../data/upgrades.ts";
import { WAVES } from "../data/waves.ts";
import type { Game, Offer, Pick, Rarity, StatId, WeaponId } from "../types.ts";
import { emit } from "./events.ts";
import { random } from "./vec.ts";
import { openShop, startWave } from "./waves.ts";

const STAT_IDS = Object.keys(STATS) as StatId[];

function rarity(g: Game): Rarity {
  const roll = random(g.rng) - g.wave * 0.015;
  return roll < 0.06 ? "prime" : roll < 0.32 ? "rare" : "common";
}

function shuffled<T>(g: Game, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random(g.rng) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const rollPicks = (g: Game): Pick[] =>
  shuffled(g, STAT_IDS).slice(0, 3).map((stat) => ({ stat, rarity: rarity(g) }));

function raise(g: Game, stat: StatId, size: Rarity) {
  const amount = STATS[stat].add[size];
  g.stats[stat] += amount;
  if (stat === "hull") g.suit.hp += amount;
}

export function choosePick(g: Game, index: number) {
  const pick = g.picks[index];
  if (g.phase !== "levelup" || !pick) return;
  raise(g, pick.stat, pick.rarity);
  emit(g, "buy", g.suit.pos);
  g.pendingLevels--;
  if (g.pendingLevels > 0) g.picks = rollPicks(g);
  else {
    g.picks = [];
    openShop(g);
  }
}

/** Fills the four shelves. Locked offers stay where they are. */
export function stockShop(g: Game) {
  const kept = g.offers.map((o) => (o.locked && !o.sold ? o : null));
  const taken = new Set(kept.map((o) => (o?.type === "mark" ? o.weapon : "")));
  const marks = shuffled(g, (Object.keys(g.marks) as WeaponId[]).filter((w) => g.marks[w] < 4 && !taken.has(w)));
  const mods = shuffled(g, STAT_IDS);
  const needsRepair = g.spire.hp < g.spire.maxHp * 0.8 && !kept.some((o) => o?.type === "repair");
  const fresh = (slot: number): Offer => {
    const base = { locked: false, sold: false };
    if (slot === 3 && needsRepair) return { ...base, type: "repair", cost: REPAIR_COST };
    const weapon = slot < 2 || random(g.rng) < 0.3 ? marks.pop() : undefined;
    if (weapon) {
      const mark = g.marks[weapon] + 1;
      return { ...base, type: "mark", weapon, mark, cost: MARK_COST[mark]! };
    }
    const size = rarity(g);
    return { ...base, type: "mod", stat: mods.pop()!, rarity: size, cost: MOD_COST[size] };
  };
  g.offers = [0, 1, 2, 3].map((slot) => kept[slot] ?? fresh(slot));
}

export function buy(g: Game, index: number): boolean {
  const o = g.offers[index];
  if (g.phase !== "shop" || !o || o.sold || g.wallet < o.cost) {
    emit(g, "deny", g.suit.pos);
    return false;
  }
  g.wallet -= o.cost;
  o.sold = true;
  o.locked = false;
  if (o.type === "mark") g.marks[o.weapon] = o.mark;
  else if (o.type === "mod") raise(g, o.stat, o.rarity);
  else {
    g.spire.hp = Math.min(g.spire.maxHp, g.spire.hp + SPIRE_REPAIR);
    const left = g.spire.hp / g.spire.maxHp;
    g.spire.warned = left < 0.25 ? 3 : left < 0.5 ? 2 : left < 0.85 ? 1 : 0;
  }
  emit(g, "buy", g.suit.pos);
  return true;
}

export function toggleLock(g: Game, index: number) {
  const o = g.offers[index];
  if (g.phase === "shop" && o && !o.sold) o.locked = !o.locked;
}

export function reroll(g: Game): boolean {
  const cost = rerollCost(g.rerolls);
  if (g.phase !== "shop" || g.wallet < cost) {
    emit(g, "deny", g.suit.pos);
    return false;
  }
  g.wallet -= cost;
  g.rerolls++;
  stockShop(g);
  emit(g, "buy", g.suit.pos);
  return true;
}

export function leaveShop(g: Game) {
  if (g.phase === "shop" && g.wave + 1 < WAVES.length) startWave(g, g.wave + 1);
}

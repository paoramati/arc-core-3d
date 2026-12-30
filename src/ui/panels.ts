// Title, pause, calibration, Armory and results.
import { SPIRE_REPAIR } from "../data/tuning.ts";
import { STATS, WEAPON_INFO, rerollCost } from "../data/upgrades.ts";
import { WAVES } from "../data/waves.ts";
import { buy, choosePick, leaveShop, reroll, toggleLock } from "../sim/armory.ts";
import type { Game, Offer, StatId, WeaponId } from "../types.ts";

const panel = document.getElementById("panel")!;

export type Screen = "none" | "title" | "paused" | "levelup" | "shop" | "victory" | "gameover";

export interface PanelHooks {
  game: () => Game;
  begin: () => void;
  resume: () => void;
  quit: () => void;
  /** Called after any choice, so the main loop can react to a new phase. */
  changed: () => void;
}

const KEYS = `<div class="keys"><span><kbd>WASD</kbd>Move</span><span><kbd>Mouse</kbd>Aim and fire</span><span><kbd>Space</kbd><kbd>C</kbd>Up, down</span><span><kbd>Shift</kbd>Tap to dash, hold to boost</span><span><kbd>E</kbd>Lance</span><span><kbd>Q</kbd>Missiles</span><span><kbd>A</kbd><kbd>A</kbd> or <kbd>D</kbd><kbd>D</kbd> Roll</span><span><kbd>S</kbd><kbd>S</kbd>Flip round</span><span><kbd>R</kbd>Comet strike, or climb</span></div>`;
const FINGERS = `<div class="keys"><span>Left thumb flies. Push past the ring to boost.</span><span>Right thumb aims. Bolts fire by themselves.</span><span>Flick it sideways to roll, down to flip round, up to strike.</span></div>`;

const amount = (stat: StatId, n: number) => `+${n}${STATS[stat].unit}`;
const RARITY = { common: "Common", rare: "Rare", prime: "Prime" };

function offerCard(o: Offer, i: number, wallet: number) {
  let body: string;
  let kind: string;
  if (o.type === "mark") {
    const info = WEAPON_INFO[o.weapon];
    kind = "mark";
    body = `<small>Weapon, Mark ${o.mark}</small><strong>${info.name}</strong>
      <div class="pips">${[1, 2, 3, 4].map((m) => `<i class="${m < o.mark ? "on" : m === o.mark ? "next" : ""}"></i>`).join("")}</div><p>${info.marks[o.mark - 1]}</p>`;
  } else if (o.type === "mod") {
    const stat = STATS[o.stat];
    kind = o.rarity;
    body = `<small>${RARITY[o.rarity]} mod</small><strong>${stat.name}</strong><span class="big">${amount(o.stat, stat.add[o.rarity])}</span><p>${stat.about}</p>`;
  } else {
    kind = "repair";
    body = `<small>City</small><strong>Repair the Spire</strong><span class="big">+${SPIRE_REPAIR}</span><p>Damage carries over between waves</p>`;
  }
  return `<div class="card ${kind} ${o.sold ? "sold" : ""}">${body}<div class="row">
    <button class="buy" type="button" data-buy="${i}" ${o.sold || wallet < o.cost ? "disabled" : ""}>${o.sold ? "Fitted" : `${o.cost} cells`}</button>
    ${o.sold ? "" : `<button class="hold" type="button" data-hold="${i}" aria-pressed="${o.locked}" title="Keep this offer for next time">${o.locked ? "Kept" : "Keep"}</button>`}</div></div>`;
}

function build(g: Game) {
  const stats = (Object.keys(STATS) as StatId[]).filter((s) => g.stats[s]).map((s) => `<span>${STATS[s].name} <b>+${Math.round(g.stats[s] * 10) / 10}${STATS[s].unit}</b></span>`);
  const marks = (Object.keys(g.marks) as WeaponId[]).map((w) => `<span>${WEAPON_INFO[w].name} <b>Mark ${g.marks[w]}</b></span>`);
  return `<div class="build">${[...marks, ...stats].join("")}</div>`;
}

export function createPanels(hooks: PanelHooks) {
  let now: Screen = "none";

  function draw(screen: Screen, touch: boolean) {
    now = screen;
    const g = hooks.game();
    const focus = (document.activeElement as HTMLElement | null)?.dataset;
    const was = focus?.buy ? `[data-buy="${focus.buy}"]` : focus?.hold ? `[data-hold="${focus.hold}"]` : focus?.do ? `[data-do="${focus.do}"]` : "";
    panel.className = `panel ${screen === "none" ? "" : "on"} ${screen === "title" ? "title" : "shade"}`;
    const help = touch ? FINGERS : KEYS;
    if (screen === "none") panel.innerHTML = "";
    if (screen === "title")
      panel.innerHTML = `<div><h1>Arc Core</h1><p>The Hollow come at dusk to drain the Spire. Seven waves, then the thing that sends them. Fly low, fly close, and do not let the city go dark.</p>
        <div class="row"><button class="go" id="play" type="button" data-do="begin">Engage suit</button></div>${help}</div>`;
    if (screen === "paused")
      panel.innerHTML = `<div class="sheet" style="max-width:560px"><h2>Paused</h2><div class="row"><button class="go" id="resume" type="button" data-do="resume">Resume</button><button class="soft" type="button" data-do="begin">Restart</button><button class="soft" type="button" data-do="quit">Leave</button></div>${help}${build(g)}</div>`;
    if (screen === "levelup")
      panel.innerHTML = `<div class="sheet"><header><div><h2>Calibrate</h2><p>${g.pendingLevels > 1 ? `${g.pendingLevels} levels to spend` : "One level to spend"}. Pick a stat to raise.</p></div></header>
        <div class="cards picks">${g.picks
          .map((p, i) => `<button class="card ${p.rarity}" type="button" data-pick="${i}"><small>${RARITY[p.rarity]}</small><strong>${STATS[p.stat].name}</strong><span class="big">${amount(p.stat, STATS[p.stat].add[p.rarity])}</span><span>${STATS[p.stat].about}</span></button>`)
          .join("")}</div>${build(g)}</div>`;
    if (screen === "shop") {
      const next = WAVES[g.wave + 1]!;
      const cost = rerollCost(g.rerolls);
      panel.innerHTML = `<div class="sheet"><header><div><h2>Armory</h2><p>${g.bonus ? `${g.bonus} loose cells banked. They double your next pickups.` : `Wave ${g.wave + 1} held.`}</p></div>
        <div class="wallet"><b id="wallet">${g.wallet}</b> cells</div></header>
        <div class="cards shop">${g.offers.map((o, i) => offerCard(o, i, g.wallet)).join("")}</div>${build(g)}
        <div class="row foot"><button class="soft" type="button" data-do="reroll" ${g.wallet < cost ? "disabled" : ""}>Reroll, ${cost} cells</button>
        <span class="next"><b>Next: ${next.name}.</b> ${next.brief}</span><button class="go" id="launch" type="button" data-do="launch">Launch</button></div></div>`;
    }
    if (screen === "victory" || screen === "gameover") {
      const won = screen === "victory";
      const t = g.tally;
      const why = won ? "The Warden is down and Meridian is still lit." : g.spire.hp <= 0 ? "The Spire went dark. Siege drones and Mites drain it whenever you are far away." : `The suit gave out in wave ${g.wave + 1}, ${WAVES[g.wave]!.name}.`;
      panel.innerHTML = `<div class="sheet" style="max-width:720px"><div><h2>${won ? "The lights stay on" : "Meridian is dark"}</h2><p style="margin-top:8px;font-size:18px">${why}</p></div>
        <div class="results">${[[t.kills, "drones destroyed"], [t.cells, "cells collected"], [`${Math.round(t.skim)} s`, "spent skimming"], [`${Math.round(t.topSpeed)}`, "m/s top speed"], [`${Math.round((g.spire.hp / g.spire.maxHp) * 100)}%`, "Spire power left"]].map(([n, l]) => `<div><b>${n}</b>${l}</div>`).join("")}</div>
        ${build(g)}<div class="row"><button class="go" id="again" type="button" data-do="begin">Fly again</button><button class="soft" type="button" data-do="quit">Title</button></div></div>`;
    }
    const target = (was && panel.querySelector<HTMLElement>(was)) || panel.querySelector<HTMLElement>(".go");
    if (screen !== "none" && screen !== "title") target?.focus({ preventScroll: true });
  }

  panel.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!el) return;
    const g = hooks.game();
    const d = el.dataset;
    if (d.pick) choosePick(g, Number(d.pick));
    else if (d.buy) buy(g, Number(d.buy));
    else if (d.hold) toggleLock(g, Number(d.hold));
    else if (d.do === "reroll") reroll(g);
    else if (d.do === "launch") leaveShop(g);
    else if (d.do === "begin") return hooks.begin();
    else if (d.do === "resume") return hooks.resume();
    else if (d.do === "quit") return hooks.quit();
    hooks.changed();
  });

  return { draw, screen: () => now };
}

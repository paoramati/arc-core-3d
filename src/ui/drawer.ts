// The tuning drawer: change how it feels while it runs.
import { DEFAULT_TUNING } from "../data/tuning.ts";
import { winMission } from "../sim/game.ts";
import { gain } from "../sim/waves.ts";
import type { Game, Tuning } from "../types.ts";

const SLIDERS: [keyof Omit<Tuning, "invulnerable">, string, number, number, number][] = [
  ["hoverSpeed", "Hover speed", 10, 60, 1],
  ["boostSpeed", "Boost speed", 30, 130, 1],
  ["cameraDistance", "Camera distance", 5, 20, 0.5],
  ["lockAngle", "Lock cone, degrees", 2, 40, 1],
  ["energyRegen", "Core recharge", 0, 60, 1],
];

export function createDrawer(tuning: Tuning, hooks: { game: () => Game; changed: () => void; info: () => string }) {
  const el = document.getElementById("tuning")!;
  el.innerHTML = `${SLIDERS.map(([id, name, min, max, step]) => `<label for="s-${id}">${name}<output id="o-${id}">${tuning[id]}</output><input id="s-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${tuning[id]}"></label>`).join("")}
    <label class="check"><input id="s-safe" type="checkbox">Nothing takes damage</label>
    <div class="row"><button id="more-cells" type="button">+50 cells</button><button id="skip" type="button">Win mission</button><button id="reset" type="button">Reset</button></div><pre id="live"></pre>`;
  const input = (id: string) => el.querySelector<HTMLInputElement>(`#s-${id}`)!;
  const show = () => {
    for (const [id] of SLIDERS) {
      input(id).value = String(tuning[id]);
      el.querySelector(`#o-${id}`)!.textContent = String(tuning[id]);
    }
    input("safe").checked = tuning.invulnerable;
  };
  for (const [id] of SLIDERS)
    input(id).addEventListener("input", () => {
      tuning[id] = Number(input(id).value);
      show();
    });
  input("safe").addEventListener("change", () => (tuning.invulnerable = input("safe").checked));
  el.querySelector("#more-cells")!.addEventListener("click", () => {
    gain(hooks.game(), 50);
    hooks.changed();
  });
  el.querySelector("#skip")!.addEventListener("click", () => {
    if (hooks.game().phase !== "wave") return;
    winMission(hooks.game());
    el.hidden = true; // it would cover the Launch button
    hooks.changed();
  });
  el.querySelector("#reset")!.addEventListener("click", () => {
    Object.assign(tuning, DEFAULT_TUNING);
    show();
  });
  return {
    toggle: () => (el.hidden = !el.hidden),
    open: () => !el.hidden,
    refresh() {
      if (!el.hidden) el.querySelector("#live")!.textContent = hooks.info();
    },
  };
}

import "./styles.css";
import { isMuted, mood, play, setMuted, startAudio } from "./audio/sound.ts";
import { DEFAULT_TUNING, DT } from "./data/tuning.ts";
import { createView } from "./render/view.ts";
import { begin, idleInput, newGame, step } from "./sim/game.ts";
import { pilot, pilotMenus } from "./sim/pilot.ts";
import { MISSIONS } from "./data/missions.ts";
import { startMission } from "./sim/missions.ts";
import type { Game, Input } from "./types.ts";
import { createDrawer } from "./ui/drawer.ts";
import { createHud } from "./ui/hud.ts";
import { createControls, type PadAction } from "./ui/input.ts";
import { createPanels, type Screen } from "./ui/panels.ts";

const $ = (id: string) => document.getElementById(id)!;
// ?seed=7 repeats a run, ?quality=0..3 pins the detail, ?watch lets the autopilot play, ?mission=10 starts at that mission.
const query = new URLSearchParams(location.search);
const number = (key: string) => (query.has(key) ? Number(query.get(key)) : undefined);
const watching = query.has("watch");

const still = matchMedia("(prefers-reduced-motion: reduce)");
const tuning = { ...DEFAULT_TUNING };
const box = $("game");
const canvas = $("view") as HTMLCanvasElement;
const freshSeed = () => number("seed") ?? Math.floor(Math.random() * 2 ** 31);

/** The title screen shows the autopilot fighting a real wave. */
function demo(): Game {
  const d = newGame(3);
  d.tuning.invulnerable = true;
  startMission(d, 4);
  return d;
}

let playing = false; // false on the title screen
let paused = false;
let game = demo();
let auto: Input = idleInput();
let slow = 0; // seconds of slow motion left
let left = 0; // real time not yet simulated
const view = createView(canvas, game.city, number("quality"));
const hud = createHud(view);

const inAir = () => game.phase === "wave" || game.phase === "patrol";
const flying = () => playing && !paused && inAir();
const screen = (): Screen => (!playing ? "title" : paused ? "paused" : game.phase === "wave" || game.phase === "patrol" || game.phase === "title" ? "none" : game.phase);

const controls = createControls(canvas, {
  active: flying,
  lost: () => flying() && !watching && pause(),
  switched: () => refresh(),
});
const panels = createPanels({
  game: () => game,
  begin: () => start(),
  resume: () => resume(),
  quit() {
    playing = false;
    paused = false;
    game = demo();
    auto = idleInput();
    view.reset();
    hud.clear();
    refresh();
  },
  changed: () => afterChoice(),
});
const drawer = createDrawer(tuning, {
  game: () => game,
  changed: () => afterChoice(),
  info() {
    const s = game.suit;
    const v = view.stats();
    return `${Math.round(fps)} fps, ${v.calls} draw calls, detail ${3 - v.quality}\n${game.phase}, ${s.mode}, ${game.enemies.length} drones\nat ${[s.pos.x, s.pos.y, s.pos.z].map((n) => n.toFixed(0)).join(", ")}, facing ${((Math.round((-controls.look.yaw * 180) / Math.PI) % 360) + 360) % 360}°`;
  },
});

function refresh() {
  const now = screen();
  box.classList.toggle("by-touch", controls.device === "touch");
  box.classList.toggle("by-pad", controls.device === "pad");
  for (const key of box.querySelectorAll<HTMLElement>("#chips kbd")) key.textContent = (controls.device === "pad" ? key.dataset.pad : key.dataset.key) ?? "";
  $("hud").hidden = !playing;
  $("touch").hidden = controls.device !== "touch" || now !== "none";
  $("b-mute").classList.toggle("muted", isMuted());
  for (const id of ["flight", "chips"]) $(id).hidden = now !== "none";
  panels.draw(now, controls.device);
  if (now !== "none") controls.free();
}

function start() {
  startAudio();
  game = newGame(freshSeed());
  game.tuning = tuning; // shared with the drawer, so changes apply at once
  begin(game);
  const jump = number("mission");
  if (jump) {
    const i = Math.min(MISSIONS.length, Math.max(1, jump)) - 1;
    game.done = MISSIONS.map((_, n) => n).slice(0, MISSIONS[i]!.needs);
    startMission(game, i);
  }
  playing = true;
  paused = false;
  left = 0;
  auto = { ...idleInput(), yaw: game.suit.yaw };
  controls.face(game.suit.yaw);
  controls.release();
  view.reset();
  hud.clear();
  refresh();
  if (!watching) controls.capture();
}

function pause() {
  if (!flying()) return;
  paused = true;
  controls.release();
  refresh();
}

function resume() {
  if (!paused) return;
  paused = false;
  startAudio();
  refresh();
  if (!watching) controls.capture();
}

function afterChoice() {
  report();
  // Skipping a wave from the paused drawer moves on, so it is no longer a pause.
  if (!inAir() || game.phase === "patrol") paused = false;
  if (flying()) {
    controls.release();
    view.reset();
    if (!drawer.open() && !watching) controls.capture();
  }
  refresh();
}

/** Hands what just happened to sound, light and the HUD. */
function report() {
  const events = game.events.splice(0);
  view.react(events, game.suit.vel);
  for (const e of events) {
    // A moment of slow motion after a clean dodge or a solid hit.
    if (e.type === "perfect") slow = Math.max(slow, 0.3);
    if (e.type === "strike") slow = Math.max(slow, 0.14);
    if (e.type === "flip" && playing && !watching) controls.swing(Math.PI);
  }
  if (!playing) return;
  hud.react(events);
  for (const e of events) if (e.type !== "say") play(e.type, e.pos, game.suit.pos, e.kind);
}

function mute() {
  setMuted(!isMuted());
  $("b-mute").classList.toggle("muted", isMuted());
}

function fullscreen() {
  const on = !!document.fullscreenElement || box.classList.contains("fill");
  if (on) {
    box.classList.remove("fill");
    if (document.fullscreenElement) void document.exitFullscreen();
    return;
  }
  // Fill the page anyway, for browsers and frames that refuse real fullscreen.
  box.classList.add("fill");
  box.requestFullscreen?.().catch(() => {});
}
document.addEventListener("fullscreenchange", () => box.classList.toggle("fill", !!document.fullscreenElement));

const tune = () => {
  drawer.toggle();
  if (drawer.open()) pause();
};
$("b-pause").addEventListener("click", () => (paused ? resume() : pause()));
$("b-mute").addEventListener("click", mute);
$("b-full").addEventListener("click", fullscreen);
$("b-tune").addEventListener("click", tune);
addEventListener("keydown", (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "KeyP" || e.code === "Escape") paused ? resume() : pause();
  if (e.code === "KeyM") mute();
  if (e.code === "KeyF") fullscreen();
  if (e.code === "KeyT" && playing) tune();
});

// Browsers may keep sound off until a key or click, and a gamepad button does not always count.
for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => playing && startAudio());

function onPad(action: PadAction) {
  if (action === "start" && playing && (paused || inAir())) return paused ? resume() : pause();
  if (screen() === "none") return;
  controls.release(); // the button that picks a menu item should not also fly the suit
  panels.press(action === "start" ? "ok" : action);
}

let last = performance.now();
let fps = 60;
let shown = screen();
let ended = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const real = Math.max(0, (now - last) / 1000);
  last = now;
  if (real > 0) fps += (1 / real - fps) * 0.06;
  const dt = Math.min(0.1, real);
  const action = controls.poll(dt);
  if (action) onPad(action);
  const live = flying() || !playing;
  if (live) {
    slow = Math.max(0, slow - dt);
    left += dt * (slow > 0 && playing && !still.matches ? 0.3 : 1);
    while (left >= DT) {
      left -= DT;
      const robot = !playing || watching;
      if (robot) auto = pilot(game, auto);
      step(game, robot ? auto : controls.read());
      if (!playing && game.phase !== "wave") {
        game = demo();
        view.reset();
      }
    }
    report();
  }
  if (watching && playing && !inAir() && game.phase !== "victory" && game.phase !== "gameover" && (ended += dt) > 1.5) {
    ended = 0;
    pilotMenus(game);
    report();
  }
  const robot = !playing || watching;
  const look = robot ? game.suit : controls.look;
  const over = game.phase === "failed" || game.phase === "gameover" || game.phase === "victory";
  view.draw(game, { yaw: look.yaw, pitch: look.pitch, alpha: live ? left / DT : 1, dt, cinematic: !playing || over, frozen: !live && !over });
  if (playing) {
    if (live) hud.draw(game, dt);
    const near = game.enemies.filter((e) => Math.hypot(e.pos.x - game.suit.pos.x, e.pos.z - game.suit.pos.z) < 130).length;
    const s = game.suit;
    mood({
      playing: live,
      speed: Math.hypot(s.vel.x, s.vel.y, s.vel.z),
      lance: game.lance.on,
      draining: game.enemies.some((e) => e.state === "drain" || e.kind === "warden"),
      danger: Math.min(1, near / 12 + (s.hp < 40 ? 0.35 : 0)),
    });
  }
  drawer.refresh();
  const next = screen();
  if (next !== shown) {
    shown = next;
    if (next !== "none") hud.clear();
    controls.release();
    refresh();
  }
}
refresh();
requestAnimationFrame(loop);

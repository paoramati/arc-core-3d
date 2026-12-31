// Turns keys, mouse, fingers and gamepad into one Input record.
import type { Input, MoveKind } from "../types.ts";
import { createPad, PAD, type Way } from "./gamepad.ts";

const LOOK = 0.0022; // TWEAK ME: radians per pixel of mouse
const TOUCH_LOOK = 0.0062; // TWEAK ME: radians per pixel of finger
const PAD_LOOK = { yaw: 2.9, pitch: 1.9 }; // TWEAK ME: radians per second with the right stick pushed all the way
const PAD_CURVE = 1.8; // TWEAK ME: above 1, small pushes of the right stick aim more finely
const FLICK = 0.75; // TWEAK ME: pixels per millisecond for a drag to count as a flick
const TAP_GAP = 260; // milliseconds between the two taps of a double-tap
const RING = 52; // pixels the stick travels before it boosts

/** What the player last used. */
export type Device = "keys" | "touch" | "pad";
export type PadAction = "start" | "ok" | "back" | Way;

export interface Controls {
  read(): Input;
  /** Asks the gamepad for news. Call once a frame, menus included. Returns any menu action. */
  poll(dt: number): PadAction | null;
  look: { yaw: number; pitch: number };
  release(): void;
  capture(): void;
  /** Lets go of the mouse on purpose, which is not the same as losing it. */
  free(): void;
  /** Points the view, cancelling any swing. */
  face(yaw: number): void;
  /** Swings the view round over a moment, for flips. */
  swing(angle: number): void;
  device: Device;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function createControls(view: HTMLElement, hooks: { active: () => boolean; lost: () => void; switched: () => void }): Controls {
  const look = { yaw: 0, pitch: 0 };
  const keys = new Set<string>();
  const press = { dash: false, missile: false, move: null as MoveKind | null };
  const taps = new Map<string, number>();
  let swinging = 0;
  const DOUBLE: Record<string, MoveKind> = { KeyA: "rollLeft", ArrowLeft: "rollLeft", KeyD: "rollRight", ArrowRight: "rollRight", KeyS: "flip", ArrowDown: "flip", KeyW: "comet", ArrowUp: "comet", Space: "rise" };
  const mouse = { fire: false, lance: false };
  const held = { lance: false, up: false, down: false };
  const stick = { id: -1, x: 0, y: 0, mx: 0, my: 0, boost: false };
  const lookers = new Map<number, { x: number; y: number; x0: number; y0: number; t0: number; yaw: number; pitch: number }>();
  const watch = (e: PointerEvent) => lookers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, ...look });
  let locked = false;
  const pad = createPad();

  const turn = (dx: number, dy: number, k: number) => {
    look.yaw -= dx * k;
    look.pitch = Math.max(-1.35, Math.min(1.35, look.pitch - dy * k));
  };
  const letGo = () => {
    keys.clear();
    pad.drop();
    lookers.clear();
    Object.assign(press, { dash: false, missile: false, move: null });
    Object.assign(mouse, { fire: false, lance: false });
    Object.assign(held, { lance: false, up: false, down: false });
    Object.assign(stick, { id: -1, mx: 0, my: 0, boost: false });
    drawStick();
    for (const b of document.querySelectorAll("#touch .on")) b.classList.remove("on");
  };

  // Keyboard. Ctrl is never used, because Ctrl+W closes the tab.
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !hooks.active()) return;
    if (api.device === "pad") use("keys");
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code.startsWith("Shift")) press.dash = true;
      if (e.code === "KeyQ") press.missile = true;
      if (e.code === "KeyR") press.move = "comet";
      const move = DOUBLE[e.code];
      if (move) {
        if (e.timeStamp - (taps.get(e.code) ?? -1e9) < TAP_GAP) {
          press.move = move;
          taps.delete(e.code);
        } else taps.set(e.code, e.timeStamp);
      }
    }
    keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => (letGo(), hooks.lost()));
  document.addEventListener("visibilitychange", () => document.hidden && (letGo(), hooks.lost()));

  // Mouse.
  document.addEventListener("pointerlockchange", () => {
    const now = document.pointerLockElement === view;
    if (locked && !now) {
      letGo();
      hooks.lost();
    }
    locked = now;
  });
  addEventListener("mousemove", (e) => {
    if (!hooks.active() || api.device === "touch") return;
    // Some frames refuse pointer lock. Plain movement still steers there.
    if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turn(e.movementX, e.movementY, LOOK);
  });
  view.addEventListener("contextmenu", (e) => e.preventDefault());
  view.addEventListener("pointerdown", (e) => {
    if (!hooks.active()) return;
    if (e.pointerType === "mouse") {
      use("keys");
      api.capture();
      if (e.button === 0) mouse.fire = true;
      if (e.button === 2) mouse.lance = true;
      return;
    }
    use("touch");
    e.preventDefault();
    if (e.clientX < innerWidth * 0.45 && stick.id < 0) {
      Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, mx: 0, my: 0, boost: false });
      drawStick();
    } else watch(e);
  });
  addEventListener("mouseup", (e) => {
    if (e.button === 0) mouse.fire = false;
    if (e.button === 2) mouse.lance = false;
  });

  // Fingers.
  addEventListener("pointermove", (e) => {
    if (e.pointerId === stick.id) {
      const dx = e.clientX - stick.x;
      const dy = e.clientY - stick.y;
      const d = Math.hypot(dx, dy);
      const k = Math.min(1, d / RING) / (d || 1);
      stick.mx = dx * k;
      stick.my = -dy * k;
      // Past the ring and mostly forward means boost. It is easier to stay in than to enter.
      stick.boost = d > RING * (stick.boost ? 1.05 : 1.35) && stick.my > (stick.boost ? 0.3 : 0.55);
      drawStick();
    }
    const from = lookers.get(e.pointerId);
    if (from) {
      turn(e.clientX - from.x, e.clientY - from.y, TOUCH_LOOK);
      from.x = e.clientX;
      from.y = e.clientY;
    }
  });
  const lift = (e: PointerEvent) => {
    const from = lookers.get(e.pointerId);
    if (from && e.type === "pointerup") {
      // Short, fast and mostly one way is a flick. Anything slower was aiming.
      const dx = e.clientX - from.x0;
      const dy = e.clientY - from.y0;
      const far = Math.hypot(dx, dy);
      const time = Math.max(1, e.timeStamp - from.t0);
      const straight = Math.max(Math.abs(dx), Math.abs(dy)) > Math.min(Math.abs(dx), Math.abs(dy)) * 1.6;
      if (far > 44 && time < 230 && far / time > FLICK && straight) {
        press.move = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "rollRight" : "rollLeft") : dy < 0 ? "comet" : "flip";
        // Give back the turn the flick caused.
        Object.assign(look, { yaw: from.yaw, pitch: from.pitch });
      }
    }
    lookers.delete(e.pointerId);
    if (e.pointerId === stick.id) {
      Object.assign(stick, { id: -1, mx: 0, my: 0, boost: false });
      drawStick();
    }
  };
  addEventListener("pointerup", lift);
  addEventListener("pointercancel", lift);

  function drawStick() {
    const el = $("stick");
    el.classList.toggle("held", stick.id >= 0);
    el.classList.toggle("boost", stick.boost);
    if (stick.id >= 0) Object.assign(el.style, { left: `${stick.x}px`, top: `${stick.y}px`, bottom: "auto" });
    else el.removeAttribute("style");
    const far = stick.boost ? 1.3 : 1;
    (el.firstElementChild as HTMLElement).style.transform = `translate(${stick.mx * RING * far}px, ${-stick.my * RING * far}px)`;
  }

  const button = (id: string, down: () => void, up: () => void = () => {}, aims = false) => {
    const el = $(id);
    el.addEventListener("pointerdown", (e) => {
      if (!hooks.active()) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add("on");
      // Dragging from a weapon button also aims, so one thumb can do both.
      if (aims) watch(e);
      down();
    });
    for (const type of ["pointerup", "pointercancel"]) el.addEventListener(type, () => (el.classList.remove("on"), up()));
  };
  button("t-lance", () => (held.lance = true), () => (held.lance = false), true);
  button("t-missile", () => (press.missile = true), undefined, true);
  button("t-dash", () => (press.dash = true), undefined, true);
  button("t-up", () => (held.up = true), () => (held.up = false));
  button("t-down", () => (held.down = true), () => (held.down = false));

  function use(device: Device) {
    if (api.device === device) return;
    api.device = device;
    hooks.switched();
  }

  const axis = (plus: string[], minus: string[]) => Number(plus.some((k) => keys.has(k))) - Number(minus.some((k) => keys.has(k)));
  const api: Controls = {
    look,
    device: matchMedia("(pointer: coarse)").matches ? "touch" : "keys",
    release: letGo,
    free() {
      // The browser confirms this late. Forget the lock now, or a quick resume would look like losing the mouse and pause again.
      locked = false;
      if (document.pointerLockElement) document.exitPointerLock();
    },
    face(yaw) {
      swinging = 0;
      Object.assign(look, { yaw, pitch: 0 });
    },
    swing: (angle) => void (swinging += angle),
    capture() {
      if (api.device !== "keys" || document.pointerLockElement === view) return;
      try {
        // Some browsers return a promise and some return nothing.
        (view.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {});
      } catch {}
    },
    poll(dt) {
      const state = pad.poll();
      if (state === "lost" && api.device === "pad") hooks.lost();
      // A pad also reaches windows the player is not looking at.
      if (!document.hasFocus()) {
        pad.drop();
        return null;
      }
      if (state === "used") use("pad");
      if (pad.hit(PAD.start)) return "start";
      if (!hooks.active()) return pad.hit(PAD.a) ? "ok" : pad.hit(PAD.b) ? "back" : pad.way;
      const { x, y } = pad.look;
      const k = Math.hypot(x, y) ** (PAD_CURVE - 1) * dt;
      if (x || y) turn(x * k * PAD_LOOK.yaw, -y * k * PAD_LOOK.pitch, 1);
      if (pad.hit(PAD.rb)) press.dash = true;
      if (pad.hit(PAD.lb)) press.missile = true;
      if (pad.hit(PAD.left)) press.move = "rollLeft";
      if (pad.hit(PAD.right)) press.move = "rollRight";
      if (pad.hit(PAD.x)) press.move = pad.move.x < 0 ? "rollLeft" : "rollRight";
      if (pad.hit(PAD.down) || pad.hit(PAD.r3)) press.move = "flip";
      if (pad.hit(PAD.up) || pad.hit(PAD.y)) press.move = "comet";
      return null;
    },
    read() {
      const part = Math.abs(swinging) < 0.01 ? swinging : swinging * 0.13;
      look.yaw += part;
      swinging -= part;
      const input: Input = {
        moveX: stick.mx || axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]) || pad.move.x,
        moveY: stick.my || axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]) || pad.move.y,
        rise: Number(held.up) - Number(held.down) || axis(["Space"], ["KeyC"]) || Number(pad.down(PAD.a)) - Number(pad.down(PAD.b)),
        boost: stick.boost || keys.has("ShiftLeft") || keys.has("ShiftRight") || pad.down(PAD.rb),
        dash: press.dash,
        missile: press.missile,
        move: press.move,
        fire: mouse.fire || pad.down(PAD.rt),
        autoFire: api.device === "touch",
        lance: mouse.lance || held.lance || keys.has("KeyE") || pad.down(PAD.lt),
        yaw: look.yaw,
        pitch: look.pitch,
      };
      press.dash = false;
      press.missile = false;
      press.move = null;
      return input;
    },
  };
  return api;
}

// Turns keys, mouse and fingers into one Input record.
import type { Input } from "../types.ts";

const LOOK = 0.0022; // TWEAK ME: radians per pixel of mouse
const TOUCH_LOOK = 0.0062; // TWEAK ME: radians per pixel of finger
const RING = 52; // pixels the stick travels before it boosts

export interface Controls {
  read(): Input;
  look: { yaw: number; pitch: number };
  release(): void;
  capture(): void;
  touch: boolean;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function createControls(view: HTMLElement, hooks: { active: () => boolean; lost: () => void; touched: (on: boolean) => void }): Controls {
  const look = { yaw: 0, pitch: 0 };
  const keys = new Set<string>();
  const press = { dash: false, missile: false };
  const mouse = { fire: false, lance: false };
  const held = { lance: false, up: false, down: false };
  const stick = { id: -1, x: 0, y: 0, mx: 0, my: 0, boost: false };
  const lookers = new Map<number, { x: number; y: number }>();
  let locked = false;

  const turn = (dx: number, dy: number, k: number) => {
    look.yaw -= dx * k;
    look.pitch = Math.max(-1.35, Math.min(1.35, look.pitch - dy * k));
  };
  const letGo = () => {
    keys.clear();
    lookers.clear();
    Object.assign(press, { dash: false, missile: false });
    Object.assign(mouse, { fire: false, lance: false });
    Object.assign(held, { lance: false, up: false, down: false });
    Object.assign(stick, { id: -1, mx: 0, my: 0, boost: false });
    drawStick();
    for (const b of document.querySelectorAll("#touch .on")) b.classList.remove("on");
  };

  // Keyboard. Ctrl is never used, because Ctrl+W closes the tab.
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !hooks.active()) return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code.startsWith("Shift")) press.dash = true;
      if (e.code === "KeyQ") press.missile = true;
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
    if (!hooks.active() || api.touch) return;
    // Some frames refuse pointer lock. Plain movement still steers there.
    if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turn(e.movementX, e.movementY, LOOK);
  });
  view.addEventListener("contextmenu", (e) => e.preventDefault());
  view.addEventListener("pointerdown", (e) => {
    if (!hooks.active()) return;
    if (e.pointerType === "mouse") {
      setTouch(false);
      api.capture();
      if (e.button === 0) mouse.fire = true;
      if (e.button === 2) mouse.lance = true;
      return;
    }
    setTouch(true);
    e.preventDefault();
    if (e.clientX < innerWidth * 0.45 && stick.id < 0) {
      Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, mx: 0, my: 0, boost: false });
      drawStick();
    } else lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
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
      if (aims) lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      down();
    });
    for (const type of ["pointerup", "pointercancel"]) el.addEventListener(type, () => (el.classList.remove("on"), up()));
  };
  button("t-lance", () => (held.lance = true), () => (held.lance = false), true);
  button("t-missile", () => (press.missile = true), undefined, true);
  button("t-dash", () => (press.dash = true), undefined, true);
  button("t-up", () => (held.up = true), () => (held.up = false));
  button("t-down", () => (held.down = true), () => (held.down = false));

  function setTouch(on: boolean) {
    if (api.touch === on) return;
    api.touch = on;
    hooks.touched(on);
  }

  const axis = (plus: string[], minus: string[]) => Number(plus.some((k) => keys.has(k))) - Number(minus.some((k) => keys.has(k)));
  const api: Controls = {
    look,
    touch: matchMedia("(pointer: coarse)").matches,
    release: letGo,
    capture() {
      if (api.touch || document.pointerLockElement === view) return;
      try {
        // Some browsers return a promise and some return nothing.
        (view.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {});
      } catch {}
    },
    read() {
      const input: Input = {
        moveX: stick.mx || axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]),
        moveY: stick.my || axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]),
        rise: Number(held.up) - Number(held.down) || axis(["Space"], ["KeyC"]),
        boost: stick.boost || keys.has("ShiftLeft") || keys.has("ShiftRight"),
        dash: press.dash,
        missile: press.missile,
        fire: mouse.fire,
        autoFire: api.touch,
        lance: mouse.lance || held.lance || keys.has("KeyE"),
        yaw: look.yaw,
        pitch: look.pitch,
      };
      press.dash = false;
      press.missile = false;
      return input;
    },
  };
  return api;
}

// Reads a gamepad once a frame. The browser has no events for sticks and buttons, so it has to be asked.

const DEAD = 0.18; // TWEAK ME: how far a stick moves before it counts
const TRIGGER = 0.3; // how far a trigger is pulled before it counts
const NUDGE = 0.55; // how far the left stick moves to step through a menu

/** Button numbers of the browser's "standard" layout, with Xbox names. */
export const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, start: 9, r3: 11, up: 12, down: 13, left: 14, right: 15 };

export type Way = "up" | "down" | "left" | "right";

export function createPad() {
  let index = -1;
  let held = new Set<number>();
  let fresh = new Set<number>();
  /** Held since before the last `drop`, so ignored until let go. */
  let stale = new Set<number>();
  let leaning: Way | null = null;
  const api = {
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },
    /** The menu direction pushed this frame. */
    way: null as Way | null,
    down: (b: number) => held.has(b) && !stale.has(b),
    hit: (b: number) => fresh.has(b),
    /** Forgets what is held, so a button that chose a menu item does not also act in flight. */
    drop() {
      stale = new Set(held);
      fresh.clear();
    },
    /** Returns whether the pad is being used, idle, or was just unplugged. */
    poll(): "used" | "idle" | "lost" {
      // An odd layout would put actions on the wrong buttons, so only the standard one is used.
      const pads = navigator.getGamepads().filter((p): p is Gamepad => !!p && p.connected && p.mapping === "standard");
      const mine = pads.find((p) => p.index === index);
      const pad = mine && busy(mine) ? mine : (pads.find(busy) ?? mine);
      const lost = index >= 0 && !mine;
      index = pad?.index ?? -1;
      const now = new Set<number>();
      pad?.buttons.forEach((b, i) => pressed(b) && now.add(i));
      fresh = new Set([...now].filter((b) => !held.has(b)));
      stale = new Set([...stale].filter((b) => now.has(b)));
      held = now;
      api.move = stick(pad?.axes[0], pad?.axes[1]);
      api.look = stick(pad?.axes[2], pad?.axes[3]);
      // The stick must come back to the middle between two steps.
      const lean = leanOf(api.move);
      api.way = fresh.has(PAD.up) ? "up" : fresh.has(PAD.down) ? "down" : fresh.has(PAD.left) ? "left" : fresh.has(PAD.right) ? "right" : leaning ? null : lean;
      leaning = lean;
      return lost ? "lost" : pad && busy(pad) ? "used" : "idle";
    },
  };
  return api;
}

const pressed = (b: GamepadButton) => b.pressed || b.value > TRIGGER;
const busy = (p: Gamepad) => p.buttons.some(pressed) || Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0) > 0.4 || Math.hypot(p.axes[2] ?? 0, p.axes[3] ?? 0) > 0.4;

/** Cuts out the dead middle and stretches the rest to 0..1. Up is positive. */
function stick(x = 0, y = 0) {
  const d = Math.hypot(x, y);
  if (d < DEAD) return { x: 0, y: 0 };
  const k = Math.min(1, (d - DEAD) / (0.95 - DEAD)) / d;
  return { x: x * k, y: -y * k };
}

function leanOf({ x, y }: { x: number; y: number }): Way | null {
  if (Math.hypot(x, y) < NUDGE) return null;
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : y > 0 ? "up" : "down";
}

// Numbers and markers over the flight view.
import { FLIGHT, WEAPONS } from "../data/tuning.ts";
import { xpForLevel } from "../data/upgrades.ts";
import { HOLD, KIND_NAMES, MISSIONS } from "../data/missions.ts";
import { beaconAt, board, current, objective } from "../sim/missions.ts";
import type { View } from "../render/view.ts";
import { maxHp } from "../sim/waves.ts";
import type { Game, GameEvent, V3 } from "../types.ts";

const $ = (id: string) => document.getElementById(id)!;
const CYAN = "#8ff2ff";
const RED = "#ff5468";

export function createHud(view: View) {
  const marks = $("marks") as HTMLCanvasElement;
  const c = marks.getContext("2d")!;
  const shown = new Map<string, string>();
  /** Touches the page only when the value has changed. */
  const text = (id: string, value: string | number) => {
    const v = String(value);
    if (shown.get(id) === v) return;
    shown.set(id, v);
    $(id).textContent = v;
  };
  const bar = (el: HTMLElement, k: number) => (el.style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`);
  const fill = (id: string) => $(id).querySelector<HTMLElement>("i b")!;
  const bars = { hull: fill("hull"), energy: fill("energy"), spire: fill("spire"), xp: $("xp") };
  const lines: { text: string; urgent: boolean }[] = [];
  let lineTime = 0;
  let hurt = 0;
  let from: V3 | null = null;
  let hitMark = 0;
  let spin = 0;
  let called = "";
  let callTime = 0;

  const ready = (id: string, k: number) => {
    const el = $(id);
    el.style.setProperty("--ready", k.toFixed(2));
    el.classList.toggle("off", k < 1);
  };

  const CALLS: Record<string, string> = { roll: "Roll", flip: "Flip", rise: "Rise", comet: "Comet", perfect: "Clean dodge", slam: "Hard landing", ring: "Got it" };
  function react(events: GameEvent[]) {
    for (const e of events) {
      const call = CALLS[e.type];
      if (call) {
        called = call;
        callTime = 0.9;
      }
      // Starting a mission drops whatever WREN was about to say.
      if (e.type === "wave") {
        lines.length = 0;
        lineTime = 0;
      }
      if (e.type === "say") {
        if (e.urgent) lines.length = 0;
        if (e.urgent) lineTime = 0;
        if (lines.length < 3) lines.push(e);
      } else if (e.type === "hurt") {
        hurt = 1;
        from = e.pos;
      } else if (e.type === "hit" || e.type === "armour") hitMark = 0.12;
      else if (e.type === "kill") hitMark = 0.3;
    }
  }

  function draw(g: Game, dt: number) {
    const s = g.suit;
    const max = maxHp(g);
    text("hull-n", Math.max(0, Math.ceil(s.hp)));
    text("energy-n", Math.floor(s.energy));
    bar(bars.hull, s.hp / max);
    bar(bars.energy, s.energy / 100);
    bar(bars.spire, g.spire.hp / g.spire.maxHp);
    bar(bars.xp, g.xp / xpForLevel(g.level));
    $("hull").classList.toggle("low", s.hp < max * 0.3);
    $("spire").classList.toggle("low", g.spire.hp < g.spire.maxHp * 0.3);
    $("energy").classList.toggle("hot", s.overheated);
    $("energy").classList.toggle("skim", s.skim > 0);
    const m = current(g);
    const boss = g.enemies.find((e) => e.kind === "warden");
    text("wave-name", m ? m.name : innerWidth < 640 ? `${g.done.length} of ${MISSIONS.length}` : `${g.done.length} of ${MISSIONS.length} missions`);
    const left = m ? Math.max(0, Math.ceil(m.length - g.waveTime)) : 0;
    text("clock", !m ? "Patrol" : m.length ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : boss ? `${Math.ceil((boss.hp / boss.maxHp) * 100)}%` : "...");
    text("goal", m ? objective(g) : "");
    $("clock").classList.toggle("late", !!m && m.kind !== "defend" && m.length > 0 && left <= 10);
    text("cells", g.wallet);
    text("bonus", g.bonus ? `+${g.bonus} banked` : "");
    text("level", g.level);
    text("mode", s.skim > 0 ? "Skim" : s.dashTime > 0 ? "Dash" : s.mode === "boost" ? "Boost" : "Hover");
    text("speed", Math.round(Math.hypot(s.vel.x, s.vel.y, s.vel.z)));
    text("alt", Math.round(s.pos.y));
    const dash = 1 - s.dashCool / (FLIGHT.dashCooldown * (g.marks.thrusters >= 2 ? 0.7 : 1));
    const missile = 1 - s.missileCool / (WEAPONS.missileCooldown * (g.marks.missiles >= 3 ? 0.75 : 1));
    for (const [id, k] of [["c-dash", dash], ["t-dash", dash], ["c-missile", missile], ["t-missile", missile], ["c-lance", s.overheated ? s.energy / 200 : s.energy / 100], ["t-lance", s.energy / 100]] as const) ready(id, k);
    $("c-lance").classList.toggle("off", s.overheated);

    callTime -= dt;
    $("flow").hidden = callTime <= 0 && s.flow < 1;
    text("flow", `${callTime > 0 ? called : "Flow"}${s.flow ? ` ×${s.flow}` : ""}`);
    ready("c-move", s.moveCool > 0 ? Math.max(0, 1 - s.moveCool) : 1);
    // WREN speaks one line at a time.
    lineTime -= dt;
    if (lineTime <= 0) {
      const next = lines.shift();
      $("wren").classList.toggle("on", !!next);
      if (next) {
        $("wren").textContent = next.text;
        $("wren").classList.toggle("urgent", next.urgent);
        lineTime = 2 + next.text.length * 0.035;
      }
    }

    hurt = Math.max(0, hurt - dt * 1.6);
    const critical = s.hp < max * 0.3 && s.hp > 0 ? 0.28 + 0.14 * Math.sin(performance.now() / 160) : 0;
    $("hurt").style.opacity = Math.max(hurt * 0.8, critical).toFixed(2);
    markers(g, dt);
  }

  function markers(g: Game, dt: number) {
    const ratio = Math.min(devicePixelRatio, 2);
    const w = marks.clientWidth;
    const h = marks.clientHeight;
    if (marks.width !== Math.round(w * ratio) || marks.height !== Math.round(h * ratio)) {
      marks.width = Math.round(w * ratio);
      marks.height = Math.round(h * ratio);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, w, h);
    c.lineCap = "round";
    spin += dt * 1.6;
    const cx = w / 2;
    const cy = h / 2;
    const m = current(g);
    const lock = g.enemies.find((e) => e.id === g.lock);

    // Reticle. It turns amber on armour or a shield that shrugs off shots.
    c.strokeStyle = lock ? CYAN : "rgba(245,237,221,.85)";
    c.lineWidth = 2;
    const gap = lock ? 7 : 11;
    c.beginPath();
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      c.moveTo(cx + x * gap, cy + y * gap);
      c.lineTo(cx + x * (gap + 7), cy + y * (gap + 7));
    }
    c.stroke();
    c.fillStyle = "#fff";
    c.fillRect(cx - 1, cy - 1, 2, 2);
    hitMark = Math.max(0, hitMark - dt);
    if (hitMark > 0) {
      c.strokeStyle = hitMark > 0.12 ? "#ffb27d" : "#fff";
      c.beginPath();
      for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        c.moveTo(cx + x * 5, cy + y * 5);
        c.lineTo(cx + x * 11, cy + y * 11);
      }
      c.stroke();
    }

    // Labels carry a dark outline, so they read against sky, windows and beacons alike.
    const write = (words: string, x: number, y: number) => {
      const half = c.measureText(words).width / 2 + 6;
      const at = Math.max(half, Math.min(w - half, x));
      c.textAlign = "center";
      c.lineJoin = "round";
      c.lineWidth = 4;
      c.strokeStyle = "rgba(14,10,28,.85)";
      c.strokeText(words, at, y);
      c.fillText(words, at, y);
    };
    const edge = (p: V3, colour: string, size: number, label = "") => {
      const s = view.project(p);
      const pad = 34;
      if (s.ahead && s.x > pad && s.x < w - pad && s.y > pad && s.y < h - pad) return s;
      let dx = s.x - cx;
      let dy = s.y - cy;
      if (!s.ahead) {
        dx = -dx;
        dy = -dy;
      }
      const a = Math.atan2(dy, dx);
      // Arrows ride an ellipse, clear of the gauges and thumbs.
      const x = cx + Math.cos(a) * Math.min(w * 0.4, h * 0.62);
      const y = cy + Math.sin(a) * h * 0.29;
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.fillStyle = colour;
      c.beginPath();
      c.moveTo(size, 0);
      c.lineTo(-size * 0.7, size * 0.72);
      c.lineTo(-size * 0.3, 0);
      c.lineTo(-size * 0.7, -size * 0.72);
      c.fill();
      c.restore();
      if (label) {
        c.fillStyle = colour;
        write(label, x, y + size + 15);
      }
      return null;
    };

    c.font = '600 13px "Avenir Next","Segoe UI",Roboto,sans-serif';
    for (const p of g.portals) if (p.kind !== "mite" || g.portals.length < 8) edge(p.pos, "rgba(255,84,104,.55)", 9);
    for (const e of g.enemies) {
      const wanted = m?.quarry?.kind === e.kind;
      const on = edge(e.pos, wanted ? "#ffd98a" : e.state === "aim" || e.state === "charge" ? "#fff" : e.state === "drain" ? "#ffa24a" : RED, e.state === "aim" ? 15 : e.kind === "mite" ? 8 : 11);
      if (!on) continue;
      const d = Math.hypot(e.pos.x - view.camera.position.x, e.pos.y - view.camera.position.y, e.pos.z - view.camera.position.z);
      const r = Math.max(10, (e.r * h * 0.75) / Math.max(4, d));
      if (e === lock) {
        c.save();
        c.translate(on.x, on.y);
        c.rotate(spin);
        c.strokeStyle = e.state === "shielded" ? "#ffa24a" : CYAN;
        c.lineWidth = 2.5;
        const q = r * 1.25 + 7;
        for (let i = 0; i < 4; i++) {
          c.rotate(Math.PI / 2);
          c.beginPath();
          c.moveTo(q * 0.35, -q);
          c.lineTo(q, -q);
          c.lineTo(q, -q * 0.35);
          c.stroke();
        }
        c.restore();
      } else if (g.suit.missileCool <= 0 && g.missileLocks.includes(e.id)) {
        c.strokeStyle = "rgba(143,242,255,.75)";
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(on.x, on.y, r + 5, 0, 7);
        c.stroke();
      }
      if (wanted) {
        c.fillStyle = "#ffd98a";
        c.beginPath();
        c.moveTo(on.x, on.y - r - 22);
        c.lineTo(on.x - 6, on.y - r - 31);
        c.lineTo(on.x + 6, on.y - r - 31);
        c.fill();
      }
      if (e.hp < e.maxHp || e === lock) {
        const bw = Math.max(26, Math.min(120, r * 1.8));
        c.fillStyle = "rgba(14,10,28,.7)";
        c.fillRect(on.x - bw / 2, on.y - r - 17, bw, 4);
        c.fillStyle = RED;
        c.fillRect(on.x - bw / 2, on.y - r - 17, (bw * Math.max(0, e.hp)) / e.maxHp, 4);
      }
    }

    // Where to go next.
    const place = (p: V3, colour: string, label: string, strong = true) => {
      const far = Math.hypot(p.x - g.suit.pos.x, p.y - g.suit.pos.y, p.z - g.suit.pos.z);
      const on = edge(p, colour, strong ? 14 : 9, label);
      if (!on) return;
      c.fillStyle = colour;
      write(label, on.x, on.y - 27);
      write(`${Math.round(far)} m`, on.x, on.y - 11);
      c.beginPath();
      c.moveTo(on.x, on.y + 5);
      c.lineTo(on.x - 6, on.y - 5);
      c.lineTo(on.x + 6, on.y - 5);
      c.fill();
    };
    const gold = "#ffd98a";
    if (g.phase === "patrol")
      for (const i of board(g)) {
        const mission = MISSIONS[i]!;
        place({ ...beaconAt(i), y: 120 }, mission.kind === "boss" ? RED : gold, `${KIND_NAMES[mission.kind]}: ${mission.name}`);
      }
    else if (m?.kind === "race" && g.targets[g.reached]) place(g.targets[g.reached]!, gold, "Ring");
    else if (m?.kind === "relay") {
      g.targets.slice(g.reached).forEach((p, i) => place({ x: p.x, y: p.y + 6, z: p.z }, gold, "Relay", i === 0));
      if (g.hold > 0) {
        c.strokeStyle = gold;
        c.lineWidth = 6;
        c.beginPath();
        c.arc(cx, cy, 46, -Math.PI / 2, -Math.PI / 2 + (g.hold / HOLD) * Math.PI * 2);
        c.stroke();
      }
    }

    // The Spire is always findable.
    const away = Math.hypot(g.suit.pos.x, g.suit.pos.z);
    const drained = g.enemies.some((e) => e.state === "drain" || e.kind === "warden");
    if (away > 60 && (drained || g.phase !== "patrol")) edge({ x: 0, y: 100, z: 0 }, drained ? "#ffa24a" : "rgba(143,242,255,.8)", 10, drained ? "Spire under attack" : "Spire");

    if (hurt > 0 && from) {
      const s = view.project(from);
      const a = Math.atan2((s.y - cy) * (s.ahead ? 1 : -1), (s.x - cx) * (s.ahead ? 1 : -1));
      c.strokeStyle = `rgba(255,70,90,${hurt.toFixed(2)})`;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(cx, cy, 74, a - 0.45, a + 0.45);
      c.stroke();
    }
  }

  return {
    draw,
    react,
    clear() {
      c.clearRect(0, 0, marks.width, marks.height);
      lines.length = 0;
      lineTime = 0;
      hurt = 0;
      $("wren").classList.remove("on");
      $("hurt").style.opacity = "0";
    },
  };
}

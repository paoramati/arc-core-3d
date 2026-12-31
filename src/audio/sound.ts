// All sound is made here, in code. Nothing plays until the player starts the game.
import type { EnemyKind, SoundName, V3 } from "../types.ts";

let ctx: AudioContext | null = null;
let out: GainNode;
let sfx: GainNode;
let music: GainNode;
let noise: AudioBuffer;
let wind: { gain: GainNode; tone: BiquadFilterNode };
let hum: GainNode;
let drain: GainNode;
let muted = false;
let chain = 0;
let chainAt = 0;
let beatAt = 0;
let beat = 0;
const last = new Map<string, number>();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  if (ctx) out.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.03);
}

/** Browsers only allow sound after a tap or a key, so call this from one. */
export function startAudio() {
  try {
    if (ctx) return void ctx.resume();
    ctx = new AudioContext();
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -16;
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.55;
    out.connect(limit).connect(ctx.destination);
    sfx = ctx.createGain();
    music = ctx.createGain();
    music.gain.value = 0;
    sfx.connect(out);
    music.connect(out);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const air = ctx.createBufferSource();
    air.buffer = noise;
    air.loop = true;
    const tone = ctx.createBiquadFilter();
    tone.type = "bandpass";
    tone.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    air.connect(tone).connect(gain).connect(sfx);
    air.start();
    wind = { gain, tone };
    hum = drone([110, 165.5, 331], "sawtooth", 1500);
    drain = drone([58, 61.5], "square", 300);
  } catch {
    ctx = null; // no sound is fine, a crash is not
  }
}

function drone(pitches: number[], type: OscillatorType, cut: number) {
  const g = ctx!.createGain();
  g.gain.value = 0;
  const f = ctx!.createBiquadFilter();
  f.frequency.value = cut;
  for (const p of pitches) {
    const o = ctx!.createOscillator();
    o.type = type;
    o.frequency.value = p;
    o.connect(f);
    o.start();
  }
  f.connect(g).connect(sfx);
  return g;
}

function tone(from: number, to: number, time: number, volume: number, type: OscillatorType = "sine", delay = 0, bus = sfx) {
  const t = ctx!.currentTime + delay;
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + time);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + time + 0.02);
}

function hiss(from: number, to: number, time: number, volume: number, type: BiquadFilterType = "lowpass", delay = 0) {
  const t = ctx!.currentTime + delay;
  const s = ctx!.createBufferSource();
  const f = ctx!.createBiquadFilter();
  const g = ctx!.createGain();
  s.buffer = noise;
  f.type = type;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + time);
  g.gain.setValueAtTime(Math.max(0.0002, volume), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + time);
  s.connect(f).connect(g).connect(sfx);
  s.start(t, Math.random());
  s.stop(t + time);
}

const BOOM: Record<EnemyKind, number> = { mite: 0.5, interceptor: 0.7, lancer: 0.75, siege: 1.5, pylon: 1.2, warden: 2.6 };
const QUIETEST = 0.045; // seconds between two of the same sound

export function play(name: SoundName, at: V3, ear: V3, kind?: EnemyKind) {
  if (!ctx || muted || ctx.state !== "running") return;
  const now = ctx.currentTime;
  if (now - (last.get(name) ?? -1) < QUIETEST) return;
  last.set(name, now);
  const near = 1 / (1 + Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z) / 60);
  switch (name) {
    case "bolt":
      tone(1150 + Math.random() * 120, 210, 0.11, 0.1, "sawtooth");
      hiss(5200, 1200, 0.05, 0.07, "highpass");
      break;
    case "hit":
      tone(520, 180, 0.06, 0.13 * near, "square");
      break;
    case "armour":
      tone(2300, 1500, 0.08, 0.08 * near, "triangle");
      break;
    case "shield":
      tone(420, 390, 0.12, 0.09 * near, "square");
      break;
    case "kill": {
      const k = BOOM[kind ?? "mite"];
      hiss(1500 + 900 / k, 70, 0.3 + k * 0.35, 0.42 * near ** 0.7 * Math.min(1.6, k + 0.3));
      tone(170 / k ** 0.4, 32, 0.24 + k * 0.26, 0.5 * near ** 0.7);
      break;
    }
    case "boom":
      hiss(2300, 110, 0.32, 0.3 * near ** 0.7);
      break;
    case "crash":
      hiss(3400, 500, 0.09, 0.1 * near);
      break;
    case "missile":
      for (let i = 0; i < 4; i++) hiss(700, 3600, 0.26, 0.13, "bandpass", i * 0.05);
      break;
    case "dash":
      hiss(500, 4200, 0.28, 0.34, "bandpass");
      tone(130, 60, 0.22, 0.34);
      break;
    case "cell":
      chain = now - chainAt < 0.9 ? Math.min(chain + 1, 14) : 0;
      chainAt = now;
      tone(660 * 2 ** ([0, 2, 4, 7, 9][chain % 5]! / 12 + Math.floor(chain / 5)), 700 * 2 ** (chain / 14), 0.12, 0.09, "triangle");
      break;
    case "hurt":
      tone(210, 55, 0.28, 0.42, "sawtooth");
      hiss(900, 160, 0.2, 0.34);
      break;
    case "evade":
      hiss(2500, 7500, 0.16, 0.14, "bandpass");
      break;
    case "portal":
      tone(90, 270, 0.7, 0.16 * near, "sawtooth");
      break;
    case "aim":
      tone(880, 1500, 0.55, 0.1 * near ** 0.5, "square");
      break;
    case "charge":
      hiss(900, 5200, 0.42, 0.34 * near ** 0.5, "bandpass");
      break;
    case "orb":
      tone(330, 130, 0.22, 0.2 * near ** 0.6, "triangle");
      break;
    case "spire":
      for (let i = 0; i < 3; i++) tone(440, 330, 0.24, 0.2, "square", i * 0.3);
      break;
    case "overheat":
      tone(520, 80, 0.5, 0.2, "sawtooth");
      break;
    case "level":
      [523, 659, 784, 1047].forEach((p, i) => tone(p, p, 0.26, 0.13, "triangle", i * 0.07));
      break;
    case "buy":
      tone(587, 587, 0.1, 0.14, "triangle");
      tone(880, 880, 0.2, 0.14, "triangle", 0.07);
      break;
    case "deny":
      tone(170, 140, 0.13, 0.16, "square");
      break;
    case "wave":
      [220, 330, 440].forEach((p, i) => tone(p, p, 0.7, 0.12, "sawtooth", i * 0.1));
      break;
    case "pylons":
      tone(70, 380, 0.7, 0.3, "sawtooth");
      break;
    case "ignite":
      tone(75, 42, 0.42, 0.5);
      hiss(280, 3200, 0.4, 0.42, "bandpass");
      break;
    case "roll":
      for (let i = 0; i < 2; i++) hiss(900, 3400, 0.13, 0.24, "bandpass", i * 0.1);
      break;
    case "flip":
      hiss(3600, 500, 0.4, 0.32, "bandpass");
      tone(95, 160, 0.34, 0.24);
      break;
    case "rise":
      hiss(350, 5200, 0.42, 0.36, "bandpass");
      tone(70, 190, 0.4, 0.34);
      break;
    case "comet":
      hiss(500, 6800, 0.5, 0.4, "bandpass");
      tone(150, 560, 0.4, 0.13, "sawtooth");
      break;
    case "strike":
      tone(190, 28, 0.4, 0.7);
      hiss(4200, 120, 0.34, 0.5);
      tone(1700, 700, 0.09, 0.14, "square");
      break;
    case "deflect":
      tone(1900, 2700, 0.12, 0.16, "triangle");
      break;
    case "perfect":
      tone(1320, 1320, 0.3, 0.12, "triangle");
      tone(1980, 1980, 0.36, 0.1, "triangle", 0.05);
      break;
    case "slam":
      tone(110, 24, 0.55, 0.75);
      hiss(900, 60, 0.5, 0.5);
      break;
    case "bump":
      tone(150, 40, 0.3, 0.55);
      tone(620, 330, 0.16, 0.14, "triangle");
      hiss(2600, 200, 0.22, 0.34);
      break;
    case "ring":
      [784, 1175, 1568].forEach((p, i) => tone(p, p, 0.24, 0.13, "triangle", i * 0.05));
      break;
    case "win":
      [392, 523, 659, 784, 1047].forEach((p, i) => tone(p, p, 1.3, 0.14, "triangle", i * 0.14));
      break;
    case "lose":
      tone(300, 34, 1.7, 0.42, "sawtooth");
      hiss(1300, 50, 1.6, 0.42);
      break;
  }
}

/** Continuous sound, updated once a frame. `danger` runs from 0 to 1. */
export function mood(o: { playing: boolean; speed: number; lance: boolean; draining: boolean; danger: number }) {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  const on = o.playing ? 1 : 0;
  wind.gain.gain.setTargetAtTime(on * Math.min(0.24, 0.015 + (o.speed / 75) ** 2 * 0.2), t, 0.1);
  wind.tone.frequency.setTargetAtTime(260 + o.speed * 13, t, 0.1);
  hum.gain.setTargetAtTime(on && o.lance ? 0.13 : 0, t, 0.03);
  drain.gain.setTargetAtTime(on && o.draining ? 0.06 : 0, t, 0.25);
  music.gain.setTargetAtTime(o.playing ? 0.62 : 0.3, t, 0.5);

  // Music: four slow chords. Danger adds a pulse, then drums.
  if (beatAt < t) beatAt = t + 0.05;
  while (beatAt < t + 0.12) {
    const d = beatAt - t;
    const chord = [[110, 164.8, 261.6], [87.3, 130.8, 220], [130.8, 196, 329.6], [98, 146.8, 246.9]][Math.floor(beat / 32) % 4]!;
    if (beat % 32 === 0) for (const p of chord) tone(p, p, 4.4, 0.07, "sawtooth", d, music);
    if (beat % 16 === 0) tone(chord[0]! / 2, chord[0]! / 2, 1.8, 0.24, "triangle", d, music);
    if (o.playing) {
      const note = chord[[0, 1, 2, 1][beat % 4]!]! * (beat % 8 > 3 ? 4 : 2);
      tone(note, note, 0.13, 0.025 + o.danger * 0.05, "square", d, music);
      if (o.danger > 0.2 && beat % 4 === 0) tone(125, 40, 0.17, 0.34 * Math.min(1, o.danger * 1.6), "sine", d, music);
      if (o.danger > 0.5 && beat % 4 === 2) hiss(8000, 6000, 0.035, 0.05, "highpass", d);
    }
    beat++;
    beatAt += 0.128;
  }
}

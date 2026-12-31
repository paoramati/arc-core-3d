// The simulation reports what happened. Sound, particles and the HUD decide what to do about it.
import type { EnemyKind, Game, SoundName, V3 } from "../types.ts";
import { copy } from "./vec.ts";

export function emit(g: Game, type: SoundName, pos: V3, size = 1, kind?: EnemyKind) {
  g.events.push({ type, pos: copy(pos), size, ...(kind ? { kind } : {}) });
}

export function say(g: Game, text: string, urgent = false) {
  g.events.push({ type: "say", text, urgent });
}

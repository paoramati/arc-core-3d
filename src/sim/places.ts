// The landmarks and the harbour. Placed by hand, in blocks the city leaves empty and out over the water.
import type { Box, V3 } from "../types.ts";
import { v } from "./vec.ts";

type Part = NonNullable<Box["part"]>;
const at = (kind: Box["kind"], part: Part) => (x: number, z: number, wide: number, deep: number, low: number, high: number, round = false): Box => ({
  min: v(x - wide / 2, low, z - deep / 2),
  max: v(x + wide / 2, high, z + deep / 2),
  kind,
  part,
  ...(round && { round }),
});

/** Where the suspension bridge crosses, and where its towers stand. The renderer hangs the cables. */
export const CROSSING = { z: -436, deck: 44, from: -262, to: 206, towers: [-112, 56], top: 118 };
export const CRANES: [x: number, z: number][] = [[-128, -318], [-84, -318], [40, -318]];
export const SHIP = { x: -18, z: -372, wide: 17, long: 92 };
export const BOWL = { x: 192, z: 64 };
export const DOME = { x: 192, z: 192 };
export const LIGHTHOUSE = v(214, 0, -412);

/** The airspace reaches out over the harbour, on top of the circle round the Spire. */
export const HARBOUR = { x: -28, z: -372, radius: 170 };

export function buildLandmarks(): Box[] {
  const glass = at("landmark", "glass");
  const stone = at("landmark", "stone");
  return [
    // The Gate: twin towers joined at the top, with a gap to fly through.
    glass(128, -20, 22, 13, 0, 122),
    glass(128, 20, 22, 13, 0, 122),
    glass(128, 0, 22, 27, 98, 116),
    // The Bowl: a stadium with no roof.
    stone(BOWL.x, BOWL.z - 21, 48, 7, 0, 15),
    stone(BOWL.x, BOWL.z + 21, 48, 7, 0, 15),
    stone(BOWL.x - 20.5, BOWL.z, 7, 35, 0, 15),
    stone(BOWL.x + 20.5, BOWL.z, 7, 35, 0, 15),
    // The Observatory: a drum under a dome.
    stone(DOME.x, DOME.z, 40, 40, 0, 30, true),
    stone(DOME.x, DOME.z, 30, 30, 30, 40, true),
    stone(DOME.x, DOME.z, 16, 16, 40, 45, true),
  ];
}

export function buildHarbour(): Box[] {
  const concrete = at("harbour", "concrete");
  const steel = at("harbour", "steel");
  const cargo = at("harbour", "cargo");
  const hull = at("harbour", "hull");
  const rock = at("harbour", "rock");
  const { z, deck, from, to, towers, top } = CROSSING;
  return [
    concrete(-30, -309, 260, 34, 0, 4),
    concrete(-106, -365, 14, 78, 0, 4),
    concrete(76, -365, 14, 78, 0, 4),
    // Cranes straddle the quay and reach out over the water. There is room to fly between the legs.
    ...CRANES.flatMap(([x, cz]) => [
      ...[-10, 10].flatMap((dx) => [-7, 7].map((dz) => steel(x + dx, cz + dz, 2.4, 2.4, 4, 48))),
      steel(x, cz, 24, 18, 48, 52),
      steel(x, cz - 26, 5, 74, 52, 56),
    ]),
    // Containers, in stacks with lanes between.
    ...([[-60, 3], [-46, 2], [-32, 4], [-6, 2], [8, 3], [70, 4], [84, 2]] as const).map(([x, n]) => cargo(x, -302, 6, 13, 4, 4 + n * 2.7)),
    ...([[-345, 2], [-366, 4], [-387, 3]] as const).map(([cz, n]) => cargo(76, cz, 6, 13, 4, 4 + n * 2.7)),
    // A ship at anchor in the middle of the basin.
    hull(SHIP.x, SHIP.z, SHIP.long, SHIP.wide, 0, 11),
    hull(SHIP.x - SHIP.long / 2, SHIP.z, SHIP.wide, SHIP.wide, 0, 11, true),
    hull(SHIP.x + 36, SHIP.z, 11, 14, 11, 31),
    cargo(SHIP.x - 25, SHIP.z, 13, 13, 11, 19.1),
    cargo(SHIP.x - 8, SHIP.z, 13, 13, 11, 24.5),
    cargo(SHIP.x + 12, SHIP.z, 13, 13, 11, 16.4),
    // The bridge across the harbour mouth.
    steel((from + to) / 2, z, to - from, 13, deck, deck + 3),
    ...towers.flatMap((x) => [
      concrete(x, z, 16, 30, 0, 7),
      steel(x, z - 9.5, 5.5, 5, 7, top),
      steel(x, z + 9.5, 5.5, 5, 7, top),
      steel(x, z, 5, 14, top - 11, top - 5),
    ]),
    rock(from - 14, z, 56, 62, 0, deck - 2, true),
    rock(to + 14, z, 60, 60, 0, deck - 2, true),
  ];
}

/** Salvage left where the flying is good: under the bridge, between crane legs, through the Gate and in the Bowl. */
export const FINDS: V3[] = [
  v(-28, 22, -436), v(-80, 26, -436), v(24, 30, -436),
  ...CRANES.map(([x, z]) => v(x, 26, z)),
  v(128, 60, 0), v(BOWL.x, 6, BOWL.z),
];

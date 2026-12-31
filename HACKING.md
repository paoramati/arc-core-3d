# Working on the game

TypeScript, Vite and Three.js. You need Node 22.18 or newer, because the tests run the TypeScript directly.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/data/` | Numbers and names. Start here to change how it plays |
| `src/sim/` | The rules. No browser, no Three.js, no `Math.random` |
| `src/render/` | City, suit, drones, effects, camera |
| `src/ui/` | Controls, HUD, menus, tuning drawer |
| `src/audio/` | Synthesised sound and music |
| `src/main.ts` | Joins them together, one frame at a time |

Search for `TWEAK ME` to find the numbers most worth changing.

## How a frame works

1. `ui/input.ts` turns keys, mouse or fingers into one `Input` record.
2. `sim/game.ts` takes fixed steps of 1/60 s and appends events.
3. Sound, particles and the HUD react to the events.
4. `render/view.ts` draws the state, blending between the last two steps.

Drawing never changes game state.

## Checks

```sh
node check.js      # types
npm run test:sim   # rules only, a few seconds
npm test           # build, rules, then a real browser
```

Install the test browser once with `npx playwright install chromium`.

## Changing the balance

`tests/sim/run.test.mjs` plays whole runs with an autopilot. A sharp pilot must win, a clumsy one must lose, and one that only runs away must lose the Spire. If a change breaks one of these, decide whether the change or the expectation is wrong.

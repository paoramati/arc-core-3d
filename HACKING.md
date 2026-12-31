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

1. `ui/input.ts` turns keys, mouse, fingers or gamepad into one `Input` record.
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

## Adding a mission

Add an entry to `MISSIONS` in `src/data/missions.ts`. Streets run at 32, 96, 160 and 224 metres from the middle, so rings go there. A test checks that every beacon, ring and relay is clear of buildings.

## Changing the balance

`tests/sim/run.test.mjs` plays whole runs with an autopilot. A sharp pilot must win with at most one failure, a clumsy one must fail a few times but still get further, and flying away must lose a defence. If a change breaks one of these, decide whether the change or the expectation is wrong.

## A fixed local address

On Windows, run `pwsh scripts/local-https.ps1` once (PowerShell 7) and say yes when Windows asks to trust `arc-core.localhost`. From then on `node dev.js` always serves https://arc-core.localhost, on that PC only. Without this step it uses http://127.0.0.1:5173, or the next free port.

- It uses port 443, so only one copy can run at a time.
- The certificate is good for that one name and lasts two years. Run the script again to renew it.
- `pwsh scripts/local-https.ps1 -Remove` undoes it.

## Previews

Every open pull request can be played at `https://paoramati.github.io/arc-core-3d/preview/<branch>/`, with any odd characters in the branch name turned into `-`. A comment on the pull request has the link. It updates a few minutes after each push, and goes away when the pull request closes.

`.github/workflows/preview.yml` asks for a deploy when a pull request changes, and `.github/workflows/deploy.yml` builds them. If a branch does not build, it gets no preview and the Deploy run shows a warning. Pull requests from forks never get one.

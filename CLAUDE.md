# Arc Core 3D

TypeScript, Vite and Three.js flight combat game. `docs/SPEC.md` is what it should be, `HACKING.md` says which folder holds what, `IDEAS.md` is the wish list.

If someone sounds non-technical or unsure, offer a guided session (the `start-session` skill). Otherwise work as a normal developer assistant.

## Commands

- `node dev.js`: dev server with live reload. Check whether it is already running first.
- `node check.js`: type check. Run after every change.
- `npm run test:sim`: the rules, a few seconds.
- `npm test`: build, rules and browser tests.

## Conventions

- `src/sim/` imports nothing from the browser or Three.js, and uses the seeded `random`. A test enforces it.
- Drawing and sound react to simulation events. They never change game state.
- Numbers worth playing with go in `src/data/`, marked `TWEAK ME`.
- Everything is made in code. No model, image or audio files.
- Friendly light is cyan, hostile light is red or pink. Do not mix them. The one exception is the Kestrel's red eyes. Mission markers are gold.
- The Kestrel is our own design. Do not move it towards any existing film, comic, game or anime character.
- Never bind Ctrl. Ctrl+W closes the tab.
- When behaviour changes, change `docs/SPEC.md` in the same pull request.

## Changes

`main` changes only through a pull request. Use the `create-pr` skill.

Whenever you open or update a pull request, give its preview link in your reply: `https://paoramati.github.io/arc-core-3d/preview/<branch>/`, with anything but letters, digits, `_` and `-` in the branch name turned into `-`. It takes a few minutes to update after a push.

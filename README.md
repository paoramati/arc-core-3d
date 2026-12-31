# Arc Core 3D

A third-person flight combat game for the browser. Fly the Kestrel through a dusk city, pick missions from the beacons around it, and stop the Warden before the Spire goes dark.

Everything is made in code: no models, textures or audio files. The whole game is one HTML file, about 175 KB gzipped.

## Play

```sh
npm install
node dev.js      # then open the address it prints
```

`npm run build` makes the site in `dist/`, plus `dist/arc-core-3d.html`, a single file you can open or send to anyone.

| Action | Keyboard and mouse | Touch | Gamepad |
| --- | --- | --- | --- |
| Move | WASD | Left thumb | Left stick |
| Look | Mouse | Right thumb | Right stick |
| Up, down | Space, C | Buttons | A, B |
| Boost, dash | Hold Shift, tap Shift | Push the stick past its ring, Dash button | Hold RB, tap RB |
| Roll | Double-tap A or D | Flick sideways with the right thumb | X with the left stick, or D-pad left and right |
| Flip round | Double-tap S | Flick down | Press the right stick, or D-pad down |
| Comet strike, or climb | R, or double-tap W. Double-tap Space to climb | Flick up | Y, or D-pad up |
| Bolts | Left mouse | Automatic when locked | RT |
| Lance | Right mouse or E | Hold the button, drag to aim | LT |
| Missiles | Q | Button | LB |
| Pause, mute, fullscreen, tuning | P, M, F, T | Buttons | Start pauses |

Things worth knowing: mixing moves builds flow, which raises damage. Rolls bat orbs back. A comet that kills readies the next one. boosting close to a tower recharges the core. Interceptors that hit a building are stunned. The core on your back is your energy gauge.

## Missions

You start on patrol, with nothing chasing you. Fly into a column of gold light to get a briefing. There are defences, hunts, ring runs and rooftop relays, then the Warden once seven are done.

## Playtesting

Add these to the address:

- `?mission=10` starts at that mission, 1 to 10
- `?watch` lets the autopilot play
- `?seed=7` repeats the same run
- `?quality=0` to `3` fixes the detail level instead of adapting

Press T for the tuning drawer.

## More

- [docs/SPEC.md](docs/SPEC.md): what the game is and why
- [HACKING.md](HACKING.md): how the code is laid out
- [IDEAS.md](IDEAS.md): what could come next

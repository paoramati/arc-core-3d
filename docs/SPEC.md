# Arc Core 3D: specification v2

A third-person flight combat game for the browser. You fly a powered suit through a dusk city and stop a drone swarm from draining the tower that keeps the lights on.

Numbers here are starting values. `src/data/` is the source of truth once the game exists.

## Problem

The 2D prototype proved the wave-and-upgrade loop. It cannot give the feeling of flight: speed between towers, banking hard, breaking a lock. Most browser 3D games that try it load slowly, control badly on a phone, or both.

## The three things this must prove

1. **Flying is fun with no enemies on screen.** If it is not, nothing else matters.
2. **The city is part of the fight.** Towers are cover, hazard and fuel, not scenery.
3. **It works with two thumbs.** Phone play is a first-class target, not a port.

## Pillars and what they rule out

| Pillar | So we do | So we don't |
| --- | --- | --- |
| Speed near things | Reward flying close to walls | Empty skies, long sightlines with nothing in them |
| Pressure, not chores | Threaten something you must return to | Waves you can win by running away |
| Read it at a glance | Friendly light is cyan, hostile light is red and magenta, mission markers are gold. The suit's eyes are the only exception | Decorative use of those colours |
| Instant | One small bundle, everything made in code | Models, textures, audio files, loading screens |

## Setting and look

Meridian is an island city at dusk. The **Spire** at its centre powers it. Drones called **the Hollow** arrive every evening to drain it.

The suit is the **Kestrel**: a powerful human build in heavy gunmetal plate over a black undersuit, with copper-orange showing in the seams. Broad slab shoulders, thick gauntlets and boots, four slanted red eyes, swept fins, jointed hands and feet, no wings, and the Arc Core mounted **on the spine**, never the chest. The camera sits behind the player, so the core is always in view, and its brightness is the energy gauge. It is real metal: brushed plates, polished joints, and reflections of the dusk sky and lit windows that slide across it as it flies. The onboard assistant is **WREN**, which speaks in short lines of text.

The Kestrel is our own design. It should not drift towards an existing character from film, comics, games or anime.

The city's lights follow the Spire's health. As it drains, districts go dark, so the player can see they are losing without reading a bar.

### Places to fly

- **Towers** come square or round, with punched windows, ribbons of glass or tall bays, and tanks, masts and signs on the roofs.
- **The Gate**: twin towers joined at the top. Fly through the gap.
- **The Bowl**: a stadium with no roof, lit all night.
- **The Observatory**: a drum under a dome.
- **The harbour**, on the sunset side: a quay with cranes to fly between, containers, a ship at anchor, and a suspension bridge across the mouth with 44 m of air under it.
- What you see is what you hit. Only things too small to matter, such as cables, masts and lamps, can be flown through.
- On patrol, salvage marks the good flying: under the bridge, between the crane legs, through the Gate and in the Bowl.

## Core loop

1. **Patrol**: fly the city freely. Nothing hostile appears until the player asks for it.
2. **Choose**: up to three missions stand in the city as columns of gold light. Fly into one for a briefing, then start it or turn it down.
3. **Fight, race or repair**, depending on the mission.
4. **Calibrate and Armory**: one stat pick per level gained, then spend Arc Cells.
5. Back to patrol. Finishing missions opens more. After seven, the Warden's red column appears.

**Win:** destroy the Warden.
**Lose:** the Spire runs out of power.

## Missions

| Kind | Goal | Fails when |
| --- | --- | --- |
| **Defend** | Hold until the clock runs out | The Spire loses more than the mission allows |
| **Hunt** | Destroy a number of one kind of drone | The clock runs out |
| **Run** | Fly through every ring in order | The clock runs out |
| **Relay** | Hover over dead rooftop relays for 3.5 s each, in any order, under attack | The clock runs out |
| **Boss** | Destroy the Warden | Never on time |

There are ten: three defences, two hunts, two runs, two relays and the Warden. They are in `src/data/missions.ts`.

- Two of the nine can be skipped or saved for later, so two runs need not look alike.
- Finishing a hunt, run or relay early pays extra cells.
- A wrecked suit fails the mission and costs the Spire 120 power. Being slow costs nothing.
- After a failure the player can try again at once, or regroup through the Armory with whatever they earned.
- A mission can be left from the pause screen for free.
- Turning a beacon down keeps it quiet until the player has flown clear of it.
- A little salvage floats around the city on patrol, for the curious.
- Loose cells left at the end of a mission go into a bonus pool that doubles later pickups until it is used up.

### Why there is a Spire

In v1 the suit outran every enemy, so the best strategy was to hold Boost and leave. The Spire fixes that. Drones that cannot reach you turn on it, siege drones ignore you for it, and damage to it carries over for the whole run.

## Flight

The simulation runs at a fixed 60 steps per second. Rendering interpolates between steps.

| | Hover | Boost |
| --- | --- | --- |
| Use | Aiming, strafing, dodging | Crossing the city, breaking away |
| Speed | 26 m/s | 64 m/s |
| Steering | Move relative to camera, separate up and down | Fly where the camera points |
| Pose | Upright, leaning into movement | Flat, banking into turns |

- **Boost** is held. Weapons work in both modes.
- **Dash** fires on the *press* of Boost, never on release, so it has no input delay. Keep holding and it flows into Boost. 0.28 s of invulnerability, 1.6 s cooldown. If it is on cooldown, the press just boosts.
- **Momentum**: Boost swings your flight path round to where you look instead of snapping to it, and hard turns cost a little speed. Diving goes up to 32% faster and climbing up to 16% slower. Speed from a dive bleeds away over a second or two after you level out.
- **Weight**: in Hover the jets can only push so hard, so stopping from Boost takes about a second. Hits shove the suit.
- **Skim**: boosting within 9 m of a building recharges Arc Energy quickly. This is the main reason to fly dangerously.
- **Collision**: the suit is a 1.6 m sphere against axis-aligned boxes. It slides along surfaces and never sticks or passes through. Flying head-on into a wall faster than 30 m/s bounces it back. Neither does damage.
- **Airspace**: a 330 m radius round the Spire, plus 170 m round the harbour, and a 230 m ceiling. Past it, WREN warns and a growing force turns you back. There is no invisible wall.

### Thrust you can see

The suit has jets in its soles, calves, forearms, shoulders, back and chest. They are not decoration on a timer. Each frame the suit works out the push acting on it, swings its arms and legs so their exhaust points the other way, and lights only the jets that help.

- Hands open to fly and fire, and close into fists for moves and dashes. Toes point in flight and flex to brake.
- Strafe left and the right side fires. Climb and everything points down.
- Lighting Boost kicks: a jolt of speed and a flare from every rear jet.
- Releasing Boost throws the chest back and fires the **chest** and forearms forwards to brake.
- Hitting a roof or street faster than 34 m/s is a **hard landing**: a crouch, and a shockwave that hurts drones within 14 m.

## Moves

| Move | What it does | Touch, right thumb | Keyboard | Gamepad |
| --- | --- | --- | --- | --- |
| **Roll** | Slides sideways without losing speed. Bats nearby orbs back at the Hollow | Flick left or right | Double-tap A or D | X with the left stick, or D-pad left and right |
| **Flip** | Somersaults and comes out flying the other way, view and all | Flick down | Double-tap S | Press the right stick, or D-pad down |
| **Comet** | Homes in on the locked drone, strikes feet first and springs off | Flick up | R, or double-tap W | Y, or D-pad up |
| **Rise** | Corkscrews straight up. Also what Comet does with nothing to hit | Flick up | Double-tap Space | Y with no target |

- A flick is short, fast and straight. A slower drag only aims, and a flick never moves the aim.
- Each move has a moment of invulnerability. Dodging a real hit with it is a **clean dodge**: energy back and a beat of slow motion.
- Moves share a short rest. Repeating the same one rests longer.
- **Flow**: mixing moves builds up to five levels, each worth 6% damage. It fades after four seconds.
- A Comet that kills readies the next move at once, so strikes can chain through a pack.

### Camera

- Behind and slightly above, offset so the suit does not cover the reticle.
- Moves closer when a building would block the view, and eases back out.
- Field of view widens from 68 to 84 degrees in Boost. Reduced-motion settings turn off shake and FOV change.
- Portrait screens use a wider vertical view so the sides stay visible.

## Targeting

- The lock picks the enemy closest to the aim direction inside a **14-degree** cone, within 230 m.
- The cone is an angle, not a screen distance, so it is the same on every screen shape and the simulation never needs a renderer.
- Buildings block it. No lock and no damage through walls, for either side.
- It is sticky: a new target must be clearly better than the current one, so the lock does not flicker.
- Bolts lead the target. Off-screen threats, beacons, rings and relays get arrows at the screen edge.

## Weapons

| Weapon | Behaviour | Mark 2 | Mark 3 | Mark 4 |
| --- | --- | --- | --- | --- |
| **Pulse Bolts** | Rapid lasers from alternating hands, both arms raised | +30% damage | Fires pairs | Bolts burst on impact |
| **Arc Lance** | Held piercing beam from the right hand, drains energy, ignores armour | Wider, +35% damage | 30% cheaper | Kills refund energy |
| **Swarm Missiles** | Up to 4 locks, curving flight, 7 s cooldown | 5 locks | 6 locks, faster reload | Two per target |
| **Thrusters** | Dash and Boost | Shorter cooldown | Dash damages nearby drones | Skim pays double |

Energy is 100. The Lance drains 34 per second. It recharges at 13 per second after a short pause. Draining it completely locks the Lance until 25 has returned.

## The Hollow

| Drone | Health | What it does | How to beat it |
| --- | --- | --- | --- |
| **Mite** | 18 | Chases in packs. Goes for the Spire if you are far away | Bolts, missiles |
| **Interceptor** | 34 | Paints a line for 0.8 s, then charges along it faster than you can boost | Dash sideways when the line brightens |
| **Lancer** | 52 | Keeps its distance and fires aimed volleys. Needs line of sight | Break sight with a tower, or close in |
| **Siege** | 420 | Ignores you, hovers to the Spire and drains it. Front armour blocks 65% | Get behind it, or use the Lance |
| **Warden** | 13000 | Boss. Shielded while its three pylons stand. Fires rings of orbs | Kill the pylons, burn it while exposed |

- Every spawn shows a red portal for 1.5 s first, with the centre of each group at least 45 m from the player.
- Every ranged or charging attack has a visible wind-up.
- Drones climb over or around towers instead of pushing against them.
- At most 36 drones are alive at once, plus the Warden's pylons.
- An Interceptor that hits a building is stunned. Luring them into towers is a real tactic.

## Progression

Arc Cells are both experience and money. Six stats: **Integrity**, **Output** (damage), **Cycle rate** (fire rate and recharge), **Flight speed**, **Tractor range**, **Repair** (health per second).

- **Calibration**: three different stats offered per level, in common, rare and prime sizes.
- **Armory**: four offers. Buy, lock for next time, or reroll at a rising price. Spire repair can appear when the Spire is damaged.

## Controls

| Action | Keyboard and mouse | Touch | Gamepad |
| --- | --- | --- | --- |
| Move | WASD | Left thumb anywhere on the left half | Left stick |
| Look | Mouse | Drag anywhere on the right half | Right stick |
| Up / down | Space / C | Buttons, or look up and fly forward | A / B |
| Boost | Hold Shift | Push the stick past its ring | Hold RB |
| Dash | Tap Shift | Dash button | Tap RB |
| Pulse Bolts | Left mouse | Automatic when locked | RT |
| Arc Lance | Right mouse or E | Hold the button; dragging it also aims | LT |
| Missiles | Q | Button | LB |
| Pause, fullscreen, mute, tuning | P, F, M, T | Buttons | Start pauses |

- Ctrl is never used. Ctrl+W closes the tab and a page cannot stop it.
- Losing pointer lock, window focus or tab visibility pauses the game. That also covers Esc, which browsers keep for themselves.
- If the browser refuses pointer lock, mouse movement still steers.
- A gamepad works as soon as it is used, and the hints change to match. Only pads the browser reports with its standard layout count.
- In menus the left stick or D-pad chooses, A accepts and B goes back. Unplugging the pad in use pauses the game.

## Screen and sound

- **HUD**: suit integrity, energy, Spire integrity, mission clock and goal, cells, level, altitude, mode, missile and dash readiness. Red pulse under 30% integrity.
- **Tuning drawer**: flight speed, boost speed, camera distance, lock cone, energy recharge, +50 cells, win mission, invulnerable. Closed by default. Opening it pauses.
- **Sound**: all synthesised. Weapons, wind that follows speed, and music that thickens with danger. One mute control.

## Architecture

```
input ──> sim (fixed step, no DOM, no Three.js, seeded random) ──> events ──> sound, particles, HUD
                          └── state, read only ──> render
```

- `src/sim/` imports nothing from the browser or Three.js. A test enforces it.
- The simulation takes an input record per step and appends events. Same seed and same inputs give the same result.
- Three.js is bundled, not loaded from a CDN. One Vite build makes the GitHub Pages site **and** a single self-contained HTML file, so the two cannot drift.
- Nothing is saved between sessions.

## Budgets

| | Target |
| --- | --- |
| Download | Under 300 KB gzipped |
| Frame rate | 60 fps on a 2021 mid-range phone, 30 fps floor |
| Draw calls | Under 120 in a full fight |
| Simulation | Under 2 ms per step with 36 drones |

Quality steps down by itself (glow first, then resolution) when frames run slow.

## Testing

Test what a player could notice, never mesh structure or private helpers.

- **Simulation (Node)**: flight modes, dash timing, moves, flow, sliding collision, airspace, energy, lock rules, walls blocking shots, each drone's behaviour, Spire loss, each kind of mission, banking, Armory maths, determinism, and scripted pilots that play whole runs: a sharp one wins without failing much, a clumsy one fails several times but gets further by regrouping, and a defence cannot be won by flying away.
- **Browser (Playwright)**: loads with no errors, starts, pauses, tunes, reaches the Armory, and works at phone size with touch.
- **By hand**: does flying feel good, is it 60 fps on a real phone.

## Out of scope

Open-world streaming, story missions, melee combos, full flight-sim physics, imported assets, saves, accounts, leaderboards, multiplayer.

## Playtest shortcuts

In the address: `?mission=10`, `?watch` (autopilot plays), `?seed=7`, `?quality=0` to `3`.

## Decided later

A second city, endless mode, difficulty levels.

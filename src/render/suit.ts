// The Kestrel in motion, and the metal it is made of. Every jet fires only as hard as it is needed: the suit works out which
// way it is being pushed, turns its limbs so their exhaust points the other way, and lights them.
import * as THREE from "three";
import type { Game, MoveKind } from "../types.ts";
import { haze } from "./city.ts";
import { buildPool } from "./effects.ts";
import { kestrel } from "./models.ts";

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const { lerp, clamp } = THREE.MathUtils;
const smooth = (t: number) => t * t * (3 - 2 * t);
const SCALE = 1.5;
const DOWN = new THREE.Vector3(0, -1, 0);

interface Jet {
  on: THREE.Object3D;
  at: THREE.Vector3;
  out: THREE.Vector3; // exhaust direction, in the limb's own space
  size: number;
  /** How much this jet idles, and how eagerly it answers. */
  idle: number;
  power: number;
  burst: Partial<Record<MoveKind | "dash" | "ignite" | "brake" | "land", number>>;
}

/** Follows a value like a weight on a spring, so big changes swing a little past and settle. */
function spring(stiff: number, damp: number) {
  let at = 0;
  let speed = 0;
  return (want: number, dt: number) => {
    const t = Math.min(dt, 1 / 30);
    speed += ((want - at) * stiff - speed * damp) * t;
    return (at += speed * t);
  };
}

/** `world` is what the metal reflects. */
export function buildSuit(world: THREE.Texture) {
  const root = new THREE.Group(); // position and heading
  const body = new THREE.Group(); // pose
  root.add(body);
  root.scale.setScalar(SCALE);

  const skin = haze(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.35, envMap: world, envMapIntensity: 1.9 }), {
    varyings: "varying vec3 vPart;",
    vertex: "vPart = position;",
    // The low sun would otherwise burn white holes in the plates.
    final: "gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(.85));",
    // The colour picks the finish: cloth-dark undersuit, brushed plate, polished fittings and copper.
    emissive: `float bright = max(vColor.r, max(vColor.g, vColor.b));
      float metal = smoothstep(.006, .02, bright);
      float brushed = noise(vec2(vPart.y * 260., (vPart.x + vPart.z) * 14.)) * .5 + noise(vPart.xy * 9. + vPart.z * 7.) * .5;
      metalnessFactor = mix(.25, 1., metal);
      roughnessFactor = mix(.72, mix(.36, .16, smoothstep(.12, .4, bright)) + (brushed - .5) * .16, metal);
      vec3 seen = normalize(vViewPosition);
      vec3 bounce = inverseTransformDirection(reflect(-seen, normal), viewMatrix);
      float edge = pow(1. - max(dot(normal, seen), 0.), 3.);
      // Lit windows slide across the plates as the city goes by.
      float level = smoothstep(.16, .0, abs(bounce.y + .1));
      float panes = smoothstep(.5, .9, noise(vec2(atan(bounce.z, bounce.x) * 6. + (vWorld.x + vWorld.z) * .11, bounce.y * 12. + vWorld.y * .09)));
      totalEmissiveRadiance += vec3(1., .52, .2) * panes * level * metal * (.1 + bright) * .3 * uPower;
      // Dark metal still has to read against a dark city, so edges catch the sky.
      totalEmissiveRadiance += mix(vec3(.05, .06, .1), vec3(.16, .2, .34), metal) * edge;`,
  });
  const core = new THREE.MeshBasicMaterial({ color: 0x55f0ff });
  const eyes = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.004, 0.012) });
  body.add(new THREE.Mesh(kestrel.torso(), skin), new THREE.Mesh(kestrel.core(), core), new THREE.Mesh(kestrel.eyes(), eyes));

  const joint = (parent: THREE.Object3D, geo: THREE.BufferGeometry, x: number, y: number, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.add(new THREE.Mesh(geo, skin));
    parent.add(g);
    return g;
  };
  const boot = kestrel.foot();
  const arms = [1, -1].map((side) => {
    const shoulder = joint(body, kestrel.shoulder(side), side * 0.47, 0.71);
    const upper = joint(body, kestrel.upperArm(side), side * 0.5, 0.66);
    const fore = joint(upper, kestrel.forearm(side), 0, -0.42);
    const open = kestrel.hand(0.1, side);
    const fist = kestrel.hand(1, side);
    const wrist = joint(fore, open, 0, -0.46);
    return { side, shoulder, upper, fore, wrist, open, fist, hand: wrist.children[0] as THREE.Mesh };
  });
  const legs = [1, -1].map((side) => {
    const thigh = joint(body, kestrel.thigh(side), side * 0.165, -0.3);
    const shin = joint(thigh, kestrel.shin(side), 0, -0.57);
    return { side, thigh, shin, foot: joint(shin, boot, 0, -0.6) };
  });

  const jet = (on: THREE.Object3D, at: [number, number, number], out: [number, number, number], size: number, idle: number, burst: Jet["burst"] = {}): Jet => ({
    on, at: new THREE.Vector3(...at), out: new THREE.Vector3(...out).normalize(), size, idle, power: 0, burst,
  });
  const jets: Jet[] = [
    ...legs.map((l) => jet(l.foot, [0, -0.15, 0.03], [0, -1, 0], 0.95, 0.34, { dash: 1.6, ignite: 2, rise: 1.8, comet: 1.9, flip: 1.4 })),
    ...legs.map((l) => jet(l.shin, [0, -0.4, 0.23], [0, -0.7, 1], 0.5, 0, { ignite: 1.4, comet: 1.5, flip: 1 })),
    ...arms.map((a) => jet(a.fore, [0, -0.46, 0.09], [0, -1, 0.12], 0.6, 0.12, { dash: 1.3, ignite: 1.4, rise: 1.6, brake: 1.4, land: 1 })),
    ...arms.map((a) => jet(a.shoulder, [a.side * 0.03, 0.07, 0.28], [0, 0, 1], 0.5, 0, { dash: 1, ignite: 1.6, comet: 1.6 })),
    ...arms.map((a) => jet(a.shoulder, [a.side * 0.26, 0, 0], [a.side, 0.1, 0], 0.65, 0, a.side > 0 ? { rollLeft: 1.8 } : { rollRight: 1.8 })),
    ...[1, -1].map((side) => jet(body, [side * 0.237, 0.23, 0.345], [side * 0.12, -0.9, 0.3], 0.85, 0.1, { ignite: 2, comet: 1.8, rise: 1.4 })),
    // The chest fires forwards. It stops you, and it throws you into a flip.
    ...[1, -1].map((side) => jet(body, [side * 0.17, 0.47, -0.32], [side * 0.22, -0.1, -1], 0.7, 0, { brake: 2, flip: 2, land: 0.8 })),
  ];
  const cone = new THREE.ConeGeometry(0.17, 1, 8, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);
  const sheath = buildPool(cone, jets.length);
  const heart = buildPool(cone, jets.length);

  // A heavy suit swings into a lean and settles.
  const bankTo = spring(70, 12);
  const tipTo = spring(85, 14);
  const pose = { fly: 0, bank: 0, lastYaw: 0, wasBoost: false, burst: { kind: "" as keyof Jet["burst"] | "", left: 0 } };
  const lastVel = new THREE.Vector3();
  const push = new THREE.Vector3(); // smoothed, in world space
  const local = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  const turned = new THREE.Quaternion();
  const cyan = new THREE.Color(0x4fe8ff);
  const drained = new THREE.Color(0xff5a2a);

  /** Points a limb (which hangs down at rest) along a direction in body space. */
  const point = (limb: THREE.Object3D, x: number, y: number, z: number, k: number) => {
    limb.quaternion.slerp(turned.setFromUnitVectors(DOWN, aim.set(x, y, z).normalize()), k);
  };

  return {
    root,
    flames: [sheath.mesh, heart.mesh],
    /** World positions of both hands, for the contrails. */
    tips: () => arms.map((a) => a.wrist.getWorldPosition(new THREE.Vector3())),
    /** Where the lasers leave: 1 is the right hand, -1 the left. */
    palm: (side: 1 | -1) => arms[side > 0 ? 0 : 1]!.wrist.localToWorld(new THREE.Vector3(0, -0.2, 0)),
    /** Where exhaust is leaving right now, and how strongly. */
    exhaust: () =>
      jets.filter((j) => j.power > 0.55).map((j) => ({
        at: j.on.localToWorld(j.at.clone()),
        out: j.out.clone().transformDirection(j.on.matrixWorld),
        power: j.power * j.size,
      })),
    burst(kind: keyof Jet["burst"], seconds: number) {
      pose.burst = { kind, left: seconds };
    },
    update(g: Game, pos: THREE.Vector3, yaw: number, pitch: number, dt: number, time: number) {
      const s = g.suit;
      const move = s.move;
      const boost = s.mode === "boost" || s.dashTime > 0 || move?.kind === "comet" ? 1 : 0;
      if (pose.wasBoost && s.mode !== "boost" && !move && s.dashTime <= 0) this.burst("brake", 0.38);
      pose.wasBoost = s.mode === "boost";
      pose.fly += (boost - pose.fly) * ease(boost ? 8 : 6, dt);
      const f = pose.fly;

      // What force is acting? Change in speed, plus holding up its own weight, plus air drag.
      const v = heading.set(s.vel.x, s.vel.y, s.vel.z);
      const speed = v.length();
      push.lerp(local.subVectors(v, lastVel).divideScalar(Math.max(dt, 1 / 120)).clampLength(0, 260).addScaledVector(v, 1.5).add(spot.set(0, 26, 0)), ease(14, dt));
      lastVel.copy(v);

      let turn = yaw - pose.lastYaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(dt, 1e-3);
      pose.lastYaw = yaw;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const right = s.vel.x * cos - s.vel.z * sin;
      const ahead = -s.vel.x * sin - s.vel.z * cos;
      const wantBank = clamp(clamp(turn * 0.5, -1.25, 1.25) * f - (right / 60) * (0.5 + f * 0.5), -1.4, 1.4);
      pose.bank = bankTo(wantBank, dt);

      root.position.copy(pos);
      root.position.y += Math.sin(time * 2.1) * 0.08 * (1 - f);
      root.rotation.set(0, yaw, 0);

      // Lean into the push. Letting go of boost throws the chest back and the legs forward.
      const braking = pose.burst.kind === "brake" && pose.burst.left > 0 ? Math.sin((pose.burst.left / 0.38) * Math.PI) : 0;
      const kneel = s.landed > 0 ? smooth(Math.min(1, s.landed * 3)) : 0;
      let tip = tipTo(lerp(clamp(-ahead / 60, -0.6, 0.5) + pitch * 0.2, -1.38 + pitch, f), dt) + braking * 0.75 - kneel * 0.55;
      let roll = pose.bank;
      let tuck = 0;
      let kick = 0;
      let spread = 0;
      if (move) {
        const t = smooth(Math.min(1, move.time / move.length));
        if (move.kind === "rollLeft") roll += t * Math.PI * 2;
        if (move.kind === "rollRight") roll -= t * Math.PI * 2;
        if (move.kind === "flip") tip += t * Math.PI * 2;
        if (move.kind === "rise") {
          roll += t * Math.PI * 2;
          spread = Math.sin(t * Math.PI);
        }
        if (move.kind === "comet") {
          // Comes in feet first.
          kick = smooth(Math.min(1, move.time / 0.2));
          tip = lerp(tip, 0.95, kick);
        }
        tuck = move.kind === "comet" || move.kind === "rise" ? 0 : Math.sin(t * Math.PI);
        if (move.kind !== "comet" && pose.burst.kind !== move.kind) this.burst(move.kind, move.length * 0.7);
        if (move.kind === "comet") this.burst("comet", 0.1);
      }
      body.rotation.order = "YXZ";
      body.rotation.set(tip, 0, 0);
      body.rotateY(roll * Math.max(f, move && move.kind !== "flip" ? 1 : 0));
      if (!move) body.rotateZ(pose.bank * (1 - f));
      body.position.y = -kneel * 0.55;
      root.updateMatrixWorld();

      // Which way is the push, seen from the body? Limbs swing so their exhaust opposes it.
      spin.setFromRotationMatrix(spot.set(0, 0, 0) && body.matrixWorld.clone().setPosition(0, 0, 0).scale(spot.set(1 / SCALE, 1 / SCALE, 1 / SCALE))).invert();
      local.copy(push).applyQuaternion(spin);
      const force = local.length();
      local.divideScalar(Math.max(force, 1e-3));
      const need = Math.min(1, force / 90);
      const snap = ease(15, dt);

      const firing = g.bolts.length > 0 && s.boltCool > -0.3 && !move && !g.lance.on;
      const beaming = g.lance.on && !move;
      const target = g.enemies.find((e) => e.id === g.lock)?.pos ?? g.aim;
      const toAim = spot.set(target.x - pos.x, target.y - pos.y, target.z - pos.z).normalize().applyQuaternion(spin).clone();
      for (const a of arms) {
        const { side } = a;
        const aiming = firing || (beaming && side > 0);
        // At rest the arms hang a little out. The harder the push, the more they point against it.
        let x = side * 0.5 * (1 - need * 0.4) - local.x * need * 0.9;
        let y = -1 + (1 - local.y) * need * 0.6;
        let z = lerp(-0.1, 0.12, f) - local.z * need * 1.1;
        if (x * side < 0.3) x = side * 0.3; // never through the chest
        let bend = lerp(0.5, 0.08, Math.max(f, need * 0.7));
        if (tuck) {
          x = lerp(x, side * 0.3, tuck);
          z = lerp(z, -0.8, tuck);
          bend = lerp(bend, 1.9, tuck);
        }
        if (spread) y = lerp(y, 0.5, spread * 0.4);
        if (braking) z = lerp(z, -1.5, braking);
        if (aiming) {
          x = toAim.x + side * 0.03;
          y = toAim.y;
          z = toAim.z;
          bend = beaming ? 0.03 : 0.08 + (g.marks.bolts >= 3 || s.boltSide === side ? Math.max(0, s.boltCool) * 4 : 0);
        }
        if (kneel && side > 0) [x, y, z, bend] = [0.2, -1, -0.35, 0.05]; // one hand down
        if (kneel && side < 0) [x, y, z, bend] = [-0.9, -0.1, 0.5, 0.2];
        point(a.upper, x, y, z, snap);
        a.fore.rotation.x = lerp(a.fore.rotation.x, bend, snap);
        // Open hands to fly and fire, fists to fight and roll.
        a.hand.geometry = move || kneel || (s.dashTime > 0 && !aiming) ? a.fist : a.open;
      }
      for (const l of legs) {
        const { side } = l;
        let x = side * 0.13 - local.x * need * 0.5;
        const y = -1;
        let z = (side > 0 ? -0.24 : 0.06) * (1 - f) - local.z * need * 0.55 * (1 - f * 0.7);
        let bend = lerp(side > 0 ? 0.5 : 0.22, 0.05, f) + Math.sin(time * 1.7 + side) * 0.03;
        if (tuck) {
          z = lerp(z, -1.4, tuck);
          bend = lerp(bend, 2, tuck);
        }
        if (braking) z = lerp(z, -0.9, braking);
        if (kick) {
          // One leg out straight, the other folded.
          z = lerp(z, side > 0 ? -0.55 : -0.9, kick);
          bend = lerp(bend, side > 0 ? 0 : 2.1, kick);
          x = lerp(x, side > 0 ? 0 : -0.3, kick);
        }
        if (kneel) {
          z = side > 0 ? -1.2 : 0.35;
          bend = side > 0 ? 1.7 : 1.5;
        }
        point(l.thigh, x, y, z, snap);
        l.shin.rotation.x = lerp(l.shin.rotation.x, -bend, snap);
        // Toes point in flight, flex to brake, and lead with the heel in a kick.
        const flex = kick && side > 0 ? 0.35 : kneel ? 0.2 : braking ? 0.3 : lerp(-0.45, -1.25, Math.max(f, tuck));
        l.foot.rotation.x = lerp(l.foot.rotation.x, flex, snap);
      }
      root.updateMatrixWorld();

      // Light the jets that point the right way.
      pose.burst.left -= dt;
      const kind = pose.burst.left > 0 ? pose.burst.kind : "";
      const pushing = push.length();
      const flick = (i: number) => 1 + Math.sin(time * 71 + i * 2) * 0.09 + Math.sin(time * 43 + i) * 0.07;
      sheath.begin();
      heart.begin();
      jets.forEach((j, i) => {
        const out = heading.copy(j.out).transformDirection(j.on.matrixWorld);
        const helps = Math.max(0, -out.dot(push) / Math.max(pushing, 1e-3));
        const boosted = (kind && j.burst[kind]) || 0;
        const want = Math.max(j.idle, helps ** 1.6 * Math.min(1.7, pushing / 75)) + boosted;
        j.power += (want - j.power) * ease(want > j.power ? 26 : 10, dt);
        if (j.power < 0.06 || !root.visible) return;
        const from = j.on.localToWorld(spot.copy(j.at));
        turned.setFromUnitVectors(DOWN, out);
        const long = j.power * j.size * flick(i) * 1.25;
        const wide = j.size * (0.75 + j.power * 0.2) * 1.2;
        const k = Math.min(1, j.power * 1.3);
        sheath.put((o) => (o.position.copy(from), o.quaternion.copy(turned), o.scale.set(wide, long, wide)), [0.07 * k, 0.36 * k, 0.95 * k]);
        heart.put((o) => (o.position.copy(from), o.quaternion.copy(turned), o.scale.set(wide * 0.5, long * 0.6, wide * 0.5)), [0.7 * k, 1.2 * k, 1.7 * k]);
      });
      sheath.end();
      heart.end();

      // The core is the energy gauge.
      const e = s.energy / 100;
      const beat = s.overheated ? 0.4 + 0.6 * Math.abs(Math.sin(time * 9)) : 1;
      core.color.copy(drained).lerp(cyan, Math.min(1, e * 1.6)).multiplyScalar((0.5 + e * 1.5 + s.skim * 2 + (g.lance.on ? 1.2 : 0)) * beat);
      return speed;
    },
  };
}

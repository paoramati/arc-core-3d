// The Kestrel in motion.
import * as THREE from "three";
import type { Game } from "../types.ts";
import { haze } from "./city.ts";
import { kestrel } from "./models.ts";

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export function buildSuit() {
  const root = new THREE.Group(); // position and heading
  const body = new THREE.Group(); // lean, bank and flight pose
  root.add(body);
  root.scale.setScalar(1.25);
  const skin = haze(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), {
    // A little light of its own keeps the ivory from turning pink at sunset.
    emissive: "totalEmissiveRadiance += vColor.rgb * vec3(.2, .27, .36); diffuseColor.rgb *= vec3(.62, .8, .95);",
  });
  const core = new THREE.MeshBasicMaterial({ color: 0x55f0ff });
  const visor = new THREE.MeshBasicMaterial({ color: 0x9ff6ff });
  body.add(new THREE.Mesh(kestrel.torso(), skin), new THREE.Mesh(kestrel.core(), core), new THREE.Mesh(kestrel.visor(), visor));

  const limb = (geo: THREE.BufferGeometry, x: number, y: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(new THREE.Mesh(geo, skin));
    body.add(pivot);
    return pivot;
  };
  const armGeo = kestrel.arm();
  const legGeo = kestrel.leg();
  const arms = [1, -1].map((s) => limb(armGeo, s * 0.8, 0.62));
  const legs = [1, -1].map((s) => limb(legGeo, s * 0.23, -0.5));

  const vaneGeo = kestrel.vane();
  const vanes = [1, -1].flatMap((side) =>
    [0, 1, 2].map((i) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.2, 0.62 - i * 0.2, 0.44);
      const mesh = new THREE.Mesh(vaneGeo, skin);
      mesh.scale.set(1 - i * 0.14, 1, 1);
      if (side < 0) mesh.rotation.y = Math.PI;
      pivot.add(mesh);
      body.add(pivot);
      return { pivot, side, i };
    }),
  );

  // Thruster flames: a white-hot core in a blue sheath.
  const flameGeo = new THREE.ConeGeometry(0.17, 1, 8, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);
  const sheath = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 0.4, 1.1), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const heart = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 1.3, 1.8), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = legs.map((leg) => {
    const g = new THREE.Group();
    g.position.set(0, -1.34, 0.03);
    const inner = new THREE.Mesh(flameGeo, heart);
    inner.scale.set(0.5, 0.6, 0.5);
    g.add(new THREE.Mesh(flameGeo, sheath), inner);
    leg.add(g);
    return g;
  });

  const pose = { fly: 0, bank: 0, lean: 0, strafe: 0, lastYaw: 0, thrust: 0 };
  const tip = new THREE.Vector3();
  const cyan = new THREE.Color(0x4fe8ff);
  const drained = new THREE.Color(0xff5a2a);

  return {
    root,
    /** World positions of both wing tips, for the contrails. */
    tips: () => [vanes[0]!, vanes[3]!].map(({ pivot, side }) => pivot.localToWorld(tip.set(side * 1.5, 0, 0.05)).clone()),
    feet: () => flames.map((f) => f.getWorldPosition(new THREE.Vector3())),
    update(g: Game, pos: THREE.Vector3, yaw: number, pitch: number, dt: number, time: number) {
      const s = g.suit;
      const boost = s.mode === "boost" || s.dashTime > 0 ? 1 : 0;
      pose.fly += (boost - pose.fly) * ease(boost ? 6 : 4.5, dt);
      let turn = yaw - pose.lastYaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(dt, 1e-3);
      pose.lastYaw = yaw;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const right = s.vel.x * cos - s.vel.z * sin;
      const ahead = -s.vel.x * sin - s.vel.z * cos;
      const wantBank = THREE.MathUtils.clamp(turn * 0.42, -1.15, 1.15) * pose.fly - (right / 60) * (0.45 + pose.fly * 0.5);
      pose.bank += (THREE.MathUtils.clamp(wantBank, -1.3, 1.3) - pose.bank) * ease(5, dt);
      pose.lean += (THREE.MathUtils.clamp(-ahead / 70, -0.42, 0.36) - pose.lean) * ease(6, dt);
      pose.strafe += (THREE.MathUtils.clamp(right / 26, -1, 1) - pose.strafe) * ease(6, dt);
      const speed = Math.hypot(s.vel.x, s.vel.y, s.vel.z);
      pose.thrust += ((s.dashTime > 0 ? 3.4 : 0.45 + speed * 0.008 + boost * 0.8) - pose.thrust) * ease(9, dt);

      root.position.copy(pos);
      root.position.y += Math.sin(time * 2.1) * 0.09 * (1 - pose.fly);
      root.rotation.set(0, yaw, 0);
      const f = pose.fly;
      body.rotation.order = "YXZ";
      body.rotation.set(THREE.MathUtils.lerp(pose.lean + pitch * 0.25, -1.36 + pitch, f), 0, 0);
      // In flight the body lies flat, so banking turns it about its own long axis.
      body.rotateY(-pose.bank * f * -1);
      body.rotateZ(pose.bank * (1 - f));

      arms.forEach((arm, i) => {
        const side = i ? -1 : 1;
        const firing = g.bolts.length > 0 && s.boltCool > -0.3 ? 1 : 0;
        const kick = firing && s.boltSide === side ? Math.max(0, s.boltCool) * 3 : 0;
        arm.rotation.x += (THREE.MathUtils.lerp(0.25 + firing * (1.25 + pitch * 0.8), firing ? 2.7 : -0.25, f) + kick - arm.rotation.x) * ease(16, dt);
        arm.rotation.z = side * THREE.MathUtils.lerp(0.32 - firing * 0.2, 0.2, f);
      });
      legs.forEach((leg, i) => {
        const side = i ? -1 : 1;
        leg.rotation.x = THREE.MathUtils.lerp(-0.12 + side * 0.16 + Math.sin(time * 1.7 + i) * 0.04, -0.06, f);
        leg.rotation.z = side * 0.05 - pose.strafe * 0.18 * (1 - f);
      });
      for (const { pivot, side, i } of vanes) {
        // Folded like a cape when hovering, spread like a bird in flight.
        const open = THREE.MathUtils.lerp(-0.95 - i * 0.22, 0.42 - i * 0.42, f) + Math.sin(time * 2 + i) * 0.02;
        pivot.rotation.set(0, side * THREE.MathUtils.lerp(-0.5, -0.12, f), side * (open - pose.bank * side * 0.25 * f));
      }
      const flick = 1 + Math.sin(time * 71) * 0.09 + Math.sin(time * 43) * 0.07;
      for (const flame of flames) flame.scale.set(0.9 + pose.thrust * 0.16, pose.thrust * flick, 0.9 + pose.thrust * 0.16);

      // The core is the energy gauge.
      const e = s.energy / 100;
      const beat = s.overheated ? 0.4 + 0.6 * Math.abs(Math.sin(time * 9)) : 1;
      core.color.copy(drained).lerp(cyan, Math.min(1, e * 1.6)).multiplyScalar((0.5 + e * 1.5 + s.skim * 2 + (g.lance.on ? 1.2 : 0)) * beat);
      root.visible = !(s.sinceHurt < 0.5 && Math.sin(time * 60) > 0.55);
    },
  };
}

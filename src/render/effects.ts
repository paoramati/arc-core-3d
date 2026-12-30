// Sparks, smoke, rings, trails and beams. All of it reacts to the simulation and none of it feeds back.
import * as THREE from "three";
import type { V3 } from "../types.ts";

type Rgb = [number, number, number];
export const CYAN: Rgb = [0.35, 1.3, 1.7];
export const WHITE: Rgb = [1.6, 1.6, 1.7];
export const EMBER: Rgb = [1.9, 0.75, 0.25];
export const DANGER: Rgb = [2, 0.22, 0.34];
export const SMOKE: Rgb = [0.09, 0.09, 0.12];

const MAX = 1600;

export function buildParticles() {
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const size = new Float32Array(MAX);
  const live = Array.from({ length: MAX }, () => ({ vx: 0, vy: 0, vz: 0, age: 1, life: 0, r: 0, g: 0, b: 0, size: 0, drag: 0, grow: 0 }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aColour", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 600 } },
    vertexShader: `attribute vec3 aColour; attribute float aSize; uniform float uScale; varying vec3 vC;
      void main(){ vC = aColour; vec4 p = modelViewMatrix * vec4(position, 1.); gl_PointSize = min(aSize * uScale / max(-p.z, .5), 160.); gl_Position = projectionMatrix * p; if (aSize <= 0.) gl_Position = vec4(2.,2.,2.,1.); }`,
    fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - d); gl_FragColor = vec4(vC * a * a, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Points(geo, material);
  mesh.frustumCulled = false;
  let next = 0;
  return {
    mesh,
    material,
    add(p: V3, v: V3, c: Rgb, s: number, life: number, drag = 2, grow = 0) {
      const i = next;
      next = (next + 1) % MAX;
      pos.set([p.x, p.y, p.z], i * 3);
      Object.assign(live[i]!, { vx: v.x, vy: v.y, vz: v.z, age: 0, life, r: c[0], g: c[1], b: c[2], size: s, drag, grow });
    },
    burst(p: V3, count: number, speed: number, c: Rgb, s: number, life: number, along?: V3) {
      for (let i = 0; i < count; i++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * 6.283;
        const k = Math.sqrt(1 - u * u);
        const v = speed * (0.35 + Math.random() * 0.8);
        this.add(p, { x: Math.cos(a) * k * v + (along?.x ?? 0), y: u * v + (along?.y ?? 0), z: Math.sin(a) * k * v + (along?.z ?? 0) }, c, s * (0.6 + Math.random() * 0.8), life * (0.5 + Math.random() * 0.7));
      }
    },
    update(dt: number) {
      for (let i = 0; i < MAX; i++) {
        const p = live[i]!;
        p.age += dt;
        if (p.age >= p.life) {
          size[i] = 0;
          continue;
        }
        const t = 1 - p.age / p.life;
        const slow = Math.exp(-p.drag * dt);
        p.vx *= slow;
        p.vy *= slow;
        p.vz *= slow;
        pos[i * 3]! += p.vx * dt;
        pos[i * 3 + 1]! += p.vy * dt;
        pos[i * 3 + 2]! += p.vz * dt;
        size[i] = p.size * (p.grow ? 1 + p.grow * (1 - t) : 0.4 + t * 0.6);
        col[i * 3] = p.r * t;
        col[i * 3 + 1] = p.g * t;
        col[i * 3 + 2] = p.b * t;
      }
      for (const a of ["position", "aColour", "aSize"]) geo.getAttribute(a).needsUpdate = true;
    },
  };
}

const glow = (opacity = 1) =>
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

/** A pool of identical shapes, refilled every frame. */
export function buildPool(geo: THREE.BufferGeometry, max: number, material: THREE.Material = glow()) {
  const mesh = new THREE.InstancedMesh(geo, material, max);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color());
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  let n = 0;
  return {
    mesh,
    begin: () => void (n = 0),
    put(place: (o: THREE.Object3D) => void, colour: Rgb | number = 0xffffff) {
      if (n >= max) return;
      o.position.set(0, 0, 0);
      o.quaternion.identity();
      o.scale.set(1, 1, 1);
      o.up.set(0, 1, 0);
      place(o);
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      if (typeof colour === "number") c.set(colour);
      else c.setRGB(...colour);
      mesh.setColorAt(n, c);
      n++;
    },
    end() {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    },
  };
}

export function buildRings() {
  const pool = buildPool(new THREE.RingGeometry(0.86, 1, 40), 32);
  const rings: { p: V3; age: number; life: number; size: number; c: Rgb; flat: boolean }[] = [];
  return {
    mesh: pool.mesh,
    add(p: V3, size: number, life: number, c: Rgb, flat = false) {
      if (rings.length < 32) rings.push({ p: { ...p }, age: 0, life, size, c, flat });
    },
    update(dt: number, camera: THREE.Camera) {
      pool.begin();
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]!;
        r.age += dt;
        const t = r.age / r.life;
        if (t >= 1) {
          rings.splice(i, 1);
          continue;
        }
        const k = (1 - t) ** 1.6;
        pool.put(
          (o) => {
            o.position.set(r.p.x, r.p.y, r.p.z);
            if (r.flat) o.rotation.x = Math.PI / 2;
            else o.quaternion.copy(camera.quaternion);
            o.scale.setScalar(r.size * (0.15 + 0.85 * (1 - (1 - t) ** 3)));
          },
          [r.c[0] * k, r.c[1] * k, r.c[2] * k],
        );
      }
      pool.end();
    },
  };
}

/** A ribbon that remembers where a wing tip has been. */
export function buildTrail(length = 46) {
  const pos = new Float32Array(length * 6);
  const col = new Float32Array(length * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const index: number[] = [];
  for (let i = 0; i < length - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geo.setIndex(index);
  const material = glow();
  material.vertexColors = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  const points: { p: THREE.Vector3; k: number }[] = [];
  let wait = 0;
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  return {
    mesh,
    clear: () => void (points.length = 0),
    update(head: THREE.Vector3, strength: number, dt: number, camera: THREE.Camera) {
      wait -= dt;
      if (wait <= 0 || !points.length) {
        wait = 0.018;
        points.unshift({ p: head.clone(), k: strength });
        if (points.length > length) points.pop();
      } else points[0]!.p.copy(head);
      for (let i = 0; i < length; i++) {
        const a = points[Math.min(i, points.length - 1)]!;
        const b = points[Math.min(i + 1, points.length - 1)]!;
        const c = points[Math.max(0, Math.min(i - 1, points.length - 1))]!;
        dir.subVectors(c.p, b.p);
        side.subVectors(a.p, camera.position).cross(dir).normalize();
        const fade = 1 - i / length;
        const w = 0.03 + (1 - fade) * 0.05;
        pos.set([a.p.x + side.x * w, a.p.y + side.y * w, a.p.z + side.z * w, a.p.x - side.x * w, a.p.y - side.y * w, a.p.z - side.z * w], i * 6);
        // Fade out next to the camera, where a ribbon would fill the screen.
        const near = Math.min(1, Math.max(0, (a.p.distanceTo(camera.position) - 5) / 9));
        const k = a.k * fade * fade * 0.42 * near;
        for (const j of [0, 3]) col.set([0.5 * k, 0.95 * k, 1.15 * k], i * 6 + j);
      }
      geo.getAttribute("position").needsUpdate = true;
      geo.getAttribute("color").needsUpdate = true;
    },
  };
}

/** Flecks in the air that stretch with speed. They are what makes open sky feel fast. */
export function buildMotes(count = 170, reach = 46) {
  const at = Array.from({ length: count }, () => new THREE.Vector3((Math.random() - 0.5) * 2 * reach, (Math.random() - 0.5) * 2 * reach, (Math.random() - 0.5) * 2 * reach));
  const pos = new Float32Array(count * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.LineBasicMaterial({ color: 0xbfd6ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.LineSegments(geo, material);
  mesh.frustumCulled = false;
  const wrap = (n: number) => ((((n + reach) % (reach * 2)) + reach * 2) % (reach * 2)) - reach;
  return {
    mesh,
    update(camera: THREE.Vector3, vel: V3) {
      const speed = Math.hypot(vel.x, vel.y, vel.z);
      const k = 0.004 + speed * 0.00075;
      material.opacity = Math.min(0.5, 0.05 + speed * 0.0068);
      at.forEach((m, i) => {
        const x = camera.x + wrap(m.x - camera.x);
        const y = camera.y + wrap(m.y - camera.y);
        const z = camera.z + wrap(m.z - camera.z);
        pos.set([x, y, z, x - vel.x * k, y - vel.y * k, z - vel.z * k], i * 6);
      });
      geo.getAttribute("position").needsUpdate = true;
    },
  };
}

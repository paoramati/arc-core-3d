// Meridian at dusk: sky, sea, streets, towers and the Spire. Patterns are computed in shaders, so there are no images.
import * as THREE from "three";
import type { City } from "../types.ts";

export const SUN = new THREE.Vector3(-0.55, 0.075, -0.83).normalize();
export const FOG = new THREE.Color(0x6b4a72);

/** Shared by every city shader. `uPower` is the Spire's health: as it falls, the city goes dark. */
export const shared = { uTime: { value: 0 }, uPower: { value: 1 } };

const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1+3.)*.28 + noise(p*4.3+7.)*.17; }`;

const SKY = `
vec3 skyColour(vec3 d){
  float h = max(d.y, 0.);
  float toSun = max(dot(normalize(vec3(d.x, 0., d.z)), normalize(vec3(${SUN.x.toFixed(3)}, 0., ${SUN.z.toFixed(3)}))), 0.);
  vec3 low = mix(vec3(.115,.055,.12), vec3(.86,.24,.085), pow(toSun, 3.));
  vec3 mid = mix(vec3(.042,.03,.1), vec3(.2,.062,.13), pow(toSun, 2.));
  vec3 top = vec3(.006,.009,.036);
  vec3 c = mix(low, mid, smoothstep(0., .22, h));
  return mix(c, top, smoothstep(.12, .75, h));
}`;

export function buildSky() {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { ...shared, uSun: { value: SUN } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: `${NOISE}${SKY}
        uniform vec3 uSun; uniform float uTime; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          vec3 c = skyColour(d);
          float s = dot(d, uSun);
          float disc = smoothstep(.9966, .9974, s);
          // The sun is cut by thin bars of cloud.
          float bars = smoothstep(.35, .6, noise(vec2(d.x * 6., d.y * 190.)));
          c += vec3(1.9, .95, .42) * disc * mix(.35, 1., bars) + vec3(.9,.34,.14) * pow(max(s,0.), 26.) * .55;
          if (d.y > .01) {
            vec2 q = d.xz / (d.y + .16);
            float cloud = smoothstep(.46, .82, fbm(q * vec2(.9, 1.9) + uTime * .004));
            vec3 lit = mix(vec3(.075,.036,.1), vec3(.75,.22,.13), pow(max(s, 0.), 2.5));
            c = mix(c, lit, cloud * .62 * smoothstep(.01, .16, d.y) * (1. - smoothstep(.35, .8, d.y) * .7));
            vec2 g = floor(d.xz / (d.y + .4) * 190.);
            float star = step(.9965, hash(g)) * smoothstep(.22, .6, d.y) * (1. - cloud);
            c += star * (.45 + .4 * sin(uTime * 2. + hash(g + 3.) * 40.));
          }
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

export function buildGround() {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(1700, 64).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uSun: { value: SUN } },
      vertexShader: `varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
      fragmentShader: `${NOISE}${SKY}
        uniform vec3 uSun; uniform float uTime; uniform float uPower; varying vec3 vP;
        void main(){
          vec2 p = vP.xz; vec3 view = normalize(vP - cameraPosition); float d = distance(vP, cameraPosition);
          float a = atan(p.y, p.x);
          float shore = 318. + sin(a * 5.) * 7. + sin(a * 11. + 2.) * 4.;
          float r = length(p);
          vec3 c;
          if (r > shore) {
            float w = noise(p * .06 + uTime * .22) + noise(p * .17 - uTime * .3) * .5;
            float ease = exp(-d * .0016);
            vec3 n = normalize(vec3((w - .75) * .36 * ease, 1., (noise(p * .09 - uTime * .2) - .5) * .36 * ease));
            vec3 ref = reflect(view, n); ref.y = abs(ref.y);
            float f = .12 + .88 * pow(1. - max(dot(-view, n), 0.), 4.);
            c = mix(vec3(.012,.02,.05), skyColour(ref) * .85, f);
            c += vec3(1.7,.72,.3) * pow(max(dot(ref, uSun), 0.), 180.) * 1.6;
            c += vec3(.55,.6,.7) * smoothstep(3.5, 0., r - shore) * .35;
          } else {
            // Streets run between the blocks, with traffic.
            vec2 q = abs(fract(p / 64.) - .5) * 64.;
            vec2 road = smoothstep(6.2, 5.2, q);
            float street = max(road.x, road.y);
            c = mix(vec3(.026,.028,.046), vec3(.038,.036,.05), street);
            float detail = exp(-d * .004);
            c += vec3(.012) * step(.5, hash(floor(p * .5))) * (1. - street) * detail;
            float power = smoothstep(0., .5, uPower);
            for (int k = 0; k < 2; k++) {
              vec2 s = k == 0 ? p : p.yx; float qx = k == 0 ? q.x : q.y; float side = sign(fract(s.x / 64.) - .5);
              float lane = smoothstep(1.3, .5, abs(qx - 2.6));
              float id = floor(s.y / 11. - uTime * 1.3 * side);
              float dot_ = smoothstep(.28, .1, abs(fract(s.y / 11. - uTime * 1.3 * side) - .5)) * step(.45, hash(vec2(id, floor(s.x / 64.) + side)));
              c += lane * dot_ * vec3(1.15,.68,.3) * .9;
              float lamp = smoothstep(1.1, .2, abs(qx - 5.9)) * smoothstep(.42, .5, abs(fract(s.y / 16.) - .5));
              c += lamp * vec3(1.,.62,.32) * 1.1 * power;
            }
            c += vec3(.5,.26,.12) * street * .09 * power;
            c += vec3(.12,.55,.62) * smoothstep(70., 0., abs(r - 34.)) * .12 * uPower;
            c += vec3(1.,.7,.4) * smoothstep(2.4, 0., shore - r) * .5 * power;
          }
          vec3 haze = skyColour(vec3(view.x, .015, view.z));
          c = mix(c, haze * .78, 1. - exp(-pow(d * .00185, 1.6)));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.position.y = 0;
  return mesh;
}

/** What polished metal sees: this sky, with studio lights added so plates always have something to catch. */
export function buildReflections(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const lamp = (x: number, y: number, z: number, w: number, h: number, colour: number, power: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1c1322 }));
  ground.position.y = -6;
  scene.add(buildSky(), ground);
  lamp(SUN.x * 20, 3, SUN.z * 20, 14, 5, 0xff8a42, 3);
  lamp(4, 18, 5, 16, 5, 0xbfd0ff, 4);
  lamp(17, 5, 10, 3, 15, 0x7fa8ff, 4.5);
  lamp(-13, 6, 16, 3, 13, 0xa9b8ff, 3.5);
  // The lit city, all the way round and low down.
  for (let i = 0; i < 14; i++) lamp(Math.sin(i * 0.449) * 22, -2.6 + (i % 3) * 0.8, Math.cos(i * 0.449) * 22, 3 + (i % 4), 1.3, 0xffa050, 1.3);
  const maker = new THREE.PMREMGenerator(renderer);
  const { texture } = maker.fromScene(scene, 0.015, 0.1, 4000);
  maker.dispose();
  return texture;
}

/** Applies the same dusk haze to lit materials. */
export function haze<M extends THREE.Material>(material: M, extra?: { vertex?: string; fragment?: string; varyings?: string; emissive?: string; final?: string }) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWorld;\n${extra?.varyings ?? ""}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 wp = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWorld = (modelMatrix * wp).xyz;
        ${extra?.vertex ?? ""}`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uTime; uniform float uPower; varying vec3 vWorld;\n${(extra?.varyings ?? "").replace(/attribute[^;]*;/g, "")}\n${NOISE}${SKY}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${extra?.emissive ?? ""}`)
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        ${extra?.final ?? ""}
        vec3 toEye = vWorld - cameraPosition; float far_ = length(toEye);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, skyColour(vec3(toEye.x, .015 * far_, toEye.z) / far_) * .78, 1. - exp(-pow(far_ * .00185, 1.6)));`,
      );
  };
  // Without this, two materials of the same type would share whichever shader was built first.
  material.customProgramCacheKey = () => JSON.stringify(extra ?? {});
  return material;
}

export function buildTowers(city: City) {
  const group = new THREE.Group();
  const boxes = city.boxes.filter((b) => b.kind === "tower" || b.kind === "bridge" || b.part === "glass");
  group.add(walls(boxes.filter((b) => !b.round), false), walls(boxes.filter((b) => b.round), true));
  return group;
}

/** Every building of one shape, windows and all, in one draw call. */
function walls(boxes: City["boxes"], round: boolean) {
  const geo = round ? new THREE.CylinderGeometry(0.5, 0.5, 1, 40) : new THREE.BoxGeometry(1, 1, 1);
  const tops = new Float32Array(boxes.length);
  const material = haze(new THREE.MeshLambertMaterial({ flatShading: true }), {
    varyings: "attribute float aTop; varying float vTop; flat varying vec3 vFace; flat varying vec3 vRound;",
    // For round towers: the middle, and how wide.
    vertex: `vTop = aTop; vFace = normal; vRound = vec3(instanceMatrix[3].xz, ${round ? "length(instanceMatrix[0].xyz) * .5" : "0."});`,
    emissive: `
      if (abs(vFace.y) < .5) {
        bool drum = vRound.z > 0.;
        vec3 face = drum ? vec3(0.) : floor(vFace + .5);
        vec2 off = vWorld.xz - vRound.xy;
        float along = drum ? atan(off.y, off.x) * vRound.z : abs(vFace.x) > .5 ? vWorld.z : vWorld.x;
        vec2 home = floor((drum ? vRound.xy : vWorld.xz - face.xz) / 64. + .5);
        // Three kinds of front: punched windows, long ribbons of glass, or tall narrow bays.
        float style = hash(home + 21.);
        vec2 grid = style < .4 ? vec2(along / 2.1, vWorld.y / 3.1) : style < .72 ? vec2(along / 6.5, vWorld.y / 3.6) : vec2(along / 1.7, vWorld.y / 7.4);
        vec2 id = floor(grid) + vec2(face.x * 31. + face.z * 57., 0.);
        vec2 f = fract(grid);
        vec2 rim = style < .4 ? vec2(.12, .24) : style < .72 ? vec2(.02, .34) : vec2(.26, .07);
        vec2 inset = smoothstep(rim, rim + vec2(.06, .07), f) * smoothstep(1. - rim * vec2(1., .7), .94 - rim * vec2(1., .7), f);
        float pane = inset.x * inset.y;
        // Far away, windows blur into an even glow instead of shimmering.
        float blur = clamp(max(fwidth(grid.x), fwidth(grid.y)) * 1.6 - .25, 0., 1.);
        float block = hash(home + 9.);
        float alive = smoothstep(block - .18, block + .02, uPower * 1.25);
        float on = step(.62, hash(id)) * (.25 + .75 * hash(id + 5.));
        vec3 tint = mix(vec3(1.,.42,.13), vec3(1.,.72,.42), step(.72, hash(id + 11.)));
        totalEmissiveRadiance += mix(tint * on * pane * .95, vec3(.3,.16,.07) * .3, blur) * alive;
        diffuseColor.rgb *= mix(1. - pane * .5, .78, blur);
        totalEmissiveRadiance += vec3(1.,.55,.28) * smoothstep(.75, .55, vTop - vWorld.y) * .55 * alive;
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, material, boxes.length);
  const m = new THREE.Matrix4();
  const colour = new THREE.Color();
  boxes.forEach(({ min, max, kind }, i) => {
    m.makeScale(max.x - min.x, max.y - min.y, max.z - min.z);
    m.setPosition((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
    mesh.setMatrixAt(i, m);
    tops[i] = max.y;
    const n = Math.abs(Math.sin(min.x * 12.9 + min.z * 78.2)) % 1;
    mesh.setColorAt(i, colour.setHSL(0.63 + n * 0.05, 0.2, kind === "bridge" ? 0.24 : 0.2 + n * 0.13));
  });
  geo.setAttribute("aTop", new THREE.InstancedBufferAttribute(tops, 1));
  mesh.frustumCulled = false;
  return mesh;
}

export function buildSpire() {
  const group = new THREE.Group();
  const skin = haze(new THREE.MeshLambertMaterial({ color: 0xcfc6bd, flatShading: true }));
  const energy = new THREE.MeshBasicMaterial({ color: 0x55f0ff });
  const add = (geo: THREE.BufferGeometry, y: number, material: THREE.Material = skin) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };
  const tube = (r1: number, r2: number, h: number) => new THREE.CylinderGeometry(r2, r1, h, 8).rotateY(Math.PI / 8);
  add(tube(16.2, 13, 34), 17);
  add(tube(9.7, 7.6, 116), 92);
  add(tube(4.3, 1.2, 55), 177.5);
  // Slots of light up each face.
  const slots = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 100, 0.6), energy, 8);
  const o = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    o.position.set(Math.sin(a) * 8.1, 92, Math.cos(a) * 8.1);
    o.rotation.set(0, a, 0);
    o.updateMatrix();
    slots.setMatrixAt(i, o.matrix);
  }
  group.add(slots);
  add(new THREE.OctahedronGeometry(3.4), 209, energy);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x55f0ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const rings = [48, 88, 128, 168].map((y, i) => add(new THREE.TorusGeometry(17 - i * 2.4, 0.28, 4, 40).rotateX(Math.PI / 2), y, ringMaterial));
  const beam = add(new THREE.CylinderGeometry(0.7, 2.2, 900, 12, 1, true), 655, new THREE.MeshBasicMaterial({ color: 0x3fd8f0, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const full = new THREE.Color(0x4fe8ff);
  const empty = new THREE.Color(0x3a1420);
  return {
    group,
    update(time: number, power: number, hurt: number) {
      const flicker = power < 0.5 ? 0.82 + 0.18 * Math.sin(time * 31) * Math.sin(time * 7) : 1;
      energy.color.copy(empty).lerp(full, 0.15 + power * 0.85).multiplyScalar((0.5 + power * 1.2) * flicker);
      if (hurt > 0) energy.color.lerp(new THREE.Color(2.2, 0.3, 0.35), hurt * (0.5 + 0.5 * Math.sin(time * 22)));
      ringMaterial.color.copy(energy.color);
      rings.forEach((r, i) => {
        r.rotation.set(Math.sin(time * 0.5 + i) * 0.16, time * 0.3, Math.cos(time * 0.4 + i) * 0.16);
        r.position.y = 48 + i * 40 + Math.sin(time * 0.8 + i * 1.5) * 5;
        r.visible = power > i * 0.25 - 0.01;
      });
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.17 * power * flicker;
    },
  };
}

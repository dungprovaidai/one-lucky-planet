// Floating pollen, fireflies, falling leaves and the soft motes used for hints.
import * as THREE from 'three';
import { fallenLeafGeometry } from '../assets/plantGeometry';
import { plantMaterial } from '../render/plantMaterial';
import { shared } from '../render/uniforms';
import type { World } from '../world/world';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export const uPixelScale = { value: 800 };

function glowMaterial(additive: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: shared({ uPixelScale }),
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aColor;
      attribute float aSize;
      uniform float uPixelScale;
      varying vec4 vColor;
      void main() {
        vec4 mv = viewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float px = aSize * uPixelScale / max(0.05, -mv.z);
        gl_PointSize = clamp(px, 0.0, 48.0);
        vColor = aColor;
        // Fade motes that drift right up to the eye.
        vColor.a *= smoothstep(0.12, 0.45, -mv.z) * min(1.0, px);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = (1.0 - smoothstep(0.15, 1.0, d)) * vColor.a;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor.rgb, a);
      }
    `,
  });
}

export class Motes {
  readonly points: THREE.Points;
  readonly pos: Float32Array;
  readonly color: Float32Array;
  readonly size: Float32Array;
  private geo = new THREE.BufferGeometry();

  constructor(readonly count: number, additive = true) {
    this.pos = new Float32Array(count * 3);
    this.color = new Float32Array(count * 4);
    this.size = new Float32Array(count);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(this.geo, glowMaterial(additive));
    this.points.frustumCulled = false;
    this.points.renderOrder = 60;
  }

  set(i: number, p: THREE.Vector3, c: THREE.Color, alpha: number, size: number) {
    this.pos[i * 3] = p.x;
    this.pos[i * 3 + 1] = p.y;
    this.pos[i * 3 + 2] = p.z;
    this.color[i * 4] = c.r;
    this.color[i * 4 + 1] = c.g;
    this.color[i * 4 + 2] = c.b;
    this.color[i * 4 + 3] = alpha;
    this.size[i] = size;
  }

  flush() {
    for (const k of ['position', 'aColor', 'aSize']) this.geo.getAttribute(k).needsUpdate = true;
  }
}

interface Drifter { pos: THREE.Vector3; vel: THREE.Vector3; phase: number; life: number }
interface Leaf { pos: THREE.Vector3; spin: number; phase: number; life: number; rest: number; tree: number }

const LEAVES = 36;

export class Particles {
  readonly group = new THREE.Group();
  private pollen = new Motes(260);
  private flies = new Motes(180);
  private pollenData: Drifter[] = [];
  private flyData: Drifter[] = [];
  private leaves: Leaf[] = [];
  private leafMesh: THREE.InstancedMesh;
  private world: World | null = null;
  private pollenColor = new THREE.Color();
  private flyColor = new THREE.Color();
  private time = 0;
  density = 1;

  constructor() {
    this.leafMesh = new THREE.InstancedMesh(fallenLeafGeometry(), plantMaterial(), LEAVES);
    this.leafMesh.frustumCulled = false;
    this.leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < LEAVES; i++) this.leafMesh.setColorAt(i, new THREE.Color(Math.random(), Math.random(), 0));
    this.group.add(this.pollen.points, this.flies.points, this.leafMesh);
    for (let i = 0; i < this.pollen.count; i++) this.pollenData.push({ pos: new THREE.Vector3(1e6, 0, 0), vel: new THREE.Vector3(), phase: Math.random() * 100, life: 0 });
    for (let i = 0; i < this.flies.count; i++) this.flyData.push({ pos: new THREE.Vector3(1e6, 0, 0), vel: new THREE.Vector3(), phase: Math.random() * 100, life: 0 });
    for (let i = 0; i < LEAVES; i++) this.leaves.push({ pos: new THREE.Vector3(), spin: 0, phase: Math.random() * 10, life: -rand(0, 14), rest: 0, tree: -1 });
  }

  setWorld(world: World) {
    this.world = world;
    this.pollenColor.set(world.theme.sky.glow).lerp(new THREE.Color('#ffffff'), 0.2);
    this.flyColor.set(world.theme.moon ? '#c9f7b0' : '#ffe08a');
    for (const d of [...this.pollenData, ...this.flyData]) d.pos.set(1e6, 0, 0);
    for (const l of this.leaves) { l.life = -rand(0, 10); l.tree = -1; }
  }

  private around(eye: THREE.Vector3, radius: number, lo: number, hi: number, out: THREE.Vector3) {
    const up = eye.clone().normalize();
    out.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).addScaledVector(up, 0).normalize();
    out.addScaledVector(up, -out.dot(up)).normalize().multiplyScalar(Math.sqrt(Math.random()) * radius);
    out.add(eye);
    const d = out.clone().normalize();
    out.copy(d).multiplyScalar(this.world!.terrain.radius([d.x, d.y, d.z]) + rand(lo, hi));
  }

  update(dt: number, eye: THREE.Vector3, ground: boolean, calm: number) {
    const world = this.world;
    this.group.visible = !!world && ground;
    if (!world || !ground) return;
    const step = Math.min(dt, 0.05) * (1 - calm * 0.65);
    this.time += step;
    const t = this.time;
    const theme = world.theme;

    const pollenCount = Math.round(this.pollen.count * theme.pollen * this.density);
    for (let i = 0; i < this.pollen.count; i++) {
      const p = this.pollenData[i];
      if (i >= pollenCount) { this.pollen.set(i, p.pos, this.pollenColor, 0, 0); continue; }
      if (p.pos.distanceTo(eye) > 6.5) this.around(eye, 6, 0.05, 1.7, p.pos);
      const up = p.pos.clone().normalize();
      p.pos.x += (Math.sin(t * 0.31 + p.phase) * 0.06 + Math.sin(t * 0.9 + p.phase * 3) * 0.025) * step;
      p.pos.y += Math.sin(t * 0.27 + p.phase * 2) * 0.05 * step;
      p.pos.z += (Math.cos(t * 0.23 + p.phase) * 0.06 + 0.02) * step;
      p.pos.addScaledVector(up, Math.sin(t * 0.5 + p.phase) * 0.018 * step);
      const shimmer = 0.35 + 0.3 * Math.sin(t * 1.4 + p.phase * 5);
      this.pollen.set(i, p.pos, this.pollenColor, shimmer, 0.011 + (i % 5) * 0.0022);
    }
    this.pollen.flush();

    const flyCount = Math.round(this.flies.count * theme.fireflies * this.density);
    for (let i = 0; i < this.flies.count; i++) {
      const p = this.flyData[i];
      if (i >= flyCount) { this.flies.set(i, p.pos, this.flyColor, 0, 0); continue; }
      if (p.pos.distanceTo(eye) > 13) this.around(eye, 12, 0.12, 1.4, p.pos);
      const up = p.pos.clone().normalize();
      p.vel.x += (Math.sin(t * 0.7 + p.phase) - p.vel.x * 2) * step * 0.2;
      p.vel.y += (Math.sin(t * 0.9 + p.phase * 2) - p.vel.y * 2) * step * 0.2;
      p.vel.z += (Math.sin(t * 0.6 + p.phase * 3) - p.vel.z * 2) * step * 0.2;
      p.pos.addScaledVector(p.vel, step * 0.9);
      const h = p.pos.length() - world.terrain.radius([up.x, up.y, up.z]);
      if (h < 0.12) p.pos.addScaledVector(up, (0.12 - h));
      if (h > 1.6) p.pos.addScaledVector(up, (1.6 - h) * step);
      const blink = Math.pow(0.5 + 0.5 * Math.sin(t * (0.8 + (i % 7) * 0.11) + p.phase), 3);
      this.flies.set(i, p.pos, this.flyColor, 0.08 + blink * 0.9, 0.045);
    }
    this.flies.flush();

    this.updateLeaves(step, eye);
  }

  private updateLeaves(step: number, eye: THREE.Vector3) {
    const world = this.world!;
    const trees = world.layout.trees;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const near: number[] = [];
    trees.forEach((tr, i) => {
      if (tr.kind === 'bush') return;
      const p = new THREE.Vector3(...tr.dir).multiplyScalar(20);
      if (p.distanceTo(eye) < 13) near.push(i);
    });
    this.leaves.forEach((l, i) => {
      l.life += step;
      if (l.tree < 0) {
        if (l.life > 0 && near.length) {
          l.tree = near[Math.floor(Math.random() * near.length)];
          const tr = trees[l.tree];
          const up = new THREE.Vector3(...tr.dir);
          const side = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).addScaledVector(up, 0).normalize();
          side.addScaledVector(up, -side.dot(up)).normalize();
          l.pos.copy(up).multiplyScalar(world.terrain.radius(tr.dir) + rand(2.2, 3.9) * tr.scale).addScaledVector(side, rand(0.3, 1.9) * tr.scale);
          l.rest = 0;
          this.leafMesh.setColorAt(i, new THREE.Color(tr.kind === 'blossom' ? 2.5 : Math.random(), Math.random(), 0));
          if (this.leafMesh.instanceColor) this.leafMesh.instanceColor.needsUpdate = true;
        }
        s.setScalar(0);
        m.compose(l.pos, q.identity(), s);
        this.leafMesh.setMatrixAt(i, m);
        return;
      }
      const up = l.pos.clone().normalize();
      const floor = world.terrain.radius([up.x, up.y, up.z]) + 0.09;
      let size = 1;
      if (l.pos.length() > floor) {
        const drift = new THREE.Vector3(Math.sin(l.life * 1.4 + l.phase), Math.sin(l.life * 1.1 + l.phase * 2), Math.cos(l.life * 1.3 + l.phase));
        drift.addScaledVector(up, -drift.dot(up));
        l.pos.addScaledVector(drift, step * 0.32).addScaledVector(up, -step * (0.2 + 0.1 * Math.sin(l.life * 2.8 + l.phase)));
        l.spin += step * (1.2 + Math.sin(l.phase));
      } else {
        l.rest += step;
        size = Math.max(0, 1 - Math.max(0, l.rest - 4) / 2);
        if (size <= 0) { l.tree = -1; l.life = -rand(1, 9); }
      }
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      const air = l.rest > 0 ? 0 : 1;
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(l.life * 2.3 + l.phase) * 0.9 * air, l.spin, Math.cos(l.life * 1.9) * 0.7 * air)));
      s.setScalar(0.85 * size);
      m.compose(l.pos, q, s);
      this.leafMesh.setMatrixAt(i, m);
    });
    this.leafMesh.instanceMatrix.needsUpdate = true;
  }
}

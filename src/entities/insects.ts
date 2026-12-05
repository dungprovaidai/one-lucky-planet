// Little lives with simple, believable habits. Homes come from the world seed;
// moment-to-moment behaviour is free to differ from visit to visit.
import * as THREE from 'three';
import {
  beeBodyGeometry, butterflyBodyGeometry, butterflyWingGeometry, dragonflyBodyGeometry, insectWingGeometry, ladybugGeometry,
} from '../assets/insectGeometry';
import { fallenLeafGeometry } from '../assets/plantGeometry';
import { windAt } from '../core/wind';
import { Rng, hashInts } from '../core/rng';
import { insectBodyMaterial, wingMaterial } from '../render/insectMaterial';
import { solidPickMaterial } from '../render/rockMaterial';
import { CHUNK_COUNT, cloverKey, STRIDE } from '../world/clovers';
import type { World } from '../world/world';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const Y = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
const basis = new THREE.Matrix4();

/** Orient an object that faces +Z: stand on `up`, look along `forward`. */
function orient(obj: THREE.Object3D, up: THREE.Vector3, forward: THREE.Vector3, lerp = 1) {
  const f = forward.clone().addScaledVector(up, -forward.dot(up));
  if (f.lengthSq() < 1e-8) return;
  f.normalize();
  const r = new THREE.Vector3().crossVectors(up, f);
  basis.makeBasis(r, up, f);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  obj.quaternion.slerp(q, lerp);
}

function tangentRandom(up: THREE.Vector3, radius: number): THREE.Vector3 {
  const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1));
  v.addScaledVector(up, -v.dot(up)).normalize();
  return v.multiplyScalar(Math.sqrt(Math.random()) * radius);
}

interface Flyer {
  kind: 'butterfly' | 'bee' | 'dragonfly';
  obj: THREE.Group;
  wings: THREE.Object3D[];
  home: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target: THREE.Vector3;
  from: THREE.Vector3;
  state: 'fly' | 'rest' | 'dart' | 'hover';
  timer: number;
  dur: number;
  phase: number;
  onFlower: boolean;
  heading: THREE.Vector3;
}

interface Ladybug {
  obj: THREE.Group;
  key: number;
  root: THREE.Vector3; // clover root
  head: number; // clover head height
  offset: THREE.Vector3; // on-leaf offset
  goal: THREE.Vector3;
  timer: number;
  flying: number; // >0 while hopping
  fromPos: THREE.Vector3;
  heading: THREE.Vector3;
  phase: number;
}

export class Insects {
  readonly group = new THREE.Group();
  readonly casters: THREE.Mesh[] = [];
  private world: World | null = null;
  private flyers: Flyer[] = [];
  private bugs: Ladybug[] = [];
  private flowers: THREE.Vector3[] = [];
  private blossomTops: { pos: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  private glow = { value: 0 };
  private time = 0;
  private geo = {
    bug: ladybugGeometry(), bee: beeBodyGeometry(), beeWing: insectWingGeometry(0.026, 0.012),
    fly: butterflyBodyGeometry(), flyWing: butterflyWingGeometry(), dragon: dragonflyBodyGeometry(),
    dragonWing: insectWingGeometry(0.062, 0.0135), leaf: fallenLeafGeometry(),
  };
  private pick = solidPickMaterial();
  /** Positions of nearby bees and dragonflies, for spatial sound. */
  readonly buzzers: { pos: THREE.Vector3; kind: 'bee' | 'dragonfly'; speed: number }[] = [];

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D) {
    const m = new THREE.Mesh(geo, mat);
    m.userData.pickMaterial = this.pick;
    parent.add(m);
    return m;
  }

  setWorld(world: World) {
    this.world = world;
    this.group.clear();
    this.flyers = [];
    this.bugs = [];
    const t = world.theme;
    this.glow.value = t.moon ? 0.5 : t.id === 'twilight-meadow' ? 0.22 : 0;
    const rng = new Rng(hashInts(world.hash, 61));
    this.flowers = world.layout.flowers.map((f) => {
      const h = f.kind === 'puff' ? 0.25 : f.kind === 'daisy' ? 0.185 : f.kind === 'buttercup' ? 0.17 : 0.135;
      return new THREE.Vector3(...world.terrain.point(f.dir, h * f.scale));
    });
    this.blossomTops = [];

    const glowWarm = new THREE.Color(t.moon ? '#9ccfff' : '#ffd890');
    const body = insectBodyMaterial(this.glow, glowWarm);
    const wingColours: [string, string][] = [['#ffe58a', '#8a5a58'], ['#fff6ea', '#9a7898'], ['#ffc29a', '#8a4e60'], ['#c4dcff', '#5c5c9c']];
    const flyMats = wingColours.map(([a, b]) => wingMaterial(a, b, 1, true, this.glow, glowWarm));
    const clearWing = wingMaterial('#eef6ff', '#a9bfe6', 0.5, false, this.glow, glowWarm);
    const dragonWing = wingMaterial('#f4fbff', '#8fc4e0', 0.68, false, this.glow, glowWarm);

    const homeFlower = (i: number): THREE.Vector3 => {
      // The first few live near the starting meadow so that there is life at once.
      if (i < 3) {
        const spawn = new THREE.Vector3(...world.terrain.point(world.layout.spawn, 0.25));
        const ahead = new THREE.Vector3(...world.layout.spawnForward);
        let best = this.flowers[0];
        const want = 1.7 + i * 0.9;
        let score = Infinity;
        for (const f of this.flowers) {
          const behind = f.clone().sub(spawn).normalize().dot(ahead) < 0.7 ? 5 : 0;
          const s = Math.abs(f.distanceTo(spawn) - want) + rng.next() * 0.2 + behind;
          if (s < score) { score = s; best = f; }
        }
        return best.clone();
      }
      return this.flowers[rng.int(this.flowers.length)].clone();
    };

    const addFlyer = (kind: Flyer['kind'], i: number) => {
      const obj = new THREE.Group();
      const wings: THREE.Object3D[] = [];
      const home = homeFlower(i);
      if (kind === 'butterfly') {
        this.mesh(this.geo.fly, body, obj);
        const mat = flyMats[i % flyMats.length];
        for (const s of [1, -1]) {
          const pivot = new THREE.Group();
          const w = this.mesh(this.geo.flyWing, mat, pivot);
          w.scale.x = s;
          obj.add(pivot);
          wings.push(pivot);
        }
        obj.scale.setScalar(rng.range(1.35, 1.75));
      } else if (kind === 'bee') {
        this.mesh(this.geo.bee, body, obj);
        for (const s of [1, -1]) {
          const pivot = new THREE.Group();
          pivot.position.set(s * 0.004, 0.012, 0.006);
          const w = this.mesh(this.geo.beeWing, clearWing, pivot);
          w.scale.x = s;
          w.rotation.y = s * 0.4;
          obj.add(pivot);
          wings.push(pivot);
        }
        obj.scale.setScalar(0.95);
      } else {
        this.mesh(this.geo.dragon, body, obj);
        for (const [z, s] of [[0.012, 1], [0.012, -1], [-0.002, 1], [-0.002, -1]]) {
          const pivot = new THREE.Group();
          pivot.position.set(s * 0.004, 0.008, z);
          const w = this.mesh(this.geo.dragonWing, dragonWing, pivot);
          w.scale.x = s;
          w.rotation.y = s * (z > 0 ? -0.12 : 0.22);
          obj.add(pivot);
          wings.push(pivot);
        }
        obj.scale.setScalar(1.15);
      }
      this.group.add(obj);
      const up = home.clone().normalize();
      const pos = home.clone().addScaledVector(up, kind === 'dragonfly' ? 0.5 : 0.12).add(tangentRandom(up, 0.8));
      this.flyers.push({
        kind, obj, wings, home, pos, vel: new THREE.Vector3(), target: home.clone(), from: pos.clone(),
        state: kind === 'dragonfly' ? 'hover' : 'fly', timer: rng.range(0.2, 2), dur: 1, phase: rng.range(0, 6.28), onFlower: true,
        heading: tangentRandom(up, 1),
      });
    };
    const butterflies = t.id === 'after-the-rain' ? 16 : t.moon ? 14 : 26;
    const bees = t.moon ? 8 : 20;
    for (let i = 0; i < butterflies; i++) addFlyer('butterfly', i);
    for (let i = 0; i < bees; i++) addFlyer('bee', i);
    for (let i = 0; i < 8; i++) addFlyer('dragonfly', i);

    // Ladybugs live on clover leaves.
    const spawn = new THREE.Vector3(...world.terrain.point(world.layout.spawn));
    for (let i = 0; i < 40; i++) {
      const obj = new THREE.Group();
      this.mesh(this.geo.bug, body, obj);
      obj.scale.setScalar(rng.range(0.95, 1.25));
      this.group.add(obj);
      const bug: Ladybug = {
        obj, key: 0, root: new THREE.Vector3(), head: 0.09, offset: new THREE.Vector3(), goal: new THREE.Vector3(),
        timer: rng.range(0, 3), flying: 0, fromPos: new THREE.Vector3(), heading: new THREE.Vector3(1, 0, 0), phase: rng.next(),
      };
      let chunk = rng.int(CHUNK_COUNT);
      if (i < 4) {
        const near = spawn.clone().add(tangentRandom(spawn.clone().normalize(), 3.5));
        this.settleNear(bug, near, 0.6);
      } else {
        for (let k = 0; k < 20 && world.clovers.chunk(chunk).count === 0; k++) chunk = rng.int(CHUNK_COUNT);
        const data = world.clovers.chunk(chunk);
        this.settle(bug, chunk, rng.int(Math.max(1, data.count)));
      }
      this.bugs.push(bug);
    }
  }

  private settle(bug: Ladybug, chunk: number, index: number) {
    const { data } = this.world!.clovers.chunk(chunk);
    const o = index * STRIDE;
    bug.key = cloverKey(chunk, index);
    bug.root.set(data[o], data[o + 1], data[o + 2]);
    bug.head = 0.095 * data[o + 8] * data[o + 7];
    const up = bug.root.clone().normalize();
    bug.offset.copy(tangentRandom(up, 0.04));
    bug.goal.copy(tangentRandom(up, 0.05));
  }

  private settleNear(bug: Ladybug, point: THREE.Vector3, radius: number): boolean {
    const world = this.world!;
    const dir = point.clone().normalize();
    let best: [number, number] | null = null;
    let score = Infinity;
    for (let c = 0; c < CHUNK_COUNT; c++) {
      const cc = world.clovers.centers(c);
      if (Math.hypot(cc[0] - dir.x, cc[1] - dir.y, cc[2] - dir.z) * 20 > radius + 1.6) continue;
      const { data, count } = world.clovers.chunk(c);
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE;
        if (data[o + 8] < 0.9) continue;
        const d = Math.hypot(data[o] - point.x, data[o + 1] - point.y, data[o + 2] - point.z);
        if (d > radius) continue;
        const s = d + Math.random() * radius * 0.5;
        if (s < score) { score = s; best = [c, i]; }
      }
    }
    if (best) this.settle(bug, best[0], best[1]);
    return !!best;
  }

  /** Positions of one of each creature, nearest first (used by tests and art review). */
  sample(kind: 'butterfly' | 'bee' | 'dragonfly' | 'ladybug', eye: THREE.Vector3): THREE.Object3D | null {
    const list = kind === 'ladybug' ? this.bugs.map((b) => b.obj) : this.flyers.filter((f) => f.kind === kind).map((f) => f.obj);
    return list.sort((a, b) => a.position.distanceTo(eye) - b.position.distanceTo(eye))[0] ?? null;
  }

  /** Make sure there is a ladybug somewhere in the patch being studied. */
  visit(point: THREE.Vector3, eye: THREE.Vector3) {
    if (this.bugs.some((b) => b.root.distanceTo(point) < 0.35)) return;
    let furthest = this.bugs[0];
    for (const b of this.bugs) if (b.root.distanceTo(eye) > furthest.root.distanceTo(eye)) furthest = b;
    if (!furthest) return;
    const near = point.clone().add(tangentRandom(point.clone().normalize(), 0.22));
    this.settleNear(furthest, near, 0.25);
  }

  private groundHeight(p: THREE.Vector3) {
    const d = p.clone().normalize();
    return this.world!.terrain.radius([d.x, d.y, d.z]);
  }

  private nextFlower(f: Flyer): THREE.Vector3 {
    let best = f.home;
    let tries = 0;
    for (let i = 0; i < 60 && tries < 6; i++) {
      const c = this.flowers[Math.floor(Math.random() * this.flowers.length)];
      const d = c.distanceTo(f.pos);
      if (d < 3.2 && d > 0.25) {
        tries++;
        best = c;
        if (Math.random() < 0.4) break;
      }
    }
    return best.clone();
  }

  update(dt: number, eye: THREE.Vector3, calm: number) {
    if (!this.world) return;
    this.time += dt;
    const t = this.time;
    const speedScale = 1 - calm * 0.65;
    const step = Math.min(dt, 0.05) * speedScale;
    this.buzzers.length = 0;

    for (const f of this.flyers) {
      const visible = f.pos.distanceTo(eye) < 18;
      f.obj.visible = visible;
      if (!visible) continue;
      const up = f.pos.clone().normalize();
      f.timer -= step;
      if (f.kind === 'dragonfly') this.dragonfly(f, step, t, up, eye);
      else if (f.state === 'rest') {
        const bee = f.kind === 'bee';
        if (bee) {
          f.pos.copy(f.target).addScaledVector(up, 0.008);
          f.pos.add(tmp.set(Math.sin(t * 1.3 + f.phase), 0, Math.cos(t * 1.7 + f.phase)).multiplyScalar(0.006));
          f.wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * (0.3 + Math.sin(t * 9 + f.phase) * 0.05)));
        } else {
          f.pos.copy(f.target);
          // Slow, contented opening and closing.
          const open = 0.25 + 0.95 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.4 + f.phase), 2);
          f.wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * open));
        }
        if (f.timer <= 0 || (!bee && f.pos.distanceTo(eye) < 0.75)) {
          f.state = 'fly';
          f.onFlower = Math.random() < (bee ? 0.9 : 0.65);
          if (f.onFlower) f.target = this.nextFlower(f);
          else f.target = f.home.clone().add(tangentRandom(up, 1.8)).addScaledVector(up, rand(0.1, 0.55));
          f.vel.copy(up).multiplyScalar(0.25);
          f.timer = 7;
        }
      } else {
        const bee = f.kind === 'bee';
        const to = f.target.clone().sub(f.pos);
        const dist = to.length();
        const speed = (bee ? 0.55 : 0.42) * Math.min(1, 0.25 + dist * 1.6);
        const desired = to.normalize().multiplyScalar(speed);
        // Wandering: layered noise keeps paths from ever repeating.
        const n = tmp.set(
          Math.sin(t * 2.3 + f.phase) + Math.sin(t * 5.1 + f.phase * 3),
          Math.sin(t * 3.1 + f.phase * 2) + Math.sin(t * 4.3 + f.phase),
          Math.sin(t * 2.7 + f.phase * 5) + Math.sin(t * 6.2 + f.phase * 2),
        ).multiplyScalar((bee ? 0.14 : 0.2) * Math.min(1, dist * 2));
        desired.add(n);
        const away = f.pos.clone().sub(eye);
        if (away.length() < 0.7) desired.addScaledVector(away.normalize(), 0.7);
        f.vel.lerp(desired, 1 - Math.exp(-step * (bee ? 4 : 2.6)));
        f.pos.addScaledVector(f.vel, step);
        if (!bee) f.pos.addScaledVector(up, Math.cos(t * 11 + f.phase) * 0.12 * step);
        const floor = this.groundHeight(f.pos) + 0.16;
        if (f.pos.length() < floor && dist > 0.15) f.pos.setLength(floor);
        if (dist < 0.035 || (f.timer <= 0 && dist < 0.4)) {
          if (f.onFlower) {
            f.state = 'rest';
            f.timer = bee ? rand(1.5, 5) : rand(3, 11);
          } else {
            f.onFlower = true;
            f.target = this.nextFlower(f);
            f.timer = 7;
          }
        } else if (f.timer <= -4) {
          f.target = this.nextFlower(f);
          f.timer = 7;
        }
        if (bee) f.wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * (0.25 + Math.sin(t * 77 + i) * 0.7)));
        else {
          const glide = Math.sin(t * 0.9 + f.phase * 2) > 0.72;
          const flap = glide ? 0.35 : Math.sin(t * (13 + (f.phase % 2) * 2) + f.phase) * 0.95 + 0.28;
          f.wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * flap));
        }
        if (f.vel.lengthSq() > 0.002) f.heading.lerp(f.vel, 1 - Math.exp(-step * 6));
      }
      f.obj.position.copy(f.pos);
      orient(f.obj, up, f.heading, 1 - Math.exp(-dt * 10));
      if (f.kind !== 'butterfly' && f.pos.distanceTo(eye) < 4) {
        this.buzzers.push({ pos: f.pos, kind: f.kind, speed: f.state === 'rest' ? 0 : 1 });
      }
    }
    this.updateBugs(dt, eye, speedScale);
  }

  private dragonfly(f: Flyer, step: number, t: number, up: THREE.Vector3, eye: THREE.Vector3) {
    if (f.state === 'hover') {
      f.pos.addScaledVector(up, Math.sin(t * 5 + f.phase) * 0.012 * step);
      if (f.timer <= 0 || f.pos.distanceTo(eye) < 0.8) {
        f.state = 'dart';
        f.from.copy(f.pos);
        const to = f.home.clone().add(tangentRandom(up, 3.2));
        if (to.distanceTo(eye) < 1) to.add(to.clone().sub(eye).setLength(1.4));
        to.setLength(this.groundHeight(to) + rand(0.35, 1.05));
        f.target.copy(to);
        f.dur = 0.35 + f.from.distanceTo(to) * 0.22;
        f.timer = f.dur;
        f.heading.copy(to).sub(f.from);
      }
    } else {
      const k = 1 - Math.max(0, f.timer) / f.dur;
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      f.pos.lerpVectors(f.from, f.target, e);
      if (f.timer <= 0) {
        f.state = 'hover';
        f.timer = rand(0.6, 2.8);
        if (Math.random() < 0.3) f.heading.copy(tangentRandom(up, 1));
      }
    }
    f.wings.forEach((w, i) => (w.rotation.z = (i % 2 ? -1 : 1) * (Math.sin(t * 58 + (i > 1 ? 1.6 : 0)) * 0.4)));
  }

  private updateBugs(dt: number, eye: THREE.Vector3, speedScale: number) {
    const wind = new THREE.Vector3();
    for (const b of this.bugs) {
      const visible = b.root.distanceTo(eye) < 8;
      b.obj.visible = visible;
      if (!visible) continue;
      const up = b.root.clone().normalize();
      const step = Math.min(dt, 0.05) * speedScale;
      b.timer -= step;
      let lift = 0;
      if (b.flying > 0) {
        b.flying = Math.max(0, b.flying - step / 0.9);
        lift = Math.sin(b.flying * Math.PI) * 0.09;
      } else {
        const to = b.goal.clone().sub(b.offset);
        const d = to.length();
        if (d > 0.004) {
          if (b.timer <= 0) {
            const move = to.multiplyScalar(Math.min(1, (0.012 * step) / d));
            b.offset.add(move);
            b.heading.lerp(move.normalize(), 1 - Math.exp(-step * 5)).normalize();
          }
        } else {
          const r = Math.random();
          if (r < 0.72) {
            b.goal.copy(tangentRandom(up, 0.05));
            b.timer = rand(0.4, 3.5);
          } else {
            const from = b.root.clone().addScaledVector(up, b.head).add(b.offset);
            if (this.settleNear(b, b.root.clone().add(tangentRandom(up, 0.3)), 0.22)) {
              b.flying = 1;
              b.fromPos.copy(from);
              b.heading.copy(b.root).sub(from).normalize();
            }
            b.timer = rand(2, 6);
          }
        }
      }
      // Ride the leaf: same wind displacement as the clover shader.
      windAt(b.root, (b.key * 0.61803398875) % 1, wind).multiplyScalar(0.017 * 1.1);
      const upNow = b.root.clone().normalize();
      const radial = b.offset.length();
      const pos = b.root.clone().addScaledVector(upNow, b.head + 0.0045 + radial * 0.2).add(b.offset).add(wind);
      if (b.flying > 0) pos.lerp(b.fromPos, b.flying * b.flying * (3 - 2 * b.flying)).addScaledVector(upNow, lift);
      b.obj.position.copy(pos);
      orient(b.obj, upNow, b.heading, 1 - Math.exp(-dt * 8));
    }
  }
}

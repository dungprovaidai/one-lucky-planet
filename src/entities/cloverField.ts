// Streams the clover carpet around the viewer with three levels of detail.
// Only how plants are drawn depends on quality, never where they are.
import * as THREE from 'three';
import { cloverGeometry } from '../assets/cloverGeometry';
import { cloverDepthMaterial, cloverMaterial, cloverPickMaterial, uViewPos } from '../render/cloverMaterial';
import { U } from '../render/uniforms';
import { CHUNK_COUNT, cloverKey, LUCKY_VARIANT, STRIDE } from '../world/clovers';
import { PLANET_R } from '../world/terrain';
import type { World } from '../world/world';

export interface CloverQuality { near: number; mid: number; far: number; farKeep: number; castShadows: boolean }

const VARIANTS = 4;
const LODS = 3;
// Instance capacity per (variant, level); the four-leaf variant needs only one.
const CAP = [1100, 4400, 11000];

interface Bucket {
  mesh: THREE.Mesh;
  geo: THREE.InstancedBufferGeometry;
  pos: Float32Array;
  quat: Float32Array;
  data: Float32Array;
  attrs: THREE.InstancedBufferAttribute[];
  n: number;
  cap: number;
}

export class CloverField {
  readonly group = new THREE.Group();
  readonly material = cloverMaterial();
  readonly pickMaterial = cloverPickMaterial();
  readonly depthMaterial = cloverDepthMaterial();
  private buckets: Bucket[][] = [];
  private world: World | null = null;
  private lastPos = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private lastFov = 0;
  hidden = new Set<number>();
  quality: CloverQuality = { near: 1.65, mid: 4.4, far: 11, farKeep: 1, castShadows: true };
  visibleCount = 0;

  constructor() {
    for (let v = 0; v < VARIANTS; v++) {
      this.buckets[v] = [];
      for (let l = 0; l < LODS; l++) {
        const base = cloverGeometry(v, l);
        const geo = new THREE.InstancedBufferGeometry();
        geo.index = base.index;
        for (const name of Object.keys(base.attributes)) geo.setAttribute(name, base.attributes[name]);
        const cap = v === LUCKY_VARIANT ? 1 : CAP[l];
        const pos = new Float32Array(cap * 3);
        const quat = new Float32Array(cap * 4);
        const data = new Float32Array(cap * 4);
        const attrs = [
          new THREE.InstancedBufferAttribute(pos, 3),
          new THREE.InstancedBufferAttribute(quat, 4),
          new THREE.InstancedBufferAttribute(data, 4),
        ];
        attrs.forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('iPos', attrs[0]);
        geo.setAttribute('iQuat', attrs[1]);
        geo.setAttribute('iData', attrs[2]);
        geo.instanceCount = 0;
        const mesh = new THREE.Mesh(geo, this.material);
        mesh.frustumCulled = false;
        mesh.renderOrder = l; // nearest first, for early depth rejection
        mesh.userData.pickMaterial = this.pickMaterial;
        if (l < 2) mesh.userData.depthMaterial = this.depthMaterial;
        this.group.add(mesh);
        this.buckets[v][l] = { mesh, geo, pos, quat, data, attrs, n: 0, cap };
      }
    }
  }

  setWorld(world: World) {
    this.world = world;
    this.hidden.clear();
    this.invalidate();
  }

  setQuality(q: CloverQuality) {
    this.quality = q;
    U.uCloverFar.value = q.far;
    for (let v = 0; v < VARIANTS; v++)
      for (let l = 0; l < 2; l++) this.buckets[v][l].mesh.userData.depthMaterial = q.castShadows ? this.depthMaterial : null;
    this.invalidate();
  }

  invalidate() {
    this.lastPos.set(1e9, 0, 0);
  }

  update(camera: THREE.PerspectiveCamera) {
    uViewPos.value.copy(camera.position);
    const dir = camera.getWorldDirection(new THREE.Vector3());
    if (
      camera.position.distanceToSquared(this.lastPos) < 0.28 * 0.28 &&
      dir.dot(this.lastDir) > 0.985 &&
      Math.abs(camera.fov * camera.aspect - this.lastFov) < 1
    )
      return;
    this.lastPos.copy(camera.position);
    this.lastDir.copy(dir);
    this.lastFov = camera.fov * camera.aspect;
    this.rebuild(camera, dir);
  }

  private rebuild(camera: THREE.PerspectiveCamera, view: THREE.Vector3) {
    const world = this.world;
    for (const row of this.buckets) for (const b of row) b.n = 0;
    this.visibleCount = 0;
    if (!world) return;
    const q = this.quality;
    const eye = camera.position;
    const eyeR = eye.length();
    if (eyeR > PLANET_R + 14) {
      this.commit(); // seen from afar the ground shader alone carries the clover
      return;
    }

    // Half-angle of a cone that safely encloses the frustum.
    const halfV = (camera.fov * Math.PI) / 360;
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    const cone = Math.min(Math.PI, Math.hypot(halfH, halfV) + 0.3);

    const chunks: { c: number; d: number }[] = [];
    const to = new THREE.Vector3();
    for (let c = 0; c < CHUNK_COUNT; c++) {
      const cc = world.clovers.centers(c);
      to.set(cc[0] * PLANET_R, cc[1] * PLANET_R, cc[2] * PLANET_R).sub(eye);
      const d = to.length();
      if (d > q.far + 2.2) continue;
      if (d > 2.8) {
        const ang = Math.acos(Math.max(-1, Math.min(1, to.dot(view) / d)));
        if (ang - Math.atan(1.8 / d) > cone) continue;
      }
      chunks.push({ c, d });
    }
    chunks.sort((a, b) => a.d - b.d);

    const nearSq = q.near * q.near, midSq = q.mid * q.mid, farSq = q.far * q.far;
    for (const { c } of chunks) {
      const { data, count } = world.clovers.chunk(c);
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE;
        const x = data[o], y = data[o + 1], z = data[o + 2];
        const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
        let d2 = dx * dx + dy * dy + dz * dz;
        // Dither the level boundaries so that they never read as rings.
        const jitter = ((i * 2654435761) >>> 24) / 255;
        d2 *= 0.86 + jitter * 0.28;
        if (d2 > farSq) continue;
        const variant = data[o + 10];
        const key = cloverKey(c, i);
        if (this.hidden.has(key)) continue;
        const lod = d2 < nearSq ? 0 : d2 < midSq ? 1 : 2;
        if (lod === 2 && jitter > q.farKeep && variant !== LUCKY_VARIANT) continue;
        let b = this.buckets[variant][lod];
        if (b.n >= b.cap) {
          if (lod === 2 || variant === LUCKY_VARIANT) continue;
          b = this.buckets[variant][lod + 1];
          if (b.n >= b.cap) continue;
        }
        const n = b.n++;
        b.pos[n * 3] = x;
        b.pos[n * 3 + 1] = y;
        b.pos[n * 3 + 2] = z;
        b.quat[n * 4] = data[o + 3];
        b.quat[n * 4 + 1] = data[o + 4];
        b.quat[n * 4 + 2] = data[o + 5];
        b.quat[n * 4 + 3] = data[o + 6];
        b.data[n * 4] = data[o + 7];
        b.data[n * 4 + 1] = data[o + 8];
        b.data[n * 4 + 2] = data[o + 9];
        b.data[n * 4 + 3] = key;
        this.visibleCount++;
      }
    }
    this.commit();
  }

  private commit() {
    for (const row of this.buckets)
      for (const b of row) {
        b.geo.instanceCount = b.n;
        b.mesh.visible = b.n > 0;
        const sizes = [3, 4, 4];
        b.attrs.forEach((a, i) => {
          a.clearUpdateRanges();
          a.addUpdateRange(0, Math.max(1, b.n) * sizes[i]);
          a.needsUpdate = true;
        });
      }
  }

  /** Every drawn clover within `radius` of a point: key and head position. */
  near(point: THREE.Vector3, radius: number): { key: number; pos: THREE.Vector3; up: THREE.Vector3; head: number; variant: number; scale: number }[] {
    const out: ReturnType<CloverField['near']> = [];
    const world = this.world;
    if (!world) return out;
    const dir = point.clone().normalize();
    for (let c = 0; c < CHUNK_COUNT; c++) {
      const cc = world.clovers.centers(c);
      const dx = cc[0] - dir.x, dy = cc[1] - dir.y, dz = cc[2] - dir.z;
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) * PLANET_R > radius + 2.2) continue;
      const { data, count } = world.clovers.chunk(c);
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE;
        const p = new THREE.Vector3(data[o], data[o + 1], data[o + 2]);
        if (p.distanceTo(point) > radius) continue;
        const up = p.clone().normalize();
        out.push({ key: cloverKey(c, i), pos: p, up, head: 0.095 * data[o + 8] * data[o + 7], variant: data[o + 10], scale: data[o + 7] });
      }
    }
    return out;
  }
}

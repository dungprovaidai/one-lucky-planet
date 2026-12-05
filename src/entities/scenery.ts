// Everything that grows or sits on the planet apart from the clover itself.
import * as THREE from 'three';
import {
  buttercupGeometry, clumpGeometry, daisyGeometry, dotFlowerGeometry, fallenLeafGeometry, fernGeometry, puffGeometry, tuftGeometry, violetGeometry, SLOT } from '../assets/plantGeometry';
import { rockGeometry } from '../assets/rockGeometry';
import { treeGeometry } from '../assets/treeGeometry';
import { plantDepthMaterial, plantMaterial, plantPickMaterial, uPalette } from '../render/plantMaterial';
import { rockMaterial, solidDepthMaterial, solidPickMaterial } from '../render/rockMaterial';
import { canopyDepthMaterial, canopyMaterial, canopyPickMaterial, trunkMaterial } from '../render/treeMaterials';
import type { V3 } from '../core/vec';
import { chunkCenter, chunkOfDir, FACE_N } from '../world/clovers';
import { Rng } from '../core/rng';
import { randomDir } from '../core/vec';
import type { Plant, TreeKind } from '../world/layout';
import { PLANET_R } from '../world/terrain';
import type { Theme } from '../world/themes';
import type { World } from '../world/world';
import { buildGround, uRockColours } from './ground';

const uTrunk = { uTrunkA: { value: new THREE.Color() }, uTrunkB: { value: new THREE.Color() }, ...uRockColours };
const foliage = () => ({ uFoliageA: { value: new THREE.Color() }, uFoliageB: { value: new THREE.Color() }, uFoliageDeep: { value: new THREE.Color() } });
const uLeafFoliage = foliage();
const uBlossomFoliage = foliage();

export function applySceneryTheme(t: Theme) {
  uRockColours.uRockA.value.set(t.rock.a);
  uRockColours.uRockB.value.set(t.rock.b);
  uRockColours.uMoss.value.set(t.rock.moss);
  uRockColours.uMossLight.value.set(t.rock.mossLight);
  uTrunk.uTrunkA.value.set(t.trunk.a);
  uTrunk.uTrunkB.value.set(t.trunk.b);
  uLeafFoliage.uFoliageA.value.set(t.foliage.a);
  uLeafFoliage.uFoliageB.value.set(t.foliage.b);
  uLeafFoliage.uFoliageDeep.value.set(t.foliage.deep);
  const blossom = new THREE.Color(t.blossom);
  uBlossomFoliage.uFoliageA.value.copy(blossom).lerp(new THREE.Color('#ffffff'), 0.32);
  uBlossomFoliage.uFoliageB.value.copy(blossom);
  uBlossomFoliage.uFoliageDeep.value.copy(blossom).lerp(new THREE.Color(t.shadow), 0.55).multiplyScalar(0.86);

  const night = t.moon;
  const set = (i: number, c: string | THREE.Color) => uPalette.value[i].set(c);
  set(0, t.clover.stem);
  set(1, t.clover.mid);
  set(2, t.clover.fresh);
  set(3, night ? '#dce0fa' : '#f7efde');
  set(4, new THREE.Color(t.blossom).lerp(new THREE.Color('#fff4e0'), 0.34));
  set(5, night ? '#d8e0a0' : '#ffe168');
  set(6, night ? '#a8a4ff' : '#b79af0');
  set(7, '#f2a444');
  set(8, new THREE.Color(t.clover.deep).lerp(new THREE.Color(t.clover.mid), 0.45));
  set(9, new THREE.Color(t.clover.fresh).lerp(new THREE.Color(t.clover.tip), 0.35));
  set(10, night ? '#8a7ab0' : '#e8a24c');
  set(11, night ? '#a88ac0' : '#f2b680');
}

interface Item { dir: V3; matrix: THREE.Matrix4; color?: THREE.Color }

/** Region index used to batch instances so that whole patches can be culled. */
const regionOf = (dir: V3) => {
  const c = chunkOfDir(dir);
  const face = Math.floor(c / (FACE_N * FACE_N));
  const rest = c % (FACE_N * FACE_N);
  return face * 16 + Math.floor((rest % FACE_N) / 4) + 4 * Math.floor(Math.floor(rest / FACE_N) / 4);
};

export class Scenery {
  readonly group = new THREE.Group();
  readonly casters: THREE.Mesh[] = [];
  /** Small plants are hidden beyond the horizon to save work. */
  private regions: { mesh: THREE.InstancedMesh; centre: THREE.Vector3; reach: number }[] = [];
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materials = {
    plant: plantMaterial(), plantDepth: plantDepthMaterial(), plantPick: plantPickMaterial(),
    rock: rockMaterial(), solidDepth: solidDepthMaterial(), solidPick: solidPickMaterial(),
    trunk: trunkMaterial(uTrunk), leaves: canopyMaterial(uLeafFoliage), blossom: canopyMaterial(uBlossomFoliage),
    canopyDepth: canopyDepthMaterial(), canopyPick: canopyPickMaterial(),
  };
  detailDistance = 7;
  /** Extra tufts and blooms drawn only when the planet is seen from afar. */
  private afar = new THREE.Group();
  private puffs: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; centre: THREE.Vector3 }[] = [];

  private geo(key: string, make: () => THREE.BufferGeometry) {
    let g = this.geometries.get(key);
    if (!g) this.geometries.set(key, (g = make()));
    return g;
  }

  private instanced(geometry: THREE.BufferGeometry, material: THREE.Material, items: Item[], pick: THREE.Material, depth: THREE.Material | null) {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.matrix);
      if (it.color) mesh.setColorAt(i, it.color);
    });
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.6;
    mesh.userData.pickMaterial = pick;
    if (depth) {
      mesh.userData.depthMaterial = depth;
      this.casters.push(mesh);
    }
    mesh.renderOrder = 3;
    this.group.add(mesh);
    return mesh;
  }

  private matrix(world: World, dir: V3, scale: THREE.Vector3, yaw: number, sink = 0, lean = 1): THREE.Matrix4 {
    const p = world.terrain.point(dir, -sink);
    const up = new THREE.Vector3(...dir);
    const n = new THREE.Vector3(...world.terrain.normal(dir, 0.4)).lerp(up, 1 - lean).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    return new THREE.Matrix4().compose(new THREE.Vector3(...p), q, scale);
  }

  clear() {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      if (child instanceof THREE.InstancedMesh) child.dispose();
      else if (child instanceof THREE.Group)
        child.traverse((o) => {
          if (o instanceof THREE.InstancedMesh) o.dispose();
          else if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
    }
    this.casters.length = 0;
    this.afar = new THREE.Group();
    this.regions = [];
    this.puffs = [];
  }

  build(world: World, viewPos: { value: THREE.Vector3 }) {
    this.clear();
    applySceneryTheme(world.theme);
    const m = this.materials;
    const { layout } = world;
    const one = new THREE.Vector3();

    const ground = buildGround(world, viewPos);
    ground.children.forEach((c) => (c.userData.pickMaterial = m.solidPick));
    this.group.add(ground);

    // Rocks.
    for (let v = 0; v < 5; v++) {
      for (const big of [true, false]) {
        const items = layout.rocks
          .filter((r) => r.variant === v && r.size > 0.3 === big)
          .map((r) => ({ dir: r.dir, matrix: this.matrix(world, r.dir, one.clone().set(r.size, r.size * r.squash, r.size), r.yaw, -r.size * r.squash * 0.14, 0.7) }));
        if (items.length) this.instanced(this.geo(`rock${v}${big}`, () => rockGeometry(v, big ? 4 : 2)), m.rock, items, m.solidPick, m.solidDepth);
      }
    }

    // Trees.
    for (const kind of ['oak', 'blossom', 'bush'] as TreeKind[]) {
      for (let v = 0; v < 4; v++) {
        const trees = layout.trees.filter((t) => t.kind === kind && t.variant === v);
        if (!trees.length) continue;
        const key = `tree-${kind}-${v}`;
        let g = this.geometries.get(`${key}-t`);
        if (!g) {
          const built = treeGeometry(kind, v);
          this.geometries.set(`${key}-t`, (g = built.trunk));
          this.geometries.set(`${key}-c`, built.canopy);
        }
        const items = trees.map((t) => ({ dir: t.dir, matrix: this.matrix(world, t.dir, one.clone().setScalar(t.scale), t.yaw, 0.04, 0.25) }));
        this.instanced(g, m.trunk, items, m.solidPick, m.solidDepth);
        const canopy = this.instanced(this.geometries.get(`${key}-c`)!, kind === 'blossom' ? m.blossom : m.leaves, items, m.canopyPick, m.canopyDepth);
        canopy.renderOrder = 4;
      }
    }

    // Small plants, batched by region.
    const place = (list: Plant[], key: (p: Plant, i: number) => string, geometry: (k: string) => THREE.BufferGeometry, shadows: boolean, sink: number, onMesh?: (mesh: THREE.InstancedMesh, k: string, region: number) => void) => {
      const bins = new Map<string, Item[]>();
      list.forEach((p, i) => {
        const k = `${key(p, i)}|${regionOf(p.dir)}`;
        if (!bins.has(k)) bins.set(k, []);
        bins.get(k)!.push({
          dir: p.dir,
          matrix: this.matrix(world, p.dir, one.clone().setScalar(p.scale), p.yaw, sink, 0.8),
          color: new THREE.Color(p.tint, (p.tint * 7.31) % 1, 0),
        });
      });
      for (const [k, items] of bins) {
        const [kind, region] = k.split('|');
        const mesh = this.instanced(this.geo(kind, () => geometry(kind)), m.plant, items, m.plantPick, shadows ? m.plantDepth : null);
        const centre = items.reduce((s, it) => s.add(new THREE.Vector3(...it.dir)), new THREE.Vector3()).normalize().multiplyScalar(PLANET_R);
        let reach = 0;
        for (const it of items) reach = Math.max(reach, new THREE.Vector3(...it.dir).multiplyScalar(PLANET_R).distanceTo(centre));
        this.regions.push({ mesh, centre, reach });
        onMesh?.(mesh, kind, Number(region));
      }
    };

    const flowerGeo = (k: string) => {
      const v = Number(k.slice(-1));
      if (k.startsWith('daisy')) return daisyGeometry(v);
      if (k.startsWith('buttercup')) return buttercupGeometry(v);
      return violetGeometry(v);
    };
    place(layout.flowers.filter((f) => f.kind !== 'puff'), (p, i) => `${(p as (typeof layout.flowers)[number]).kind}${i % 2}`, flowerGeo, true, 0.006);

    // White clover blossoms get a detailed near version and a light far one.
    const puffList = layout.flowers.filter((f) => f.kind === 'puff');
    const nearBins = new Map<string, THREE.InstancedMesh>();
    place(puffList, (_, i) => `puffN${i % 3}`, (k) => puffGeometry(Number(k.slice(-1)), true), true, 0.006, (mesh, k, region) => nearBins.set(`${k.slice(-1)}-${region}`, mesh));
    place(puffList, (_, i) => `puffF${i % 3}`, (k) => puffGeometry(Number(k.slice(-1)), false), false, 0.006, (mesh, k, region) => {
      const near = nearBins.get(`${k.slice(-1)}-${region}`);
      const entry = this.regions[this.regions.length - 1];
      if (near) this.puffs.push({ near, far: mesh, centre: entry.centre });
    });

    place(layout.ferns, (_, i) => `fern${i % 2}`, (k) => fernGeometry(Number(k.slice(-1))), true, 0.01);
    place(layout.tufts, (_, i) => `tuft${i % 3}`, (k) => tuftGeometry(Number(k.slice(-1))), false, 0.01);
    place(layout.leaves, () => 'leaf0', () => fallenLeafGeometry(), false, -0.022);
    this.buildAfar(world);
    this.buildDistantPlanting(world);
  }

  private buildAfar(world: World) {
    const rng = new Rng(world.hash ^ 0x00afa2);
    const next = () => rng.next();
    const one = new THREE.Vector3();
    const add = (geometry: THREE.BufferGeometry, count: number, scale: () => number, colour: () => THREE.Color) => {
      const mesh = new THREE.InstancedMesh(geometry, this.materials.plant, count);
      for (let i = 0; i < count; i++) {
        const dir = randomDir(next);
        const rocky = new THREE.Vector3(...dir).distanceTo(new THREE.Vector3(...world.layout.stony)) < 0.45 && rng.chance(0.6);
        mesh.setMatrixAt(i, this.matrix(world, dir, one.clone().setScalar(rocky ? 0 : scale()), rng.range(0, 6.28), 0.03));
        mesh.setColorAt(i, colour());
      }
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.afar.add(mesh);
    };
    const patch = () => new THREE.Color(rng.next(), rng.next(), 0);
    add(this.geo('clump0', () => clumpGeometry(0)), 2600, () => rng.range(0.7, 1.5), patch);
    add(this.geo('clump1', () => clumpGeometry(1)), 2600, () => rng.range(0.6, 1.3), patch);
    add(this.geo('dot', () => dotFlowerGeometry()), 900, () => rng.range(0.45, 0.95), patch);
    this.group.add(this.afar);
  }

  /**
   * From far away the real flowers and ferns are a few pixels each, so one light
   * batch per colour stands in for the hundreds of nearby ones.
   */
  private buildDistantPlanting(world: World) {
    const { flowers, ferns } = world.layout;
    const one = new THREE.Vector3();
    const batch = (key: string, make: () => THREE.BufferGeometry, list: Plant[], size: number) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(this.geo(key, make), this.materials.plant, list.length);
      list.forEach((p, i) => {
        mesh.setMatrixAt(i, this.matrix(world, p.dir, one.clone().setScalar(p.scale * size), p.yaw, 0.02, 0.8));
        mesh.setColorAt(i, new THREE.Color(p.tint, (p.tint * 7.31) % 1, 0));
      });
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.afar.add(mesh);
    };
    const of = (kind: string) => flowers.filter((f) => f.kind === kind);
    batch('dot', () => dotFlowerGeometry(), [...of('puff'), ...of('daisy')], 0.6);
    batch('dot-yellow', () => dotFlowerGeometry(SLOT.yellow), of('buttercup'), 0.45);
    batch('dot-violet', () => dotFlowerGeometry(SLOT.violet), of('violet'), 0.45);
    batch('clump0', () => clumpGeometry(0), ferns, 1.1);
  }

  /** Cull plant batches beyond the horizon and swap blossom detail. */
  update(eye: THREE.Vector3) {
    const far = eye.length() > PLANET_R + 14;
    this.afar.visible = far;
    for (const r of this.regions) r.mesh.visible = !far && r.centre.distanceTo(eye) < 13 + r.reach;
    for (const p of this.puffs) {
      const near = !far && p.centre.distanceTo(eye) < this.detailDistance;
      if (p.near.visible) p.near.visible = near;
      if (near) p.far.visible = false;
    }
  }
}

export { chunkCenter };

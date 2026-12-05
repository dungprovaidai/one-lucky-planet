// Kneeling down to a patch: an orbiting close camera inside the same world,
// and a fingertip that parts the leaves.
import * as THREE from 'three';
import { U } from '../render/uniforms';
import type { World } from '../world/world';

const SLOTS = 8;

export class Inspector {
  readonly target = new THREE.Vector3(); // point studied, at clover height
  private anchor = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private heading = new THREE.Vector3(0, 0, -1);
  yaw = 0;
  elevation = 0.95;
  distance = 0.55;
  private smooth = { yaw: 0, elevation: 0.95, distance: 0.55, target: new THREE.Vector3() };
  private world!: World;
  private slot = 0;
  private strength = new Array<number>(SLOTS).fill(0);
  private held = -1;

  setWorld(world: World) {
    this.world = world;
    this.releaseAll();
  }

  private surface(p: THREE.Vector3, lift: number) {
    const d = p.clone().normalize();
    return d.multiplyScalar(this.world.terrain.radius([d.x, d.y, d.z]) + lift);
  }

  /** Where a view ray meets the top of the clover carpet, if it is within reach. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, reach = 3): THREE.Vector3 | null {
    const p = new THREE.Vector3();
    let prev = 0;
    for (let t = 0.1; t <= reach; t += 0.05) {
      p.copy(origin).addScaledVector(dir, t);
      const d = p.clone().normalize();
      if (p.length() <= this.world.terrain.radius([d.x, d.y, d.z]) + 0.09) {
        let lo = prev, hi = t;
        for (let i = 0; i < 6; i++) {
          const m = (lo + hi) / 2;
          p.copy(origin).addScaledVector(dir, m);
          const n = p.clone().normalize();
          if (p.length() <= this.world.terrain.radius([n.x, n.y, n.z]) + 0.09) hi = m;
          else lo = m;
        }
        return p.copy(origin).addScaledVector(dir, hi).clone();
      }
      prev = t;
    }
    return null;
  }

  enter(point: THREE.Vector3, forward: THREE.Vector3) {
    this.anchor.copy(this.surface(point, 0.08));
    this.target.copy(this.anchor);
    this.up.copy(this.anchor).normalize();
    this.heading.copy(forward).addScaledVector(this.up, -forward.dot(this.up)).normalize();
    this.yaw = this.smooth.yaw = 0;
    this.elevation = this.smooth.elevation = 1.0;
    this.distance = this.smooth.distance = 0.56;
    this.smooth.target.copy(this.target);
  }

  orbit(dYaw: number, dElevation: number) {
    this.yaw -= dYaw;
    this.elevation = THREE.MathUtils.clamp(this.elevation + dElevation, 0.38, 1.5);
  }

  zoom(delta: number) {
    this.distance = THREE.MathUtils.clamp(this.distance * (1 + delta * 0.14), 0.22, 1.05);
  }

  private viewForward() {
    return this.heading.clone().applyAxisAngle(this.up, this.yaw);
  }

  pan(x: number, y: number) {
    const fwd = this.viewForward();
    const right = new THREE.Vector3().crossVectors(fwd, this.up);
    const next = this.target.clone().addScaledVector(right, x).addScaledVector(fwd, y);
    const off = next.sub(this.anchor);
    if (off.length() > 0.75) off.setLength(0.75);
    this.target.copy(this.surface(this.anchor.clone().add(off), 0.08));
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 11);
    this.smooth.yaw += (this.yaw - this.smooth.yaw) * k;
    this.smooth.elevation += (this.elevation - this.smooth.elevation) * k;
    this.smooth.distance += (this.distance - this.smooth.distance) * k;
    this.smooth.target.lerp(this.target, k);
  }

  /** Camera pose for the current orbit. */
  pose(position: THREE.Vector3, quaternion: THREE.Quaternion) {
    const s = this.smooth;
    const fwd = this.heading.clone().applyAxisAngle(this.up, s.yaw);
    position.copy(s.target)
      .addScaledVector(this.up, Math.sin(s.elevation) * s.distance)
      .addScaledVector(fwd, -Math.cos(s.elevation) * s.distance);
    // Never dip into the ground on sloping land.
    const floor = this.surface(position, 0.17);
    if (position.length() < floor.length()) position.setLength(floor.length());
    const look = s.target.clone().sub(position).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, this.up).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, look).normalize();
    quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, camUp, look.clone().negate()));
  }

  // ---------- parting the leaves ----------

  private pointOnCarpet(camera: THREE.PerspectiveCamera, ndcX: number, ndcY: number): THREE.Vector3 | null {
    const ray = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
    return this.raycast(camera.position, ray, 2.4);
  }

  part(camera: THREE.PerspectiveCamera, ndcX: number, ndcY: number) {
    const p = this.pointOnCarpet(camera, ndcX, ndcY);
    if (!p) return false;
    const current = this.held >= 0 ? U.uPush.value[this.held] : null;
    if (!current || Math.hypot(current.x - p.x, current.y - p.y, current.z - p.z) > 0.055) {
      this.slot = (this.slot + 1) % SLOTS;
      this.held = this.slot;
      U.uPush.value[this.slot].set(p.x, p.y, p.z, 0);
      this.strength[this.slot] = 0.05;
    }
    return true;
  }

  letGo() {
    this.held = -1;
  }

  releaseAll() {
    this.held = -1;
    this.strength.fill(0);
    for (const v of U.uPush.value) v.set(0, 1000, 0, 0);
  }

  /** Parted leaves ease open, then drift slowly back. */
  updatePush(dt: number) {
    for (let i = 0; i < SLOTS; i++) {
      const v = U.uPush.value[i];
      if (this.strength[i] <= 0) continue;
      if (i === this.held) this.strength[i] = 1;
      else this.strength[i] *= Math.exp(-dt * 0.42);
      v.w += (this.strength[i] - v.w) * (1 - Math.exp(-dt * 10));
      if (this.strength[i] < 0.02) {
        this.strength[i] = 0;
        v.w = 0;
      }
    }
  }
}

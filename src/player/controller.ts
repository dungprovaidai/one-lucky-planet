// First-person walking on a small sphere: local gravity, parallel-transported
// heading, gentle acceleration and sliding collision with trunks and boulders.
import * as THREE from 'three';
import type { World } from '../world/world';

export const EYE_STAND = 0.95;
export const EYE_CROUCH = 0.46;
const BODY = 0.2;

export interface MoveIntent { x: number; y: number; fast: boolean; crouch: boolean }

export class Player {
  readonly up = new THREE.Vector3(0, 1, 0);
  readonly forward = new THREE.Vector3(0, 0, -1);
  pitch = -0.2;
  private velocity = new THREE.Vector3();
  private ground = 20;
  eye = EYE_STAND;
  private stride = 0;
  private bobAmount = 0;
  private lookX = 0;
  private lookY = 0;
  private obstacles: { dir: THREE.Vector3; radius: number }[] = [];
  private world!: World;
  speedScale = 1;
  headBob = true;
  onStep: ((speed: number) => void) | null = null;

  setWorld(world: World) {
    this.world = world;
    this.obstacles = [];
    for (const t of world.layout.trees) this.obstacles.push({ dir: new THREE.Vector3(...t.dir), radius: t.trunk * 1.2 });
    for (const r of world.layout.rocks) if (r.solid) this.obstacles.push({ dir: new THREE.Vector3(...r.dir), radius: r.size * 0.95 });
    this.place(new THREE.Vector3(...world.layout.spawn), new THREE.Vector3(...world.layout.spawnForward), -0.12);
  }

  place(up: THREE.Vector3, forward: THREE.Vector3, pitch = -0.12) {
    this.up.copy(up).normalize();
    this.forward.copy(forward).addScaledVector(this.up, -forward.dot(this.up)).normalize();
    this.pitch = pitch;
    this.velocity.set(0, 0, 0);
    this.lookX = this.lookY = 0;
    this.eye = EYE_STAND;
    this.collide();
    this.ground = this.radiusAt(this.up);
  }

  private radiusAt(d: THREE.Vector3) {
    return this.world.terrain.radius([d.x, d.y, d.z]);
  }

  /** Queue a look movement in radians. */
  look(dx: number, dy: number) {
    this.lookX += dx;
    this.lookY += dy;
  }

  get speed() {
    return this.velocity.length();
  }

  private rotateFrame(axis: THREE.Vector3, angle: number) {
    this.up.applyAxisAngle(axis, angle).normalize();
    this.forward.applyAxisAngle(axis, angle);
    this.velocity.applyAxisAngle(axis, angle);
    this.forward.addScaledVector(this.up, -this.forward.dot(this.up)).normalize();
  }

  private collide() {
    const R = this.ground || 20;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const o of this.obstacles) {
        const min = o.radius + BODY;
        if (this.up.distanceToSquared(o.dir) * R * R > (min + 0.3) ** 2) continue;
        const dist = this.up.angleTo(o.dir) * R;
        if (dist >= min) continue;
        const axis = new THREE.Vector3().crossVectors(o.dir, this.up);
        if (axis.lengthSq() < 1e-10) axis.crossVectors(this.forward, this.up);
        axis.normalize();
        this.rotateFrame(axis, (min - dist) / R);
        // Keep only the sideways part of the velocity so that we slide along.
        const away = this.up.clone().sub(o.dir);
        away.addScaledVector(this.up, -away.dot(this.up)).normalize();
        const into = this.velocity.dot(away);
        if (into < 0) this.velocity.addScaledVector(away, -into);
        moved = true;
      }
      if (!moved) break;
    }
  }

  update(dt: number, move: MoveIntent) {
    dt = Math.min(dt, 0.1);
    // Smooth look: apply most of the queued rotation each frame.
    const k = 1 - Math.exp(-dt * 32);
    const yaw = this.lookX * k, pitch = this.lookY * k;
    this.lookX -= yaw;
    this.lookY -= pitch;
    this.forward.applyAxisAngle(this.up, -yaw);
    this.pitch = THREE.MathUtils.clamp(this.pitch - pitch, -1.42, 1.3);

    const right = new THREE.Vector3().crossVectors(this.forward, this.up);
    const wish = new THREE.Vector3().addScaledVector(this.forward, move.y).addScaledVector(right, move.x);
    if (wish.lengthSq() > 1) wish.normalize();
    const speed = 1.35 * this.speedScale * (move.crouch ? 0.45 : move.fast ? 1.95 : 1);
    wish.multiplyScalar(speed);
    this.velocity.lerp(wish, 1 - Math.exp(-dt * 8));
    this.velocity.addScaledVector(this.up, -this.velocity.dot(this.up));

    // Sub-step so that fast frames and slow frames collide alike.
    const total = this.velocity.length() * dt;
    const steps = Math.max(1, Math.ceil(total / 0.08));
    for (let i = 0; i < steps; i++) {
      const dist = (this.velocity.length() * dt) / steps;
      if (dist > 1e-6) {
        const axis = new THREE.Vector3().crossVectors(this.up, this.velocity).normalize();
        this.rotateFrame(axis, dist / this.ground);
      }
      this.collide();
    }

    this.ground += (this.radiusAt(this.up) - this.ground) * (1 - Math.exp(-dt * 11));
    const targetEye = move.crouch ? EYE_CROUCH : EYE_STAND;
    this.eye += (targetEye - this.eye) * (1 - Math.exp(-dt * 7));

    const v = this.velocity.length();
    this.bobAmount += ((v > 0.15 ? 1 : 0) - this.bobAmount) * (1 - Math.exp(-dt * 5));
    const before = this.stride;
    this.stride += (v * dt) / (move.crouch ? 0.42 : 0.62);
    if (Math.floor(this.stride) !== Math.floor(before) && v > 0.2) this.onStep?.(v);
  }

  private bob() {
    return this.headBob ? Math.sin(this.stride * Math.PI * 2) * 0.014 * this.bobAmount : 0;
  }

  feet(out = new THREE.Vector3()) {
    return out.copy(this.up).multiplyScalar(this.radiusAt(this.up));
  }

  position(out = new THREE.Vector3()) {
    return out.copy(this.up).multiplyScalar(this.ground + this.eye + this.bob());
  }

  orientation(out = new THREE.Quaternion()) {
    const right = new THREE.Vector3().crossVectors(this.forward, this.up).normalize();
    const look = this.forward.clone().applyAxisAngle(right, this.pitch);
    const camUp = new THREE.Vector3().crossVectors(right, look).normalize();
    return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, camUp, look.negate()));
  }
}

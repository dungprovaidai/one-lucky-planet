// In-world signs of a hint: a soft glow on the ground and a drift of golden
// motes that leans toward it.
import * as THREE from 'three';
import { Motes } from '../entities/particles';
import { U } from '../render/uniforms';
import { PLANET_R } from '../world/terrain';
import type { World } from '../world/world';

const COUNT = 46;

export class HintView {
  private motes = new Motes(COUNT);
  readonly group = new THREE.Group();
  private world: World | null = null;
  private center = new THREE.Vector3(0, 1, 0);
  private radius = 0;
  private level = 0;
  showing = true;
  private amount = 0;
  private t = 0;
  private colour = new THREE.Color('#ffe29a');

  constructor() {
    this.group.add(this.motes.points);
  }

  setWorld(world: World) {
    this.world = world;
    this.level = 0;
    this.amount = 0;
    U.uHintAmt.value = 0;
  }

  setLevel(level: number) {
    this.level = level;
    const world = this.world;
    if (!world || level < 2) return;
    const region = world.hints.regions[level - 2];
    this.center.set(...region.center);
    this.radius = region.radius;
    U.uHintCenter.value.copy(this.center);
    U.uHintAngle.value = region.radius / PLANET_R;
    this.amount = Math.min(this.amount, 0.35); // let the new circle bloom in
  }

  get region() {
    return this.level >= 2 ? { center: this.center, radius: this.radius, level: this.level } : null;
  }

  update(dt: number, player: THREE.Vector3, active: boolean) {
    const world = this.world;
    const on = !!world && this.level >= 2 && this.showing && active;
    this.t += dt;
    this.amount += ((on ? 1 : 0) - this.amount) * (1 - Math.exp(-dt * 2.5));
    U.uHintAmt.value = this.amount < 0.01 ? 0 : this.amount;
    this.group.visible = !!world && this.amount > 0.02;
    if (!world || !this.group.visible) return;

    const here = player.clone().normalize();
    const angle = here.angleTo(this.center);
    const away = angle * PLANET_R - this.radius;
    const axis = new THREE.Vector3().crossVectors(here, this.center).normalize();
    const p = new THREE.Vector3();
    for (let i = 0; i < COUNT; i++) {
      const k = (i * 0.618034 + this.t * 0.085) % 1;
      const wob = i * 12.9898;
      let alpha: number;
      if (away > 0.4) {
        // A ribbon of motes setting off from just ahead, toward the circle.
        const along = 0.8 + k * Math.min(4.5, away + 0.8);
        p.copy(here).applyAxisAngle(axis, along / PLANET_R);
        const side = axis.clone().multiplyScalar((Math.sin(wob) * 0.34 + Math.sin(this.t * 0.7 + wob) * 0.12) / PLANET_R);
        p.add(side).normalize();
        alpha = Math.sin(k * Math.PI) * 0.75;
      } else {
        // Inside: a few motes hang over the region itself.
        const a = i * 2.39996 + this.t * 0.05;
        const r = Math.sqrt((i + 0.5) / COUNT) * this.radius;
        const t1 = new THREE.Vector3(0, 1, 0).cross(this.center);
        if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0);
        t1.normalize();
        const t2 = new THREE.Vector3().crossVectors(this.center, t1);
        p.copy(this.center).addScaledVector(t1, (Math.cos(a) * r) / PLANET_R).addScaledVector(t2, (Math.sin(a) * r) / PLANET_R).normalize();
        alpha = 0.3 * Math.max(0, Math.sin(this.t * 0.8 + wob));
      }
      const lift = 0.3 + Math.sin(this.t * 1.1 + wob * 2) * 0.09 + (i % 5) * 0.05;
      p.multiplyScalar(world.terrain.radius([p.x, p.y, p.z]) + lift);
      this.motes.set(i, p, this.colour, alpha * this.amount, 0.022 + (i % 3) * 0.006);
    }
    this.motes.flush();
  }
}

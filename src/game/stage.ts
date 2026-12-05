// The living scene: one planet, its sky and light. Gameplay drives the camera.
import * as THREE from 'three';
import { CloverField } from '../entities/cloverField';
import { Insects } from '../entities/insects';
import { Particles, uPixelScale } from '../entities/particles';
import { applySceneryTheme, Scenery } from '../entities/scenery';
import { Clouds } from '../render/clouds';
import { Engine } from '../render/engine';
import { buildOrbit } from '../render/orbit';
import { buildSky, skyUniforms } from '../render/sky';
import { applyThemeUniforms, U } from '../render/uniforms';
import { uViewPos } from '../render/cloverMaterial';
import { PLANET_R } from '../world/terrain';
import type { World } from '../world/world';

export type ViewMode = 'ground' | 'space';

export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(68, 1, 0.025, 600);
  readonly clovers = new CloverField();
  readonly scenery = new Scenery();
  readonly clouds = new Clouds();
  readonly insects = new Insects();
  readonly particles = new Particles();
  private sky = buildSky();
  readonly orbit = buildOrbit(27.5);
  world: World | null = null;

  /** Orientation of the sky (sun, clouds) which is carried along with the walker. */
  readonly skyFrame = new THREE.Quaternion();
  private skyUp = new THREE.Vector3(0, 1, 0);
  private localSun = new THREE.Vector3();
  private time = 0;
  calm = 0; // 0 normal .. 1 hushed (discovery)
  motionScale = 1;
  cloudDensity = 1;
  /** The golden ribbon belongs to the title view only. */
  showOrbit = true;
  /** In the view from space the light is held relative to the viewer. */
  private spaceSun = new THREE.Vector3(0.68, 0.5, 0.52).normalize();

  constructor(readonly engine: Engine) {
    this.scene.add(this.sky, this.clouds.group, this.scenery.group, this.clovers.group, this.insects.group, this.particles.group, this.orbit);
    this.scene.matrixWorldAutoUpdate = true;
  }

  setWorld(world: World) {
    this.world = world;
    const t = world.theme;
    applyThemeUniforms(t);
    applySceneryTheme(t);
    skyUniforms.uStars.value = t.stars;
    skyUniforms.uMoon.value = t.moon ? 1 : 0;
    skyUniforms.uRainbow.value = t.rainbow;
    this.engine.post.bloom = t.bloom;
    this.engine.post.exposure = t.exposure;
    this.engine.post.saturation = t.saturation;
    this.scenery.build(world, uViewPos);
    this.clovers.setWorld(world);
    this.clouds.setTheme(t, world.hash, this.cloudDensity);
    this.insects.setWorld(world);
    this.particles.setWorld(world);

    const up = new THREE.Vector3(...world.layout.spawn);
    const fwd = new THREE.Vector3(...world.layout.spawnForward);
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    this.skyFrame.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, fwd.clone().negate()));
    this.skyUp.copy(up);
    const az = (62 * Math.PI) / 180;
    const el = (t.sunElevation * Math.PI) / 180;
    // Moonlight places the moon ahead where it can be admired.
    const a = t.moon ? (24 * Math.PI) / 180 : az;
    this.localSun.set(Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el)).normalize();
    this.updateSun();
    U.uHintAmt.value = 0;
    U.uHoverKey.value = -1;
    U.uSelectKey.value = -1;
    for (const p of U.uPush.value) p.set(0, 1000, 0, 0);
  }

  private updateSun() {
    U.uSunDir.value.copy(this.localSun).applyQuaternion(this.skyFrame).normalize();
  }

  /** Parallel-transport the sky as the walker's "up" turns. */
  carrySky(up: THREE.Vector3) {
    const q = new THREE.Quaternion().setFromUnitVectors(this.skyUp, up);
    this.skyFrame.premultiply(q).normalize();
    this.skyUp.copy(up);
    this.updateSun();
  }

  update(dt: number, mode: ViewMode) {
    const world = this.world;
    if (!world) return;
    this.time += dt;
    const calm = 1 - this.calm * 0.7;
    U.uTime.value = this.time;
    U.uWindTime.value += dt * calm * (0.55 + 0.45 * this.motionScale);
    // The breeze itself waxes and wanes, so that motion never feels looped.
    const t = this.time;
    const breeze = 0.85 + 0.25 * Math.sin(t * 0.11) + 0.16 * Math.sin(t * 0.047 + 2.1) + 0.09 * Math.sin(t * 0.31 + 0.6);
    U.uWind.value = breeze * calm * (0.35 + 0.65 * this.motionScale);
    U.uWindDir.value.set(0.8, 0.2, 0.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(t * 0.021) * 0.5).normalize();

    // Subtle drifting light, like thin cloud passing the sun.
    const swell = 1 + 0.025 * Math.sin(t * 0.09) + 0.015 * Math.sin(t * 0.23 + 1.7);
    U.uLight.value.set(world.theme.light).multiplyScalar(swell);

    const cam = this.camera;
    cam.updateMatrixWorld();
    const eye = cam.position;
    if (mode === 'ground') {
      this.updateSun();
      const up = eye.clone().normalize();
      const h = Math.max(0.2, eye.length() - PLANET_R);
      const dip = Math.acos(PLANET_R / (PLANET_R + h));
      U.uUp.value.copy(up);
      U.uDip.value = Math.sin(dip);
      U.uTerminator.value.set(-0.6, -0.15);
      U.uFog.value.set(world.theme.fog.near, world.theme.fog.far, world.theme.fog.amount);
      this.clouds.update(t, eye, this.skyFrame, up);
    } else {
      U.uSunDir.value.copy(this.spaceSun).applyQuaternion(cam.quaternion).normalize();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      U.uUp.value.copy(up);
      U.uDip.value = 0.12;
      U.uTerminator.value.set(-0.35, 0.3);
      // Haze measured from the planet, so a distant (portrait) camera is not washed out.
      const near = eye.length() - PLANET_R - 4;
      U.uFog.value.set(near, near + 72, 0.5);
      // Keep clouds around the planet, composed for the current view.
      const back = cam.position.clone().normalize();
      const right = new THREE.Vector3().crossVectors(up, back).normalize();
      const frame = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back));
      this.clouds.update(t, new THREE.Vector3(), frame, up);
    }
    this.sky.position.copy(eye);
    uPixelScale.value = this.engine.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    this.orbit.visible = mode === 'space' && this.showOrbit;
    this.insects.group.visible = mode === 'ground';
    if (mode === 'ground') this.insects.update(dt, eye, this.calm);
    this.particles.update(dt, eye, mode === 'ground', this.calm);
    this.scenery.update(eye);
    this.clovers.update(cam);
  }

  render(shadowFocus: THREE.Vector3, target: THREE.WebGLRenderTarget | null = null) {
    this.engine.renderShadows(this.scene, shadowFocus, this.casters());
    this.engine.render(this.scene, this.camera, target);
  }

  private *casters(): Iterable<THREE.Mesh> {
    for (const m of this.scenery.casters) if (m.visible) yield m;
    for (const m of this.clovers.group.children as THREE.Mesh[]) if (m.visible) yield m;
  }
}

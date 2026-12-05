// The lifted clover: it rises from the meadow, turns slowly before the viewer
// over a soft halo of light, then slips away into the journal.
import * as THREE from 'three';
import { presentationSpec } from '../assets/cloverGeometry';
import { loosePlant, LoosePlant } from '../render/specimen';
import { U } from '../render/uniforms';
import type { PlantLook } from '../save/save';

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function haloMaterial(strokes: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { uAmt: { value: 0 }, uT: { value: 0 } },
    defines: strokes ? { STROKES: '' } : {},
    transparent: true,
    // Strokes record their depth so that the soft focus leaves them crisp.
    depthWrite: strokes,
    depthTest: false,
    blending: THREE.NormalBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uAmt, uT;
      varying vec2 vUv;
      void main() {
        float d = length(vUv);
        float a = atan(vUv.y, vUv.x);
        // A warm pool of light, and a few quiet pen strokes around it.
        float glow = exp(-d * d * 7.0) * 0.86 + exp(-d * d * 2.2) * 0.3;
        float spoke = abs(fract((a / 6.28318) * 11.0 + 0.13) - 0.5);
        float stroke = 1.0 - smoothstep(0.012, 0.03, spoke * d);
        float seg = smoothstep(0.52, 0.56, d) * (1.0 - smoothstep(0.64 + 0.07 * sin(a * 5.0), 0.7 + 0.07 * sin(a * 5.0), d));
        float breathe = 0.82 + 0.18 * sin(uT * 1.6 + a * 3.0);
      #ifdef STROKES
        float alpha = stroke * seg * breathe * uAmt;
        if (alpha < 0.25) discard;
        gl_FragColor = vec4(1.0, 0.96, 0.8, alpha * 0.85);
      #else
        float alpha = clamp(glow, 0.0, 1.0) * uAmt * (1.0 - smoothstep(0.85, 1.0, d));
        vec3 col = mix(vec3(1.0, 0.81, 0.42), vec3(1.0, 0.97, 0.82), exp(-d * d * 12.0));
        gl_FragColor = vec4(col, alpha * 0.92);
      #endif
      }
    `,
  });
}

function haloMesh(strokes: boolean) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMaterial(strokes));
  mesh.renderOrder = strokes ? 81 : 80;
  mesh.frustumCulled = false;
  return mesh;
}

export class Discovery {
  readonly group = new THREE.Group();
  private plant: LoosePlant | null = null;
  private halos = [haloMesh(false), haloMesh(true)];
  private fromRoot = new THREE.Vector3();
  private fromQuat = new THREE.Quaternion();
  private key = new THREE.Vector3(); // light that falls on the lifted plant alone
  private look!: PlantLook;
  t = 0;
  private leaving = -1;
  private azimuth = presentationSpec().leaves[0].azimuth;
  active = false;

  constructor() {
    this.group.add(...this.halos);
    this.group.visible = false;
  }

  begin(look: PlantLook, root: THREE.Vector3) {
    this.end();
    this.look = look;
    this.fromRoot.copy(root);
    this.fromQuat.set(...look.quat);
    this.plant = loosePlant(look);
    this.plant.mesh.renderOrder = 90;
    // Drawn over the meadow once lifted, so nothing can pass in front of it.
    const material = this.plant.mesh.material as THREE.ShaderMaterial;
    material.transparent = true;
    // A key light of its own, from over the viewer's shoulder, eased in as it rises.
    material.uniforms.uSunDir = { value: this.key.copy(U.uSunDir.value) };
    material.uniforms.uShadowOn = { value: 0 };
    this.group.add(this.plant.mesh);
    this.group.visible = true;
    this.t = 0;
    this.leaving = -1;
    this.active = true;
  }

  leave() {
    if (this.active && this.leaving < 0) this.leaving = 0;
  }

  end() {
    if (this.plant) {
      this.group.remove(this.plant.mesh);
      this.plant.mesh.geometry.dispose();
      (this.plant.mesh.material as THREE.Material).dispose();
      this.plant = null;
    }
    this.group.visible = false;
    this.active = false;
  }

  /** Distance at which the lifted clover comes to rest. */
  distance(camera: THREE.PerspectiveCamera) {
    const half = Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect);
    return this.look ? (0.14 * this.look.scale) / half : 0.3;
  }

  /** How far the lift has progressed, 0..1. */
  get lifted() {
    return ease(clamp01((this.t - 0.9) / 2.1));
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    if (!this.active || !this.plant) return;
    this.t += dt;
    const k = this.lifted;
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    // Keep the whole plant in view on narrow screens too.
    const half = Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect);
    const dist = (0.14 * this.look.scale) / half;

    // Held face-on, its four leaflets set like the points of a compass turned a
    // quarter, then rocking gently so that its depth can be seen.
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const sway = Math.sin(Math.max(0, this.t - 2.4) * 0.7);
    const axis = camUp.clone().multiplyScalar(0.3).addScaledVector(forward, -0.95).addScaledVector(camRight, sway * 0.22).normalize();
    const want = camRight.clone().add(camUp).normalize().applyAxisAngle(forward, Math.sin(this.t * 0.45) * 0.1);
    want.addScaledVector(axis, -want.dot(axis)).normalize();
    const az = this.azimuth;
    const own = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const up = new THREE.Vector3(0, 1, 0);
    const local = new THREE.Matrix4().makeBasis(own, up, new THREE.Vector3().crossVectors(own, up));
    const world = new THREE.Matrix4().makeBasis(want, axis, new THREE.Vector3().crossVectors(want, axis));
    const held = new THREE.Quaternion().setFromRotationMatrix(world.multiply(local.transpose()));
    const quat = this.fromQuat.clone().slerp(held, k);

    const headAt = camera.position.clone().addScaledVector(forward, dist).addScaledVector(camUp, dist * half * 0.12);
    const heldRoot = headAt.clone().addScaledVector(axis, -this.plant.head);
    const root = this.fromRoot.clone().lerp(heldRoot, k);
    root.addScaledVector(camUp, Math.sin(k * Math.PI) * 0.03 + Math.sin(this.t * 1.1) * 0.0022 * k);

    let size = 1;
    if (this.leaving >= 0) {
      this.leaving += dt / 0.8;
      const g = ease(clamp01(this.leaving));
      size = 1 - g;
      root.addScaledVector(camUp, -g * dist * half * 0.9);
      if (this.leaving >= 1) {
        this.end();
        return;
      }
    }
    const studio = forward.clone().multiplyScalar(-0.62).addScaledVector(camUp, 0.66).addScaledVector(camRight, -0.42).normalize();
    this.key.copy(U.uSunDir.value).lerp(studio, k).normalize();
    this.plant.pos.setXYZ(0, root.x, root.y, root.z);
    this.plant.quat.setXYZW(0, quat.x, quat.y, quat.z, quat.w);
    this.plant.data.setXYZW(0, this.look.scale * Math.max(0.001, size), this.look.height, this.look.colour, this.look.key);
    this.plant.pos.needsUpdate = this.plant.quat.needsUpdate = this.plant.data.needsUpdate = true;

    const headNow = root.clone().addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(quat), this.plant.head * size);
    for (const halo of this.halos) {
      halo.position.copy(headNow).addScaledVector(forward, 0.012);
      halo.quaternion.copy(camera.quaternion);
      halo.scale.setScalar(0.37 * this.look.scale * size + 0.001);
      const m = halo.material as THREE.ShaderMaterial;
      m.uniforms.uAmt.value = ease(clamp01((this.t - 1.5) / 1.6)) * size;
      m.uniforms.uT.value = this.t;
    }
  }
}

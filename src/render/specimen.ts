// A single plant on its own, exactly as it grew: used for the journal and for
// the clover that is lifted out of the meadow.
import * as THREE from 'three';
import { cloverGeometry, presentationSpec } from '../assets/cloverGeometry';
import type { PlantLook } from '../save/save';
import { LUCKY_VARIANT } from '../world/clovers';
import { cloverMaterial, uViewPos } from './cloverMaterial';
import { U } from './uniforms';

const UP = new THREE.Vector3(0, 1, 0);

export interface LoosePlant {
  mesh: THREE.Mesh;
  pos: THREE.InstancedBufferAttribute;
  quat: THREE.InstancedBufferAttribute;
  data: THREE.InstancedBufferAttribute;
  /** Height of the leaves above the root, in metres. */
  head: number;
}

/** One free-standing four-leaf clover that can be moved about. */
export function loosePlant(look: PlantLook): LoosePlant {
  const base = cloverGeometry(LUCKY_VARIANT, 0, presentationSpec());
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const name of Object.keys(base.attributes)) geo.setAttribute(name, base.attributes[name]);
  const pos = new THREE.InstancedBufferAttribute(new Float32Array([0, 20, 0]), 3);
  const quat = new THREE.InstancedBufferAttribute(new Float32Array(look.quat), 4);
  const data = new THREE.InstancedBufferAttribute(new Float32Array([look.scale, look.height, look.colour, look.key]), 4);
  for (const a of [pos, quat, data]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', pos);
  geo.setAttribute('iQuat', quat);
  geo.setAttribute('iData', data);
  geo.instanceCount = 1;
  const mesh = new THREE.Mesh(geo, cloverMaterial());
  mesh.frustumCulled = false;
  return { mesh, pos, quat, data, head: 0.095 * look.height * look.scale };
}

/** The plant's own lean and twist, measured as if it grew on level ground. */
export function uprightQuat(rootDir: THREE.Vector3, q: [number, number, number, number]): [number, number, number, number] {
  const flat = new THREE.Quaternion().setFromUnitVectors(rootDir.clone().normalize(), UP);
  const out = flat.multiply(new THREE.Quaternion(...q)).normalize();
  return [out.x, out.y, out.z, out.w];
}

/** Draw the plant against nothing and return it as an image. */
export function renderSpecimen(renderer: THREE.WebGLRenderer, look: PlantLook, size = 360): string {
  const plant = loosePlant(look);
  const scene = new THREE.Scene();
  scene.add(plant.mesh);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  const aim = new THREE.Vector3(0, 20 + plant.head * 0.72, 0);
  const dist = 0.4 * look.scale + plant.head * 0.15;
  camera.position.set(0, Math.sin(1.16) * dist, Math.cos(1.16) * dist).add(aim);
  camera.lookAt(aim);
  camera.updateMatrixWorld(true);

  // Borrow the shared light for a calm studio, then give it back.
  const keep = {
    shadow: U.uShadowOn.value, fog: U.uFog.value.z, wind: U.uWind.value, hint: U.uHintAmt.value,
    sun: U.uSunDir.value.clone(), up: U.uUp.value.clone(), player: U.uPlayer.value.clone(), view: uViewPos.value.clone(),
    push: U.uPush.value.map((v) => v.clone()), hover: U.uHoverKey.value, select: U.uSelectKey.value, far: U.uCloverFar.value,
    term: U.uTerminator.value.clone(),
  };
  U.uShadowOn.value = 0;
  U.uFog.value.z = 0;
  U.uWind.value = 0;
  U.uHintAmt.value = 0;
  U.uSunDir.value.set(-0.45, 0.78, 0.43).normalize();
  U.uUp.value.set(0, 1, 0);
  U.uPlayer.value.set(0, 1000, 0);
  uViewPos.value.copy(camera.position);
  U.uPush.value.forEach((v) => v.set(0, 1000, 0, 0));
  U.uHoverKey.value = -1;
  U.uSelectKey.value = -1;
  U.uCloverFar.value = 100;
  U.uTerminator.value.set(-0.6, -0.15);

  const target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  const clear = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  const pixels = new Uint8Array(size * size * 4);
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, alpha);

  U.uShadowOn.value = keep.shadow;
  U.uFog.value.z = keep.fog;
  U.uWind.value = keep.wind;
  U.uHintAmt.value = keep.hint;
  U.uSunDir.value.copy(keep.sun);
  U.uUp.value.copy(keep.up);
  U.uPlayer.value.copy(keep.player);
  uViewPos.value.copy(keep.view);
  U.uPush.value.forEach((v, i) => v.copy(keep.push[i]));
  U.uHoverKey.value = keep.hover;
  U.uSelectKey.value = keep.select;
  U.uCloverFar.value = keep.far;
  U.uTerminator.value.copy(keep.term);
  target.dispose();
  (plant.mesh.material as THREE.Material).dispose();
  plant.mesh.geometry.dispose();

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4;
      const to = (y * size + x) * 4;
      const a = pixels[from + 3];
      const k = a > 0 ? 255 / a : 0;
      image.data[to] = Math.min(255, pixels[from] * k);
      image.data[to + 1] = Math.min(255, pixels[from + 1] * k);
      image.data[to + 2] = Math.min(255, pixels[from + 2] * k);
      image.data[to + 3] = a;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/webp', 0.92);
}

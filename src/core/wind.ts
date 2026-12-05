// CPU copy of the shader's wind, so that riders (ladybugs) sway with their leaf.
import * as THREE from 'three';
import { U } from '../render/uniforms';

export function gustAt(base: THREE.Vector3): number {
  const d = U.uWindDir.value, t = U.uWindTime.value;
  const travel = base.dot(d);
  const cross = base.x * d.z + base.y * d.x + base.z * d.y;
  const g = 0.5 + 0.5 * Math.sin(travel * 0.62 - t * 1.05 + Math.sin(cross * 0.45 + t * 0.23) * 2.2);
  const h = 0.5 + 0.5 * Math.sin(travel * 0.23 - t * 0.37 + cross * 0.31);
  return g * g * (0.45 + 0.55 * h);
}

export function windAt(base: THREE.Vector3, phase: number, out: THREE.Vector3): THREE.Vector3 {
  const d = U.uWindDir.value, t = U.uWindTime.value;
  const up = base.clone().normalize();
  const dir = d.clone().addScaledVector(up, -up.dot(d));
  const g = gustAt(base);
  const flick = Math.sin(t * 2.2 + base.dot(d) * 2.1 + phase * 6.283);
  const side = Math.sin(t * 1.5 + phase * 17);
  const across = new THREE.Vector3().crossVectors(up, dir);
  return out.copy(dir).multiplyScalar(0.22 + 1.15 * g + 0.2 * flick * (0.3 + g)).addScaledVector(across, side * 0.14).multiplyScalar(U.uWind.value);
}

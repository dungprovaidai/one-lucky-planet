// Rounded boulders with broad soft facets.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeNoise } from '../core/noise';
import { Rng } from '../core/rng';

export function rockGeometry(variant: number, detail = 4): THREE.BufferGeometry {
  const rng = new Rng(901 + variant * 77);
  const noise = makeNoise(333 + variant);
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail === 4 ? 14 : 5);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const cuts: { n: THREE.Vector3; d: number }[] = [];
  for (let i = 0; i < 15; i++) {
    const n = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.3, 1), rng.range(-1, 1)).normalize();
    cuts.push({ n, d: rng.range(0.66, 0.9) });
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const bulge = 1 + noise(v.x * 1.1, v.y * 1.1, v.z * 1.1) * 0.24 + noise(v.x * 2.6, v.y * 2.6, v.z * 2.6) * 0.07;
    v.multiplyScalar(bulge);
    for (const c of cuts) {
      const over = v.dot(c.n) - c.d;
      if (over > 0) v.addScaledVector(c.n, -over * 0.95);
    }
    v.multiplyScalar(1 + noise(v.x * 7, v.y * 7, v.z * 7) * 0.012);
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.2;
    p.setXYZ(i, v.x * 1.04, v.y, v.z * 0.96);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

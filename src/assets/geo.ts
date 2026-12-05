// A small helper for building indexed geometry with custom attributes.
import * as THREE from 'three';

export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private extra = new Map<string, { size: number; data: number[] }>();
  private idx: number[] = [];

  constructor(attrs: Record<string, number> = {}) {
    for (const [name, size] of Object.entries(attrs)) this.extra.set(name, { size, data: [] });
  }

  get count() {
    return this.pos.length / 3;
  }

  vertex(p: THREE.Vector3 | number[], n: THREE.Vector3 | number[], attrs: Record<string, number[]> = {}): number {
    const a = Array.isArray(p) ? p : [p.x, p.y, p.z];
    const b = Array.isArray(n) ? n : [n.x, n.y, n.z];
    this.pos.push(a[0], a[1], a[2]);
    this.nor.push(b[0], b[1], b[2]);
    for (const [name, e] of this.extra) {
      const v = attrs[name];
      for (let i = 0; i < e.size; i++) e.data.push(v ? v[i] : 0);
    }
    return this.count - 1;
  }

  /** Adds a triangle, wound so that its face agrees with its vertex normals. */
  tri(a: number, b: number, c: number) {
    const P = this.pos, N = this.nor;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-18) return;
    const d =
      fx * (N[a * 3] + N[b * 3] + N[c * 3]) +
      fy * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) +
      fz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** Append an existing geometry, transformed, with constant extra attributes. */
  merge(g: THREE.BufferGeometry, m: THREE.Matrix4, attrs: (p: THREE.Vector3, n: THREE.Vector3) => Record<string, number[]>) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const base = this.count;
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      w.fromBufferAttribute(n, i);
      const local = v.clone(), localN = w.clone();
      v.applyMatrix4(m);
      w.applyMatrix3(nm).normalize();
      this.vertex(v, w, attrs(local, localN));
    }
    const index = g.getIndex();
    const total = index ? index.count : p.count;
    for (let i = 0; i < total; i += 3) {
      const a = index ? index.getX(i) : i;
      const b = index ? index.getX(i + 1) : i + 1;
      const c = index ? index.getX(i + 2) : i + 2;
      this.tri(base + a, base + b, base + c);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    for (const [name, e] of this.extra) g.setAttribute(name, new THREE.Float32BufferAttribute(e.data, e.size));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

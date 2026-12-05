// A ribbon of golden light circling the planet in the title view.
import * as THREE from 'three';
import { shared } from './uniforms';

export function buildOrbit(radius: number): THREE.Group {
  const group = new THREE.Group();
  const make = (r: number, width: number, strength: number, phase: number) => {
    const SEG = 220;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const wob = Math.sin(a * 3 + phase) * 0.35;
      for (const s of [-1, 1]) {
        const rr = r + s * width;
        pos.push(Math.cos(a) * rr, wob, Math.sin(a) * rr);
        uv.push(i / SEG, (s + 1) / 2);
      }
    }
    for (let i = 0; i < SEG; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: shared({ uStrength: { value: strength }, uPhase: { value: phase } }),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime, uStrength, uPhase;
        varying vec2 vUv;
        void main() {
          float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
          float t = fract(vUv.x * 2.0 - uTime * 0.025 + uPhase);
          float tail = pow(t, 2.2) * (1.0 - smoothstep(0.96, 1.0, t));
          float spark = pow(max(0.0, sin(vUv.x * 510.0 + uTime * 1.3) * sin(vUv.x * 177.0 - uTime * 0.7)), 18.0);
          float a = (across * across * (0.12 + tail) + spark * across) * uStrength;
          gl_FragColor = vec4(vec3(0.95, 0.66, 0.26) * a * 0.8, 1.0);
        }
      `,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 55;
    group.add(mesh);
  };
  make(radius, 0.42, 0.85, 0);
  make(radius * 1.045, 0.16, 0.7, 2.1);
  return group;
}

// Gradient sky with sun or moon, high wisps, stars and an after-rain rainbow.
import * as THREE from 'three';
import { NOISE } from './glsl';
import { shared } from './uniforms';

export const SKY_GRADIENT = /* glsl */ `
uniform vec3 uSkyTop, uSkyMid, uSkyHorizon, uSkyBelow, uSunGlow, uSunDir, uUp;
uniform float uDip;
// The tiny planet's horizon sits well below eye level, so the gradient follows it.
vec3 skyGradient(vec3 dir) {
  float t = dot(dir, uUp) + uDip;
  vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.24, t));
  col = mix(col, uSkyTop, smoothstep(0.18, 0.82, t));
  col = mix(col, uSkyBelow, smoothstep(0.02, 0.6, -t));
  float s = max(dot(dir, uSunDir), 0.0);
  col += uSunGlow * (pow(s, 5.0) * 0.2 + pow(s, 36.0) * 0.24);
  return col;
}
`;

export const skyUniforms = {
  uStars: { value: 0 },
  uMoon: { value: 0 },
  uRainbow: { value: 0 },
};

export function buildSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    uniforms: shared(skyUniforms),
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uSunDisc;
      uniform float uStars, uMoon, uRainbow, uTime;
      ${NOISE}
      ${SKY_GRADIENT}
      void main() {
        vec3 dir = normalize(vDir);
        vec3 col = skyGradient(dir);
        float h = dot(dir, uUp) + uDip;

        // High, slow brush strokes of cirrus.
        vec3 q = dir * vec3(3.2, 3.2, 3.2) + uUp * dot(dir, uUp) * 9.0 + vec3(uTime * 0.004, 0.0, 0.0);
        float w = vnoise(q) * 0.62 + vnoise(q * 2.3) * 0.26 + vnoise(q * 5.1) * 0.12;
        float wisp = smoothstep(0.54, 0.86, w) * smoothstep(0.0, 0.2, h) * (1.0 - smoothstep(0.45, 0.9, h));
        col = mix(col, mix(uSkyHorizon, vec3(1.0), 0.35), wisp * (uStars > 0.5 ? 0.1 : 0.38));

        if (uStars > 0.001) {
          vec3 g = dir * 150.0;
          vec3 id = floor(g);
          float n = hash13(id);
          if (n > 0.955) {
            vec3 c = id + 0.5 + (vec3(hash13(id + 1.0), hash13(id + 2.0), hash13(id + 3.0)) - 0.5) * 0.5;
            float d = length(g - c);
            float twinkle = 0.65 + 0.35 * sin(uTime * (0.6 + n * 2.0) + n * 90.0);
            col += vec3(1.0, 0.96, 0.9) * (1.0 - smoothstep(0.05, 0.28 + (n - 0.955) * 4.0, d)) * twinkle * uStars * smoothstep(-0.1, 0.45, h);
          }
        }

        float s = dot(dir, uSunDir);
        if (uMoon > 0.5) {
          float disc = smoothstep(0.99905, 0.9992, s);
          vec3 side = normalize(cross(uSunDir, uUp));
          vec3 other = normalize(uSunDir + side * 0.022 + uUp * 0.012);
          float bite = smoothstep(0.99912, 0.99928, dot(dir, other));
          float crescent = disc * (1.0 - bite * 0.93);
          col = mix(col, uSunDisc * (0.92 + 0.12 * vnoise(dir * 160.0)), crescent);
          col += uSunGlow * pow(max(s, 0.0), 600.0) * 0.25;
        } else {
          col = mix(col, uSunDisc, smoothstep(0.99915, 0.9994, s));
          col += uSunGlow * pow(max(s, 0.0), 260.0) * 0.45;
        }

        if (uRainbow > 0.001) {
          float a = degrees(acos(clamp(dot(dir, -uSunDir), -1.0, 1.0)));
          float t = (a - 38.5) / 5.0;
          if (t > 0.0 && t < 1.0) {
            vec3 bow = 0.62 + 0.38 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + (1.0 - t) * 0.82));
            float band = sin(t * 3.14159);
            col = mix(col, bow, band * band * 0.34 * uRainbow * smoothstep(0.0, 0.22, h));
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20; // after opaque scenery, so that it only fills the gaps
  return mesh;
}

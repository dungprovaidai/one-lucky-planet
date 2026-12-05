// Renderer, shadow pass and a small post stack: bloom, soft depth of field for
// close looking, gentle grading and vignette.
import * as THREE from 'three';
import { U } from './uniforms';

const FULL_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// How far out of focus a pixel is, 0..1, with a little softness kept for the corners.
const COC = /* glsl */ `
uniform sampler2D tDepth;
uniform float uDof, uFocus, uFocusRange, uNear, uFar;
float circle(vec2 uv) {
  float d = texture2D(tDepth, uv).r;
  float z = (uNear * uFar) / (uFar - d * (uFar - uNear));
  float c = clamp((abs(z - uFocus) - uFocusRange * 0.35) / uFocusRange, 0.0, 1.0);
  return max(c, smoothstep(0.34, 0.75, length(uv - 0.5)) * 0.7) * uDof;
}
`;

export interface PostState {
  bloom: number;
  exposure: number;
  saturation: number;
  vignette: number;
  dof: number;
  focus: number;
  focusRange: number;
  fade: number;
  fadeColor: THREE.Color;
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly post: PostState = {
    bloom: 0.35, exposure: 1, saturation: 1, vignette: 0.32, dof: 0, focus: 1, focusRange: 0.6, fade: 0, fadeColor: new THREE.Color('#f4e7f2'),
  };
  private scene!: THREE.WebGLRenderTarget;
  private bright: THREE.WebGLRenderTarget[] = [];
  private blurA!: THREE.WebGLRenderTarget;
  private blurB!: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private matBright: THREE.ShaderMaterial;
  private matDown: THREE.ShaderMaterial;
  private matUp: THREE.ShaderMaterial;
  private matFinal: THREE.ShaderMaterial;
  private matCircle: THREE.ShaderMaterial;
  private matGather: THREE.ShaderMaterial;

  private shadowRT: THREE.WebGLRenderTarget | null = null;
  private shadowCam = new THREE.OrthographicCamera(-14, 14, 14, -14, 1, 100);
  shadowRange = 13;
  private shadowSize = 2048;

  width = 1;
  height = 1;
  maxPixelRatio = 1.5;
  renderScale = 1;
  samples = 4;
  bloomEnabled = true;

  constructor(canvas: HTMLCanvasElement, preserve = false) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: preserve });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = true;

    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
      new THREE.ShaderMaterial({ vertexShader: FULL_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

    this.matBright = mat(
      /* glsl */ `
      uniform sampler2D tMap; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
      void main() {
        vec3 c = vec3(0.0);
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
        c = min(max(c * 0.25, 0.0), vec3(3.0));
        float l = max(c.r, max(c.g, c.b));
        float k = max(l - uThreshold, 0.0) / max(l, 1e-4);
        gl_FragColor = vec4(uThreshold > 0.0 ? c * k : c, 1.0);
      }`,
      { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.8 } },
    );
    this.matDown = mat(
      /* glsl */ `
      uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb * 4.0;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
        gl_FragColor = vec4(c / 8.0, 1.0);
      }`,
      { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } },
    );
    this.matUp = mat(
      /* glsl */ `
      uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tMap, vUv + uTexel * vec2(-1.0, 0.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(1.0, 0.0)).rgb
               + texture2D(tMap, vUv + uTexel * vec2(0.0, -1.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(0.0, 1.0)).rgb;
        c += 2.0 * (texture2D(tMap, vUv + uTexel * 0.5).rgb + texture2D(tMap, vUv - uTexel * 0.5).rgb
               + texture2D(tMap, vUv + uTexel * vec2(0.5, -0.5)).rgb + texture2D(tMap, vUv + uTexel * vec2(-0.5, 0.5)).rgb);
        gl_FragColor = vec4(c / 12.0, 1.0);
      }`,
      { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } },
      { blending: THREE.AdditiveBlending, transparent: true },
    );
    // Soft focus: gather a disc whose size follows each pixel's circle of confusion,
    // so near-focus edges stay single rather than showing through a blurred copy.
    const focusUniforms = {
      tDepth: { value: null }, uDof: { value: 0 }, uFocus: { value: 1 }, uFocusRange: { value: 1 },
      uNear: { value: 0.03 }, uFar: { value: 600 },
    };
    this.matCircle = mat(
      /* glsl */ `
      uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;
      ${COC}
      void main() {
        vec3 c = texture2D(tMap, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tMap, vUv + uTexel * vec2(0.5, -0.5)).rgb
               + texture2D(tMap, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tMap, vUv + uTexel * vec2(0.5, 0.5)).rgb;
        gl_FragColor = vec4(min(c * 0.25, 4.0), circle(vUv));
      }`,
      { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, ...focusUniforms },
    );
    this.matGather = mat(
      /* glsl */ `
      uniform sampler2D tMap; uniform vec2 uTexel; uniform float uRadius; varying vec2 vUv;
      void main() {
        vec4 mid = texture2D(tMap, vUv);
        float reach = mid.a * uRadius;
        vec3 sum = mid.rgb;
        float total = 1.0;
        for (int i = 0; i < 26; i++) {
          float r = sqrt((float(i) + 0.5) / 26.0) * reach;
          float a = float(i) * 2.39996;
          vec4 s = texture2D(tMap, vUv + vec2(cos(a), sin(a)) * r * uTexel);
          // A sharp neighbour does not smear into its soft surroundings.
          float w = clamp(s.a * uRadius - r + 1.5, 0.1, 1.0);
          sum += s.rgb * w;
          total += w;
        }
        gl_FragColor = vec4(sum / total, mid.a);
      }`,
      { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 8 } },
    );
    this.matFinal = mat(
      /* glsl */ `
      uniform sampler2D tScene, tBloom, tBlur;
      uniform float uBloom, uExposure, uSaturation, uVignette, uFade, uTimeF;
      uniform vec3 uFadeColor;
      varying vec2 vUv;
      ${COC}
      void main() {
        vec3 col = texture2D(tScene, vUv).rgb;
        if (uDof > 0.001) col = mix(col, texture2D(tBlur, vUv).rgb, smoothstep(0.03, 0.2, circle(vUv)));
        col += texture2D(tBloom, vUv).rgb * uBloom;
        col *= uExposure;
        // Soft shoulder so that highlights roll off instead of clipping.
        vec3 over = max(col - 0.82, 0.0);
        col = min(col, 0.82) + 0.18 * (1.0 - exp(-over / 0.18));
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(luma), col, uSaturation);
        vec2 q = vUv - 0.5;
        float v = smoothstep(0.34, 0.86, length(q * vec2(1.0, 0.86)));
        col = mix(col, col * vec3(0.72, 0.66, 0.86), v * uVignette * 1.4);
        col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTimeF) * 43758.5453) - 0.5) / 255.0;
        col = mix(col, uFadeColor, uFade);
        gl_FragColor = vec4(col, 1.0);
      }`,
      {
        tScene: { value: null }, tBloom: { value: null }, tBlur: { value: null }, ...focusUniforms,
        uBloom: { value: 0.3 }, uExposure: { value: 1 }, uSaturation: { value: 1 }, uVignette: { value: 0.3 },
        uFade: { value: 0 }, uTimeF: { value: 0 }, uFadeColor: { value: new THREE.Color() },
      },
    );
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.matFinal);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.setShadowQuality(2048);
  }

  setShadowQuality(size: number) {
    this.shadowRT?.depthTexture?.dispose();
    this.shadowRT?.dispose();
    this.shadowRT = null;
    this.shadowSize = size;
    if (size > 0) {
      const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
      this.shadowRT = new THREE.WebGLRenderTarget(size, size, { depthTexture: depth, depthBuffer: true });
      U.uShadowMap.value = depth;
      U.uShadowTexel.value = 1 / size;
      U.uShadowOn.value = 1;
    } else {
      U.uShadowMap.value = null;
      U.uShadowOn.value = 0;
    }
  }

  setSize(width: number, height: number) {
    const ratio = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio) * this.renderScale;
    const w = Math.max(2, Math.floor(width * ratio));
    const h = Math.max(2, Math.floor(height * ratio));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.width = w;
    this.height = h;
    this.scene?.dispose();
    this.scene = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: this.samples,
      depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType),
    });
    for (const t of this.bright) t.dispose();
    this.blurA?.dispose();
    this.blurB?.dispose();
    const rt = (d: number) =>
      new THREE.WebGLRenderTarget(Math.max(2, w >> d), Math.max(2, h >> d), { type: THREE.HalfFloatType, depthBuffer: false });
    this.bright = [rt(1), rt(2), rt(3), rt(4), rt(5)];
    this.blurA = rt(1);
    this.blurB = rt(1);
  }

  /** Render soft shadows from the sun for a square region around `focus`. */
  renderShadows(scene: THREE.Scene, focus: THREE.Vector3, casters: Iterable<THREE.Mesh>) {
    if (!this.shadowRT) return;
    const sun = U.uSunDir.value;
    const H = this.shadowRange;
    const cam = this.shadowCam;
    cam.left = -H; cam.right = H; cam.top = H; cam.bottom = -H;
    const upHint = Math.abs(sun.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const right = new THREE.Vector3().crossVectors(upHint, sun).normalize();
    const up = new THREE.Vector3().crossVectors(sun, right);
    // Snap to texels so that shadow edges do not crawl while walking.
    const texel = (2 * H) / this.shadowSize;
    const x = Math.round(focus.dot(right) / texel) * texel;
    const y = Math.round(focus.dot(up) / texel) * texel;
    const z = focus.dot(sun);
    const snapped = right.clone().multiplyScalar(x).addScaledVector(up, y).addScaledVector(sun, z);
    cam.position.copy(snapped).addScaledVector(sun, 45);
    cam.up.copy(up);
    cam.lookAt(snapped);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    U.uShadowMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix)
      .multiply(cam.matrixWorldInverse);

    const restore: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    for (const m of casters) {
      const depth = m.userData.depthMaterial as THREE.Material | null;
      if (!depth) continue;
      restore.push([m, m.material]);
      m.material = depth;
      m.layers.enable(1);
    }
    cam.layers.set(1);
    const prevMap = U.uShadowMap.value;
    this.renderer.setRenderTarget(this.shadowRT);
    this.renderer.clear();
    this.renderer.render(scene, cam);
    this.renderer.setRenderTarget(null);
    U.uShadowMap.value = prevMap;
    for (const [m, mat] of restore) {
      m.material = mat;
      m.layers.disable(1);
    }
  }

  private pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, clear = true) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.autoClear = clear;
    this.renderer.render(this.quadScene, this.quadCam);
    this.renderer.autoClear = true;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget | null = null) {
    const r = this.renderer;
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    const p = this.post;

    // These are shared by the focus pass and the final pass.
    const f = this.matFinal.uniforms;
    f.tDepth.value = this.scene.depthTexture;
    f.uDof.value = p.dof;
    f.uFocus.value = p.focus;
    f.uFocusRange.value = p.focusRange;
    f.uNear.value = camera.near;
    f.uFar.value = camera.far;

    if (p.dof > 0.001) {
      this.matCircle.uniforms.tMap.value = this.scene.texture;
      this.matCircle.uniforms.uTexel.value.set(1 / this.width, 1 / this.height);
      this.pass(this.matCircle, this.blurA);
      this.matGather.uniforms.tMap.value = this.blurA.texture;
      this.matGather.uniforms.uTexel.value.set(1 / this.blurA.width, 1 / this.blurA.height);
      this.matGather.uniforms.uRadius.value = this.blurA.height * 0.026;
      this.pass(this.matGather, this.blurB);
      // A last gentle pass hides the sampling pattern.
      this.matDown.uniforms.tMap.value = this.blurB.texture;
      this.matDown.uniforms.uTexel.value.set(1.1 / this.blurB.width, 1.1 / this.blurB.height);
      this.pass(this.matDown, this.blurA);
    }

    if (this.bloomEnabled) {
      const chain = this.bright;
      this.matBright.uniforms.tMap.value = this.scene.texture;
      this.matBright.uniforms.uTexel.value.set(1 / this.width, 1 / this.height);
      this.matBright.uniforms.uThreshold.value = 0.8;
      this.pass(this.matBright, chain[0]);
      for (let i = 1; i < chain.length; i++) {
        this.matDown.uniforms.tMap.value = chain[i - 1].texture;
        this.matDown.uniforms.uTexel.value.set(1 / chain[i - 1].width, 1 / chain[i - 1].height);
        this.pass(this.matDown, chain[i]);
      }
      for (let i = chain.length - 1; i > 0; i--) {
        this.matUp.uniforms.tMap.value = chain[i].texture;
        this.matUp.uniforms.uTexel.value.set(1 / chain[i].width, 1 / chain[i].height);
        this.pass(this.matUp, chain[i - 1], false);
      }
    }

    f.tScene.value = this.scene.texture;
    f.tBloom.value = this.bright[0].texture;
    f.tBlur.value = this.blurA.texture;
    f.uBloom.value = this.bloomEnabled ? p.bloom * 0.5 : 0;
    f.uExposure.value = p.exposure;
    f.uSaturation.value = p.saturation;
    f.uVignette.value = p.vignette;
    f.uFade.value = p.fade;
    f.uFadeColor.value.copy(p.fadeColor);
    f.uTimeF.value = U.uTime.value % 10;
    this.pass(this.matFinal, target);
    r.setRenderTarget(null);
  }
}

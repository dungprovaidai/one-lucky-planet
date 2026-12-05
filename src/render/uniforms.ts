// Uniforms shared by every material, so the whole world answers to one light,
// one wind and one atmosphere.
import * as THREE from 'three';
import type { Theme } from '../world/themes';

THREE.ColorManagement.enabled = false; // colours are authored in display space

const c = () => new THREE.Color();
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const U = {
  uTime: { value: 0 },
  uWindTime: { value: 0 },
  uSunDir: { value: v(0.4, 0.6, 0.3).normalize() },
  uLight: { value: c() },
  uShadow: { value: c() },
  uShadowLift: { value: c() },
  uAmbSky: { value: c() },
  uAmbGround: { value: c() },
  uRim: { value: c() },
  uSunGlow: { value: c() },
  uSunDisc: { value: c() },
  uSkyTop: { value: c() },
  uSkyMid: { value: c() },
  uSkyHorizon: { value: c() },
  uSkyBelow: { value: c() },
  uUp: { value: v(0, 1, 0) },
  uDip: { value: 0.3 },
  uFogColor: { value: c() },
  uFog: { value: v(6, 42, 0.65) }, // near, far, amount
  uTerminator: { value: new THREE.Vector2(-0.55, -0.12) },
  uShadowMap: { value: null as THREE.Texture | null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 2048 },
  uShadowOn: { value: 1 },
  uWindDir: { value: v(0.8, 0.2, 0.55).normalize() },
  uWind: { value: 1 },
  uPlayer: { value: v(0, 1000, 0) },
  uPush: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 1000, 0, 0)) },
  uHintCenter: { value: v(0, 1, 0) },
  uHintAngle: { value: 0 },
  uHintAmt: { value: 0 },
  uDroplets: { value: 0 },
  uHoverKey: { value: -1 },
  uSelectKey: { value: -1 },
  uCloverDeep: { value: c() },
  uCloverMid: { value: c() },
  uCloverFresh: { value: c() },
  uCloverTip: { value: c() },
  uCloverChevron: { value: c() },
  uCloverStem: { value: c() },
  uCloverFar: { value: 12 },
  uGroundA: { value: c() },
  uGroundB: { value: c() },
  uGroundC: { value: c() },
};

export function applyThemeUniforms(t: Theme) {
  U.uLight.value.set(t.light);
  U.uShadow.value.set(t.shadow);
  U.uShadowLift.value.set(t.shadowLift);
  U.uAmbSky.value.set(t.ambSky);
  U.uAmbGround.value.set(t.ambGround);
  U.uRim.value.set(t.rim);
  U.uSunGlow.value.set(t.sky.glow);
  U.uSunDisc.value.set(t.sky.disc);
  U.uSkyTop.value.set(t.sky.top);
  U.uSkyMid.value.set(t.sky.mid);
  U.uSkyHorizon.value.set(t.sky.horizon);
  U.uSkyBelow.value.set(t.sky.below);
  U.uFogColor.value.set(t.fog.color);
  U.uCloverDeep.value.set(t.clover.deep);
  U.uCloverMid.value.set(t.clover.mid);
  U.uCloverFresh.value.set(t.clover.fresh);
  U.uCloverTip.value.set(t.clover.tip);
  U.uCloverChevron.value.set(t.clover.chevron);
  U.uCloverStem.value.set(t.clover.stem);
  U.uGroundA.value.set(t.ground.a);
  U.uGroundB.value.set(t.ground.b);
  U.uGroundC.value.set(t.ground.c);
  U.uDroplets.value = t.droplets;
}

/** Pick the shared uniforms a material needs (the objects are shared, not copied). */
export function shared(extra: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> {
  return Object.assign({}, U, extra);
}

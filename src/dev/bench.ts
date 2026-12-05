// Temporary Phase 1 bench: renders chosen viewpoints for art review.
import * as THREE from 'three';
import { Stage } from '../game/stage';
import { Engine } from '../render/engine';
import { THEMES } from '../world/themes';
import { World } from '../world/world';

document.body.style.margin = '0';
const canvas = document.getElementById('scene') as HTMLCanvasElement;
canvas.style.cssText = 'width:100vw;height:100vh;display:block';
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);

const engine = new Engine(canvas, true);
engine.samples = num('samples', 4);
engine.maxPixelRatio = 1;
engine.setSize(innerWidth, innerHeight);
const stage = new Stage(engine);
const world = new World({ seed: q.get('seed') ?? '784392', kind: 'custom' }, q.has('theme') ? num('theme', 0) : undefined);
stage.setWorld(world);
stage.camera.aspect = innerWidth / innerHeight;
stage.camera.fov = num('fov', 68);
stage.camera.updateProjectionMatrix();

function view(f: number, r: number, h: number, yawDeg: number, pitchDeg: number) {
  const L = world.layout;
  const s = new THREE.Vector3(...L.spawn);
  const fw = new THREE.Vector3(...L.spawnForward);
  const rt = new THREE.Vector3().crossVectors(fw, s).normalize();
  const up = s.clone().multiplyScalar(20).addScaledVector(fw, f).addScaledVector(rt, r).normalize();
  const radius = world.terrain.radius([up.x, up.y, up.z]);
  const fwd = fw.clone().addScaledVector(up, -fw.dot(up)).normalize().applyAxisAngle(up, (-yawDeg * Math.PI) / 180);
  const right = new THREE.Vector3().crossVectors(fwd, up);
  const look = fwd.clone().applyAxisAngle(right, (pitchDeg * Math.PI) / 180);
  stage.camera.position.copy(up).multiplyScalar(radius + h);
  stage.camera.up.copy(up);
  stage.camera.lookAt(stage.camera.position.clone().add(look));
  stage.carrySky(up);
  return { up, fwd };
}

let mode: 'ground' | 'space' = 'ground';
let focus = new THREE.Vector3();
if (q.get('mode') === 'space') {
  mode = 'space';
  const s = new THREE.Vector3(...world.layout.spawn);
  const f = new THREE.Vector3(...world.layout.spawnForward);
  const dist = num('dist', 70);
  const top = new THREE.Vector3(...world.layout.trees[0].dir);
  const side = f.clone().negate().addScaledVector(top, f.dot(top)).normalize();
  stage.camera.position.copy(side).addScaledVector(top, num('lift', 0.12)).normalize().multiplyScalar(dist);
  stage.camera.up.copy(top);
  stage.camera.lookAt(0, 0, 0);
  stage.orbit.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().addScaledVector(side, 0.28).addScaledVector(new THREE.Vector3().crossVectors(top, side), 0.2).normalize());
  stage.camera.fov = num('fov', 45);
  stage.camera.updateProjectionMatrix();
  engine.shadowRange = 26;
  focus = stage.camera.position.clone().normalize().multiplyScalar(20);
} else {
  const v = view(num('f', 0), num('r', 0), num('h', 0.95), num('yaw', 0), num('pitch', -8));
  focus = stage.camera.position.clone().addScaledVector(v.fwd, 6);
}

const target = q.get('target');
if (target) {
  const L = world.clovers.lucky;
  let point = new THREE.Vector3(...L.pos);
  if (target !== 'lucky') {
    // Let the world run a moment so that creatures take up their places.
    for (let i = 0; i < 40; i++) stage.update(0.05, 'ground');
    const spawnPoint = new THREE.Vector3(...world.terrain.point(world.layout.spawn, 0.3));
    const obj = stage.insects.sample(target as any, spawnPoint)!;
    point = obj.position.clone();
  }
  const up = point.clone().normalize();
  const fw = new THREE.Vector3(...world.layout.spawnForward);
  fw.addScaledVector(up, -fw.dot(up)).normalize().applyAxisAngle(up, (num('yaw', 0) * Math.PI) / 180);
  const d = num('dist', 0.42);
  const el = (num('el', 52) * Math.PI) / 180;
  const aim = point.clone().addScaledVector(up, target === 'lucky' ? 0.09 : 0);
  stage.camera.position.copy(aim).addScaledVector(up, Math.sin(el) * d).addScaledVector(fw, -Math.cos(el) * d);
  stage.camera.up.copy(up);
  stage.camera.lookAt(aim);
  stage.camera.fov = num('fov', 55);
  stage.camera.updateProjectionMatrix();
  stage.carrySky(up);
  focus = point.clone();
  engine.shadowRange = num('range', 2.5);
  stage.clovers.invalidate();
}

const frames = num('frames', 3);
let t0 = performance.now();
for (let i = 0; i < frames; i++) {
  stage.update(i === 0 && !target ? num('time', 7) : target ? 0.0001 : 0.05, mode);
  stage.render(focus);
}
const gl = engine.renderer.getContext();
gl.finish();
(window as any).__info = {
  ms: performance.now() - t0,
  tris: engine.renderer.info.render.triangles,
  calls: engine.renderer.info.render.calls,
  clovers: stage.clovers.visibleCount,
  name: world.name,
  theme: world.theme.id,
};
(window as any).__ready = true;
(window as any).__themes = THEMES.map((t) => t.id);

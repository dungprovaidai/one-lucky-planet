// Pixel-exact selection: the neighbourhood of the pointer is redrawn with each
// clover wearing its identity as a colour, using the very same vertex shaders.
import * as THREE from 'three';

const SIZE = 9;

export class Picker {
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private pixels = new Uint8Array(SIZE * SIZE * 4);

  /**
   * Returns the clover key under (x, y), given in CSS pixels, or 0.
   * `slack` widens the search by that many CSS pixels for fingertips.
   */
  pick(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, x: number, y: number, width: number, height: number, slack = 0): number {
    const restoreMat: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    const hidden: THREE.Object3D[] = [];
    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh & THREE.Points;
      if (!mesh.isMesh && !mesh.isPoints) return;
      const pm = mesh.userData.pickMaterial as THREE.Material | undefined;
      if (pm && !mesh.userData.noPick) {
        restoreMat.push([mesh, mesh.material]);
        mesh.material = pm;
      } else hidden.push(mesh);
    });
    for (const o of hidden) o.visible = false;

    const prevColour = new THREE.Color();
    renderer.getClearColor(prevColour);
    const prevAlpha = renderer.getClearAlpha();
    // One CSS pixel per texel, centred on the pointer.
    camera.setViewOffset(width, height, x - SIZE / 2, y - SIZE / 2, SIZE, SIZE);
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(this.target, 0, 0, SIZE, SIZE, this.pixels);
    renderer.setRenderTarget(null);
    renderer.setClearColor(prevColour, prevAlpha);
    camera.clearViewOffset();

    for (const o of hidden) o.visible = true;
    for (const [mesh, mat] of restoreMat) mesh.material = mat;

    const centre = (SIZE - 1) / 2;
    const reach = Math.min(centre, Math.max(0, slack));
    let best = 0;
    let bestDist = Infinity;
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const d = Math.hypot(i - centre, j - centre);
        if (d > reach + 0.01 || d >= bestDist) continue;
        const o = (j * SIZE + i) * 4;
        const key = this.pixels[o] + this.pixels[o + 1] * 256 + this.pixels[o + 2] * 65536;
        if (key) {
          best = key;
          bestDist = d;
        }
      }
    }
    return best;
  }
}

// Procedural PBR texture sets (albedo, normal, roughness, ambient occlusion). Nothing to download.
import * as THREE from 'three';
import { noise } from './world.js';

// Noise that wraps at the texture edge, so tiles meet without seams.
function tiled(u, v, f, seed) {
  const x = u * f, y = v * f;
  const a = noise(x + seed, y + seed), b = noise(x - f + seed, y + seed), c = noise(x + seed, y - f + seed), d = noise(x - f + seed, y - f + seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function texture(size, fill, color = false) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, [r, g, b] = fill(x, y);
    image.data[i] = r; image.data[i + 1] = g; image.data[i + 2] = b; image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// sample(u, v) returns { color:[r,g,b], height:0..1, rough:0..1, ao:0..1 }
function pbr(size, bump, sample) {
  const data = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.push(sample(x / size, 1 - y / size));
  const at = (x, y) => data[((y + size) % size) * size + ((x + size) % size)];
  const grey = v => [v * 255, v * 255, v * 255];
  const rough = texture(size, (x, y) => [at(x, y).ao * 255, at(x, y).rough * 255, 0]);   // R = occlusion, G = roughness
  return {
    map: texture(size, (x, y) => at(x, y).color, true),
    normalMap: texture(size, (x, y) => {
      const dx = (at(x - 1, y).height - at(x + 1, y).height) * bump, dy = (at(x, y + 1).height - at(x, y - 1).height) * bump;
      const l = Math.hypot(dx, dy, 1);
      return grey(0).map((_, k) => ([dx, dy, 1][k] / l * .5 + .5) * 255);
    }),
    roughnessMap: rough, aoMap: rough
  };
}
const mix = (c, k) => c.map(v => Math.max(0, Math.min(255, v * k)));

export function asphalt() {
  return pbr(512, .7, (u, v) => {
    const grain = tiled(u, v, 160, 3), blotch = tiled(u, v, 6, 11);
    const track = Math.max(...[.14, .36, .64, .86].map(c => Math.exp(-(((u - c) / .045) ** 2))));   // tyre wear
    const patch = u > .58 && u < .88 && v > .2 && v < .42 ? 1 : 0;
    const crack = Math.abs(tiled(u, v, 9, 40) - .5) < .004 && tiled(u, v, 4, 8) > .68 ? 1 : 0;
    const shade = (62 + (grain - .5) * 30 + (blotch - .5) * 20 - track * 9 - patch * 7 - crack * 12);
    return { color: [shade, shade + 1, shade + 4], height: grain * .7 - crack, rough: .93 - track * .16 - patch * .05, ao: 1 - crack * .5 };
  });
}
export function ground() {    // near-white detail that is tinted by the terrain colours
  return pbr(256, 1.6, (u, v) => {
    const a = tiled(u, v, 48, 5), b = tiled(u, v, 9, 21), k = .72 + a * .4 + (b - .5) * .25;
    return { color: mix([222, 226, 214], k), height: a, rough: .97, ao: .8 + a * .2 };
  });
}
export function rock() {
  return pbr(256, 4, (u, v) => {
    const a = tiled(u, v, 7, 2), b = tiled(u, v, 30, 9), h = a * .7 + b * .3;
    return { color: mix([150, 146, 138], .6 + h * .75), height: h, rough: .88, ao: .55 + h * .45 };
  });
}
export function plaster() {   // house walls: faint boards and weathering
  return pbr(256, 1.5, (u, v) => {
    const groove = (v * 16) % 1 < .08 ? 1 : 0, n = tiled(u, v, 40, 14), stain = tiled(u, v, 5, 33);
    return { color: mix([238, 236, 230], .86 + n * .2 + (stain - .5) * .16 - groove * .18), height: n * .2 - groove, rough: .9, ao: 1 - groove * .35 };
  });
}
export function roofTile() {
  return pbr(256, 3, (u, v) => {
    const row = (v * 10) % 1, col = Math.abs(((u * 14) % 1) - .5) * 2, h = row * .6 + (1 - col * col) * .4;
    return { color: mix([205, 208, 214], .55 + h * .55 + (tiled(u, v, 30, 4) - .5) * .2), height: h, rough: .62, ao: .6 + row * .4 };
  });
}
export function concrete() {
  return pbr(256, 1.5, (u, v) => {
    const n = tiled(u, v, 60, 17), s = tiled(u, v, 4, 27), seam = (u * 4) % 1 < .02 ? 1 : 0;
    return { color: mix([172, 170, 162], .82 + n * .24 + (s - .5) * .3 - seam * .25), height: n * .4 - seam, rough: .9, ao: 1 - seam * .4 };
  });
}
export function waterNormals() {
  return pbr(256, 7, (u, v) => ({ color: [0, 0, 0], height: tiled(u, v, 12, 1) * .65 + tiled(u, v, 31, 6) * .35, rough: 0, ao: 1 })).normalMap;
}
// Soft-edged cut-outs for grass tufts, flowers and clouds.
export function sprite(size, draw) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; return t;
}

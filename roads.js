// Road furniture and markings in the Japanese style: pavements, painted words, bend warnings,
// reflective studs and overhead direction signs. Everything is merged by environment.js.
import * as THREE from 'three';
import * as W from './world.js';

const standard = options => new THREE.MeshStandardMaterial({ roughness: .85, ...options });
function picture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// Paint that sits on the asphalt: only the drawn pixels show.
const marking = (w, h, draw) => standard({ map: picture(w, h, draw), alphaTest: .35, polygonOffset: true, polygonOffsetFactor: -3 });
const words = (text, color, size) => marking(256, 512, (g, w, h) => {
  g.fillStyle = color; g.font = `900 ${size}px "Noto Serif JP",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const step = h / text.length;
  text.forEach((letter, i) => {          // stretched along the road, as real road lettering is
    g.save(); g.translate(w / 2, step * (i + .5)); g.scale(1, step / size); g.fillText(letter, 0, 0, w); g.restore();
  });
});

export function buildRoads({ batch, ribbon, glow }) {
  const at = (x, y, z, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
  const flatPlane = (w, l) => new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // ---------- Pavements with kerbs and the yellow guide strip ----------
  const paving = standard({ map: picture(256, 256, (g, s) => {
    g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) {
      g.fillStyle = `hsl(40,6%,${66 + ((i * 7 + j * 5) % 6)}%)`; g.fillRect(i * s / 6 + 1, j * s / 8 + 1, s / 6 - 2, s / 8 - 2);
    }
    g.fillStyle = '#e0b52e'; g.fillRect(s / 2 - 12, 0, 24, s);          // tactile paving for the blind
    g.fillStyle = '#b8901c'; for (let x = -7; x <= 7; x += 7) g.fillRect(s / 2 + x - 1, 0, 2, s);
  }) });
  const kerb = standard({ color: 0xd6d3ca });
  for (const p of W.SIDEWALKS) {
    const alongZ = p.d > p.w, length = alongZ ? p.d : p.w, wide = alongZ ? p.w : p.d, turn = alongZ ? 0 : Math.PI / 2;
    batch(flatPlane(wide, length), paving, { matrix: at(p.x, .1, p.z, turn) });
    const off = -p.side * (wide / 2 - .1);          // the kerb is on the road's side
    batch(box(.22, .16, length), kerb, { matrix: at(p.x + (alongZ ? off : 0), .06, p.z + (alongZ ? 0 : off), turn) });
  }

  // ---------- Coin parking ----------
  const slab = standard({ color: 0x4a4d52, roughness: .95 }), white = standard({ color: 0xe8e6df }), stopper = standard({ color: 0xd9a636 });
  const sign = standard({ map: picture(128, 192, (g, w, h) => {
    g.fillStyle = '#17519c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 100px Merriweather,serif'; g.fillText('P', w / 2, 70); g.font = '900 34px "Noto Serif JP",serif'; g.fillText('駐車場', w / 2, 155, w - 8);
  }), side: THREE.DoubleSide });
  const machine = standard({ color: 0xf0b428, roughness: .5 }), screen = standard({ color: 0x1c2b36, roughness: .2 }), pole = standard({ color: 0x8c9095, metalness: .6 });
  for (const [n, lot] of W.PARKING.entries()) {
    const drive = W.DRIVES[n], face = lot.face;
    const put = (geometry, material, x, y, z) => batch(geometry, material, { matrix: at(x, y, z) });
    put(flatPlane(lot.w, lot.d), slab, lot.x, .03, lot.z);
    put(flatPlane(drive.w, drive.d), slab, drive.x, .036, drive.z);
    // Edge lines down the driveway, and an arrow in.
    for (const side of [-2.25, 2.25]) put(flatPlane(drive.w - 3.5, .12), white, drive.x - face * 1.2, .05, drive.z + side);
    for (const z of [...lot.bays.map(z => z - 1.4), lot.bays.at(-1) + 1.4]) put(flatPlane(5, .12), white, lot.x - face * 2.6, .045, z);
    for (const z of lot.bays) put(box(.25, .12, 1.5), stopper, lot.x - face * 4.9, .08, z);
    // A low wall closes the back of the lot.
    put(box(.2, .7, lot.d), pole, lot.x - face * 5.3, .35, lot.z);
    const m = lot.machine;
    put(box(.5, 1.3, .7), machine, m.x, .65, m.z); put(box(.52, .3, .45), screen, m.x, 1, m.z);
    const s = drive.sign;
    put(box(.12, 3, .12), pole, s.x, 1.5, s.z); put(new THREE.PlaneGeometry(.9, 1.35), sign, s.x, 3.4, s.z);
  }

  // ---------- Painted words and symbols ----------
  const stop = words(['止', 'ま', 'れ'], '#eeeae0', 190);
  const diamond = marking(128, 384, (g, w, h) => {
    g.strokeStyle = '#eeeae0'; g.lineWidth = 14; g.beginPath(); g.moveTo(w / 2, 12); g.lineTo(w - 14, h / 2); g.lineTo(w / 2, h - 12); g.lineTo(14, h / 2); g.closePath(); g.stroke();
  });
  const limits = { 50: words(['5', '0'], '#e8a62c', 230), 40: words(['4', '0'], '#e8a62c', 230) };
  // Put a marking in the left lane, `back` metres before (x, z) for a driver going (dx, dz).
  const paint = (material, x, z, dx, dz, back, w, l) =>
    batch(flatPlane(w, l), material, { matrix: at(x - dx * back + dz * 3, .047, z - dz * back - dx * 3, Math.atan2(-dx, -dz)) });
  for (const [xs, zs] of [[W.GRID, W.GRID], [W.CITY.xs, W.CITY.zs]]) for (const x of xs) for (const z of zs) {
    for (const dx of [1, -1]) if (x - dx * 40 > xs[0] && x - dx * 40 < xs.at(-1)) paint(stop, x, z, dx, 0, 15, 2, 5);
    for (const dz of [1, -1]) if (z - dz * 40 > zs[0] && z - dz * 40 < zs.at(-1)) for (const back of [22, 34]) paint(diamond, x, z, 0, dz, back, 1.3, 4.5);
  }
  for (const x of W.GRID) { paint(limits[50], x, 160, 0, -1, 0, 1.6, 4.5); paint(limits[40], x, -160, 0, 1, 0, 1.6, 4.5); paint(limits[40], x, 0, 0, -1, 25, 1.6, 4.5); }

  const lid = standard({ map: picture(128, 128, (g, s) => {
    g.fillStyle = '#3b3d40'; g.beginPath(); g.arc(s / 2, s / 2, 62, 0, 7); g.fill(); g.strokeStyle = '#6d7075'; g.lineWidth = 5;
    for (const r of [58, 40, 20]) { g.beginPath(); g.arc(s / 2, s / 2, r, 0, 7); g.stroke(); }
    for (let a = 0; a < 7; a += Math.PI / 4) { g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + Math.cos(a) * 55, s / 2 + Math.sin(a) * 55); g.stroke(); }
  }), metalness: .6, roughness: .5, alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const v of W.GRID) for (let z = -215; z < 240; z += 47) batch(flatPlane(.9, .9), lid, { matrix: at(v + (z % 2 ? 2.2 : -3.8), .04, z) });

  // ---------- Passes and coast: chevron boards, reflective studs ----------
  const chevron = left => standard({ map: picture(256, 192, (g, w, h) => {
    g.fillStyle = '#f2c21a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#15171a'; g.lineWidth = 34;
    for (const x of [62, 138]) { g.beginPath(); g.moveTo(left ? x + 55 : x, 24); g.lineTo(left ? x : x + 55, h / 2); g.lineTo(left ? x + 55 : x, h - 24); g.stroke(); }
  }) });
  const arrows = { left: chevron(true), right: chevron(false) };
  // Anti-slip paint: red bands across each lane, edged in cream, closer together nearer the bend.
  const grip = standard({ map: picture(128, 128, (g, w, h) => {
    g.fillStyle = '#a2412f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { g.fillStyle = ['#b9533c', '#8a3427', '#c06a4e'][i % 3]; g.fillRect(i * 53 % w, i * 97 % 131 % h, 2, 2); }
    g.fillStyle = '#e9dcc0'; g.fillRect(0, 0, w, 11); g.fillRect(0, h - 11, w, 11);
  }), roughness: .95 });
  const post = standard({ color: 0x8c9095, metalness: .6, roughness: .45 });
  const amberEye = glow('#ffab1a', 1.8), whiteEye = glow('#e8f2ff', 1.4);
  const stud = box(.16, .05, .22);

  const winding = [{ path: W.TOUGE, heights: W.TOUGE_HEIGHT, lift: .056 }, { ...W.HILLS[1], lift: .056 }, { path: W.CURVES[0].path, lift: .044 }];
  for (const { path, heights = path.map(() => 0), lift } of winding) {
    const n = path.length;
    const direction = i => { const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, n - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const yaw = i => { const [dx, dz] = direction(i); return Math.atan2(-dx, -dz); };
    const turning = path.map((_, i) => { const d = yaw(Math.min(i + 3, n - 1)) - yaw(Math.max(i - 3, 0)); return Math.atan2(Math.sin(d), Math.cos(d)); });
    const sharp = turning.map(d => Math.abs(d) > .42);
    const along = [0];
    for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const pointAt = d => {
      let i = 1; while (i < n - 1 && along[i] < d) i++;
      const t = (d - along[i - 1]) / (along[i] - along[i - 1] || 1), mix = (a, b) => a + (b - a) * t;
      return [[mix(path[i - 1][0], path[i][0]), mix(path[i - 1][1], path[i][1])], mix(heights[i - 1], heights[i])];
    };
    const painted = [];
    // `from` is the edge of the bend; `way` is -1 on the approach and +1 beyond the exit.
    const bands = (from, way) => {
      for (let k = 0, d = 2; k < 8; k++, d += 2.4 + k * .35) {
        const near = from + way * d, far = near + way * 1.5, lo = Math.min(near, far), hi = Math.max(near, far);
        if (lo < 0 || hi > along[n - 1] || painted.some(s => Math.abs(s - lo) < 2.2)) continue;
        painted.push(lo);
        const [a, ha] = pointAt(lo), [b, hb] = pointAt(hi);
        for (const [left, right] of [[-4.7, -.5], [.5, 4.7]]) batch(ribbon([a, b], [ha, hb], left, right, lift + .004, hi - lo), grip);
      }
    };
    for (let i = 1; i < n; i++) {
      if (!sharp[i] || sharp[i - 1]) continue;
      let end = i; while (end < n - 1 && sharp[end + 1]) end++;
      if (end - i < 2) continue;
      bands(along[i], -1); bands(along[end], 1);
      for (let k = i; k <= end; k += 2) {
        const [dx, dz] = direction(k), out = turning[k] > 0 ? 1 : -1;            // a left-hand bend has its outside on the right
        const x = path[k][0] - dz * 8.4 * out, z = path[k][1] + dx * 8.4 * out;
        if (W.distanceToRoad(x, z) < 7.6) continue;
        const ground = W.heightAt(x, z), y = Math.max(ground, heights[k]) + 1.5;
        batch(box(.1, y - ground, .1), post, { matrix: at(x, (y + ground) / 2, z) });
        batch(new THREE.PlaneGeometry(1.2, .9), turning[k] > 0 ? arrows.left : arrows.right, { matrix: at(x, y, z, yaw(k)) });
        batch(new THREE.PlaneGeometry(1.2, .9), turning[k] > 0 ? arrows.right : arrows.left, { matrix: at(x, y, z, yaw(k) + Math.PI) });
      }
    }
    for (let i = 2; i < n - 2; i += 2) {
      const [dx, dz] = direction(i), turn = yaw(i);
      for (const off of [-5.25, 5.25]) batch(stud, whiteEye, { matrix: at(path[i][0] - dz * off, heights[i] + lift + .03, path[i][1] + dx * off, turn) });
      if (i % 3 === 2) batch(stud, amberEye, { matrix: at(path[i][0], heights[i] + lift + .03, path[i][1], turn) });
    }
  }
  // Studs down the middle of the expressway.
  for (const path of [W.CURVES[3].path, W.CURVES[4].path]) for (let i = 3; i < path.length - 3; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], turn = Math.atan2(ax - bx, az - bz);
    batch(stud, amberEye, { matrix: at((ax + bx) / 2, .06, (az + bz) / 2, turn) });
  }

  // ---------- Blue overhead direction signs ----------
  const board = (top, bottom) => {
    const map = picture(768, 256, (g, w, h) => {
      g.fillStyle = '#17519c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 100px "Noto Serif JP",serif'; g.fillText(top, w / 2, 90, w - 60);
      g.font = '700 56px Merriweather,serif'; g.fillText(bottom, w / 2, 190, w - 60);
    });
    return standard({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .12 });
  };
  const boards = { Shinminato: board('新港　↑', 'Shinminato'), Sapporo: board('札幌　↑', 'Sapporo') };
  const back = standard({ color: 0x6d747b, metalness: .5 });
  for (const g of W.GANTRIES) {
    const turn = Math.atan2(-g.dx, -g.dz), span = g.half + 2;
    for (const side of [-1, 1]) batch(box(.35, 7, .35), post, { matrix: at(g.x - g.dz * span * side, 3.5, g.z + g.dx * span * side), shadow: true });
    batch(box(span * 2, .3, .3), post, { matrix: at(g.x, 6.9, g.z, turn) });
    // The board hangs over the left lane, the side this driver is on.
    const x = g.x + g.dz * g.half / 2, z = g.z - g.dx * g.half / 2;
    batch(new THREE.PlaneGeometry(6.6, 2.2), boards[g.to], { matrix: at(x - g.dx * .2, 5.9, z - g.dz * .2, turn) });
    batch(new THREE.PlaneGeometry(6.6, 2.2), back, { matrix: at(x - g.dx * .18, 5.9, z - g.dz * .18, turn + Math.PI) });
  }
}

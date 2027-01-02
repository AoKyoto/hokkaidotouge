// The built-up world: houses, shops, temples, shrines, churches, government hall, landmarks,
// rice fields, subway entrances and the little railway. Footprints match the hitboxes in world.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as W from './world.js';
import * as T from './textures.js';

// Shop names are made up.
const SHOP_STYLES = [
  ['コンビニ きたほし', '#1f6fb2', '#ffffff'], ['麺屋 雪国', '#a8262b', '#fff4dc'], ['鮨 北海', '#22303f', '#f2e3bd'], ['喫茶 しろくま', '#5b3f2e', '#f7ecd8'],
  ['みやげ処 大通', '#1f6a4a', '#ffffff'], ['こぐまベーカリー', '#c9862c', '#3a2412'], ['藤書店', '#4d3a78', '#ffffff'], ['スープカレー 灯', '#d4532a', '#fff6e0'],
  ['湯処 ゆきの湯', '#1d4f63', '#eaf6f8'], ['ローゾン風マート', '#2b7fc4', '#ffffff'], ['セブン星ストア', '#e9e6dd', '#c2362b'], ['ドン・キタキツネ', '#f4c61f', '#1d1d1d'],
  ['駄菓子 なつかし堂', '#7a4a2a', '#ffe9b0'], ['電器の北斗', '#c42b35', '#ffffff'], ['花屋 すずらん', '#6c9a52', '#ffffff'], ['ジンギスカン 羊々', '#3a1f1a', '#ffd9a0'],
  ['レトロ喫茶 昭和', '#6b2f38', '#f6e2b3'], ['牧場ソフト 白樺', '#f3f1e8', '#2f6b8a']
];

export function buildJapan(scene, env) {
  const root = new THREE.Group();
  const materials = new Map();
  const m = (color, options = {}) => {
    const key = color + JSON.stringify(options, (k, v) => v && v.isTexture ? v.uuid : v);
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness: .85, ...options }));
    return materials.get(key);
  };
  const glow = (color, strength, options = {}) => {
    const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: .6, ...options });
    env.night.push([material, strength]); return material;
  };
  // Painted signs with lettering, lit after dark.
  const painted = new Map();
  const paint = (key, w, h, draw) => {
    if (!painted.has(key)) {
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      draw(canvas.getContext('2d'), w, h);
      const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
      const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: .6 });
      env.night.push([material, .85]); painted.set(key, material);
    }
    return painted.get(key);
  };
  const font = size => `700 ${size}px "Noto Serif JP", "Noto Sans JP", "Hiragino Mincho ProN", "Yu Mincho", Meiryo, serif`;
  const lettering = (text, background, ink, width, height, vertical = false) => {
    const material = paint([text, background, vertical].join('|'), vertical ? 96 : 512, vertical ? 448 : 96, (g, w, h) => {
      g.fillStyle = background; g.fillRect(0, 0, w, h);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (vertical) {
        const chars = [...text.replace(/ /g, '')], step = Math.min(64, 420 / chars.length);
        g.font = font(step * .9); chars.forEach((c, i) => g.fillText(c === 'ー' ? '｜' : c, 48, 224 + (i - (chars.length - 1) / 2) * step));
      } else { g.font = font(56); g.fillText(text, 256, 52, 480); }
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  };
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const pole = new THREE.CylinderGeometry(1, 1, 1, 8);
  const group = (x, z, turn = 0, y = 0, parent = root) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = turn; parent.add(g); return g; };
  const put = (parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); parent.add(mesh); return mesh;
  };
  const box = (parent, material, x, y, z, w, h, d) => put(parent, unit, material, x, y, z, w, h, d);
  const post = (parent, material, x, y, z, radius, height) => put(parent, pole, material, x, y, z, radius, height, radius);
  const sign = (parent, mesh, x, y, z, turn = 0) => { mesh.position.set(x, y, z); mesh.rotation.y = turn; parent.add(mesh); return mesh; };

  // A tiled hip roof with upturned eaves, and a gable (A-frame) roof.
  const hipGeometry = (() => {
    const g = new THREE.CylinderGeometry(.22, 1, 1, 4, 6, true).rotateY(Math.PI / 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + .5, x = p.getX(i), z = p.getZ(i);
      const radius = Math.hypot(x, z), curved = .22 + .78 * (1 - y) ** 1.7, corner = y < .01 ? 1.08 : 1;
      p.setXYZ(i, x / radius * curved * corner * Math.SQRT2, y + (y < .01 ? .1 : 0), z / radius * curved * corner * Math.SQRT2);
    }
    g.computeVertexNormals(); return g;
  })();
  const gableGeometry = (() => {
    const A = [-.5, 0, -.5], B = [.5, 0, -.5], C = [0, 1, -.5], D = [-.5, 0, .5], E = [.5, 0, .5], F = [0, 1, .5];
    const faces = [[A, D, F], [A, F, C], [E, B, C], [E, C, F], [B, A, C], [D, E, F]];
    const uvs = [[0, 0, 1, 0, 1, 1], [0, 0, 1, 1, 0, 1], [0, 0, 1, 0, 1, 1], [0, 0, 1, 1, 0, 1], [0, 0, 1, 0, .5, 1], [0, 0, 1, 0, .5, 1]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(2), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2));
    g.computeVertexNormals(); return g;
  })();

  const tileSet = T.roofTile(); for (const t of Object.values(tileSet)) t.repeat.set(5, 3);
  const plasterSet = T.plaster();
  const tiles = m(0x55616e, { ...tileSet, side: THREE.DoubleSide, metalness: .2, roughness: .65 });
  const copper = m(0x5f9d88, { ...tileSet, side: THREE.DoubleSide });
  const redTiles = m(0xb0483a, { ...tileSet, side: THREE.DoubleSide });
  const thatch = m(0x8a7650, { ...T.rock(), side: THREE.DoubleSide, roughness: 1 });
  const plaster = m(0xf0ebdd, plasterSet), brick = m(0xa64c3a, plasterSet), cream = m(0xd9c7a3, plasterSet);
  const red = m(0xc1301f, { roughness: .55 }), white = m(0xf1ede2), dark = m(0x2b2320), wood = m(0x7a5638), darkWood = m(0x4a3122), stone = m(0x9b9a92), gold = m(0xd4ad52, { metalness: .8, roughness: .35 });
  const steel = m(0xbfc4c6, { metalness: .75, roughness: .4 });
  const paper = glow(0xfff0cf, 1.4), lantern = glow(0xd8432c, 1.4), glass = glow(0xffd79a, .85, { color: 0x49606d, roughness: .15, metalness: .45 });
  const roof = (parent, y, w, d, h, material = tiles) => {
    put(parent, hipGeometry, material, 0, y, 0, w / 2, h, d / 2);
    box(parent, dark, 0, y + h, 0, w * .26, .35, d * .2);
  };

  // ---------- Traditional houses (fronts face south) ----------
  for (const b of W.BUILDINGS) {
    const g = group(b.x, b.z), { w, d } = b, z = d / 2;
    if (b.style === 'machiya') {
      box(g, [darkWood, wood, cream][b.color % 3], 0, 3, -.2, w - 1, 6, d - 1);
      for (let x = -w / 2 + 1.2; x <= w / 2 - 1.2; x += .55) box(g, darkWood, x, 1.5, z - .6, .16, 2.6, .18);   // koshi lattice
      box(g, paper, 0, 1.5, z - .72, w - 2.2, 2.4, .06);
      const eave = box(g, tiles, 0, 3.35, z - .1, w + .4, .18, 1.8); eave.rotation.x = .3;
      for (let x = -w / 2 + 2; x <= w / 2 - 2; x += 3) box(g, glass, x, 4.7, z - .66, 1.9, 1.3, .08);
      put(g, gableGeometry, tiles, 0, 6, -.2, d + .4, Math.min(3.4, d * .24), w + .6).rotation.y = Math.PI / 2;
      for (let k = 0; k < 4; k++) box(g, m(0x2f4466), -1.2 + k * .8, 2.55, z - .45, .7, .9, .05);
    } else if (b.style === 'kaoku') {
      box(g, stone, 0, .3, 0, w, .6, d);
      box(g, wood, 0, .75, 0, w - .6, .3, d - .6);                                    // engawa veranda
      box(g, plaster, 0, 2.4, -.6, w - 3, 3, d - 3.4);
      for (let x = -w / 2 + 2.6; x <= w / 2 - 2.6; x += 2.1) { box(g, paper, x, 2.15, z - 2.25, 1.9, 2.4, .08); box(g, darkWood, x, 2.15, z - 2.19, .08, 2.4, .05); }
      for (let x = -w / 2 + .6; x <= w / 2 - .5; x += (w - 1.2) / 4) post(g, darkWood, x, 2.3, z - .6, .13, 3);
      roof(g, 3.8, w + 1.6, d + 1.6, 2.9, b.color % 2 ? tiles : copper);
    } else if (b.style === 'dojo') {
      box(g, stone, 0, .35, 0, w, .7, d);
      box(g, plaster, 0, 2.8, 0, w - 2, 4.2, d - 2);
      for (let x = -w / 2 + 1; x <= w / 2 - 1; x += (w - 2) / 6) box(g, darkWood, x, 2.8, z - .93, .32, 4.4, .22);   // exposed timber frame
      for (const y of [1, 3.2, 4.8]) box(g, darkWood, 0, y, z - .92, w - 1.8, .28, .24);
      for (let x = -5; x <= 5; x += 2.5) box(g, paper, x, 2.1, z - .96, 2.2, 2, .05);
      roof(g, 4.9, w + 2.4, d + 2.4, 4.6);
      sign(g, lettering(['剣道場 雪心館', '柔道場 北辰館', '弓道場 白鷺'][b.color % 3], '#3a2416', '#f0d999', 5, 1), 0, 4.1, z - .76);
    } else {                                                                           // gassho farmhouse
      box(g, stone, 0, .25, 0, w - 1, .5, d - 1);
      box(g, darkWood, 0, 1.9, 0, w - 3, 3, d - 2);
      for (let x = -w / 2 + 3; x <= w / 2 - 3; x += 2.4) box(g, paper, x, 1.7, d / 2 - .96, 1.6, 1.6, .06);
      put(g, gableGeometry, thatch, 0, 2.9, 0, w, Math.min(9, w * .52), d);
      for (const side of [-1, 1]) { box(g, paper, 0, 4.4, side * (d / 2 + .02), 2.4, 1.1, .06); box(g, darkWood, 0, 4.4, side * (d / 2 + .06), .12, 1.1, .05); }
    }
  }

  // ---------- Shops ----------
  for (const s of W.SHOPS) {
    const [name, background, ink] = s.chicken ? ['北のザンギ FRIED CHICKEN', '#b3201f', '#ffffff'] : SHOP_STYLES[s.kind % SHOP_STYLES.length];
    const g = group(s.x, s.z, s.face > 0 ? 0 : Math.PI);      // local +X is the shop front
    const old = s.kind % 3 === 0;
    box(g, [cream, darkWood, plaster, brick, wood][s.kind % 5], -.4, 3.1, 0, 8.6, 6.2, 12.4);
    if (old) { const r = put(g, gableGeometry, tiles, -.4, 6.2, 0, 9.4, 2.2, 13); r.rotation.y = 0; }
    else box(g, m(0x3a4047), -.4, 6.35, 0, 9, .35, 12.8);
    box(g, glass, 3.95, 1.45, -1.9, .1, 2.5, 7.4);
    for (let z = -5.6; z <= 1.8; z += 1.85) box(g, dark, 4.02, 1.45, z, .08, 2.6, .12);
    box(g, dark, 3.95, 1.3, 3.9, .1, 2.6, 2.4);
    for (let k = 0; k < 5; k++) box(g, m(background), 4.06, 2.35, 2.9 + k * .5, .05, .8, .43);   // noren curtain
    box(g, m(background), 4.45, 3.05, -.2, 1.1, .12, 11.6).rotation.z = -.28;
    sign(g, lettering(name, background, ink, 10.8, 1.45), 3.97, 4.05, 0, Math.PI / 2);
    for (let z = -4; z <= 4; z += 2.7) box(g, glass, 3.93, 5.35, z, .08, .9, 1.8);
    const label = name.split(' ')[0];
    sign(g, lettering(label, background, ink, .85, 3.8, true), 4.75, 4.6, -6.1);
    sign(g, lettering(label, background, ink, .85, 3.8, true), 4.75, 4.6, -6.12, Math.PI);
    if (s.chicken) {
      // A drumstick sign on the roof (zangi is Hokkaido's fried chicken).
      const art = paint('drumstick', 256, 256, (c, w) => {
        c.fillStyle = '#fff4dc'; c.beginPath(); c.arc(w / 2, w / 2, 124, 0, 7); c.fill();
        c.lineWidth = 14; c.strokeStyle = '#b3201f'; c.stroke();
        c.strokeStyle = '#e9dfc8'; c.lineWidth = 26; c.lineCap = 'round'; c.beginPath(); c.moveTo(134, 128); c.lineTo(190, 184); c.stroke();
        c.fillStyle = '#c9781f'; c.beginPath(); c.ellipse(103, 98, 66, 50, Math.PI / 4, 0, 7); c.fill();
        c.fillStyle = '#e39a36'; for (const [x, y, r] of [[80, 76, 13], [112, 88, 10], [94, 112, 11], [128, 116, 8]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
      });
      art.alphaTest = .5;
      for (const [x, turn] of [[3.06, Math.PI / 2], [2.94, -Math.PI / 2]]) sign(g, new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), art), x, old ? 10 : 8.4, 0, turn);
      box(g, dark, 3, old ? 8 : 7.2, 0, .1, 2.4, .25);
    }
    if (s.kind % 2) for (const z of [2.4, 5.6]) put(g, new THREE.SphereGeometry(.3, 8, 8), lantern, 4.6, 2.6, z, 1, 1.35, 1);
  }

  // ---------- Vending machines ----------
  const drinks = ['#c8262c', '#1c5fb8', '#f2f2ee', '#1d7a4d'];
  const vendingFront = k => paint('vending' + k, 128, 224, (g, w, h) => {
    g.fillStyle = drinks[k]; g.fillRect(0, 0, w, h);
    g.fillStyle = '#eef6fb'; g.fillRect(8, 10, 112, 126);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
      g.fillStyle = ['#d8352a', '#2f8f46', '#f0a51e', '#2563b0', '#5b3a24', '#e8e8e8'][(i + row * 2 + k) % 6]; g.fillRect(12 + i * 18, 18 + row * 40, 13, 28);
      g.fillStyle = row === 2 ? '#c8262c' : '#1c5fb8'; g.fillRect(12 + i * 18, 49 + row * 40, 13, 4);
    }
    g.fillStyle = '#222'; g.fillRect(20, 184, 88, 26);
    g.fillStyle = k === 2 ? '#c8262c' : '#fff'; g.font = font(17); g.textAlign = 'center'; g.fillText(['つめた〜い', 'あったか〜い', 'お茶と水', '北の恵み'][k], 64, 164);
  });
  W.VENDING.forEach((v, i) => {
    if (!i) return;                       // the first spot uses the detailed vending-machine model
    const g = group(v.x, v.z, v.yaw, W.heightAt(v.x, v.z)), k = i % 4;
    box(g, m(drinks[k], { roughness: .4 }), 0, .98, 0, 1.15, 1.96, .8);
    sign(g, new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.84), vendingFront(k)), 0, 1, .41);
  });

  // ---------- Temples, shrines and torii ----------
  W.TEMPLES.forEach((t, n) => {
    const temple = group(t.x, t.z);
    box(temple, stone, 0, .5, 0, 24, 1, 16);
    box(temple, plaster, 0, 3, 0, 18, 4, 10);
    for (let x = -10; x <= 10; x += 4) for (const z of [-6, 6]) post(temple, red, x, 3, z, .28, 4);
    for (let x = -6; x <= 6; x += 4) box(temple, paper, x, 2.8, 5.05, 2.4, 3, .1);
    roof(temple, 5, 28, 19, 4.6);
    box(temple, gold, -3.4, 9.9, 0, .5, .9, .5); box(temple, gold, 3.4, 9.9, 0, .5, .9, .5);
    const pagoda = group(t.x - 23, t.z + 8);
    box(pagoda, stone, 0, .4, 0, 10, .8, 10);
    for (let k = 0; k < 5; k++) {
      const s = 6.4 - k * .7, y = .8 + k * 3.4;
      box(pagoda, k % 2 ? white : red, 0, y + 1.1, 0, s, 2.2, s);
      put(pagoda, hipGeometry, tiles, 0, y + 2.2, 0, s * .95, 1.3, s * .95);
    }
    post(pagoda, gold, 0, 20, 0, .16, 4);
    const gate = group(t.x, t.z + 42);
    for (const x of [-6, -3.2, 3.2, 6]) post(gate, red, x, 2.4, 0, .35, 4.8);
    box(gate, red, 0, 4.9, 0, 13.4, .6, 2.4);
    roof(gate, 5.2, 17, 6, 2.4);
    sign(gate, lettering(n ? '海光寺' : '雪峰寺', '#2b2320', '#e8c877', 4, .9), 0, 4.9, 1.23);
    box(temple, stone, 0, .03, 25, 6, .06, 34);
  });
  const torii = (x, z, turn, half, height) => {
    const g = group(x, z, turn, W.heightAt(x, z)), r = half > 5 ? .45 : .24;
    for (const side of [-1, 1]) { post(g, red, side * half, height / 2, 0, r, height); post(g, dark, side * half, .3, 0, r * 1.35, .6); }
    box(g, red, 0, height * .78, 0, half * 2 + 1, r * 1.2, r);
    box(g, red, 0, height, 0, half * 2 + 2.4, r * 1.5, r * 1.4);
    box(g, dark, 0, height + r * 1.3, 0, half * 2 + 3.2, r, r * 1.8);
    return g;
  };
  for (const s of W.SHRINES) {
    const shrine = group(s.x, s.z - 8);
    box(shrine, stone, 0, .45, 0, 12, .9, 9);
    box(shrine, wood, 0, 2.3, -.6, 8, 2.8, 6);
    for (let x = -4.5; x <= 4.5; x += 3) post(shrine, red, x, 2.4, 3, .22, 3);
    roof(shrine, 3.8, 14, 11, 3, copper);
    put(shrine, new THREE.TorusGeometry(1.7, .22, 8, 20, Math.PI), m(0xd8c28c), 0, 3.7, 4.4, 1, .35, 1).rotation.z = Math.PI;
    box(shrine, stone, 0, -.4, 20, 5, .06, 31);
    for (let k = 1; k < 4; k++) torii(s.x, s.z + 5 + k * 7, 0, 3.2, 4.2);
  }
  for (const t of W.TORII) {
    const big = t.half > 5, g = torii(t.x, t.z, Math.atan2(t.dx, t.dz), t.half, big ? 8 : 4.2);
    if (big) for (const side of [1, -1]) sign(g, lettering('雪峰神社', '#2b2320', '#e8c877', 3.6, .95), 0, 7.1, side * .3, side > 0 ? 0 : Math.PI);
  }
  for (const l of W.LANTERNS) {
    const g = group(l.x, l.z);
    box(g, stone, 0, .15, 0, .8, .3, .8); post(g, stone, 0, .8, 0, .16, 1.1);
    box(g, paper, 0, 1.55, 0, .45, .45, .45); box(g, stone, 0, 1.88, 0, .95, .2, .95);
  }

  // ---------- Churches ----------
  W.CHURCHES.forEach((c, n) => {
    const g = group(c.x, c.z);
    const walls = n ? cream : plaster;
    box(g, stone, 0, .25, 0, 11, .5, 22);
    box(g, walls, 0, 3.6, -1, 10, 6.4, 18);
    put(g, gableGeometry, n ? redTiles : tiles, 0, 6.8, -1, 11.2, 4.6, 18.8);
    box(g, walls, 0, 6.5, 9, 4.4, 12.4, 4.4);
    put(g, new THREE.ConeGeometry(3.4, 5.5, 4).rotateY(Math.PI / 4), n ? redTiles : copper, 0, 15.4, 9);
    box(g, white, 0, 19.2, 9, .22, 2.2, .22); box(g, white, 0, 19.6, 9, 1.2, .22, .22);
    box(g, darkWood, 0, 1.9, 11.22, 2, 3.2, .08);
    put(g, new THREE.CircleGeometry(1, 16), glass, 0, 9.6, 11.24);
    for (const side of [-1, 1]) for (let z = -8; z <= 5; z += 3.2) { box(g, glass, side * 5.04, 3.6, z, .06, 3, 1.1); put(g, new THREE.CircleGeometry(.55, 12), glass, side * 5.07, 5.1, z).rotation.y = side * Math.PI / 2; }
    sign(g, lettering(n ? '港の聖マリア教会' : '大通キリスト教会', '#f4f0e4', '#3a3a46', 3.8, .7), 0, 4.4, 11.25);
  });

  // ---------- Government hall: red brick with a green dome ----------
  {
    const g = group(W.GOVERNMENT.x, W.GOVERNMENT.z - 6);
    box(g, stone, 0, .6, 0, 46, 1.2, 20);
    box(g, brick, 0, 6, 0, 42, 10, 15);
    box(g, brick, 0, 7, 1.5, 12, 12, 16);
    for (const x of [-18, 18]) { box(g, brick, x, 7, .5, 8, 12, 17); put(g, hipGeometry, copper, x, 13, .5, 4.8, 4, 9.4); }
    put(g, hipGeometry, copper, 0, 11, 0, 22, 4, 8.6);
    post(g, white, 0, 16, 1.5, 3.6, 5);
    put(g, new THREE.SphereGeometry(3.9, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), copper, 0, 18.5, 1.5, 1, 1.25, 1);
    post(g, gold, 0, 24.6, 1.5, .3, 2.6);
    for (const y of [3.4, 7.8]) for (let x = -20; x <= 20; x += 3.35) {
      const front = Math.abs(x) < 6 ? 9.55 : Math.abs(Math.abs(x) - 18) < 4 ? 9.05 : 7.55;
      box(g, white, x, y, front, 1.8, 2.9, .1); box(g, glass, x, y, front + .07, 1.35, 2.45, .05);
    }
    for (const x of [-4.5, -1.6, 1.6, 4.5]) post(g, white, x, 3, 10.2, .35, 5.8);
    box(g, white, 0, 6.2, 10, 11.4, .7, 2);
    sign(g, lettering('北海道庁旧本庁舎風 議事堂', '#5c2a20', '#f3e3b6', 11, 1.2), 0, 11.2, 9.62);
  }

  // ---------- National and Hokkaido-style flags ----------
  const flagMaterial = paint('hinomaru', 192, 128, (g, w, h) => {
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#bc002d'; g.beginPath(); g.arc(w / 2, h / 2, h * .3, 0, 7); g.fill();
  });
  flagMaterial.side = THREE.DoubleSide;
  for (const f of W.FLAGS) {
    const g = group(f.x, f.z, .3, W.heightAt(f.x, f.z));
    post(g, steel, 0, 4.2, 0, .08, 8.4);
    put(g, new THREE.SphereGeometry(.16, 8, 8), gold, 0, 8.5, 0);
    const cloth = new THREE.PlaneGeometry(3, 2, 12, 1), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.4) * .16 * (p.getX(i) + 1.5) / 3);
    cloth.computeVertexNormals();
    put(g, cloth, flagMaterial, 1.58, 7.2, 0);
  }

  // ---------- Subway entrances ----------
  W.SUBWAYS.forEach((s, i) => {
    const g = group(s.x, s.z), line = m(['#2a9d5c', '#e8822a', '#2f6fb5'][i % 3], { roughness: .4 });
    box(g, stone, 0, .15, 0, 5, .3, 7);
    for (const x of [-2.3, 2.3]) { box(g, steel, x, 1.7, 0, .18, 3, 6.6); box(g, glass, x * .99, 1.6, 0, .08, 2.2, 5.8); }
    box(g, line, 0, 3.35, 0, 5.2, .3, 7.2);
    box(g, dark, 0, .35, -1, 4.2, .1, 4);
    for (let k = 0; k < 6; k++) box(g, stone, 0, .55 - k * .02, 1.2 - k * .55, 4.2, .08, .4);
    sign(g, lettering(['地下鉄 大通駅', '地下鉄 すすきの駅', '地下鉄 新港駅'][i % 3], '#ffffff', '#1d2530', 4.4, .9), 0, 2.85, 3.62);
  });

  // ---------- TV tower and clock tower ----------
  const tower = group(W.TOWER.x, W.TOWER.z);
  const strut = (a, b, r) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), mid = from.clone().lerp(to, .5);
    const mesh = put(tower, pole, red, mid.x, mid.y, mid.z, r, from.distanceTo(to), r);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  };
  const width = y => 6.5 - y * .11, corners = y => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, z]) => [x * width(y), y, z * width(y)]);
  for (let y = 0; y < 48; y += 8) {
    const low = corners(y), high = corners(y + 8);
    for (let i = 0; i < 4; i++) { strut(low[i], high[i], .28); strut(low[i], high[(i + 1) % 4], .1); strut(high[i], high[(i + 1) % 4], .12); }
  }
  box(tower, red, 0, 40, 0, 7, 4, 7); box(tower, glass, 0, 40.4, 0, 7.1, 1.4, 7.1);
  post(tower, white, 0, 53, 0, .2, 11);
  put(tower, new THREE.SphereGeometry(.4, 8, 8), lantern, 0, 58.8, 0);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; sign(tower, lettering('12:00', '#14181c', '#ffd34d', 5.4, 1.8), Math.sin(a) * 4, 28, Math.cos(a) * 4, a); }
  const hall = group(W.CLOCK.x, W.CLOCK.z);
  box(hall, white, 0, 3, 0, 14, 6, 10);
  roof(hall, 6, 16.5, 12.5, 3.2, redTiles);
  box(hall, white, 0, 10, 0, 4, 4, 4);
  roof(hall, 12, 5.4, 5.4, 2.6, redTiles);
  for (let x = -5; x <= 5; x += 2.5) for (const y of [1.8, 4.3]) box(hall, glass, x, y, 5.02, 1.1, 1.4, .08);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, face = group(W.CLOCK.x + Math.sin(a) * 2.03, W.CLOCK.z + Math.cos(a) * 2.03, a, 10.3);
    put(face, new THREE.CircleGeometry(1.3, 28), paper, 0, 0, 0);
    box(face, dark, 0, .4, .02, .12, .85, .02); box(face, dark, .3, 0, .02, .65, .12, .02);
  }

  // Name boards for the places.
  const nameBoard = (text, x, z, turn) => {
    const g = group(x, z, turn, W.heightAt(x, z));
    for (const side of [-2.6, 2.6]) post(g, wood, side, 1.2, -.08, .12, 2.4);
    sign(g, lettering(text, '#1f5b43', '#ffffff', 6, 1.2), 0, 2.4, 0);
  };
  nameBoard('大通公園', -92, 93, 0); nameBoard('雪峰峠', -92, -268, 0); nameBoard('石狩海岸通り', -251, 252, Math.PI / 2);
  nameBoard('新港町', 596, 114, 0); nameBoard('天狗峠', 718, -136, 0); nameBoard('田園高速 新港方面', 262, -108, -Math.PI / 2); nameBoard('田園高速 札幌方面', 588, 124, Math.PI / 2);

  // ---------- Arrow poles ----------
  const stripes = [m(0xd23b2a), m(0xf4f1ea)];
  const head = new THREE.ConeGeometry(.42, .7, 4).rotateX(Math.PI);
  for (const a of W.ARROWS) {
    const g = group(a.x, a.z, Math.atan2(a.tx - a.x, a.tz - a.z), W.heightAt(a.x, a.z));
    post(g, steel, 0, 3, 0, .09, 6);
    box(g, steel, 0, 6, .9, .1, .1, 1.9);
    for (let k = 0; k < 3; k++) box(g, stripes[k % 2], 0, 5.75 - k * .32, 1.75, .22, .32, .22);
    put(g, head, stripes[0], 0, 4.55, 1.75);
  }

  // ---------- Rice fields ----------
  const water = m(0x5d7468, { roughness: .08, metalness: .6 }), levee = m(0x6f7d45, { roughness: 1 });
  for (const p of W.PADDIES) {
    const g = group(p.x, p.z);
    box(g, water, 0, .03, 0, p.w, .04, p.d);
    for (const s of [-1, 1]) { box(g, levee, 0, .16, s * p.d / 2, p.w + .9, .32, .9); box(g, levee, s * p.w / 2, .16, 0, .9, .32, p.d); }
  }

  // ---------- Railway ----------
  const ballast = m(0x77716a, { ...T.rock(), roughness: 1 }), sleeper = m(0x55483c), rail = m(0x8f8a86, { metalness: .85, roughness: .35 });
  for (let z = -780; z < 780; z += 20) {
    const g = group(W.RAIL_X, z + 10), crossing = W.distanceToRoad(W.RAIL_X, z + 10) < 16;
    box(g, ballast, 0, .02, 0, 5, .06, 20);
    for (const s of [-.75, .75]) box(g, rail, s, .16, 0, .1, .16, 20);
    if (!crossing) for (let k = -10; k < 10; k += 1.1) box(g, sleeper, 0, .08, k, 2.4, .08, .3);
    if (Math.abs(z) < 420 && !crossing) { post(g, steel, 3.4, 3.2, 0, .12, 6.4); box(g, steel, 1.6, 6.1, 0, 3.7, .09, .09); box(g, dark, 0, 5.8, 0, .04, .04, 20); }
  }
  {
    const g = group(W.STATION.x, W.STATION.z);
    box(g, cream, -1.5, 2.2, 0, 5, 4.4, 14);
    put(g, gableGeometry, redTiles, -1.5, 4.4, 0, 6, 2, 15);
    box(g, stone, 6.2, .35, 0, 8, .7, 62);                                   // platform
    for (let z = -28; z <= 28; z += 7) post(g, darkWood, 7.5, 2.4, z, .13, 3.6);
    box(g, tiles, 6.6, 4.3, 0, 5, .2, 59);
    for (let z = -4; z <= 4; z += 2.6) box(g, glass, 1.04, 2, z, .06, 1.8, 1.8);
    sign(g, lettering('稲穂駅', '#f4f1e6', '#23303a', 5, 1.1), 1.08, 3.7, 0, Math.PI / 2);
    sign(g, lettering('いなほ　INAHO', '#f4f1e6', '#23303a', 4, .8), 9.6, 2.6, 0, Math.PI / 2);
    box(g, darkWood, -4.04, 1.4, 0, .1, 2.8, 2.2);                          // street entrance
    for (const z of [-4.6, -2.6, 2.6, 4.6]) box(g, glass, -4.04, 2, z, .06, 1.6, 1.5);
    sign(g, lettering('稲穂駅　INAHO STATION', '#f4f1e6', '#23303a', 7, 1.2), -4.08, 3.65, 0, -Math.PI / 2);
  }

  // Merge everything static by material and map cell, so distant cells can be hidden.
  root.updateMatrixWorld(true);
  const batches = new Map();
  root.traverse(o => {
    if (!o.isMesh) return;
    const geometry = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(geometry.attributes.position.count * 2, 2));
    const e = o.matrixWorld.elements, key = o.material.uuid + '|' + Math.floor(e[12] / 240) + ',' + Math.floor(e[14] / 240);
    (batches.get(key) || batches.set(key, { material: o.material, list: [] }).get(key)).list.push(geometry);
  });
  for (const { material, list } of batches.values()) env.addChunk(mergeGeometries(list), material, { shadow: true });

  // ---------- Moving parts: the train and the level-crossing barriers ----------
  const train = new THREE.Group(); scene.add(train);
  const diesel = group(0, 0, 0, 0, train), steam = group(0, 0, 0, 0, train);
  const livery = m(0xf1e6c8, { roughness: .35, metalness: .25 }), trim = m(0x2f7a52, { roughness: .4 });
  for (const offset of [-23.4, -7.8, 7.8, 23.4]) {
    const car = group(0, offset, 0, 0, diesel);
    box(car, livery, 0, 2.15, 0, 2.7, 2.5, 14.4);
    box(car, trim, 0, 1.35, 0, 2.76, .55, 14.44);
    box(car, dark, 0, .65, 0, 2.2, .55, 13);
    box(car, trim, 0, 3.55, 0, 2.4, .3, 13.6);
    for (let z = -5.4; z <= 5.4; z += 1.8) box(car, glass, 0, 2.65, z, 2.74, .95, 1.35);
    for (const z of [-7.23, 7.23]) { box(car, glass, 0, 2.65, z, 2, 1, .06); for (const x of [-.8, .8]) box(car, paper, x, 1.6, z, .3, .22, .06); }
    for (const z of [-4.6, 4.6]) for (const x of [-.75, .75]) put(car, pole, dark, x, .45, z, .42, .22, .42).rotation.z = Math.PI / 2;
  }
  // The coal train: engine in front (toward +Z, the way it runs), tender, then three open wagons.
  const iron = m(0x17181b, { roughness: .45, metalness: .55 }), crimson = m(0x8e2a22, { roughness: .6 }), coal = m(0x0b0b0c, { roughness: 1 }), wood2 = m(0x4a3426);
  const wheels = (g, zs, r) => { for (const z of zs) for (const x of [-.95, .95]) put(g, pole, iron, x, r, z, r, .22, r).rotation.z = Math.PI / 2; };
  {
    const engine = group(0, 24, 0, 0, steam);
    box(engine, iron, 0, 1.15, 0, 2.5, .35, 13);
    put(engine, pole, iron, 0, 2.35, 1.4, 1.05, 8.4, 1.05).rotation.x = Math.PI / 2;      // boiler
    put(engine, pole, iron, 0, 4.0, 4.6, .36, 1.4, .36); put(engine, pole, iron, 0, 4.75, 4.6, .5, .25, .5);   // chimney
    put(engine, pole, iron, 0, 3.55, 1.8, .45, .6, .45);
    box(engine, iron, 0, 2.9, -4.4, 2.7, 3.2, 3.6); box(engine, crimson, 0, 4.6, -4.4, 2.9, .18, 4);
    for (const x of [-1.37, 1.37]) box(engine, glass, x, 3.4, -4.4, .04, 1, 2);
    box(engine, crimson, 0, 1.15, 6.6, 2.6, .5, .3); put(engine, new THREE.SphereGeometry(.26, 10, 8), paper, 0, 3.15, 5.65);
    wheels(engine, [-3.4, -1.3, .8], .85); wheels(engine, [3.4, 5], .5);
  }
  const wagon = (z, length, tender) => {
    const g = group(0, z, 0, 0, steam);
    box(g, iron, 0, 1.05, 0, 2.4, .3, length);
    for (const x of [-1.25, 1.25]) box(g, tender ? iron : wood2, x, 1.9, 0, .15, 1.4, length - .4);
    for (const end of [-1, 1]) box(g, tender ? iron : wood2, 0, 1.9, end * (length / 2 - .25), 2.6, 1.4, .15);
    box(g, coal, 0, 1.85, 0, 2.35, 1.1, length - .6);
    for (let k = -length / 2 + 1.2; k < length / 2 - 1; k += 1.5) put(g, new THREE.DodecahedronGeometry(1), coal, Math.sin(k * 7) * .3, 2.35, k, .9, .55, .9);
    wheels(g, [-length / 2 + 1.3, -length / 2 + 2.6, length / 2 - 2.6, length / 2 - 1.3], .55);
  };
  wagon(13, 7.4, true);
  for (const z of [2.2, -10.4, -23]) wagon(z, 11.6, false);
  // Smoke: soft puffs that rise, drift back and fade, then start again at the chimney.
  const soft = document.createElement('canvas'); soft.width = soft.height = 64;
  { const g = soft.getContext('2d'), f = g.createRadialGradient(32, 32, 2, 32, 32, 32); f.addColorStop(0, '#fff'); f.addColorStop(1, '#fff0'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); }
  const puffTexture = new THREE.CanvasTexture(soft);
  const puffs = Array.from({ length: 16 }, () => { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture, color: 0x8b8d92, transparent: true, depthWrite: false })); steam.add(p); return p; });

  const crossings = [];
  for (const [ax, az, bx, bz, half] of W.SEGMENTS) {
    if ((ax - W.RAIL_X) * (bx - W.RAIL_X) > 0 || ax === bx) continue;
    const z = az + (bz - az) * (W.RAIL_X - ax) / (bx - ax);
    if (!crossings.some(c => Math.abs(c.z - z) < 12)) crossings.push({ z, half });
  }
  const red1 = new THREE.MeshBasicMaterial({ color: 0x551111 }), red2 = red1.clone();
  const arms = [];
  for (const c of crossings) for (const side of [-1, 1]) {
    const g = group(W.RAIL_X + side * 6.5, c.z + side * (c.half + 1.6), 0, 0, scene);
    post(g, dark, 0, 1.5, 0, .14, 3);
    box(g, m(0xf0c419), 0, 3.1, 0, .2, .9, .2);
    put(g, new THREE.SphereGeometry(.18, 8, 8), red1, -.35, 2.5, 0); put(g, new THREE.SphereGeometry(.18, 8, 8), red2, .35, 2.5, 0);
    const pivot = group(0, 0, 0, 1.1, g);
    for (let k = 0; k < 6; k++) box(pivot, k % 2 ? dark : m(0xf0c419), 0, 0, -side * (.6 + k * (c.half - .4) / 6), .14, .14, (c.half - .4) / 6);
    arms.push({ pivot, z: c.z, side, angle: 1.4 });
  }

  function update(state, elapsed, dt) {
    train.position.set(W.RAIL_X, 0, state.z);
    train.visible = !(state.away > 0);
    steam.visible = state.kind === 'steam'; diesel.visible = !steam.visible;
    if (steam.visible) puffs.forEach((p, i) => {
      const age = (elapsed * .45 + i / puffs.length) % 1;
      p.position.set(Math.sin(i * 5) * age * 1.5, 5 + age * 7, 28.6 - age * 30);
      p.scale.setScalar(1.2 + age * 5.5); p.material.opacity = .75 * (1 - age);
    });
    let ringing = false;
    for (const a of arms) {
      const near = state.z + W.TRAIN.length / 2 > a.z - 100 && state.z - W.TRAIN.length / 2 < a.z + 12;
      ringing ||= near;
      a.angle += ((near ? 0 : 1.4) - a.angle) * Math.min(1, dt * 3);
      a.pivot.rotation.x = -a.side * -a.angle;
    }
    const on = Math.floor(elapsed * 3) % 2;
    red1.color.set(ringing && on ? 0xff2a1a : 0x551111); red2.color.set(ringing && !on ? 0xff2a1a : 0x551111);
  }
  return { update };
}

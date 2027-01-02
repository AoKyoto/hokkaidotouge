// Everything that makes up the landscape. Positions that matter for collisions come from world.js.
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as W from './world.js';
import { buildRoads } from './roads.js';
import * as T from './textures.js';

const dummy = new THREE.Object3D(), tint = new THREE.Color();
let seed = 42;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const repeat = (set, x, y = x) => { for (const t of Object.values(set)) t.repeat.set(x, y); return set; };
const standard = (options) => new THREE.MeshStandardMaterial({ roughness: .9, ...options });

export function buildEnvironment(scene) {
  const chunks = [];       // { mesh, x, z, near, far } distance-culled groups
  const night = [];        // materials that glow after dark
  const glow = (color, strength = 2.2, options = {}) => { const m = standard({ color, emissive: color, emissiveIntensity: 0, ...options }); night.push([m, strength]); return m; };

  // Instances grouped into map cells so off-screen and distant cells are skipped.
  function scatter(geometry, material, items, place, { near = 0, far = 1e9, cell = 160, shadow = false, ao = true, lod = false } = {}) {
    const cells = new Map();
    for (const item of items) {
      const key = Math.floor(item.x / cell) + ',' + Math.floor(item.z / cell);
      (cells.get(key) || cells.set(key, []).get(key)).push(item);
    }
    for (const list of cells.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((item, i) => {
        dummy.position.set(item.x, 0, item.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
        place(item, dummy); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
        if (item.tint !== undefined) mesh.setColorAt(i, tint.setScalar(item.tint));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.userData.noAO = !ao;
      scene.add(mesh);
      const c = mesh.boundingSphere.center;
      chunks.push({ mesh, x: c.x, z: c.z, radius: mesh.boundingSphere.radius, near, far, lod });
    }
  }
  function add(geometry, material, { shadow = false, receive = true } = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow; mesh.receiveShadow = receive; scene.add(mesh); return mesh;
  }
  // A static mesh that is hidden when it is beyond the view distance.
  function addChunk(geometry, material, { shadow = false, far = 650 } = {}) {
    const mesh = add(geometry, material, { shadow });
    geometry.computeBoundingSphere();
    const c = geometry.boundingSphere.center;
    chunks.push({ mesh, x: c.x, z: c.z, radius: geometry.boundingSphere.radius, near: 0, far });
  }

  // Static pieces that share a material are merged into one draw call at the end.
  const batches = new Map();
  function batch(geometry, material, { shadow = false, matrix } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    g.computeBoundingBox();
    const middle = g.boundingBox.getCenter(new THREE.Vector3());
    const wide = material === asphalt || material === paint || material === amber;
    const key = material.uuid + shadow + Math.floor(middle.x / 320) + ',' + Math.floor(middle.z / 320);
    (batches.get(key) || batches.set(key, { material, shadow, far: wide ? 1200 : 650, list: [] }).get(key)).list.push(g);
  }
  const at = (x, y, z, sx = 1, sy = 1, sz = 1, turn = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(sx, sy, sz));
  const tinted = new Map();
  const shade = (base, color) => {
    const key = base.uuid + color;
    if (!tinted.has(key)) { const m = base.clone(); m.color.set(color); tinted.set(key, m); }
    return tinted.get(key);
  };

  // ---------- Terrain ----------
  const axis = (min, max, innerMin, innerMax) => {
    const out = [];
    for (let v = min; v < innerMin; v += 24) out.push(v);
    for (let v = innerMin; v < innerMax; v += 4) out.push(v);
    for (let v = innerMax; v <= max; v += 24) out.push(v);
    return out;
  };
  const xs = axis(-1200, 1750, -360, 1040), zs = axis(-1500, 1150, -620, 460);
  const position = [], uv = [], color = [], index = [];
  const meadow = new THREE.Color(0x6f8f43), lush = new THREE.Color(0x46702f), straw = new THREE.Color(0x9a9a55),
    stone = new THREE.Color(0x77736a), sand = new THREE.Color(0xb5a783), snow = new THREE.Color(0xe8edf2), forest = new THREE.Color(0x2f4a30), c = new THREE.Color();
  for (const z of zs) for (const x of xs) {
    const h = W.heightAt(x, z), road = x > -340 && x < 1000 && z > -600 && z < 440 ? W.distanceToRoad(x, z) : 99;
    position.push(x, h - (road < 8 ? .12 : 0), z); uv.push(x / 9, z / 9);
    const slope = Math.hypot(W.heightAt(x + 3, z) - h, W.heightAt(x, z + 3) - h) / 3;
    c.copy(lush).lerp(meadow, W.smooth(W.noise(x / 60, z / 60), .3, .7)).lerp(straw, W.smooth(W.noise(x / 23 + 9, z / 23), .62, .85) * .7);
    c.lerp(forest, W.smooth(h, 28, 55));
    c.lerp(stone, W.smooth(slope, .55, 1));
    c.lerp(snow, W.smooth(h + W.noise(x / 30, z / 30) * 24, 112, 135));
    c.lerp(sand, 1 - W.smooth(h, W.SEA_LEVEL + .5, W.SEA_LEVEL + 3));
    color.push(c.r, c.g, c.b);
  }
  // The land is cut into tiles, so tiles behind the camera are skipped.
  const groundMaterial = standard({ ...T.ground(), vertexColors: true, roughness: 1 });
  const landNormals = (() => {
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const a = j * xs.length + i, b = a + 1, d = a + xs.length, e = d + 1;
      index.push(a, d, b, b, d, e);
    }
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    whole.setIndex(index); whole.computeVertexNormals();
    return whole.attributes.normal.array;
  })();
  const TILE = 48;
  for (let tz = 0; tz < zs.length - 1; tz += TILE) for (let tx = 0; tx < xs.length - 1; tx += TILE) {
    const w = Math.min(TILE, xs.length - 1 - tx) + 1, h = Math.min(TILE, zs.length - 1 - tz) + 1;
    const data = { position: [], normal: [], uv: [], color: [] }, source = { position, normal: landNormals, uv, color }, ids = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = (tz + j) * xs.length + tx + i;
      for (const name in data) { const n = name === 'uv' ? 2 : 3; for (let c = 0; c < n; c++) data[name].push(source[name][k * n + c]); }
    }
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
      const a = j * w + i; ids.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
    const tile = new THREE.BufferGeometry();
    for (const name in data) tile.setAttribute(name, new THREE.Float32BufferAttribute(data[name], name === 'uv' ? 2 : 3));
    tile.setIndex(ids);
    add(tile, groundMaterial);
  }

  // ---------- Roads ----------
  // A ribbon that follows a centre line: from offset a to offset b (metres, + is right of travel).
  function ribbon(path, heights, a, b, lift, vScale = 12, u0 = 0, u1 = 1) {
    const p = [], t = [], n = [], ids = [];
    let length = 0;
    path.forEach(([x, z], i) => {
      const prev = path[Math.max(i - 1, 0)], next = path[Math.min(i + 1, path.length - 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1], l = Math.hypot(dx, dz) || 1;
      if (i) length += Math.hypot(x - path[i - 1][0], z - path[i - 1][1]);
      for (const [off, u] of [[a, u0], [b, u1]]) {
        p.push(x - dz / l * off, heights[i] + lift, z + dx / l * off); t.push(u, length / vScale); n.push(0, 1, 0);
      }
      if (i) { const k = i * 2; ids.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
    g.setIndex(ids); g.computeVertexNormals(); return g;
  }
  const asphalt = standard({ ...T.asphalt(), color: 0xc9ccd2 });
  const gravel = standard({ ...repeat(T.rock(), 1, 3), color: 0xbab4a8, roughness: 1 });
  const concrete = standard({ ...T.concrete(), side: THREE.DoubleSide });
  const paint = standard({ color: 0xdedbd0, roughness: .65 }), amber = standard({ color: 0xd9a636, roughness: .65 });
  const [first, , , last] = W.GRID;
  const straight = (ax, az, bx, bz, step = 20) => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    return Array.from({ length: n + 1 }, (_, i) => [ax + (bx - ax) * i / n, az + (bz - az) * i / n]);
  };
  const flat = (path, y = 0) => path.map(() => y);
  W.GRID.forEach(v => {
    const ns = straight(v, first - 6, v, last + 6), ew = straight(first - 6, v, last + 6, v);
    batch(ribbon(ns, flat(ns), -6, 6, .03), asphalt);
    batch(ribbon(ew, flat(ew), -6, 6, .022), asphalt);
    for (let i = 0; i < 3; i++) {
      const a = W.GRID[i], b = W.GRID[i + 1];
      for (const side of [-1, 1]) {
        for (const run of [straight(v + side * 5.6, a + 7, v + side * 5.6, b - 7), straight(a + 7, v + side * 5.6, b - 7, v + side * 5.6)])
          batch(ribbon(run, flat(run), -.09, .09, .045), paint);
      }
      for (let p = a + 14; p < b - 16; p += 10) for (const run of [straight(v, p, v, p + 5), straight(p, v, p + 5, v)])
        batch(ribbon(run, flat(run), -.09, .09, .045), amber);
    }
  });
  // Second city streets.
  const { xs: cx, zs: cz } = W.CITY;
  cx.forEach(x => { const run = straight(x, cz[0] - 6, x, cz[2] + 6); batch(ribbon(run, flat(run), -6, 6, .031), asphalt); });
  cz.forEach(z => { const run = straight(cx[0] - 6, z, cx[2] + 6, z); batch(ribbon(run, flat(run), -6, 6, .023), asphalt); });
  for (const [list, cross, vertical] of [[cx, cz, true], [cz, cx, false]]) for (const v of list) for (let i = 0; i < cross.length - 1; i++) {
    const a = cross[i] + 11, b = cross[i + 1] - 11;
    const line = (off, from, to) => vertical ? straight(v + off, from, v + off, to) : straight(from, v + off, to, v + off);
    for (const off of [-5.6, 5.6]) batch(ribbon(line(off, a - 4, b + 4), flat(line(off, a - 4, b + 4)), -.09, .09, .045), paint);
    for (let p = a; p < b - 5; p += 10) batch(ribbon(line(0, p, p + 5), flat(line(0, p, p + 5)), -.09, .09, .045), amber);
  }
  const bars = [];
  for (const [gx, gz] of [[W.GRID, W.GRID], [W.CITY.xs, W.CITY.zs]]) for (const x of gx) for (const z of gz) {
    const first = gx[0], last = gx[gx.length - 1], top = gz[0], bottom = gz[gz.length - 1];
    for (let k = -4.5; k <= 4.5; k += 1.5) {
      if (z > top) bars.push({ x: x + k, z: z - 8.6, w: .7, d: 2.5 });
      if (z < bottom) bars.push({ x: x + k, z: z + 8.6, w: .7, d: 2.5 });
      if (x > first) bars.push({ x: x - 8.6, z: z + k, w: 2.5, d: .7 });
      if (x < last) bars.push({ x: x + 8.6, z: z + k, w: 2.5, d: .7 });
    }
    if (x > first) bars.push({ x: x - 10.6, z: z - 2.8, w: .45, d: 5.4 });
    if (x < last) bars.push({ x: x + 10.6, z: z + 2.8, w: .45, d: 5.4 });
  }
  const unit = new THREE.BoxGeometry(1, 1, 1);
  for (const b of bars) batch(unit, paint, { matrix: at(b.x, .046, b.z, b.w, .008, b.d) });

  // Curved roads, including the wider highway.
  W.CURVES.forEach(({ path, half = 6 }, n) => {
    const y = path.map(() => 0), lift = .034 + (n % 4) * .002;
    batch(ribbon(path, y, -half, half, lift), asphalt);
    const inner = path.slice(3, -3), innerY = inner.map(() => 0);
    for (const side of [-1, 1]) {
      batch(ribbon(path, y, side * half, side * (half + 1.4), .01, 4), gravel);
      batch(ribbon(inner, innerY, side * (half - .5), side * (half - .32), lift + .014), paint);
      if (half > 6) for (let i = 3; i < path.length - 5; i += 3) batch(ribbon(path.slice(i, i + 2), [0, 0], side * 4.4, side * 4.55, lift + .014), paint);
    }
    if (half > 6) for (const o of [-.28, .12]) batch(ribbon(inner, innerY, o, o + .16, lift + .016), amber);
    else for (let i = 3; i < path.length - 4; i += 3) batch(ribbon(path.slice(i, i + 2), [0, 0], -.09, .09, lift + .014), amber);
  });
  // The second mountain pass.
  {
    const { path, heights } = W.HILLS[1];
    batch(ribbon(path, heights, -6, 6, .05), asphalt);
    for (const side of [-1, 1]) {
      batch(ribbon(path, heights, side * 5.5, side * 5.68, .07), paint);
      batch(ribbon(path, heights, side * 6, side * 7.3, .028, 4), gravel);
      batch(ribbon(path, heights, side * 7.3, side * 7.85, .02, 3), concrete);
    }
    for (let i = 0; i < path.length - 1; i += 3) batch(ribbon(path.slice(i, i + 2), heights.slice(i, i + 2), -.09, .09, .07), amber);
  }
  const H = W.TOUGE_HEIGHT;
  batch(ribbon(W.TOUGE, H, -6, 6, .05), asphalt);
  for (const side of [-1, 1]) {
    batch(ribbon(W.TOUGE, H, side * 5.5, side * 5.68, .07), paint);
    batch(ribbon(W.TOUGE, H, side * 6, side * 7.3, .028, 4), gravel);
    batch(ribbon(W.TOUGE, H, side * 7.3, side * 7.85, .02, 3), concrete);   // drainage gutter
  }
  for (let i = 0; i < W.TOUGE.length - 1; i += 3) batch(ribbon(W.TOUGE.slice(i, i + 2), H.slice(i, i + 2), -.09, .09, .07), amber);

  // Damp patches: dark, smooth, clear-coated, reflecting the sky.
  const wet = new THREE.MeshPhysicalMaterial({ color: 0x20262d, roughness: .08, clearcoat: 1, clearcoatRoughness: .05, transparent: true, depthWrite: false,
    alphaMap: T.sprite(128, (g, s) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 14; i++) { const x = s * (.3 + rand() * .4), y = s * (.3 + rand() * .4), r = s * (.1 + rand() * .15);
        const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, '#aaa'); f.addColorStop(1, '#0000'); g.fillStyle = f; g.fillRect(0, 0, s, s); }
    }) });
  for (let i = 9; i < W.TOUGE.length - 3; i += 14) {
    const m = add(ribbon(W.TOUGE.slice(i, i + 3), H.slice(i, i + 3), 1.2, 5, .062, 1), wet);
    const uvs = m.geometry.attributes.uv, base = uvs.getY(0), span = uvs.getY(uvs.count - 1) - base;
    for (let k = 0; k < uvs.count; k++) uvs.setY(k, (uvs.getY(k) - base) / span);
  }

  // ---------- Roadside infrastructure ----------
  const steel = standard({ color: 0xc7ccce, metalness: .85, roughness: .42, side: THREE.DoubleSide });
  const railPosts = [];
  for (const run of W.RAILS) {
    const hs = run.map(([x, z]) => W.heightAt(x, z));
    for (const y of [.55, .82]) {
      const g = ribbon(run, hs, -.03, .03, y);
      batch(g, steel);
      const wall = g.clone(), p = wall.attributes.position;
      for (let i = 0; i < run.length; i++) { p.setXYZ(i * 2, run[i][0], hs[i] + y - .08, run[i][1]); p.setXYZ(i * 2 + 1, run[i][0], hs[i] + y + .08, run[i][1]); }
      wall.computeVertexNormals(); batch(wall, steel, { shadow: true });
    }
    run.forEach(([x, z], i) => { if (i % 1 === 0) railPosts.push({ x, z, y: hs[i] }); });
  }
  scatter(unit, steel, railPosts, (p, d) => { d.position.y = p.y + .45; d.scale.set(.12, .95, .12); });
  const posts = W.POSTS.map(p => ({ ...p, y: W.heightAt(p.x, p.z) }));
  scatter(unit, standard({ color: 0xf0eee4, roughness: .7 }), posts, (p, d) => { d.position.y = p.y + .55; d.scale.set(.18, 1.2, .18); });
  scatter(unit, glow(0xe0573c, 1.6), posts, (p, d) => { d.position.y = p.y + .95; d.scale.set(.22, .2, .22); });

  // Utility poles, wires and street lamps.
  const wood = standard({ color: 0x6b6a66, roughness: .95 });
  scatter(new THREE.CylinderGeometry(.14, .22, 10, 8), wood, W.POLES, (p, d) => { d.position.y = 5; }, { shadow: true, cell: 320 });
  scatter(unit, wood, W.POLES, (p, d) => { d.position.y = 9.4; d.scale.set(1.9, .14, .14); }, { cell: 320 });
  scatter(unit, steel, W.POLES, (p, d) => { d.position.set(p.x - 1, 7.1, p.z); d.scale.set(2, .08, .08); }, { far: 260 });
  scatter(new THREE.BoxGeometry(.55, .14, .3), glow(0xffd9a0, 4), W.POLES, (p, d) => { d.position.set(p.x - 2.1, 7.02, p.z); });
  const wires = [];
  for (const x of [...W.GRID, ...W.CITY.xs]) {
    const line = W.POLES.filter(p => p.street === x).sort((a, b) => a.z - b.z);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      if (b.z - a.z > 70) continue;
      for (const off of [-.8, 0, .8]) for (let k = 0; k < 6; k++) {
        const at = t => [a.x + off, 9.48 - Math.sin(Math.PI * t) * .45, a.z + (b.z - a.z) * t];
        wires.push(...at(k / 6), ...at((k + 1) / 6));
      }
    }
  }
  const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x22272b, transparent: true, opacity: .7 })));

  // Rock shed over the pass, with portals at both ends.
  {
    const S = W.SHED, shed = new THREE.Group();
    shed.position.set(S.x, (S.y0 + S.y1) / 2, S.z);
    shed.rotation.order = 'YXZ'; shed.rotation.y = Math.atan2(S.dx, S.dz); shed.rotation.x = -Math.atan2(S.y1 - S.y0, S.length);
    const box = (w, h, d, x, y, z, material) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; shed.add(m); };
    for (const side of [-1, 1]) {
      box(.7, 5.6, S.length, side * S.half, 2.2, 0, concrete);
      for (const end of [-1, 1]) box(1.5, 6.4, 1.2, side * (S.half + .3), 2.6, end * S.length / 2, concrete);
      for (let z = -S.length / 2 + 4; z < S.length / 2 - 2; z += 6) box(.12, .25, 1.6, side * (S.half - .42), 3.6, z, glow(0xffb45c, 3));
    }
    box(S.half * 2 + 1.4, .7, S.length, 0, 5.3, 0, concrete);
    for (const end of [-1, 1]) box(S.half * 2 + 2.6, 1.3, 1.2, 0, 5.9, end * S.length / 2, concrete);
    const soil = standard({ color: 0x4e6136, roughness: 1 });
    box(S.half * 2 + .6, 1, S.length - 2, 0, 6.1, 0, soil);
    scene.add(shed);
  }

  // ---------- Vegetation ----------
  const lumpy = (geometry, amount) => {      // shared vertices move together, so no cracks
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (W.noise(x * 3.1 + y * 5.3, z * 3.7 + y * 2.2) - .5) * amount;
      p.setXYZ(i, x * k, y * k, z * k);
    }
    geometry.computeVertexNormals(); return geometry;
  };
  const merge = parts => {
    const data = { position: [], normal: [], uv: [] };
    for (const part of parts) {
      const g = part.index ? part.toNonIndexed() : part;
      for (const k in data) data[k].push(...g.attributes[k].array);
    }
    const g = new THREE.BufferGeometry();
    for (const k in data) g.setAttribute(k, new THREE.Float32BufferAttribute(data[k], k === 'uv' ? 2 : 3));
    return g;
  };
  // Foliage is built from many cut-out leaf cards, which reads far more like real trees than solid shapes.
  const needles = T.sprite(128, (g, s) => {
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.stroke();
    for (let y = 4; y < s; y += 5) for (const side of [-1, 1]) {
      const reach = (.12 + .34 * (y / s)) * s * (.75 + rand() * .4);
      g.strokeStyle = `hsl(0,0%,${68 + rand() * 32}%)`; g.lineWidth = 3 + rand() * 2;
      g.beginPath(); g.moveTo(s / 2, y); g.lineTo(s / 2 + side * reach, y + 9 + rand() * 6); g.stroke();
    }
  });
  const leaves = T.sprite(128, (g, s) => {
    for (let i = 0; i < 95; i++) {
      const a = rand() * 6.283, r = Math.sqrt(rand()) * s * .42;
      g.save(); g.translate(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r); g.rotate(rand() * 6.283);
      g.fillStyle = `hsl(0,0%,${62 + rand() * 38}%)`; g.beginPath(); g.ellipse(0, 0, 7 + rand() * 4, 3 + rand() * 2, 0, 0, 7); g.fill(); g.restore();
    }
  });
  const foliage = (map, color) => {
    const material = new THREE.MeshStandardMaterial({ map, color, alphaTest: .42, side: THREE.DoubleSide, roughness: .95 });
    // Keep the soft outward normals on both faces of each card.
    material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };
    return material;
  };
  const outward = (geometry, cx, cy, cz, lift) => {
    const p = geometry.attributes.position, n = geometry.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i) - cx, (p.getY(i) - cy) * .6 + lift, p.getZ(i) - cz).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    return geometry;
  };
  const fir = (() => {
    const cards = [];
    for (let tier = 0; tier < 8; tier++) {
      const t = tier / 7, reach = 2.8 * (1 - t) + .55, y = 1.7 + t * 5.6;
      for (let k = 0; k < 6; k++) {
        const card = new THREE.PlaneGeometry(reach * 1.05, reach * 1.15).rotateX(-Math.PI / 2 + .42).translate(0, -reach * .12, reach * .48);
        cards.push(card.rotateY(k * Math.PI / 3 + tier * .55).translate(0, y, 0));
      }
    }
    for (const a of [0, Math.PI / 2]) cards.push(new THREE.PlaneGeometry(1.5, 2).rotateX(0).translate(0, 7.8, 0).rotateY(a));
    return outward(merge(cards), 0, 4, 0, 1.4);
  })();
  const broad = (() => {
    const cards = [];
    for (let i = 0; i < 34; i++) {
      const a = rand() * 6.283, h = rand() * 2 - 1, r = Math.sqrt(1 - h * h) * (1.4 + rand() * .9), size = 1.7 + rand() * .8;
      cards.push(new THREE.PlaneGeometry(size, size).rotateX((rand() - .5) * 2).rotateY(rand() * 6.283).translate(Math.cos(a) * r, 4.7 + h * 1.9, Math.sin(a) * r));
    }
    return outward(merge(cards), 0, 4.4, 0, .9);
  })();
  const firFar = new THREE.ConeGeometry(2.3, 6.8, 6).translate(0, 4.6, 0);
  const broadFar = lumpy(new THREE.IcosahedronGeometry(2.4, 1), .35).translate(0, 4.6, 0);
  const trunk = new THREE.CylinderGeometry(.18, .36, 4.4, 7).translate(0, 2, 0);
  const leaf = color => standard({ color, roughness: 1 });
  const bark = standard({ ...repeat(T.rock(), 1, 3), color: 0x6a4f3c }), birch = standard({ color: 0xd8d6cc, roughness: .9 });

  const trees = W.TREES.map(t => ({ ...t }));
  // Extra forest outside the drivable area (nothing to collide with out there).
  for (let k = 0; k < 30000 && trees.length < 6500; k++) {
    const x = -340 + rand() * 1750, z = -1000 + rand() * 1650;
    const inside = x > W.BOUNDS.minX - 4 && x < W.BOUNDS.maxX + 4 && z > W.BOUNDS.minZ - 4 && z < W.BOUNDS.maxZ + 4;
    if (!inside && W.noise(x / 75, z / 75) > .44 && Math.abs(x - W.RAIL_X) > 14 && W.heightAt(x, z) < 70) trees.push({ x, z });
  }
  for (const t of trees) {
    t.y = W.heightAt(t.x, t.z) - .25; t.s = .7 + rand() * .75; t.turn = rand() * 6.3; t.tint = .75 + rand() * .45;
    const n = W.noise(t.x / 90 + 4, t.z / 90);
    t.kind = n > .6 ? (rand() < .35 ? 'momiji' : rand() < .5 ? 'birch' : 'broad') : rand() < .12 ? 'broad' : 'fir';
  }
  const set = (t, d) => { d.position.y = t.y; d.rotation.y = t.turn; d.scale.set(t.s, t.s * (.9 + (t.turn % .3)), t.s); };
  const of = kind => trees.filter(t => t.kind === kind);
  for (const [kind, near, far, map, color] of [['fir', fir, firFar, needles, 0x3d6b42], ['broad', broad, broadFar, leaves, 0x6a9a3e],
    ['birch', broad, broadFar, leaves, 0xa6c052], ['momiji', broad, broadFar, leaves, 0xc8482c]]) {
    scatter(near, foliage(map, color), of(kind), set, { far: 170, shadow: true, cell: 120, ao: false, lod: true });
    scatter(far, leaf(new THREE.Color(color).multiplyScalar(.72)), of(kind), set, { near: 170, far: 800, ao: false, cell: 120 });
  }
  scatter(trunk, bark, trees.filter(t => t.kind !== 'birch'), set, { far: 220, cell: 160 });
  scatter(trunk, birch, of('birch'), set, { far: 220, cell: 160 });
  const blossoms = W.BLOSSOMS.map(t => ({ ...t, y: W.heightAt(t.x, t.z) - .2, s: .75 + rand() * .5, turn: rand() * 6.3, tint: .88 + rand() * .24 }));
  scatter(broad, foliage(leaves, 0xffb9cf), blossoms, set, { shadow: true, cell: 160, ao: false, far: 600 });
  scatter(trunk, bark, blossoms, set, { far: 300 });

  // Ground cover: points anywhere outside the roads, buildings and sea.
  const free = (x, z, gap) => W.distanceToRoad(x, z) > gap && !W.onPavement(x, z) && Math.abs(x - W.RAIL_X) > 4 && !W.PADDIES.some(p => Math.abs(x - p.x) < p.w / 2 + 1 && Math.abs(z - p.z) < p.d / 2 + 1) && !W.RECTS.some(r => x > r.minX - .5 && x < r.maxX + .5 && z > r.minZ - .5 && z < r.maxZ + .5);
  const spread = (count, gap, make) => {
    const out = [];
    for (let k = 0; out.length < count && k < count * 3; k++) {
      const x = -340 + rand() * 1340, z = -600 + rand() * 1050;
      if (free(x, z, gap)) out.push(make(x, z));
    }
    return out;
  };
  const cover = (x, z) => ({ x, z, y: W.heightAt(x, z), s: .6 + rand() * .9, turn: rand() * 6.3, tint: .75 + rand() * .4 });
  const tuft = (colors, heads) => T.sprite(128, (g, s) => {
    for (let i = 0; i < 46; i++) {
      const x = s * (.15 + rand() * .7), top = s * (.12 + rand() * .5);
      g.strokeStyle = colors[i % colors.length]; g.lineWidth = 2 + rand() * 2.5; g.beginPath(); g.moveTo(x, s);
      g.quadraticCurveTo(x, (s + top) / 2, x + (rand() - .5) * s * .35, top); g.stroke();
      if (heads && i % 3 === 0) { g.fillStyle = heads[i % heads.length]; g.beginPath(); g.arc(x + (rand() - .5) * 8, top + 4, 4 + rand() * 3, 0, 7); g.fill(); }
    }
  });
  buildRoads({ batch, ribbon, glow });

  const cross = merge([0, 1, 2, 3].map(i => i * Math.PI / 2).map(a => new THREE.PlaneGeometry(1.2, .8).translate(0, .38, 0).rotateY(a)));
  cross.attributes.normal.array.forEach((_, i, n) => { n[i] = i % 3 === 1 ? 1 : 0; });   // light tufts like the ground
  const blade = (map) => standard({ map, alphaTest: .4, roughness: 1, color: 0xd8e8c0 });
  const put = (p, d) => { d.position.y = p.y - .04; d.rotation.y = p.turn; d.scale.setScalar(p.s); };
  const grassMaterial = blade(tuft(['#5f8a34', '#7ca04a', '#94a85a']));
  const verge = [];
  for (const [ax, az, bx, bz, half] of W.SEGMENTS) {
    const l = Math.hypot(bx - ax, bz - az);
    for (let k = 0; k < l * 1.3; k++) {
      const t = rand(), off = (rand() < .5 ? -1 : 1) * (half + 2 + rand() ** 2 * 9);
      const x = ax + (bx - ax) * t - (bz - az) / l * off, z = az + (bz - az) * t + (bx - ax) / l * off;
      if (free(x, z, 7.9)) verge.push(cover(x, z));
    }
  }
  const options = { cell: 80, far: 120, ao: false };
  scatter(cross, grassMaterial, verge, put, options);
  scatter(cross, grassMaterial, spread(17000, 9, cover), put, options);
  scatter(cross, blade(tuft(['#5d8038'], ['#f4f1e6', '#f2cc45'])), spread(4500, 9, cover), put, options);
  const lavender = [];
  for (let x = -225; x < -130; x += 2.4) for (let z = 270; z < 375; z += 1.1) lavender.push(cover(x + rand() * .3, z + rand() * .3));
  scatter(cross, blade(tuft(['#5f7a48'], ['#7c5fc4', '#9a7bdc', '#6a4bb0'])), lavender, put, { cell: 80, far: 260, ao: false });
  scatter(lumpy(new THREE.IcosahedronGeometry(.8, 1), .7).scale(1, .7, 1), leaf(0x3f6a30), spread(3200, 10.5, cover), (p, d) => { d.position.y = p.y + .2; d.rotation.y = p.turn; d.scale.setScalar(p.s * .8); }, { far: 220 });

  const rice = [];
  for (const p of W.PADDIES) for (let x = -p.w / 2 + 1.2; x < p.w / 2 - .8; x += 1.5) for (let z = -p.d / 2 + 1; z < p.d / 2 - .7; z += 1.1)
    rice.push({ x: p.x + x, z: p.z + z, y: .05, s: .55 + rand() * .15, turn: rand() * .3, tint: .9 + rand() * .2 });
  scatter(cross, blade(tuft(['#7fae3a', '#a8c64e', '#c9c35a'])), rice, put, { cell: 80, far: 170, ao: false });

  const stoneMaterial = standard({ ...T.rock(), color: 0xb3afa6 });
  const boulder = lumpy(new THREE.DodecahedronGeometry(1, 1), .7);
  const rocks = W.ROCKS.map(r => ({ ...r, y: W.heightAt(r.x, r.z), turn: rand() * 6.3 }));
  const shore = [];
  for (let z = -700; z < 450; z += 3.2) shore.push({ x: -385 - rand() * 28, z: z + rand() * 3, size: .7 + rand() ** 3 * 4, turn: rand() * 6.3 });
  for (const r of shore) r.y = W.heightAt(r.x, r.z);
  scatter(boulder, stoneMaterial, [...rocks, ...shore], (r, d) => { d.position.y = r.y + r.size * .2; d.rotation.set(0, r.turn, 0); d.scale.set(r.size, r.size * .75, r.size); }, { shadow: true });

  // ---------- Sea ----------
  const seaGeo = new THREE.PlaneGeometry(1400, 2600);
  const normals = T.waterNormals();
  const calmNormals = normals.clone(); calmNormals.repeat.set(60, 110);
  const calm = add(seaGeo, new THREE.MeshStandardMaterial({ color: 0x1d4a5e, roughness: .12, metalness: .55, normalMap: calmNormals, normalScale: new THREE.Vector2(.35, .35) }));
  calm.rotation.x = -Math.PI / 2; calm.position.set(-1040, W.SEA_LEVEL, -120);
  const mirror = new Water(seaGeo, { textureWidth: 512, textureHeight: 512, waterNormals: normals, waterColor: 0x0d3040, sunColor: 0xfff2dd, distortionScale: 2.2, fog: true });
  mirror.material.uniforms.size.value = 6;
  mirror.rotation.x = -Math.PI / 2; mirror.position.copy(calm.position); mirror.userData.noAO = true; scene.add(mirror);

  // ---------- Sky and clouds ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1600, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform vec3 top,horizon,ground,sunDir,sunColor;varying vec3 p;
    void main(){vec3 d=normalize(p);float h=d.y;
      vec3 c=h>0.0?mix(horizon,top,pow(h,0.55)):mix(horizon,ground,min(1.0,-h*5.0));
      float s=max(dot(d,sunDir),0.0);c+=sunColor*(pow(s,900.0)*6.0+pow(s,12.0)*0.18);
      gl_FragColor=vec4(c,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
  sky.userData.noAO = true; sky.frustumCulled = false; scene.add(sky);
  const puff = T.sprite(256, (g, s) => {
    for (let i = 0; i < 70; i++) {
      const x = s * (.2 + rand() * .6), y = s * (.5 + (rand() - .5) * .22), r = s * (.06 + rand() * .11);
      const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, 'rgba(255,255,255,.34)'); f.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  const cloudMaterial = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, opacity: .85 });
  const clouds = new THREE.Group();
  for (let i = 0; i < 34; i++) {
    const cloud = new THREE.Sprite(cloudMaterial), a = rand() * Math.PI * 2, r = 700 + rand() * 600, w = 180 + rand() * 260;
    cloud.position.set(Math.sin(a) * r, 130 + rand() * 210, Math.cos(a) * r); cloud.scale.set(w, w * .42, 1); clouds.add(cloud);
  }
  scene.add(clouds);
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 700 }, () => {
    const a = rand() * 6.283, y = .08 + rand() * .92, r = Math.sqrt(1 - y * y);
    return [Math.sin(a) * r * 1400, y * 1400, Math.cos(a) * r * 1400];
  }).flat(), 3));
  const starMaterial = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, fog: false });
  const starField = new THREE.Points(stars, starMaterial); scene.add(starField);

  for (const { material, shadow, far, list } of batches.values()) addChunk(mergeGeometries(list), material, { shadow, far });

  return { addChunk, chunks, night, sky, clouds, cloudMaterial, starField, calm, mirror, calmNormals };
}

// Map layout, collisions and driving physics. No rendering here, so it can be tested on its own.
// Units are metres and seconds. North is -Z. Heading 0 faces north; positive heading turns left.

export const ROAD_HALF = 6, HIGHWAY_HALF = 9;
export const BOUNDS = { minX: -320, maxX: 980, minZ: -580, maxZ: 420 };
export const GRID = [-240, -80, 80, 240];                         // Odori town
export const CITY = { xs: [620, 730, 840], zs: [-110, 0, 110] };  // Shinminato, the second city
export const START = { x: -83, z: 200, heading: 0 };
export const RAIL_X = 420, SEA_LEVEL = -3;
export const smooth = (v, a, b) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- Roads ----------
function catmullRom(points, step = 6) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(i + 2, points.length - 1)];
    const n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step);
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push([0, 1].map(k => .5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// Two mountain passes that climb and come back down.
export const TOUGE = catmullRom([
  [-80, -240], [-80, -300], [-150, -350], [-170, -430], [-90, -475], [-20, -425],
  [25, -500], [115, -520], [175, -450], [115, -375], [80, -310], [80, -240]
]);
export const TENGU = catmullRom([
  [730, -110], [730, -200], [665, -285], [690, -395], [765, -445], [855, -420], [885, -325], [825, -225], [840, -110]
]);
export const HILLS = [{ path: TOUGE, peak: 26 }, { path: TENGU, peak: 30 }];

// Level curved roads. `half` is half the road width.
export const CURVES = [
  { path: catmullRom([[-240, -240], [-298, -170], [-308, -45], [-280, 75], [-306, 175], [-240, 240]]) },  // coast road
  { path: catmullRom([[-80, 240], [-55, 290], [-5, 266], [42, 298], [80, 240]]) },                         // southern S-bends
  { path: catmullRom([[-80, 80], [-34, 60], [0, 0], [34, -60], [80, -80]]) },                              // through Odori Park
  { path: catmullRom([[240, -80], [295, -108], [345, -185], [470, -205], [560, -150], [620, -110]]), half: HIGHWAY_HALF },
  { path: catmullRom([[240, 80], [300, 112], [365, 195], [490, 222], [565, 170], [620, 110]]), half: HIGHWAY_HALF },
  { path: catmullRom([[840, -110], [915, -75], [935, 20], [900, 95], [840, 110]]) },                       // bay drive
  { path: catmullRom([[240, 240], [330, 262], [420, 290], [520, 262], [600, 185], [620, 110]]) }           // paddy road
];
export const HIGHWAYS = CURVES.filter(c => c.half === HIGHWAY_HALF);

// SEGMENTS: [ax, az, bx, bz, halfWidth]
export const SEGMENTS = [];
const addPath = (path, half = ROAD_HALF) => { for (let i = 0; i < path.length - 1; i++) SEGMENTS.push([...path[i], ...path[i + 1], half]); };
for (const v of GRID) { addPath([[v, GRID[0]], [v, GRID[3]]]); addPath([[GRID[0], v], [GRID[3], v]]); }
for (const x of CITY.xs) addPath([[x, CITY.zs[0]], [x, CITY.zs[2]]]);
for (const z of CITY.zs) addPath([[CITY.xs[0], z], [CITY.xs[2], z]]);
for (const h of HILLS) addPath(h.path);
for (const c of CURVES) addPath(c.path, c.half);

// Roads bucketed into cells so that lookups stay quick on a large map.
const ROAD_CELL = 40, REACH = 60, roadGrid = new Map();
for (const s of SEGMENTS) {
  const [ax, az, bx, bz] = s;
  for (let i = Math.floor((Math.min(ax, bx) - REACH) / ROAD_CELL); i <= Math.floor((Math.max(ax, bx) + REACH) / ROAD_CELL); i++)
    for (let j = Math.floor((Math.min(az, bz) - REACH) / ROAD_CELL); j <= Math.floor((Math.max(az, bz) + REACH) / ROAD_CELL); j++) {
      const key = i + ',' + j;
      (roadGrid.get(key) || roadGrid.set(key, []).get(key)).push(s);
    }
}
// Distance to the nearest road, measured as if every road were ROAD_HALF wide (capped at REACH).
export function distanceToRoad(x, z) {
  let best = REACH;
  for (const [ax, az, bx, bz, half] of roadGrid.get(Math.floor(x / ROAD_CELL) + ',' + Math.floor(z / ROAD_CELL)) || []) {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - (half - ROAD_HALF));
  }
  return best;
}

// ---------- Elevation ----------
export const VOLCANO = { x: 1200, z: -820, radius: 460, height: 280 };
for (const hill of HILLS) {
  const arc = [0];
  for (let i = 1; i < hill.path.length; i++) arc.push(arc[i - 1] + Math.hypot(hill.path[i][0] - hill.path[i - 1][0], hill.path[i][1] - hill.path[i - 1][1]));
  hill.heights = arc.map(a => hill.peak * Math.sin(Math.PI * a / arc[arc.length - 1]) ** 2);
  const xs = hill.path.map(p => p[0]), zs = hill.path.map(p => p[1]);
  hill.box = { minX: Math.min(...xs) - 60, maxX: Math.max(...xs) + 60, minZ: Math.min(...zs) - 60, maxZ: Math.max(...zs) + 60 };
}
export const TOUGE_HEIGHT = HILLS[0].heights;

const hash = (x, z) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i, 0, 1), v = smooth(z - j, 0, 1);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
const fbm = (x, z) => noise(x, z) * .57 + noise(x * 2.1 + 7, z * 2.1 + 3) * .29 + noise(x * 4.3 + 1, z * 4.3 + 9) * .14;

// Level ground: the two cities and the farmland between them. [minX, maxX, minZ, maxZ]
const FLATS = [[-252, 252, -252, 252], [590, 872, -142, 142], [300, 590, -165, 190]];
const flatDistance = (x, z) => Math.min(...FLATS.map(([a, b, c, d]) => Math.hypot(Math.max(a - x, x - b, 0), Math.max(c - z, z - d, 0))));

// Nearest point of a mountain pass: distance to it and its road height.
export function nearestPass(x, z) {
  for (const hill of HILLS) {
    const b = hill.box;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    const found = [];
    let best = Infinity;
    for (let i = 0; i < hill.path.length - 1; i++) {
      const [ax, az] = hill.path[i], [bx, bz] = hill.path[i + 1], dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      found.push([d, hill.heights[i] + (hill.heights[i + 1] - hill.heights[i]) * t]);
      best = Math.min(best, d);
    }
    // Where two stretches of road are about as close, mix their heights instead of stepping.
    let sum = 0, weight = 0;
    for (const [d, h] of found) { const w = Math.exp(-(d - best) / 2); sum += w * h; weight += w; }
    return { d: best, h: sum / weight };
  }
  return { d: Infinity, h: 0 };
}

export function heightAt(x, z) {
  const open = flatDistance(x, z);
  let h = (fbm(x / 130, z / 130) - .42) * 26 * smooth(open, 0, 90);
  const beyond = Math.max(x - BOUNDS.maxX, BOUNDS.minZ - z, z - BOUNDS.maxZ, 0);
  h += smooth(beyond, 0, 320) * (30 + 130 * fbm(x / 210 + 20, z / 210 + 5) ** 1.6);
  const coast = smooth(-x, 345, 430);
  h = h * (1 - coast) - 9 * coast;
  h = Math.max(h, VOLCANO.height * Math.max(0, 1 - Math.hypot(x - VOLCANO.x, z - VOLCANO.z) / VOLCANO.radius) ** 1.35);
  // A level corridor for the railway and for every road outside the passes.
  h *= smooth(Math.abs(x - RAIL_X), 9, 34);
  if (open > 0) h *= smooth(distanceToRoad(x, z), ROAD_HALF + 4, 36);
  const pass = nearestPass(x, z);
  if (pass.d < 48) { const t = smooth(pass.d, ROAD_HALF + 4, 48); h = pass.h * (1 - t) + h * t; }
  return h;
}

// A rock shed (open-ended tunnel) over the straightest part of the first pass.
export const SHED = (() => {
  let best = null;
  for (let i = 30; i < TOUGE.length - 36; i++) {
    const a = TOUGE[i], b = TOUGE[i + 6], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let bend = 0;
    for (let j = i; j <= i + 6; j++) bend = Math.max(bend, Math.abs((b[0] - a[0]) * (TOUGE[j][1] - a[1]) - (b[1] - a[1]) * (TOUGE[j][0] - a[0])) / length);
    if (!best || bend < best.bend) best = { bend, i, length, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length,
      y0: TOUGE_HEIGHT[i], y1: TOUGE_HEIGHT[i + 6] };
  }
  return { ...best, half: 8.4 };
})();

// ---------- Places. The same data drives the visuals and the hitboxes. ----------
function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const random = seeded(1907);
const rect = (x, z, w, d, extra = {}) => ({ x, z, w, d, ...extra });
const roadUnder = (r, margin) => {
  for (let x = -r.w / 2; ; x += 3) {
    for (let z = -r.d / 2; ; z += 3) {
      if (distanceToRoad(r.x + Math.min(x, r.w / 2), r.z + Math.min(z, r.d / 2)) < ROAD_HALF + margin) return true;
      if (z >= r.d / 2) break;
    }
    if (x >= r.w / 2) return false;
  }
};
const overlap = (a, b, gap = 2) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + gap;

export const TEMPLES = [{ x: -165, z: -160 }, { x: 675, z: 45 }];
export const SHRINES = [{ x: 160, z: 160 }, { x: 785, z: -55 }];
export const TOWER = { x: -46, z: -46 }, CLOCK = { x: 46, z: 46 };
export const GOVERNMENT = { x: 675, z: -55 };
export const CHURCHES = [{ x: -160, z: 40 }, { x: 785, z: 55 }];
export const STATION = { x: RAIL_X - 13, z: 20 };
export const LANDMARKS = [
  ...TEMPLES.flatMap(t => [rect(t.x, t.z, 24, 16), rect(t.x - 23, t.z + 8, 10, 10)]),
  ...SHRINES.map(s => rect(s.x, s.z - 8, 12, 9)),
  rect(TOWER.x, TOWER.z, 14, 14), rect(CLOCK.x, CLOCK.z, 14, 10),
  rect(GOVERNMENT.x, GOVERNMENT.z - 6, 46, 20),
  ...CHURCHES.map(c => rect(c.x, c.z, 12, 24)),
  rect(STATION.x, STATION.z, 8, 22),
  rect(STATION.x + 6.2, STATION.z, 8, 62)                       // station platform
];
const precinct = (x, z, r) => [...TEMPLES, ...SHRINES, ...CHURCHES, GOVERNMENT].some(p => Math.abs(x - p.x) < 30 + r && z > p.z - 24 - r && z < p.z + 40 + r);

// Shops face the street. face: +1 looks toward +X, -1 toward -X.
export const SHOPS = [];
const addShop = (x, z, face) => {
  const s = rect(x, z, 10, 13, { face, kind: SHOPS.length });
  if (!roadUnder(s, 2) && ![...LANDMARKS, ...SHOPS].some(o => overlap(s, o, .5))) SHOPS.push(s);
};
for (const z of [185, 165, 145, 125, 105]) { addShop(-97, z, 1); addShop(-63, z, -1); }
for (const z of [185, 165, 145]) { addShop(63, z, 1); addShop(97, z, -1); }
for (const z of [-55, -38, -21, 21, 38, 55]) { addShop(-223, z, -1); addShop(223, z, 1); addShop(-97, z - 150, 1); addShop(97, z + 2, -1); }
for (const z of [22, 39, 56, 73, 90]) { addShop(747, z, -1); addShop(823, z, 1); }
for (const z of [-92, -75, -58, -41]) addShop(747, z, -1);
for (const z of [-79, -62, -45, -28]) addShop(637, z, -1);

export const SUBWAYS = [rect(-92, 60, 5, 7), rect(92, -100, 5, 7), rect(-228, 100, 5, 7), rect(718, -18, 5, 7), rect(742, 18, 5, 7), rect(608, 60, 5, 7)]
  .filter(s => !roadUnder(s, 1.5) && ![...LANDMARKS, ...SHOPS].some(o => overlap(s, o, .5)));

const SOLIDS = [...LANDMARKS, ...SHOPS, ...SUBWAYS];
const STYLES = ['machiya', 'kaoku', 'dojo', 'gassho'];
export const BUILDINGS = [];
const addHouse = (x, z) => {
  const style = STYLES[Math.floor(random() * 4)];
  const w = style === 'dojo' ? 24 : 14 + random() * 8, d = style === 'dojo' ? 17 : 12 + random() * 8;
  const b = rect(x, z, w, d, { style, color: Math.floor(random() * 5) });
  if (!roadUnder(b, 4) && !precinct(x, z, Math.max(w, d) / 2) && Math.abs(x - RAIL_X) > w / 2 + 10 && ![...SOLIDS, ...BUILDINGS].some(o => overlap(b, o, 3))) BUILDINGS.push(b);
};
// Town blocks (the middle one is Odori Park)
for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
  if (i === 1 && j === 1) continue;
  const cx = (GRID[i] + GRID[i + 1]) / 2, cz = (GRID[j] + GRID[j + 1]) / 2;
  for (const ox of [-48, -18, 18, 48]) for (const oz of [-48, -16, 18, 48]) if (random() < .5) addHouse(cx + ox, cz + oz);
}
// Second city, then farmhouses among the rice fields
for (let x = 640; x <= 830; x += 27) for (let z = -92; z <= 95; z += 24) if (random() < .75) addHouse(x, z);
for (const [x, z] of [[345, -110], [380, 80], [470, -165], [530, -40], [555, 60], [300, 60], [480, 175], [575, -95], [360, 320], [505, 330], [870, 150], [660, 175], [-40, 345], [120, 340]]) addHouse(x, z);

// ---------- Rice fields ----------
export const PADDIES = [];
for (const [x0, x1, z0, z1] of [[305, 408, -80, 70], [434, 590, -150, 160], [300, 410, 300, 400], [640, 850, 150, 250]]) {
  for (let x = x0 + 11; x + 10 <= x1; x += 22) for (let z = z0 + 9; z + 8 <= z1; z += 18) {
    const p = rect(x, z, 20, 16);
    if (!roadUnder(p, 5) && ![...SOLIDS, ...BUILDINGS].some(o => overlap(p, o, 2)) && Math.abs(heightAt(x, z)) < 1.5) PADDIES.push(p);
  }
}

// ---------- Vending machines, flags, torii, lanterns, trees ----------
const inRect = (x, z, r, list) => list.some(o => Math.abs(x - o.x) < o.w / 2 + r && Math.abs(z - o.z) < o.d / 2 + r);
export const VENDING = [];     // { x, z, yaw }
const addVending = (x, z, yaw) => {
  if (distanceToRoad(x, z) > ROAD_HALF + 1.6 && !inRect(x, z, .9, [...SOLIDS, ...BUILDINGS]) && !VENDING.some(v => Math.hypot(v.x - x, v.z - z) < 1.6)) VENDING.push({ x, z, yaw, r: .75 });
};
for (const s of SHOPS.filter((_, i) => i % 2 === 0)) for (const k of [0, 1.4]) addVending(s.x + s.face * 4, s.z + 7.4 + k, s.face * Math.PI / 2);
for (const [x, z] of [[-90, 40], [88, 20], [-231, -200], [249, 200], [-120, -249], [120, 249], [612, -60], [848, 60], [300, -96], [575, 160], [-90, -262], [722, -190], [432, 40], [432, 44]]) addVending(x, z, Math.PI / 2);

export const FLAGS = [
  [GOVERNMENT.x - 14, GOVERNMENT.z + 12], [GOVERNMENT.x + 14, GOVERNMENT.z + 12], [STATION.x - 7, STATION.z + 13], [-58, 56], [58, -56],
  [-92, 95], [92, 95], [630, -122], [830, 122], [-72, 210], [-94, 210]
].filter(([x, z]) => distanceToRoad(x, z) > ROAD_HALF + 1).map(([x, z]) => ({ x, z, r: .15 }));

function torii(x, z, path) {
  let i = 1;
  for (let k = 1; k < path.length - 1; k++) if (Math.hypot(path[k][0] - x, path[k][1] - z) < Math.hypot(path[i][0] - x, path[i][1] - z)) i = k;
  const dx = path[i + 1][0] - path[i - 1][0], dz = path[i + 1][1] - path[i - 1][1], l = Math.hypot(dx, dz);
  return { x: path[i][0], z: path[i][1], dx: dx / l, dz: dz / l, half: 8 };
}
export const TORII = [torii(-55, 290, CURVES[1].path), torii(722, -190, TENGU), ...SHRINES.map(s => ({ x: s.x, z: s.z + 33, dx: 0, dz: 1, half: 3.2 }))];
export const LANTERNS = [];
for (let k = 0; k < 4; k++) for (const side of [-4.5, 4.5]) {
  for (const t of TEMPLES) LANTERNS.push({ x: t.x + side, z: t.z + 15 + k * 7, r: .5 });
  for (const s of SHRINES) LANTERNS.push({ x: s.x + side, z: s.z + 5 + k * 7, r: .5 });
}
// Hokkaido's arrow poles, which mark the road edge in deep snow.
export const ARROWS = [];
for (const path of [TOUGE, TENGU, CURVES[0].path]) for (let i = 4; i < path.length - 4; i += 6) {
  const [x, z] = path[i], [nx, nz] = path[i + 1], l = Math.hypot(nx - x, nz - z) || 1;
  const a = { x: x + (nz - z) / l * 7.7, z: z - (nx - x) / l * 7.7, r: .15, tx: x, tz: z };
  if (distanceToRoad(a.x, a.z) > ROAD_HALF + 1 && Math.hypot(x - SHED.x, z - SHED.z) > SHED.length / 2 + 6) ARROWS.push(a);
}

export const SIGNS = [];   // { type, x, z, yaw }  yaw points the face at oncoming drivers
function addSign(type, x, z, dirX, dirZ, half = ROAD_HALF) {
  // Japan drives on the left, so signs stand on the left verge of the direction of travel.
  const off = half + 1.2;
  const sign = { type, x: x + dirZ * off, z: z - dirX * off, yaw: Math.atan2(-dirX, -dirZ) };
  if (distanceToRoad(sign.x, sign.z) > ROAD_HALF + .6 && !inRect(sign.x, sign.z, .3, [...SOLIDS, ...BUILDINGS])) SIGNS.push(sign);
}
for (const [xs, zs] of [[GRID, GRID], [CITY.xs, CITY.zs]]) for (const x of xs) for (const z of zs) {
  if (x > xs[0]) addSign('Stop', x - 11, z, 1, 0);
  if (x < xs[xs.length - 1]) addSign('Stop', x + 11, z, -1, 0);
}
for (const x of GRID) { addSign('Speed_limit_50', x, 160, 0, -1); addSign('Speed_limit_40', x, -160, 0, 1); }
addSign('Turn_left', -80, -215, 0, -1);
addSign('Turn_right', 80, -215, 0, -1);
addSign('Slow_down', -80, -285, 0, -1);
addSign('Slow_down', 80, -262, 0, -1);
for (const c of HIGHWAYS) for (const i of [8, Math.floor(c.path.length / 2)]) {
  const [x, z] = c.path[i], [nx, nz] = c.path[i + 1], l = Math.hypot(nx - x, nz - z);
  addSign('Speed_limit_50', x, z, (nx - x) / l, (nz - z) / l, HIGHWAY_HALF);
}

const clear = (x, z, r) => distanceToRoad(x, z) > ROAD_HALF + 4 + r && Math.abs(x - RAIL_X) > r + 8 &&
  Math.hypot(x - SHED.x, z - SHED.z) > SHED.length / 2 + 12 && !inRect(x, z, r + 2, [...SOLIDS, ...BUILDINGS]) && !precinct(x, z, r) && !inRect(x, z, r + 1, PADDIES) &&
  !VENDING.some(v => Math.hypot(v.x - x, v.z - z) < r + 2);

export const TREES = [], BLOSSOMS = [];
for (let k = 0; k < 90; k++) {                              // Odori Park
  const x = (random() - .5) * 140, z = (random() - .5) * 140;
  if (clear(x, z, 2.5)) BLOSSOMS.push({ x, z, r: .4 });
}
for (let k = 0; k < 300; k++) {                             // blossom trees beside the paddy road and in the second city
  const p = CURVES[6].path, i = Math.floor(random() * (p.length - 1)), side = random() < .5 ? -1 : 1;
  const x = p[i][0] + side * (9 + random() * 8), z = p[i][1] + side * (9 + random() * 8);
  if (k < 60 && clear(x, z, 2)) BLOSSOMS.push({ x, z, r: .4 });
  const cx = 595 + random() * 300, cz = -130 + random() * 270;
  if (k < 160 && clear(cx, cz, 2.5)) BLOSSOMS.push({ x: cx, z: cz, r: .4 });
}
for (let k = 0; k < 3200 && TREES.length < 1100; k++) {
  const x = BOUNDS.minX + random() * (BOUNDS.maxX - BOUNDS.minX), z = BOUNDS.minZ + random() * (BOUNDS.maxZ - BOUNDS.minZ);
  const city = (x > -252 && x < 252 && z > -252 && z < 252) || (x > 595 && x < 872 && z > -140 && z < 140);
  if (!city && clear(x, z, 3)) TREES.push({ x, z, r: .45 });
}
export const POSTS = [];
for (const path of [TOUGE, TENGU]) for (let i = 2; i < path.length - 2; i += 3) {
  const [x, z] = path[i], [nx, nz] = path[i + 1];
  const len = Math.hypot(nx - x, nz - z) || 1;
  for (const side of [-1, 1]) {
    const px = x + side * (nz - z) / len * 7.4, pz = z - side * (nx - x) / len * 7.4;
    if (distanceToRoad(px, pz) > ROAD_HALF + .8 && pz < -260) POSTS.push({ x: px, z: pz, r: .15 });
  }
}
// Guardrails where the ground falls away beside a pass.
export const RAILS = [];
for (const { path, heights } of HILLS) for (const side of [-1, 1]) {
  let run = [];
  const end = () => { if (run.length > 1) RAILS.push(run); run = []; };
  for (let i = 0; i < path.length - 1; i++) {
    const [x, z] = path[i], [nx, nz] = path[i + 1], len = Math.hypot(nx - x, nz - z) || 1;
    const rx = side * -(nz - z) / len, rz = side * (nx - x) / len;
    const px = x + rx * 8.2, pz = z + rz * 8.2;
    const drop = heights[i] - heightAt(x + rx * 30, z + rz * 30);
    const inShed = Math.hypot(x - SHED.x, z - SHED.z) < SHED.length / 2 + 4;
    if (pz < -250 && !inShed && (drop > 1.5 || heights[i] > 14) && distanceToRoad(px, pz) > 7.6) run.push([px, pz]);
    else end();
  }
  end();
}
export const ROCKS = [];
for (let k = 0; k < 2600 && ROCKS.length < 130; k++) {
  const x = BOUNDS.minX + random() * (BOUNDS.maxX - BOUNDS.minX), z = BOUNDS.minZ + random() * 330, size = .5 + random() ** 2 * 1.6;
  if (clear(x, z, size) && heightAt(x, z) > 1) ROCKS.push({ x, z, r: size * .8, size });
}
export const POLES = [];
const streetPoles = (x, z0, z1, crossings) => {
  for (let z = z0 + 24; z < z1; z += 32) {
    if (crossings.some(g => Math.abs(z - g) < 18)) continue;
    const pole = { x: x + 8.8, z, r: .22, street: x };
    if (distanceToRoad(pole.x, pole.z) > ROAD_HALF + 1.5 && !inRect(pole.x, pole.z, .4, [...SOLIDS, ...BUILDINGS]) && !VENDING.some(v => Math.hypot(v.x - pole.x, v.z - pole.z) < 1.5)) POLES.push(pole);
  }
};
for (const x of GRID) streetPoles(x, GRID[0], GRID[3], GRID);
for (const x of CITY.xs) streetPoles(x, CITY.zs[0], CITY.zs[2], CITY.zs);

const line = (ax, az, bx, bz, r, gap) => {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / gap);
  return Array.from({ length: n + 1 }, (_, i) => ({ x: ax + (bx - ax) * i / n, z: az + (bz - az) * i / n, r }));
};
const barriers = RAILS.flatMap(run => run.slice(1).flatMap((p, i) => line(run[i][0], run[i][1], p[0], p[1], .2, 1)));
for (const side of [-1, 1]) {
  const ox = -SHED.dz * SHED.half * side, oz = SHED.dx * SHED.half * side, h = SHED.length / 2;
  barriers.push(...line(SHED.x + ox - SHED.dx * h, SHED.z + oz - SHED.dz * h, SHED.x + ox + SHED.dx * h, SHED.z + oz + SHED.dz * h, .5, 1));
}

// Overhead direction signs at both ends of the expressway. (dx, dz) is the way the reader is driving.
export const GANTRIES = [CURVES[3], CURVES[4]].flatMap(({ path, half }) => [[9, 1, 'Shinminato'], [path.length - 10, -1, 'Sapporo']].map(([i, way, to]) => {
  const [ax, az] = path[i - 1], [bx, bz] = path[i + 1], l = Math.hypot(bx - ax, bz - az) || 1;
  return { x: path[i][0], z: path[i][1], dx: (bx - ax) / l * way, dz: (bz - az) / l * way, half, to };
}));
// Coin parking behind the shops: one lot per row, reached by a paved driveway from the street.
export const PARKING = [], DRIVES = [], PARKED = [];
{
  const rows = [];
  for (const s of [...SHOPS].sort((a, b) => a.x - b.x || a.face - b.face || a.z - b.z)) {
    const row = rows.at(-1);
    if (row && row[0].x === s.x && row[0].face === s.face && s.z - row.at(-1).z <= 22) row.push(s); else rows.push([s]);
  }
  const solid = [...FLAGS, ...POLES, ...LANTERNS, ...SIGNS];
  const clear = (r, blockers, margin) => {
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 24; j++) {
      const x = r.x - r.w / 2 + r.w * i / 8, z = r.z - r.d / 2 + r.d * j / 24;
      if (distanceToRoad(x, z) < ROAD_HALF - .3 || Math.abs(heightAt(x, z)) > .3 || Math.abs(x - RAIL_X) < 14) return false;
    }
    return !blockers.some(o => overlap(r, o, margin)) && !solid.some(p => inRect(p.x, p.z, .6, [r]));
  };
  const pick = seeded(77);
  for (const row of rows) {
    const { x, face } = row[0], first = row[0].z - 6.5, last = row.at(-1).z + 6.5;
    const back = x - face * 5.5, road = x + face * 17;
    const middle = back - face * 5.2;                              // 10.4 m deep: an aisle, then the bays
    // Where the driveway can pass: either end of the row, or a gap between two shops.
    const ways = [last + 3, first - 3, ...row.slice(1).map((s, i) => (s.z + row[i].z) / 2)];
    let lot = null, drive = null;
    for (const length of [last - first, (last - first) * .6, 17]) for (const z of ways) {
      if (lot) break;
      const from = Math.max(first, Math.min(z - length / 2, last - length));
      const lo = Math.min(from, z - 2.6), hi = Math.max(from + Math.min(length, last - first), z + 2.6);
      const area = rect(middle, (lo + hi) / 2, 10.4, hi - lo, { face });
      const lane = rect((road - face * 6 + back) / 2, z, Math.abs(road - face * 6 - back), 5, { face, road });
      // A house in the way makes room for the parking; landmarks, shops and paddies do not.
      const fixed = [...LANDMARKS, ...SHOPS, ...SUBWAYS, ...PADDIES];
      if (clear(area, [...fixed, ...PARKING], .4) && clear(lane, fixed, .3) && !precinct(area.x, area.z, 6)) { lot = area; drive = lane; }
    }
    if (!lot) continue;
    PARKING.push(lot); DRIVES.push(drive);
    for (let i = VENDING.length - 1; i >= 0; i--) if (inRect(VENDING[i].x, VENDING[i].z, 1, [lot, drive])) VENDING.splice(i, 1);   // make way
    for (let i = BUILDINGS.length - 1; i >= 0; i--) if (overlap(BUILDINGS[i], lot, 1) || overlap(BUILDINGS[i], drive, 1)) BUILDINGS.splice(i, 1);
    const count = Math.floor((lot.d - 1.6) / 2.8), start = lot.z - count * 1.4;
    lot.bays = Array.from({ length: count }, (_, i) => start + i * 2.8 + 1.4);
    // Up to four cars, scattered along the row.
    const used = lot.bays.map(z => [pick(), z]).sort((a, b) => a[0] - b[0]).slice(0, 2 + Math.floor(pick() * 3));
    for (const [, z] of used) {
      PARKED.push({ x: lot.x - face * 2.6, z, heading: Math.PI / 2 + (pick() < .5 ? 0 : Math.PI), alongX: false, type: [0, 1, 3][Math.floor(pick() * 3)], colour: Math.floor(pick() * 6) });
    }
    // The pay machine sits at one end; the P sign marks the way in from the street.
    lot.machine = { x: lot.x - face * 4, z: lot.z + lot.d / 2 - .5, r: .4 };
    drive.sign = { x: road - face * 9.9, z: drive.z + 3.1, r: .2 };
  }
  for (const list of [TREES, BLOSSOMS]) for (let i = list.length - 1; i >= 0; i--) if (inRect(list[i].x, list[i].z, 1.5, [...PARKING, ...DRIVES])) list.splice(i, 1);
}
export const onPavement = (x, z) => onSidewalk(x, z) || inRect(x, z, 0, PARKING) || inRect(x, z, 0, DRIVES);

// The fried chicken shop: the one nearest the start.
Object.assign([...SHOPS].sort((a, b) => Math.hypot(a.x - START.x, a.z - START.z) - Math.hypot(b.x - START.x, b.z - START.z))[0], { chicken: true });

export const CIRCLES = [
  ...PARKING.map(lot => lot.machine), ...DRIVES.map(drive => drive.sign),
  ...GANTRIES.flatMap(g => [-1, 1].map(s => ({ x: g.x - g.dz * (g.half + 2) * s, z: g.z + g.dx * (g.half + 2) * s, r: .3 }))),
  ...ROCKS, ...POLES, ...barriers, ...LANTERNS, ...ARROWS, ...FLAGS, ...VENDING, ...TREES, ...BLOSSOMS, ...POSTS,
  ...TORII.flatMap(t => [-1, 1].map(s => ({ x: t.x - t.dz * t.half * s, z: t.z + t.dx * t.half * s, r: .5 }))),
  ...SIGNS.map(s => ({ x: s.x, z: s.z, r: .15 }))
];
export const RECTS = [...BUILDINGS, ...SOLIDS, ...PARKED.map(c => ({ x: c.x, z: c.z, w: c.alongX ? 1.7 : 4, d: c.alongX ? 4 : 1.7 }))].map(b => ({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 }));

// ---------- Collisions ----------
// A car is three overlapping circles along its length, so the hitbox rotates with it.
export const CAR_RADIUS = 1;
export const carCircles = car => [-1.25, 0, 1.25].map(o => ({ x: car.x - Math.sin(car.heading) * o, z: car.z - Math.cos(car.heading) * o }));

const CELL = 8, grid = new Map();
for (const o of CIRCLES) {
  const key = Math.floor(o.x / CELL) + ',' + Math.floor(o.z / CELL);
  (grid.get(key) || grid.set(key, []).get(key)).push(o);
}
function nearby(x, z) {
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL), out = [];
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) out.push(...(grid.get(a + ',' + b) || []));
  return out;
}

// Returns the push needed to get one car circle out of everything it overlaps.
function pushOut(c, others) {
  let px = 0, pz = 0;
  const away = (ox, oz, min) => {
    const dx = c.x + px - ox, dz = c.z + pz - oz, d = Math.hypot(dx, dz);
    if (d < min && d > 1e-6) { px += dx / d * (min - d); pz += dz / d * (min - d); }
  };
  for (const o of nearby(c.x, c.z)) away(o.x, o.z, o.r + CAR_RADIUS);
  for (const o of others) away(o.x, o.z, CAR_RADIUS * 2);
  for (const r of RECTS) {
    const x = c.x + px, z = c.z + pz;
    if (x < r.minX - 2 || x > r.maxX + 2 || z < r.minZ - 2 || z > r.maxZ + 2) continue;
    const nx = Math.max(r.minX, Math.min(r.maxX, x)), nz = Math.max(r.minZ, Math.min(r.maxZ, z));
    if (nx === x && nz === z) {          // centre is inside: leave by the nearest wall
      const exits = [[r.minX - CAR_RADIUS - x, 0], [r.maxX + CAR_RADIUS - x, 0], [0, r.minZ - CAR_RADIUS - z], [0, r.maxZ + CAR_RADIUS - z]];
      const [ex, ez] = exits.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0];
      px += ex; pz += ez;
    } else away(nx, nz, CAR_RADIUS);
  }
  return [px, pz];
}

// Raised pavements beside the town and city streets, in short lengths. `side` is the side of the road.
export const SIDEWALKS = [];
for (const [xs, zs] of [[GRID, GRID], [CITY.xs, CITY.zs]]) for (const alongZ of [true, false]) {
  const lines = alongZ ? xs : zs, cross = alongZ ? zs : xs;
  for (const v of lines) for (let i = 0; i < cross.length - 1; i++) for (const side of [-1, 1]) {
    // The north-south pavement owns each corner; the east-west one stops short of it.
    const from = cross[i] + (alongZ ? 6 : 9.2), to = cross[i + 1] - (alongZ ? 6 : 9.2), count = Math.ceil((to - from) / 4), step = (to - from) / count;
    for (let k = 0; k < count; k++) {
      const along = from + (k + .5) * step, off = v + side * 7.65;
      const p = alongZ ? { x: off, z: along, w: 3.1, d: step, side } : { x: along, z: off, w: step, d: 3.1, side };
      // Leave a gap where another road cuts through.
      const clear = [-.5, 0, .5].every(t => distanceToRoad(p.x + (alongZ ? 0 : t * step), p.z + (alongZ ? t * step : 0)) > 7.4);
      if (!clear || RECTS.some(r => p.x + p.w / 2 > r.minX && p.x - p.w / 2 < r.maxX && p.z + p.d / 2 > r.minZ && p.z - p.d / 2 < r.maxZ)) continue;
      // The kerb drops away where a driveway crosses.
      const gate = alongZ && DRIVES.find(d => Math.abs(d.x - p.x) < d.w / 2 + p.w / 2 && Math.abs(d.z - p.z) < d.d / 2 + p.d / 2);
      if (!gate) { SIDEWALKS.push(p); continue; }
      for (const [lo, hi] of [[p.z - p.d / 2, gate.z - gate.d / 2], [gate.z + gate.d / 2, p.z + p.d / 2]]) if (hi - lo > .3) SIDEWALKS.push({ ...p, z: (lo + hi) / 2, d: hi - lo });
    }
  }
}
export const onSidewalk = (x, z) => SIDEWALKS.some(p => Math.abs(x - p.x) <= p.w / 2 && Math.abs(z - p.z) <= p.d / 2);

// ---------- Driving ----------
export const MAX_SPEED = 35, MAX_REVERSE = 9, WHEELBASE = 2.6;

const STOCK = { power: 1, top: 1, brake: 1, grip: 1, drift: 1 };
export function stepCar(car, input, dt, others = []) {
  const { throttle, brake, steer, handbrake } = input;   // steer: -1 left, +1 right
  let v = car.speed;
  const tune = car.tune || STOCK, top = tune.max || MAX_SPEED * tune.top;
  if (handbrake) v -= Math.sign(v) * Math.min(Math.abs(v), (Math.abs(steer) > .1 ? 3 : 12) * dt);
  else if (throttle && !brake) v += (v < 0 ? 20 : 10 * tune.power * (1 - Math.max(v, 0) / (top * 1.15))) * dt;
  else if (brake && !throttle) v -= (v > 0 ? 22 * tune.brake : 7) * dt;
  else v -= Math.sign(v) * Math.min(Math.abs(v), (1.5 + Math.abs(v) * .12) * dt);
  const onRoad = distanceToRoad(car.x, car.z) <= ROAD_HALF + .5;
  if (!onRoad && Math.abs(v) > 11) v -= Math.sign(v) * Math.min(Math.abs(v) - 11, 14 * dt);   // grass is slow
  v = Math.max(-MAX_REVERSE, Math.min(top, v));

  // Less front-wheel angle at speed keeps the car controllable.
  const limit = Math.min(.55, Math.atan(WHEELBASE * 11 * tune.grip / Math.max(v * v, 1)));
  car.wheelAngle += (steer * limit - car.wheelAngle) * (1 - Math.exp(-22 * dt));
  let turn = -v * Math.tan(car.wheelAngle) / WHEELBASE * dt;
  // Drifting: `slip` is the angle between where the car points and where it is travelling.
  // A drift holds a set angle and turns at a steady rate, so it behaves the same every time.
  // It only starts with the handbrake, so normal driving keeps full grip.
  let slip = car.slip || 0;
  const ease = rate => 1 - Math.exp(-rate * dt);
  const starting = handbrake && v > 6 && Math.abs(steer) > .1;
  if (v > 6 && (starting || slip)) {
    const into = steer * slip < -.01;                 // steering the way the car is sliding
    const against = steer * slip > .01;               // counter-steering
    const holding = starting || (throttle && !brake && !against && Math.abs(slip) > .12);
    const before = slip;
    let course = turn * .5;                           // how much the direction of travel changes
    if (holding && (starting || into)) {
      slip += (-steer * Math.min(.85, .58 * tune.drift) - slip) * ease(handbrake ? 5 : 3.5);
      course = -steer * .95 * tune.drift * Math.min(v / 14, 1) * dt;
    } else if (holding) {
      slip *= Math.exp(-.9 * dt);                     // keys released: the slide fades gently
      course = slip * .9 * dt;                       // keep curving the same way
    } else slip *= Math.exp(-(handbrake ? 1.5 : 4.5) * dt);
    turn = course + slip - before;
    // On the throttle the slide settles at a steady speed (about 70 to 85 km/h).
    if (holding && throttle) v = car.speed + (car.speed < 19 ? 5 : car.speed > 24 ? -5 : -.5) * dt;
    else v -= Math.min(v, Math.abs(slip) * 4 * dt);
    if (!handbrake && Math.abs(slip) < .03) slip = 0;
  } else slip = 0;
  car.heading += turn;
  car.slip = slip;
  car.speed = v;
  car.impact = 0;   // how hard something was hit during this step, for sound and shake

  // Move in small steps so fast cars cannot jump through posts.
  const steps = Math.max(1, Math.ceil(Math.abs(v) * dt / .4));
  const obstacles = others.flatMap(o => o.isTrain ? [o] : carCircles(o));
  for (let s = 0; s < steps; s++) {
    car.x -= Math.sin(car.heading - car.slip) * car.speed * dt / steps;
    car.z -= Math.cos(car.heading - car.slip) * car.speed * dt / steps;
    let hit = false;
    for (let pass = 0; pass < 3; pass++) {
      for (const c of carCircles(car)) {
        const [px, pz] = pushOut(c, obstacles);
        if (!px && !pz) continue;
        car.x += px; car.z += pz; hit = true;
        // Lose only the speed that was going into the obstacle, so glancing hits slide.
        const len = Math.hypot(px, pz);
        const into = -(-Math.sin(car.heading - car.slip) * px - Math.cos(car.heading - car.slip) * pz) / len * Math.sign(car.speed);
        if (into > 0) car.impact = Math.max(car.impact, into * Math.abs(car.speed));
        if (into > 0) car.speed *= 1 - Math.min(1, into * into);
      }
      if (!hit) break;
    }
    car.x = Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, car.x));
    car.z = Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, car.z));
  }
}

// ---------- Train ----------
// A four-car train runs north to south and comes round again about once a minute.
export const TRAIN = { z: -250, speed: 18, length: 62, kind: 'diesel', away: 0, since: 0, served: false };
export const TRAIN_WAIT = 10;             // seconds standing at the station
export const STEAM_SPEED = 14;
const GONE = -2000;                        // where the train is kept between visits
// A train appears every three to five minutes, taking turns: the station train, which calls at
// Inaho, then a coal-fired steam train, which runs straight through.
export function stepTrain(train, dt, random = Math.random) {
  if (train.away > 0) {
    train.away -= dt; train.z = GONE; train.speed = 0;
    if (train.away > 0) return;
    train.away = 0; train.since = 0; train.served = false;
    train.kind = train.kind === 'steam' ? 'diesel' : 'steam';
    train.z = -520; train.speed = train.kind === 'steam' ? STEAM_SPEED : TRAIN.speed;
    return;
  }
  train.since = (train.since || 0) + dt;
  const leave = () => {
    if (train.z <= 520) return;
    train.away = Math.max(45, 180 + random() * 120 - train.since); train.z = GONE; train.speed = 0;
  };
  if (train.kind === 'steam') { train.speed = STEAM_SPEED; train.braking = false; train.z += train.speed * dt; leave(); return; }
  if (train.wait > 0) {
    train.wait -= dt; train.speed = 0;
    if (train.wait > 0) return;
    train.wait = 0; train.served = true;
  }
  const left = STATION.z - train.z;
  let target = TRAIN.speed;
  if (!train.served && left > 0) target = Math.min(target, Math.sqrt(5 * left) + .6);
  train.braking = target < train.speed - .01;
  train.speed = target < train.speed ? target : Math.min(target, train.speed + 2 * dt);
  const move = train.speed * dt;
  if (!train.served && left >= 0 && move >= left) { train.z = STATION.z; train.speed = 0; train.braking = false; train.wait = TRAIN_WAIT; return; }
  train.z += move;
  if (left < 0) train.served = true;       // started beyond the station
  leave();
}
export const trainCircles = train => Array.from({ length: TRAIN.length / 2 + 1 }, (_, i) => ({ x: RAIL_X, z: train.z - TRAIN.length / 2 + i * 2, isTrain: true, heading: 0 }));

// ---------- What can be heard ----------
const clamp01 = v => Math.max(0, Math.min(1, v));
// Levels from 0 to 1 for the surroundings, and where the train is compared with the listener.
export function soundscape(car, train) {
  const dx = RAIL_X - car.x, dz = Math.max(-TRAIN.length / 2, Math.min(TRAIN.length / 2, car.z - train.z)) + train.z - car.z;
  const distance = Math.hypot(dx, dz);
  const paddy = PADDIES.reduce((best, p) => Math.min(best, Math.hypot(Math.max(0, Math.abs(car.x - p.x) - p.w / 2), Math.max(0, Math.abs(car.z - p.z) - p.d / 2))), Infinity);
  const road = distanceToRoad(car.x, car.z), speed = Math.abs(car.speed);
  return {
    distance,
    pan: distance > 1 ? (dx * Math.cos(car.heading) - dz * Math.sin(car.heading)) / distance : 0,     // -1 left, 1 right
    sea: clamp01((-200 - car.x) / 100),
    paddy: clamp01(1 - paddy / 45),
    splash: paddy === 0 ? clamp01(speed / 12) : 0,
    grass: paddy > 0 && road > ROAD_HALF + .5 && !onPavement(car.x, car.z) ? clamp01(speed / 14) : 0,     // tyres on the verge
    verge: clamp01((road - ROAD_HALF) / 14)                                  // how far out into the open
  };
}

// ---------- Traffic ----------
// A closed route, offset into the left lane. Points are [x, z, isSharpCorner].
function loop(corners) {
  const n = corners.length;
  const left = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / d * 3, -(b[0] - a[0]) / d * 3]; };
  return corners.map((c, i) => {
    const before = corners[(i + n - 1) % n], after = corners[(i + 1) % n];
    const sharp = Math.abs(Math.atan2((c[0] - before[0]) * (after[1] - c[1]) - (c[1] - before[1]) * (after[0] - c[0]), (c[0] - before[0]) * (after[0] - c[0]) + (c[1] - before[1]) * (after[1] - c[1]))) > .7;
    const a = left(before, c), b = left(c, after);
    const sum = [a[0] + b[0], a[1] + b[1]];
    const k = sharp ? 1 : 3 / (Math.hypot(...sum) || 1);
    return [c[0] + sum[0] * k, c[1] + sum[1] * k, sharp];
  });
}
const thin = path => path.filter((_, i) => i % 3 === 0 && i < path.length - 2);
export const ROUTES = [
  loop([[-80, 80], [-80, -80], [80, -80], [80, 80]]),
  loop([[240, 240], [240, -240], [-240, -240], [-240, 240]]),
  loop([...thin(CURVES[0].path), [-240, 240]]),                                  // coast road
  loop([...thin(CURVES[3].path), [620, -110], ...thin(CURVES[5].path.slice()).map(p => p), [840, 110], ...thin([...CURVES[4].path].reverse()), [240, 80]]),
  loop([[620, 0], [620, -110], [840, -110], [840, 0]]),
  // The two mountain passes: up one lane, turn around, back down the other.
  ...[TOUGE, TENGU].map(pass => { const p = thin(pass); return loop([...p, ...p.slice(1, -1).reverse()]); })
];

export function createTraffic(route, speed, along = 0) {
  const path = ROUTES[route], n = path.length;
  const lengths = path.map((p, i) => Math.hypot(path[(i + 1) % n][0] - p[0], path[(i + 1) % n][1] - p[1]));
  let left = lengths.reduce((a, b) => a + b) * (along % 1), i = 0;
  while (left > lengths[i]) left -= lengths[i++];
  const a = path[i], b = path[(i + 1) % n], t = left / lengths[i];
  const car = { route, next: (i + 1) % n, x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, speed: 0, cruise: speed, heading: 0, waited: 0 };
  car.heading = Math.atan2(a[0] - b[0], a[1] - b[1]);
  return car;
}

// Start `plan` ([route, how many] pairs) as far from each other and from `avoid` as their loops allow.
export function placeTraffic(plan, avoid) {
  const cars = [], taken = [avoid];
  for (const [route, count] of plan) for (let k = 0; k < count; k++) {
    let best = null, room = -1;
    for (let n = 0; n < 40; n++) {
      const car = createTraffic(route, 11 + cars.length % 4 * 1.5, (n + .35) / 40);
      const gap = Math.min(...taken.map(p => Math.hypot(p.x - car.x, p.z - car.z)));
      if (gap > room) { best = car; room = gap; }
    }
    cars.push(best); taken.push(best);
  }
  return cars;
}

export function stepTraffic(car, dt, others, train) {
  const path = ROUTES[car.route];
  let [tx, tz] = path[car.next];
  let dist = Math.hypot(tx - car.x, tz - car.z);
  // Wait for anything directly ahead.
  const fx = -Math.sin(car.heading), fz = -Math.cos(car.heading);
  const blockedBy = o => {
    const dx = o.x - car.x, dz = o.z - car.z, ahead = dx * fx + dz * fz;
    return ahead > 0 && ahead < 9 && Math.abs(dx * fz - dz * fx) < 2.6;
  };
  // After a long wait, ignore other traffic for a few seconds and creep through.
  car.creep = Math.max(0, (car.creep || 0) - dt);
  let blocked = others.some(o => o !== car && !o.isTrain && (o.isPlayer || !car.creep) && blockedBy(o));
  car.waited = blocked ? car.waited + dt : 0;
  if (car.waited > 4) { car.creep = 3; car.waited = 0; }
  // Keep a good gap to the traffic in front, so cars stay spread out.
  let follow = Infinity;
  for (const o of others) {
    if (o === car || o.isTrain || o.isPlayer || o.route === undefined) continue;
    const dx = o.x - car.x, dz = o.z - car.z, ahead = dx * fx + dz * fz;
    if (ahead >= 9 && ahead < 40 && Math.abs(dx * fz - dz * fx) < 3 && Math.cos(o.heading - car.heading) > .7) follow = Math.min(follow, 4 + car.cruise * (ahead - 9) / 35);
  }
  // Level crossing: wait at the barrier while the train is near.
  const toRail = RAIL_X - car.x;
  if (train && Math.abs(toRail) > 6 && Math.abs(toRail) < 20 && Math.sign(toRail) === Math.sign(fx) && Math.abs(fx) > .5 &&
      train.z + TRAIN.length / 2 > car.z - 90 && train.z - TRAIN.length / 2 < car.z + 10) blocked = true;
  // Ease off for bends.
  const bend = Math.abs(Math.atan2(Math.sin(Math.atan2(car.x - tx, car.z - tz) - car.heading), Math.cos(Math.atan2(car.x - tx, car.z - tz) - car.heading)));
  const target = blocked ? 0 : Math.min(follow, dist < 14 && path[car.next][2] ? Math.min(car.cruise, 6) : car.route > 4 && bend > .2 ? Math.min(car.cruise, 9) : car.cruise);
  car.speed += Math.max(-30 * dt, Math.min(5 * dt, target - car.speed));
  if (dist < 4.5) { car.next = (car.next + 1) % path.length; [tx, tz] = path[car.next]; dist = Math.hypot(tx - car.x, tz - car.z); }
  const want = Math.atan2(car.x - tx, car.z - tz);
  const turn = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading));
  const maxTurn = Math.abs(car.speed) * dt / 4;
  car.heading += Math.max(-maxTurn, Math.min(maxTurn, turn));
  car.x -= Math.sin(car.heading) * car.speed * dt;
  car.z -= Math.cos(car.heading) * car.speed * dt;
}

// 引擎：纯函数式绘制工具。所有画面都由时间 t 决定（同一 t 永远画出同一帧），方便逐帧渲染。
'use strict';

const W = 1920, H = 1080;
const FONT = 'FP';            // Fusion Pixel 12px（像素字体，整数倍缩放最清晰）
const PX = 4;                 // 默认像素放大倍数

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const prog = (t, start, dur) => clamp((t - start) / dur);
const E = {
  lin: t => t,
  inCubic: t => t * t * t,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outElastic: t => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1),
  outBounce: t => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};
// 进入-停留-退出 的不透明度包络
const env = (t, a, b, fin = 0.25, fout = 0.25) => Math.min(prog(t, a, fin), 1 - prog(t, b - fout, fout));

function hash(i) {
  let n = (i | 0) ^ 0x9e3779b9;
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const hash2 = (a, b) => hash(a * 7919 + b * 104729 + 13);
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}

const rgb = (c, k = 1, a = 1) => `rgba(${Math.round(clamp(c[0] * k, 0, 255))},${Math.round(clamp(c[1] * k, 0, 255))},${Math.round(clamp(c[2] * k, 0, 255))},${a})`;
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// ---------------------------------------------------------------- 方块纹理（程序生成 16×16）
function makeTex(seed, fn) {
  const [c, g] = canvas(16, 16);
  const img = g.createImageData(16, 16);
  const r = rng(seed);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const p = fn(x, y, r);
    const i = (y * 16 + x) * 4;
    img.data[i] = clamp(p[0], 0, 255); img.data[i + 1] = clamp(p[1], 0, 255); img.data[i + 2] = clamp(p[2], 0, 255);
    img.data[i + 3] = p[3] === undefined ? 255 : p[3];
  }
  g.putImageData(img, 0, 0);
  return c;
}
const jitter = (base, r, amt) => { const k = 1 + (r() - 0.5) * amt; return [base[0] * k, base[1] * k, base[2] * k]; };

function shadeTex(tex, k) {
  const [c, g] = canvas(16, 16);
  g.drawImage(tex, 0, 0);
  const img = g.getImageData(0, 0, 16, 16);
  for (let i = 0; i < img.data.length; i += 4) { img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k; }
  g.putImageData(img, 0, 0);
  return c;
}

const TEAM = {
  red: hex('#d6413b'), blue: hex('#3b6fd6'), green: hex('#4fb83b'), yellow: hex('#e8c33a'),
  white: hex('#e9ecec'), purple: hex('#8a3bd6'), orange: hex('#e8863a'), gray: hex('#7d7d7d'),
};

const TEX = {};
function buildTextures() {
  const grass = [95, 159, 53], dirt = [134, 96, 67], stone = [125, 125, 125];
  TEX.grassTop = makeTex(1, (x, y, r) => jitter(r() < 0.12 ? [74, 133, 40] : grass, r, 0.22));
  TEX.dirt = makeTex(2, (x, y, r) => jitter(r() < 0.1 ? [104, 72, 50] : dirt, r, 0.2));
  TEX.grassSide = makeTex(3, (x, y, r) => {
    const edge = 3 + ((hash2(x, 5) * 3) | 0);
    return y < edge ? jitter(grass, r, 0.2) : jitter(r() < 0.1 ? [104, 72, 50] : dirt, r, 0.2);
  });
  TEX.stone = makeTex(4, (x, y, r) => jitter(r() < 0.12 ? [100, 100, 100] : stone, r, 0.16));
  TEX.planks = makeTex(5, (x, y, r) => {
    const seam = y % 4 === 3 || (x === ((y >> 2) % 2 ? 4 : 11) && y % 4 !== 3);
    return jitter(seam ? [110, 84, 48] : [168, 132, 80], r, 0.1);
  });
  TEX.log = makeTex(6, (x, y, r) => jitter(x % 4 === 0 ? [72, 56, 34] : [102, 81, 49], r, 0.18));
  TEX.obsidian = makeTex(7, (x, y, r) => r() < 0.08 ? [70, 40, 110] : jitter([22, 18, 34], r, 0.4));
  TEX.endstone = makeTex(8, (x, y, r) => jitter(r() < 0.1 ? [190, 190, 130] : [221, 223, 165], r, 0.08));
  TEX.sandstone = makeTex(9, (x, y, r) => jitter(y < 3 ? [226, 214, 166] : [210, 196, 148], r, 0.06));
  TEX.brick = makeTex(10, (x, y, r) => {
    const row = y >> 2, mortar = y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7;
    return jitter(mortar ? [170, 160, 150] : [150, 82, 58], r, 0.12);
  });
  TEX.gold = makeTex(11, (x, y, r) => (x === 0 || y === 0) ? [255, 250, 170] : (x === 15 || y === 15) ? [200, 150, 30] : jitter([250, 212, 60], r, 0.08));
  TEX.iron = makeTex(12, (x, y, r) => (x === 0 || y === 0) ? [250, 250, 250] : (x === 15 || y === 15) ? [160, 160, 160] : jitter([214, 214, 214], r, 0.05));
  TEX.diamond = makeTex(13, (x, y, r) => (x === 0 || y === 0) ? [200, 255, 250] : (x === 15 || y === 15) ? [40, 160, 150] : jitter([98, 230, 222], r, 0.08));
  TEX.emerald = makeTex(14, (x, y, r) => (x === 0 || y === 0) ? [150, 255, 180] : (x === 15 || y === 15) ? [20, 120, 50] : jitter([42, 200, 88], r, 0.1));
  TEX.glass = makeTex(15, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15) ? [220, 240, 255, 230] : (x === y + 3 || x === y + 4) ? [255, 255, 255, 120] : [190, 225, 255, 50]);
  TEX.clay = makeTex(16, (x, y, r) => jitter([160, 110, 80], r, 0.08));
  for (const [name, col] of Object.entries(TEAM)) {
    TEX['wool_' + name] = makeTex(20 + name.length * 7, (x, y, r) => jitter(((x + y) % 4 === 0) ? col.map(v => v * 0.88) : col, r, 0.1));
  }
  // 预先计算三个面的明暗（顶面最亮，右侧面最暗）
  for (const k of Object.keys(TEX)) {
    const t = TEX[k];
    TEX[k] = { top: t, left: shadeTex(t, 0.8), right: shadeTex(t, 0.62), base: t };
  }
  TEX.grass = { top: TEX.grassTop.top, left: TEX.grassSide.left, right: TEX.grassSide.right, base: TEX.grassTop.base };
}

// ---------------------------------------------------------------- 等距投影
// x 轴指向右下，y 轴指向左下，z 轴向上。a = 半个格子宽。
class Iso {
  constructor(ox, oy, a) { this.ox = ox; this.oy = oy; this.a = a; this.b = a / 2; this.c = a * 1.08; }
  p(x, y, z) { return [this.ox + (x - y) * this.a, this.oy + (x + y) * this.b - z * this.c]; }
}

function face(g, tex, O, U, V, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.setTransform(U[0] / 16, U[1] / 16, V[0] / 16, V[1] / 16, O[0], O[1]);
  g.drawImage(tex, -0.35, -0.35, 16.7, 16.7);
  g.restore();
}
const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];

// 画一个任意尺寸的长方体（纹理会拉伸到每个面）
function box(g, iso, x, y, z, w, d, h, tex, alpha = 1) {
  const T = typeof tex === 'string' ? TEX[tex] : tex;
  const top = T.top, left = T.left, right = T.right;
  const p000 = iso.p(x, y + d, z + h), p100 = iso.p(x + w, y + d, z + h);
  // 顶面：原点 (x,y,z+h)，U 沿 x，V 沿 y
  const o = iso.p(x, y, z + h);
  face(g, top, o, sub(iso.p(x + w, y, z + h), o), sub(iso.p(x, y + d, z + h), o), alpha);
  // 左面（朝 +y）：原点 (x,y+d,z+h)，U 沿 x，V 向下
  face(g, left, p000, sub(p100, p000), sub(iso.p(x, y + d, z), p000), alpha);
  // 右面（朝 +x）：原点 (x+w,y+d,z+h)，U 沿 -y，V 向下
  const q = iso.p(x + w, y + d, z + h);
  face(g, right, q, sub(iso.p(x + w, y, z + h), q), sub(iso.p(x + w, y + d, z), q), alpha);
}

// 按画家算法排序（远的先画）
function drawBlocks(g, iso, blocks, t = 1e9) {
  const list = blocks.slice().sort((A, B) => (A.x + A.y) - (B.x + B.y) || A.z - B.z || A.x - B.x);
  for (const b of list) {
    if (b.draw) { b.draw(g, iso, t); continue; }
    let dz = 0, alpha = 1;
    if (b.appear !== undefined) {
      const k = prog(t, b.appear, 0.35);
      if (k <= 0) continue;
      dz = (1 - E.outBack(k)) * 1.5; alpha = Math.min(1, k * 2.5);
    }
    if (b.vanish !== undefined && t >= b.vanish) continue;
    box(g, iso, b.x, b.y, b.z + dz, b.w || 1, b.d || 1, b.h || 1, b.tex, alpha);
  }
}

// 漂浮岛：顶层草方块，下面泥土、石头逐层收窄成倒锥
function island(cx, cy, r, seed, opts = {}) {
  const out = [], R = rng(seed);
  const depth = opts.depth || Math.max(2, Math.round(r * 0.9));
  for (let z = 0; z >= -depth; z--) {
    const rr = r * (1 - (-z / (depth + 1)) * 0.85) + 0.3;
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const dist = Math.sqrt(dx * dx + dy * dy) + (hash2(x * 3 + z, y * 5 + seed) - 0.5) * 0.9;
      if (dist > rr) continue;
      const tex = z === 0 ? (opts.top || 'grass') : z > -2 ? (opts.mid || 'dirt') : (opts.bottom || 'stone');
      out.push({ x, y, z, tex });
    }
  }
  R();
  return out;
}

// 床（两格长，沿 x 方向；头部在 x 较小的一端）
function bedModel(x, y, z, color, opts = {}) {
  return {
    x: x + 1, y, z: z + 0.01,
    draw(g, iso, t) {
      let jx = 0, jy = 0;
      if (opts.shake) { const s = opts.shake(t); jx = (hash(Math.floor(t * 60)) - 0.5) * s; jy = (hash(Math.floor(t * 60) + 9) - 0.5) * s; }
      if (opts.hidden && opts.hidden(t)) return;
      g.save(); g.translate(jx, jy);
      box(g, iso, x, y, z, 2, 1, 0.22, 'planks');
      box(g, iso, x, y, z + 0.22, 2, 1, 0.32, 'wool_' + color);
      box(g, iso, x + 0.12, y + 0.12, z + 0.54, 0.62, 0.76, 0.12, 'wool_white');
      if (opts.cracks) drawCracks(g, iso, x, y, z + 0.54, opts.cracks(t));
      g.restore();
    },
  };
}
function drawCracks(g, iso, x, y, z, k) {
  if (k <= 0) return;
  const n = Math.floor(k * 14);
  g.save();
  g.fillStyle = 'rgba(20,10,10,0.85)';
  for (let i = 0; i < n; i++) {
    const u = hash(i * 3 + 1) * 2, v = hash(i * 3 + 2);
    const [px, py] = iso.p(x + u, y + v, z);
    const s = Math.max(3, iso.a / 9);
    g.fillRect(Math.round(px), Math.round(py), s * (1 + (i % 3)), s);
  }
  g.restore();
}

// ---------------------------------------------------------------- 像素精灵
// 每个精灵是字符画 + 调色板；'.' 透明
const SPRITES = {
  player: [
    '....hhhhhh....',
    '....hhhhhh....',
    '....hsssss....',
    '....seesse....',
    '....ssssss....',
    '....ssmmss....',
    '..tttttttttt..',
    '.ttttttttttTt.',
    '.ttttttttttTt.',
    '.ttttttttttTt.',
    '.sstttttttTss.',
    '.ss.pppppp.ss.',
    '....pppppp....',
    '....pp..pp....',
    '....pp..pp....',
    '....bb..bb....',
  ],
  playerStep: [
    '....hhhhhh....',
    '....hhhhhh....',
    '....hsssss....',
    '....seesse....',
    '....ssssss....',
    '....ssmmss....',
    '..tttttttttt..',
    '.ttttttttttTt.',
    '.ttttttttttTt.',
    '.ttttttttttTt.',
    '.sstttttttTss.',
    '.ss.pppppp.ss.',
    '....pppppp....',
    '...pp....pp...',
    '...pp....pp...',
    '...bb....bb...',
  ],
  merchant: [
    '....kkkkkk....',
    '...kkkkkkkk...',
    '....ssssss....',
    '....seesse....',
    '....ssssss....',
    '....sbbbbs....',
    '..rrrrrrrrrr..',
    '.rrrrwwwwrrrr.',
    '.rrrrwwwwrrrr.',
    '.ssrrwwwwrrss.',
    '...rrwwwwrr...',
    '...rrwwwwrr...',
    '...rrrrrrrr...',
    '...rrrrrrrr...',
    '...rrr..rrr...',
    '...dd....dd...',
  ],
};
const SPRITE_PAL = {
  h: '#4a3222', s: '#e0ac84', e: '#2b2b44', m: '#b07a5a', p: '#3a3f6b', b: '#2a2a2a', T: null, t: null,
  k: '#6b3f1f', r: '#7a5230', w: '#d9c9a6', d: '#3a2a1a',
};

// 物品图标（字符画，每个图标逐行等宽）
const ICONS = {
  sword: ['..............aa', '.............awa', '............awla', '...........awla.', '..........awla..', '.........awla...', '........awla....', '..d....awla.....', '..dd..awla......', '...ddawla.......', '....ddla........', '....kdd.........', '...kkkdd........', '..kkk..dd.......', '.kkk............', '.kk.............'],
  pickaxe: ['...aaaaaaaa.....', '..awwwwwwwwa....', '.aww......wwa...', 'aw....dd....wa..', 'a....dd......a..', '.....dd.........', '....dd..........', '....dd..........', '...dd...........', '...dd...........', '..dd............', '..dd............', '.dd.............', '.dd.............', 'dd..............', 'd...............'],
  chest: ['..aaa......aaa..', '.alla......alla.', '.allaaaaaaaalla.', '.alllllllllllla.', '.alllllllllllla.', '..alllllllllla..', '..alllllllllla..', '..allllwwlllla..', '..alllllllllla..', '..alllllllllla..', '..alllllllllla..', '..aaaaaaaaaaaa..'],
  block: ['.aaaaaaaaaaaaaa.', '.agggggggggggga.', '.agggggggggggga.', '.aggdggggdgggda.', '.adddddddddddda.', '.addlddddddldda.', '.adddddddddddda.', '.adddldddddddda.', '.adddddddddddda.', '.addddddlddddda.', '.adddddddddddda.', '.aaaaaaaaaaaaaa.'],
  ingot: ['.....aaaaaaaaa..', '....awwllllllla.', '...allllllllla..', '..allllllllla...', '.aaaaaaaaaaa....', '.ddddddddddd....'],
  gem: ['....aaaaaaaa....', '...awwllllllla..', '..awllllllllla..', '.aaaaaaaaaaaaaa.', '.alllllllllllla.', '..alllllllllla..', '...allllllla....', '....alllllla....', '.....alllla.....', '......alla......', '.......aa.......'],
  heart: ['..aaa...aaa..', '.awlla.allla.', 'awlllllllllla', 'allllllllllla', 'allllllllllla', '.allllllllla.', '..allllllla..', '...allllla...', '....allla....', '.....ala.....', '......a......'],
  coin: ['...aaaaaa...', '.aallllllaa.', '.alwwllllla.', 'alwllldlllla', 'allllldlllla', 'allllldlllla', 'allllldlllla', 'allllldlllla', '.alllllllla.', '.aallllllaa.', '...aaaaaa...'],
  egg: ['....aaaa....', '...allpla...', '..allllpla..', '..alplllla..', '.allllllpla.', '.alllplllla.', '.alllllllla.', '.aplllllpla.', '.alllllllla.', '..allpllla..', '...alllla...', '....aaaa....'],
  shield: ['aaaaaaaaaaaa', 'awwlllllllla', 'awllllllllla', 'alllllllllla', 'alllllllllla', 'alllllllllla', '.alllllllla.', '.alllllllla.', '..alllllla..', '...alllla...', '....alla....', '.....aa.....'],
  star: ['......a......', '.....ala.....', '.....ala.....', 'aaaaalllaaaaa', '.allllllllla.', '..allllllla..', '...allllla...', '..alla.alla..', '.ala.....ala.', '.a.........a.'],
  server: ['aaaaaaaaaaaaaa', 'alggllllllllla', 'alllllllllllla', 'aaaaaaaaaaaaaa', 'alggllllllllla', 'alllllllllllla', 'aaaaaaaaaaaaaa', 'alggllllllllla', 'alllllllllllla', 'aaaaaaaaaaaaaa'],
  trophy: ['..aaaaaaaaaa..', 'aaawllllllllaa', 'a.awllllllla.a', 'a.alllllllla.a', '.aallllllllaa.', '...alllllla...', '....alllla....', '......aa......', '......aa......', '....aaaaaa....', '...alllllla...', '...aaaaaaaa...'],
  play: ['a......', 'aa.....', 'aaa....', 'aaaa...', 'aaaaa..', 'aaaaaa.', 'aaaaa..', 'aaaa...', 'aaa....', 'aa.....', 'a......'],
};
for (const [k, rows] of Object.entries(ICONS)) if (new Set(rows.map(r => r.length)).size !== 1) console.warn('icon rows uneven:', k);
const ICON_PAL = {
  sword: { a: '#2a2a36', w: '#ffffff', l: '#c8d3db', d: '#c9a227', k: '#6b4a2b' },
  pickaxe: { a: '#1d4f4b', w: '#7fe9df', d: '#7a5230' },
  chest: { a: '#2a2f36', l: '#9aa6b0', w: '#e6eef4' },
  block: { a: '#2a1d12', g: '#5f9f35', d: '#7a5638', l: '#9a6e48' },
  ingot_iron: { a: '#5a5a5a', l: '#dcdcdc', w: '#ffffff', d: '#8a8a8a' },
  ingot_gold: { a: '#7a5a06', l: '#ffd84a', w: '#fff6c0', d: '#b8860b' },
  ingot_bronze: { a: '#4a200c', l: '#c8703a', w: '#f0b080', d: '#8a4520' },
  gem_diamond: { a: '#15625c', l: '#6ff2e8', w: '#e8fffd' },
  gem_emerald: { a: '#0b4d20', l: '#2fd36a', w: '#d9ffe6' },
  heart: { a: '#4a0a0a', l: '#e0262e', w: '#ffb3b3' },
  coin: { a: '#7a5208', l: '#f2c23a', w: '#fff3c0', d: '#b8860b' },
  egg: { a: '#050208', l: '#1d1430', p: '#b45cff' },
  shield: { a: '#2a1d08', l: '#4f7bd6', w: '#cfe0ff' },
  star: { a: '#7a5208', l: '#ffd84a' },
  server: { a: '#1a1e26', l: '#59627a', g: '#3dff6e' },
  trophy: { a: '#6a4a04', l: '#ffd84a', w: '#fff6c8' },
  play: { a: '#ffffff' },
};

const _spriteCache = new Map();
function spriteCanvas(rows, pal) {
  const key = rows.join('|') + JSON.stringify(pal);
  if (_spriteCache.has(key)) return _spriteCache.get(key);
  const w = Math.max(...rows.map(r => r.length)), h = rows.length;
  const [c, g] = canvas(w, h);
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const col = pal[ch];
    if (!col) return;
    g.fillStyle = col; g.fillRect(x, y, 1, 1);
  }));
  _spriteCache.set(key, c);
  return c;
}
function drawSprite(g, rows, pal, x, y, scale, opts = {}) {
  const c = spriteCanvas(rows, pal);
  g.save();
  g.globalAlpha *= opts.alpha === undefined ? 1 : opts.alpha;
  g.translate(Math.round(x), Math.round(y));
  if (opts.rot) g.rotate(opts.rot);
  if (opts.flip) g.scale(-1, 1);
  const w = c.width * scale, h = c.height * scale;
  g.drawImage(c, Math.round(-w * (opts.ax ?? 0.5)), Math.round(-h * (opts.ay ?? 1)), w, h);
  g.restore();
}
function icon(g, name, x, y, scale = PX, opts = {}) {
  const palKey = opts.pal || name;
  const rows = ICONS[name.split('_')[0]];
  drawSprite(g, rows, ICON_PAL[palKey], x, y, scale, { ax: 0.5, ay: 0.5, ...opts });
}
function person(g, x, y, scale, team, opts = {}) {
  const col = typeof team === 'string' ? TEAM[team] : team;
  const pal = { ...SPRITE_PAL, t: rgb(col), T: rgb(col, 0.75), ...(opts.pal || {}) };
  if (opts.gray) for (const k of Object.keys(pal)) if (pal[k]) { const c = pal[k].startsWith('#') ? hex(pal[k]) : null; if (c) { const v = (c[0] + c[1] + c[2]) / 3; pal[k] = rgb([v, v, v]); } else pal[k] = 'rgb(120,120,120)'; }
  const rows = opts.walk && Math.floor(opts.walk * 6) % 2 ? SPRITES.playerStep : SPRITES.player;
  drawSprite(g, opts.merchant ? SPRITES.merchant : rows, pal, x, y, scale, opts);
}

// ---------------------------------------------------------------- 文字
function setFont(g, size) { g.font = `${size}px ${FONT}`; }
function text(g, str, x, y, o = {}) {
  const size = o.size || 48;
  setFont(g, size);
  g.textAlign = o.align || 'center';
  g.textBaseline = o.baseline || 'middle';
  g.save();
  g.globalAlpha *= o.alpha === undefined ? 1 : o.alpha;
  const px = Math.max(1, Math.round(size / 12));
  x = Math.round(x); y = Math.round(y);
  if (o.outline) {
    g.fillStyle = o.outline;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) g.fillText(str, x + dx * px, y + dy * px);
  }
  if (o.shadow !== false) { g.fillStyle = o.shadowColor || 'rgba(0,0,0,0.55)'; g.fillText(str, x + px, y + px); }
  g.fillStyle = o.color || '#fff';
  g.fillText(str, x, y);
  g.restore();
}
function measure(g, str, size) { setFont(g, size); return g.measureText(str).width; }
// 打字机：按进度显示前 n 个字
const typed = (str, k) => [...str].slice(0, Math.ceil([...str].length * clamp(k))).join('');

// ---------------------------------------------------------------- UI 元件
function panel(g, x, y, w, h, o = {}) {
  const px = o.px || PX;
  g.save();
  g.globalAlpha *= o.alpha === undefined ? 1 : o.alpha;
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  g.fillStyle = o.border || '#0c0c12';
  g.fillRect(x - px, y, w + 2 * px, h); g.fillRect(x, y - px, w, h + 2 * px);
  g.fillStyle = o.fill || '#2b2b38';
  g.fillRect(x, y, w, h);
  g.fillStyle = o.light || 'rgba(255,255,255,0.18)';
  g.fillRect(x, y, w, px); g.fillRect(x, y, px, h);
  g.fillStyle = o.dark || 'rgba(0,0,0,0.28)';
  g.fillRect(x, y + h - px, w, px); g.fillRect(x + w - px, y, px, h);
  g.restore();
}
// “盖章”式出现的日期/标签
function stamp(g, str, x, y, t, o = {}) {
  if (t < 0) return;
  const k = E.outBack(prog(t, 0, 0.35));
  const s = lerp(2.2, 1, k);
  const size = o.size || 72;
  g.save();
  g.translate(x, y); g.scale(s, s); g.rotate((o.rot || -0.04) * (1 - prog(t, 0, 0.35)) + (o.rot || -0.04) * 0.3);
  g.globalAlpha *= clamp(t / 0.12) * (o.alpha === undefined ? 1 : o.alpha);
  const w = measure(g, str, size) + size * 0.8, h = size * 1.5;
  panel(g, -w / 2, -h / 2, w, h, { fill: o.fill || '#c8402e', border: o.border || '#3a0d08', light: 'rgba(255,255,255,0.25)', px: Math.max(4, size / 12) });
  text(g, str, 0, size * 0.05, { size, color: o.color || '#fff6e0' });
  g.restore();
}

// ---------------------------------------------------------------- 背景
function sky(g, top, bottom) {
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, top); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}
function stars(g, t, n = 120, seed = 7, alpha = 1) {
  if (alpha <= 0) return;
  g.save();
  for (let i = 0; i < n; i++) {
    const x = hash(i * 2 + seed) * W, y = hash(i * 2 + 1 + seed) * H * 0.75;
    const tw = 0.55 + 0.45 * Math.sin(t * (1 + hash(i + 99) * 2) + i);
    g.globalAlpha = alpha * tw * (0.4 + hash(i + 7) * 0.6);
    g.fillStyle = '#fff';
    const s = hash(i + 3) < 0.15 ? 8 : 4;
    g.fillRect(Math.round(x), Math.round(y), s, s);
  }
  g.restore();
}
function clouds(g, t, y0, speed = 20, alpha = 0.5, seed = 3, col = '#ffffff') {
  g.save();
  g.globalAlpha = alpha; g.fillStyle = col;
  for (let i = 0; i < 7; i++) {
    const w = 160 + hash(i + seed) * 260, h = 32 + hash(i + seed + 5) * 24;
    const x = ((hash(i * 3 + seed) * (W + 600) + t * speed * (0.6 + hash(i + 11))) % (W + 600)) - 300;
    const y = y0 + hash(i * 7 + seed) * 220;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    g.fillRect(Math.round(x + w * 0.2), Math.round(y - h * 0.6), Math.round(w * 0.5), Math.round(h * 0.6));
  }
  g.restore();
}
function vignette(g, k = 0.55) {
  const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${k})`);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}
function dirtBackdrop(g, dark = 0.55, tile = 96, scroll = 0) {
  const pat = TEX.dirt.base;
  for (let y = -tile; y < H + tile; y += tile) for (let x = -tile; x < W + tile; x += tile) g.drawImage(pat, Math.round(x - (scroll % tile)), Math.round(y), tile, tile);
  g.fillStyle = `rgba(0,0,0,${dark})`; g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- 粒子（确定性：位置由初速度和经过时间算出）
function burst(g, t, t0, x, y, o = {}) {
  const dt = t - t0;
  const life = o.life || 1.4;
  if (dt < 0 || dt > life) return;
  const R = rng(o.seed || 1);
  const n = o.n || 40, cols = o.colors || ['#d6413b', '#a8302b', '#e9ecec', '#a8844f'];
  const grav = o.g === undefined ? 1800 : o.g;
  g.save();
  for (let i = 0; i < n; i++) {
    const ang = (o.angle ?? -Math.PI / 2) + (R() - 0.5) * (o.spread ?? Math.PI * 1.6);
    const sp = (o.speed || 700) * (0.35 + R() * 0.75);
    const px = x + Math.cos(ang) * sp * dt;
    const py = y + Math.sin(ang) * sp * dt + 0.5 * grav * dt * dt;
    const s = (o.size || 12) * (0.6 + R() * 0.8);
    g.globalAlpha = clamp(1 - dt / life) * (o.alpha || 1);
    g.fillStyle = cols[Math.floor(R() * cols.length)];
    g.fillRect(Math.round(px - s / 2), Math.round(py - s / 2), Math.round(s), Math.round(s));
  }
  g.restore();
}

// 数字滚动
function countUp(t, t0, dur, to, ease = E.outCubic) { return Math.round(to * ease(prog(t, t0, dur))); }
const fmt = n => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

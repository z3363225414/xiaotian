// 12 个场景。每个场景：draw(g, t, s) 画出绝对时间 t 的画面；cues(s) 给混音脚本列出音效点；year 给 HUD 年份条。
// 时间都锚定在旁白句子上：L('L09').start、wordTime('L11', '方块') 等，改了配音时长画面会自动跟着走。
'use strict';

const SCENES = {};

// ---------------------------------------------------------------- 通用小工具
function camIso(fx, fy, fz, a, sx = W / 2, sy = H / 2) {
  const iso = new Iso(0, 0, a);
  const [px, py] = iso.p(fx, fy, fz);
  iso.ox = sx - px; iso.oy = sy - py;
  return iso;
}
const lerpCol = (A, B, k) => [lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)];
function skyGrad(g, top, bottom) { sky(g, rgb(top), rgb(bottom)); }
function nightSky(g, t, seed = 11) { sky(g, '#0a0f2c', '#26315c'); stars(g, t, 150, seed); }

// 场景内部的小转场（遮罩在 tc 前后各 0.18s）
function subWipe(g, t, tc, seed = 1) {
  const d = 0.18;
  if (t > tc - d && t < tc) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); blockWipe(g, (t - (tc - d)) / d, 'in', seed); g.restore(); }
  else if (t >= tc && t < tc + d) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); blockWipe(g, (t - tc) / d, 'out', seed); g.restore(); }
}
// 按时间段挑子画面
function phases(t, list) { let cur = list[0]; for (const p of list) if (t >= p[0]) cur = p; return cur; }

// 站在等距方块顶面上的人物
function isoPerson(g, iso, x, y, z, team, o = {}) {
  const [px, py] = iso.p(x, y, z);
  person(g, px, py + (o.dy || 0), o.scale || iso.a / 7.5, team, o);
}
// 从方块上方弹出的物品（循环）
function popItems(g, iso, t, x, y, z, name, period, seed, scale, pal) {
  for (let k = 0; k < 3; k++) {
    const tt = t + k * period / 3 + hash(seed) * period;
    const ph = (tt % period) / period;
    const a = Math.sin(ph * Math.PI);
    const [px, py] = iso.p(x + 0.5, y + 0.5, z + 1.1 + ph * 0.9);
    icon(g, name, px, py, scale, { alpha: a, pal });
  }
}
function label(g, str, x, y, o = {}) {
  const size = o.size || 36;
  const w = measure(g, str, size) + size * 0.9, h = size * 1.6;
  panel(g, x - w / 2, y - h / 2, w, h, { fill: o.fill || 'rgba(18,18,28,0.88)', border: o.border || '#05050a', px: 3, alpha: o.alpha });
  text(g, str, x, y + 1, { size, color: o.color || '#fff', alpha: o.alpha });
}
// 以 t0 为起点的弹出缩放
function popScale(t, t0, d = 0.35) { return E.outBack(prog(t, t0, d)); }
function withScale(g, x, y, s, fn) { if (s <= 0) return; g.save(); g.translate(x, y); g.scale(s, s); g.translate(-x, -y); fn(); g.restore(); }

// 一个缓存的“世界”：方块列表在第一次用到时生成
const _worlds = {};
function world(key, build) { return _worlds[key] || (_worlds[key] = build()); }

// =================================================================== 0. 冷开场
const HOOK_D = 12;
SCENES.hook = {
  cues(s) {
    const tb = L('L01').start + 0.12;
    return [
      { t: tb - 0.55, sfx: 'hit' }, { t: tb - 0.3, sfx: 'hit' }, { t: tb, sfx: 'break' },
      { t: L('L01').start + 1.25, sfx: 'kill' },
      { t: L('L02').start + 0.5, sfx: 'boom' },
      { t: wordTime('L03', '既不叫'), sfx: 'pop' }, { t: wordTime('L03', '既不叫') + 0.25, sfx: 'pop' },
      { t: wordTime('L03', '既不叫') + 0.5, sfx: 'pop' }, { t: wordTime('L03', '既不叫') + 0.75, sfx: 'pop' },
      { t: wordTime('L03', 'Hypixel') + 0.35, sfx: 'stamp' },
    ];
  },
  draw(g, t, s) {
    const D = HOOK_D;
    const tb = L('L01').start + 0.12;            // 床被拆
    const tk = L('L01').start + 1.25;            // 红队玩家被击落
    const z0 = L('L02').start - 0.1;             // 镜头拉远
    const W0 = world('hook', () => {
      const blocks = [];
      const teams = [['red', D, 0], ['blue', 0, D], ['green', -D, 0], ['yellow', 0, -D]];
      for (const [tm, cx, cy] of teams) blocks.push(...island(cx + 0.5, cy + 0.5, 2.7, cx * 7 + cy * 13 + 5));
      blocks.push(...island(0.5, 0.5, 3.4, 99, { top: 'grass' }));
      blocks.push({ x: -1, y: 0, z: 1, tex: 'emerald' }, { x: 1, y: 0, z: 1, tex: 'emerald' });
      // 蓝队从中岛搭向红队的羊毛桥（一字桥）
      for (let i = 3; i <= D - 2; i++) blocks.push({ x: i, y: 0, z: 0, tex: 'wool_blue' });
      return { blocks, teams };
    });
    nightSky(g, t);
    const zk = E.inOutCubic(prog(t, z0, 2.4));
    const a = lerp(74, 21, zk);
    const iso = camIso(lerp(D, 0, zk), lerp(0.3, 0, zk), 0, a, W / 2, lerp(650, 600, zk));
    const shake = t > tb ? Math.max(0, 1 - (t - tb) / 0.4) * 22 : 0;
    g.save();
    g.translate((hash(Math.floor(t * 60)) - 0.5) * shake, (hash(Math.floor(t * 60) + 5) - 0.5) * shake);
    drawBlocks(g, iso, W0.blocks);
    // 床与人物
    const ents = [];
    for (const [tm, cx, cy] of W0.teams) {
      if (tm === 'red') {
        ents.push({ k: cx + cy + 1, f: () => { if (t < tb) bedModel(cx - 0.5, cy, 1, 'red', { shake: tt => (tt > tb - 0.9 ? 6 : 0), cracks: tt => prog(tt, tb - 0.9, 0.9) }).draw(g, iso, t); } });
      } else {
        ents.push({ k: cx + cy, f: () => bedModel(cx - 0.5, cy, 1, tm).draw(g, iso, t) });
        const off = tm === 'blue' ? [1.6, -1.2] : tm === 'green' ? [-1.4, 1.5] : [1.5, 1.4];
        ents.push({ k: cx + cy + 1, f: () => isoPerson(g, iso, cx + 0.5 + off[0], cy + 0.5 + off[1], 1, tm) });
      }
    }
    // 进攻者（蓝）挥镐
    ents.push({ k: D - 0.85, f: () => {
      isoPerson(g, iso, D - 1.4, 0.55, 1, 'blue');
      const [hx, hy] = iso.p(D - 1.4, 0.55, 1.75);
      const sw = t < tb + 0.2 ? Math.abs(Math.sin(t * 13)) : 0.2;
      icon(g, 'pickaxe', hx + iso.a * 0.35, hy, iso.a / 11, { rot: -0.4 + sw * 1.1 });
    } });
    // 防守者（红）被击飞坠入虚空
    ents.push({ k: D + 1.9, f: () => {
      const dt = Math.max(0, t - tk);
      const x = D + 2.2 + dt * 3.2, y = -0.3 - dt * 0.6;
      const [px, py] = iso.p(x, y, 1);
      const fall = dt > 0.35 ? 0.5 * 3200 * Math.pow(dt - 0.35, 2) : -Math.sin(dt / 0.35 * Math.PI) * 30;
      if (fall < H) person(g, px, py + fall, iso.a / 7.5, 'red', { flip: true, alpha: 1 - prog(t, tk + 0.8, 0.5) });
    } });
    ents.sort((A, B) => A.k - B.k).forEach(e => e.f());
    const [bx, by] = iso.p(D + 0.5, 0.5, 1.3);
    burst(g, t, tb, bx, by, { n: 70, speed: 900, size: 16, seed: 3, colors: ['#d6413b', '#a8302b', '#e9ecec', '#a8844f', '#7a5638'] });
    g.restore();
    if (t > tb && t < tb + 0.1) { g.fillStyle = `rgba(255,255,255,${0.5 * (1 - (t - tb) / 0.1)})`; g.fillRect(0, 0, W, H); }
    // 文案
    const msgA = env(t, tb + 0.05, z0 + 0.3, 0.05, 0.3);
    if (msgA > 0) {
      stamp(g, '你的床被拆了！', W / 2, 210, t - tb - 0.05, { size: 84, fill: '#b3261e', border: '#2a0705', alpha: msgA });
    }
    const kA = env(t, tk + 0.2, z0 + 0.3, 0.1, 0.3);
    if (kA > 0) text(g, '红队 · 最终击杀  ✖ 无法重生', W / 2, 330, { size: 36, color: '#ffb3a8', alpha: kA });
    // 片名
    const t2 = L('L02').start + 0.5;
    const ta = env(t, t2, L('L03').start + 0.6, 0.15, 0.35);
    if (ta > 0) withScale(g, W / 2, 190, E.outBack(prog(t, t2, 0.4)), () => {
      text(g, '起床战争', W / 2, 180, { size: 144, color: '#ffd84a', shadowColor: '#7a3a08', alpha: ta });
      text(g, 'BED WARS', W / 2, 290, { size: 48, color: '#fff3c4', alpha: ta });
    });
    // 名字的疑问
    if (t > L('L03').start) {
      g.fillStyle = `rgba(5,6,12,${0.55 * prog(t, L('L03').start, 0.4)})`; g.fillRect(0, 0, W, H);
      const t3 = wordTime('L03', '既不叫');
      const names = [['Rush ?', 470, 300], ['BedWars ?', 1450, 300], ['EggWars ?', 520, 640], ['起床战争 ?', 1400, 640]];
      names.forEach(([n, x, y], i) => {
        const sc = popScale(t, t3 + i * 0.25);
        const wob = Math.sin((t - t3) * 3 + i) * 6;
        withScale(g, x, y, sc, () => label(g, n, x, y + wob, { size: 60, color: '#fff3c4' }));
      });
      const th = wordTime('L03', 'Hypixel');
      const hs = popScale(t, th - 0.1);
      withScale(g, W / 2, 470, hs, () => {
        label(g, 'Hypixel', W / 2, 470, { size: 72, color: '#ffd84a' });
      });
      if (t > th + 0.35) stamp(g, '✖ 不是在这诞生的', W / 2 + 40, 560, t - th - 0.35, { size: 48, fill: '#b3261e', border: '#2a0705' });
    }
  },
};

// =================================================================== 1. 片头
SCENES.title = {
  cues(s) { return [{ t: s.start + 0.25, sfx: 'whoosh' }, { t: s.start + 1.25, sfx: 'stamp' }]; },
  draw(g, t, s) {
    dirtBackdrop(g, 0.6, 96, (t - s.start) * 24);
    vignette(g, 0.65);
    const st = s.start + 0.2;
    const title = '我的世界小游戏起源';
    const size = 120;
    const total = measure(g, title, size);
    let x = W / 2 - total / 2;
    [...title].forEach((ch, i) => {
      const k = prog(t, st + i * 0.07, 0.55);
      const w = measure(g, ch, size);
      if (k > 0) text(g, ch, x + w / 2, lerp(-120, 390, E.outBounce(k)), { size, color: '#f3e7c9', shadowColor: '#2a1a0c' });
      x += w;
    });
    const t2 = st + 1.05;
    const k2 = popScale(t, t2, 0.4);
    withScale(g, W / 2, 620, k2, () => {
      panel(g, W / 2 - 400, 545, 800, 150, { fill: '#2b2b38' });
      panel(g, W / 2 - 380, 568, 170, 104, { fill: '#b3261e', border: '#2a0705' });
      text(g, 'EP.01', W / 2 - 295, 621, { size: 48, color: '#fff6e0' });
      drawBedIcon(g, W / 2 - 130, 624, 4.2, 'red');
      text(g, '起床战争', W / 2 + 140, 618, { size: 96, color: '#ffd84a', shadowColor: '#5a2a04' });
    });
    // 飘落的方块碎屑
    for (let i = 0; i < 26; i++) {
      const ph = ((t - s.start) * (0.25 + hash(i) * 0.3) + hash(i + 50)) % 1;
      const px = hash(i + 7) * W, py = lerp(-40, H + 40, ph);
      g.globalAlpha = 0.35; g.fillStyle = ['#7a5638', '#5f9f35', '#7d7d7d'][i % 3];
      g.fillRect(Math.round(px), Math.round(py), 12, 12);
    }
    g.globalAlpha = 1;
  },
};

// =================================================================== 2. 床（2011）
SCENES.bed = {
  year: 2011,
  cues(s) {
    const c = [];
    for (let i = 0; i < 6; i++) c.push({ t: L('L05').start + 0.3 + i * 0.22, sfx: 'click' });
    c.push({ t: L('L05').start + 1.75, sfx: 'ding' });
    c.push({ t: wordTime('L06', '2011'), sfx: 'stamp' }, { t: wordTime('L06', 'Beta'), sfx: 'pop' });
    c.push({ t: L('L07').start + 0.05, sfx: 'whoosh' }, { t: wordTime('L07', '重生点'), sfx: 'rise' });
    c.push({ t: L('L08').start + 0.2, sfx: 'heart' });
    return c;
  },
  draw(g, t, s) {
    const p = phases(t, [[s.start, 'craft'], [L('L07').start - 0.05, 'night'], [L('L08').start - 0.05, 'life']]);
    if (p[1] === 'craft') {
      g.fillStyle = '#1b140e'; g.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 96) for (let x = 0; x < W; x += 192) g.drawImage(TEX.planks.base, x, y, 192, 96);
      g.fillStyle = 'rgba(10,6,4,0.72)'; g.fillRect(0, 0, W, H);
      vignette(g, 0.6);
      // 合成台
      const ox = 230, oy = 300;
      panel(g, ox - 30, oy - 90, 770, 440, { fill: '#c6c6c6', border: '#1c1c1c', light: '#ffffff', dark: '#555555' });
      text(g, '合成', ox + 12, oy - 50, { size: 36, color: '#3a3a3a', align: 'left', shadow: false });
      const items = ['wool_red', 'wool_red', 'wool_red', 'planks', 'planks', 'planks'];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const x = ox + i * 104, y = oy + j * 104;
        g.fillStyle = '#8b8b8b'; g.fillRect(x, y, 96, 96);
        g.fillStyle = '#373737'; g.fillRect(x, y, 96, 4); g.fillRect(x, y, 4, 96);
        const n = j * 3 + i;
        if (n < 6) {
          const k = popScale(t, L('L05').start + 0.3 + n * 0.22, 0.25);
          if (k > 0) withScale(g, x + 48, y + 48, k, () => g.drawImage(TEX[items[n]].base, x + 12, y + 12, 72, 72));
        }
      }
      // 箭头 + 结果
      g.fillStyle = '#8b8b8b';
      const ax = ox + 340, ay = oy + 140;
      g.fillRect(ax, ay, 90, 24); for (let k = 0; k < 4; k++) g.fillRect(ax + 90 + k * 8, ay - 24 + k * 12, 8, 72 - k * 24);
      g.fillStyle = '#8b8b8b'; g.fillRect(ox + 480, oy + 92, 140, 140);
      g.fillStyle = '#373737'; g.fillRect(ox + 480, oy + 92, 140, 5); g.fillRect(ox + 480, oy + 92, 5, 140);
      const rk = popScale(t, L('L05').start + 1.75, 0.4);
      withScale(g, ox + 550, oy + 162, rk, () => drawBedIcon(g, ox + 550, oy + 166, 6.5, 'red'));
      // 日期与版本
      const td = wordTime('L06', '2011');
      if (t > td) stamp(g, '2011.02.22', 1420, 360, t - td, { size: 84 });
      const tv = wordTime('L06', 'Beta');
      const vk = popScale(t, tv);
      withScale(g, 1420, 520, vk, () => label(g, 'Minecraft Beta 1.3', 1420, 520, { size: 48, color: '#9be7a0' }));
      const tj = wordTime('L06', '加入了床');
      const jk = popScale(t, tj);
      withScale(g, 1420, 650, jk, () => { label(g, '新方块：床', 1340, 650, { size: 48, color: '#ffd84a' }); drawBedIcon(g, 1600, 652, 4.5, 'red'); });
    } else if (p[1] === 'night') {
      const t0 = L('L07').start, t1 = L('L08').start;
      const k = prog(t, t0 + 0.6, (t1 - t0) * 0.55);
      const night = [10, 15, 44], dawn = [240, 140, 90], day = [120, 180, 255];
      const top = k < 0.5 ? lerpCol(night, dawn, k * 2) : lerpCol(dawn, day, (k - 0.5) * 2);
      const bot = k < 0.5 ? lerpCol([38, 49, 92], [255, 200, 140], k * 2) : lerpCol([255, 200, 140], [200, 225, 255], (k - 0.5) * 2);
      skyGrad(g, top, bot);
      stars(g, t, 120, 4, 1 - k * 1.6);
      // 月亮落下、太阳升起
      const mx = lerp(1350, 1700, k), my = lerp(170, 700, k);
      g.fillStyle = '#e8ecf8'; g.globalAlpha = clamp(1 - k * 1.4); g.fillRect(mx, my, 96, 96); g.globalAlpha = 1;
      const sx = lerp(260, 360, k), sy = lerp(900, 170, E.outCubic(k));
      g.fillStyle = '#ffe36a'; g.fillRect(sx, sy, 120, 120); g.fillStyle = 'rgba(255,240,150,0.35)'; g.fillRect(sx - 20, sy - 20, 160, 160);
      clouds(g, t, 220, 20, 0.15 + k * 0.4);
      const iso = camIso(0.5, 0.5, 0, 58, W / 2, 610);
      const blocks = world('bedplat', () => island(0.5, 0.5, 3.6, 21));
      drawBlocks(g, iso, blocks);
      bedModel(-0.5, 0, 1, 'red').draw(g, iso, t);
      isoPerson(g, iso, 3.1, 2.1, 1, 'red');
      // Zzz
      if (k < 0.75) for (let i = 0; i < 3; i++) {
        const ph = ((t - t0) * 0.7 + i / 3) % 1;
        const [zx, zy] = iso.p(0.2, 0.2, 1.8 + ph * 2.2);
        text(g, 'Z', zx + ph * 60, zy, { size: 36 + i * 12, color: '#ffffff', alpha: Math.sin(ph * Math.PI) });
      }
      // 重生点光柱
      const tr = wordTime('L07', '重生点');
      const rk = prog(t, tr - 0.1, 0.5);
      if (rk > 0) {
        const [bx, by] = iso.p(0.5, 0.5, 1.4);
        g.fillStyle = `rgba(255,230,120,${0.32 * rk})`; g.fillRect(bx - 40, 0, 80, by);
        g.fillStyle = `rgba(255,255,220,${0.5 * rk})`; g.fillRect(bx - 12, 0, 24, by);
        withScale(g, bx, by - 230, popScale(t, tr), () => label(g, '重生点', bx, by - 230, { size: 48, color: '#ffd84a' }));
      }
    } else {
      g.fillStyle = '#16080a'; g.fillRect(0, 0, W, H);
      vignette(g, 0.5);
      const t0 = L('L08').start;
      const b = 1 + 0.08 * Math.max(0, Math.sin((t - t0) * 6));
      withScale(g, 620, 470, popScale(t, t0 + 0.05), () => drawBedIcon(g, 620, 470, 18, 'red'));
      withScale(g, W / 2, 470, popScale(t, t0 + 0.35), () => text(g, '＝', W / 2, 470, { size: 144, color: '#ffffff' }));
      withScale(g, 1300, 470, popScale(t, t0 + 0.6) * b, () => icon(g, 'heart', 1300, 470, 18));
      text(g, '床', 620, 700, { size: 72, color: '#f3e7c9', alpha: prog(t, t0 + 0.2, 0.3) });
      text(g, '命', 1300, 700, { size: 72, color: '#ff8a8a', alpha: prog(t, t0 + 0.7, 0.3) });
    }
    subWipe(g, t, L('L07').start - 0.05, 3);
    subWipe(g, t, L('L08').start - 0.05, 4);
  },
};

// =================================================================== 3. Rush（2012）
function rushWorld() {
  return world('rush', () => {
    const blocks = [...island(-5.5, 0.5, 2.6, 41), ...island(6.5, 0.5, 2.6, 42)];
    return { blocks };
  });
}
SCENES.rush = {
  year: 2012,
  cues(s) {
    const c = [{ t: wordTime('L09', '2012'), sfx: 'stamp' }, { t: wordTime('L09', 'PvP'), sfx: 'pop' }, { t: L('L10').start, sfx: 'whoosh' }];
    for (let i = 0; i < 7; i++) c.push({ t: L('L10').start + 0.2 + i * 0.16, sfx: 'place' });
    c.push({ t: wordTime('L10', '拆掉'), sfx: 'pop' }, { t: wordTime('L10', '再把'), sfx: 'pop' }, { t: L('L10').end - 0.6, sfx: 'break' });
    c.push({ t: wordTime('L11', '货币'), sfx: 'coin' });
    for (const w of ['方块', '武器', '盔甲', '镐子']) c.push({ t: wordTime('L11', w), sfx: 'pop' });
    c.push({ t: wordTime('L12', '起床战争'), sfx: 'stamp' }, { t: wordTime('L13', '源头'), sfx: 'stamp' });
    return c;
  },
  draw(g, t, s) {
    const p = phases(t, [[s.start, 'video'], [L('L10').start - 0.05, 'map'], [L('L11').start - 0.05, 'shop'], [L('L12').start - 0.05, 'core'], [L('L13').start - 0.05, 'source']]);
    const ph = p[1];
    if (ph === 'video') {
      sky(g, '#0d1226', '#1b2546');
      // 视频卡片：内嵌一个小场景
      const vx = 170, vy = 210, vw = 900, vh = 506;
      panel(g, vx - 12, vy - 12, vw + 24, vh + 100, { fill: '#15161d' });
      g.save(); g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
      sky(g, '#5d8fe0', '#a9c8f5'); clouds(g, t, vy + 30, 25, 0.5);
      const iso = camIso(0.5, 0.5, 0, 26, vx + vw / 2, vy + vh / 2 + 40);
      const Wd = rushWorld();
      drawBlocks(g, iso, Wd.blocks);
      bedModel(-6.5, 0, 1, 'red').draw(g, iso, t);
      bedModel(6.5, 0, 1, 'blue').draw(g, iso, t);
      g.restore();
      icon(g, 'play', vx + vw / 2, vy + vh / 2, 12, { alpha: 0.85 });
      const pk = prog(t, s.start, L('L10').start - s.start);
      g.fillStyle = '#3a3a46'; g.fillRect(vx, vy + vh + 14, vw, 10);
      g.fillStyle = '#e0262e'; g.fillRect(vx, vy + vh + 14, vw * pk, 10);
      text(g, 'Rush', vx, vy + vh + 62, { size: 48, color: '#ffffff', align: 'left' });
      text(g, 'Xisuma', vx + 180, vy + vh + 64, { size: 36, color: '#b8bccb', align: 'left' });
      const td = wordTime('L09', '2012');
      if (t > td) stamp(g, '2012.12.05', 1470, 330, t - td, { size: 84 });
      const tx = wordTime('L09', 'Xisuma');
      withScale(g, 1470, 480, popScale(t, tx), () => label(g, '作者：Xisuma', 1470, 480, { size: 48, color: '#ffffff' }));
      const tp = wordTime('L09', 'PvP');
      withScale(g, 1470, 600, popScale(t, tp), () => label(g, 'PvP 地图 · Rush', 1470, 600, { size: 48, color: '#ffd84a' }));
    } else if (ph === 'map') {
      sky(g, '#5d8fe0', '#b9d4f8'); clouds(g, t, 140, 25, 0.55);
      const t0 = L('L10').start, t1 = L('L10').end;
      const iso = camIso(0.5, 0.5, 0, 46, W / 2, 640);
      const Wd = rushWorld();
      const bridge = [];
      for (let i = 0; i < 7; i++) bridge.push({ x: 3 - i, y: 0, z: 0, tex: 'wool_blue', appear: t0 + 0.2 + i * 0.16 });
      drawBlocks(g, iso, [...Wd.blocks, ...bridge], t);
      const tbreak = t1 - 0.6;
      bedModel(-6.5, 0, 1, 'red', { hidden: tt => tt > tbreak, shake: tt => (tt > tbreak - 0.6 ? 5 : 0), cracks: tt => prog(tt, tbreak - 0.6, 0.6) }).draw(g, iso, t);
      bedModel(6.5, 0, 1, 'blue').draw(g, iso, t);
      // 蓝方过桥
      const wk = prog(t, t0 + 0.4, tbreak - t0 - 1.0);
      const px = lerp(5, -3.4, wk);
      isoPerson(g, iso, px, 1.2, 1, 'blue', { walk: wk > 0 && wk < 1 ? t : 0 });
      // 红方被击败
      const td = wordTime('L10', '全部击败');
      for (const [i, yy] of [[0, -0.6], [1, 1.6]]) {
        const gone = t > td + i * 0.25;
        isoPerson(g, iso, -7.6, yy, 1, 'red', { gray: gone, alpha: gone ? 0.5 : 1 });
        if (gone) { const [qx, qy] = iso.p(-7.6, yy, 2.8); text(g, '✖', qx, qy, { size: 48, color: '#ff5a4a' }); }
      }
      const [bx, by] = iso.p(-5.5, 0.5, 1.3);
      burst(g, t, tbreak, bx, by, { n: 50, speed: 700, size: 12, seed: 8 });
      // 规则卡
      const r1 = wordTime('L10', '拆掉'), r2 = wordTime('L10', '再把');
      withScale(g, 520, 220, popScale(t, r1), () => { label(g, '① 拆掉敌人的床', 560, 220, { size: 48 }); icon(g, 'pickaxe', 300, 220, 4); });
      withScale(g, 1400, 220, popScale(t, r2), () => { label(g, '② 击败全部敌人', 1380, 220, { size: 48 }); icon(g, 'sword', 1620, 220, 4); });
    } else if (ph === 'shop') {
      sky(g, '#16243a', '#24405a');
      const t0 = L('L11').start;
      // 货币喷泉
      const tc = wordTime('L11', '货币');
      panel(g, 170, 300, 460, 470, { fill: 'rgba(20,24,34,0.9)' });
      text(g, '开局：领货币', 400, 360, { size: 48, color: '#ffd84a' });
      g.drawImage(TEX.gold.base, 340, 610, 120, 120);
      for (let i = 0; i < 12; i++) {
        const dt = t - tc - i * 0.12;
        if (dt < 0) continue;
        const ph2 = (dt % 1.3) / 1.3;
        const x = 400 + Math.sin(i * 2.1) * 140 * ph2, y = 600 - Math.sin(ph2 * Math.PI) * 190;
        icon(g, 'coin', x, y, 4, { alpha: 1 - ph2 * 0.4 });
      }
      // 四个商人
      const goods = [['block', '方块', 'block'], ['sword', '武器', 'sword'], ['chest', '盔甲', 'chest'], ['pickaxe', '镐子', 'pickaxe']];
      goods.forEach(([ic, word], i) => {
        const x = 830 + i * 270, y = 760;
        const tw = wordTime('L11', word);
        const k = popScale(t, tw);
        person(g, x, y, 9, 'red', { merchant: true });
        withScale(g, x, y - 250, k, () => {
          panel(g, x - 80, y - 330, 160, 150, { fill: '#f4f1e8', border: '#2a2a2a' });
          icon(g, ic, x, y - 255, 6);
        });
        text(g, word, x, y + 50, { size: 36, color: '#ffffff', alpha: prog(t, tw, 0.2) });
      });
      text(g, '村民交易', 1235, 300, { size: 48, color: '#9be7a0', alpha: prog(t, t0 + 0.3, 0.3) });
    } else if (ph === 'core') {
      sky(g, '#140f1e', '#2a2140');
      const t0 = L('L12').start;
      const tl = wordTime('L12', '拆掉别人');
      withScale(g, 520, 470, popScale(t, t0 + 0.1), () => { drawBedIcon(g, 520, 500, 13, 'red'); icon(g, 'shield', 520, 330, 8); });
      withScale(g, 1400, 470, popScale(t, tl), () => { drawBedIcon(g, 1400, 500, 13, 'blue'); icon(g, 'pickaxe', 1400, 330, 8, { rot: Math.sin(t * 12) * 0.25 }); });
      text(g, '守住自己的床', 520, 660, { size: 48, color: '#ffb3a8', alpha: prog(t, t0 + 0.2, 0.3) });
      text(g, '拆掉别人的床', 1400, 660, { size: 48, color: '#a8c4ff', alpha: prog(t, tl, 0.3) });
      const tc = wordTime('L12', '起床战争');
      if (t > tc) stamp(g, '起床战争的骨架', W / 2, 820, t - tc, { size: 60, fill: '#2b6b3a', border: '#0a2410' });
    } else {
      sky(g, '#0d1226', '#1b2546');
      const t0 = L('L13').start;
      const x0 = 300, x1 = 1620, y = 620;
      g.fillStyle = '#5a5f73'; g.fillRect(x0, y - 4, x1 - x0, 8);
      [[2011, '床 加入游戏'], [2012, 'Rush 发布'], [2013, ''], [2014, ''], [2015, '']].forEach(([yr, lab], i) => {
        const x = lerp(x0, x1, i / 4);
        g.fillStyle = yr <= 2012 ? '#ffd84a' : '#8a8fa3'; g.fillRect(x - 10, y - 18, 20, 36);
        text(g, String(yr), x, y + 56, { size: 36, color: yr <= 2012 ? '#ffd84a' : '#8a8fa3' });
        if (lab) text(g, lab, x, y - 70, { size: 36, color: '#ffffff', alpha: prog(t, t0 + i * 0.2, 0.3) });
      });
      const tsrc = wordTime('L13', '源头');
      if (t > tsrc - 0.4) stamp(g, '可考源头', lerp(x0, x1, 0.25), 360, t - tsrc + 0.4, { size: 72 });
    }
    for (const id of ['L10', 'L11', 'L12', 'L13']) subWipe(g, t, L(id).start - 0.05, id.charCodeAt(2));
  },
};

// =================================================================== 4. 欧洲
SCENES.europe = {
  year: 2013,
  cues(s) { const c = []; for (let i = 0; i < 5; i++) c.push({ t: L('L14').start + 0.2 + i * 0.3, sfx: 'click' }); c.push({ t: wordTime('L15', 'Rush'), sfx: 'stamp' }); return c; },
  draw(g, t, s) {
    sky(g, '#0f1424', '#1e2a44');
    const t0 = L('L14').start;
    text(g, '欧洲 · 服务器列表', 820, 190, { size: 48, color: '#9fb4ff', alpha: prog(t, s.start + 0.2, 0.3) });
    const rows = ['Rush · 1v1', 'Rush · 2v2', 'Rush · 4v4', 'Rush Rétro', 'Rush Classique'];
    rows.forEach((name, i) => {
      const k = E.outCubic(prog(t, t0 + 0.2 + i * 0.3, 0.4));
      if (k <= 0) return;
      const x = lerp(-900, 300, k), y = 270 + i * 118;
      panel(g, x, y, 1040, 96, { fill: '#232634' });
      icon(g, 'server', x + 60, y + 48, 4);
      // 法国三色旗
      g.fillStyle = '#2f55c0'; g.fillRect(x + 130, y + 28, 16, 40); g.fillStyle = '#f2f2f2'; g.fillRect(x + 146, y + 28, 16, 40); g.fillStyle = '#d23b33'; g.fillRect(x + 162, y + 28, 16, 40);
      const hi = t > wordTime('L15', 'Rush') - 0.1;
      text(g, name, x + 210, y + 50, { size: 48, color: hi ? '#ffd84a' : '#ffffff', align: 'left' });
      for (let b = 0; b < 5; b++) { g.fillStyle = '#3dff6e'; g.fillRect(x + 960 + b * 12, y + 64 - b * 8, 8, 8 + b * 8); }
    });
    const tr = wordTime('L15', 'Rush');
    if (t > tr) stamp(g, 'Rush', 1600, 430, t - tr, { size: 120, fill: '#2f55c0', border: '#0a1640', rot: 0.06 });
    text(g, '法语圈至今的叫法', 1600, 600, { size: 36, color: '#cfd8ff', alpha: prog(t, tr + 0.3, 0.3) });
  },
};

// =================================================================== 5. 德国（2014）
SCENES.germany = {
  year: t => (t < L('L21').start - 0.05 ? 2014 : 2015),
  cues(s) {
    const c = [{ t: s.start + 0.3, sfx: 'boom' }, { t: wordTime('L17', '2014'), sfx: 'stamp' }];
    for (let i = 0; i < 7; i++) c.push({ t: wordTime('L17', '正式上线') + i * 0.17, sfx: 'click' });
    c.push({ t: L('L18').start, sfx: 'whoosh' }, { t: L('L19').start, sfx: 'pop' });
    for (const w of ['铜', '铁', '金']) c.push({ t: wordTime('L20', w), sfx: 'coin' });
    c.push({ t: wordTime('L21', 'BedwarsRel'), sfx: 'stamp' });
    for (let i = 0; i < 6; i++) c.push({ t: wordTime('L21', '任何') + i * 0.12, sfx: 'tick' });
    return c;
  },
  draw(g, t, s) {
    const p = phases(t, [[s.start, 'name'], [L('L17').start - 0.05, 'release'], [L('L18').start - 0.05, 'forum'], [L('L20').start - 0.05, 'res'], [L('L21').start - 0.05, 'plugin']])[1];
    if (p === 'name') {
      g.fillStyle = '#0d0d10'; g.fillRect(0, 0, W, H);
      [['#141414', 0], ['#3a0e0e', 1], ['#3a300a', 2]].forEach(([c, i]) => { g.fillStyle = c; g.fillRect(0, 150 + i * 260, W, 260); });
      vignette(g, 0.5);
      const word = 'BedWars';
      const size = 192, total = measure(g, word, size);
      let x = W / 2 - total / 2;
      [...word].forEach((ch, i) => {
        const k = prog(t, s.start + 0.25 + i * 0.07, 0.5);
        const w = measure(g, ch, size);
        if (k > 0) text(g, ch, x + w / 2, lerp(-160, 520, E.outBounce(k)), { size, color: i < 3 ? '#ffffff' : '#ffd84a', shadowColor: '#000' });
        x += w;
      });
      text(g, '让这个名字火起来的：德国', W / 2, 300, { size: 48, color: '#ffd84a', alpha: prog(t, wordTime('L16', '是德国') - 0.1, 0.3) });
    } else if (p === 'release') {
      sky(g, '#13151c', '#22252f');
      const td = wordTime('L17', '2014');
      if (t > td) stamp(g, '2014.06.18', 480, 300, t - td, { size: 84 });
      const tg = wordTime('L17', 'GommeHD');
      withScale(g, 1300, 300, popScale(t, tg), () => label(g, 'GommeHD.net 上线 BedWars', 1300, 300, { size: 48, color: '#ffffff' }));
      const tf = wordTime('L17', '正式上线');
      const tops = ['grass', 'sandstone', 'endstone', 'brick', 'stone', 'clay', 'obsidian'];
      tops.forEach((tp, i) => {
        const k = popScale(t, tf + i * 0.17);
        const cx = 250 + i * 236, cy = 600;
        withScale(g, cx, cy, k, () => {
          panel(g, cx - 100, cy - 90, 200, 180, { fill: '#2a3550' });
          g.save(); g.beginPath(); g.rect(cx - 100, cy - 90, 200, 180); g.clip();
          const iso = camIso(0.5, 0.5, 0, 15, cx, cy + 10);
          drawBlocks(g, iso, world('map' + i, () => island(0.5, 0.5, 2.6 + (i % 3) * 0.4, 70 + i, { top: tp, mid: tp === 'grass' ? 'dirt' : tp })));
          bedModel(-0.5, 0, 1, Object.keys(TEAM)[i % 4]).draw(g, iso, t);
          g.restore();
          text(g, `地图 ${i + 1}`, cx, cy + 125, { size: 24, color: '#cfd8ff' });
        });
      });
      text(g, '首发 7 张地图', W / 2, 820, { size: 60, color: '#ffd84a', alpha: prog(t, wordTime('L17', '首发'), 0.3) });
    } else if (p === 'forum') {
      sky(g, '#10131a', '#1c2130');
      const t0 = L('L18').start;
      const k1 = E.outCubic(prog(t, t0, 0.35));
      g.save(); g.globalAlpha = k1; g.translate(0, (1 - k1) * 40);
      panel(g, 330, 200, 1260, 250, { fill: '#e9e6dc', border: '#1a1a1a', light: '#ffffff', dark: '#b5b0a0' });
      g.fillStyle = '#2b2b38'; g.fillRect(330, 200, 1260, 56);
      text(g, 'GommeHD 论坛', 360, 230, { size: 24, color: '#ffffff', align: 'left' });
      person(g, 420, 420, 8, 'blue');
      text(g, 'Habt ihr BedWars erfunden?', 520, 320, { size: 48, color: '#1a1a1a', align: 'left', shadow: false });
      text(g, '（你们发明了 BedWars 吗？）', 520, 390, { size: 36, color: '#55524a', align: 'left', shadow: false });
      g.restore();
      const t1 = L('L19').start;
      const k2 = E.outCubic(prog(t, t1, 0.35));
      if (k2 > 0) {
        g.save(); g.globalAlpha = k2; g.translate(0, (1 - k2) * 40);
        panel(g, 430, 500, 1160, 250, { fill: '#f6f3ea', border: '#1a1a1a', light: '#ffffff', dark: '#b5b0a0' });
        g.fillStyle = '#2b6b3a'; g.fillRect(430, 500, 1160, 56);
        text(g, '回复（大意）', 460, 530, { size: 24, color: '#ffffff', align: 'left' });
        text(g, '它改编自其他服务器上', 470, 615, { size: 48, color: '#1a1a1a', align: 'left', shadow: false });
        text(g, '已有的 Rush 类玩法。', 470, 685, { size: 48, color: '#1a1a1a', align: 'left', shadow: false });
        g.restore();
      }
    } else if (p === 'res') {
      sky(g, '#5d8fe0', '#b9d4f8'); clouds(g, t, 150, 20, 0.5);
      const iso = camIso(0.5, 0.5, 0, 62, 760, 600);
      const blocks = world('germanplat', () => {
        const b = island(0.5, 0.5, 3.2, 55);
        b.push({ x: -2, y: 0, z: 1, tex: 'brick' }, { x: 0, y: 0, z: 1, tex: 'iron' }, { x: 2, y: 0, z: 1, tex: 'gold' });
        return b;
      });
      drawBlocks(g, iso, blocks);
      const res = [['铜', -2, 'ingot_bronze'], ['铁', 0, 'ingot_iron'], ['金', 2, 'ingot_gold']];
      res.forEach(([w, x, ic], i) => {
        const tw = wordTime('L20', w);
        if (t > tw) popItems(g, iso, t, x, 0, 1, 'ingot', 1.2 + i * 0.4, i, 5, ic);
        const [lx, ly] = iso.p(x + 0.5, 0.5, 3.6);
        withScale(g, lx, ly, popScale(t, tw), () => label(g, w, lx, ly, { size: 48, color: ['#e8a070', '#ffffff', '#ffd84a'][i] }));
      });
      // 商人 + 商店界面
      const ts = wordTime('L20', '村民商店');
      person(g, 1360, 760, 10, 'red', { merchant: true });
      withScale(g, 1500, 430, popScale(t, ts), () => {
        panel(g, 1250, 250, 500, 330, { fill: '#c6c6c6', border: '#1c1c1c', light: '#ffffff', dark: '#555555' });
        text(g, '商店', 1280, 290, { size: 36, color: '#3a3a3a', align: 'left', shadow: false });
        [['block', 'ingot_bronze'], ['sword', 'ingot_iron'], ['chest', 'ingot_iron'], ['pickaxe', 'ingot_gold']].forEach(([it, cost], i) => {
          const x = 1300 + (i % 2) * 230, y = 360 + Math.floor(i / 2) * 110;
          g.fillStyle = '#8b8b8b'; g.fillRect(x, y, 90, 90);
          icon(g, it, x + 45, y + 45, 4.5);
          text(g, '→', x + 120, y + 45, { size: 36, color: '#3a3a3a', shadow: false });
          icon(g, 'ingot', x + 175, y + 50, 3.5, { pal: cost });
        });
      });
    } else {
      sky(g, '#10131a', '#1c2130');
      const tp = wordTime('L21', 'BedwarsRel');
      withScale(g, 560, 450, popScale(t, tp - 0.15), () => {
        panel(g, 260, 260, 600, 380, { fill: '#232634' });
        text(g, '</>', 560, 360, { size: 120, color: '#9be7a0' });
        text(g, 'BedwarsRel', 560, 500, { size: 60, color: '#ffffff' });
        text(g, '开源插件 · 2015.05', 560, 580, { size: 36, color: '#b8bccb' });
      });
      const ta = wordTime('L21', '任何');
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
        const n = j * 6 + i;
        const on = t > ta + n * 0.05;
        const x = 1050 + i * 130, y = 290 + j * 120;
        icon(g, 'server', x, y, 5, { alpha: on ? 1 : 0.25 });
        if (on) { g.fillStyle = `rgba(61,255,110,${0.35 + 0.25 * Math.sin(t * 6 + n)})`; g.fillRect(x - 40, y + 46, 80, 8); }
      }
      text(g, '任何服务器都能开一局', 1375, 800, { size: 48, color: '#9be7a0', alpha: prog(t, ta + 0.4, 0.3) });
    }
    for (const id of ['L17', 'L18', 'L20', 'L21']) subWipe(g, t, L(id).start - 0.05, id.charCodeAt(2) + 5);
  },
};

// =================================================================== 6. EggWars（2015）
let _morph = null;
function morphPixels() {
  if (_morph) return _morph;
  const grab = (draw, w, h) => {
    const [c, g] = canvas(w, h);
    draw(g);
    const d = g.getImageData(0, 0, w, h).data, out = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 3] > 128) out.push([x - w / 2, y - h / 2, d[i], d[i + 1], d[i + 2]]); }
    return out;
  };
  const bed = grab(g => drawBedIcon(g, 12, 12, 1, 'red'), 24, 24);
  const egg = grab(g => g.drawImage(spriteCanvas(ICONS.egg, ICON_PAL.egg), 6, 6), 24, 24);
  const R = rng(5);
  const order = egg.map((p, i) => i).sort(() => R() - 0.5);
  _morph = { bed, egg, order };
  return _morph;
}
SCENES.eggwars = {
  year: 2015,
  cues(s) {
    return [{ t: wordTime('L22', '2015'), sfx: 'stamp' }, { t: wordTime('L22', '龙蛋') - 0.4, sfx: 'whoosh' }, { t: wordTime('L22', '升级'), sfx: 'rise' }, { t: L('L23').start + 0.3, sfx: 'ding' }];
  },
  draw(g, t, s) {
    sky(g, '#120f1e', '#2a1f3e'); stars(g, t, 60, 21, 0.5);
    if (t < L('L23').start - 0.05) {
      const td = wordTime('L22', '2015');
      if (t > td) stamp(g, '2015.06.20', 470, 280, t - td, { size: 84 });
      const tc = wordTime('L22', 'CubeCraft');
      withScale(g, 470, 420, popScale(t, tc), () => label(g, 'CubeCraft · EggWars', 470, 420, { size: 48, color: '#ffffff' }));
      // 床 → 龙蛋
      const M = morphPixels();
      const tm = wordTime('L22', '龙蛋') - 0.4;
      const k = E.inOutCubic(prog(t, tm, 0.8));
      const cx = 1300, cy = 400, sc = 15;
      const n = Math.max(M.bed.length, M.egg.length);
      for (let i = 0; i < n; i++) {
        const a = M.bed[i % M.bed.length], b = M.egg[M.order[i % M.egg.length]];
        const wob = Math.sin(k * Math.PI) * (hash(i) - 0.5) * 12;
        const x = lerp(a[0], b[0], k) + wob, y = lerp(a[1], b[1], k) + wob * 0.6;
        g.fillStyle = `rgb(${lerp(a[2], b[2], k) | 0},${lerp(a[3], b[3], k) | 0},${lerp(a[4], b[4], k) | 0})`;
        g.fillRect(Math.round(cx + x * sc), Math.round(cy + y * sc), sc, sc);
      }
      text(g, k < 0.5 ? '床' : '龙蛋', cx, 640, { size: 48, color: k < 0.5 ? '#ffb3a8' : '#d9a8ff' });
      // 可升级的资源生成器
      const tu = wordTime('L22', '资源生成器');
      if (t > tu - 0.3) {
        const iso = camIso(0.5, 0.5, 0, 38, 520, 760);
        const lv = 1 + Math.min(2, Math.floor(Math.max(0, t - wordTime('L22', '升级')) / 0.45));
        const gens = [[-2, 'iron', 'ingot_iron'], [0, 'gold', 'ingot_gold'], [2, 'diamond', 'gem_diamond']];
        drawBlocks(g, iso, gens.map(([x, tx]) => ({ x, y: 0, z: 0, tex: tx, appear: tu - 0.3 + (x + 2) * 0.08 })), t);
        gens.forEach(([x, tx, ic], i) => {
          popItems(g, iso, t, x, 0, 0, ic.startsWith('gem') ? 'gem' : 'ingot', 1.6 / lv, i + 3, 4, ic);
          const [lx, ly] = iso.p(x + 0.5, 0.5, -0.6);
          label(g, `Lv.${lv}`, lx, ly + 70, { size: 24, color: lv > 1 ? '#9be7a0' : '#ffffff' });
        });
      }
    } else {
      const t0 = L('L23').start;
      withScale(g, 560, 450, popScale(t, t0), () => { drawBedIcon(g, 560, 470, 12, 'red'); icon(g, 'shield', 560, 300, 6); });
      withScale(g, 1360, 450, popScale(t, t0 + 0.3), () => { icon(g, 'egg', 1360, 460, 13); icon(g, 'shield', 1360, 290, 6); });
      text(g, '＝', W / 2, 450, { size: 144, color: '#ffffff', alpha: prog(t, t0 + 0.5, 0.3) });
      text(g, '守床', 560, 650, { size: 60, color: '#ffb3a8', alpha: prog(t, t0 + 0.1, 0.3) });
      text(g, '守蛋', 1360, 650, { size: 60, color: '#d9a8ff', alpha: prog(t, t0 + 0.4, 0.3) });
      text(g, '同一个游戏', W / 2, 800, { size: 72, color: '#ffd84a', alpha: prog(t, wordTime('L23', '同一个'), 0.3) });
    }
    subWipe(g, t, L('L23').start - 0.05, 9);
  },
};

// =================================================================== 7. 国内 Yourcraft（2015–2016）
function ycCard(g, t, x, y, o = {}) {
  panel(g, x, y, 760, 300, { fill: o.gray ? '#3a3a3a' : '#2a1414', border: '#0a0404' });
  icon(g, 'server', x + 110, y + 150, 9, { alpha: o.gray ? 0.5 : 1 });
  text(g, 'Yourcraft（YC）', x + 220, y + 100, { size: 60, color: o.gray ? '#9a9a9a' : '#ffd84a', align: 'left' });
  text(g, '国内小游戏服务器', x + 220, y + 190, { size: 48, color: o.gray ? '#8a8a8a' : '#ffffff', align: 'left' });
}
SCENES.china_yc = {
  year: t => (t < L('L27').start - 0.05 ? 2015 : 2016),
  cues(s) {
    return [{ t: wordTime('L24', '2015'), sfx: 'stamp' }, { t: wordTime('L25', '起床战争'), sfx: 'boom' }, { t: L('L26').start + 0.2, sfx: 'rise' }, { t: L('L27').start + 0.1, sfx: 'glitch' }, { t: wordTime('L27', '关服'), sfx: 'stamp' }];
  },
  draw(g, t, s) {
    sky(g, '#3a0c0c', '#120406');
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,200,80,${0.08 + 0.08 * Math.sin(t * 2 + i)})`; g.fillRect(Math.round(hash(i + 300) * W), Math.round(hash(i + 400) * H), 8, 8); }
    const p = phases(t, [[s.start, 'card'], [L('L25').start - 0.05, 'name'], [L('L26').start - 0.05, 'online'], [L('L27').start - 0.05, 'down']])[1];
    if (p === 'card') {
      const k = E.outCubic(prog(t, s.start + 0.2, 0.4));
      g.save(); g.globalAlpha = k; ycCard(g, t, lerp(-400, 220, k), 330); g.restore();
      const td = wordTime('L24', '2015');
      if (t > td) stamp(g, '2015 前后', 1420, 400, t - td, { size: 84 });
      text(g, '据国内玩家考证', 1420, 540, { size: 36, color: '#e8c8b0', alpha: prog(t, td + 0.3, 0.3) });
    } else if (p === 'name') {
      const tn = wordTime('L25', '起床战争');
      text(g, 'Bed Wars  →', W / 2, 280, { size: 60, color: '#e8c8b0', alpha: prog(t, L('L25').start, 0.3) });
      const k = prog(t, tn - 0.05, 0.35);
      if (k > 0) {
        const sc = lerp(2.4, 1, E.outBack(k));
        const shake = Math.max(0, 1 - (t - tn) / 0.3) * 14;
        withScale(g, W / 2, 500, sc, () => text(g, '起床战争', W / 2 + (hash(Math.floor(t * 60)) - 0.5) * shake, 500, { size: 192, color: '#ffd84a', shadowColor: '#5a1004', alpha: clamp(k * 3) }));
        burst(g, t, tn + 0.2, W / 2, 560, { n: 40, speed: 600, size: 14, seed: 12, colors: ['#ffd84a', '#ffb347', '#ffffff'], angle: -Math.PI / 2, spread: Math.PI * 2, g: 900 });
      }
    } else if (p === 'online') {
      const t0 = L('L26').start;
      text(g, '同时在线', 420, 260, { size: 60, color: '#ffffff' });
      const n = Math.floor(48 * E.outCubic(prog(t, t0 + 0.2, (L('L26').end - t0) * 0.8)));
      for (let i = 0; i < n; i++) {
        const x = 260 + (i % 16) * 88, y = 470 + Math.floor(i / 16) * 130;
        person(g, x, y, 4.5, ['red', 'blue', 'green', 'yellow'][i % 4]);
      }
      text(g, '数千人', 1500, 262, { size: 84, color: '#ffd84a', alpha: prog(t, wordTime('L26', '数千人') - 0.1, 0.3) });
      const tb = wordTime('L26', '国内最大');
      withScale(g, W / 2, 840, popScale(t, tb), () => label(g, '“国内最大的小游戏服务器”（玩家称）', W / 2, 840, { size: 48, color: '#ffd84a' }));
    } else {
      const t0 = L('L27').start, tc = wordTime('L27', '关服');
      const gl = t < tc ? 1 : Math.max(0, 1 - (t - tc) / 0.4);
      const off = (hash(Math.floor(t * 30)) - 0.5) * 40 * gl;
      g.save();
      if (gl > 0.05) { g.globalAlpha = 0.5; g.translate(off, 0); ycCard(g, t, 580, 300); g.globalAlpha = 1; g.translate(-off * 2, 0); }
      ycCard(g, t, 580, 300, { gray: t > tc });
      g.restore();
      if (t < tc) for (let i = 0; i < 6; i++) { if (hash(Math.floor(t * 10) + i) > 0.5) text(g, '!', 200 + hash(i * 3 + Math.floor(t * 10)) * 1500, 200 + hash(i * 5) * 600, { size: 96, color: '#ff4a3a' }); }
      if (t > tc) stamp(g, '2016.09 关服', W / 2, 780, t - tc, { size: 72, fill: '#555555', border: '#111111' });
    }
    for (const id of ['L25', 'L26', 'L27']) subWipe(g, t, L(id).start - 0.05, id.charCodeAt(2) + 11);
  },
};

// =================================================================== 8. Hypixel（2017）
function hypixelMap() {
  return world('hypmap', () => {
    const blocks = [...island(0.5, 0.5, 2.6, 300)];
    blocks.push({ x: -1, y: 0, z: 1, tex: 'emerald' }, { x: 1, y: 0, z: 1, tex: 'emerald' });
    const dia = [[7, 0], [-7, 0], [0, 7], [0, -7]];
    dia.forEach(([x, y], i) => { blocks.push(...island(x + 0.5, y + 0.5, 1.4, 310 + i)); blocks.push({ x, y, z: 1, tex: 'diamond' }); });
    const teams = [['red', 11, 11], ['blue', -11, -11], ['green', 11, -11], ['yellow', -11, 11]];
    teams.forEach(([tm, x, y], i) => { blocks.push(...island(x + 0.5, y + 0.5, 2.3, 320 + i)); blocks.push({ x: x + 1, y: y + 1, z: 1, tex: 'iron' }); });
    return { blocks, teams, dia };
  });
}
SCENES.hypixel = {
  year: 2017,
  cues(s) {
    const c = [{ t: s.start + 0.25, sfx: 'boom' }, { t: wordTime('L29', '2017'), sfx: 'stamp' }, { t: wordTime('L30', '6月'), sfx: 'stamp' }, { t: wordTime('L30', '正式上线'), sfx: 'confetti' }];
    c.push({ t: wordTime('L31', '标准答案'), sfx: 'stamp' });
    for (const w of ['铁和金', '钻石', '绿宝石']) c.push({ t: wordTime('L32', w), sfx: 'pop' });
    c.push({ t: wordTime('L33', '团队升级'), sfx: 'ding' }, { t: wordTime('L33', '强力装备'), sfx: 'ding' });
    for (const w of ['单挑', '双人', '3v3v3v3', '4v4v4v4']) c.push({ t: wordTime('L34', w), sfx: 'click' });
    return c;
  },
  draw(g, t, s) {
    const p = phases(t, [[s.start, 'logo'], [L('L29').start - 0.05, 'proto'], [L('L31').start - 0.05, 'map'], [L('L34').start - 0.05, 'modes']])[1];
    if (p === 'logo') {
      sky(g, '#0b0f22', '#1e2a4e');
      g.save(); g.translate(W / 2, 470);
      for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.fillStyle = i % 2 ? 'rgba(255,216,74,0.08)' : 'rgba(255,216,74,0.16)'; g.fillRect(0, -30, 1200, 60); }
      g.restore();
      for (let i = 0; i < 24; i++) {
        const side = i % 2 ? 1 : -1;
        const k = prog(t, s.start + 0.2 + hash(i) * 1.2, 2.2);
        const x = W / 2 + side * lerp(1100, 260 + hash(i + 3) * 260, E.outCubic(k));
        const y = 700 + hash(i + 9) * 220;
        person(g, x, y, 5, ['red', 'blue', 'green', 'yellow'][i % 4], { walk: k < 1 ? t : 0, flip: side > 0 });
      }
      withScale(g, W / 2, 440, popScale(t, s.start + 0.2, 0.5), () => text(g, 'Hypixel', W / 2, 440, { size: 216, color: '#ffd84a', shadowColor: '#7a3a08' }));
      text(g, '推向全世界', W / 2, 610, { size: 60, color: '#ffffff', alpha: prog(t, wordTime('L28', '推向') , 0.3) });
    } else if (p === 'proto') {
      sky(g, '#141a2c', '#25304c');
      const t29 = L('L29').start, t30 = L('L30').start;
      panel(g, 560, 160, 800, 110, { fill: '#2b2b38' });
      text(g, '原型大厅 · Prototype Lobby', W / 2, 215, { size: 48, color: '#9fb4ff' });
      // 架子
      const shelfY = 640, upY = 380;
      g.fillStyle = '#7a5638'; g.fillRect(380, shelfY + 120, 1160, 24);
      if (t > t30 - 0.2) { g.fillStyle = '#c9a227'; g.fillRect(780, upY + 120, 360, 24); text(g, '正式游戏', W / 2, upY + 175, { size: 36, color: '#ffd84a' }); }
      const up = E.outBack(prog(t, wordTime('L30', '正式上线') - 0.3, 0.6));
      [[560, '???'], [W / 2, 'Bed Wars'], [1360, '???']].forEach(([x, name], i) => {
        const k = popScale(t, t29 + 0.2 + i * 0.15);
        const y = i === 1 ? lerp(shelfY, upY, up) : shelfY;
        withScale(g, x, y, k, () => {
          panel(g, x - 140, y - 110, 280, 220, { fill: i === 1 ? '#3a2a14' : '#2b2b38', border: i === 1 && up > 0.5 ? '#ffd84a' : '#0c0c12' });
          if (i === 1) drawBedIcon(g, x, y - 20, 6, 'red'); else text(g, '?', x, y - 20, { size: 96, color: '#5a5f73' });
          text(g, name, x, y + 70, { size: 36, color: i === 1 ? '#ffffff' : '#8a8fa3' });
        });
      });
      const td = wordTime('L29', '2017');
      if (t > td && t < t30 - 0.1) stamp(g, '2017.01.19', 1580, 380, t - td, { size: 60 });
      const tr = wordTime('L30', '6月');
      if (t > tr) stamp(g, '2017.06.29', 1580, 380, t - tr, { size: 60, fill: '#2b6b3a', border: '#0a2410' });
      const tf = wordTime('L30', '第一个');
      withScale(g, 360, 380, popScale(t, tf), () => label(g, '第一个转正的原型游戏', 360, 380, { size: 36, color: '#ffd84a' }));
      const tconf = wordTime('L30', '正式上线');
      for (let i = 0; i < 3; i++) burst(g, t, tconf + i * 0.15, W / 2 + (i - 1) * 200, upY - 100, { n: 30, speed: 650, size: 12, seed: 40 + i, colors: ['#ffd84a', '#d6413b', '#3b6fd6', '#4fb83b', '#ffffff'], life: 1.6, g: 1200 });
    } else if (p === 'map') {
      sky(g, '#0b1030', '#26315c'); stars(g, t, 100, 31);
      const zk = E.inOutSine(prog(t, L('L31').start, 1.4));
      const iso = camIso(0.5, 0.5, 0, lerp(26, 22.5, zk), 740, 560);
      const M = hypixelMap();
      drawBlocks(g, iso, M.blocks);
      M.teams.forEach(([tm, x, y], i) => {
        bedModel(x - 1, y - 0.5, 1, tm).draw(g, iso, t);
        if (t > wordTime('L32', '铁和金')) { popItems(g, iso, t, x + 1, y + 1, 1, 'ingot', 1.0, i, 3.4, 'ingot_iron'); popItems(g, iso, t, x + 1, y + 1, 1.2, 'ingot', 2.2, i + 20, 3.4, 'ingot_gold'); }
      });
      if (t > wordTime('L32', '钻石')) M.dia.forEach(([x, y], i) => popItems(g, iso, t, x, y, 1, 'gem', 1.8, i + 9, 3.6, 'gem_diamond'));
      if (t > wordTime('L32', '绿宝石')) [[-1, 0], [1, 0]].forEach(([x, y], i) => popItems(g, iso, t, x, y, 1, 'gem', 2.4, i + 17, 3.6, 'gem_emerald'));
      const tsa = wordTime('L31', '标准答案');
      if (t > tsa) stamp(g, '标准答案', 1640, 200, t - tsa, { size: 60, fill: '#2b6b3a', border: '#0a2410' });
      // 资源标注
      const marks = [['铁和金', '岛上锻炉：铁 · 金', 11, 11, '#ffffff'], ['钻石', '外岛：钻石', 7, 0, '#6ff2e8'], ['绿宝石', '中岛：绿宝石', -3, -3, '#2fd36a']];
      marks.forEach(([w, str, x, y, col]) => {
        const tw = wordTime('L32', w);
        const [mx, my] = iso.p(x + 0.5, y + 0.5, 3.2);
        withScale(g, mx, my, popScale(t, tw), () => label(g, str, mx, my - 30, { size: 36, color: col }));
      });
      // 右侧：用途
      const tu = wordTime('L33', '钻石'), te = wordTime('L33', '绿宝石');
      withScale(g, 1600, 450, popScale(t, tu), () => {
        panel(g, 1380, 330, 460, 220, { fill: 'rgba(18,18,28,0.9)' });
        icon(g, 'gem', 1440, 395, 4, { pal: 'gem_diamond' });
        text(g, '→ 团队升级', 1490, 395, { size: 36, color: '#6ff2e8', align: 'left' });
        icon(g, 'sword', 1460, 485, 3.5); icon(g, 'chest', 1560, 485, 3.5); icon(g, 'pickaxe', 1660, 485, 3.5);
      });
      withScale(g, 1600, 700, popScale(t, te), () => {
        panel(g, 1380, 600, 460, 200, { fill: 'rgba(18,18,28,0.9)' });
        icon(g, 'gem', 1440, 660, 4, { pal: 'gem_emerald' });
        text(g, '→ 强力装备', 1490, 660, { size: 36, color: '#2fd36a', align: 'left' });
        icon(g, 'sword', 1560, 745, 4, { pal: 'sword' });
      });
    } else {
      sky(g, '#141a2c', '#25304c');
      const modes = [['单挑', 1, 1], ['双人', 1, 2], ['3v3v3v3', 4, 3], ['4v4v4v4', 4, 4]];
      modes.forEach(([name, teams, per], i) => {
        const tw = wordTime('L34', name);
        const k = E.outBack(prog(t, tw - 0.1, 0.4));
        const cx = 330 + i * 420, cy = 480;
        if (k <= 0) return;
        g.save(); g.translate(cx, cy); g.scale(clamp(k, 0, 1.2), 1); g.translate(-cx, -cy);
        panel(g, cx - 180, cy - 220, 360, 440, { fill: '#2b2b38' });
        text(g, name, cx, cy - 160, { size: 48, color: '#ffd84a' });
        const cols = ['red', 'blue', 'green', 'yellow'];
        for (let tm = 0; tm < teams; tm++) for (let j = 0; j < per; j++) {
          const sc = teams === 1 ? 7 : 3.4;
          const x = teams === 1 ? cx + (j - (per - 1) / 2) * 110 : cx - 120 + (tm % 2) * 150 + j * 34;
          const y = teams === 1 ? cy + 130 : cy + 10 + Math.floor(tm / 2) * 150;
          person(g, x, y, sc, teams === 1 ? 'red' : cols[tm]);
        }
        g.restore();
      });
    }
    for (const id of ['L29', 'L31', 'L34']) subWipe(g, t, L(id).start - 0.05, id.charCodeAt(2) + 17);
  },
};

// =================================================================== 9. 中国版（2016–2020）
SCENES.china_ed = {
  year: t => (t < L('L36').start - 0.05 ? 2016 : t < L('L38').start - 0.05 ? 2017 : 2020),
  cues(s) {
    return [{ t: L('L35').start + 0.5, sfx: 'pop' }, { t: wordTime('L36', '2017'), sfx: 'stamp' }, { t: wordTime('L36', 'Hypixel'), sfx: 'pop' }, { t: wordTime('L36', '起床战争'), sfx: 'pop' },
      { t: wordTime('L37', '60') - 1.2, sfx: 'count' }, { t: wordTime('L38', '2020'), sfx: 'stamp' }, { t: wordTime('L38', '停止运营'), sfx: 'off' }, { t: L('L39').start + 0.4, sfx: 'rise' }];
  },
  draw(g, t, s) {
    sky(g, '#0c1a22', '#16303c');
    const ty = 800, X = { 2016: 330, 2017: 900, 2020: 1560 };
    g.fillStyle = '#3c5a66'; g.fillRect(200, ty - 4, 1520, 8);
    const nodes = [[2016, L('L35').start + 0.3], [2017, wordTime('L36', '2017')], [2020, wordTime('L38', '2020')]];
    nodes.forEach(([yr, tt]) => {
      const on = t > tt;
      g.fillStyle = on ? '#ffd84a' : '#5a7a86'; g.fillRect(X[yr] - 12, ty - 22, 24, 44);
      text(g, String(yr), X[yr], ty + 52, { size: 36, color: on ? '#ffd84a' : '#7a9aa6' });
    });
    const dim2017 = t > wordTime('L38', '停止运营');
    // 2016
    withScale(g, X[2016], 560, popScale(t, L('L35').start + 0.5), () => {
      panel(g, X[2016] - 200, 470, 400, 180, { fill: '#1f3640' });
      text(g, '网易', X[2016], 525, { size: 48, color: '#ffffff' });
      text(g, '获得中国代理权', X[2016], 595, { size: 36, color: '#b8d8e0' });
    });
    // 2017
    const t17 = wordTime('L36', '2017');
    withScale(g, X[2017], 560, popScale(t, t17), () => {
      g.save(); if (dim2017) g.globalAlpha = 0.45;
      panel(g, X[2017] - 290, 440, 580, 240, { fill: '#1f3640' });
      text(g, '2017.07.14', X[2017], 488, { size: 36, color: '#ffd84a' });
      text(g, '中国版 Java 版测试', X[2017], 548, { size: 36, color: '#ffffff' });
      const th = wordTime('L36', 'Hypixel');
      if (t > th) label(g, 'Hypixel 入驻', X[2017] - 120, 625, { size: 36, color: '#ffd84a' });
      const tb = wordTime('L36', '起床战争');
      if (t > tb) { label(g, '起床战争', X[2017] + 150, 625, { size: 36, color: '#ffb3a8' }); }
      g.restore();
    });
    // 60 万
    const tn = wordTime('L37', '60');
    if (t > L('L37').start - 0.1) {
      const v = countUp(t, tn - 1.2, 1.2, 600000);
      const a = env(t, L('L37').start - 0.1, L('L39').start, 0.2, 0.3);
      text(g, fmt(v) + (v >= 600000 ? '+' : ''), X[2017] + 60, 250, { size: 120, color: '#ffd84a', alpha: a });
      text(g, 'Hypixel 下载量 · 不到一个月（据当时报道）', X[2017] + 60, 360, { size: 36, color: '#cfe8ee', alpha: a });
    }
    // 2020
    const t20 = wordTime('L38', '2020');
    withScale(g, X[2020], 560, popScale(t, t20), () => {
      panel(g, X[2020] - 230, 460, 460, 200, { fill: '#3a3a3a' });
      text(g, '2020.06.30', X[2020], 510, { size: 36, color: '#d0d0d0' });
      text(g, 'Hypixel 中国版停运', X[2020], 580, { size: 36, color: '#ffffff' });
      text(g, '合作到期', X[2020], 630, { size: 24, color: '#a0a0a0' });
    });
    // 遍地开花
    const tf = L('L39').start + 0.3;
    if (t > tf) {
      g.fillStyle = `rgba(8,16,20,${0.88 * prog(t, tf, 0.4)})`; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 36; i++) {
        const k = popScale(t, tf + hash(i + 70) * 1.6, 0.3);
        const x = 120 + hash(i + 80) * 1680, y = 160 + hash(i + 90) * 640;
        withScale(g, x, y, k, () => {
          if (i % 3 === 0) drawBedIcon(g, x, y, 3, ['red', 'blue', 'green', 'yellow'][i % 4]);
          else { g.fillStyle = ['#ff6b8a', '#ffd84a', '#ffffff', '#b45cff'][i % 4]; g.fillRect(x - 12, y - 12, 24, 24); g.fillStyle = '#ffd84a'; g.fillRect(x - 4, y - 4, 8, 8); g.fillStyle = '#4fb83b'; g.fillRect(x - 2, y + 12, 4, 24); }
        });
      }
      text(g, '遍地开花', W / 2, 470, { size: 120, color: '#ffd84a', alpha: prog(t, tf + 0.5, 0.4) });
    }
  },
};

// =================================================================== 10. 巅峰与出圈（2021）
SCENES.peak = {
  year: 2021,
  cues(s) { return [{ t: wordTime('L40', '2021'), sfx: 'stamp' }, { t: wordTime('L40', '21.6') - 1.0, sfx: 'count' }, { t: L('L41').start + 0.2, sfx: 'ding' }, { t: L('L42').start + 0.3, sfx: 'whoosh' }, { t: wordTime('L42', '走出'), sfx: 'pop' }]; },
  draw(g, t, s) {
    if (t < L('L42').start - 0.05) {
      sky(g, '#0b0f22', '#1e2a4e');
      // 人群背景
      const crowd = prog(t, s.start, 2.5);
      for (let i = 0; i < 160; i++) {
        if (hash(i + 500) > crowd) continue;
        const x = (i % 20) * 100 + 30 + (Math.floor(i / 20) % 2) * 50, y = 230 + Math.floor(i / 20) * 95;
        person(g, x, y, 3, ['red', 'blue', 'green', 'yellow'][i % 4], { alpha: 0.28 });
      }
      const td = wordTime('L40', '2021');
      if (t > td && t < L('L41').start) stamp(g, '2021.04.16', 470, 230, t - td, { size: 60 });
      if (t < L('L41').start - 0.05) {
        const v = countUp(t, wordTime('L40', '21.6') - 1.0, 1.3, 216000);
        text(g, fmt(v), W / 2, 470, { size: 192, color: '#ffd84a', shadowColor: '#5a2a04' });
        text(g, '同时在线纪录（约 21.6 万）', W / 2, 640, { size: 48, color: '#ffffff', alpha: prog(t, wordTime('L40', '同时在线'), 0.3) });
      } else {
        const t0 = L('L41').start;
        withScale(g, W / 2, 430, popScale(t, t0 + 0.1), () => icon(g, 'trophy', W / 2, 430, 16));
        text(g, 'Bed Wars', W / 2, 640, { size: 72, color: '#ffd84a', alpha: prog(t, t0 + 0.3, 0.3) });
        text(g, '人气最高的游戏之一', W / 2, 740, { size: 48, color: '#ffffff', alpha: prog(t, t0 + 0.6, 0.3) });
        for (let i = 0; i < 8; i++) { const a = t * 1.2 + i * Math.PI / 4; icon(g, 'star', W / 2 + Math.cos(a) * 300, 430 + Math.sin(a) * 200, 3, { alpha: prog(t, t0 + 0.3, 0.3) }); }
      }
    } else {
      sky(g, '#1a1426', '#2c2440');
      const t0 = L('L42').start;
      // 像素画框“我的世界”
      panel(g, 200, 260, 560, 420, { fill: '#5d8fe0' });
      g.save(); g.beginPath(); g.rect(200, 260, 560, 420); g.clip();
      const iso = camIso(0.5, 0.5, 0, 34, 480, 520);
      drawBlocks(g, iso, world('peakisle', () => island(0.5, 0.5, 2.8, 77)));
      bedModel(-0.5, 0, 1, 'red').draw(g, iso, t);
      g.restore();
      text(g, '我的世界', 480, 730, { size: 48, color: '#ffffff' });
      // 圆润的床走出画框
      const tw = wordTime('L42', '走出') - 0.6;
      const k = E.inOutCubic(prog(t, tw, 1.4));
      const x = lerp(520, 1380, k), y = 560 - Math.abs(Math.sin(k * Math.PI * 4)) * 30;
      g.save();
      g.translate(x, y);
      const legs = Math.sin(k * Math.PI * 8) * 18;
      g.fillStyle = '#5a3a2a'; g.fillRect(-90 + legs, 60, 22, 60); g.fillRect(70 - legs, 60, 22, 60);
      const grd = g.createLinearGradient(0, -60, 0, 70);
      grd.addColorStop(0, '#ff6b5e'); grd.addColorStop(1, '#c0392b');
      g.fillStyle = grd; roundRect(g, -130, -40, 260, 100, 30); g.fill();
      g.fillStyle = '#ffffff'; roundRect(g, -120, -70, 90, 50, 22); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(40, -10, 14, 0, Math.PI * 2); g.arc(85, -10, 14, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#222'; g.beginPath(); g.arc(44, -8, 6, 0, Math.PI * 2); g.arc(89, -8, 6, 0, Math.PI * 2); g.fill();
      g.restore();
      withScale(g, 1450, 300, popScale(t, wordTime('L42', 'Roblox')), () => label(g, 'Roblox（罗布乐思）· BedWars', 1400, 300, { size: 48, color: '#ffffff' }));
      text(g, '2021', 1400, 390, { size: 48, color: '#ffd84a', alpha: prog(t, wordTime('L42', 'Roblox') + 0.2, 0.3) });
      text(g, '“拆床”走出了我的世界', 1400, 800, { size: 60, color: '#ffd84a', alpha: prog(t, wordTime('L42', '走出'), 0.3) });
    }
    subWipe(g, t, L('L41').start - 0.05, 41);
    subWipe(g, t, L('L42').start - 0.05, 42);
  },
};
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// =================================================================== 11. 结尾：接力搭桥
const RELAY = [
  ['L45', 'Xisuma', '2012', 'Xisuma', 'Rush'],
  ['L45', 'GommeHD', '2014', 'GommeHD', 'BedWars'],
  ['L46', 'CubeCraft', '2015', 'CubeCraft', 'EggWars'],
  ['L46', 'Hypixel', '2017', 'Hypixel', '今天的规则'],
  ['L46', 'Yourcraft', '2015', 'Yourcraft', '起床战争'],
];
SCENES.ending = {
  cues(s) {
    const c = [{ t: L('L43').start + 0.1, sfx: 'whoosh' }, { t: L('L44').start, sfx: 'ding' }];
    RELAY.forEach(([id, w]) => c.push({ t: wordTime(id, w), sfx: 'place' }));
    c.push({ t: L('L49').start + 0.2, sfx: 'boom' });
    return c;
  },
  draw(g, t, s) {
    const t45 = L('L45').start, t49 = L('L49').start;
    if (t < t45 - 0.05) {
      nightSky(g, t, 77);
      if (t < L('L44').start - 0.05) text(g, typed('起床战争是谁发明的？', prog(t, L('L43').start, 1.2)), W / 2, 470, { size: 108, color: '#ffffff' });
      else text(g, '答案不是某一个人。', W / 2, 470, { size: 108, color: '#ffd84a', alpha: prog(t, L('L44').start, 0.25) });
    } else {
      skyGrad(g, [40, 30, 70], [240, 150, 110]);
      clouds(g, t, 120, 16, 0.25, 9, '#ffe0c8');
      const bs = 48, by = 700, bx0 = 230, nBlocks = 30;
      // 两岸
      for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) {
        const tx = j === 0 ? 'grassSide' : j < 3 ? 'dirt' : 'stone';
        const cut = j > 2 && (i === 0 || i === 4) && j > 4;
        if (!cut) { g.drawImage(TEX[tx].base, bx0 - (5 - i) * bs, by + j * bs, bs, bs); g.drawImage(TEX[tx].base, bx0 + nBlocks * bs + i * bs, by + j * bs, bs, bs); }
      }
      drawBedIcon(g, bx0 + nBlocks * bs + 120, by - 26, 5, 'blue');
      // 桥：随旁白一段段铺过去
      const marks = RELAY.map(([id, w]) => wordTime(id, w));
      const seg = nBlocks / RELAY.length;
      let built = 0;
      marks.forEach((tm, i) => { built = Math.max(built, (i + clamp((t - tm) / 0.6)) * seg); });
      if (t > L('L47').start) built = nBlocks;
      const cols = ['wool_red', 'wool_blue', 'wool_green', 'wool_yellow', 'wool_white'];
      for (let i = 0; i < Math.floor(built); i++) {
        const seg_i = Math.min(RELAY.length - 1, Math.floor(i / seg));
        g.drawImage(TEX[cols[seg_i]].base, bx0 + i * bs, by, bs, bs);
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(bx0 + i * bs, by + bs - 6, bs, 6);
      }
      // 铭牌
      RELAY.forEach(([id, w, yr, who, what], i) => {
        const tm = marks[i];
        const k = popScale(t, tm, 0.35);
        const cx = bx0 + (i + 0.5) * seg * bs, cy = 470 - (i % 2) * 150;
        withScale(g, cx, cy, k, () => {
          g.fillStyle = '#7a5638'; g.fillRect(cx - 4, cy + 60, 8, by - cy - 60);
          panel(g, cx - 140, cy - 70, 280, 140, { fill: '#2b2b38' });
          text(g, yr, cx, cy - 35, { size: 24, color: '#ffd84a' });
          text(g, who, cx, cy + 4, { size: 36, color: '#ffffff' });
          text(g, what, cx, cy + 44, { size: 24, color: '#b8bccb' });
        });
      });
      // 跑过桥的玩家
      const rk = prog(t, L('L47').start + 0.3, L('L48').end - L('L47').start - 0.3);
      if (rk > 0) person(g, lerp(bx0 - 60, bx0 + nBlocks * bs + 60, E.inOutSine(rk)), by, 6, 'red', { walk: rk < 1 ? t : 0 });
      const tg = L('L47').start;
      text(g, '一格一格，搭起来的', W / 2, 200, { size: 72, color: '#ffffff', alpha: env(t, tg, t49 - 0.1, 0.3, 0.3) });
      // 片尾卡
      if (t > t49 - 0.1) {
        const a = prog(t, t49 - 0.1, 0.4);
        g.fillStyle = `rgba(8,8,14,${0.82 * a})`; g.fillRect(0, 0, W, H);
        withScale(g, W / 2, 330, popScale(t, t49), () => text(g, '下期想看哪个小游戏的起源？', W / 2, 330, { size: 84, color: '#ffffff' }));
        text(g, '评论区告诉我', W / 2, 460, { size: 60, color: '#ffd84a', alpha: prog(t, t49 + 0.6, 0.3) });
        const ca = prog(t, L('L49').end + 0.1, 0.4);
        text(g, '史实出处：Planet Minecraft · GommeHD 论坛 · CubeCraft 论坛 · Hypixel Wiki · 网易我的世界官网 · 知乎 · 哔哩哔哩专栏', W / 2, 700, { size: 24, color: '#b8bccb', alpha: ca });
        text(g, '画面：HTML Canvas 代码动画　配音：Kokoro TTS　字体：Fusion Pixel Font（OFL）', W / 2, 750, { size: 24, color: '#8a8fa3', alpha: ca });
        text(g, '本片与 Mojang、Microsoft、Hypixel 等均无关联', W / 2, 800, { size: 24, color: '#8a8fa3', alpha: ca });
      }
    }
    subWipe(g, t, t45 - 0.05, 45);
  },
};

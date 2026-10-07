// 12 个场景。每个场景：frame(t) 摆好 3D 舞台并返回它；overlay(g, t) 画 2D 叠加层；cues() 列出音效点。
// 所有动作都锚定在旁白上：L('L09').start、wordTime('L11', '方块') 等，改了配音时长画面会自动跟着走。
import * as THREE from 'three';
import { W, H, L, wordTime, prog, clamp, lerp, E, env, track, hash, rng } from './util.js';
import { Stage, mixPreset, island, tree, decoMesh, scatterDeco, Voxels, buildVoxelMesh } from './world.js';
import { makePlayer, makeMerchant, makeBed, makeItem, Bursts, voxelText, dragonEgg, makeGlow, makeBeam, makeCrowd, makeSmoothBed, makeTrophy } from './entities.js';
import { blockMesh, itemMesh } from './voxel.js';
import * as O from './overlay.js';

export const SCENES = {};

// ---------------------------------------------------------------- 工具
const memo = {};
const once = (k, f) => memo[k] || (memo[k] = f());
const _v = new THREE.Vector3();
export function project(st, x, y, z) { _v.set(x, y, z).project(st.camera); return [(_v.x + 1) / 2 * W, (1 - _v.y) / 2 * H]; }
function shot(st, t, keys, ease) { const k = track(t, keys, ease); st.look([k[0], k[1], k[2]], [k[3], k[4], k[5]], k[6]); }
function orbit(st, c, r, h, a, fov = 36) { st.look([c[0] + Math.sin(a) * r, c[1] + h, c[2] + Math.cos(a) * r], c, fov); }
function at(obj, x, y, z, ry = 0) { const g = obj.group || obj; g.position.set(x, y, z); g.rotation.y = ry; return obj; }
function scaleIn(obj, k, base = 1) { const g = obj.group || obj; g.scale.setScalar(Math.max(0.0001, k * base)); g.visible = k > 0.002; }
function shake(st, t, t0, amp, dur) {
  const k = 1 - prog(t, t0, dur);
  if (t < t0 || k <= 0) return;
  const f = Math.floor(t * 60);
  st.camera.position.x += (hash(f) - 0.5) * amp * k;
  st.camera.position.y += (hash(f + 3) - 0.5) * amp * k;
}
function walkPath(p, t, t0, t1, a, b, y = 1, speed = 10) {
  const k = clamp((t - t0) / (t1 - t0));
  p.group.position.set(lerp(a[0], b[0], k), y, lerp(a[1], b[1], k));
  p.group.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
  p.pose({ walk: t * speed, walkAmt: k > 0 && k < 1 ? 1 : 0 });
  return k;
}
function lamp(st, x, y, z, color = '#ffb070', i = 14, d = 11) {
  const l = new THREE.PointLight(color, i, d, 1.5); l.position.set(x, y, z); st.add(l);
  const gl = makeGlow(color, 3.2, 0.75); gl.position.set(x, y, z); st.add(gl);
  return l;
}
// 从方块上方循环弹出的物品
function popper(st, shape, pal, x, y, z, n = 3, size = 0.42) {
  const items = Array.from({ length: n }, () => { const m = itemMesh(shape, pal, size); st.add(m); return m; });
  return {
    update(t, period = 1.4, on = true) {
      items.forEach((m, i) => {
        const ph = ((t + i * period / n) % period) / period;
        m.visible = on;
        m.position.set(x, y + 0.25 + ph * 1.3, z);
        m.rotation.y = t * 2.4 + i;
        m.scale.setScalar(size * Math.sin(ph * Math.PI) + 0.0001);
      });
    },
  };
}
// 场景内切镜：在切点前后各 0.22s 黑场过渡
const cuts = (...ids) => () => ids.map(id => L(id).start - 0.08);
function phase(t, list) { let cur = list[0][1]; for (const [t0, name] of list) if (t >= t0) cur = name; return cur; }
function dim(g, a) { if (a > 0) { g.fillStyle = `rgba(4,6,12,${a})`; g.fillRect(0, 0, W, H); } }
// 亮天空上压一层顶部渐暗，让日期卡片和人名条看得清
function topScrim(g, a, h = 560) {
  if (a <= 0) return;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, `rgba(6,10,22,${0.62 * a})`); gr.addColorStop(1, 'rgba(6,10,22,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, h);
}
function lowerThird(g, t, t0, t1, title, sub, o = {}) {
  const x = o.x ?? 110, y = o.y ?? 210;
  O.reveal(g, t, t0, x - 20, y - 70, 1200, 190, () => {
    g.fillStyle = o.color || O.COL.gold; g.fillRect(x, y - 52, 6, 112);
    O.txt(g, title, x + 26, y, { size: o.size || 56, weight: 900, color: '#fff', shadowBlur: 18 });
    if (sub) O.txt(g, sub, x + 28, y + 50, { size: 30, weight: 500, color: '#dfe4ef', shadowBlur: 12 });
  }, { t1 });
}
function titleLockup(g, t, t0, t1, big, small, o = {}) {
  const a = env(t, t0, t1, 0.35, 0.4);
  if (a <= 0) return;
  const k = E.outQuart(prog(t, t0, 0.9));
  const y = o.y ?? 300;
  g.save();
  g.globalAlpha = a;
  g.translate(W / 2, y); g.scale(lerp(1.12, 1, k), lerp(1.12, 1, k)); g.translate(-W / 2, -y);
  O.txt(g, big, W / 2, y, { size: o.size || 220, family: O.FONT.title, align: 'center', gradient: ['#fff3c2', '#ffd24d', '#e8961c'], glow: 'rgba(255,170,40,0.55)', glowBlur: 40 });
  if (small) O.txt(g, small, W / 2, y + 78, { size: 34, weight: 700, color: '#fff6dc', align: 'center', spacing: 18, alpha: prog(t, t0 + 0.3, 0.4) });
  g.restore();
}

// =================================================================== 0. 冷开场：床被拆
const HD = 14;
const hookTb = () => L('L01').start + 0.12, hookTk = () => L('L01').start + 1.25;
function hookWorld() {
  return once('hook', () => {
    const D = HD;
    const st = new Stage({ preset: 'night', focus: [D * 0.5, 0, 0], shadowSpan: 26, cloudY: 34 });
    const v = new Voxels();
    island(v, D + 0.5, 0, 0.5, 4.8, 11);
    island(v, 0.5, 0, D + 0.5, 4.2, 12); island(v, -D + 0.5, 0, 0.5, 4.2, 13); island(v, 0.5, 0, -D + 0.5, 4.2, 14);
    island(v, 0.5, 0, 0.5, 5.4, 15, { depth: 6 });
    for (const [x, z] of [[8, 8], [-8, 8], [-8, -8], [8, -8]]) { island(v, x + 0.5, 0, z + 0.5, 1.9, 20 + x * 3 + z); v.set(x, 1, z, 'diamond'); }
    v.set(-1, 1, -1, 'emerald'); v.set(1, 1, 1, 'emerald');
    tree(v, D - 3, 1, -4, 5, 4); tree(v, -D - 2, 1, 2, 6, 5); tree(v, 2, 1, -D - 2, 7, 4); tree(v, -3, 1, 3, 8, 4); tree(v, 3, 1, D + 2, 9, 4);
    for (let x = 6; x <= D - 5; x++) v.set(x, 0, 0, 'wool_blue');
    v.set(2, 1, -3, 'dark_planks'); v.set(2, 2, -3, 'lantern');
    st.add(buildVoxelMesh(v));
    st.add(decoMesh([
      ...scatterDeco(v, D + 0.5, 0.5, 4.8, 3, 0.22, (x, z) => Math.abs(x - D - 1) < 3 && Math.abs(z) < 2.5),
      ...scatterDeco(v, 0.5, D + 0.5, 4.2, 4, 0.18), ...scatterDeco(v, -D + 0.5, 0.5, 4.2, 5, 0.18), ...scatterDeco(v, 0.5, -D + 0.5, 4.2, 6, 0.18),
      ...scatterDeco(v, 0.5, 0.5, 5.4, 7, 0.12, (x, z) => Math.abs(x) < 2 && Math.abs(z) < 2)]));
    { const l = new THREE.PointLight('#ffb070', 12, 12, 1.5); l.position.set(D + 3.2, 3.2, -2.6); st.add(l); }
    lamp(st, 2.5, 2.5, -2.5);
    for (const [x, z] of [[0.5, D + 3], [-D - 2, 0.5], [0.5, -D - 3]]) lamp(st, x, 2, z, '#ffb070', 8, 9);
    for (const [x, z] of [[8.5, 8.5], [-7.5, 8.5], [-7.5, -7.5], [8.5, -7.5]]) { const gl = makeGlow('#5fe8de', 2.2, 0.5); gl.position.set(x, 1.5, z); st.add(gl); }
    const bed = makeBed('red'); at(bed, D + 1, 1, 0.5); st.add(bed);
    const bb = makeBed('blue'); at(bb, 0.5, 1, D + 1, Math.PI / 2); st.add(bb);
    const others = [['green', -D, 0.5, Math.PI], ['yellow', 0.5, -D, -Math.PI / 2]];
    for (const [tm, x, z, r] of others) { const b = makeBed(tm); at(b, x, 1, z, r); st.add(b); }
    const atk = makePlayer({ team: 'blue', seed: 2 }); st.add(atk);
    const def = makePlayer({ team: 'red', seed: 5 }); st.add(def);
    const idle = [['green', -D + 2.2, 2.2, 1], ['yellow', 2.4, -D + 2.2, 2], ['blue', -1.8, D + 2.4, 3]].map(([tm, x, z, sd]) => { const p = makePlayer({ team: tm, seed: 30 + sd }); at(p, x, 1, z, Math.atan2(-x, -z)); st.add(p); return p; });
    const sword = itemMesh('sword', 'sword_iron', 0.55);
    const pick = itemMesh('pickaxe', 'pickaxe_diamond', 0.55);
    const fx = new Bursts(300); st.add(fx.mesh);
    fx.add(hookTb(), [D + 1, 1.4, 0.5], { n: 90, speed: 4.2, gravity: 16, size: 0.075, up: 0.5, upVar: 0.6, colors: ['#c8423b', '#a8302b', '#e9ecec', '#b08a57', '#7f603a'], seed: 3 });
    fx.add(hookTk(), [D + 2.6, 2.0, -0.2], { n: 24, speed: 3, gravity: 6, size: 0.08, colors: ['#ff4a3a', '#ffffff'], seed: 4, life: 0.7 });
    return { st, bed, atk, def, idle, sword, pick, fx };
  });
}
SCENES.hook = {
  cues() {
    const tb = hookTb(), tk = hookTk();
    return [{ t: 0.12, sfx: 'hit' }, { t: 0.42, sfx: 'hit' }, { t: tb, sfx: 'break' }, { t: tk, sfx: 'kill' },
      { t: L('L02').start + 0.45, sfx: 'boom' },
      ...[0, 1, 2, 3].map(i => ({ t: wordTime('L03', '既不叫') + i * 0.22, sfx: 'pop' })),
      { t: wordTime('L03', 'Hypixel') + 0.45, sfx: 'stamp' }];
  },
  frame(t) {
    const D = HD, S = hookWorld(), st = S.st, tb = hookTb(), tk = hookTk();
    // 床：开头就在挨打，裂纹越来越多，tb 时碎掉
    S.bed.group.visible = t < tb;
    S.bed.setCrack(clamp((t + 0.6) / (tb + 0.6)));
    S.bed.group.position.x = D + 1 + (t < tb ? (hash(Math.floor(t * 40)) - 0.5) * 0.06 : 0);
    // 进攻者：先挥镐，再转身用剑把防守者击飞
    const turn = clamp((t - tb - 0.15) / 0.35);
    at(S.atk, D + 1.0, 1, -1.15, lerp(0, Math.atan2(1.5, 0.95), E.inOutCubic(turn)));
    S.atk.hold(t < tb + 0.2 ? S.pick : S.sword);
    const swingT = t < tb ? (t * 2.6) % 1 : clamp((t - (tk - 0.25)) / 0.35);
    S.atk.pose({ swing: t < tb || (t > tk - 0.25 && t < tk + 0.2) ? swingT : null, look: [0, 0.15] });
    // 防守者
    const dt = Math.max(0, t - tk);
    const dx = D + 2.5 + dt * 6.2, dz = -0.2 + dt * 0.5, dy = 1 + 3.4 * dt - 7.5 * dt * dt;
    at(S.def, dx, dt > 0 ? dy : 1, dz, Math.atan2(-1.5, -0.95) + dt * 2.5);
    S.def.pose({ look: [0, -0.2], walk: dt * 12, walkAmt: dt > 0 ? 0.6 : 0 });
    S.def.material.emissive.setRGB(dt > 0 && dt < 0.25 ? 0.6 : 0, 0, 0);
    S.def.group.visible = dt < 2.2;
    S.idle.forEach((p, i) => p.pose({ walk: t * 2 + i, walkAmt: 0.15, look: [Math.sin(t * 0.7 + i) * 0.4, 0] }));
    S.fx.update(t);
    // 镜头：近景 → 拉起成全景 → 缓慢环绕
    const t0 = L('L02').start - 0.25;
    shot(st, t, [
      [0, [D - 3.4, 3.5, 7.2, D + 1.3, 1.75, -0.2, 34]],
      [t0, [D - 2.6, 3.2, 6.2, D + 1.3, 1.7, -0.2, 34]],
      [t0 + 3.2, [30, 25, 33, 1.5, 0, 0, 40]],
      [12, [37, 22, 16, 0.5, 0, 0, 40]],
    ], E.inOutCubic);
    shake(st, t, tb, 0.35, 0.45); shake(st, t, tk, 0.15, 0.25);
    return st;
  },
  overlay(g, t) {
    const tb = hookTb(), tk = hookTk();
    const a = env(t, tb + 0.05, L('L02').start + 0.15, 0.08, 0.35);
    if (a > 0) {
      const k = E.outBack(prog(t, tb + 0.05, 0.35));
      g.save(); g.globalAlpha = a; g.translate(W / 2, 190); g.scale(lerp(1.6, 1, k), lerp(1.6, 1, k));
      O.txt(g, '你的床被拆了！', 0, 0, { size: 100, weight: 900, color: '#ff5f52', align: 'center', glow: 'rgba(255,60,40,0.65)', glowBlur: 36 });
      g.restore();
      O.txt(g, '红队 · 床已被摧毁 · 无法重生', W / 2, 262, { size: 34, weight: 700, color: '#ffd6d0', align: 'center', alpha: a * prog(t, tk, 0.25) });
    }
    titleLockup(g, t, L('L02').start + 0.45, L('L03').start + 0.3, '起床战争', 'BED WARS', { y: 300 });
    if (t > L('L03').start - 0.1) {
      dim(g, 0.3 * prog(t, L('L03').start - 0.1, 0.5));
      const t3 = wordTime('L03', '既不叫');
      const names = [['Rush ?', -520, -150], ['BedWars ?', 520, -150], ['EggWars ?', -520, 130], ['起床战争 ?', 520, 130]];
      names.forEach(([n, dx, dy], i) => {
        const k = E.outBack(prog(t, t3 + i * 0.22, 0.4));
        if (k <= 0) return;
        g.save(); g.translate(W / 2 + dx, 470 + dy + Math.sin((t - t3) * 2 + i) * 6); g.scale(k, k);
        O.chip(g, 0, 0, n, { size: 50, align: 'center', color: '#fff3d0' });
        g.restore();
      });
      const th = wordTime('L03', 'Hypixel');
      const hk = E.outBack(prog(t, th - 0.15, 0.4));
      if (hk > 0) { g.save(); g.translate(W / 2, 470); g.scale(hk, hk); O.chip(g, 0, 0, 'Hypixel', { size: 64, align: 'center', color: O.COL.gold }); g.restore(); }
      O.stamp(g, t, th + 0.45, W / 2 + 30, 575, '✖ 不是在这里诞生的', { size: 40, color: '#ff5f52' });
    }
  },
};

// =================================================================== 1. 片头
SCENES.title = {
  cues(s) { return [{ t: s.start + 0.3, sfx: 'whoosh' }, { t: s.start + 1.0, sfx: 'boom' }]; },
  frame(t, s) {
    const S = once('title', () => {
      const st = new Stage({ preset: 'golden', focus: [4, 0, -24], shadowSpan: 48, cloudY: 26 });
      const v = new Voxels();
      const isl = [[0, 0, 0, 6, 1], [18, -4, -14, 4, 2], [-16, 3, -20, 5, 3], [30, 2, -40, 6, 4], [-28, -2, -48, 4, 5], [8, 6, -60, 5, 6], [-6, -6, -30, 3, 7], [22, 9, -78, 6, 8]];
      const deco = [];
      for (const [x, y, z, r, sd] of isl) {
        island(v, x + 0.5, y, z + 0.5, r, 40 + sd);
        tree(v, x + Math.round(r * 0.4), y + 1, z - Math.round(r * 0.3), 50 + sd, 4 + (sd % 2));
        deco.push(...scatterDeco(v, x + 0.5, z + 0.5, r, 60 + sd, 0.2));
      }
      st.add(buildVoxelMesh(v)); st.add(decoMesh(deco));
      const b = makeBed('red'); at(b, -1.5, 1, 1.5, 0.4); st.add(b);
      return { st };
    });
    const k = E.inOutSine(prog(t, s.start, s.end - s.start));
    S.st.look([lerp(-16, -6, k), lerp(8, 12, k), lerp(24, 8, k)], [lerp(6, 10, k), 2, lerp(-14, -42, k)], 42);
    return S.st;
  },
  overlay(g, t, s) {
    const t0 = s.start + 0.25;
    const a = env(t, t0, s.end, 0.4, 0.4);
    if (a <= 0) return;
    dim(g, 0.25 * a);
    const k = E.outQuart(prog(t, t0, 1.0));
    g.save(); g.globalAlpha = a;
    O.txt(g, '我的世界小游戏起源', W / 2, 470 + (1 - k) * 30, { size: 150, family: O.FONT.title, align: 'center', color: '#ffffff', glow: 'rgba(255,190,90,0.5)', glowBlur: 40 });
    const k2 = E.outQuart(prog(t, t0 + 0.6, 0.8));
    g.globalAlpha = a * k2;
    g.fillStyle = O.COL.gold;
    g.fillRect(W / 2 - 330 * k2, 520, 220 * k2, 3); g.fillRect(W / 2 + 110, 520, 220 * k2, 3);
    O.txt(g, 'EP.01', W / 2 - 180, 600, { size: 44, family: O.FONT.pixel, color: O.COL.gold, align: 'center' });
    O.pixelIcon(g, 'tile:wool_red', W / 2 - 70, 586, 40);
    O.txt(g, '起床战争', W / 2 + 90, 604, { size: 66, weight: 900, color: '#fff', align: 'center' });
    g.restore();
  },
};

// =================================================================== 2. 床（2011）
SCENES.bed = {
  year: 2011,
  cuts: cuts('L07', 'L08'),
  cues() {
    const c = [];
    for (let i = 0; i < 6; i++) c.push({ t: L('L05').start + 0.15 + i * 0.2, sfx: 'place' });
    c.push({ t: wordTime('L05', '床') - 0.1, sfx: 'ding' }, { t: wordTime('L06', '2011'), sfx: 'stamp' }, { t: wordTime('L06', 'Beta'), sfx: 'pop' });
    c.push({ t: L('L07').start + 0.1, sfx: 'whoosh' }, { t: wordTime('L07', '重生点'), sfx: 'rise' }, { t: L('L08').start + 0.2, sfx: 'heart' });
    return c;
  },
  frame(t, s) {
    const ph = phase(t, [[s.start, 'craft'], [L('L07').start - 0.08, 'night'], [L('L08').start - 0.08, 'life']]);
    if (ph === 'craft') {
      const S = once('bed-craft', () => {
        const st = new Stage({ preset: 'golden', focus: [0, 0, 0], shadowSpan: 14, cloudY: 30 });
        const v = new Voxels(); island(v, 0.5, 0, 0.5, 5.2, 70); tree(v, -3, 1, -3, 71, 4);
        v.set(0, 1, 0, 'craft');
        st.add(buildVoxelMesh(v)); st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 5.2, 72, 0.25, (x, z) => Math.abs(x) < 2 && Math.abs(z - 1) < 2.5)));
        const parts = ['wool_red', 'wool_red', 'wool_red', 'planks', 'planks', 'planks'].map(tp => { const m = blockMesh(tp, 0.42); st.add(m); return m; });
        const bed = makeBed('red'); st.add(bed);
        const fx = new Bursts(80); st.add(fx.mesh);
        fx.add(wordTime('L05', '床') - 0.1, [0.5, 2.2, 0.5], { n: 30, speed: 2.5, gravity: 4, size: 0.07, colors: ['#ffffff', '#ffe08a'], seed: 7, life: 0.9 });
        const pl = makePlayer({ team: 'blue', seed: 11 }); at(pl, 2.6, 1, -1.2, -0.9); st.add(pl);
        return { st, parts, bed, fx, pl };
      });
      const tm = wordTime('L05', '床') - 0.1;
      S.parts.forEach((m, i) => {
        const t0 = L('L05').start + 0.15 + i * 0.2;
        const k = E.outCubic(prog(t, t0, 0.5));
        const tx = 0.5 + ((i % 3) - 1) * 0.48, ty = 2.6 - Math.floor(i / 3) * 0.48, tz = 0.5;
        const from = [tx + (i % 2 ? 4 : -4), ty + 3, tz + 3];
        const merge = E.inCubic(prog(t, tm - 0.35, 0.35));
        m.position.set(lerp(lerp(from[0], tx, k), 0.5, merge), lerp(lerp(from[1], ty, k), 2.3, merge), lerp(lerp(from[2], tz, k), 0.5, merge));
        m.rotation.set((1 - k) * 3 + t * 0.4, (1 - k) * 2, 0);
        m.visible = k > 0 && merge < 1;
        m.scale.setScalar(0.42 * (1 - merge * 0.8));
      });
      const bk = E.outBack(prog(t, tm, 0.5));
      at(S.bed, 0.5, 1, 2.2, 0); scaleIn(S.bed, bk);
      S.pl.pose({ look: [0.3, 0.2] });
      S.fx.update(t);
      orbit(S.st, [0.5, 1.6, 0.8], 7.2, 2.6, 0.5 + (t - s.start) * 0.12, 36);
      return S.st;
    }
    if (ph === 'night') {
      const S = once('bed-night', () => {
        const st = new Stage({ preset: 'night', focus: [0, 0, 0], shadowSpan: 14, cloudY: 26 });
        const v = new Voxels(); island(v, 0.5, 0, 0.5, 5.6, 80); tree(v, 3, 1, -3, 81, 5); tree(v, -4, 1, 2, 82, 4);
        v.set(-2, 1, -2, 'dark_planks'); v.set(-2, 2, -2, 'lantern');
        st.add(buildVoxelMesh(v)); st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 5.6, 83, 0.25, (x, z) => Math.abs(x) < 2 && Math.abs(z) < 2)));
        const l = lamp(st, -1.5, 2.5, -1.5, '#ffb070', 10, 9);
        const bed = makeBed('red'); at(bed, 0.5, 1, 0.5, 0); st.add(bed);
        const sleeper = makePlayer({ team: 'red', seed: 12 }); st.add(sleeper);
        const beam = makeBeam('#ffe08a', 40, 0.55); beam.position.set(0.5, 1, 0.5); st.add(beam);
        const halo = makeGlow('#ffe08a', 4, 0.9); halo.position.set(0.5, 1.6, 0.5); st.add(halo);
        return { st, l, sleeper, beam, halo };
      });
      const t0 = L('L07').start, t1 = L('L08').start;
      const k = prog(t, t0 + 0.3, (t1 - t0) * 0.62);
      const p = k < 0.5 ? mixPreset('night', 'dusk', k * 2) : mixPreset('dusk', 'day', (k - 0.5) * 2);
      S.st.setPreset(p);
      S.l.intensity = 10 * (1 - k);
      // 躺在床上：身体沿床的方向（床头在 -x）
      at(S.sleeper, 1.55, 1, 0.5, Math.PI / 2);
      S.sleeper.pose({ lie: k < 0.85 ? 1 : 1 - prog(t, t0 + (t1 - t0) * 0.6, 0.4) });
      const tr = wordTime('L07', '重生点');
      const bk = E.outCubic(prog(t, tr - 0.1, 0.6));
      S.beam.visible = bk > 0; S.beam.scale.set(1, bk, 1); S.halo.material.opacity = 0.9 * bk;
      shot(S.st, t, [[t0, [8.5, 4.2, 9.5, 0.5, 1.2, 0.5, 36]], [t1, [6.2, 3.2, 7.4, 0.5, 1.4, 0.5, 36]]], E.inOutSine);
      return S.st;
    }
    const S = once('bed-life', () => {
      const st = new Stage({ preset: 'studio', focus: [0, 0, 0], shadowSpan: 8, clouds: false });
      const v = new Voxels(); v.fill(-2, -1, -1, 2, 0, 1, 'stone_dark'); v.fill(-6, -2, -6, 6, -2, 6, 'stone_dark');
      st.add(buildVoxelMesh(v));
      const bed = makeBed('red'); at(bed, 0.5, 1, 0.5); st.add(bed);
      const heart = itemMesh('heart', 'heart', 2.4); st.add(heart);
      const gl = makeGlow('#ff5050', 6, 0.55); st.add(gl);
      const spot = new THREE.SpotLight('#ffe2c0', 120, 30, 0.45, 0.6, 1.5); spot.position.set(2, 12, 6); spot.target.position.set(0.5, 1, 0.5); spot.castShadow = true; st.add(spot); st.add(spot.target);
      return { st, heart, gl };
    });
    const t0 = L('L08').start;
    const beat = 1 + 0.08 * Math.max(0, Math.sin((t - t0) * 7));
    const hk = E.outBack(prog(t, t0 + 0.15, 0.6));
    S.heart.position.set(0.5, 2.85 + Math.sin(t * 1.5) * 0.1, 0.5); S.heart.rotation.y = Math.sin(t * 0.8) * 0.6;
    S.heart.scale.setScalar(1.8 * hk * beat + 0.0001);
    S.gl.position.set(0.5, 2.85, 0.4); S.gl.material.opacity = 0.55 * hk;
    const a0 = -0.5 + (t - t0) * 0.15;
    S.st.look([0.5 + Math.sin(a0) * 8.5, 3.6, 0.5 + Math.cos(a0) * 8.5], [0.5 - Math.cos(a0) * 2.2, 2.35, 0.5 + Math.sin(a0) * 2.2], 34);
    return S.st;
  },
  overlay(g, t, s, st) {
    if (t < L('L07').start - 0.08) {
      O.dateCard(g, t, wordTime('L06', '2011'), 120, 420, '2011.02.22', 'MINECRAFT 更新日', { t1: L('L07').start - 0.1 });
      const tv = wordTime('L06', 'Beta');
      if (t > tv) O.chip(g, 120, 500, 'Beta 1.3 版本', { size: 34, color: '#bff5c9', alpha: env(t, tv, L('L07').start - 0.1, 0.25, 0.25) });
      const tj = wordTime('L06', '加入了床');
      if (t > tj) O.chip(g, 120, 572, '新方块：床', { size: 34, color: O.COL.gold, icon: 'tile:wool_red', alpha: env(t, tj, L('L07').start - 0.1, 0.25, 0.25) });
      const tm = wordTime('L05', '床') - 0.1;
      if (t > tm && t < L('L06').start + 1) { const [x, y] = project(st, 0.5, 1.6, 2.2); O.callout(g, t, tm + 0.2, x, y, '床 = 3 羊毛 + 3 木板', { dx: 140, dy: -150, size: 30, color: O.COL.gold, t1: L('L06').start + 1 }); }
    } else if (t < L('L08').start - 0.08) {
      const tr = wordTime('L07', '重生点');
      if (t > tr) { const [x, y] = project(st, 0.5, 1.7, 0.5); O.callout(g, t, tr, x, y, '重生点', { dx: 170, dy: -170, size: 40, color: O.COL.gold, icon: 'tile:wool_red' }); }
      O.chip(g, 120, 210, '睡觉 → 跳过黑夜', { size: 32, alpha: env(t, L('L07').start + 0.3, L('L08').start - 0.1, 0.3, 0.2) });
    } else {
      O.statement(g, t, L('L08').start + 0.3, s.end, '床 ＝ 命', { x: 470, y: 520, size: 170, family: O.FONT.title, color: '#fff', sub: '床在，人就能复活' });
    }
  },
};

// =================================================================== 3. Rush（2012）
function rushWorld() {
  return once('rush', () => {
    const st = new Stage({ preset: 'day', focus: [0, 0, -2], shadowSpan: 26, cloudY: 30 });
    const v = new Voxels();
    island(v, -9.5, 0, 0.5, 4.4, 90); island(v, 10.5, 0, 0.5, 4.4, 91); island(v, 1.5, 0, -10.5, 4.8, 92);
    tree(v, -12, 1, -3, 93, 4); tree(v, 13, 1, 3, 94, 5); tree(v, -2, 1, -13, 95, 4);
    v.fill(-2, 0, -10, 0, 0, -8, 'gold');
    st.add(buildVoxelMesh(v));
    st.add(decoMesh([...scatterDeco(v, -9.5, 0.5, 4.4, 96, 0.2, (x, z) => Math.abs(x + 10) < 3 && Math.abs(z) < 3), ...scatterDeco(v, 10.5, 0.5, 4.4, 97, 0.2, (x, z) => Math.abs(x - 10) < 3 && Math.abs(z) < 2), ...scatterDeco(v, 1.5, -10.5, 4.2, 98, 0.15, (x, z) => z > -12 && z < -8)]));
    const bedR = makeBed('red'); at(bedR, -9.5, 1, 0.5, 0); st.add(bedR);
    const bedB = makeBed('blue'); at(bedB, 10.5, 1, 0.5, Math.PI); st.add(bedB);
    const bridge = [];
    for (let i = 0; i < 10; i++) { const m = blockMesh('wool_blue', 1); m.position.set(5.5 - i, 0.5, 0.5); st.add(m); bridge.push(m); }
    const runner = makePlayer({ team: 'blue', seed: 21 }); st.add(runner);
    const reds = [makePlayer({ team: 'red', seed: 22 }), makePlayer({ team: 'red', seed: 23 })]; reds.forEach(p => st.add(p));
    const pick = itemMesh('pickaxe', 'pickaxe_iron', 0.55); runner.hold(pick);
    const fx = new Bursts(300); st.add(fx.mesh);
    const tbr = L('L10').end - 0.5;
    fx.add(tbr, [-9.5, 1.5, 0.5], { n: 70, speed: 5, gravity: 15, size: 0.12, colors: ['#c8423b', '#a8302b', '#e9ecec', '#b08a57'], seed: 13 });
    const tdie = wordTime('L10', '全部击败');
    fx.add(tdie + 0.15, [-12, 1.8, 1.6], { n: 30, speed: 2.5, gravity: 2, size: 0.12, colors: ['#e9ecec', '#cfcfcf'], seed: 14, life: 1.0 });
    fx.add(tdie + 0.4, [-11.6, 1.8, -1.4], { n: 30, speed: 2.5, gravity: 2, size: 0.12, colors: ['#e9ecec', '#cfcfcf'], seed: 15, life: 1.0 });
    // 商店岛：四个商人 + 头顶的商品
    const merchants = [0, 1, 2, 3].map(i => { const m = makeMerchant(40 + i, ['#7a5230', '#4f6b3a', '#6a4a7a', '#8a6a3a'][i]); at(m, 0.5 + i * 1.4, 1, -12.2, 0); st.add(m); return m; });
    const goods = [blockMesh('grass', 0.42), itemMesh('sword', 'sword_iron', 0.6), itemMesh('chest', 'chest_iron', 0.6), itemMesh('pickaxe', 'pickaxe_iron', 0.6)];
    goods.forEach(g => st.add(g));
    const coins = popper(st, 'coin', 'coin', -0.5, 1, -8.5, 5, 0.4);
    const shopper = makePlayer({ team: 'red', seed: 24 }); at(shopper, -1.6, 1, -7.6, 2.4); st.add(shopper);
    return { st, bedR, bedB, bridge, runner, reds, fx, merchants, goods, coins, shopper, tbr, tdie };
  });
}
SCENES.rush = {
  year: 2012,
  cuts: cuts('L10', 'L11', 'L12', 'L13'),
  cues() {
    const c = [{ t: wordTime('L09', '2012'), sfx: 'stamp' }, { t: wordTime('L09', 'Xisuma'), sfx: 'pop' }];
    for (let i = 0; i < 10; i++) c.push({ t: L('L10').start + 0.1 + i * 0.15, sfx: 'place' });
    c.push({ t: wordTime('L10', '拆掉'), sfx: 'pop' }, { t: wordTime('L10', '再把'), sfx: 'pop' });
    c.push({ t: L('L10').end - 0.5, sfx: 'break' }, { t: wordTime('L10', '全部击败') + 0.15, sfx: 'kill' });
    c.push({ t: wordTime('L11', '货币'), sfx: 'coin' });
    for (const w of ['方块', '武器', '盔甲', '镐子']) c.push({ t: wordTime('L11', w), sfx: 'pop' });
    c.push({ t: wordTime('L12', '守住'), sfx: 'pop' }, { t: wordTime('L12', '拆掉'), sfx: 'pop' }, { t: wordTime('L12', '骨架') - 0.3, sfx: 'stamp' });
    c.push({ t: wordTime('L13', '源头') - 0.3, sfx: 'stamp' });
    return c;
  },
  frame(t, s) {
    const S = rushWorld(), st = S.st;
    const ph = phase(t, [[s.start, 'est'], [L('L10').start - 0.08, 'fight'], [L('L11').start - 0.08, 'shop'], [L('L12').start - 0.08, 'core'], [L('L13').start - 0.08, 'sky']]);
    const fight = ph === 'fight';
    // 桥：只在战斗镜头里逐块出现
    S.bridge.forEach((m, i) => { const k = E.outBack(prog(t, L('L10').start + 0.1 + i * 0.15, 0.25)); m.visible = fight && k > 0; m.scale.setScalar(Math.max(0.001, k)); });
    S.bedR.group.visible = !(fight && t > S.tbr);
    S.bedR.setCrack(fight ? clamp((t - (S.tbr - 1.2)) / 1.2) : 0);
    // 跑者
    if (fight) {
      const t0 = L('L10').start + 0.1;
      const k1 = walkPath(S.runner, t, t0, t0 + 1.6, [7.5, 0.5], [-4.2, 0.5], 1, 12);
      if (t > t0 + 1.6) { walkPath(S.runner, t, t0 + 1.6, S.tbr - 0.9, [-4.2, 0.5], [-7.7, 0.4], 1, 10); }
      if (t > S.tbr - 0.9) { S.runner.group.rotation.y = -Math.PI / 2; S.runner.pose({ swing: (t * 2.6) % 1 }); }
      S.runner.group.visible = true;
    } else S.runner.group.visible = false;
    S.reds.forEach((p, i) => {
      const td = S.tdie + i * 0.25;
      const gone = fight && t > td + 0.15;
      at(p, -12 + i * 0.4, 1, i ? -1.4 : 1.6, Math.PI / 2);
      p.pose({ look: [0, 0] });
      p.material.emissive.setRGB(fight && t > td && t < td + 0.2 ? 0.7 : 0, 0, 0);
      p.group.visible = !gone && (fight || ph === 'est' || ph === 'core');
    });
    S.fx.update(fight ? t : -1);
    // 商店
    const shop = ph === 'shop';
    S.merchants.forEach((m, i) => { m.group.visible = true; m.pose({ look: [Math.sin(t + i) * 0.2, 0] }); });
    S.goods.forEach((gd, i) => {
      const w = ['方块', '武器', '盔甲', '镐子'][i];
      const k = shop ? E.outBack(prog(t, wordTime('L11', w), 0.45)) : 1;
      gd.position.set(0.5 + i * 1.4, 3.1 + Math.sin(t * 2 + i) * 0.08, -12.2); gd.rotation.y = t * 1.5 + i;
      gd.scale.setScalar(Math.max(0.0001, k * (i === 0 ? 0.42 : 0.6)));
    });
    S.coins.update(t, 1.1, !shop || t > wordTime('L11', '货币'));
    S.shopper.pose({ look: [0.3, 0] });
    // 镜头
    if (ph === 'est') shot(st, t, [[s.start, [-2, 21, 27, 0.5, 0, -2, 40]], [L('L10').start, [6, 15, 22, 0, 0, -2, 40]]], E.inOutSine);
    else if (fight) {
      const rx = S.runner.group.position.x;
      st.look([rx + 2.2, 4.4, 8.6], [rx - 1.8, 1.2, 0.3], 38);
      shake(st, t, S.tbr, 0.25, 0.35);
    } else if (shop) shot(st, t, [[L('L11').start, [-2.5, 4.4, -2.4, 1.0, 1.9, -11.2, 40]], [L('L12').start, [4.2, 4.6, -2.8, 3.0, 2.1, -11.8, 40]]], E.inOutSine);
    else if (ph === 'core') shot(st, t, [[L('L12').start, [0.5, 19, 19, 0.5, 0, -1, 40]], [L('L13').start, [0.5, 21, 15, 0.5, 0, -1, 40]]], E.inOutSine);
    else shot(st, t, [[L('L13').start, [0.5, 21, 15, 0.5, 0, -1, 40]], [s.end, [0.5, 24, 18, 0.5, 18, -20, 44]]], E.inOutCubic);
    return st;
  },
  overlay(g, t, s, st) {
    const S = rushWorld();
    if (t < L('L10').start - 0.08) {
      O.dateCard(g, t, wordTime('L09', '2012'), 120, 420, '2012.12.05', '地图发布', { t1: L('L10').start - 0.1 });
      lowerThird(g, t, wordTime('L09', 'Xisuma'), L('L10').start - 0.1, 'Xisuma', 'YouTube 作者 · 发布 PvP 地图《Rush》', { y: 590, size: 60 });
    } else if (t < L('L11').start - 0.08) {
      const r1 = wordTime('L10', '拆掉'), r2 = wordTime('L10', '再把');
      if (t > r1) O.chip(g, 110, 200, '① 拆掉敌人的床', { size: 40, icon: 'sprite:pickaxe:pickaxe_iron', alpha: prog(t, r1, 0.25) });
      if (t > r2) O.chip(g, 110, 280, '② 击败全部敌人', { size: 40, icon: 'sprite:sword:sword_iron', alpha: prog(t, r2, 0.25) });
    } else if (t < L('L12').start - 0.08) {
      const tc = wordTime('L11', '货币');
      if (t > tc) { const [x, y] = project(st, -0.5, 1.6, -9); O.callout(g, t, tc, x, y, '开局领货币', { dx: -120, dy: -150, size: 34, color: O.COL.gold, icon: 'sprite:coin:coin' }); }
      ['方块', '武器', '盔甲', '镐子'].forEach((w, i) => {
        const tw = wordTime('L11', w);
        if (t < tw) return;
        const [x, y] = project(st, 0.5 + i * 1.4, 3.7, -12.2);
        O.chip(g, x, y - 34, w, { size: 30, align: 'center', alpha: prog(t, tw, 0.2) });
      });
      O.chip(g, 110, 200, '村民交易', { size: 36, color: '#bff5c9', alpha: env(t, L('L11').start + 0.2, L('L12').start - 0.1, 0.3, 0.2) });
    } else if (t < L('L13').start - 0.08) {
      const t1 = wordTime('L12', '守住'), t2 = wordTime('L12', '拆掉');
      if (t > t1) { const [x, y] = project(st, -9.5, 1.6, 0.5); O.callout(g, t, t1, x, y, '守住自己的床', { dx: -120, dy: -150, size: 38, color: '#ff8a7a', icon: 'tile:wool_red' }); }
      if (t > t2) { const [x, y] = project(st, 10.5, 1.6, 0.5); O.callout(g, t, t2, x, y, '拆掉别人的床', { dx: 120, dy: -150, size: 38, color: '#8ab4ff', icon: 'tile:wool_blue' }); }
      O.stamp(g, t, wordTime('L12', '骨架') - 0.3, W / 2, 760, '起床战争的骨架', { size: 56, color: O.COL.gold });
    } else {
      const t0 = L('L13').start;
      const a = env(t, t0, s.end, 0.3, 0.3);
      g.save(); g.globalAlpha = a;
      const x0 = 560, x1 = 1360, y = 520;
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 - 60, y); g.lineTo(x1 + 60, y); g.stroke();
      [[x0, '2011', '床加入游戏'], [x1, '2012', 'Xisuma 的 Rush']].forEach(([x, yr, lab], i) => {
        const k = E.outBack(prog(t, t0 + 0.15 + i * 0.3, 0.4));
        g.fillStyle = i ? O.COL.gold : '#fff'; g.beginPath(); g.arc(x, y, 12 * k, 0, Math.PI * 2); g.fill();
        O.txt(g, yr, x, y - 40, { size: 48, family: O.FONT.pixel, color: i ? O.COL.gold : '#fff', align: 'center', alpha: k });
        O.txt(g, lab, x, y + 66, { size: 36, weight: 700, color: '#fff', align: 'center', alpha: k });
      });
      g.restore();
      O.stamp(g, t, wordTime('L13', '源头') - 0.3, x1, 360, '目前可考的源头', { size: 44, color: O.COL.gold, t1: s.end });
    }
  },
};

// =================================================================== 4. 欧洲：Rush 这个名字留了下来
SCENES.europe = {
  year: 2013,
  cues() { const c = []; for (let i = 0; i < 5; i++) c.push({ t: L('L14').start + 0.3 + i * 0.25, sfx: 'click' }); c.push({ t: wordTime('L15', 'Rush'), sfx: 'stamp' }); return c; },
  frame(t, s) {
    const S = once('europe', () => {
      const st = new Stage({ preset: 'golden', focus: [0, 0, -10], shadowSpan: 30, cloudY: 28 });
      const v = new Voxels();
      const isl = [[0, 0, 0, 4.5], [14, 2, -10, 3.5], [-13, -1, -14, 4], [5, 4, -26, 4], [-4, -3, -38, 5]];
      const deco = [];
      isl.forEach(([x, y, z, r], i) => {
        island(v, x + 0.5, y, z + 0.5, r, 110 + i);
        // 蓝白红三色旗（羊毛方块）
        for (let h = 1; h <= 6; h++) v.set(x - 2, y + h, z - 1, 'dark_planks');
        for (let fx = 0; fx < 3; fx++) for (let fy = 0; fy < 2; fy++) v.set(x - 1 + fx, y + 5 + fy, z - 1, ['wool_blue', 'wool_white', 'wool_red'][fx]);
        tree(v, x + 2, y + 1, z + 1, 120 + i, 4);
        deco.push(...scatterDeco(v, x + 0.5, z + 0.5, r, 130 + i, 0.2));
      });
      st.add(buildVoxelMesh(v)); st.add(decoMesh(deco));
      const bed = makeBed('blue'); at(bed, 1, 1, 1.5, 0.3); st.add(bed);
      return { st };
    });
    const k = E.inOutSine(prog(t, s.start, s.end - s.start));
    S.st.look([lerp(12, 4, k), lerp(9, 11, k), lerp(16, 12, k)], [lerp(0, -4, k), 3, lerp(-8, -20, k)], 40);
    return S.st;
  },
  overlay(g, t, s) {
    const t0 = L('L14').start;
    const a = env(t, s.start + 0.2, s.end, 0.4, 0.4);
    if (a <= 0) return;
    g.save(); g.globalAlpha = a;
    const px = 110, py = 190, pw = 760, rowH = 92;
    O.glass(g, px, py, pw, 90 + 5 * rowH, { r: 22 });
    O.txt(g, '服务器列表', px + 34, py + 58, { size: 34, weight: 900, color: '#fff', shadow: false });
    O.txt(g, '法语区 · 示意', px + pw - 34, py + 58, { size: 24, weight: 500, color: O.COL.mute, align: 'right', shadow: false });
    const rows = [['Rush · 1v1', 'grass_top'], ['Rush · 2v2', 'sandstone_top'], ['Rush · 4v4', 'end_stone'], ['Rush Rétro', 'bricks'], ['Rush Classique', 'snow']];
    const hi = t > wordTime('L15', 'Rush') - 0.1;
    rows.forEach(([name, tile], i) => {
      const k = E.outCubic(prog(t, t0 + 0.3 + i * 0.25, 0.45));
      if (k <= 0) return;
      const y = py + 96 + i * rowH;
      g.save(); g.globalAlpha *= k; g.translate((1 - k) * -60, 0);
      g.fillStyle = 'rgba(255,255,255,0.05)'; O.rrect(g, px + 20, y, pw - 40, rowH - 14, 12); g.fill();
      O.pixelIcon(g, 'tile:' + tile, px + 66, y + (rowH - 14) / 2, 48);
      // 三色旗
      [['#2f55c0', 0], ['#f2f2f2', 1], ['#d23b33', 2]].forEach(([c, j]) => { g.fillStyle = c; g.fillRect(px + 116 + j * 12, y + 22, 12, 34); });
      O.txt(g, name, px + 172, y + 52, { size: 38, weight: 700, color: hi ? O.COL.gold : '#fff', shadow: false });
      for (let b = 0; b < 4; b++) { g.fillStyle = '#3fd28a'; g.fillRect(px + pw - 90 + b * 13, y + 56 - b * 9, 9, 8 + b * 9); }
      g.restore();
    });
    g.restore();
    const tr = wordTime('L15', 'Rush');
    if (t > tr - 0.2) {
      const k = E.outBack(prog(t, tr - 0.2, 0.5));
      g.save(); g.globalAlpha = a * clamp(k); g.translate(1430, 520); g.scale(k, k); g.rotate(-0.04);
      O.txt(g, 'Rush', 0, 0, { size: 240, family: O.FONT.title, align: 'center', gradient: ['#ffffff', '#cfe0ff', '#7fa8ff'], glow: 'rgba(120,160,255,0.55)', glowBlur: 40 });
      g.restore();
      O.txt(g, '法语圈至今仍这样叫它', 1430, 610, { size: 36, weight: 700, color: '#eef2ff', align: 'center', alpha: a * prog(t, tr + 0.2, 0.3) });
    }
  },
};

// =================================================================== 5. 德国（2014）
// 7 张地图在 L17 一开口就依次升起，免得日期卡片下面只有空天
const mapRise = i => L('L17').start + 0.3 + i * 0.28;
function germanyMaps() {
  return once('germany-maps', () => {
    const st = new Stage({ preset: 'day', focus: [0, 0, -4], shadowSpan: 26, cloudY: 30 });
    const tops = [['grass', 'dirt'], ['sandstone', 'sandstone'], ['end_stone', 'end_stone'], ['snow', 'stone'], ['clay', 'clay'], ['bricks', 'stone'], ['obsidian', 'stone_dark']];
    const maps = tops.map(([top, mid], i) => {
      const a = (i - 3) * 0.08;
      const x = (i - 3) * 7.6, z = -6;
      const v = new Voxels(); island(v, 0.5, 0, 0.5, 2.8, 140 + i, { top, mid, depth: 4 });
      if (i % 2 === 0) tree(v, -1, 1, -1, 150 + i, 3);
      const g = new THREE.Group();
      g.add(buildVoxelMesh(v));
      const b = makeBed(['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'cyan'][i]); at(b, 1, 1, 1.0, 0.4); g.add(b.group);
      g.position.set(x, 0, z); g.rotation.y = -a;
      g.userData.y0 = g.position.y;
      st.add(g);
      return g;
    });
    return { st, maps };
  });
}
function germanyRes() {
  return once('germany-res', () => {
    const st = new Stage({ preset: 'day', focus: [0, 0, 0], shadowSpan: 14, cloudY: 30 });
    const v = new Voxels(); island(v, 0.5, 0, 0.5, 5.4, 160); tree(v, -4, 1, -3, 161, 4);
    v.set(-2, 1, 0, 'copper'); v.set(0, 1, 0, 'iron'); v.set(2, 1, 0, 'gold');
    st.add(buildVoxelMesh(v)); st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 5.4, 162, 0.2, (x, z) => Math.abs(z) < 2.5 && Math.abs(x) < 4)));
    const pops = [popper(st, 'ingot', 'ingot_bronze', -1.5, 2, 0.5), popper(st, 'ingot', 'ingot_iron', 0.5, 2, 0.5), popper(st, 'ingot', 'ingot_gold', 2.5, 2, 0.5)];
    const m = makeMerchant(44, '#6a4a2a'); at(m, 4.2, 1, -1.6, -0.6); st.add(m);
    const pl = makePlayer({ team: 'yellow', seed: 45 }); at(pl, 1.2, 1, 2.8, Math.PI + 0.3); st.add(pl);
    return { st, pops, m, pl };
  });
}
function serverGrid() {
  return once('germany-grid', () => {
    const st = new Stage({ preset: 'night', focus: [0, 0, 0], shadowSpan: 28, clouds: false });
    const v = new Voxels();
    const cells = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 6.5, z = (j - 1.5) * -6.5 - 2;
      island(v, x + 0.5, -j * 0.5, z + 0.5, 2.0, 170 + j * 6 + i, { depth: 3 });
      cells.push([x, -j * 0.5, z]);
    }
    st.add(buildVoxelMesh(v));
    const beds = cells.map(([x, y, z], n) => { const b = makeBed(['red', 'blue', 'green', 'yellow'][n % 4]); at(b, x + 0.5, y + 1, z + 0.5, 0.5); st.add(b); return b; });
    const glows = cells.map(([x, y, z]) => { const gl = makeGlow('#7fffa8', 3, 0.0); gl.position.set(x + 0.5, y + 1.5, z + 0.5); st.add(gl); return gl; });
    return { st, cells, beds, glows };
  });
}
SCENES.germany = {
  year: t => (t < L('L21').start - 0.08 ? 2014 : 2015),
  cuts: cuts('L17', 'L18', 'L20', 'L21'),
  cues() {
    const c = [{ t: L('L16').start + 0.2, sfx: 'whoosh' }, { t: L('L16').start + 1.2, sfx: 'boom' }, { t: wordTime('L17', '2014'), sfx: 'stamp' }];
    for (let i = 0; i < 7; i++) c.push({ t: mapRise(i) + 0.35, sfx: 'place' });
    c.push({ t: L('L18').start + 0.1, sfx: 'whoosh' }, { t: L('L19').start + 0.1, sfx: 'pop' });
    for (const w of ['铜', '铁', '金']) c.push({ t: wordTime('L20', w), sfx: 'coin' });
    c.push({ t: wordTime('L20', '村民商店'), sfx: 'pop' }, { t: wordTime('L21', 'BedwarsRel'), sfx: 'stamp' });
    for (let i = 0; i < 8; i++) c.push({ t: wordTime('L21', '任何') + i * 0.15, sfx: 'tick' });
    return c;
  },
  frame(t, s) {
    const ph = phase(t, [[s.start, 'name'], [L('L17').start - 0.08, 'maps'], [L('L18').start - 0.08, 'forum'], [L('L20').start - 0.08, 'res'], [L('L21').start - 0.08, 'grid']]);
    if (ph === 'name') {
      const S = once('germany-name', () => {
        const st = new Stage({ preset: 'dusk', focus: [0, 0, 0], shadowSpan: 20, cloudY: 24 });
        const v = new Voxels(); island(v, 0.5, 0, 0.5, 6, 180);
        st.add(buildVoxelMesh(v)); st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 6, 182, 0.2)));
        const word = voxelText('BedWars', { block: 'gold', size: 0.3, seed: 5 }); word.mesh.position.set(0.5, 5.8, 1); st.add(word.mesh);
        const bed = makeBed('red'); at(bed, 0.5, 1, 1.5, 0); st.add(bed);
        lamp(st, -3, 2.2, 3, '#ffb070', 10, 10);
        const fx = new Bursts(200); st.add(fx.mesh);
        fx.add(L('L16').start + 1.2, [0.5, 5.8, 1], { n: 60, speed: 6, gravity: 6, size: 0.1, colors: ['#ffd24d', '#ffffff', '#ff8a3a'], seed: 21, life: 1.4 });
        return { st, word, fx };
      });
      S.word.update(t, L('L16').start + 0.2, 1.0, 0.7);
      S.fx.update(t);
      shot(S.st, t, [[s.start, [0.5, 3.4, 19, 0.5, 4.8, -1, 38]], [L('L17').start, [3.0, 4.2, 16.5, 0.5, 4.9, -1, 38]]], E.inOutSine);
      return S.st;
    }
    if (ph === 'maps' || ph === 'forum') {
      const S = germanyMaps();
      S.maps.forEach((m, i) => { const k = E.outBack(prog(t, mapRise(i), 0.7)); m.position.y = ph === 'forum' ? m.userData.y0 : lerp(m.userData.y0 - 26, m.userData.y0, k); m.visible = ph === 'forum' || k > 0; });
      if (ph === 'maps') shot(S.st, t, [[L('L17').start, [0, 11, 36, 0, 5.0, -6, 44]], [L('L18').start, [0, 10, 33, 0, 4.8, -6, 44]]], E.inOutSine);
      else orbit(S.st, [0, 1, -4], 30, 10, (t - L('L18').start) * 0.04, 44);
      return S.st;
    }
    if (ph === 'res') {
      const S = germanyRes();
      ['铜', '铁', '金'].forEach((w, i) => S.pops[i].update(t, 1.2 + i * 0.35, t > wordTime('L20', w)));
      S.m.pose({ look: [Math.sin(t) * 0.3, 0] }); S.pl.pose({ look: [0.2, 0.1] });
      orbit(S.st, [0.5, 1.6, 0.4], 9.5, 3.4, 0.35 + (t - L('L20').start) * 0.1, 36);
      return S.st;
    }
    const S = serverGrid();
    const ta = wordTime('L21', '任何');
    S.beds.forEach((b, n) => { const k = E.outBack(prog(t, ta + n * 0.07, 0.4)); scaleIn(b, k); S.glows[n].material.opacity = 0.65 * clamp(k); });
    shot(S.st, t, [[L('L21').start, [2, 22, 30, 1, 0, -2, 40]], [s.end, [-2, 19, 25, 1, 0, -2, 40]]], E.inOutSine);
    return S.st;
  },
  blur(t) { const a = L('L18').start - 0.08, b = L('L20').start - 0.08; return t > a && t < b ? 1 : 0; },
  overlay(g, t, s, st) {
    if (t < L('L17').start - 0.08) {
      O.txt(g, '让这个名字火起来的', 120, 820, { size: 40, weight: 700, color: '#ffe9c9', alpha: prog(t, wordTime('L16', '火起来') - 0.2, 0.3) });
      const tg = wordTime('L16', '是德国');
      if (t > tg - 0.2) {
        O.txt(g, '德国', 116, 960 - 20, { size: 150, family: O.FONT.title, gradient: ['#ffffff', '#ffd24d'], alpha: prog(t, tg - 0.2, 0.3), glow: 'rgba(255,190,60,0.5)' });
        [['#111', 0], ['#dd2b2b', 1], ['#ffce00', 2]].forEach(([c, i]) => { g.fillStyle = c; g.globalAlpha = prog(t, tg, 0.3); g.fillRect(430, 856 + i * 22, 90, 18); g.globalAlpha = 1; });
      }
    } else if (t < L('L18').start - 0.08) {
      topScrim(g, prog(t, L('L17').start - 0.08, 0.3));
      O.dateCard(g, t, wordTime('L17', '2014'), 120, 250, '2014.06.18', 'BEDWARS 上线');
      lowerThird(g, t, wordTime('L17', 'GommeHD'), L('L18').start - 0.1, 'GommeHD.net', '德国服务器 · 正式上线 BedWars', { x: 1000, y: 250, size: 56 });
      const tf = wordTime('L17', '首发');
      if (t > tf) { const k = E.outBack(prog(t, tf, 0.4)); g.save(); g.translate(W / 2, 880); g.scale(k, k); O.chip(g, 0, 0, '首发 7 张地图', { size: 44, align: 'center', color: O.COL.gold }); g.restore(); }
      const S = germanyMaps();
      S.maps.forEach((m, i) => { const ti = tf + i * 0.12; if (t < ti) return; const p = m.position; const [x, y] = project(st, p.x, p.y + 5.4, p.z); O.txt(g, String(i + 1), x, y, { size: 40, family: O.FONT.pixel, color: '#fff', align: 'center', alpha: prog(t, ti, 0.3) }); });
    } else if (t < L('L20').start - 0.08) {
      dim(g, 0.35);
      forumCards(g, t);
    } else if (t < L('L21').start - 0.08) {
      ['铜', '铁', '金'].forEach((w, i) => {
        const tw = wordTime('L20', w);
        if (t < tw) return;
        const [x, y] = project(st, -1.5 + i * 2, 2.2, 0.5);
        O.callout(g, t, tw, x, y, w, { dx: [-90, 0, 90][i], dy: -190 - (i === 1 ? 40 : 0), size: 40, color: ['#e8a070', '#ffffff', '#ffd24d'][i], icon: 'sprite:ingot:' + ['ingot_bronze', 'ingot_iron', 'ingot_gold'][i] });
      });
      const ts = wordTime('L20', '村民商店');
      O.reveal(g, t, ts, 1340, 160, 520, 520, () => shopPanel(g, 1360, 200), { t1: L('L21').start - 0.1 });
    } else {
      const tp = wordTime('L21', 'BedwarsRel');
      O.reveal(g, t, tp - 0.25, 90, 170, 700, 380, () => {
        O.glass(g, 110, 190, 640, 330, { r: 24, accent: O.COL.green });
        O.txt(g, '</>', 150, 300, { size: 84, family: O.FONT.pixel, color: O.COL.green, glow: 'rgba(63,210,138,0.6)' });
        O.txt(g, 'BedwarsRel', 150, 400, { size: 64, weight: 900, color: '#fff', shadow: false });
        O.txt(g, '开源插件 · 2015', 152, 460, { size: 32, weight: 500, color: O.COL.mute, shadow: false });
      });
      const ta = wordTime('L21', '任何');
      O.statement(g, t, ta + 0.3, s.end, '任何服务器都能开一局', { y: 820, size: 60, color: '#d6ffe6' });
    }
  },
};
function forumCards(g, t) {
  const t0 = L('L18').start, t1 = L('L19').start;
  O.reveal(g, t, t0, 300, 130, 1320, 330, () => {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
    O.rrect(g, 330, 150, 1260, 280, 22); g.fillStyle = '#f7f4ec'; g.fill();
    g.restore();
    g.save(); O.rrect(g, 330, 150, 1260, 280, 22); g.clip(); g.fillStyle = '#23262f'; g.fillRect(330, 150, 1260, 62); g.restore();
    O.txt(g, 'GommeHD 论坛', 366, 192, { size: 26, weight: 700, color: '#fff', shadow: false });
    O.txt(g, '玩家提问', 1556, 192, { size: 24, weight: 500, color: '#c9cdd8', align: 'right', shadow: false });
    g.save(); g.imageSmoothingEnabled = false; O.rrect(g, 370, 240, 120, 120, 16); g.fillStyle = '#3c6fd1'; g.fill(); g.restore();
    O.pixelIcon(g, 'tile:wool_blue', 430, 300, 88);
    O.txt(g, 'Habt ihr BedWars erfunden?', 530, 306, { size: 54, weight: 900, color: '#1b1d24', shadow: false });
    O.txt(g, '（你们发明了 BedWars 吗？）', 532, 366, { size: 34, weight: 500, color: '#6b6f7a', shadow: false });
  });
  O.reveal(g, t, t1, 400, 470, 1220, 300, () => {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
    O.rrect(g, 430, 490, 1160, 250, 22); g.fillStyle = '#ffffff'; g.fill();
    g.restore();
    g.fillStyle = '#2bb673'; g.fillRect(430, 512, 8, 206);
    O.txt(g, '回复（大意）', 470, 552, { size: 26, weight: 700, color: '#2bb673', shadow: false, spacing: 2 });
    O.txt(g, '它改编自其他服务器上', 470, 628, { size: 52, weight: 900, color: '#1b1d24', shadow: false });
    O.txt(g, '已有的 Rush 类玩法。', 470, 694, { size: 52, weight: 900, color: '#1b1d24', shadow: false });
  });
}
function shopPanel(g, x, y) {
  O.glass(g, x, y, 480, 450, { r: 24 });
  O.txt(g, '村民商店', x + 32, y + 60, { size: 36, weight: 900, color: '#fff', shadow: false });
  [['sprite:sword:sword_iron', 'ingot_iron', '剑'], ['sprite:chest:chest_iron', 'ingot_iron', '护甲'], ['sprite:pickaxe:pickaxe_iron', 'ingot_gold', '镐'], ['tile:wool_white', 'ingot_bronze', '方块']].forEach(([ic, cost, name], i) => {
    const yy = y + 110 + i * 82;
    g.fillStyle = 'rgba(255,255,255,0.06)'; O.rrect(g, x + 22, yy - 34, 436, 68, 12); g.fill();
    O.pixelIcon(g, ic, x + 62, yy, 48);
    O.txt(g, name, x + 104, yy + 12, { size: 32, weight: 700, color: '#fff', shadow: false });
    O.txt(g, '←', x + 330, yy + 12, { size: 32, weight: 700, color: O.COL.mute, shadow: false });
    O.pixelIcon(g, 'sprite:ingot:' + cost, x + 400, yy, 48);
  });
}

// =================================================================== 6. EggWars（2015）
function eggWorld() {
  return once('egg', () => {
    const st = new Stage({ preset: 'violet', focus: [0, 0, 0], shadowSpan: 14, cloudY: 26 });
    const v = new Voxels(); island(v, 0.5, 0, 0.5, 6, 190, { top: 'end_stone', mid: 'end_stone', bottom: 'obsidian' });
    v.fill(-1, 1, -1, 1, 1, 1, 'obsidian');
    v.set(-3, 1, 3, 'iron'); v.set(0, 1, 4, 'gold'); v.set(3, 1, 3, 'diamond');
    v.fill(6, 0, -2, 8, 0, 0, 'obsidian');
    st.add(buildVoxelMesh(v));
    const bed = makeBed('red'); at(bed, 0.5, 2, 0.5, 0); st.add(bed);
    const egg = dragonEgg(1.5); egg.position.set(0.5, 2, 0.5); st.add(egg);
    const gl = makeGlow('#b45cff', 5, 0); gl.position.set(0.5, 2.8, 0.5); st.add(gl);
    const twinBed = makeBed('red'); at(twinBed, 7, 1, -1, 0); st.add(twinBed);
    const fx = new Bursts(200); st.add(fx.mesh);
    const tm = wordTime('L22', '龙蛋') - 0.3;
    fx.add(tm, [0.5, 2.5, 0.5], { n: 60, speed: 4, gravity: 3, size: 0.09, colors: ['#b45cff', '#ffffff', '#3a2a55'], seed: 31, life: 1.2 });
    const gens = [popper(st, 'ingot', 'ingot_iron', -2.5, 2, 3.5, 4), popper(st, 'ingot', 'ingot_gold', 0.5, 2, 4.5, 4), popper(st, 'gem', 'gem_diamond', 3.5, 2, 3.5, 4)];
    const pl = makePlayer({ team: 'purple', seed: 51 }); at(pl, 4.6, 1, -2.6, -0.5); st.add(pl);
    lamp(st, 4, 2.5, -3, '#c08aff', 10, 10);
    return { st, bed, egg, gl, fx, gens, pl, tm, twinBed };
  });
}
SCENES.eggwars = {
  year: 2015,
  cuts: cuts('L23'),
  cues() { return [{ t: wordTime('L22', '2015'), sfx: 'stamp' }, { t: wordTime('L22', 'CubeCraft'), sfx: 'pop' }, { t: wordTime('L22', '龙蛋') - 0.3, sfx: 'whoosh' }, { t: wordTime('L22', '升级'), sfx: 'rise' }, { t: wordTime('L22', '升级') + 0.6, sfx: 'rise' }, { t: L('L23').start + 0.3, sfx: 'ding' }]; },
  frame(t, s) {
    const S = eggWorld(), st = S.st;
    const two = t >= L('L23').start - 0.08;
    const k = two ? 1 : E.inOutCubic(prog(t, S.tm, 0.8));
    scaleIn(S.bed, 1 - E.inCubic(prog(t, S.tm, 0.4)));
    S.bed.group.visible = !two && k < 0.6;
    S.egg.visible = k > 0.15;
    S.egg.scale.setScalar(1.5 / 16 * E.outBack(prog(t, S.tm + 0.25, 0.6)) + 0.00001);
    S.egg.rotation.y = t * 0.4;
    S.gl.material.opacity = 0.7 * clamp(k);
    S.fx.update(t);
    const lv = 1 + Math.min(2, Math.floor(Math.max(0, t - wordTime('L22', '升级')) / 0.6) + (t > wordTime('L22', '升级') ? 1 : 0));
    S.gens.forEach((p, i) => p.update(t, 1.6 / lv + i * 0.1, t > wordTime('L22', '资源生成器') - 0.5 || two));
    S.twinBed.group.visible = two;
    S.pl.pose({ look: [0.3, 0.1] });
    if (!two) orbit(st, [0.5, 2.2, 1], 11, 3.6, -0.5 + (t - s.start) * 0.07, 36);
    else shot(st, t, [[L('L23').start, [3.8, 5, 13, 3.6, 1.8, -0.2, 36]], [s.end, [3.8, 6, 15.5, 3.6, 1.8, -0.2, 36]]], E.inOutSine);
    return st;
  },
  overlay(g, t, s, st) {
    if (t < L('L23').start - 0.08) {
      O.dateCard(g, t, wordTime('L22', '2015'), 120, 300, '2015.06.20', 'EGGWARS 上线', { t1: L('L23').start - 0.1 });
      lowerThird(g, t, wordTime('L22', 'CubeCraft'), L('L23').start - 0.1, 'CubeCraft', '推出新模式 EggWars', { y: 470, size: 56, color: O.COL.purple });
      const S = eggWorld();
      if (t > S.tm + 0.4) { const [x, y] = project(st, 0.5, 3.4, 0.5); O.callout(g, t, S.tm + 0.4, x, y, '床 → 龙蛋', { dx: 170, dy: -120, size: 38, color: O.COL.purple }); }
      const tu = wordTime('L22', '升级');
      if (t > tu) {
        const lv = 1 + Math.min(2, Math.floor((t - tu) / 0.6) + 1);
        const [x, y] = project(st, 3.5, 2.6, 3.5);
        O.callout(g, t, tu, x, y, `资源生成器 Lv.${Math.min(3, lv)}`, { dx: 130, dy: 60, size: 34, color: O.COL.cyan, icon: 'sprite:gem:gem_diamond' });
      }
    } else {
      O.statement(g, t, L('L23').start + 0.2, s.end, '守床  ＝  守蛋', { y: 230, size: 120, family: O.FONT.title, color: '#fff', sub: '本质上是同一个游戏' });
    }
  },
};

// =================================================================== 7. 国内 Yourcraft（2015–2016）
// 创办人、玩法改良、峰值人数和关服原因来自 B 站 UP 主“国电武术馆馆长”的视频（BV1QfLBznEzy），旁白里都注明了出处。
const YC_FOUNDERS = [[-0.9, 3.2], [1.9, 3.2]];
function ycWorld() {
  return once('yc', () => {
    const st = new Stage({ preset: 'red', focus: [0, 0, 0], shadowSpan: 22, cloudY: 26 });
    const v = new Voxels(); island(v, 0.5, 0, 0.5, 9, 200, { depth: 7 });
    const posts = [[-6, -4], [6, -4], [-6, 5], [6, 5], [0, -7]];
    for (const [x, z] of posts) { for (let h = 1; h <= 3; h++) v.set(x, h, z, 'dark_planks'); v.set(x, 4, z, 'lantern'); }
    tree(v, -7, 1, 0, 201, 5); tree(v, 7, 1, 1, 202, 4);
    st.add(buildVoxelMesh(v)); st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 9, 203, 0.12, (x, z) => Math.abs(x) < 5 && Math.abs(z) < 5)));
    const lamps = posts.map(([x, z]) => lamp(st, x + 0.5, 4.5, z + 0.5, '#ff9a5a', 12, 12));
    const spots = [];
    const R = rng(204);
    for (let i = 0; i < 64; i++) {
      const a = R() * Math.PI * 2, r = 1.5 + Math.sqrt(R()) * 6.2, ry = R() * Math.PI * 2;
      const x = 0.5 + Math.cos(a) * r, z = 0.5 + Math.sin(a) * r;
      if (YC_FOUNDERS.some(([fx, fz]) => Math.hypot(x - fx, z - fz) < 1.3) || Math.hypot(x - 4.5, z - 3.6) < 1.6) continue;
      spots.push([x, 1, z, ry, ['red', 'blue', 'green', 'yellow'][i % 4]]);
    }
    const crowd = makeCrowd(spots, 7); st.add(crowd);
    const word = voxelText('起床战争', { block: 'gold', size: 0.28, seed: 8 }); word.mesh.position.set(0.5, 6.2, 7); st.add(word.mesh);
    const fx = new Bursts(260); st.add(fx.mesh);
    const tu = wordTime('L24c', '可升级');
    fx.add(tu + 0.1, [4.5, 2.4, 3.6], { n: 40, speed: 3.5, gravity: 4, size: 0.08, colors: ['#5fe8de', '#2fd36a', '#ffffff'], seed: 43, life: 1.1 });
    fx.add(wordTime('L25', '起床战争') + 0.3, [0.5, 6.2, 7], { n: 70, speed: 6, gravity: 5, size: 0.1, colors: ['#ffd24d', '#ff7a3a', '#ffffff'], seed: 41, life: 1.5 });
    const bed = makeBed('red'); at(bed, 0.5, 1, 0.5, 0); st.add(bed);
    // 两位创办人：樱花（粉）和起床（蓝）
    const sakura = makePlayer({ skin: { shirt: '#f28dbb', hair: '#2a1d16', seed: 61 } }); at(sakura, YC_FOUNDERS[0][0], 1, YC_FOUNDERS[0][1], 0.25); st.add(sakura);
    const qc = makePlayer({ skin: { shirt: '#4c9dff', hair: '#1c1a1a', seed: 62 } }); at(qc, YC_FOUNDERS[1][0], 1, YC_FOUNDERS[1][1], -0.25); st.add(qc);
    // 资源池：铁、金按时间产出，用钻石升级后多出绿宝石
    const pads = [blockMesh('stone_dark'), blockMesh('stone_dark')];
    pads[0].position.set(4, 1.5, 3.6); pads[1].position.set(5, 1.5, 3.6); st.add(...pads);
    const pool = [popper(st, 'ingot', 'ingot_iron', 4, 2, 3.6, 3), popper(st, 'ingot', 'ingot_gold', 5, 2, 3.6, 2), popper(st, 'gem', 'gem_emerald', 4.5, 2.3, 3.6, 2, 0.5)];
    const glowUp = makeGlow('#2fd36a', 3.4, 0); glowUp.position.set(4.5, 2.6, 3.6); st.add(glowUp);
    // 道具：回城卷轴、击退棒，悬在两位创办人头顶之间
    const items = [itemMesh('scroll', 'scroll', 1), itemMesh('stick', 'stick_kb', 1)];
    const halos = items.map(() => makeGlow('#ffe9a8', 2.2, 0));
    items.forEach((m, i) => { m.position.set(-0.15 + i * 1.4, 3.6, 3.4); halos[i].position.set(-0.15 + i * 1.4, 3.6, 3.2); st.add(halos[i], m); });
    return { st, lamps, crowd, word, fx, bed, n: spots.length, sakura, qc, pads, pool, glowUp, items, halos, tu };
  });
}
SCENES.china_yc = {
  year: t => (t < L('L27').start - 0.08 ? 2015 : 2016),
  cuts: cuts('L24a', 'L24c', 'L25', 'L26', 'L27'),
  cues() {
    const tc = wordTime('L27b', '关服');
    return [
      { t: wordTime('L24', '2015'), sfx: 'stamp' }, { t: wordTime('L24', 'Yourcraft'), sfx: 'pop' },
      { t: L('L24a').start + 0.1, sfx: 'whoosh' }, { t: wordTime('L24b', '樱花'), sfx: 'pop' }, { t: wordTime('L24b', '起床'), sfx: 'pop' },
      { t: L('L24c').start + 0.1, sfx: 'whoosh' }, { t: wordTime('L24c', '经济系统'), sfx: 'coin' }, { t: wordTime('L24c', '可升级'), sfx: 'rise' },
      { t: wordTime('L24d', '回城卷轴'), sfx: 'pop' }, { t: wordTime('L24d', '击退棒'), sfx: 'pop' },
      { t: L('L25').start + 0.1, sfx: 'whoosh' }, { t: wordTime('L25', '起床战争') + 0.3, sfx: 'boom' }, { t: wordTime('L25a', '网名'), sfx: 'ding' },
      { t: L('L26').start + 0.2, sfx: 'rise' }, { t: wordTime('L26', '突破一万'), sfx: 'pop' }, { t: wordTime('L26', '一万三千'), sfx: 'ding' },
      { t: wordTime('L27', '有玩家回忆'), sfx: 'pop' }, { t: wordTime('L27a', '视频里'), sfx: 'pop' },
      { t: L('L27b').start + 0.05, sfx: 'glitch' }, { t: tc, sfx: 'off' }, { t: tc + 0.15, sfx: 'stamp' },
    ];
  },
  frame(t, s) {
    const S = ycWorld(), st = S.st;
    const ph = phase(t, [[s.start, 'intro'], [L('L24a').start - 0.08, 'founders'], [L('L24c').start - 0.08, 'build'], [L('L25').start - 0.08, 'name'], [L('L26').start - 0.08, 'crowd'], [L('L27').start - 0.08, 'down']]);
    S.word.mesh.visible = ph === 'name';
    if (ph === 'name') S.word.update(t, L('L25').start + 0.05, 0.9, 0.9);
    S.fx.update(ph === 'name' || ph === 'build' ? t : -1);
    // 创办人：点到名字时挥手
    const ts = wordTime('L24b', '樱花'), tq = wordTime('L24b', '起床');
    const wave = (t0) => (t > t0 && t < t0 + 1.6 ? t * 7 : 0);
    S.sakura.pose({ look: [0.15, 0.05], wave: ph === 'founders' ? wave(ts) : 0, cheer: ph === 'crowd' ? 0.6 : 0 });
    S.qc.pose({ look: [-0.15, 0.05], wave: ph === 'founders' ? wave(tq) : 0, cheer: ph === 'crowd' ? 0.6 : 0 });
    // 资源池与道具只在“改良”这一段出现
    const build = ph === 'build';
    S.pads.forEach(p => { p.visible = build; });
    S.pool[0].update(t, 1.2, build); S.pool[1].update(t, 1.8, build); S.pool[2].update(t, 1.5, build && t > S.tu + 0.2);
    S.glowUp.material.opacity = build ? 0.7 * env(t, S.tu, L('L25').start, 0.3, 0.4) : 0;
    const ti = [wordTime('L24d', '回城卷轴'), wordTime('L24d', '击退棒')];
    S.items.forEach((m, i) => {
      const k = build ? E.outBack(prog(t, ti[i] - 0.1, 0.45)) : 0;
      m.visible = k > 0.002; m.scale.setScalar(k + 0.0001);
      m.position.y = 3.6 + Math.sin(t * 2.2 + i) * 0.1; m.rotation.y = Math.sin(t * 1.4 + i * 1.3) * 0.45;
      S.halos[i].material.opacity = 0.55 * clamp(k);
    });
    // 人群：同时在线时涌进来，关服时一个个消失
    const tc = wordTime('L27b', '关服');
    const on = ph === 'crowd' ? i => E.outBack(prog(t, L('L26').start + 0.2 + (i / S.n) * 2.6, 0.35))
      : ph === 'down' ? i => 1 - E.inCubic(prog(t, L('L27').start + 0.3 + hash(i) * (tc - L('L27').start - 0.3), 0.3)) : () => 0;
    S.crowd.update(t, on);
    S.crowd.group.visible = ph === 'crowd' || ph === 'down';
    const flick = ph === 'down' && t > L('L27b').start - 0.08 ? (t < tc ? (hash(Math.floor(t * 14)) > 0.35 ? 1 : 0.2) : 0) : 1;
    S.lamps.forEach(l => { l.intensity = 12 * flick; });
    if (ph === 'down') st.setPreset(mixPreset('red', 'night', prog(t, tc, 0.8)));
    else if (st.preset !== 'red') st.setPreset('red');
    if (ph === 'intro') shot(st, t, [[s.start, [16, 9, 16, 0.5, 1.5, 0.5, 38]], [L('L24a').start, [11, 6.5, 13, 0.5, 2, 0.5, 38]]], E.inOutSine);
    else if (ph === 'founders') shot(st, t, [[L('L24a').start, [3.6, 3.5, 13.5, 0.5, 2.0, 2.6, 34]], [L('L24c').start, [2.0, 3.0, 10.8, 0.5, 2.0, 2.8, 34]]], E.inOutSine);
    else if (ph === 'build') shot(st, t, [[L('L24c').start, [1.6, 5.0, 15.0, 1.4, 2.4, 2.8, 38]], [L('L25').start, [1.0, 4.4, 13.6, 1.2, 2.4, 2.8, 38]]], E.inOutSine);
    else if (ph === 'name') shot(st, t, [[L('L25').start, [0.5, 6.0, 25, 0.5, 5.8, 5, 40]], [L('L26').start, [0.5, 6.5, 22, 0.5, 6.0, 5, 40]]], E.inOutSine);
    else orbit(st, [0.5, 1, 0.5], 19 - prog(t, L('L26').start, 8) * 3, 10, 0.6 + (t - L('L26').start) * 0.06, 40);
    return st;
  },
  overlay(g, t, s, st) {
    const src = (t0, t1) => O.chip(g, W - 110, 150, '据 B 站 UP 主「国电武术馆馆长」视频', { size: 26, align: 'right', color: '#ffd9b8', alpha: env(t, t0, t1, 0.3, 0.3) });
    if (t < L('L24a').start - 0.08) {
      lowerThird(g, t, wordTime('L24', 'Yourcraft'), L('L24a').start - 0.1, 'Yourcraft（YC）', '国内小游戏服务器', { y: 470, size: 60, color: '#ff7a4a' });
      O.dateCard(g, t, wordTime('L24', '2015'), 120, 300, '2015 前后', '据国内玩家考证', { t1: L('L24a').start - 0.1, accent: '#ffb27a' });
    } else if (t < L('L24c').start - 0.08) {
      src(L('L24a').start + 0.2, L('L24c').start - 0.1);
      const S = ycWorld();
      [[S.sakura, '樱花', '初中生', '#f28dbb', wordTime('L24b', '樱花'), -1], [S.qc, '起床', '在澳洲留学', '#7db8ff', wordTime('L24b', '起床'), 1]].forEach(([p, name, sub, col, t0, side]) => {
        if (t < t0 - 0.1) return;
        const pos = p.group.position;
        const [x, y] = project(st, pos.x, pos.y + 2.2, pos.z);
        O.callout(g, t, t0 - 0.1, x, y, `${name} · ${sub}`, { dx: 170 * side, dy: -60, size: 36, color: col });
      });
    } else if (t < L('L25').start - 0.08) {
      src(L('L24c').start + 0.2, L('L25').start - 0.1);
      const items = [
        ['参考：德国 BedWars', 'tile:wool_red', wordTime('L24c', 'BedWars')],
        ['经济系统（借鉴 MOBA）', 'sprite:coin:coin', wordTime('L24c', '经济系统')],
        ['资源池可用钻石升级', 'sprite:gem:gem_diamond', wordTime('L24c', '可升级')],
        ['回城卷轴', 'sprite:scroll:scroll', wordTime('L24d', '回城卷轴')],
        ['击退棒', 'sprite:stick:stick_kb', wordTime('L24d', '击退棒')],
      ];
      O.reveal(g, t, L('L24c').start + 0.1, 90, 170, 600, 470, () => {
        O.glass(g, 110, 190, 540, 430, { r: 22, accent: '#ff7a4a' });
        O.txt(g, 'YC 的改良', 146, 252, { size: 40, weight: 900, color: '#fff', shadow: false });
        items.forEach(([label, icon, t0], i) => {
          const a = prog(t, t0 - 0.15, 0.3);
          if (a <= 0) return;
          const yy = 318 + i * 62;
          O.pixelIcon(g, icon, 166, yy - 12, 40, a);
          O.txt(g, label, 204, yy, { size: 32, weight: 700, color: '#fff', shadow: false, alpha: a });
        });
      }, { t1: L('L25').start - 0.05 });
    } else if (t < L('L26').start - 0.08) {
      const t0 = L('L25').start;
      O.chip(g, W / 2, 190, 'Bed Wars  →  中文名', { size: 36, align: 'center', alpha: env(t, t0 + 0.1, L('L25a').start - 0.1, 0.3, 0.2) });
      const tn = L('L25a').start;
      if (t > tn) {
        const k = E.outBack(prog(t, tn + 0.1, 0.45));
        g.save(); g.translate(W / 2, 190); g.scale(k, k);
        O.chip(g, 0, 0, '创始人网名“起床”  →  起床战争（据说）', { size: 36, align: 'center', color: '#ffd24d', icon: 'tile:wool_red' });
        g.restore();
      }
    } else if (t < L('L27').start - 0.08) {
      src(L('L26').start + 0.2, L('L27').start - 0.1);
      topScrim(g, env(t, L('L26').start, L('L27').start, 0.4, 0.3), 620);
      const t1 = wordTime('L26', '突破一万'), t2 = wordTime('L26', '一万三千');
      O.statement(g, t, t1 - 0.3, t2 - 0.25, '上线一个月 · 同时在线破万', { y: 270, size: 80, color: '#fff' });
      O.statement(g, t, t2 - 0.2, L('L27').start - 0.1, '最高峰 13,000 人同时在线', { y: 270, size: 88, color: '#fff', gradient: ['#ffffff', '#ffd24d'], sub: '当时国内同时在线最多的服务器' });
    } else {
      const tc = wordTime('L27b', '关服');
      topScrim(g, prog(t, L('L27').start - 0.08, 0.4), 560);
      if (t > L('L27b').start - 0.08 && t < tc) glitch(g, t);
      const cards = [
        ['说法一', '持续遭到攻击', '玩家回忆 · B 站专栏', wordTime('L27', '有玩家回忆') - 0.2, 150],
        ['说法二', '备案问题被举报', 'UP 主视频 · 当时服主未成年', wordTime('L27a', '视频里') - 0.2, 1010],
      ];
      for (const [k, head, sub, t0, x] of cards) {
        O.reveal(g, t, t0, x - 20, 150, 800, 230, () => {
          O.glass(g, x, 170, 760, 190, { r: 20, accent: '#ff8a7a' });
          O.txt(g, k, x + 36, 222, { size: 28, weight: 700, color: '#ffb8b0', shadow: false, spacing: 4 });
          O.txt(g, head, x + 36, 286, { size: 52, weight: 900, color: '#fff', shadow: false });
          O.txt(g, sub, x + 38, 334, { size: 26, weight: 500, color: O.COL.mute, shadow: false });
        }, { t1: L('L27b').start + 0.2 });
      }
      O.stamp(g, t, tc + 0.15, W / 2, 330, '2016.09 · 关服', { size: 64, color: '#d0d0d0', rot: -0.05 });
    }
  },
};
// 横向切片错位（故障感）
function glitch(g, t) {
  const f = Math.floor(t * 20);
  if (hash(f) < 0.45) return;
  const cv = g.canvas;
  for (let i = 0; i < 6; i++) {
    const y = Math.floor(hash(f * 7 + i) * H), h = 10 + Math.floor(hash(f * 13 + i) * 60), dx = (hash(f * 3 + i) - 0.5) * 80;
    g.drawImage(cv, 0, y, W, h, dx, y, W, h);
  }
  g.fillStyle = 'rgba(255,40,40,0.12)'; g.fillRect(0, 0, W, H);
}

// =================================================================== 8. Hypixel（2017）
function hypLobby() {
  return once('hyp-lobby', () => {
    const st = new Stage({ preset: 'golden', focus: [0, 0, 0], shadowSpan: 24, cloudY: 30 });
    const v = new Voxels(); island(v, 0.5, 0, 0.5, 11, 210, { depth: 8 });
    v.fill(-3, 1, -3, 4, 1, 4, 'sandstone');
    tree(v, -8, 1, -6, 211, 5); tree(v, 8, 1, -7, 212, 5);
    st.add(buildVoxelMesh(v)); st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 11, 215, 0.1, (x, z) => Math.hypot(x, z) < 6)));
    const word = voxelText('Hypixel', { block: 'gold', size: 0.3, seed: 12 }); word.mesh.position.set(0.5, 7.2, 0.5); st.add(word.mesh);
    const spots = [], R = rng(216);
    for (let i = 0; i < 90; i++) { const a = R() * Math.PI * 2, r = 5 + Math.sqrt(R()) * 5.4; spots.push([0.5 + Math.cos(a) * r, 1, 0.5 + Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)), ['red', 'blue', 'green', 'yellow'][i % 4]]); }
    const crowd = makeCrowd(spots, 11); st.add(crowd);
    const fx = new Bursts(200); st.add(fx.mesh);
    fx.add(wordTime('L28', 'Hypixel') + 0.2, [0.5, 7.2, 0.5], { n: 70, speed: 6, gravity: 5, size: 0.1, colors: ['#ffd24d', '#ffffff', '#ff8a3a'], seed: 51, life: 1.5 });
    return { st, word, crowd, fx };
  });
}
function hypGallery() {
  return once('hyp-gallery', () => {
    const st = new Stage({ preset: 'studio', focus: [0, 0, 0], shadowSpan: 12, clouds: false });
    const v = new Voxels(); v.fill(-9, -1, -5, 9, -1, 5, 'stone_dark');
    for (const x of [-4, 0, 4]) v.fill(x - 1, 0, -1, x + 1, 0, 1, 'dark_planks');
    st.add(buildVoxelMesh(v));
    const ped = new THREE.Group(); const pv = new Voxels(); pv.fill(-1, 0, -1, 1, 1, 1, 'gold'); ped.add(buildVoxelMesh(pv)); st.add(ped);
    const bed = makeBed('red'); at(bed, 0.5, 0, 0.5, 0.3); ped.add(bed.group);
    const q1 = voxelText('?', { block: 'wool_white', size: 0.17, seed: 3 }); q1.mesh.position.set(-3.5, 2.2, 0.5); st.add(q1.mesh);
    const q2 = voxelText('?', { block: 'wool_white', size: 0.17, seed: 4 }); q2.mesh.position.set(4.5, 2.2, 0.5); st.add(q2.mesh);
    const glow = makeGlow('#ffd24d', 7, 0); st.add(glow);
    const spots = [[-3.5, 0x9fb4ff], [0.5, 0xffe2b0], [4.5, 0x9fb4ff]].map(([x, c]) => { const s = new THREE.SpotLight(c, 90, 22, 0.42, 0.6, 1.4); s.position.set(x, 10, 4); s.target.position.set(x, 1, 0.5); st.add(s); st.add(s.target); return s; });
    spots[1].castShadow = true;
    const fx = new Bursts(300); st.add(fx.mesh);
    const tc = wordTime('L30', '正式上线');
    for (let i = 0; i < 3; i++) fx.add(tc + i * 0.18, [0.5 + (i - 1) * 1.5, 3, 0.5], { n: 60, speed: 5, gravity: 4, size: 0.09, colors: ['#ffd24d', '#ff5f52', '#4b8df8', '#3fd28a', '#ffffff'], seed: 60 + i, life: 1.8 });
    return { st, ped, q1, q2, glow, fx, tc };
  });
}
function hypMap() {
  return once('hyp-map', () => {
    const st = new Stage({ preset: 'day', focus: [0, 0, 0], shadowSpan: 34, cloudY: 34 });
    const v = new Voxels(), D = 17;
    island(v, 0.5, 0, 0.5, 4.6, 230, { depth: 6 }); v.set(-1, 1, 0, 'emerald'); v.set(2, 1, 1, 'emerald');
    const dia = [[9, 9], [-9, 9], [-9, -9], [9, -9]];
    dia.forEach(([x, z], i) => { island(v, x + 0.5, 0, z + 0.5, 2.2, 231 + i); v.set(x, 1, z, 'diamond'); });
    const teams = [['red', D, 0], ['blue', 0, D], ['green', -D, 0], ['yellow', 0, -D]];
    teams.forEach(([tm, x, z], i) => { island(v, x + 0.5, 0, z + 0.5, 3.9, 240 + i); v.set(x + Math.sign(x || 0) * 2, 1, z + Math.sign(z || 0) * 2, 'iron'); tree(v, x - (z ? 2 : 0) + (x ? 0 : 0), 1, z + (x ? 2 : 0), 250 + i, 4); });
    st.add(buildVoxelMesh(v));
    const beds = teams.map(([tm, x, z]) => { const b = makeBed(tm); at(b, x + 0.5, 1, z + 0.5, Math.atan2(x, z) + Math.PI / 2); st.add(b); return b; });
    const forge = teams.map(([tm, x, z], i) => [popper(st, 'ingot', 'ingot_iron', x + Math.sign(x || 0) * 2 + 0.5, 2, z + Math.sign(z || 0) * 2 + 0.5, 3, 0.55), popper(st, 'ingot', 'ingot_gold', x + Math.sign(x || 0) * 2 + 0.5, 2.2, z + Math.sign(z || 0) * 2 + 0.5, 2, 0.55)]);
    const dpop = dia.map(([x, z]) => popper(st, 'gem', 'gem_diamond', x + 0.5, 2, z + 0.5, 2, 0.7));
    const epop = [popper(st, 'gem', 'gem_emerald', -0.5, 2, 0.5, 2, 0.7), popper(st, 'gem', 'gem_emerald', 2.5, 2, 1.5, 2, 0.7)];
    dia.forEach(([x, z]) => { const gl = makeGlow('#5fe8de', 3, 0.55); gl.position.set(x + 0.5, 1.8, z + 0.5); st.add(gl); });
    [[-0.5, 0.5], [2.5, 1.5]].forEach(([x, z]) => { const gl = makeGlow('#3fd28a', 3, 0.6); gl.position.set(x, 1.8, z); st.add(gl); });
    const players = teams.map(([tm, x, z], i) => { const p = makePlayer({ team: tm, seed: 70 + i }); at(p, x * 0.8 + 0.5, 1, z * 0.8 + 0.5, Math.atan2(-x, -z)); st.add(p); return p; });
    return { st, beds, forge, dpop, epop, players, D };
  });
}
function hypModes() {
  return once('hyp-modes', () => {
    const st = new Stage({ preset: 'studio', focus: [9, 0, 0], shadowSpan: 24, clouds: false });
    const v = new Voxels();
    const xs = [0, 7, 14, 21];
    xs.forEach(x => v.fill(x - 2, 0, -2, x + 2, 0, 2, 'stone_dark'));
    st.add(buildVoxelMesh(v));
    const cols = ['red', 'blue', 'green', 'yellow'];
    const spots = [];
    spots.push([0.5, 1, 0.5, 0, 'red']);
    spots.push([6.9, 1, 0.5, 0, 'red'], [8.1, 1, 0.5, 0, 'red']);
    [14, 21].forEach((cx, k) => {
      const per = k ? 4 : 3;
      cols.forEach((c, ti) => { for (let j = 0; j < per; j++) spots.push([cx + 0.5 + (ti % 2 ? 1 : -1) * (0.6 + (j % 2) * 0.9) * 0.9, 1, 0.5 + (ti < 2 ? -1 : 1) * (0.5 + Math.floor(j / 2) * 0.9), (ti % 2 ? -1 : 1) * 0.4, c]); });
    });
    const crowd = makeCrowd(spots, 13); st.add(crowd);
    const lights = xs.map(x => { const s = new THREE.SpotLight('#ffe8c8', 70, 20, 0.5, 0.6, 1.4); s.position.set(x + 0.5, 9, 4); s.target.position.set(x + 0.5, 1, 0.5); st.add(s); st.add(s.target); return s; });
    return { st, crowd, xs, n: spots.length, spots };
  });
}
SCENES.hypixel = {
  year: 2017,
  cuts: cuts('L29', 'L31', 'L34'),
  cues() {
    const c = [{ t: L('L28').start + 0.2, sfx: 'whoosh' }, { t: wordTime('L28', 'Hypixel') + 0.2, sfx: 'boom' }, { t: wordTime('L29', '2017'), sfx: 'stamp' }, { t: wordTime('L30', '6月'), sfx: 'stamp' }, { t: wordTime('L30', '正式上线'), sfx: 'confetti' }, { t: wordTime('L30', '第一个'), sfx: 'stamp' }];
    c.push({ t: wordTime('L31', '标准答案'), sfx: 'stamp' });
    for (const w of ['铁和金', '钻石', '绿宝石']) c.push({ t: wordTime('L32', w), sfx: 'pop' });
    c.push({ t: wordTime('L33', '团队升级'), sfx: 'ding' }, { t: wordTime('L33', '强力装备'), sfx: 'ding' });
    for (const w of ['单挑', '双人', '3v3v3v3', '4v4v4v4']) c.push({ t: wordTime('L34', w), sfx: 'click' });
    return c;
  },
  frame(t, s) {
    const ph = phase(t, [[s.start, 'lobby'], [L('L29').start - 0.08, 'gallery'], [L('L31').start - 0.08, 'map'], [L('L34').start - 0.08, 'modes']]);
    if (ph === 'lobby') {
      const S = hypLobby();
      S.word.update(t, wordTime('L28', 'Hypixel') - 0.9, 1.0, 0.8);
      S.crowd.update(t, () => 1, 0.08);
      S.fx.update(t);
      shot(S.st, t, [[s.start, [2, 3.4, 23, 0.5, 5.4, 0, 40]], [L('L29').start, [12, 12, 22, 0.5, 5.0, 0, 40]]], E.inOutCubic);
      return S.st;
    }
    if (ph === 'gallery') {
      const S = hypGallery();
      const up = E.outBack(prog(t, S.tc - 0.3, 0.8));
      S.ped.position.set(0, up * 1.4, 0);
      S.glow.position.set(0.5, 2.6 + up * 1.4, 0.5); S.glow.material.opacity = 0.75 * clamp(up);
      S.q1.update(t, L('L29').start + 0.2, 0.7, 0.3); S.q2.update(t, L('L29').start + 0.4, 0.7, 0.3);
      S.fx.update(t);
      shot(S.st, t, [[L('L29').start, [0.5, 4.2, 14.5, 0.5, 2.2, 0.5, 36]], [S.tc - 0.4, [0.5, 3.6, 11.5, 0.5, 2.4, 0.5, 36]], [L('L31').start, [2.5, 4.6, 10.5, 0.5, 3.4, 0.5, 36]]], E.inOutSine);
      return S.st;
    }
    if (ph === 'map') {
      const S = hypMap();
      S.forge.forEach(([a, b], i) => { a.update(t, 1.0, t > wordTime('L32', '铁和金') - 0.3); b.update(t, 2.0, t > wordTime('L32', '铁和金') - 0.3); });
      S.dpop.forEach(p => p.update(t, 1.8, t > wordTime('L32', '钻石') - 0.3));
      S.epop.forEach(p => p.update(t, 2.4, t > wordTime('L32', '绿宝石') - 0.3));
      S.players.forEach((p, i) => p.pose({ walk: t * 3 + i, walkAmt: 0.2, look: [Math.sin(t + i) * 0.3, 0] }));
      orbit(S.st, [0.5, 0, 0.5], 41, 30, 0.75 + (t - L('L31').start) * 0.035, 40);
      return S.st;
    }
    const S = hypModes();
    const words = ['单挑', '双人', '3v3v3v3', '4v4v4v4'];
    S.crowd.update(t, i => { const sp = S.spots[i]; const k = sp[0] < 3 ? 0 : sp[0] < 10 ? 1 : sp[0] < 17 ? 2 : 3; return E.outBack(prog(t, wordTime('L34', words[k]) - 0.2, 0.4)); }, 0.04);
    const cx = track(t, [[L('L34').start, 0.5], [wordTime('L34', '双人'), 4], [wordTime('L34', '3v3v3v3'), 11], [wordTime('L34', '4v4v4v4'), 17], [s.end, 19]], E.inOutSine);
    S.st.look([cx - 2, 7.5, 15], [cx + 1.5, 1.2, 0.5], 40);
    return S.st;
  },
  overlay(g, t, s, st) {
    if (t < L('L29').start - 0.08) {
      const tw = wordTime('L28', '推向');
      O.statement(g, t, tw, L('L29').start - 0.1, '推向全世界', { y: 860, size: 64, color: '#fff' });
    } else if (t < L('L31').start - 0.08) {
      O.chip(g, 110, 165, '原型大厅 · Prototype Lobby', { size: 34, color: '#cfe0ff', alpha: env(t, L('L29').start + 0.2, L('L31').start - 0.1, 0.3, 0.2) });
      const S = hypGallery();
      const t1 = wordTime('L29', '2017');
      O.dateCard(g, t, t1, 120, 365, '2017.01.19', '进入原型大厅', { t1: L('L30').start });
      const t2 = wordTime('L30', '6月');
      O.dateCard(g, t, t2, 120, 365, '2017.06.29', '正式上线', { accent: O.COL.green, t1: L('L31').start - 0.1 });
      O.stamp(g, t, wordTime('L30', '第一个'), 1500, 300, '第一个转正的原型游戏', { size: 40, color: O.COL.gold, t1: L('L31').start - 0.1 });
      const tb = wordTime('L29', 'Bed Wars');
      if (t > tb) { const [x, y] = project(st, 0.5, 1.6 + (t > S.tc ? 1.4 : 0), 0.5); O.callout(g, t, tb, x, y, 'Bed Wars', { dx: 160, dy: -150, size: 36, color: O.COL.gold, icon: 'tile:wool_red', t1: L('L31').start - 0.1 }); }
    } else if (t < L('L34').start - 0.08) {
      const S = hypMap();
      O.stamp(g, t, wordTime('L31', '标准答案'), 1580, 200, '标准答案', { size: 52, color: O.COL.green, t1: L('L34').start - 0.1 });
      const marks = [['铁和金', '岛上锻炉：铁 · 金', [S.D + 2.5, 2.2, 0.5], 'sprite:ingot:ingot_iron', '#ffffff', 120, -120], ['钻石', '外岛：钻石', [9.5, 2.2, 9.5], 'sprite:gem:gem_diamond', O.COL.cyan, 150, 90], ['绿宝石', '中岛：绿宝石', [0.5, 2.2, 0.5], 'sprite:gem:gem_emerald', O.COL.green, -150, -170]];
      marks.forEach(([w, str, p, ic, col, dx, dy]) => { const tw = wordTime('L32', w); if (t < tw) return; const [x, y] = project(st, ...p); O.callout(g, t, tw, x, y, str, { dx, dy, size: 32, color: col, icon: ic, t1: L('L33').start + 0.1 }); });
      const tu = wordTime('L33', '钻石'), te = wordTime('L33', '绿宝石');
      O.reveal(g, t, tu, 1240, 300, 640, 220, () => {
        O.glass(g, 1260, 320, 600, 180, { r: 22, accent: O.COL.cyan });
        O.pixelIcon(g, 'sprite:gem:gem_diamond', 1320, 380, 56);
        O.txt(g, '钻石 → 团队升级', 1370, 394, { size: 40, weight: 900, color: '#fff', shadow: false });
        ['sprite:sword:sword_iron', 'sprite:chest:chest_iron', 'sprite:pickaxe:pickaxe_iron'].forEach((ic, i) => O.pixelIcon(g, ic, 1390 + i * 80, 452, 48));
      });
      O.reveal(g, t, te, 1240, 520, 640, 220, () => {
        O.glass(g, 1260, 540, 600, 180, { r: 22, accent: O.COL.green });
        O.pixelIcon(g, 'sprite:gem:gem_emerald', 1320, 600, 56);
        O.txt(g, '绿宝石 → 强力装备', 1370, 614, { size: 40, weight: 900, color: '#fff', shadow: false });
        ['sprite:sword:sword_diamond', 'sprite:pickaxe:pickaxe_diamond'].forEach((ic, i) => O.pixelIcon(g, ic, 1390 + i * 80, 672, 48));
      });
    } else {
      const S = hypModes();
      ['单挑', '双人', '3v3v3v3', '4v4v4v4'].forEach((w, i) => {
        const tw = wordTime('L34', w);
        if (t < tw - 0.1) return;
        const [x, y] = project(st, S.xs[i] + 0.5, 3.6, 0.5);
        const k = E.outBack(prog(t, tw - 0.1, 0.4));
        g.save(); g.translate(x, y); g.scale(k, k); O.chip(g, 0, 0, w, { size: 40, align: 'center', color: O.COL.gold }); g.restore();
      });
    }
  },
};

// =================================================================== 9. 中国版（2016–2020）
function cnWorld() {
  return once('cn', () => {
    const st = new Stage({ preset: 'golden', focus: [0, 0, -12], shadowSpan: 40, cloudY: 26 });
    const v = new Voxels();
    const big = [[0, 0, 0, 6], [16, 3, -16, 4], [-18, -2, -22, 5], [6, 6, -40, 5]];
    const deco = [];
    big.forEach(([x, y, z, r], i) => { island(v, x + 0.5, y, z + 0.5, r, 260 + i); tree(v, x + 2, y + 1, z - 2, 270 + i, 4); deco.push(...scatterDeco(v, x + 0.5, z + 0.5, r, 280 + i, 0.2)); });
    st.add(buildVoxelMesh(v)); st.add(decoMesh(deco));
    const b0 = makeBed('red'); at(b0, -1, 1, 1.5, 0.3); st.add(b0);
    // “遍地开花”：一圈小岛从下面升起，每个岛上一张床
    const R = rng(290), minis = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 1.3 - 0.65 * Math.PI - Math.PI / 2, r = 18 + R() * 22;
      const x = Math.cos(a) * r, z = Math.sin(a) * r - 6, y = -2 + R() * 10;
      const mv = new Voxels(); island(mv, 0.5, 0, 0.5, 1.6 + R() * 1.2, 300 + i, { depth: 3 });
      const grp = new THREE.Group(); grp.add(buildVoxelMesh(mv));
      const b = makeBed(['red', 'blue', 'green', 'yellow', 'purple', 'orange'][i % 6]); at(b, 0.5, 1, 0.5, R() * 3); grp.add(b.group);
      grp.position.set(x, y, z); st.add(grp);
      minis.push({ grp, y, d: R() });
    }
    return { st, minis };
  });
}
SCENES.china_ed = {
  year: t => (t < L('L36').start - 0.08 ? 2016 : t < L('L38').start - 0.08 ? 2017 : 2020),
  cues() { return [{ t: L('L35').start + 0.5, sfx: 'pop' }, { t: wordTime('L36', '2017'), sfx: 'stamp' }, { t: wordTime('L36', 'Hypixel'), sfx: 'pop' }, { t: wordTime('L36', '起床战争'), sfx: 'pop' }, { t: wordTime('L37', '60') - 1.3, sfx: 'count' }, { t: wordTime('L38', '2020'), sfx: 'stamp' }, { t: wordTime('L38', '停止运营'), sfx: 'off' }, { t: L('L39').start + 0.3, sfx: 'rise' }]; },
  frame(t, s) {
    const S = cnWorld(), st = S.st;
    const tf = L('L39').start + 0.2;
    S.minis.forEach(m => { const k = E.outBack(prog(t, tf + m.d * 1.8, 0.7)); m.grp.position.y = lerp(m.y - 40, m.y, clamp(k, 0, 1.2)); m.grp.visible = k > 0; });
    const k = E.inOutSine(prog(t, s.start, s.end - s.start));
    st.setPreset(mixPreset('golden', 'dusk', prog(t, L('L38').start, 3)));
    if (t < tf) st.look([lerp(-10, 10, k), 7, lerp(14, 12, k)], [lerp(-2, 4, k), 2, -10], 40);
    else shot(st, t, [[tf, [lerp(-10, 10, k), 7, lerp(14, 12, k), lerp(-2, 4, k), 2, -10, 40]], [s.end, [4, 22, 34, 0, 2, -14, 48]]], E.inOutCubic);
    return st;
  },
  overlay(g, t, s) {
    const tf = L('L39').start + 0.2;
    const fade = 1 - prog(t, tf - 0.2, 0.4);
    if (fade > 0) {
      g.save(); g.globalAlpha = fade;
      dim(g, 0.25);
      const ty = 790, X = { 2016: 330, 2017: 960, 2020: 1590 };
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(170, ty); g.lineTo(1750, ty); g.stroke();
      const nodes = [[2016, L('L35').start + 0.3], [2017, wordTime('L36', '2017')], [2020, wordTime('L38', '2020')]];
      nodes.forEach(([yr, tt]) => {
        const on = t > tt;
        g.fillStyle = on ? O.COL.gold : 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(X[yr], ty, on ? 12 : 8, 0, Math.PI * 2); g.fill();
        O.txt(g, String(yr), X[yr], ty + 56, { size: 36, family: O.FONT.pixel, color: on ? O.COL.gold : '#c9cdd8', align: 'center' });
      });
      const off = t > wordTime('L38', '停止运营');
      O.reveal(g, t, L('L35').start + 0.5, X[2016] - 220, 520, 440, 240, () => {
        O.glass(g, X[2016] - 200, 540, 400, 200, { r: 20, accent: '#ff7a4a' });
        O.txt(g, '网易', X[2016] - 168, 612, { size: 52, weight: 900, color: '#fff', shadow: false });
        O.txt(g, '获得《我的世界》', X[2016] - 166, 666, { size: 30, weight: 500, color: '#dfe4ef', shadow: false });
        O.txt(g, '中国代理权', X[2016] - 166, 708, { size: 30, weight: 500, color: '#dfe4ef', shadow: false });
      });
      O.reveal(g, t, wordTime('L36', '2017'), X[2017] - 300, 500, 600, 260, () => {
        g.save(); if (off) g.globalAlpha *= 0.45;
        O.glass(g, X[2017] - 280, 520, 560, 220, { r: 20, accent: O.COL.gold });
        O.txt(g, '2017.07.14', X[2017] - 248, 584, { size: 40, family: O.FONT.pixel, color: O.COL.gold, shadow: false });
        O.txt(g, '中国版 Java 版测试', X[2017] - 246, 636, { size: 36, weight: 900, color: '#fff', shadow: false });
        if (t > wordTime('L36', 'Hypixel')) O.chip(g, X[2017] - 246, 692, 'Hypixel 入驻', { size: 26, color: O.COL.gold });
        if (t > wordTime('L36', '起床战争')) O.chip(g, X[2017] + 10, 692, '起床战争', { size: 26, color: '#ffb3a8', icon: 'tile:wool_red' });
        g.restore();
      });
      const tn = wordTime('L37', '60');
      if (t > L('L37').start - 0.1) {
        const v = 600000 * E.outCubic(prog(t, tn - 1.3, 1.3));
        const a = env(t, L('L37').start - 0.1, L('L38').start + 0.4, 0.25, 0.4);
        O.txt(g, O.fmt(v) + (v >= 599999 ? '+' : ''), W / 2, 300, { size: 150, family: O.FONT.title, align: 'center', gradient: ['#fff6d6', '#ffd24d'], glow: 'rgba(255,190,60,0.5)', alpha: a });
        O.txt(g, 'Hypixel 下载量 · 不到一个月（据当时报道）', W / 2, 370, { size: 32, weight: 700, color: '#f2f4f8', align: 'center', alpha: a });
      }
      O.reveal(g, t, wordTime('L38', '2020'), X[2020] - 240, 500, 480, 260, () => {
        O.glass(g, X[2020] - 220, 520, 440, 220, { r: 20, fill: 'rgba(40,40,46,0.8)' });
        O.txt(g, '2020.06.30', X[2020] - 188, 584, { size: 40, family: O.FONT.pixel, color: '#d0d0d0', shadow: false });
        O.txt(g, 'Hypixel 中国版停运', X[2020] - 186, 636, { size: 36, weight: 900, color: '#fff', shadow: false });
        O.txt(g, '原因：合作到期', X[2020] - 186, 688, { size: 28, weight: 500, color: '#b8bcc8', shadow: false });
      });
      g.restore();
    }
    O.statement(g, t, tf + 0.4, s.end, '遍地开花', { y: 300, size: 140, family: O.FONT.title, gradient: ['#ffffff', '#ffd24d'], sub: '起床战争早已遍布各个服务器' });
  },
};

// =================================================================== 10. 巅峰与出圈（2021）
function peakCrowd() {
  return once('peak-crowd', () => {
    const st = new Stage({ preset: 'golden', focus: [0, 0, 0], shadowSpan: 30, cloudY: 30 });
    const v = new Voxels(); island(v, 0.5, 0, 0.5, 14, 320, { depth: 8 });
    st.add(buildVoxelMesh(v));
    const spots = [], R = rng(321);
    for (let i = 0; i < 240; i++) { const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 12.5; spots.push([0.5 + Math.cos(a) * r, 1, 0.5 + Math.sin(a) * r, R() * Math.PI * 2, ['red', 'blue', 'green', 'yellow'][i % 4]]); }
    const crowd = makeCrowd(spots, 17); st.add(crowd);
    return { st, crowd, n: spots.length };
  });
}
function peakTrophy() {
  return once('peak-trophy', () => {
    const st = new Stage({ preset: 'studio', focus: [0, 0, 0], shadowSpan: 8, clouds: false });
    const v = new Voxels(); v.fill(-6, -1, -6, 6, -1, 6, 'stone_dark'); v.fill(-1, 0, -1, 1, 0, 1, 'dark_planks');
    st.add(buildVoxelMesh(v));
    const tr = makeTrophy(); tr.position.set(0.5, 1, 0.5); st.add(tr);
    const bed = makeBed('red'); bed.group.scale.setScalar(0.35); at(bed, 0.5, 3.7, 0.5); st.add(bed);
    const gl = makeGlow('#ffd24d', 8, 0.5); gl.position.set(0.5, 3, 0.5); st.add(gl);
    const s1 = new THREE.SpotLight('#ffe2b0', 140, 26, 0.5, 0.5, 1.4); s1.position.set(3, 11, 6); s1.target.position.set(0.5, 1.5, 0.5); s1.castShadow = true; st.add(s1); st.add(s1.target);
    return { st, tr, bed };
  });
}
function peakFrame() {
  return once('peak-frame', () => {
    const st = new Stage({ preset: 'violet', focus: [0, 0, 0], shadowSpan: 12, clouds: false });
    const v = new Voxels(); v.fill(-12, -1, -6, 14, -1, 6, 'stone_dark');
    // 画框
    for (let x = -4; x <= 4; x++) { v.set(x, 0, -1, 'dark_planks'); v.set(x, 7, -1, 'dark_planks'); }
    for (let y = 0; y <= 7; y++) { v.set(-4, y, -1, 'dark_planks'); v.set(4, y, -1, 'dark_planks'); }
    st.add(buildVoxelMesh(v));
    const inner = new Voxels(); island(inner, 0.5, 2, -2.5, 2.6, 330, { depth: 3 }); tree(inner, -1, 3, -3, 331, 3);
    st.add(buildVoxelMesh(inner));
    const back = new THREE.Mesh(new THREE.PlaneGeometry(7, 6), new THREE.MeshBasicMaterial({ color: '#7fb0ff', fog: false })); back.position.set(0.5, 3.5, -4.2); st.add(back);
    const smooth = makeSmoothBed(); st.add(smooth);
    const s1 = new THREE.SpotLight('#ffffff', 120, 30, 0.6, 0.5, 1.3); s1.position.set(6, 12, 8); s1.target.position.set(4, 1, 0); s1.castShadow = true; st.add(s1); st.add(s1.target);
    return { st, smooth };
  });
}
SCENES.peak = {
  year: 2021,
  cuts: cuts('L41', 'L42'),
  cues() { return [{ t: wordTime('L40', '2021'), sfx: 'stamp' }, { t: wordTime('L40', '21.6') - 1.2, sfx: 'count' }, { t: L('L41').start + 0.2, sfx: 'ding' }, { t: L('L42').start + 0.3, sfx: 'whoosh' }, { t: wordTime('L42', '走出'), sfx: 'pop' }]; },
  frame(t, s) {
    if (t < L('L41').start - 0.08) {
      const S = peakCrowd();
      S.crowd.update(t, i => E.outBack(prog(t, s.start + (i / S.n) * 3, 0.35)), 0.06);
      shot(S.st, t, [[s.start, [6, 6, 22, 0.5, 1.5, 0.5, 40]], [L('L41').start, [18, 22, 26, 0.5, 0, 0.5, 44]]], E.inOutCubic);
      return S.st;
    }
    if (t < L('L42').start - 0.08) {
      const S = peakTrophy();
      S.tr.rotation.y = t * 0.5; S.bed.group.rotation.y = t * 0.5;
      orbit(S.st, [0.5, 2.6, 0.5], 9, 1.2, (t - L('L41').start) * 0.2, 34);
      return S.st;
    }
    const S = peakFrame();
    const tw = wordTime('L42', '走出') - 0.8;
    const k = E.inOutSine(prog(t, tw, 2.2));
    S.smooth.group.position.set(lerp(0.5, 9, k), lerp(2.6, 0, clamp(k * 3)), lerp(-2.5, 1.5, clamp(k * 2)));
    S.smooth.group.rotation.y = lerp(0, -0.3, k);
    S.smooth.walk(t * 9);
    S.st.look([4.5, 4.4, 17], [4.2, 2.6, -1], 38);
    return S.st;
  },
  overlay(g, t, s) {
    if (t < L('L41').start - 0.08) {
      const tn = wordTime('L40', '21.6');
      const v = 216000 * E.outCubic(prog(t, tn - 1.2, 1.3));
      const a = env(t, L('L40').start + 0.6, L('L41').start - 0.1, 0.3, 0.2);
      O.txt(g, O.fmt(v), W / 2, 470, { size: 200, family: O.FONT.title, align: 'center', gradient: ['#ffffff', '#ffd24d', '#f0a020'], glow: 'rgba(255,180,50,0.55)', alpha: a });
      O.txt(g, '同时在线纪录（约 21.6 万）', W / 2, 550, { size: 40, weight: 900, color: '#fff', align: 'center', alpha: a * prog(t, wordTime('L40', '同时在线'), 0.3) });
      O.dateCard(g, t, wordTime('L40', '2021'), W / 2, 260, '2021.04.16', 'HYPIXEL', { align: 'center', size: 64, t1: L('L41').start - 0.1 });
    } else if (t < L('L42').start - 0.08) {
      O.statement(g, t, L('L41').start + 0.2, L('L42').start - 0.1, '人气最高的游戏之一', { y: 880, size: 72, color: '#fff', sub: '' });
    } else {
      O.chip(g, 1420, 220, 'Roblox（罗布乐思）· BedWars', { size: 38, align: 'center', alpha: prog(t, wordTime('L42', 'Roblox'), 0.3) });
      O.txt(g, '2021', 1420, 300, { size: 44, family: O.FONT.pixel, color: O.COL.gold, align: 'center', alpha: prog(t, wordTime('L42', 'Roblox') + 0.2, 0.3) });
      O.statement(g, t, wordTime('L42', '走出'), s.end, '“拆床”走出了我的世界', { y: 830, size: 66, color: '#ffe9a8' });
    }
  },
};

// =================================================================== 11. 结尾：接力搭桥
const RELAY = [
  ['L45', 'Xisuma', '2012', 'Xisuma', 'Rush', 'wool_red'],
  ['L45', 'GommeHD', '2014', 'GommeHD', 'BedWars', 'wool_yellow'],
  ['L46', 'CubeCraft', '2015', 'CubeCraft', 'EggWars', 'wool_purple'],
  ['L46', 'Hypixel', '2017', 'Hypixel', '今天的规则', 'wool_orange'],
  ['L46', 'Yourcraft', '2015', 'Yourcraft', '起床战争', 'wool_blue'],
];
const SEG = 5;
function endWorld() {
  return once('end', () => {
    const st = new Stage({ preset: 'golden', focus: [0, 0, 0], shadowSpan: 26, cloudY: 22 });
    const v = new Voxels(); island(v, -15.5, 0, 0.5, 4.2, 340); island(v, 16.5, 0, 0.5, 4.2, 341);
    tree(v, -17, 1, -2, 342, 5); tree(v, 18, 1, 3, 343, 4);
    st.add(buildVoxelMesh(v)); st.add(decoMesh([...scatterDeco(v, -15.5, 0.5, 4.2, 344, 0.22), ...scatterDeco(v, 16.5, 0.5, 4.2, 345, 0.22, (x, z) => Math.abs(x - 16) < 2 && Math.abs(z) < 2)]));
    const bed = makeBed('blue'); at(bed, 16.5, 1, 0.5, Math.PI); st.add(bed);
    const blocks = [];
    RELAY.forEach(([, , , , , tile], si) => { for (let j = 0; j < SEG; j++) { const i = si * SEG + j; const m = blockMesh(tile, 1); m.position.set(-11 + i + 0.5, 0.5, 0.5); st.add(m); blocks.push(m); } });
    const runner = makePlayer({ team: 'red', seed: 81 }); st.add(runner);
    return { st, blocks, runner };
  });
}
SCENES.ending = {
  cuts: cuts('L45'),
  cues() {
    const c = [{ t: L('L43').start + 0.1, sfx: 'whoosh' }, { t: L('L44').start, sfx: 'ding' }];
    RELAY.forEach(([id, w]) => { for (let j = 0; j < SEG; j++) c.push({ t: wordTime(id, w) + j * 0.1, sfx: 'place' }); });
    c.push({ t: L('L49').start + 0.2, sfx: 'boom' });
    return c;
  },
  frame(t, s) {
    if (t < L('L45').start - 0.08) {
      const S = once('end-sky', () => {
        const st = new Stage({ preset: 'night', focus: [0, 0, 0], shadowSpan: 20, cloudY: 30 });
        const v = new Voxels(); island(v, 0.5, 0, 0.5, 5, 350); tree(v, 2, 1, -1, 351, 5);
        st.add(buildVoxelMesh(v));
        const b = makeBed('red'); at(b, -1, 1, 1.5, 0.5); st.add(b);
        const p = makePlayer({ team: 'red', seed: 82 }); at(p, -2.5, 1, 3, 2.6); st.add(p);
        lamp(st, -3, 2.5, 1, '#ffb070', 10, 9);
        return { st, p };
      });
      S.p.pose({ look: [0, -0.5] });
      shot(S.st, t, [[s.start, [5, 2.2, 9, 0, 6, -6, 40]], [L('L45').start, [4, 2.0, 8, 0, 9, -8, 40]]], E.inOutSine);
      return S.st;
    }
    const S = endWorld();
    const marks = RELAY.map(([id, w]) => wordTime(id, w));
    S.blocks.forEach((m, i) => {
      const si = Math.floor(i / SEG), j = i % SEG;
      const k = t > L('L47').start ? 1 : E.outBack(prog(t, marks[si] + j * 0.1, 0.3));
      m.visible = k > 0; m.scale.setScalar(Math.max(0.0001, k));
    });
    const rk = prog(t, L('L47').start + 0.2, L('L48').end - L('L47').start - 0.2);
    walkPath(S.runner, t, L('L47').start + 0.2, L('L48').end, [-15, 0.5], [14.4, 0.5], 1, 11);
    S.runner.group.visible = t > L('L47').start;
    const focusX = t < L('L47').start ? track(t, RELAY.map(([id, w], i) => [marks[i], -11 + i * SEG + SEG / 2]), E.inOutSine) : lerp(-15, 14, E.inOutSine(rk));
    if (t < L('L49').start - 0.3) S.st.look([focusX + 3, 6.5, 17], [focusX, 1.6, 0.5], 40);
    else shot(S.st, t, [[L('L49').start - 0.3, [17, 6.5, 17, 14, 1.6, 0.5, 40]], [s.end, [6, 14, 34, 2, 2, 0, 48]]], E.inOutCubic);
    return S.st;
  },
  overlay(g, t, s, st) {
    if (t < L('L45').start - 0.08) {
      O.statement(g, t, L('L43').start + 0.1, L('L44').start - 0.05, '起床战争是谁发明的？', { y: 420, size: 96, color: '#fff' });
      O.statement(g, t, L('L44').start, L('L45').start - 0.1, '答案不是某一个人。', { y: 420, size: 96, color: O.COL.gold });
      return;
    }
    if (t < L('L49').start - 0.1) {
      RELAY.forEach(([id, w, yr, who, what, tile], i) => {
        const tm = wordTime(id, w);
        if (t < tm) return;
        const [x, y] = project(st, -11 + i * SEG + SEG / 2, 3.6, 0.5);
        const k = E.outBack(prog(t, tm, 0.4));
        g.save(); g.translate(x, y - 40); g.scale(k, k);
        O.glass(g, -150, -96, 300, 150, { r: 18, accent: '#fff' });
        O.txt(g, yr, -120, -50, { size: 28, family: O.FONT.pixel, color: O.COL.gold, shadow: false });
        O.txt(g, who, -120, 0, { size: 40, weight: 900, color: '#fff', shadow: false });
        O.txt(g, what, -120, 38, { size: 26, weight: 500, color: O.COL.mute, shadow: false });
        O.pixelIcon(g, 'tile:' + tile, 110, -54, 34);
        g.restore();
      });
      O.statement(g, t, L('L47').start, L('L49').start - 0.2, '一格一格，搭起来的', { y: 200, size: 72, color: '#fff' });
      return;
    }
    const a = prog(t, L('L49').start - 0.1, 0.5);
    dim(g, 0.55 * a);
    O.statement(g, t, L('L49').start, s.end + 1, '下期想看哪个小游戏的起源？', { y: 380, size: 84, color: '#fff', sub: '' });
    O.txt(g, '评论区告诉我', W / 2, 480, { size: 56, weight: 900, color: O.COL.gold, align: 'center', alpha: prog(t, L('L49').start + 0.6, 0.4) });
    const ca = prog(t, L('L49').end + 0.1, 0.5);
    O.txt(g, '史实出处：Planet Minecraft · GommeHD 论坛 · CubeCraft 论坛 · Hypixel Wiki · 网易我的世界官网 · 知乎 · 哔哩哔哩专栏', W / 2, 720, { size: 26, weight: 500, color: '#c9cdd8', align: 'center', alpha: ca });
    O.txt(g, '画面：Three.js 代码实时渲染　配音：Kokoro TTS　字体：得意黑 · 思源黑体 · Fusion Pixel（OFL）', W / 2, 766, { size: 26, weight: 500, color: '#9aa1b2', align: 'center', alpha: ca });
    O.txt(g, '本片与 Mojang、Microsoft、Hypixel、网易等均无关联', W / 2, 812, { size: 26, weight: 500, color: '#9aa1b2', align: 'center', alpha: ca });
  },
};

// =================================================================== 封面（t < 0）
SCENES.__cover = {
  frame() { const st = SCENES.hook.frame(L('L02').start + 3.6); st.look([28, 20, 30], [3, 1, 0], 40); return st; },
  overlay(g) {
    dim(g, 0.15);
    O.txt(g, '起床战争', W / 2, 330, { size: 250, family: O.FONT.title, align: 'center', gradient: ['#fff3c2', '#ffd24d', '#e8961c'], glow: 'rgba(255,170,40,0.6)', glowBlur: 46 });
    O.txt(g, '是怎么诞生的？', W / 2, 450, { size: 86, weight: 900, color: '#fff', align: 'center', shadowBlur: 24 });
    O.chip(g, W / 2, 900, '从 Rush 到 Hypixel · 2012 → 2017', { size: 46, align: 'center', color: O.COL.gold });
    O.seriesBadge(g, 1);
  },
};

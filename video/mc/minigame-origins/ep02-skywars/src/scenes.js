// EP02 空岛战争 · 场景（沿用 EP01 的电影纪录片风格）。每个场景：frame(t) 摆好 3D 舞台并返回它；overlay(g, t) 画 2D 叠加层；cues() 列出音效 / 配乐提示点。
// 所有动作都锚定在旁白上：L('C02').start、wordTime('C02', '开箱子') 等，换了配音、时长变了，画面会自动跟着走。
// 画面是 2.39:1 宽银幕（上下各 138px 黑边由 main.js 画），构图只用中间那一条（y 138–942）。
import * as THREE from 'three';
import { W, H, L, TL, wordTime, prog, clamp, lerp, E, env, hash, rng } from './util.js';
import { Stage, PRESETS, mixPreset, island, tree, decoMesh, scatterDeco, Voxels, buildVoxelMesh, mistLayer } from './world.js';
import { makePlayer, makeBed, Bursts, makeGlow, makeCrowd, Motes, makeChest, makeCage, makeTrophy } from './entities.js';
import { blockMesh, itemMesh, voxelMaterials } from './voxel.js';
import * as O from './overlay.js';
import * as HUD from './hud.js';
import { once, project, at, shake, dateline, pin, quoteCard } from './kit.js';

export const SCENES = {};

// ---------------------------------------------------------------- 共用的小道具
// 挂在柱子上的灯笼：点光源 + 光晕 + 亮 / 灭两种模型，set(k) 调亮度（0 = 熄灭）
function lantern(st, x, y, z, o = {}) {
  const color = o.color || '#ffae5e', base = o.i ?? 9;
  const lit = blockMesh('lantern', o.size || 0.5); lit.position.set(x, y, z); st.add(lit);
  const unlit = new THREE.Mesh(lit.geometry, voxelMaterials().opaque); unlit.scale.copy(lit.scale); unlit.position.copy(lit.position); unlit.visible = false; st.add(unlit);
  const light = new THREE.PointLight(color, base, o.d || 12, 1.5); light.position.set(x, y + 0.1, z); st.add(light);
  const glow = makeGlow(color, o.glow || 2.4, 0.7); glow.position.set(x, y, z); st.add(glow);
  return {
    set(k) { light.intensity = base * k; glow.material.opacity = 0.7 * Math.min(1, k); lit.visible = k > 0.06; unlit.visible = !lit.visible; },
  };
}
const candle = (t, i) => 0.9 + 0.1 * Math.sin(t * 13 + i * 2.1) * Math.sin(t * 7.3 + i);
const POST_MAT = new THREE.MeshLambertMaterial({ color: '#3a2b1e' });
function lampPost(st, x, z, h = 2.6, y0 = 1) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), POST_MAT);
  m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; st.add(m);
  return y0 + h;
}
const mists = (st, top = '#ffffff', deep = '#7fb0ea', a = 0.2, b = 0.6) => {
  const list = [mistLayer({ y: -9, color: top, opacity: a }), mistLayer({ y: -16, color: deep, opacity: b, repeat: 3, speed: 0.002 })];
  list.forEach(m => st.add(m));
  return list;
};

// 原版 Skyblock 那种 L 形小岛：长边 6 格、短边 3 格、宽 3 格，三层厚（草、土、土）。
// (ox, oz) 是 6×6 外框的最小角，rot 每加 1 绕外框中心转 90°；返回树、箱子所在的格子和外框中心
const L_CELLS = (() => { const c = []; for (let x = 0; x < 6; x++) for (let z = 0; z < 3; z++) c.push([x, z]); for (let x = 0; x < 3; x++) for (let z = 3; z < 6; z++) c.push([x, z]); return c; })();
function lIsland(v, ox, oy, oz, rot = 0, o = {}) {
  const cell = ([x, z]) => { let dx = x + 0.5 - 3, dz = z + 0.5 - 3; for (let i = 0; i < rot; i++) [dx, dz] = [-dz, dx]; return [ox + Math.floor(dx + 3), oz + Math.floor(dz + 3)]; };
  for (const c of L_CELLS) { const [x, z] = cell(c); v.set(x, oy, z, o.top || 'grass'); v.set(x, oy - 1, z, 'dirt'); v.set(x, oy - 2, z, o.base || 'dirt'); }
  return { tree: cell([1, 4]), chest: cell([5, 1]), corner: cell([1, 1]), center: [ox + 3, oz + 3] };
}

// 一张如今常见的空岛战争地图：中岛 + 一圈玩家岛；返回每座玩家岛的格子坐标和方位角（第 0 座在正南，面朝中岛）
function skywarsMap(v, o = {}) {
  const n = o.n || 8, R = o.r || 17, seed = o.seed || 900;
  island(v, 0.5, 0, 0.5, o.mid || 6.2, seed, { depth: 8 });
  tree(v, -4, 1, 3, seed + 50, 4);
  const spots = [];
  for (let i = 0; i < n; i++) {
    const a = (o.a0 ?? Math.PI / 2) + i * Math.PI * 2 / n, x = Math.round(Math.cos(a) * R), z = Math.round(Math.sin(a) * R);
    island(v, x + 0.5, 0, z + 0.5, o.ir || 3.3, seed + 1 + i, { depth: 5 });
    if (i % 2 === 1) tree(v, x + Math.round(Math.cos(a + 1.6) * 2), 1, z + Math.round(Math.sin(a + 1.6) * 2), seed + 20 + i, 4);
    spots.push({ x, z, a });
  }
  return spots;
}
// 中岛的三个箱子（北半边，打斗在东边，搭路从南边上来）
const MID_CHESTS = [[-3, -1, 0.9], [-1, -4, 0.2], [2, -4, -0.4]];

// 时间线：一条细线 + 年份刻度，高亮某一年，上面一句说明
function timeline(g, t, t0, t1, year, caption, span = [2011, 2020]) {
  const a = env(t, t0, t1, 0.6, 0.4);
  if (a <= 0) return;
  const x0 = 360, x1 = W - 360, y = 760, k = E.inOutCubic(prog(t, t0, 1.0));
  const X = yr => lerp(x0, x1, (yr - span[0]) / (span[1] - span[0]));
  g.save(); g.globalAlpha = a;
  g.fillStyle = 'rgba(239,234,224,0.45)'; g.fillRect(x0, y, (x1 - x0) * k, 1.5);
  for (let yr = span[0]; yr <= span[1]; yr++) {
    const x = X(yr), on = yr === year, kk = prog(t, t0 + 0.06 * (yr - span[0]), 0.4);
    if (kk <= 0) continue;
    g.globalAlpha = a * kk;
    g.fillStyle = on ? O.COL.brass : 'rgba(239,234,224,0.55)'; g.fillRect(x - 0.75, y - (on ? 14 : 7), 1.5, on ? 28 : 14);
    O.txt(g, String(yr), x, y + 40, { size: on ? 30 : 20, family: O.FONT.serif, weight: 600, align: 'center', color: on ? O.COL.brass : 'rgba(239,234,224,0.55)', shadow: false });
  }
  g.globalAlpha = a;
  const xm = X(year);
  g.fillStyle = O.COL.brass; g.beginPath(); g.arc(xm, y, 6, 0, Math.PI * 2); g.fill();
  O.filmText(g, t, t0 + 0.6, t1, caption, xm, y - 40, { size: 34, weight: 600, spacing: 3, spread: 6, fin: 0.6, blurIn: 5 });
  g.restore();
}
// 一块大字（可带上方小字），从模糊收拢到清晰
function bigWord(g, t, t0, t1, word, x, y, o = {}) {
  O.filmText(g, t, t0, t1, word, x, y, { size: o.size || 120, weight: 900, spacing: o.spacing ?? 8, spread: 20, fout: 0.35, color: o.color, glow: o.glow, glowBlur: o.glowBlur });
  if (o.kicker) O.kicker(g, o.kicker, x, y + (o.size || 120) * 0.5, env(t, t0 + 0.35, t1, 0.5, 0.3), { size: 24, spacing: 8, color: o.kickerColor || O.COL.brass });
}

// =================================================================== 0. 冷开场：晴天正午的一局空岛战争
// 镜头一“倒数三秒，笼子一碎”：主角在岛上方的玻璃笼里，屏幕中间 3、2、1，笼子碎，人落到岛上
// 镜头二“开箱子，穿装备”：箱子特写，盖子翻开，剑、胸甲、木板飞出来，人换上铁甲
// 镜头三“搭路冲向中岛”：侧前方跟拍，一格一格搭过去
// 镜头四“掉进虚空”：中岛上一剑把对手打出去，对手掉进脚下的云海（右边记分板：剩余玩家 2 → 1）
// 镜头五：拉到高空俯瞰整张地图 → 片名“空岛战争”→ 抛出问题
const ARENA_IRON = '#c9ccd1';
function arenaWorld() {
  return once('arena', () => {
    const st = new Stage({ preset: 'cine_day', focus: [0.5, 0, 9], shadowSpan: 28 });
    const v = new Voxels();
    const spots = skywarsMap(v);
    // 主角那座岛上的箱子：岛中心东北一格，开口朝西（朝着人）
    const home = spots[0], chestCell = [home.x + 2, home.z + 1];
    // 主角岛到中岛的那条路：先算出两头的边，路上的木板单独做成模型，搭路时一格一格放下
    let z0 = home.z; while (v.get(0, 0, z0 - 1)) z0--;
    let z1 = 0; while (v.get(0, 0, z1 + 1)) z1++;
    st.add(buildVoxelMesh(v));
    st.add(decoMesh([...scatterDeco(v, 0.5, 0.5, 6.2, 920, 0.1, (x, z) => (x > 0 && Math.abs(z) < 2.5) || Math.abs(x) < 2 || (Math.abs(x) <= 3 && z < -1)),
      ...spots.flatMap((s, i) => scatterDeco(v, s.x + 0.5, s.z + 0.5, 3.3, 930 + i, 0.12, (x, z) => i === 0 && (Math.abs(x - 0.5) < 2 || Math.abs(z - chestCell[1]) < 1.5)))].filter(d => d[3] !== 3)));
    const bridge = [];
    for (let z = z0 - 1; z > z1; z--) { const m = blockMesh('planks', 1); m.position.set(0.5, 0.5, z + 0.5); m.visible = false; st.add(m); bridge.push(m); }
    // 每座岛上方一个玻璃笼（地板在 y=5）；主角在第 0 座岛的笼子里
    const cages = spots.map(s => { const c = makeCage(Voxels, buildVoxelMesh, s.x, 5, s.z); st.add(c); return c; });
    const cagers = [1, 7, 2, 6].map((i, k) => { const p = makePlayer({ classic: ['alex', 'steve_hoodie', 'steve_red', 'alex_blue'][k] }); at(p, spots[i].x + 0.5, 6, spots[i].z + 0.5, -spots[i].a - Math.PI / 2); st.add(p); return { p, i }; });
    const hero = makePlayer({ classic: 'steve', armor: ARENA_IRON }); st.add(hero);
    const foe = makePlayer({ classic: 'alex', armor: ARENA_IRON }); st.add(foe);
    const sword = itemMesh('sword', 'sword_iron', 0.62), plank = blockMesh('planks', 0.3), sword2 = itemMesh('sword', 'sword_iron', 0.62);
    foe.hold(sword2);
    const chest = makeChest(); at(chest, chestCell[0] + 0.5, 1, chestCell[1] + 0.5, -Math.PI / 2); st.add(chest);
    const mids = MID_CHESTS.map(([x, z, ry]) => { const c = makeChest(); at(c, x + 0.5, 1, z + 0.5, ry); st.add(c); return c; });
    const loot = [itemMesh('sword', 'sword_iron', 0.5), itemMesh('chest', 'chest_iron', 0.5), blockMesh('planks', 0.26)];
    loot.forEach(m => { m.visible = false; st.add(m); });
    const fx = new Bursts(500); st.add(fx.mesh);
    const ms = mists(st);
    return { st, spots, cages, cagers, hero, foe, sword, plank, chest, mids, loot, fx, mists: ms, bridge, z0, z1, chestCell };
  });
}
// 冷开场时间轴（都从旁白推出来）
function coldT() {
  const tBreak = wordTime('C01', '碎') - 0.02;
  return {
    tBreak, tLand: tBreak + 0.5, tCount: tBreak - 2.1,
    tChest: wordTime('C02', '开箱子') - 0.12, tArmor: wordTime('C02', '穿装备') - 0.05, tBridge: wordTime('C02', '搭路') - 0.12,
    tFight: L('C03').start - 0.12, tKnock: wordTime('C03', '掉进虚空') - 0.32, tWide: L('C04').start - 0.12,
    tTitle: wordTime('C04', '空岛战争') - 0.08, tWin: wordTime('C04', '赢家') - 0.1, tOld: wordTime('C05', '最早') - 0.05, tWhy: wordTime('C05', '为什么') - 0.05,
  };
}
const HERO_SPAWN = [0.5, 6, 17.5];
// 被打飞的对手：先往外飞，过了岛边就一路往下掉
const FIGHT = { hero: 3.3, foe: 5.3 };
function knockPath(u) {
  return [FIGHT.foe + 3.4 * u - 0.6 * u * u, 1 + 3.2 * u - 6.5 * u * u, 0.5 + 0.4 * u];
}
SCENES.cold = {
  trans: 'cut',
  cuts() { const T = coldT(); return [T.tChest, T.tBridge, T.tFight, T.tWide]; },
  cues() {
    const T = coldT(), S = arenaWorld();
    const c = [{ t: 0, sfx: 'score', name: 'open' }];
    for (let i = 0; i < 3; i++) c.push({ t: T.tCount + i * 0.7, sfx: 'tick' });
    c.push({ t: T.tBreak, sfx: 'shatter' }, { t: T.tLand, sfx: 'step' });
    c.push({ t: T.tChest + 0.1, sfx: 'chest' }, { t: T.tChest + 0.3, sfx: 'pop' }, { t: T.tArmor + 0.02, sfx: 'equip' });
    const nB = S.bridge.length, dt = (T.tFight - T.tBridge - 0.25) / nB;
    for (let i = 0; i < nB; i++) c.push({ t: T.tBridge + 0.15 + i * dt, sfx: 'place' });
    for (let k = 0; k < 2; k++) c.push({ t: T.tKnock - 0.6 + k * 0.3, sfx: 'hit' });
    c.push({ t: T.tKnock, sfx: 'hit' }, { t: T.tKnock + 0.25, sfx: 'fall' }, { t: T.tWide, sfx: 'whoosh' });
    c.push({ t: T.tWide + 0.15, sfx: 'ding' }, { t: T.tTitle + 0.05, sfx: 'swell' }, { t: T.tOld + 0.2, sfx: 'pluck' }, { t: T.tOld + 0.42, sfx: 'pluck' }, { t: T.tWhy + 0.3, sfx: 'pop' });
    return c;
  },
  frame(t, s) {
    const T = coldT(), S = arenaWorld(), st = S.st, P = S.hero;
    S.mists.forEach(m => m.update(t));
    // 笼子：碎的那一刻全部消失，主角那个笼子炸出一团玻璃碎片
    S.cages.forEach(c => { c.visible = t < T.tBreak; });
    if (!S.burst) {
      S.fx.add(T.tBreak, [0.5, 7.2, 17.5], { n: 170, speed: 4.6, gravity: 9, size: 0.09, up: 0.3, upVar: 0.9, colors: ['#e8f6ff', '#bfe3ff', '#ffffff', '#9fcff2'], seed: 51, life: 1.6 });
      S.fx.add(T.tKnock + 0.02, [FIGHT.foe - 0.3, 2.0, 0.5], { n: 26, speed: 2.4, gravity: 10, size: 0.06, colors: ['#ffffff', '#dddddd'], seed: 52, life: 0.6 });
      S.burst = true;
    }
    S.fx.update(t);
    S.cagers.forEach(({ p, i }) => {
      const s0 = S.spots[i], k = clamp((t - T.tBreak) / 0.5);
      at(p, s0.x + 0.5, 6 - 5 * k * k, s0.z + 0.5, -s0.a - Math.PI / 2);
      p.pose({ look: [Math.sin(t * 0.9 + i) * 0.3, 0] });
      p.group.visible = t < T.tFight;
    });
    // 主角的箱子和掉出来的东西
    const kOpen = E.outCubic(prog(t, T.tChest + 0.08, 0.3));
    S.chest.setOpen(kOpen);
    S.mids.forEach(c => c.setOpen(0));
    const [cx, cz] = [S.chestCell[0] + 0.5, S.chestCell[1] + 0.5];
    S.loot.forEach((m, i) => {
      const u = t - (T.tChest + 0.22 + i * 0.12), back = prog(t, T.tArmor - 0.12, 0.3);
      m.visible = u > 0 && back < 1 && t < T.tBridge;
      if (!m.visible) return;
      const up = E.outCubic(clamp(u / 0.45));
      const px = lerp(cx - 0.15 * (i - 1), 1.4, E.inCubic(back)), py = lerp(1.25 + 0.75 * up + 0.05 * Math.sin(t * 3 + i), 2.2, E.inCubic(back)), pz = lerp(cz + 0.42 * (i - 1), 18.5, E.inCubic(back));
      m.position.set(px, py, pz); m.rotation.set(0, t * 2.2 + i, 0);
      m.scale.setScalar((i === 2 ? 0.26 : 0.5) * Math.max(0.001, (1 - back) * Math.min(1, up * 1.4)));
    });
    // 主角：笼里等 → 落地 → 站到箱子跟前 → 换铁甲、拿剑 → 搭路 → 中岛打斗 → 赢了举手
    P.showArmor(t < T.tArmor ? 0 : E.outCubic(prog(t, T.tArmor, 0.25)));
    S.foe.showArmor(1);
    const B = S.bridge, nB = B.length, dt = (T.tFight - T.tBridge - 0.25) / nB;
    B.forEach((m, i) => { const k = prog(t, T.tBridge + 0.15 + i * dt, 0.08); m.visible = k > 0; m.scale.setScalar(0.7 + 0.3 * E.outBack(k)); });
    S.foe.group.visible = t >= T.tFight && t < T.tWide + 0.1;
    if (t < T.tChest) {
      const k = clamp((t - T.tBreak) / 0.5);
      P.hold(null); at(P, HERO_SPAWN[0], t < T.tBreak ? 6 : 6 - 5 * k * k, HERO_SPAWN[2], Math.PI);
      P.pose({ look: [0, t < T.tBreak ? -0.05 : 0.3 * (1 - k)], cheer: t >= T.tBreak && k < 1 ? 0.5 * Math.sin(k * Math.PI) : 0 });
    } else if (t < T.tBridge) {
      P.hold(t >= T.tArmor ? S.sword : null); at(P, 1.35, 1, cz, Math.PI / 2);
      P.pose({ look: [0, 0.45] });
    } else if (t < T.tFight) {
      const nPlaced = clamp((t - T.tBridge - 0.15) / dt + 0.4, 0, nB);
      const z = lerp(S.z0 + 0.2, S.z0 - nPlaced + 0.3, 1);
      P.hold(S.plank); at(P, 0.5, 1, z, Math.PI);
      P.pose({ walk: t * 10, walkAmt: 0.6, lean: 0.15, look: [0, 0.45] });
      P.armR.rotation.x = -0.75 - 0.45 * Math.sin(Math.PI * (((t - T.tBridge) / dt) % 1));
    } else if (t < T.tWide) {
      P.hold(S.sword); at(P, FIGHT.hero, 1, 0.5, Math.PI / 2);
      const sw = t > T.tKnock - 0.7 && t < T.tKnock + 0.25 ? ((t - (T.tKnock - 0.7)) / 0.3) % 1 : null;
      P.pose({ swing: sw, look: [0, 0.05] });
    } else {
      P.hold(S.sword); at(P, 2.6, 1, 2.6, 0.75);
      P.pose({ cheer: E.outCubic(prog(t, T.tWide + 0.1, 0.4)) });
    }
    // 对手：站在中岛东边，被打中后飞出去、往下掉，一边翻滚
    if (t >= T.tFight && t < T.tWide + 0.1) {
      if (t < T.tKnock) {
        at(S.foe, FIGHT.foe, 1, 0.5, -Math.PI / 2);
        S.foe.pose({ swing: t > T.tKnock - 0.9 ? ((t - T.tKnock) / 0.34) % 1 : null, look: [0, 0.05] });
      } else {
        const u = t - T.tKnock, [x, y, z] = knockPath(u);
        at(S.foe, x, y, z, -Math.PI / 2);
        S.foe.group.rotation.z = -Math.min(1.6, u * 1.6);
        S.foe.pose({ cheer: 0.8, look: [0, -0.4] });
      }
    }
    // 镜头
    if (t < T.tChest) {
      // 镜头一：笼子外面、略低的位置看他；碎了以后跟着他往下落
      const k = E.inOutSine(prog(t, 0, T.tBreak)), kf = clamp((t - T.tBreak) / 0.5), y = t < T.tBreak ? 6 : 6 - 5 * kf * kf;
      const ky = E.inOutCubic(prog(t, T.tBreak, 0.8));
      st.look([lerp(7.2, 6.0, k) - 1.2 * ky, lerp(8.4, 7.9, k) - 3.6 * ky, lerp(24.0, 22.6, k) - 0.4 * ky], [lerp(-1.0, -0.7, k) * (1 - ky) + 0.5 * ky, lerp(5.8, 6.0, k) * (1 - ky) + (y + 0.9) * ky, lerp(11.5, 12.0, k) * (1 - ky) + 17.5 * ky], 34);
      shake(st, t, T.tBreak, 0.08, 0.3);
    } else if (t < T.tBridge) {
      // 镜头二：箱子特写（从箱子西北边低机位看，人站在左边）
      const k = E.inOutSine(prog(t, T.tChest, T.tBridge - T.tChest));
      st.look([lerp(-1.9, -2.2, k), lerp(3.0, 3.1, k), lerp(14.0, 13.7, k)], [lerp(1.9, 1.7, k), 1.45, 18.4], 42);
    } else if (t < T.tFight) {
      // 镜头三：在路的侧前方跟着他往前走（脚下是云海）
      const z = S.z0 - clamp((t - T.tBridge - 0.15) / dt + 0.4, 0, nB);
      st.look([4.8, 2.3, z - 3.2], [0.5, 1.6, z + 0.6], 38);
    } else if (t < T.tWide) {
      // 镜头四：中岛上的打斗（南边中景）→ 对手飞出去以后，镜头抬高、往东移，低头看他掉进云海
      const u = Math.max(0, t - T.tKnock), kk = E.inOutCubic(clamp(u / 1.1));
      const [fx, fy] = knockPath(Math.min(u, 3.2));
      st.look([lerp(6.8, 12.5, kk), lerp(2.7, 7.0, kk), lerp(7.6, 7.5, kk)], [lerp(4.3, fx, kk), lerp(1.5, Math.max(fy, -14), kk), 0.6], lerp(38, 42, kk));
    } else {
      // 镜头五：从中岛往后、往上拉，一直拉到能看见整张地图；问问题的时候再往上升一点
      const k = E.inOutSine(prog(t, T.tWide + 0.6, T.tOld - T.tWide)), k2 = E.inOutSine(prog(t, T.tOld - 0.4, s.end - T.tOld + 0.4));
      st.look([lerp(6.6, 17, k) + 3 * k2, lerp(3.0, 31, k) + 6 * k2, lerp(9.2, 40, k) + 4 * k2], [lerp(2.6, 0, k), lerp(1.9, -2, k) + 6 * k2, lerp(2.6, 2, k) + 2 * k2], 40);
    }
    return st;
  },
  look() { return 'saturate(1.18) brightness(1.02)'; },
  glow: 0.18,
  overlay(g, t, s, stage) {
    const T = coldT();
    // 倒数：屏幕中间 3、2、1（原版 /title 的样式）
    O.scrim(g, W / 2, H * 0.42 - 40, 300, 170, 0.8 * env(t, T.tCount, T.tBreak, 0.15, 0.2));
    for (let i = 0; i < 3; i++) {
      const t0 = T.tCount + i * 0.7;
      HUD.title(g, t, t0, t0 + 0.62, String(3 - i), null, { size: 220, color: ['#55ff55', '#ffff55', '#ff5555'][i] });
    }
    // 记分板：搭路开始出现；对手掉下去以后剩余玩家 2 → 1
    const aSb = env(t, T.tBridge, T.tTitle + 0.2, 0.25, 0.4);
    if (aSb > 0) HUD.scoreboard(g, '空岛战争', [], [['剩余玩家：', t < T.tKnock + 0.5 ? 2 : 1], ['击杀：', t < T.tKnock + 0.5 ? 2 : 3], ['模式：', '单挑']], { alpha: aSb });
    // 聊天栏：击杀消息
    if (t >= T.tFight && t < T.tTitle) HUD.chat(g, t, [{ t: T.tKnock + 0.5, life: 3.5, parts: [['Alex', '#55ffff'], [' 被 ', '#aaaaaa'], ['Steve', '#ff5555'], [' 打入了虚空', '#aaaaaa']] }], { bottom: 860 });
    // 片名：“空岛战争”；问到“为什么叫空岛”时，“空岛”两个字变成黄铜色，上面浮出一个问号
    const y = 450;
    O.scrim(g, W / 2, y + 40, 760, 250, 0.7 * env(t, T.tTitle, s.end + 1, 0.6, 0.3));
    const kWhy = E.inOutCubic(prog(t, T.tWhy, 0.6));
    const colA = kWhy > 0 ? `rgb(${lerp(239, 207, kWhy) | 0},${lerp(234, 174, kWhy) | 0},${lerp(224, 116, kWhy) | 0})` : O.COL.bone;
    O.filmText(g, t, T.tTitle, s.end + 1, '空岛', W / 2 - 150, y, { size: 150, weight: 900, spacing: 14, spread: 30, fin: 0.7, color: colA });
    O.filmText(g, t, T.tTitle + 0.1, s.end + 1, '战争', W / 2 + 150, y, { size: 150, weight: 900, spacing: 14, spread: 30, fin: 0.7 });
    O.kicker(g, 'SKY WARS', W / 2, y + 70, env(t, T.tTitle + 0.35, s.end + 1, 0.5, 0.3), { size: 28, spacing: 18, color: O.COL.bone });
    const kQ = E.outBack(prog(t, T.tWhy + 0.3, 0.35));
    if (kQ > 0) {
      g.save(); g.globalAlpha = clamp(prog(t, T.tWhy + 0.3, 0.12));
      g.translate(W / 2 - 150, y - 175); g.scale(kQ, kQ);
      O.txt(g, '？', 0, 0, { size: 96, family: O.FONT.serif, weight: 900, color: O.COL.brass, align: 'center' });
      g.restore();
    }
    // “赢家”：MC 样式的“胜利！”
    const aWin = env(t, T.tWide + 0.15, T.tTitle + 0.9, 0.15, 0.4);
    if (aWin > 0) {
      const k = E.outBack(prog(t, T.tWide + 0.15, 0.35));
      g.save(); g.globalAlpha = aWin; g.translate(W / 2, 250); g.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k);
      HUD.mcText(g, '胜利！', 0, 0, { size: 64, color: '#ffaa00', align: 'center' });
      g.restore();
    }
    // C05：“最早从哪来？”浮出两个更早的名字
    O.scrim(g, W / 2, 640, 560, 110, 0.6 * env(t, T.tOld + 0.1, s.end + 1, 0.5, 0.3));
    O.filmText(g, t, T.tOld + 0.2, s.end + 1, 'Skyblock？', W / 2 - 200, 650, { size: 56, weight: 600, spacing: 4, spread: 10, alpha: 0.92, fin: 0.45 });
    O.filmText(g, t, T.tOld + 0.42, s.end + 1, 'Sky Wars？', W / 2 + 200, 650, { size: 56, weight: 600, spacing: 4, spread: 10, alpha: 0.92, fin: 0.45 });
  },
};

// =================================================================== 1. 标题：月夜里一片浮岛，一只空着的玻璃笼悬在半空，镜头慢慢升起来
function titleWorld() {
  return once('title', () => {
    const st = new Stage({ preset: 'cine_moon', focus: [0, 0, -4], shadowSpan: 24, clouds: false });
    const v = new Voxels();
    for (const [x, y, z, r, sd] of [[0, 0, 0, 4, 1], [15, -2, -14, 4, 2], [-14, 1, -20, 4.5, 3], [26, 3, -40, 5, 4], [-28, -2, -46, 4, 5], [6, 5, -64, 6, 6]]) {
      island(v, x + 0.5, y, z + 0.5, r, 440 + sd);
      if (sd === 2 || sd === 6) tree(v, x + Math.round(r * 0.4), y + 1, z - Math.round(r * 0.3), 450 + sd, 4 + (sd % 2));
    }
    st.add(buildVoxelMesh(v));
    st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 4, 458, 0.25, (x, z) => Math.abs(x - 1) < 2 && Math.abs(z - 1) < 2).filter(d => d[3] === 0)));
    const chest = makeChest(); at(chest, 1.5, 1, 1.5, 0.5); st.add(chest);
    const cage = makeCage(Voxels, buildVoxelMesh, 8, 2, -5); st.add(cage);
    const lamp = lantern(st, 3.2, lampPost(st, 3.2, -0.6, 1.6) + 0.21, -0.6, { i: 5, size: 0.42, d: 9 });
    const motes = new Motes(200, [[-10, 0.5, -14], [10, 9, 12]], { color: '#d6e4ff', size: 0.05, opacity: 0.45, seed: 13 }); st.add(motes);
    const ms = [mistLayer({ y: -5, color: '#2f4256', opacity: 0.55 }), mistLayer({ y: -10, color: '#18222c', opacity: 0.9, repeat: 3, speed: 0.002 })];
    ms.forEach(m => st.add(m));
    return { st, lamp, motes, mists: ms, chest };
  });
}
SCENES.title = {
  cues(s) { return [{ t: s.start, sfx: 'score', name: 'title' }, { t: s.start + 0.02, sfx: 'boom' }]; },
  frame(t, s) {
    const S = titleWorld();
    S.lamp.set(candle(t, 3)); S.motes.update(t); S.mists.forEach(m => m.update(t)); S.chest.setOpen(0);
    const k = E.inOutSine(prog(t, s.start - 0.4, s.end - s.start + 0.8));
    S.st.look([lerp(3.4, 4.6, k), lerp(1.8, 3.0, k), lerp(12.5, 15.5, k)], [lerp(-1.5, -1.0, k), lerp(5.4, 5.0, k), -22], 34);
    return S.st;
  },
  overlay(g, t, s) {
    const a = env(t, s.start + 0.3, s.end, 0.6, 0.45);
    O.scrim(g, W / 2, 440, 820, 220, 0.7 * a);
    O.kicker(g, 'MINECRAFT  ·  MINIGAME ORIGINS', W / 2, 330, a, { size: 22, spacing: 9 });
    O.filmText(g, t, s.start + 0.45, s.end, '我的世界小游戏起源', W / 2, 432, { size: 96, weight: 900, spacing: 10, spread: 26, fout: 0.45 });
    O.rule(g, W / 2, 476, 560, E.inOutCubic(prog(t, s.start + 1.0, 0.9)), a);
    O.filmText(g, t, s.start + 1.25, s.end, '第二期 · 空岛战争', W / 2, 542, { size: 44, weight: 600, spacing: 12, spread: 14, color: O.COL.brass, fout: 0.45 });
  },
};

// =================================================================== 2. Skyblock（2011）
// 虚空里只有一座 L 形小岛：一棵树、一个箱子、一个人 → “2011.09 · Noobcrew 发布 Skyblock” → 标出树、箱子、脚下的虚空
// → 他站在岛边往下看 → “空岛生存”。下一场开头（K01）远处又浮上来一座一样的岛，岛上站着另一个人
function skyblockWorld() {
  return once('skyblock', () => {
    const st = new Stage({ preset: 'cine_void', focus: [0, 0, 0], shadowSpan: 12, clouds: false });
    const v = new Voxels();
    const I = lIsland(v, -3, 0, -3, 0);
    tree(v, I.tree[0], 1, I.tree[1], 470, 4);
    st.add(buildVoxelMesh(v));
    const chest = makeChest(); at(chest, I.chest[0] + 0.5, 1, I.chest[1] + 0.5, Math.PI); st.add(chest);
    const steve = makePlayer({ classic: 'steve' }); st.add(steve);
    // 第二座岛（K01）：从远处的虚空里升上来
    const v2 = new Voxels(); const I2 = lIsland(v2, 0, 0, 0, 2); tree(v2, I2.tree[0], 1, I2.tree[1], 471, 4);
    const isl2 = new THREE.Group(); isl2.add(buildVoxelMesh(v2)); st.add(isl2);
    const alex = makePlayer({ classic: 'alex' }); isl2.add(alex.group); at(alex, I2.corner[0] + 0.5, 1, I2.corner[1] + 0.5, -0.6);
    const motes = new Motes(220, [[-14, -8, -14], [14, 10, 14]], { color: '#c9d8ff', size: 0.045, opacity: 0.5, seed: 17 }); st.add(motes);
    return { st, I, chest, steve, isl2, alex, motes };
  });
}
function skyT() {
  return { tCard: L('S02').start - 0.1, tPins: L('S03').start - 0.12, tEdge: L('S04').start - 0.12, tName: L('S05').start - 0.12 };
}
SCENES.skyblock = {
  year: 2011,
  cuts() { const T = skyT(); return [T.tPins, T.tEdge, T.tName]; },
  cues(s) {
    const T = skyT();
    return [{ t: s.start, sfx: 'score', name: 'skyblock' }, { t: wordTime('S03', '一棵树'), sfx: 'pluck' }, { t: wordTime('S03', '一个箱子'), sfx: 'pluck' }, { t: T.tName + 0.3, sfx: 'swell', dur: 1.4 }];
  },
  frame(t, s) {
    const T = skyT(), S = skyblockWorld(), st = S.st;
    S.motes.update(t); S.chest.setOpen(0); S.isl2.visible = false;
    const [cx, cz] = [S.I.chest[0] + 0.5, S.I.chest[1] + 0.5];
    if (t < T.tEdge) { at(S.steve, -0.5, 1, -1.5, 0.6); S.steve.pose({ look: [Math.sin(t * 0.5) * 0.4, 0.1] }); }
    else { at(S.steve, 2.72, 1, -2.55, Math.PI / 2); S.steve.pose({ look: [0, 0.75] }); }
    if (t < T.tCard) {
      // 很远很远：虚空里一个小点，慢慢推近
      const k = E.inOutSine(prog(t, s.start, T.tCard - s.start + 0.5));
      st.look([lerp(26, 17, k), lerp(9, 6.5, k), lerp(34, 23, k)], [-0.5, lerp(2.4, 2.6, k), -0.5], lerp(26, 30, k));
    } else if (t < T.tPins) {
      // 绕着岛慢慢转，岛在画面右边，左边留给日期栏
      const a = lerp(0.55, 0.95, E.inOutSine(prog(t, T.tCard, T.tPins - T.tCard)));
      st.look([Math.sin(a) * 20, 8.0, Math.cos(a) * 20], [-4.2, 2.4, 0], 34);
    } else if (t < T.tEdge) {
      // 正面中景：树在左、箱子在右
      const k = E.inOutSine(prog(t, T.tPins, T.tEdge - T.tPins));
      st.look([lerp(6.6, 5.8, k), lerp(7.6, 7.2, k), lerp(16.5, 15.2, k)], [0.4, 1.9, -1.0], 40);
    } else if (t < T.tName) {
      // 他站在岛边往下看：从他身后越过肩膀，看脚下什么都没有
      const k = E.inOutSine(prog(t, T.tEdge, T.tName - T.tEdge));
      st.look([lerp(10.5, 11.5, k), lerp(-2.2, -2.8, k), lerp(4.5, 5.5, k)], [2.4, lerp(0.9, 0.5, k), -2.2], 34);
    } else {
      // 拉远：一座小岛悬在虚空里，上面写“空岛生存”
      const k = E.outCubic(prog(t, T.tName, s.end - T.tName + 0.5));
      st.look([lerp(8, 15, k), lerp(3, 4, k), lerp(9, 17, k)], [0, lerp(3.5, 4.5, k), 0], 34);
    }
    return st;
  },
  overlay(g, t, s, stage) {
    const T = skyT();
    if (t >= T.tCard && t < T.tPins) dateline(g, t, T.tCard + 0.1, T.tPins + 0.1, { kicker: 'MINECRAFT FORUM', date: '2011.09', caption: '地图作者 Noobcrew 发布 Skyblock' });
    if (t >= T.tPins && t < T.tEdge) {
      const S = skyblockWorld();
      const [tx, ty] = project(stage, S.I.tree[0] + 0.5, 3.4, S.I.tree[1] + 0.5);
      pin(g, t, wordTime('S03', '一棵树') - 0.1, T.tEdge, tx, ty, '一棵树', 'ONE TREE', { dx: -120, dy: -80, len: 170 });
      const [cx, cy] = project(stage, S.I.chest[0] + 0.5, 1.5, S.I.chest[1] + 0.5);
      pin(g, t, wordTime('S03', '一个箱子') - 0.1, T.tEdge, cx, cy, '一个箱子', 'ONE CHEST', { dx: 120, dy: -90, len: 180 });
      const [vx, vy] = project(stage, 3.2, -2.6, 0.4);
      pin(g, t, wordTime('S03', '虚空') - 0.1, T.tEdge, vx, vy, '虚空', 'THE VOID', { dx: 140, dy: 50, len: 120, size: 34 });
    }
    if (t >= T.tName) {
      O.scrim(g, W / 2, 330, 640, 170, env(t, T.tName + 0.2, s.end + 0.3, 0.6, 0.3));
      bigWord(g, t, T.tName + 0.3, s.end + 0.3, '空岛生存', W / 2, 350, { size: 110, kicker: 'SKYBLOCK' });
    }
  },
};

// =================================================================== 3. 名字（2012–2013）
// K01：虚空里又浮上来一座一样的小岛，岛上站着另一个人（“打起来”）
// K02：黄昏里一座带床的岛 → “2012 · 同名地图 Sky Wars” → 作者自己的说法：更像起床战争
// K03：时间线，2013 亮起来：能找到的最早源头
function bedWorld() {
  return once('bed2012', () => {
    const st = new Stage({ preset: 'cine_side', focus: [0, 0, 0], shadowSpan: 16, clouds: false });
    const v = new Voxels();
    island(v, 0.5, 0, 0.5, 4.4, 480); island(v, 20.5, -1, -14.5, 4, 481); island(v, -18.5, 2, -26.5, 5, 482);
    tree(v, -2, 1, -2, 483, 4);
    st.add(buildVoxelMesh(v));
    const bed = makeBed('red'); at(bed, 1.5, 1, 1, 0.3); st.add(bed);
    const p = makePlayer({ classic: 'steve_hoodie', armor: 'red' }); at(p, 3.3, 1, -0.6, -0.9); st.add(p);
    const ms = [mistLayer({ y: -8, color: '#b88468', opacity: 0.5 }), mistLayer({ y: -14, color: '#46323e', opacity: 0.85, repeat: 3, speed: 0.002 })];
    ms.forEach(m => st.add(m));
    return { st, p, mists: ms };
  });
}
function nameT() { return { tBed: L('K02').start - 0.12, tSaid: wordTime('K02', '可按') - 0.05, tLine: L('K03').start - 0.12 }; }
SCENES.name = {
  cuts() { const T = nameT(); return [T.tBed, T.tLine]; },
  cues(s) {
    const T = nameT();
    return [{ t: s.start, sfx: 'score', name: 'forum' }, { t: s.start + 0.4, sfx: 'rise' }, { t: wordTime('K02', 'Sky Wars'), sfx: 'pluck' }, { t: T.tSaid + 0.2, sfx: 'click' }, { t: T.tLine, sfx: 'score', name: 'source' }];
  },
  frame(t, s) {
    const T = nameT();
    if (t < T.tBed) {
      const S = skyblockWorld(), st = S.st;
      S.motes.update(t); S.chest.setOpen(0);
      at(S.steve, 1.5, 1, -2.0, 2.3); S.steve.pose({ look: [0, -0.05] });
      // 远处的第二座岛从下面升上来
      const k = E.outCubic(prog(t, s.start + 0.1, 1.8));
      S.isl2.visible = true; S.isl2.position.set(12, lerp(-26, 0, k), -16); S.isl2.rotation.y = 0;
      S.alex.pose({ look: [0, 0] });
      const kc = E.inOutSine(prog(t, s.start, T.tBed - s.start));
      st.look([lerp(5.5, 7.0, kc), lerp(5.0, 5.6, kc), lerp(21, 23, kc)], [lerp(7.5, 8.0, kc), lerp(0.5, 1.2, kc), -6.5], 40);
      return st;
    }
    const S = bedWorld(), st = S.st;
    S.mists.forEach(m => m.update(t)); S.p.pose({ look: [Math.sin(t * 0.7) * 0.3, 0] });
    const k = E.inOutSine(prog(t, T.tBed, s.end - T.tBed));
    const a = lerp(0.95, 0.6, k);
    st.look([1.5 + Math.sin(a) * 14, 5.2, 1 + Math.cos(a) * 14], [-3.2, 1.0, 0], 34);
    return st;
  },
  blur(t) { return t >= nameT().tLine ? 1 : 0; },
  overlay(g, t, s) {
    const T = nameT();
    if (t >= T.tBed && t < T.tLine) {
      dateline(g, t, T.tBed + 0.1, T.tSaid + 0.2, { kicker: 'PLANET MINECRAFT · 同名地图', date: '2012', caption: '一张叫 Sky Wars 的对战地图', y: 400 });
      quoteCard(g, t, T.tSaid + 0.1, T.tLine + 0.1, 150, 300, 900, '作者自己的说法 · 大意', '“它本质上就是一张起床战争地图。”', { note: '原帖为英文' });
    }
    if (t >= T.tLine) timeline(g, t, T.tLine + 0.1, s.end + 0.3, 2013, '今天这套空岛战争 · 能找到的最早源头');
  },
};

// =================================================================== 4. Skyblock Warriors（2013）
// 黄昏侧光：四座 L 形空岛在东南西北，各站两个队伍颜色的人；中岛三个箱子；四角四座小岛
// W01 俯瞰 + 日期栏 + “四座空岛 · 四支队伍 · 一个赢家”；W02 四条路一起搭向中岛，一个人被打下去
// W03 空岛生存 + PvP；W04 / W05 作者在论坛上的两句话
const WTEAM = [['red', 0, -15], ['blue', 15, 0], ['green', 0, 15], ['yellow', -15, 0]];
function warriorsWorld() {
  return once('warriors', () => {
    const st = new Stage({ preset: 'cine_side', focus: [0, 0, 0], shadowSpan: 26, clouds: false });
    const v = new Voxels();
    island(v, 0.5, 0, 0.5, 4.6, 500, { depth: 6 });
    for (const [x, z] of [[-11, -11], [11, -11], [11, 11], [-11, 11]]) island(v, x + 0.5, 0, z + 0.5, 2.2, 501 + x + z, { depth: 3 });
    const teams = WTEAM.map(([team, cx, cz], i) => {
      // 每队一座 L 形空岛；离中岛最近的那一格放一块队伍颜色的羊毛，路就从这里搭出去
      const I = lIsland(v, cx - 3, 0, cz - 3, [3, 0, 1, 2][i]);
      tree(v, I.tree[0], 1, I.tree[1], 510 + i, 4);
      let near = null;
      for (let x = cx - 4; x <= cx + 4; x++) for (let z = cz - 4; z <= cz + 4; z++) if (v.get(x, 0, z) === 'grass' && (!near || Math.abs(x) + Math.abs(z) < Math.abs(near[0]) + Math.abs(near[1]))) near = [x, z];
      v.set(near[0], 1, near[1], 'wool_' + team);
      return { team, cx, cz, I, near };
    });
    // 往中岛的四条路：从离中岛最近的那一格沿直线搭过去，碰到中岛为止
    const paths = teams.map(({ cx, cz, near }) => {
      const dx = -Math.sign(cx), dz = -Math.sign(cz), cells = [];
      let x = near[0] + dx, z = near[1] + dz;
      while (!v.get(x, 0, z) && cells.length < 20) { cells.push([x, z]); x += dx; z += dz; }
      return cells;
    });
    st.add(buildVoxelMesh(v));
    const bridges = paths.map((cells, i) => cells.map(([x, z]) => { const m = blockMesh('wool_' + WTEAM[i][0], 1); m.position.set(x + 0.5, 0.5, z + 0.5); m.visible = false; st.add(m); return m; }));
    const chests = [[-1, -2, 0], [2, 1, Math.PI / 2], [-2, 2, Math.PI]].map(([x, z, ry]) => { const c = makeChest(); at(c, x + 0.5, 1, z + 0.5, ry); st.add(c); return c; });
    teams.forEach(tm => { const c = makeChest(); at(c, tm.I.chest[0] + 0.5, 1, tm.I.chest[1] + 0.5, Math.atan2(-tm.cx, -tm.cz)); st.add(c); });
    const players = teams.flatMap((tm, i) => [0, 1].map(j => {
      const p = makePlayer({ classic: ['steve', 'alex', 'steve_white', 'alex_blue', 'steve_hoodie', 'steve_red', 'steve', 'alex'][i * 2 + j], armor: tm.team });
      st.add(p); return { p, tm, i, j };
    }));
    const motes = new Motes(160, [[-20, 0.8, -20], [20, 7, 20]], { color: '#ffc890', size: 0.05, opacity: 0.45, seed: 31 }); st.add(motes);
    const ms = [mistLayer({ y: -8, color: '#b88468', opacity: 0.5 }), mistLayer({ y: -14, color: '#46323e', opacity: 0.85, repeat: 3, speed: 0.002 })];
    ms.forEach(m => st.add(m));
    return { st, teams, paths, bridges, chests, players, motes, mists: ms };
  });
}
function warT() {
  return {
    tTop: L('W02').start - 0.12, tEq: L('W03').start - 0.12, tQ1: L('W04').start - 0.12, tQ2: L('W05').start - 0.12,
    tBuild: wordTime('W02', '搭路') - 0.1, tGear: wordTime('W02', '抢装备') - 0.05, tFall: wordTime('W02', '打下虚空') - 0.15,
  };
}
SCENES.warriors = {
  year: 2013,
  cuts() { const T = warT(); return [T.tTop, T.tEq, T.tQ1]; },
  cues(s) {
    const T = warT(), c = [{ t: s.start, sfx: 'score', name: 'duel' }];
    for (const w of ['四座空岛', '四支队伍', '一个赢家']) c.push({ t: wordTime('W01', w), sfx: 'pluck' });
    for (let i = 0; i < 6; i++) c.push({ t: T.tBuild + 0.1 + i * 0.22, sfx: 'place' });
    c.push({ t: T.tFall, sfx: 'hit' }, { t: T.tFall + 0.2, sfx: 'fall' });
    c.push({ t: T.tEq, sfx: 'score', name: 'forum' }, { t: wordTime('W03', 'PvP') - 0.1, sfx: 'pop' });
    c.push({ t: T.tQ1 + 0.1, sfx: 'click' }, { t: T.tQ2 + 0.1, sfx: 'click' });
    return c;
  },
  frame(t, s) {
    const T = warT(), S = warriorsWorld(), st = S.st;
    S.motes.update(t); S.mists.forEach(m => m.update(t)); S.chests.forEach(c => c.setOpen(0));
    // 四条路：W02 “搭路”起同时往中岛搭（每条路各自匀速）
    S.bridges.forEach(list => list.forEach((m, k) => { const kk = prog(t, T.tBuild + 0.1 + k * (1.6 / list.length), 0.08); m.visible = kk > 0; m.scale.setScalar(0.7 + 0.3 * E.outBack(kk)); }));
    S.players.forEach(({ p, tm, i, j }) => {
      const [cx, cz] = tm.near, dir = [-Math.sign(tm.cx), -Math.sign(tm.cz)], ry = Math.atan2(dir[0], dir[1]);
      // 每队第一个人沿路往中岛走；第二个人守在岛上
      if (j === 0 && t > T.tBuild) {
        const n = S.paths[i].length, k = clamp((t - T.tBuild - 0.1) / 1.6);
        at(p, cx + 0.5 + dir[0] * (k * n - 0.3), 1, cz + 0.5 + dir[1] * (k * n - 0.3), ry);
        p.pose({ walk: t * 9, walkAmt: k < 1 ? 0.6 : 0, look: [0, 0.3] });
        // 黄队那个人在中岛边上被打下虚空
        if (i === 3 && t > T.tFall) {
          const u = t - T.tFall;
          p.group.position.x -= u * 2.5; p.group.position.y = 1 + 2.2 * u - 7 * u * u; p.group.rotation.z = Math.min(1.5, u * 1.5);
        }
      } else {
        at(p, cx + 0.5 + (j ? dir[1] : 0) * 1.2 - dir[0] * 0.8, 1, cz + 0.5 + (j ? -dir[0] : 0) * 1.2 - dir[1] * 0.8, ry);
        p.pose({ look: [Math.sin(t * 0.8 + i) * 0.35, 0] });
      }
    });
    if (t < T.tTop) {
      // 斜上方俯瞰，镜头慢慢转
      const a = 0.6 + 0.25 * E.inOutSine(prog(t, s.start, T.tTop - s.start));
      st.look([Math.sin(a) * 36, 22, Math.cos(a) * 36], [0, -2, 0], 40);
    } else if (t < T.tEq) {
      // 战术俯视：四条路一起往中间搭
      const k = E.inOutSine(prog(t, T.tTop, T.tEq - T.tTop));
      st.look([lerp(-1, 1, k), 60, lerp(12, 11, k)], [0.5, 0, 0.5], 40);
    } else {
      const a = 2.2 + 0.4 * E.inOutSine(prog(t, T.tEq, s.end - T.tEq));
      st.look([Math.sin(a) * 30, 14, Math.cos(a) * 30], [0, 0, 0], 40);
    }
    return st;
  },
  blur(t) { return t >= warT().tEq ? 1 : 0; },
  overlay(g, t, s, stage) {
    const T = warT();
    if (t < T.tTop) {
      dateline(g, t, s.start + 0.2, wordTime('W01', '四座空岛') - 0.1, { kicker: 'PLANET MINECRAFT · SWIPESHOT', date: '2013.03', caption: '发布 Skyblock Warriors', y: 420 });
      const t0 = wordTime('W01', '四座空岛') - 0.15, aS = env(t, t0, T.tTop + 0.1, 0.5, 0.3);
      O.scrim(g, W / 2, 340, 820, 210, aS); O.scrim(g, W / 2, 340, 620, 150, aS);
      O.filmText(g, t, t0, T.tTop + 0.1, 'Skyblock Warriors', W / 2, 330, { size: 104, weight: 900, spacing: 4, spread: 16, fout: 0.3 });
      [['四座空岛', -330], ['四支队伍', 0], ['一个赢家', 330]].forEach(([w, dx]) => {
        O.filmText(g, t, wordTime('W01', w) - 0.05, T.tTop + 0.1, w, W / 2 + dx, 420, { size: 40, weight: 600, spacing: 6, spread: 10, fin: 0.5, blurIn: 5, color: O.COL.brass, fout: 0.3 });
      });
      O.kicker(g, '4 SKYBLOCKS  ·  4 TEAMS  ·  1 WINNER', W / 2, 468, env(t, wordTime('W01', '一个赢家') + 0.2, T.tTop + 0.1, 0.5, 0.3), { size: 20, spacing: 8, color: O.COL.bone });
    } else if (t < T.tEq) {
      const S = warriorsWorld();
      // 三个标注：搭路（红队的路）、抢装备（中岛的箱子）、打下虚空（黄队掉下去的那个人）
      const rp = S.paths[0][Math.floor(S.paths[0].length / 2)] || [0, -9], [bx, by] = project(stage, rp[0] + 0.5, 1, rp[1] + 0.5);
      pin(g, t, T.tBuild, T.tEq, bx, by, '搭路', 'BRIDGE', { dx: 120, dy: -90, len: 130, size: 34 });
      const [cx, cy] = project(stage, 2.5, 1.5, 1.5);
      pin(g, t, T.tGear, T.tEq, cx, cy, '抢装备', 'LOOT', { dx: 170, dy: 40, len: 150, size: 34 });
      const fp = S.players[6].p.group.position, [fx, fy] = project(stage, fp.x, Math.max(fp.y, -6) + 1, fp.z);
      pin(g, t, T.tFall + 0.2, T.tEq, fx, fy, '打下虚空', 'KNOCKED OFF', { dx: -150, dy: -100, len: 190, size: 34 });
    } else if (t < T.tQ1) {
      // 空岛生存 + PvP
      O.filmText(g, t, T.tEq + 0.15, T.tQ1 + 0.1, '空岛生存', W / 2 - 250, 520, { size: 96, weight: 900, spacing: 6, spread: 12, fout: 0.3 });
      O.kicker(g, 'SKYBLOCK', W / 2 - 250, 580, env(t, T.tEq + 0.4, T.tQ1 + 0.1, 0.5, 0.3), { size: 22, spacing: 8 });
      O.filmText(g, t, wordTime('W03', '改成了') - 0.1, T.tQ1 + 0.1, '+', W / 2 + 10, 510, { size: 80, weight: 600, spacing: 0, spread: 0, color: O.COL.brass, fout: 0.3 });
      O.filmText(g, t, wordTime('W03', 'PvP') - 0.1, T.tQ1 + 0.1, 'PvP', W / 2 + 230, 520, { size: 96, weight: 900, spacing: 6, spread: 12, fout: 0.3 });
      O.kicker(g, '玩家对战', W / 2 + 230, 580, env(t, wordTime('W03', 'PvP') + 0.2, T.tQ1 + 0.1, 0.5, 0.3), { size: 22, spacing: 8 });
    } else {
      quoteCard(g, t, T.tQ1 + 0.1, s.end + 0.2, 220, 230, 1000, 'SwipeShot · 2013.04 · Bukkit 论坛 · 大意', '“这张图上了 Reddit 我的世界版块的首页，一些挺有名的 YouTube 作者也拍了视频。”', { size: 40 });
      quoteCard(g, t, T.tQ2 + 0.05, s.end + 0.2, 700, 560, 980, '同一个帖子', '“有没有人，能把它做成服务器插件？”', { size: 42, note: '原帖为英文' });
    }
  },
};

// =================================================================== 5. SkyWars 插件（2013）
// 模糊的空岛做底，一张“说明文件”卡片（README 原文）→ 那一句话亮起来，下面是中文 → “Skyblock Warriors”收拢成“SkyWars”
// → P04：远处一张又一张空岛战争地图冒出来（谁都能开一局）
const README = [['SkyWars', 0], ['=======', 0], ['SkyWars bukkit plugin', 0], ['Plugin for automating the Skyblock Warriors map!', 1], ['Download will be posted shortly.', 0]];
function manyWorld() {
  return once('many', () => {
    const st = new Stage({ preset: 'cine_gold', focus: [0, 0, -20], shadowSpan: 40, clouds: false });
    const R = rng(540), maps = [];
    for (let i = 0; i < 22; i++) {
      const v = new Voxels();
      island(v, 0.5, 0, 0.5, 1.8, 541 + i, { depth: 3 });
      const n = 5 + (i % 4);
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; island(v, Math.round(Math.cos(a) * 6) + 0.5, 0, Math.round(Math.sin(a) * 6) + 0.5, 1.1, 560 + i * 9 + k, { depth: 2 }); }
      const grp = new THREE.Group(); grp.add(buildVoxelMesh(v));
      const x = i === 0 ? 0 : (R() - 0.5) * 110, z = i === 0 ? 0 : -8 - R() * 70, y = i === 0 ? 0 : -6 + R() * 14;
      grp.position.set(x, y, z); grp.rotation.y = R() * 6; st.add(grp);
      maps.push({ grp, d: i === 0 ? 0 : 0.15 + R() * 0.85 });
    }
    const ms = [mistLayer({ y: -10, color: '#e8c9a0', opacity: 0.4, size: 700 }), mistLayer({ y: -18, color: '#5a4a50', opacity: 0.85, repeat: 3, speed: 0.002, size: 700 })];
    ms.forEach(m => st.add(m));
    return { st, maps, mists: ms };
  });
}
function plugT() { return { tLine: wordTime('P02', '这是') - 0.1, tShort: L('P03').start - 0.12, tMany: L('P04').start - 0.12 }; }
SCENES.plugin = {
  year: 2013,
  cuts() { const T = plugT(); return [{ t: T.tMany, style: 'dissolve' }]; },
  cues(s) {
    const T = plugT(), c = [{ t: s.start, sfx: 'score', name: 'plugin' }];
    for (let i = 0; i < README.length; i++) c.push({ t: s.start + 0.9 + i * 0.16, sfx: 'tick' });
    c.push({ t: T.tLine, sfx: 'pluck' }, { t: T.tShort + 0.6, sfx: 'whoosh' }, { t: T.tShort + 1.2, sfx: 'ding' });
    c.push({ t: T.tMany, sfx: 'score', name: 'bloom' });
    const S = manyWorld();
    S.maps.forEach(m => { if (m.d > 0) c.push({ t: T.tMany + 0.4 + m.d * 2.6, sfx: 'pop' }); });
    return c;
  },
  frame(t, s) {
    const T = plugT();
    if (t < T.tMany) {
      const S = warriorsWorld(), st = S.st;
      S.motes.update(t); S.mists.forEach(m => m.update(t));
      S.bridges.forEach(list => list.forEach(m => { m.visible = false; }));
      const a = 2.6 + 0.5 * E.inOutSine(prog(t, s.start, T.tMany - s.start));
      st.look([Math.sin(a) * 30, 15, Math.cos(a) * 30], [0, 0, 0], 40);
      return st;
    }
    const S = manyWorld(), st = S.st;
    S.mists.forEach(m => m.update(t));
    S.maps.forEach(({ grp, d }) => { const k = d === 0 ? 1 : E.outBack(prog(t, T.tMany + 0.4 + d * 2.6, 0.6)); grp.visible = k > 0.01; grp.scale.setScalar(Math.max(0.001, k)); });
    const k = E.inOutSine(prog(t, T.tMany - 0.4, s.end - T.tMany + 0.4));
    st.look([lerp(6, 10, k), lerp(9, 30, k), lerp(16, 52, k)], [0, lerp(0, -2, k), lerp(-2, -26, k)], 40);
    return st;
  },
  blur(t) { return t < plugT().tMany ? 1 : 0; },
  overlay(g, t, s) {
    const T = plugT();
    if (t < T.tShort + 0.3) {
      dateline(g, t, s.start + 0.1, T.tLine - 0.1, { kicker: 'GITHUB · 开源插件', date: '2013.07', caption: '一个叫 SkyWars 的插件开始编写', y: 330 });
      // README 卡片：像素字体，第四行就是那句说明
      const a = env(t, s.start + 0.8, T.tShort + 0.3, 0.5, 0.35);
      if (a > 0) {
        const x = 560, y = 430, w = 1100, h = 330;
        g.save(); g.globalAlpha = a;
        g.fillStyle = 'rgba(10,12,16,0.82)'; g.fillRect(x, y, w, h);
        g.strokeStyle = 'rgba(239,234,224,0.18)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        O.kicker(g, 'README.md · 2013.08.07', x + 40, y + 44, 1, { align: 'left', size: 20, spacing: 4, color: O.COL.brass });
        const kL = E.inOutCubic(prog(t, T.tLine, 0.6));
        README.forEach(([line, hot], i) => {
          const ly = y + 100 + i * 44, ai = prog(t, s.start + 0.9 + i * 0.16, 0.25);
          if (hot && kL > 0) { g.fillStyle = `rgba(207,174,116,${0.22 * kL})`; g.fillRect(x + 30, ly - 32, (w - 60) * kL, 44); }
          HUD.mcText(g, line, x + 44, ly, { size: 26, color: hot ? '#ffffff' : '#bdbdbd', alpha: ai });
        });
        g.restore();
        O.filmText(g, t, T.tLine + 0.2, T.tShort + 0.3, '让 Skyblock Warriors 这张图自动运行的插件', x + w / 2, y + h + 64, { size: 36, weight: 600, spacing: 3, spread: 6, fin: 0.6, blurIn: 5 });
      }
    }
    if (t >= T.tShort && t < T.tMany + 0.4) {
      // “Skyblock Warriors”→“SkyWars”：中间的 block 和 rior 淡出、缩没，剩下的字母往中间靠拢
      const a = env(t, T.tShort + 0.1, T.tMany + 0.4, 0.4, 0.4), k = E.inOutCubic(prog(t, T.tShort + 0.6, 0.9));
      const parts = [['Sky', 1], ['block ', 0], ['War', 1], ['rior', 0], ['s', 1]];
      const size = 120, y = 520;
      O.setFont(g, size, O.FONT.serif, 900);
      const ws = parts.map(([p, keep]) => g.measureText(p).width * (keep ? 1 : 1 - k));
      let x = W / 2 - ws.reduce((m, v) => m + v, 0) / 2;
      g.save(); g.globalAlpha = a;
      parts.forEach(([p, keep], i) => {
        if (keep || k < 0.98) O.txt(g, p, x, y, { size, family: O.FONT.serif, weight: 900, color: keep ? O.COL.bone : O.COL.brass, alpha: keep ? 1 : 1 - k, shadowBlur: 24 });
        x += ws[i];
      });
      g.restore();
      O.kicker(g, 'Skyblock Warriors 的缩写', W / 2, y + 80, env(t, T.tShort + 1.2, T.tMany + 0.4, 0.5, 0.4), { size: 26, spacing: 8, color: O.COL.brass });
    }
  },
};

// =================================================================== 6. Hypixel（2015）
// 金色下午的一张大地图 → “2015.06 · Hypixel 上线空岛战争”（据说开发了一个多星期）→ 外圈又升起一圈岛：超级模式
// → “约 190 万 · 每月玩家（2015.09）”→ 自家岛先开箱、中岛装备最好
function hypixelWorld() {
  return once('hypixel', () => {
    const st = new Stage({ preset: 'cine_gold', focus: [0, 0, 0], shadowSpan: 40, clouds: false });
    const v = new Voxels();
    const spots = skywarsMap(v, { seed: 600 });
    st.add(buildVoxelMesh(v));
    // 超级模式：外圈 12 座岛，各自是一个组，从下面升上来
    const mega = Array.from({ length: 12 }, (_, i) => {
      const a = i / 12 * Math.PI * 2 + 0.26, x = Math.round(Math.cos(a) * 31), z = Math.round(Math.sin(a) * 31);
      const vv = new Voxels(); island(vv, 0.5, 0, 0.5, 3.0, 620 + i, { depth: 5 });
      if (i % 3 === 0) tree(vv, 1, 1, -1, 640 + i, 4);
      const grp = new THREE.Group(); grp.add(buildVoxelMesh(vv)); grp.position.set(x, 0, z); st.add(grp);
      return grp;
    });
    const home = spots[0], hc = makeChest(); at(hc, home.x + 1.5, 1, home.z + 0.5, Math.PI); st.add(hc);
    spots.slice(1).forEach(s0 => { const c = makeChest(); at(c, s0.x + 0.5, 1, s0.z + 0.5, -s0.a - Math.PI / 2); st.add(c); });
    const mids = MID_CHESTS.map(([x, z, ry]) => { const c = makeChest(); at(c, x + 0.5, 1, z + 0.5, ry); st.add(c); return c; });
    const glows = MID_CHESTS.map(([x, z]) => { const gl = makeGlow('#ffd36a', 2.6, 0); gl.position.set(x + 0.5, 1.6, z + 0.5); st.add(gl); return gl; });
    // 玩家：每座岛上两三个人
    const R = rng(650), crowdSpots = [];
    spots.forEach((s0, i) => { for (let k = 0; k < 2 + (i % 2); k++) crowdSpots.push([s0.x + 0.5 + (R() - 0.5) * 3, 1, s0.z + 0.5 + (R() - 0.5) * 3, -s0.a - Math.PI / 2 + (R() - 0.5), ['steve', 'alex', 'steve_hoodie', 'steve_white', 'alex_blue', 'steve_red'][(i + k) % 6]]); });
    for (let k = 0; k < 4; k++) crowdSpots.push([(R() - 0.5) * 6, 1, 2 + R() * 2.5, R() * 6, ['steve', 'alex', 'steve_suit', 'alex_blue'][k]]);
    const crowd = makeCrowd(crowdSpots, 31); st.add(crowd);
    const ms = [mistLayer({ y: -9, color: '#f0d0a0', opacity: 0.4, size: 700 }), mistLayer({ y: -16, color: '#6a5560', opacity: 0.8, repeat: 3, speed: 0.002, size: 700 })];
    ms.forEach(m => st.add(m));
    return { st, spots, mega, hc, mids, glows, crowd, mists: ms };
  });
}
function hypT() {
  return { tMega: L('H02').start - 0.12, tCount: L('H03').start - 0.12, tRule: L('H04').start - 0.12, tMid: wordTime('H04', '中岛') - 0.1, tTop: wordTime('H04', '空岛战争很快') - 0.1 };
}
SCENES.hypixel = {
  year: 2015,
  cuts() { const T = hypT(); return [T.tCount, T.tRule]; },
  cues(s) {
    const T = hypT(), c = [{ t: s.start, sfx: 'score', name: 'hypixel' }];
    for (let i = 0; i < 12; i++) c.push({ t: T.tMega + 0.5 + i * 0.12, sfx: 'place' });
    c.push({ t: T.tCount + 0.2, sfx: 'count' }, { t: T.tRule, sfx: 'score', name: 'hypixel2' }, { t: T.tRule + 0.3, sfx: 'chest' }, { t: T.tMid + 0.2, sfx: 'chest' }, { t: T.tTop, sfx: 'ding' });
    return c;
  },
  frame(t, s) {
    const T = hypT(), S = hypixelWorld(), st = S.st;
    S.mists.forEach(m => m.update(t));
    S.mega.forEach((grp, i) => { const k = E.outCubic(prog(t, T.tMega + 0.5 + i * 0.12, 0.9)); grp.visible = k > 0.01; grp.position.y = (1 - k) * -14; });
    S.crowd.update(t, () => 1, 0.04);
    S.hc.setOpen(E.outCubic(prog(t, T.tRule + 0.3, 0.35)));
    S.mids.forEach(c => c.setOpen(E.outCubic(prog(t, T.tMid + 0.2, 0.35))));
    S.glows.forEach(gl => { gl.material.opacity = 0.65 * E.outCubic(prog(t, T.tMid + 0.3, 0.5)) * (0.85 + 0.15 * Math.sin(t * 3)); });
    if (t < T.tMega) {
      const a = 0.35 + 0.3 * E.inOutSine(prog(t, s.start, T.tMega - s.start));
      st.look([Math.sin(a) * 40, 20, Math.cos(a) * 40], [0, -1, 0], 40);
    } else if (t < T.tCount) {
      // 超级模式：镜头往上、往后退，让外圈的岛进画
      const k = E.inOutSine(prog(t, T.tMega, T.tCount - T.tMega));
      const a = 0.65 + 0.2 * k;
      st.look([Math.sin(a) * lerp(40, 62, k), lerp(20, 36, k), Math.cos(a) * lerp(40, 62, k)], [0, -2, 0], 40);
    } else if (t < T.tRule) {
      const k = E.inOutSine(prog(t, T.tCount, T.tRule - T.tCount));
      st.look([lerp(-12, -9, k), lerp(9, 8, k), lerp(26, 24, k)], [0, 0.5, 6], 36);
    } else if (t < T.tTop) {
      // 自家岛在近处、中岛在后面，一个镜头里两处都标出来
      const k = E.inOutSine(prog(t, T.tRule, T.tTop - T.tRule));
      st.look([lerp(4.5, 3.5, k), lerp(7.0, 8.0, k), lerp(27, 26, k)], [lerp(0.8, 0.6, k), 0.8, lerp(9.0, 8.0, k)], 40);
    } else {
      const k = E.inOutSine(prog(t, T.tTop, s.end - T.tTop + 0.4));
      st.look([lerp(8, 26, k), lerp(9, 24, k), lerp(14, 34, k)], [0, lerp(0.8, -1, k), 0], 40);
    }
    return st;
  },
  overlay(g, t, s, stage) {
    const T = hypT();
    if (t < T.tMega) {
      dateline(g, t, s.start + 0.2, T.tMega + 0.1, { kicker: 'HYPIXEL', date: '2015.06', caption: 'Hypixel 上线空岛战争', y: 400 });
      O.kicker(g, '据说 · 从立项到上线只用了一个多星期', 152, 520, env(t, wordTime('H01', '据说'), T.tMega + 0.1, 0.5, 0.3), { align: 'left', size: 24, spacing: 4, color: O.COL.bone, family: O.FONT.sans });
    } else if (t < T.tCount) {
      O.scrim(g, W / 2, 300, 620, 160, env(t, T.tMega + 0.6, T.tCount + 0.1, 0.5, 0.3));
      bigWord(g, t, T.tMega + 0.6, T.tCount + 0.1, '超级模式', W / 2, 320, { size: 100, kicker: '2015.07 · MEGA SKYWARS' });
    } else if (t < T.tRule) {
      const k = E.outCubic(prog(t, T.tCount + 0.2, 1.4)), n = 1900000 * k;
      O.scrim(g, W / 2, 470, 760, 230, env(t, T.tCount + 0.1, T.tRule, 0.5, 0.3));
      O.kicker(g, '2015.09 · HYPIXEL 每月玩家', W / 2, 380, env(t, T.tCount + 0.1, T.tRule, 0.5, 0.3), { size: 24, spacing: 8, color: O.COL.brass });
      O.txt(g, '约 ' + O.fmt(Math.round(n / 1000) * 1000), W / 2, 520, { size: 130, family: O.FONT.serif, weight: 900, align: 'center', color: O.COL.bone, alpha: env(t, T.tCount + 0.1, T.tRule, 0.4, 0.3), shadowBlur: 30 });
    } else if (t < T.tTop) {
      const S = hypixelWorld(), h = S.spots[0];
      const [hx, hy] = project(stage, h.x + 1.5, 1.6, h.z + 0.5);
      pin(g, t, T.tRule + 0.1, T.tTop + 0.2, hx, hy, '自家岛 · 先开箱', 'YOUR ISLAND', { dx: 150, dy: -90, len: 250, size: 34 });
      const [mx, my] = project(stage, -0.5, 1.6, -3.5);
      pin(g, t, T.tMid, T.tTop + 0.2, mx, my, '中岛 · 装备最好', 'MIDDLE ISLAND', { dx: -150, dy: -80, len: 260, size: 34 });
    } else {
      O.scrim(g, W / 2, 470, 760, 200, env(t, T.tTop + 0.2, s.end + 0.3, 0.6, 0.3));
      O.filmText(g, t, T.tTop + 0.2, s.end + 0.3, 'Hypixel 最受欢迎的游戏之一', W / 2, 490, { size: 64, weight: 900, spacing: 6, spread: 12, fin: 0.7 });
    }
  },
};

// =================================================================== 7. 国内（2017–2020）
// 夜里一片浮岛，每座岛上一盏红灯笼 → “2017.07 · Hypixel 中国版”：首批三张游戏卡，空岛战争亮着 → 单挑 / 组队 / 超级
// → 中文名：天空战争、岛屿战争淡下去，“空岛战争”留下，旁边“空岛生存”和它凑成一对 → 2020.06 停运 → 满天的岛一盏盏亮起来
function lanternField() {
  return once('lanterns', () => {
    const st = new Stage({ preset: 'cine_night', focus: [0, 0, -10], shadowSpan: 40, clouds: false });
    const v = new Voxels(), R = rng(700), spots = [];
    spots.push([0, 0, 0, 4]);
    for (let i = 0; i < 26; i++) spots.push([Math.round((R() - 0.5) * 120), Math.round(-4 + R() * 9), Math.round(-12 - R() * 85), 2 + R() * 2.5]);
    spots.forEach(([x, y, z, r], i) => island(v, x + 0.5, y, z + 0.5, r, 701 + i, { depth: 4 }));
    // 近处那座岛：一只空笼子 + 一个箱子
    st.add(buildVoxelMesh(v));
    const chest = makeChest(); at(chest, 2.5, 1, 1.5, -0.4); st.add(chest);
    const lamps = spots.map(([x, y, z], i) => {
      const lx = x + 1.6, lz = z - 1.2;
      return lantern(st, lx, lampPost(st, lx, lz, 1.4, y + 1) + 0.18, lz, { i: i ? 6 : 5, size: 0.36, d: i ? 12 : 9, glow: i ? 3.2 : 1.8, color: '#ff8a4a' });
    });
    const ms = [mistLayer({ y: -8, color: '#2c3d4e', opacity: 0.55, size: 700 }), mistLayer({ y: -13, color: '#18222c', opacity: 0.9, repeat: 3, speed: 0.002, size: 700 })];
    ms.forEach(m => st.add(m));
    const motes = new Motes(220, [[-20, 0.5, -30], [20, 9, 10]], { color: '#ffd2a0', size: 0.05, opacity: 0.45, seed: 71 }); st.add(motes);
    return { st, spots, lamps, mists: ms, motes, chest };
  });
}
function cnT() {
  return { tModes: L('N02').start - 0.12, tNames: L('N03').start - 0.12, tPair: L('N04').start - 0.12, tEnd: L('N05').start - 0.12, tBloom: wordTime('N05', '可那时') - 0.05 };
}
const CARDS = ['空岛战争', '起床战争', '超级战墙'];
SCENES.china = {
  year: 2017,
  cuts() { const T = cnT(); return [T.tNames, T.tEnd]; },
  cues(s) {
    const T = cnT(), c = [{ t: s.start, sfx: 'score', name: 'china' }];
    CARDS.forEach((w, i) => c.push({ t: wordTime('N01', '首批') + i * 0.25, sfx: 'click' }));
    for (const w of ['单挑', '组队', '超级']) c.push({ t: wordTime('N02', w), sfx: 'pluck' });
    c.push({ t: T.tPair + 0.1, sfx: 'ding' }, { t: T.tEnd, sfx: 'score', name: 'decline' }, { t: T.tBloom, sfx: 'score', name: 'bloom' });
    const S = lanternField();
    S.spots.forEach((p, i) => { if (i && i % 3 === 0) c.push({ t: T.tBloom + 0.3 + hash(i * 3) * 2.2, sfx: 'pop' }); });
    return c;
  },
  frame(t, s) {
    const T = cnT(), S = lanternField(), st = S.st;
    S.mists.forEach(m => m.update(t)); S.motes.update(t); S.chest.setOpen(0);
    // 停运那一下近处的灯灭；“可那时”以后满天的灯一盏盏亮起来
    S.lamps.forEach((l, i) => {
      let k = candle(t, i);
      if (i > 0) k *= t < T.tEnd ? (hash(i) < 0.35 ? 1 : 0) : t < T.tBloom ? (hash(i) < 0.35 ? 1 - prog(t, T.tEnd + 0.2, 0.6) : 0) : E.outCubic(prog(t, T.tBloom + 0.3 + hash(i * 3) * 2.2, 0.4));
      else k *= t >= T.tEnd && t < T.tBloom ? 0.25 : 1;
      l.set(k);
    });
    if (t < T.tNames) {
      const k = E.inOutSine(prog(t, s.start, T.tNames - s.start));
      st.look([lerp(-7, -5, k), lerp(4.2, 4.6, k), lerp(9, 11, k)], [2, 3.0, -6], 36);
    } else if (t < T.tEnd) {
      const k = E.inOutSine(prog(t, T.tNames, T.tEnd - T.tNames));
      st.look([lerp(6, 4, k), 5, lerp(12, 14, k)], [-1, 2.5, -8], 36);
    } else {
      // 停运 → 镜头往后、往上拉，满天的岛
      const k = E.inOutSine(prog(t, T.tEnd, s.end - T.tEnd + 0.4));
      st.look([lerp(3, 8, k), lerp(6, 26, k), lerp(16, 46, k)], [0, lerp(2, -4, k), lerp(-8, -40, k)], 40);
    }
    return st;
  },
  blur(t) { const T = cnT(); return t >= T.tNames && t < T.tEnd ? 1 : 0; },
  overlay(g, t, s) {
    const T = cnT();
    if (t < T.tNames) {
      dateline(g, t, s.start + 0.1, T.tModes + 0.1, { kicker: '我的世界中国版 · HYPIXEL', date: '2017.07', caption: 'Hypixel 入驻，首批就有空岛战争', y: 330 });
      // 首批的三张游戏卡
      const t0 = wordTime('N01', '首批');
      CARDS.forEach((w, i) => {
        const a = env(t, t0 + i * 0.25, T.tNames, 0.4, 0.3), hot = i === 0;
        if (a <= 0) return;
        const x = 150 + i * 300, y = 470, k = E.outCubic(prog(t, t0 + i * 0.25, 0.5));
        g.save(); g.globalAlpha = a * (hot ? 1 : 0.55); g.translate(0, (1 - k) * 20);
        g.fillStyle = hot ? 'rgba(207,174,116,0.25)' : 'rgba(10,12,16,0.7)'; g.fillRect(x, y, 260, 120);
        g.strokeStyle = hot ? O.COL.brass : 'rgba(239,234,224,0.25)'; g.lineWidth = hot ? 2 : 1; g.strokeRect(x + 0.5, y + 0.5, 259, 119);
        O.txt(g, w, x + 130, y + 76, { size: 40, family: O.FONT.serif, weight: 900, align: 'center', color: O.COL.bone, shadow: false });
        g.restore();
      });
      // 单挑 / 组队 / 超级
      ['单挑', '组队', '超级'].forEach((w, i) => {
        O.filmText(g, t, wordTime('N02', w) - 0.05, T.tNames, w, 220 + i * 210, 700, { size: 52, weight: 900, spacing: 6, spread: 10, fin: 0.5, blurIn: 5, fout: 0.3 });
      });
      O.kicker(g, '据当时的游戏媒体介绍 · 人气较高', 150, 780, env(t, wordTime('N02', '据当时'), T.tNames, 0.5, 0.3), { align: 'left', size: 24, spacing: 4, color: O.COL.brass });
    } else if (t < T.tEnd) {
      // 中文名
      const tA = wordTime('N03', '天空战争') - 0.05, tB = wordTime('N03', '岛屿战争') - 0.05, fade = E.inOutCubic(prog(t, T.tPair, 0.6));
      O.filmText(g, t, tA, T.tEnd + 0.1, '天空战争', W / 2 - 330, 360, { size: 72, weight: 900, spacing: 6, spread: 10, alpha: 1 - 0.75 * fade, fout: 0.3 });
      O.filmText(g, t, tB, T.tEnd + 0.1, '岛屿战争', W / 2 + 330, 360, { size: 72, weight: 900, spacing: 6, spread: 10, alpha: 1 - 0.75 * fade, fout: 0.3 });
      const tC = wordTime('N04', '空岛战争') - 0.1, tD = wordTime('N04', '空岛生存') - 0.1;
      O.filmText(g, t, tC, T.tEnd + 0.1, '空岛战争', W / 2 - 230, 600, { size: 110, weight: 900, spacing: 10, spread: 20, fout: 0.3, color: O.COL.bone, glow: 'rgba(255,190,120,0.35)', glowBlur: 40 });
      O.filmText(g, t, tD, T.tEnd + 0.1, '空岛生存', W / 2 + 290, 600, { size: 110, weight: 900, spacing: 10, spread: 20, fout: 0.3, color: O.COL.brass });
      O.kicker(g, 'SKYWARS', W / 2 - 230, 660, env(t, tC + 0.3, T.tEnd + 0.1, 0.5, 0.3), { size: 22, spacing: 8 });
      O.kicker(g, 'SKYBLOCK', W / 2 + 290, 660, env(t, tD + 0.3, T.tEnd + 0.1, 0.5, 0.3), { size: 22, spacing: 8 });
    } else {
      dateline(g, t, T.tEnd + 0.1, T.tBloom + 0.4, { kicker: 'HYPIXEL 中国版', date: '2020.06', caption: '合作到期，停止运营', y: 360 });
    }
  },
};

// =================================================================== 8. 结尾
// 虚空里那座小岛、一个问题 → 五座岛连成一条桥：Skyblock / Skyblock Warriors / SkyWars 插件 / Hypixel / 空岛战争
// → 天亮了，他在笼子里，笼子碎，一格一格搭向中岛（和开场呼应）→ 片尾卡：你第一次玩空岛战争，是在哪个服务器？
const CHAIN = [
  ['Noobcrew', 'Skyblock', '2011', 'F03'], ['SwipeShot', 'Skyblock Warriors', '2013', 'F03'], ['插件作者', 'SkyWars 插件', '2013', 'F04'],
  ['Hypixel', 'Hypixel', '2015', 'F04'], ['中文圈', '空岛战争', '中文名', 'F04'],
];
function chainWorld() {
  return once('chain', () => {
    const st = new Stage({ preset: 'cine_dusk', focus: [0, 0, 0], shadowSpan: 40, clouds: false });
    const v = new Voxels();
    const X = i => (i - 2) * 15;
    const I0 = lIsland(v, X(0) - 3, 0, -3, 0); tree(v, I0.tree[0], 1, I0.tree[1], 760, 4);
    const I1 = lIsland(v, X(1) - 3, 0, -3, 1); v.set(I1.corner[0], 1, I1.corner[1], 'wool_red');
    island(v, X(2) + 0.5, 0, 0.5, 3.4, 761); island(v, X(3) + 0.5, 0, 0.5, 3.8, 762); island(v, X(4) + 0.5, 0, 0.5, 3.4, 763);
    for (let x = X(0); x <= X(4); x++) if (!v.get(x, 0, 0)) v.set(x, 0, 0, 'planks');
    st.add(buildVoxelMesh(v));
    const c0 = makeChest(); at(c0, I0.chest[0] + 0.5, 1, I0.chest[1] + 0.5, Math.PI); st.add(c0);
    const cage = makeCage(Voxels, buildVoxelMesh, X(2), 1, 0); st.add(cage);
    const trophy = makeTrophy(); trophy.position.set(X(3) + 0.5, 1, -1.5); st.add(trophy);
    const lamp = lantern(st, X(4) + 1.6, lampPost(st, X(4) + 1.6, -1.2, 1.6) + 0.18, -1.2, { i: 6, size: 0.36, d: 10, glow: 2.4, color: '#ff8a4a' });
    const ms = [mistLayer({ y: -7, color: '#e0a080', opacity: 0.5 }), mistLayer({ y: -13, color: '#4a3a46', opacity: 0.85, repeat: 3, speed: 0.002 })];
    ms.forEach(m => st.add(m));
    return { st, X, lamp, mists: ms };
  });
}
function endT() { return { tChain: L('F03').start - 0.15, tBuild: L('F05').start - 0.1, tCard: L('F07').start - 0.2 }; }
// 结尾的地图：和冷开场同一张图（同样的种子），但每座岛单独一个模型，可以一座一座升起来
function endWorld() {
  return once('end', () => {
    const st = new Stage({ preset: 'cine_morning', focus: [0.5, 0, 9], shadowSpan: 30 });
    const all = new Voxels();
    const vc = new Voxels(); island(vc, 0.5, 0, 0.5, 6.2, 900, { depth: 8 }); tree(vc, -4, 1, 3, 950, 4);
    island(all, 0.5, 0, 0.5, 6.2, 900, { depth: 8 });
    const mid = new THREE.Group(); mid.add(buildVoxelMesh(vc)); st.add(mid);
    const spots = [];
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 2 + i * Math.PI / 4, x = Math.round(Math.cos(a) * 17), z = Math.round(Math.sin(a) * 17);
      const v = new Voxels(); island(v, x + 0.5, 0, z + 0.5, 3.3, 901 + i, { depth: 5 });
      if (i === 0) island(all, x + 0.5, 0, z + 0.5, 3.3, 901 + i, { depth: 5 });
      if (i % 2 === 1) tree(v, x + Math.round(Math.cos(a + 1.6) * 2), 1, z + Math.round(Math.sin(a + 1.6) * 2), 920 + i, 4);
      const g = new THREE.Group(); g.add(buildVoxelMesh(v)); st.add(g);
      spots.push({ x, z, a, g });
    }
    let z0 = 17; while (all.get(0, 0, z0 - 1)) z0--;
    let z1 = 0; while (all.get(0, 0, z1 + 1)) z1++;
    const bridge = [];
    for (let z = z0 - 1; z > z1; z--) { const m = blockMesh('planks', 1); m.position.set(0.5, 0.5, z + 0.5); m.visible = false; st.add(m); bridge.push(m); }
    const cage = makeCage(Voxels, buildVoxelMesh, 0, 5, 17); st.add(cage);
    const hero = makePlayer({ classic: 'steve' }); st.add(hero);
    const plank = blockMesh('planks', 0.3);
    const chest = makeChest(); at(chest, 2.5, 1, 18.5, -Math.PI / 2); spots[0].g.add(chest.group);
    const ms = mists(st, '#ffffff', '#b8a8c8', 0.25, 0.6);
    return { st, mid, spots, bridge, z0, cage, hero, plank, mists: ms };
  });
}
function endT2() {
  const T = endT(), f5 = L('F05'), i1 = f5.sub.indexOf('一座，一座');
  const w = n => f5.start + (f5.end - f5.start) * ([...f5.sub.slice(0, i1 + n)].length / [...f5.sub].length);
  const t1 = w(0), t2 = w(3), tMid = wordTime('F05', '连成了') - 0.1;
  const tIsl = [0, t1, t2, ...Array.from({ length: 5 }, (_, k) => t2 + 0.35 + k * ((tMid - t2 - 0.5) / 5))];
  const tCageShot = L('F06').start - 0.1, tBreak = wordTime('F06', '每局开场') + 0.1, tB0 = wordTime('F06', '一格一格') - 0.25;
  return { tIsl, tMid, tCageShot, tBreak, tB0, dt: Math.max(0.22, (T.tCard - 0.3 - tB0) / 13) };
}
// 结尾的天亮版地图（复用冷开场的地图，换成日出的光）
SCENES.ending = {
  cuts() { const T = endT(); return [T.tChain, { t: T.tBuild, style: 'dip' }, { t: T.tCard, style: 'dip' }]; },
  cues(s) {
    const T = endT(), c = [{ t: s.start, sfx: 'score', name: 'question' }, { t: T.tChain, sfx: 'score', name: 'chain' }];
    CHAIN.forEach(([w, , , id]) => c.push({ t: wordTime(id, w), sfx: 'pluck' }));
    const E2 = endT2(), S = endWorld();
    E2.tIsl.slice(1).forEach(t => c.push({ t, sfx: 'rise' }));
    c.push({ t: E2.tMid, sfx: 'swell', dur: 1.0 }, { t: E2.tBreak, sfx: 'shatter' });
    S.bridge.forEach((m, i) => { const t = E2.tB0 + i * E2.dt; if (t < T.tCard) c.push({ t, sfx: 'place' }); });
    c.push({ t: T.tCard, sfx: 'score', name: 'outro' });
    return c;
  },
  frame(t, s) {
    const T = endT();
    if (t < T.tChain) {
      const S = skyblockWorld(), st = S.st;
      st.setPreset('cine_void'); S.motes.update(t); S.isl2.visible = false; S.chest.setOpen(0);
      at(S.steve, -0.5, 1, -1.5, 0.6); S.steve.pose({ look: [0, 0.1] });
      const k = E.inOutSine(prog(t, s.start, T.tChain - s.start));
      st.look([lerp(13, 11, k), lerp(5.5, 5.0, k), lerp(15, 13, k)], [-0.5, lerp(3.0, 2.8, k), -0.5], 40);
      return st;
    }
    if (t < T.tBuild) {
      const S = chainWorld(), st = S.st;
      S.mists.forEach(m => m.update(t)); S.lamp.set(candle(t, 1));
      // 沿着桥从左到右：每说到一个名字，镜头就走到那座岛
      const xs = CHAIN.map(([w, , , id], i) => [wordTime(id, w), S.X(i) + 0.5]);
      let x = xs[0][1];
      for (let i = 0; i < xs.length; i++) if (t > xs[i][0] - 0.3) x = lerp(i ? xs[i - 1][1] : xs[0][1], xs[i][1], E.inOutCubic(prog(t, xs[i][0] - 0.3, 0.9)));
      st.look([x + 3, 5.5, 15], [x, 1.2, 0], 36);
      return st;
    }
    // 清晨：一开始只有他那一座岛（他在笼子里）；“一座，一座”周围的岛升起来，“连成了”中岛升起来
    // “就像每局开场”笼子碎，他落到岛上；“一格一格”搭向中岛
    const S = endWorld(), st = S.st, P = S.hero, E2 = endT2();
    S.mists.forEach(m => m.update(t));
    S.spots.forEach((sp, i) => { const k = i === 0 ? 1 : E.outCubic(prog(t, E2.tIsl[i], 0.8)); sp.g.visible = k > 0.01; sp.g.position.y = (1 - k) * -16; });
    { const k = E.outCubic(prog(t, E2.tMid, 1.0)); S.mid.visible = k > 0.01; S.mid.position.y = (1 - k) * -20; }
    S.cage.visible = t < E2.tBreak;
    const nB = S.bridge.length, dt = E2.dt;
    S.bridge.forEach((m, i) => { const k = prog(t, E2.tB0 + i * dt, 0.08); m.visible = k > 0; m.scale.setScalar(0.7 + 0.3 * E.outBack(k)); });
    if (t < E2.tB0) {
      const k = clamp((t - E2.tBreak) / 0.5);
      P.hold(null); at(P, HERO_SPAWN[0], t < E2.tBreak ? 6 : 6 - 5 * k * k, HERO_SPAWN[2], Math.PI);
      P.pose({ look: [0, t < E2.tBreak ? -0.05 : 0.3] });
    } else {
      const z = S.z0 + 0.2 - clamp((t - E2.tB0) / dt + 0.4, 0, nB);
      P.hold(S.plank); at(P, 0.5, 1, z, Math.PI);
      P.pose({ walk: t * 8, walkAmt: t < E2.tB0 + nB * dt ? 0.5 : 0, lean: 0.12, look: [0, 0.45] });
      if (t < E2.tB0 + nB * dt) P.armR.rotation.x = -0.75 - 0.45 * Math.sin(Math.PI * (((t - E2.tB0) / dt) % 1));
    }
    if (t < E2.tCageShot) {
      // 高处的全景：岛一座一座升起来
      const k = E.inOutSine(prog(t, T.tBuild, E2.tCageShot - T.tBuild));
      st.look([lerp(18, 14, k), lerp(17, 20, k), lerp(42, 40, k)], [0, lerp(1, 0, k), lerp(9, 4, k)], 40);
    } else if (t < E2.tB0) {
      // 他在笼子里 → 笼子碎 → 落地
      const kf = clamp((t - E2.tBreak) / 0.5), y = t < E2.tBreak ? 6 : 6 - 5 * kf * kf, ky = E.inOutCubic(prog(t, E2.tBreak, 0.8));
      st.look([6.4 - 1.4 * ky, 7.6 - 3.4 * ky, 23.4 - 1.0 * ky], [-0.6 * (1 - ky) + 0.5 * ky, 6.0 * (1 - ky) + (y + 0.9) * ky, 12.5 * (1 - ky) + 16.5 * ky], 34);
    } else {
      // 一格一格搭向中岛：侧前方跟拍
      const z = S.z0 - clamp((t - E2.tB0) / dt + 0.4, 0, nB);
      st.look([4.8, 2.6, z - 3.4], [0.5, 1.6, z + 0.8], 38);
    }
    return st;
  },
  overlay(g, t, s, stage) {
    const T = endT();
    if (t >= T.tChain && t < T.tBuild) {
      const S = chainWorld();
      CHAIN.forEach(([w, game, year, id], i) => {
        const t0 = wordTime(id, w);
        const [px, py] = project(stage, S.X(i) + 0.5, 3.2, 0);
        if (px < -300 || px > W + 300) return;
        const a = env(t, t0, T.tBuild + 0.1, 0.5, 0.3);
        O.filmText(g, t, t0, T.tBuild + 0.1, game, px, py - 60, { size: game.length > 10 ? 48 : 64, weight: 900, spacing: 4, spread: 10, fin: 0.6 });
        O.kicker(g, `${w} · ${year}`, px, py - 10, a, { size: 24, spacing: 6, color: O.COL.brass });
      });
    }
    if (t >= T.tCard) {
      const a = env(t, T.tCard + 0.2, s.end + 1, 0.8, 0.6);
      g.save(); g.globalAlpha = a; g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H); g.restore();
      O.filmText(g, t, T.tCard + 0.3, s.end + 1, '你第一次玩空岛战争，', W / 2, 420, { size: 68, weight: 900, spacing: 6, spread: 12 });
      O.filmText(g, t, T.tCard + 0.6, s.end + 1, '是在哪个服务器？', W / 2, 510, { size: 68, weight: 900, spacing: 6, spread: 12 });
      O.kicker(g, '评论区聊聊', W / 2, 600, env(t, wordTime('F07', '评论区') - 0.1, s.end + 1, 0.5, 0.5), { size: 30, spacing: 10, color: O.COL.brass, family: O.FONT.sans, weight: 500 });
      O.rule(g, W / 2, 680, 420, E.inOutCubic(prog(t, wordTime('F07', '下期见') - 0.3, 0.8)), a);
      O.kicker(g, '我的世界小游戏起源 · 第二期 · 下期见', W / 2, 730, env(t, wordTime('F07', '下期见') - 0.2, s.end + 1, 0.5, 0.5), { size: 22, spacing: 8 });
    }
  },
};

// =================================================================== 封面（不加黑边）
// 取冷开场里一剑把对手打出岛边的那一刻：对手飞在半空、身后是虚空，主角握剑站在岛上；左边压暗写大字
// window.__coverCam = { t, pos, target, fov } 可以临时换取景（挑封面构图时用）
const coverFrame = (dt = 0.3) => { const T = coldT(), o = window.__coverCam; return SCENES.cold.frame(o ? o.t : T.tKnock + dt, TL.scenes[0]); };
const coverLook = (st, pos, target, fov) => { const o = window.__coverCam; return o ? st.look(o.pos, o.target, o.fov) : st.look(pos, target, fov); };
SCENES.__cover = {
  bars: () => 0,
  glow: 0.18,
  look() { return 'saturate(1.18) brightness(1.02)'; },
  frame() {
    const st = coverFrame(0.3);
    coverLook(st, [-1.2, 3.4, 9.6], [1.9, 1.5, -1.6], 36);
    return st;
  },
  overlay(g) {
    const gr = g.createLinearGradient(0, 0, W * 0.72, 0);
    gr.addColorStop(0, 'rgba(6,12,24,0.78)'); gr.addColorStop(0.6, 'rgba(6,12,24,0.4)'); gr.addColorStop(1, 'rgba(6,12,24,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    O.kicker(g, '我的世界小游戏起源 · 第二期', 118, 330, 1, { align: 'left', size: 40, spacing: 8, color: O.COL.brass, family: O.FONT.serif, weight: 600 });
    O.txt(g, '空岛战争', 104, 590, { size: 250, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 12, shadowBlur: 40, shadowColor: 'rgba(0,0,0,0.6)' });
    O.txt(g, '到底是谁发明的？', 116, 740, { size: 104, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 6, shadowBlur: 30, shadowColor: 'rgba(0,0,0,0.6)' });
  },
};
// 4:3：只用画面中间 1440 宽（render.mjs 导出时裁掉两边）；上面是天空和片名，下面是这一剑
SCENES.__cover43 = {
  bars: () => 0,
  glow: 0.18,
  look() { return 'saturate(1.18) brightness(1.02)'; },
  frame() {
    const st = coverFrame(0.26);
    coverLook(st, [1.6, 3.4, 9.8], [4.6, 3.8, 0.5], 40);
    return st;
  },
  overlay(g) {
    const gr = g.createLinearGradient(0, 0, 0, H * 0.64);
    gr.addColorStop(0, 'rgba(6,12,24,0.8)'); gr.addColorStop(0.65, 'rgba(6,12,24,0.42)'); gr.addColorStop(1, 'rgba(6,12,24,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H * 0.64);
    O.kicker(g, '我的世界小游戏起源 · 第二期', W / 2, 130, 1, { size: 42, spacing: 8, color: O.COL.brass, family: O.FONT.serif, weight: 600 });
    O.txt(g, '空岛战争', W / 2, 372, { size: 236, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 14, align: 'center', shadowBlur: 40, shadowColor: 'rgba(0,0,0,0.65)' });
    O.txt(g, '到底是谁发明的？', W / 2, 510, { size: 96, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 6, align: 'center', shadowBlur: 30, shadowColor: 'rgba(0,0,0,0.6)' });
  },
};

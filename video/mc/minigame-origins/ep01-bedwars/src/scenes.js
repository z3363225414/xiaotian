// v3 场景（电影纪录片风格）。每个场景：frame(t) 摆好 3D 舞台并返回它；overlay(g, t) 画 2D 叠加层；cues() 列出音效 / 配乐提示点。
// 所有动作都锚定在旁白上：L('C02').start、wordTime('C02', '起床战争') 等，换了配音、时长变了，画面会自动跟着走。
// 画面是 2.39:1 宽银幕（上下各 138px 黑边由 main.js 画），构图只用中间那一条（y 138–942）。
import * as THREE from 'three';
import { W, H, L, TL, wordTime, prog, clamp, lerp, E, env, hash, rng } from './util.js';
import { Stage, PRESETS, mixPreset, island, tree, decoMesh, scatterDeco, Voxels, buildVoxelMesh, mistLayer } from './world.js';
import { makePlayer, makeVillager, makeBed, makeSmoothBed, Bursts, makeGlow, makeCrowd, Motes, dragonEgg } from './entities.js';
import { blockMesh, itemMesh, voxelMaterials } from './voxel.js';
import * as O from './overlay.js';
import * as HUD from './hud.js';
import { once, peek, project, at, popper, shake, dateline, pin, quoteCard } from './kit.js';

export const SCENES = {};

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
// 烛火一样的轻微闪动
const candle = (t, i) => 0.9 + 0.1 * Math.sin(t * 13 + i * 2.1) * Math.sin(t * 7.3 + i);

// =================================================================== 0. 冷开场：白天的一局起床战争
// 镜头一“搭路”：蓝队的人从中岛往红队岛一格一格搭羊毛（侧前方低机位跟拍）
// 镜头二“冲家”：跳上红队岛冲向床（从床后面看他冲过来）
// 镜头三“拆床”：近景，几镐下去床碎了；屏幕中间弹出“床被拆了！”，右边记分板上红队的 ✔ 变成剩下的人数
// 镜头四：拉到高空俯瞰四座岛，讲规则（床在能复活、床没了只剩一条命）→ 片名 → 抛出问题
// （下面夜里的主城广场 plazaWorld 是 YC 那一段用的）
const CROWD = ['steve', 'alex', 'steve', 'steve_hoodie', 'alex', 'steve', 'steve_white', 'steve_red', 'alex_blue', 'steve', 'steve_suit', 'alex'];

// 细木灯柱（比整格方块秀气）；返回柱顶高度
const POST_MAT = new THREE.MeshLambertMaterial({ color: '#3a2b1e' });
function lampPost(st, x, z, h = 2.6, y0 = 1) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), POST_MAT);
  m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; st.add(m);
  return y0 + h;
}
function plazaWorld() {
  return once('plaza', () => {
    const st = new Stage({ preset: 'cine_night', focus: [0.5, 0, 3], shadowSpan: 22, clouds: false });
    const v = new Voxels();
    island(v, 0.5, 0, 0.5, 15, 300, { depth: 9, top: 'stone', mid: 'stone_dark', bottom: 'stone_dark' });
    // 广场地面：深色石环 + 四条木板路
    for (const [x, y, z] of [...v]) {
      if (y !== 0) continue;
      const d = Math.hypot(x, z);
      if ((d > 5.3 && d < 6.5) || d > 13.4) v.set(x, 0, z, 'stone_dark');
      else if ((Math.abs(x) <= 1 || Math.abs(z) <= 1) && d >= 6.5) v.set(x, 0, z, 'planks');
    }
    // 中间一圈矮石台（出生点）
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (Math.hypot(x, z) < 2.7) v.set(x, 1, z, 'stone_dark');
    tree(v, -12, 1, -6, 301, 5); tree(v, 11, 1, -9, 302, 4); tree(v, 12, 1, 7, 303, 5); tree(v, -11, 1, 8, 304, 4);
    // 远处的浮岛（雾里只剩剪影）
    island(v, -30, -4, -40, 7, 310); island(v, 34, -2, -52, 9, 311); island(v, -6, 7, -84, 10, 312);
    st.add(buildVoxelMesh(v));
    const posts = [];
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + 0.39; posts.push([0.5 + Math.cos(a) * 9.5, 0.5 + Math.sin(a) * 9.5]); }
    const lamps = posts.map(([x, z]) => lantern(st, x, lampPost(st, x, z) + 0.21, z, { i: 9, size: 0.42, d: 13 }));
    lamps.push(lantern(st, 0.5, lampPost(st, 0.5, 0.5, 3.4, 2) + 0.25, 0.5, { i: 13, size: 0.5, d: 15, glow: 3 }));
    // 人群：朝着广场中间三三两两地站着；镜头经过的那条路上不站人
    const R = rng(305), spots = [];
    while (spots.length < 64) {
      const a = R() * Math.PI * 2, r = 3.2 + Math.sqrt(R()) * 9.6;
      const x = 0.5 + Math.cos(a) * r, z = 0.5 + Math.sin(a) * r;
      if (posts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.1)) continue;
      if (Math.abs(x - 2) < 2.4 && z > 9) continue;
      spots.push([x, 1, z, Math.atan2(0.5 - x, 0.5 - z) + (R() - 0.5) * 2.2, CROWD[spots.length % CROWD.length]]);
    }
    const crowd = makeCrowd(spots, 11); st.add(crowd);
    const motes = new Motes(260, [[-12, 0.6, -10], [12, 7, 18]], { color: '#ffd2a0', size: 0.055, opacity: 0.55, seed: 7 }); st.add(motes);
    const mists = [mistLayer({ y: -7, color: '#33465a', opacity: 0.6 }), mistLayer({ y: -12, color: '#1c2833', opacity: 0.9, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    // 退出顺序：随机，但离镜头近的人不要最先走（让观众看清“少了人”）
    const order = spots.map((p, i) => i).sort((a, b) => hash(a * 7 + 3) - hash(b * 7 + 3));
    return { st, lamps, crowd, spots, motes, mists, order };
  });
}
// 四支队伍：岛的位置、床（中心 x, z, 朝向）。床占两格，跟方块网格对齐
const TEAMS = [
  { id: 'red', name: '红队', css: '#ff5555', x: 0, z: -16, bed: [1, -15.5, 0], skin: 'alex' },
  { id: 'blue', name: '蓝队', css: '#5555ff', x: 16, z: 0, bed: [16.5, 1, Math.PI / 2], skin: 'steve_hoodie' },
  { id: 'green', name: '绿队', css: '#55ff55', x: 0, z: 16, bed: [1, 16.5, Math.PI], skin: 'steve_white' },
  { id: 'yellow', name: '黄队', css: '#ffff55', x: -16, z: 0, bed: [-15.5, 1, -Math.PI / 2], skin: 'alex_blue' },
];
const STAND_Z = -14.05;                                   // 拆床的人站的位置（红队床的正前方）
function arenaWorld() {
  return once('arena', () => {
    const st = new Stage({ preset: 'cine_day', focus: [0.5, 0, -9], shadowSpan: 24 });
    const v = new Voxels();
    island(v, 0.5, 0, 0.5, 5.2, 600);                                                   // 中岛
    TEAMS.forEach((tm, i) => island(v, tm.x + 0.5, 0, tm.z + 0.5, 4.4, 601 + i));
    const dias = [[-11, -11], [11, -11], [11, 11], [-11, 11]];
    dias.forEach(([x, z], i) => { island(v, x + 0.5, 1, z + 0.5, 2.2, 610 + i); v.set(x, 2, z, 'diamond'); });
    v.set(-1, 1, 1, 'emerald'); v.set(2, 1, 0, 'emerald');
    // 床下面一块队伍颜色的羊毛地，岛后面一个铁块当锻炉
    const forge = TEAMS.map(tm => {
      const [bx, bz, ry] = tm.bed, alongX = Math.abs(Math.sin(ry)) < 0.5;
      const cx = Math.floor(bx), cz = Math.floor(bz);
      for (let a = -1; a <= 2; a++) for (let b = -1; b <= 1; b++) {
        const [x, z] = alongX ? [a, cz + b] : [cx + b, a];
        if (v.get(x, 0, z)) v.set(x, 0, z, 'wool_' + tm.id);
      }
      const fx = tm.x + Math.sign(tm.x) * 3, fz = tm.z + Math.sign(tm.z) * 3;
      if (tm.id !== 'red') v.set(fx, 1, fz, 'iron');      // 红队的锻炉单独做成模型：封面机位就在它旁边，要藏起来
      return [fx + 0.5, fz + 0.5];
    });
    const redForge = blockMesh('iron', 1); redForge.position.set(forge[0][0], 1.5, forge[0][1]); st.add(redForge);
    // 中岛到红队岛之间的那条路：先算出两头的边，路上的羊毛单独做成模型，开场时一格一格放下
    let z0 = 0; while (v.get(0, 0, z0 - 1)) z0--;
    let z1 = -16; while (v.get(0, 0, z1 + 1)) z1++;
    st.add(buildVoxelMesh(v));
    st.add(decoMesh([...scatterDeco(v, 0.5, 0.5, 5.2, 620, 0.12, (x, z) => Math.abs(x - 0.5) < 1.6 && z < -1),
      ...TEAMS.flatMap((tm, i) => scatterDeco(v, tm.x + 0.5, tm.z + 0.5, 4.4, 621 + i, 0.12, (x, z) => Math.hypot(x - tm.bed[0], z - tm.bed[1]) < 2.6 || (tm.id === 'red' && Math.abs(x - 0.5) < 1.8)))].filter(d => d[3] === 0)));
    const blocks = [];
    for (let z = z0 - 1; z > z1; z--) { const m = blockMesh('wool_blue', 1); m.position.set(0.5, 0.5, z + 0.5); m.visible = false; st.add(m); blocks.push(m); }
    const beds = TEAMS.map(tm => { const b = makeBed(tm.id); at(b, tm.bed[0], 1, tm.bed[1], tm.bed[2]); st.add(b); return b; });
    // 守家的人：红队的站在床边，其他三队的站在自家床前看着中岛
    const guards = TEAMS.map((tm, i) => {
      const p = makePlayer({ classic: tm.skin, armor: tm.id });
      const [x, z] = i === 0 ? [3.1, -16.4] : [tm.bed[0] - Math.sign(tm.x) * 1.8 + (tm.x ? 0 : 1.6), tm.bed[1] - Math.sign(tm.z) * 1.8 + (tm.z ? 0 : 1.6)];
      at(p, x, 1, z, i === 0 ? -0.9 : Math.atan2(-x, -z)); st.add(p); return p;
    });
    const runner = makePlayer({ classic: 'steve', armor: 'blue' }); st.add(runner);
    const wool = blockMesh('wool_blue', 0.3), pick = itemMesh('pickaxe', 'pickaxe_diamond', 0.62);
    const fx = new Bursts(300); st.add(fx.mesh);
    const pops = [
      ...forge.map(([x, z]) => popper(st, 'ingot', 'ingot_iron', x, 1.9, z, 2, 0.42)),
      ...dias.map(([x, z]) => popper(st, 'gem', 'gem_diamond', x + 0.5, 2.9, z + 0.5, 2, 0.5)),
      popper(st, 'gem', 'gem_emerald', -0.5, 1.9, 1.5, 2, 0.5), popper(st, 'gem', 'gem_emerald', 2.5, 1.9, 0.5, 2, 0.5),
    ];
    const mists = [mistLayer({ y: -9, color: '#ffffff', opacity: 0.2 }), mistLayer({ y: -16, color: '#7fb0ea', opacity: 0.6, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, beds, guards, runner, wool, pick, fx, pops, mists, redForge, bridge: { blocks, z0, z1 } };
  });
}
// 冷开场时间轴（都从旁白推出来）：“搭路”从片头开始，“冲家”“拆床”两个词各切一刀，C01 念完床碎
function coldT() {
  return {
    tCh: wordTime('C01', '冲家') - 0.06, tCc: wordTime('C01', '拆床') + 0.12, tBreak: L('C01').end + 0.12,   // “拆床”在音频里比按字数估的晚 0.18 秒
    tWide: L('C02').start - 0.12, tTitle: L('C03').start - 0.05, tAsk: wordTime('C04', '谁发明'), tOld: wordTime('C04', '最早'),
  };
}
// 冲家的人在哪：从中岛边上一路搭到红队岛（匀速）→ 跳上岛冲到床前
function runnerZ(T, B, t) {
  const zA = B.z0 + 0.5, zB = B.z1 + 1.25;
  if (t < T.tCh) return lerp(zA, zB, t / T.tCh);
  return lerp(zB, STAND_Z, E.outCubic(clamp((t - T.tCh) / (T.tCc - T.tCh + 0.06))));
}
// 第 i 格羊毛什么时候放下：人走到离这一格边缘 0.6 格的时候
const placeT = (T, B, i) => T.tCh * (i - 0.1) / (B.z0 + 0.5 - (B.z1 + 1.25));

SCENES.cold = {
  trans: 'cut',
  cuts() { const T = coldT(); return [T.tCh, T.tCc, T.tWide]; },
  cues() {
    const T = coldT(), B = arenaWorld().bridge;
    const c = [{ t: 0, sfx: 'score', name: 'open' }];
    B.blocks.forEach((m, i) => { const tp = placeT(T, B, i); if (tp > 0.02) c.push({ t: tp, sfx: 'place' }); });
    for (let k = 0; T.tCh + 0.1 + k * 0.13 < T.tCc; k++) c.push({ t: T.tCh + 0.1 + k * 0.13, sfx: 'step' });
    for (let k = 0; T.tCc + 0.1 + k * 0.22 < T.tBreak - 0.06; k++) c.push({ t: T.tCc + 0.1 + k * 0.22, sfx: 'hit' });
    c.push({ t: T.tBreak, sfx: 'break' }, { t: T.tBreak + 0.05, sfx: 'coin' }, { t: T.tWide, sfx: 'whoosh' });
    c.push({ t: T.tTitle + 0.05, sfx: 'swell' }, { t: T.tAsk, sfx: 'pop' }, { t: T.tOld + 0.2, sfx: 'pluck' }, { t: T.tOld + 0.42, sfx: 'pluck' });
    return c;
  },
  frame(t, s) {
    const T = coldT(), S = arenaWorld(), st = S.st, B = S.bridge;
    S.mists.forEach(m => m.update(t)); S.pops.forEach(p => p.update(t, 1.3, true));
    // 路上的羊毛：放下的一瞬间从 0.7 倍弹到 1 倍
    B.blocks.forEach((m, i) => { const k = prog(t, placeT(T, B, i), 0.09); m.visible = k > 0; m.scale.setScalar(0.7 + 0.3 * E.outBack(k)); });
    // 红队的床：挖的时候出裂纹，碎了就消失，炸出碎块
    const bed = S.beds[0], [bx, bz] = TEAMS[0].bed;
    bed.group.visible = t < T.tBreak;
    bed.setCrack(clamp((t - T.tCc) / (T.tBreak - T.tCc)));
    if (!S.burst) { S.fx.add(T.tBreak, [bx, 1.35, bz], { n: 150, speed: 4.2, gravity: 12, size: 0.085, up: 0.6, upVar: 0.9, colors: ['#b8433b', '#9a332d', '#e3e1da', '#a8834f', '#7a5a36'], seed: 31, life: 2.2 }); S.burst = true; }
    S.fx.update(t);
    // 守家的人：红队那个一直盯着冲过来的人，床碎了低头看
    S.guards.forEach((p, i) => p.pose({ look: i === 0 ? [t < T.tBreak ? 0.25 : 0.1, t < T.tBreak ? 0 : 0.45] : [Math.sin(t * 0.8 + i) * 0.35, 0] }));
    // 冲家的人：搭路（手里拿羊毛）→ 跳上岛冲刺（换镐子）→ 挖床 → 床碎，回头看一眼
    const P = S.runner, z = runnerZ(T, B, t);
    if (t < T.tCh) {
      P.hold(S.wool); at(P, 0.5, 1, z, Math.PI);
      P.pose({ walk: t * 9, walkAmt: 0.55, lean: 0.12, look: [0, 0.4] });
    } else if (t < T.tCc) {
      const u = prog(t, T.tCh, T.tCc - T.tCh);
      P.hold(S.pick); at(P, 0.5, 1 + Math.sin(Math.PI * clamp(u / 0.4)) * 0.42, z, Math.PI);
      P.pose({ walk: t * 15, walkAmt: 1.1, lean: 0.2, look: [0, 0.1] });
    } else if (t < T.tBreak + 0.12) {
      P.hold(S.pick); at(P, 0.5, 1, STAND_Z, Math.PI);
      P.pose({ swing: ((t - T.tCc) / 0.22) % 1, look: [0, 0.45] });
    } else {
      P.hold(S.pick); at(P, 0.5, 1, STAND_Z, Math.PI);
      P.pose({ look: [0.35 * E.inOutSine(prog(t, T.tBreak + 0.2, 0.5)), 0.2] });
    }
    if (t < T.tCh) {
      // 镜头一：在桥的侧前方跟着他往前走，全身入画；身后是中岛，脚下是云海
      st.look([5.3 + Math.sin(t * 1.3) * 0.05, 2.15 + Math.sin(t * 2.1) * 0.02, z - 3.4], [0.5, 1.8, z + 0.3], 36);
    } else if (t < T.tCc) {
      // 镜头二：从红队的床后面看他冲过来（镜头慢慢往前推）
      const k = prog(t, T.tCh, T.tCc - T.tCh);
      st.look([lerp(-2.3, -2.0, k), 2.2, lerp(-19.6, -19.0, k)], [0.7, 1.55, -12.4], 36);
    } else if (t < T.tWide) {
      // 镜头三：近景；床碎的那一下镜头震一下
      const k = E.inOutSine(prog(t, T.tCc, T.tWide - T.tCc));
      st.look([lerp(4.8, 4.4, k), 2.9, lerp(-11.0, -11.4, k)], [0.6, 2.0, -14.9], 34);
      shake(st, t, T.tBreak, 0.09, 0.35);
    } else {
      // 镜头四：从碎掉的床边往后、往上拉，一直拉到能看见整张四队地图；念到片名时镜头抬一点，上面留给片名
      const k = E.inOutSine(prog(t, T.tWide, T.tTitle - T.tWide + 0.8));
      const k2 = E.inOutSine(prog(t, T.tTitle - 0.4, s.end - T.tTitle + 0.4));
      st.look([lerp(5, 13, k) + 2 * k2, lerp(6.5, 21, k) + 4 * k2, lerp(-26, -37, k) + 1 * k2], [lerp(0.8, 0, k), lerp(1.0, -1, k) + 5 * k2, lerp(-15, -3, k) + 3 * k2], 40);
    }
    return st;
  },
  look() { return 'saturate(1.2) brightness(1.02)'; },
  glow: 0.18,
  // 记分板上已经写了“示意画面”，它在的时候黑边上就不重复了
  label(t) { const T = coldT(); return t < T.tCh || t > T.tTitle + 0.3 ? { right: '示意画面' } : null; },
  overlay(g, t, s, stage) {
    const T = coldT();
    // 记分板：冲家的时候出现；红队床碎以后，✔ 变成剩下的人数
    const aSb = env(t, T.tCh, T.tTitle + 0.3, 0.25, 0.5);
    if (aSb > 0) HUD.scoreboard(g, '起床战争', TEAMS.map((tm, i) => ({ name: tm.name, color: tm.css, state: i === 0 && t >= T.tBreak ? 1 : 'yes' })), [], { alpha: aSb });
    // 床碎：屏幕中间弹出标题（后面垫一层暗，碎块里也看得清）
    O.scrim(g, W / 2, H * 0.42 + 10, 560, 150, 0.75 * env(t, T.tBreak, T.tWide + 0.15, 0.15, 0.4));
    HUD.title(g, t, T.tBreak + 0.04, T.tWide + 0.15, '床被拆了！', '红队无法再复活', { size: 84 });
    // 俯瞰：蓝队“床还在”，红队“床没了”
    if (t >= T.tWide && t < T.tTitle + 0.8) {
      const tNo = wordTime('C02', '床没了');
      const [gx, gy] = project(stage, TEAMS[1].bed[0], 1.7, TEAMS[1].bed[1]);
      pin(g, t, T.tWide + 0.3, T.tTitle + 0.2, gx, gy, '床还在', '死了能复活', { dx: 130, dy: -100, len: 190, size: 36 });
      const [rx, ry] = project(stage, TEAMS[0].bed[0], 1.5, TEAMS[0].bed[1]);
      pin(g, t, tNo, T.tTitle + 0.4, rx, ry, '床没了', '只剩最后一条命', { dx: -150, dy: -110, len: 230, size: 36 });
    }
    // 片名
    const y = 450;
    O.scrim(g, W / 2, y + 40, 760, 250, 0.7 * env(t, T.tTitle, s.end + 1, 0.6, 0.3));
    O.filmText(g, t, T.tTitle + 0.05, s.end + 1, '起床战争', W / 2, y, { size: 150, weight: 900, spacing: 14, spread: 30, fin: 0.7 });
    O.kicker(g, 'BED WARS', W / 2, y + 70, env(t, T.tTitle + 0.35, s.end + 1, 0.5, 0.3), { size: 28, spacing: 18, color: O.COL.bone });
    // C04：“谁发明的？”弹出一个问号；“最早叫什么？”浮出两个更早的名字
    const kQ = E.outBack(prog(t, T.tAsk, 0.35));
    if (kQ > 0) {
      g.save(); g.globalAlpha = clamp(prog(t, T.tAsk, 0.12));
      g.translate(W / 2 + 395, y - 8); g.scale(kQ, kQ);
      O.txt(g, '？', 0, 0, { size: 150, family: O.FONT.serif, weight: 900, color: O.COL.brass, align: 'center' });
      g.restore();
    }
    O.scrim(g, W / 2, 640, 560, 110, 0.6 * env(t, T.tOld + 0.1, s.end + 1, 0.5, 0.3));
    O.filmText(g, t, T.tOld + 0.2, s.end + 1, 'Rush？', W / 2 - 190, 650, { size: 60, weight: 600, spacing: 4, spread: 10, alpha: 0.92, fin: 0.45 });
    O.filmText(g, t, T.tOld + 0.42, s.end + 1, 'BedWars？', W / 2 + 190, 650, { size: 60, weight: 600, spacing: 4, spread: 10, alpha: 0.92, fin: 0.45 });
  },
};

// =================================================================== 1. 标题：夜里的浮岛和云海，镜头慢慢升起来
function titleWorld() {
  return once('title', () => {
    const st = new Stage({ preset: 'cine_moon', focus: [0, 0, -4], shadowSpan: 24, clouds: false });
    const v = new Voxels();
    for (const [x, y, z, r, sd] of [[0, 0, 0, 5, 1], [15, -2, -14, 4, 2], [-14, 1, -20, 4.5, 3], [26, 3, -40, 5, 4], [-28, -2, -46, 4, 5], [6, 5, -64, 6, 6]]) {
      island(v, x + 0.5, y, z + 0.5, r, 340 + sd);
      if (sd === 2 || sd === 6) tree(v, x + Math.round(r * 0.4), y + 1, z - Math.round(r * 0.3), 350 + sd, 4 + (sd % 2));
    }
    st.add(buildVoxelMesh(v));
    st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 5, 358, 0.25, (x, z) => Math.abs(x) < 2.5 && Math.abs(z - 1) < 2).filter(d => d[3] === 0)));
    const bed = makeBed('red'); at(bed, 0.8, 1, 1.2, 0.35); st.add(bed);
    const lamp = lantern(st, 2.6, lampPost(st, 2.6, -0.4, 1.6) + 0.21, -0.4, { i: 5, size: 0.42, d: 9 });
    const motes = new Motes(200, [[-10, 0.5, -14], [10, 9, 12]], { color: '#d6e4ff', size: 0.05, opacity: 0.45, seed: 13 }); st.add(motes);
    const mists = [mistLayer({ y: -5, color: '#2f4256', opacity: 0.55 }), mistLayer({ y: -10, color: '#18222c', opacity: 0.9, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, lamp, motes, mists };
  });
}
SCENES.title = {
  cues(s) { return [{ t: s.start, sfx: 'score', name: 'title' }, { t: s.start + 0.02, sfx: 'boom' }]; },
  frame(t, s) {
    const S = titleWorld();
    S.lamp.set(candle(t, 3)); S.motes.update(t); S.mists.forEach(m => m.update(t));
    // 机位低、仰拍：岛在画面下三分之一，上面是月亮和星空，留给片名
    const k = E.inOutSine(prog(t, s.start - 0.4, s.end - s.start + 0.8));
    S.st.look([lerp(3.2, 4.4, k), lerp(1.6, 2.8, k), lerp(12.5, 15.5, k)], [lerp(-1.5, -1.0, k), lerp(5.4, 5.0, k), -22], 34);
    return S.st;
  },
  overlay(g, t, s) {
    const a = env(t, s.start + 0.3, s.end, 0.6, 0.45);
    O.scrim(g, W / 2, 440, 820, 220, 0.7 * a);
    O.kicker(g, 'MINECRAFT  ·  MINIGAME ORIGINS', W / 2, 330, a, { size: 22, spacing: 9 });
    O.filmText(g, t, s.start + 0.45, s.end, '我的世界小游戏起源', W / 2, 432, { size: 96, weight: 900, spacing: 10, spread: 26, fout: 0.45 });
    O.rule(g, W / 2, 476, 560, E.inOutCubic(prog(t, s.start + 1.0, 0.9)), a);
    O.filmText(g, t, s.start + 1.25, s.end, '第一期 · 起床战争', W / 2, 542, { size: 44, weight: 600, spacing: 12, spread: 14, color: O.COL.brass, fout: 0.45 });
  },
};

// =================================================================== 2. 床（2011）
// 小木屋里的夜：窗口漏进来的月光、桌上的灯、一张红床 → “2011.02 · Beta 1.3” → 躺下、黑屏、天亮
// → 标出“重生点” → 切到屋外：原来这座小屋在一座浮岛上（为后面的起床战争地图埋伏笔）
function cabinWorld() {
  return once('cabin', () => {
    const st = new Stage({ preset: 'cine_room', focus: [0, 1, -1], shadowSpan: 10, clouds: false });
    const v = new Voxels();
    island(v, 0.5, 0, 0.5, 7.5, 330, { depth: 7 });
    // 屋子：内部 x -3..3、z -2..2；地板 y=0，墙 y=1..4，屋顶 y=5
    for (let x = -4; x <= 4; x++) for (let z = -3; z <= 3; z++) {
      v.set(x, 0, z, 'planks');
      const edge = x === -4 || x === 4 || z === -3 || z === 3;
      if (edge) for (let y = 1; y <= 4; y++) v.set(x, y, z, Math.abs(x) === 4 && Math.abs(z) === 3 ? 'log' : 'planks');
      v.set(x, 5, z, 'dark_planks');
    }
    for (let x = -1; x <= 1; x++) for (let y = 2; y <= 3; y++) v.set(x, y, -3, 'glass');   // 后墙的窗
    v.del(4, 1, 1); v.del(4, 2, 1);                                                          // 门洞
    v.set(2, 1, -2, 'dark_planks'); v.set(-3, 1, 2, 'craft');                               // 桌子、工作台
    tree(v, -6, 1, 3, 331, 5); tree(v, 5, 1, -5, 332, 4);
    st.add(buildVoxelMesh(v));
    st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 7.5, 333, 0.2, (x, z) => Math.abs(x) <= 4 && Math.abs(z) <= 3).filter(d => d[3] === 0)));
    const bed = makeBed('red'); at(bed, -1.5, 1, -1.5, 0); st.add(bed);
    const lamp = lantern(st, 2.5, 2.2, -1.5, { i: 4, size: 0.36, d: 9, glow: 1.6 });
    const sleeper = makePlayer({ classic: 'steve' }); at(sleeper, -0.62, 1, -1.5, Math.PI / 2); st.add(sleeper);
    const motes = new Motes(160, [[-3, 1, -2.6], [3, 4.6, 2.6]], { color: '#cfe0ff', size: 0.03, opacity: 0.5, seed: 21 }); st.add(motes);
    const mists = [mistLayer({ y: -6, color: '#c9a080', opacity: 0.5 }), mistLayer({ y: -11, color: '#4a3a46', opacity: 0.85, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, bed, lamp, sleeper, motes, mists };
  });
}
function bedT() {
  return { tLie: L('B03').start - 0.35, tWake: wordTime('B03', '还能') - 0.1, tOut: L('B04').start - 0.12 };
}
const ROOM_DAWN = () => ({ ...PRESETS.cine_dawn, hemiI: 0.3, exposure: 1.3, fillI: 0.15 });
SCENES.bed = {
  cuts() { const T = bedT(); return [T.tOut]; },
  cues(s) {
    const T = bedT();
    return [{ t: s.start, sfx: 'score', name: 'bed' }, { t: T.tLie + 0.4, sfx: 'swell', dur: T.tWake - T.tLie }, { t: T.tOut, sfx: 'score', name: 'reveal' }];
  },
  frame(t, s) {
    const T = bedT(), S = cabinWorld(), st = S.st;
    S.lamp.set(candle(t, 5)); S.motes.update(t); S.mists.forEach(m => m.update(t));
    // 睡觉：天色从夜里换到日出（黑屏的时候换，看不出跳变）
    const kDawn = E.inOutSine(prog(t, T.tLie + 0.5, T.tWake - T.tLie - 0.6));
    S.sleeper.group.visible = t >= T.tLie && t < T.tWake + 0.25;
    S.sleeper.pose({ lie: 1 });
    if (t < T.tOut) {
      st.setPreset(mixPreset('cine_room', ROOM_DAWN(), kDawn));
      // 屋里：从门边的角落慢慢推向床
      const k = E.inOutSine(prog(t, s.start, T.tOut - s.start));
      st.look([lerp(3.3, 2.1, k), lerp(2.7, 2.35, k), lerp(2.3, 1.2, k)], [lerp(-0.9, -1.2, k), lerp(1.7, 1.4, k), -2], 44);
      return st;
    }
    // 屋外：清晨，镜头慢慢拉远，露出整座浮岛
    st.setPreset('cine_dawn');
    const k = E.outCubic(prog(t, T.tOut, s.end - T.tOut + 0.6));
    st.look([lerp(-12, -21, k), lerp(6.5, 10.5, k), lerp(-14, -25, k)], [0.5, lerp(2.0, 0.8, k), 0.5], 36);
    return st;
  },
  overlay(g, t, s, stage) {
    const T = bedT();
    // 睡着：屏幕慢慢暗下去，天亮再亮起来（原版睡觉也是这样）
    const dark = Math.min(prog(t, T.tLie + 0.1, 0.6), 1 - prog(t, T.tWake - 0.5, 0.6));
    if (dark > 0) { g.fillStyle = `rgba(0,0,0,${0.72 * dark})`; g.fillRect(0, 0, W, H); }
    dateline(g, t, L('B02').start + 0.1, L('B02').end + 0.3, { kicker: 'BETA 1.3', date: '2011.02', caption: '床，第一次出现在我的世界里' });
    if (t >= T.tWake && t < T.tOut) {
      const [bx, by] = project(stage, -1.5, 1.6, -1.5);
      pin(g, t, wordTime('B03', '重生点') - 0.1, T.tOut, bx, by, '重生点', 'RESPAWN POINT', { dx: 150, dy: -150, len: 200 });
    }
  },
};

// =================================================================== 3. Rush（2012）
// 黄昏里两座对称的岛（红床 / 蓝床）→ 档案卡“2012.12 · Rush · Xisuma” → 战术俯视：路线、拆床、淘汰
// → 村民商店：方块、武器、盔甲 → 时间线上标出“目前可查、被引用最多的源头”
function duelWorld() {
  return once('duel', () => {
    const st = new Stage({ preset: 'cine_side', focus: [0, 0, 0], shadowSpan: 20, clouds: false });
    const v = new Voxels();
    island(v, -10.5, 0, 0.5, 4.6, 360); island(v, 11.5, 0, 0.5, 4.6, 361);
    island(v, 0.5, -3, -16.5, 5, 362); island(v, -36.5, 4, -38.5, 4, 363); island(v, 24.5, -4, -30.5, 6, 364);
    tree(v, 15, 1, -3, 366, 4);
    // 蓝队岛上的小摊：木板柜台 + 灯
    v.fill(-14, 1, 2, -12, 1, 2, 'dark_planks');
    st.add(buildVoxelMesh(v));
    st.add(decoMesh([...scatterDeco(v, -10.5, 0.5, 4.6, 367, 0.18, (x, z) => z > 0 && x < -9), ...scatterDeco(v, 11.5, 0.5, 4.6, 368, 0.18)].filter(d => d[3] === 0)));
    const red = makeBed('red'); at(red, 11.5, 1, 0.5, 0); st.add(red);
    const blue = makeBed('blue'); at(blue, -10.5, 1, -0.5, 0); st.add(blue);
    const reds = [[13.6, -1.6, -2.2], [12.8, 2.4, -1.2], [9.6, 2.6, -2.6]].map(([x, z, ry], i) => { const p = makePlayer({ classic: ['steve', 'alex', 'steve_hoodie'][i], armor: 'red' }); at(p, x, 1, z, ry); st.add(p); return p; });
    const blues = [[-8.2, 1.8, 1.4], [-9.4, -2.4, 1.2]].map(([x, z, ry], i) => { const p = makePlayer({ classic: ['alex', 'steve'][i], armor: 'blue' }); at(p, x, 1, z, ry); st.add(p); return p; });
    const villager = makeVillager(); at(villager, -13.45, 1, 1.25, 0.45); st.add(villager);
    const key = new THREE.PointLight('#ffd2a0', 5, 6, 1.5); key.position.set(-12.7, 3.1, 3.9); st.add(key);   // 给村民的脸补一点光
    const coins = [0, 1, 2].map(i => { const m = itemMesh('ingot', 'ingot_gold', 0.42); m.rotation.set(-Math.PI / 2, 0, 0.3 * i); m.position.set(-12.9 + i * 0.12, 2.03 + i * 0.045, 2.45 - i * 0.05); st.add(m); return m; });
    const lamp = lantern(st, -10.9, lampPost(st, -10.9, 1.7, 1.8) + 0.18, 1.7, { i: 5, size: 0.3, d: 8, glow: 1.4 });
    const goods = [['tile', 'wool_blue'], ['sword', 'sword_iron'], ['chest', 'chest_iron']].map(([shape, pal]) => {
      const m = shape === 'tile' ? blockMesh(pal, 0.4) : itemMesh(shape, pal, 0.62);
      st.add(m); return m;
    });
    const fx = new Bursts(200); st.add(fx.mesh);
    const motes = new Motes(160, [[-16, 0.8, -6], [16, 6, 6]], { color: '#ffc890', size: 0.05, opacity: 0.45, seed: 31 }); st.add(motes);
    const mists = [mistLayer({ y: -8, color: '#b88468', opacity: 0.5 }), mistLayer({ y: -14, color: '#46323e', opacity: 0.85, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, red, blue, reds, blues, villager, lamp, goods, fx, motes, mists };
  });
}
function rushT() {
  return {
    tCard: L('R02').start - 0.1, tMap: L('R03').start - 0.12, tShop: L('R04').start - 0.12, tEnd: L('R05').start - 0.12,
    tPath: wordTime('R03', '拆掉'), tBreak: wordTime('R03', '床') + 0.15, tKill: wordTime('R03', '再把'),
  };
}
SCENES.rush = {
  year: 2012,
  cuts() { const T = rushT(); return [T.tCard, T.tMap, T.tShop, T.tEnd]; },
  cues(s) {
    const T = rushT(), c = [{ t: s.start, sfx: 'score', name: 'duel' }, { t: T.tBreak, sfx: 'break' }];
    for (let i = 0; i < 3; i++) c.push({ t: T.tKill + 0.35 + i * 0.32, sfx: 'tick' });
    c.push({ t: T.tShop, sfx: 'score', name: 'shop' });
    for (const w of ['方块', '武器', '盔甲']) c.push({ t: wordTime('R04', w), sfx: 'pluck' });
    c.push({ t: T.tEnd, sfx: 'score', name: 'source' });
    return c;
  },
  frame(t, s) {
    const T = rushT(), S = duelWorld(), st = S.st;
    S.motes.update(t); S.mists.forEach(m => m.update(t)); S.lamp.set(candle(t, 2));
    if (!S.burst) { S.fx.add(T.tBreak, [11.5, 1.4, 0.5], { n: 110, speed: 4.2, gravity: 12, size: 0.08, colors: ['#b8433b', '#9a332d', '#e3e1da', '#a8834f'], seed: 41, life: 1.6 }); S.burst = true; }
    S.fx.update(t);
    S.red.group.visible = t < T.tBreak;
    S.reds.forEach((p, i) => { p.group.visible = t < T.tKill + 0.35 + i * 0.32; p.pose({ look: [Math.sin(t * 0.7 + i) * 0.4, 0] }); });
    S.blues.forEach((p, i) => p.pose({ look: [Math.sin(t * 0.6 + i * 2) * 0.3, 0] }));
    S.villager.pose({ look: [Math.sin(t * 0.8) * 0.25, 0.05] });
    S.goods.forEach((m, i) => {
      const t0 = wordTime('R04', ['方块', '武器', '盔甲'][i]) - 0.1, k = E.outCubic(prog(t, t0, 0.5));
      m.visible = t >= T.tShop && k > 0;
      m.position.set(-11.85 + (i - 1) * 0.78, 2.36 + 0.04 * Math.sin(t * 2 + i) + (1 - k) * -0.25, 2.55);
      m.rotation.y = t * 1.2 + i;
      m.scale.setScalar((i === 0 ? 0.4 : 0.62) * Math.max(0.001, k));
    });
    if (t < T.tCard) {
      // 两座岛中间慢慢升起来：左右对称的对决构图
      const k = E.inOutSine(prog(t, s.start, T.tCard - s.start));
      st.look([0.5, lerp(4.5, 9, k), lerp(22, 28, k)], [0.5, lerp(1.2, 0.4, k), 0], 42);
    } else if (t < T.tMap) {
      // 绕着红队岛慢慢转，岛在画面右边，左边留给档案卡
      const a = lerp(0.9, 0.55, E.inOutSine(prog(t, T.tCard, T.tMap - T.tCard)));
      st.look([11.5 + Math.sin(a) * 17, 5.5, 0.5 + Math.cos(a) * 17], [6.4, 1.2, -1], 34);
    } else if (t < T.tShop) {
      // 战术俯视
      const k = E.inOutSine(prog(t, T.tMap, T.tShop - T.tMap));
      st.look([lerp(-1, 1, k), 27, lerp(10.5, 9.5, k)], [0.5, 0, 0.3], 40);
    } else if (t < T.tEnd) {
      // 村民的小摊
      const k = E.inOutSine(prog(t, T.tShop, T.tEnd - T.tShop));
      st.look([lerp(-11.2, -11.6, k), lerp(3.1, 2.9, k), lerp(9.0, 7.9, k)], [-12.5, 2.0, 1.8], 34);
    } else {
      const k = E.inOutSine(prog(t, T.tEnd, s.end - T.tEnd + 0.4));
      st.look([lerp(-3, 3, k), lerp(9, 10, k), lerp(26, 27, k)], [0.5, 0.5, 0], 36);
    }
    return st;
  },
  label(t) { return { right: '示意画面' }; },
  overlay(g, t, s, stage) {
    const T = rushT();
    if (t >= T.tCard && t < T.tMap) {
      dateline(g, t, T.tCard + 0.15, T.tMap + 0.1, { kicker: 'YOUTUBE · PVP MAP', date: '2012.12', caption: 'Xisuma 发布对战地图' });
      O.filmText(g, t, wordTime('R02', '叫') + 0.05, T.tMap + 0.1, 'Rush', 150, 700, { align: 'left', size: 120, weight: 900, spacing: 6, spread: 20, color: O.COL.bone });
    }
    if (t >= T.tMap && t < T.tShop) {
      // 战术线：蓝队岛 → 红床；拆床后打叉；红队的人一个个打叉
      const [bx, by] = project(stage, -8.5, 1, 0.3), [rx, ry] = project(stage, 11.5, 1, 0.5);
      const k = E.inOutCubic(prog(t, T.tPath, 0.9)), a = 1 - prog(t, T.tShop - 0.3, 0.3);
      g.save(); g.globalAlpha = a; g.strokeStyle = O.COL.bone; g.lineWidth = 2; g.setLineDash([14, 10]);
      g.beginPath(); g.moveTo(bx, by); g.lineTo(lerp(bx, rx - 40, k), lerp(by, ry, k)); g.stroke(); g.setLineDash([]);
      if (k >= 1) { g.beginPath(); g.moveTo(rx - 40, ry); g.lineTo(rx - 58, ry - 9); g.moveTo(rx - 40, ry); g.lineTo(rx - 58, ry + 9); g.stroke(); }
      g.restore();
      const cross = (x, y, t0, size = 26) => {
        const kk = E.outCubic(prog(t, t0, 0.35)); if (kk <= 0) return;
        g.save(); g.globalAlpha = a; g.strokeStyle = '#e0614f'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(x - size * kk, y - size * kk); g.lineTo(x + size * kk, y + size * kk); g.moveTo(x + size * kk, y - size * kk); g.lineTo(x - size * kk, y + size * kk); g.stroke(); g.restore();
      };
      cross(rx, ry, T.tBreak, 34);
      [[13.6, -1.6], [12.8, 2.4], [9.6, 2.6]].forEach(([x, z], i) => { const [px, py] = project(stage, x, 1.9, z); cross(px, py, T.tKill + 0.35 + i * 0.32, 18); });
      O.kicker(g, '① 拆掉对面的床', 150, 266, env(t, T.tPath, T.tShop, 0.4, 0.3), { align: 'left', size: 32, spacing: 4, color: O.COL.bone, family: O.FONT.sans });
      O.kicker(g, '② 把他们全部淘汰', 150, 322, env(t, T.tKill, T.tShop, 0.4, 0.3), { align: 'left', size: 32, spacing: 4, color: O.COL.bone, family: O.FONT.sans });
    }
    if (t >= T.tShop && t < T.tEnd) {
      ['方块', '武器', '盔甲'].forEach((w, i) => {
        const [x, y] = project(stage, -11.85 + (i - 1) * 0.78, 1.55, 3.02);
        O.filmText(g, t, wordTime('R04', w), T.tEnd, w, x, y, { size: 30, weight: 600, spacing: 4, spread: 6, fin: 0.5, blurIn: 4 });
      });
    }
    if (t >= T.tEnd) timeline(g, t, T.tEnd + 0.1, s.end + 0.3, 2012, 'Rush · 目前可查、被引用最多的源头');
  },
};
// 时间线：一条细线 + 2011…2021 的刻度，高亮某一年，下面一句说明
function timeline(g, t, t0, t1, year, caption, span = [2011, 2021]) {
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

// =================================================================== 4. 欧洲：原版“多人游戏”服务器列表（示意），一条条亮起来的都是 Rush
// 服务器名打了码，不指向任何具体的服务器；MOTD 用法语 / 德语写着玩法名
const blankWorld = () => once('blank', () => new Stage({ preset: 'cine_night', clouds: false }));
SCENES.europe = {
  cues(s) {
    const c = [{ t: s.start, sfx: 'score', name: 'europe' }];
    for (let i = 0; i < 5; i++) c.push({ t: s.start + 0.5 + i * 0.55, sfx: 'click' });
    return c;
  },
  frame() { return blankWorld(); },
  label() { return { right: '示意画面' }; },
  overlay(g, t, s) {
    const R = '#ffaa00', G = '#aaaaaa', Wt = '#ffffff';
    const list = [
      { icon: 'tile:wool_red', name: 'Serveur PvP Mini-Jeux', motd: [['Rush', R], [' · PvP · Survie', G]], motd2: [['Nouvelle map Rush !', Wt]], players: '1204/2000' },
      { icon: 'tile:grass_top', name: 'Minispiele Netzwerk', motd: [['Rush', R], [' · SkyWars · SurvivalGames', G]], players: '587/1000' },
      { icon: 'tile:wool_blue', name: 'Serveur Faction FR', motd: [['Rush 4x4', R], [' · Faction · UHC', G]], players: '842/1500', hot: true },
      { icon: 'tile:end_stone', name: 'EU Minigames Network', motd: [['Rush', R], [' · Build Battle · Duels', G]], players: '316/800' },
      { icon: 'tile:wool_yellow', name: 'Communauté Mini-Jeux', motd: [['Rush', R], [' · Hunger Games', G]], players: '208/500' },
    ].map((e, i) => ({ ...e, t: s.start + 0.5 + i * 0.55 }));
    // 镜头感：整个界面极慢地推近
    const k = E.inOutSine(prog(t, s.start, s.end - s.start));
    g.save(); g.translate(W / 2, H / 2); g.scale(1 + 0.06 * k, 1 + 0.06 * k); g.translate(-W / 2, -H / 2);
    HUD.serverList(g, t, list, { y: 250 });
    g.restore();
    // “法国服务器还管它叫 Rush”：给每个 Rush 画一道暖色的下划线
    const t1 = wordTime('E01', '法国') - 0.1;
    if (t >= t1) {
      const kk = E.inOutCubic(prog(t, t1, 0.6));
      g.save(); g.translate(W / 2, H / 2); g.scale(1 + 0.06 * k, 1 + 0.06 * k); g.translate(-W / 2, -H / 2);
      g.fillStyle = O.COL.brass;
      list.forEach((e, i) => { const y = 250 + i * (108 + 12) + 63 + 8, x = (W - 915) / 2 + 105; g.fillRect(x, y, (e.motd[0][0].length * 13 + 4) * kk, 3); });
      g.restore();
    }
  },
};

// =================================================================== 5. 德国（2014–2015）
// 夜里的八队地图俯瞰 + “BedWars” → GommeHD 一口气放出 7 张地图 → 论坛问答卡 → 铜铁金三种资源 → BedwarsRel 开源，到处都开了服
const TEAM8 = ['red', 'blue', 'green', 'yellow', 'cyan', 'white', 'pink', 'gray'];
function ringWorld() {
  return once('ring', () => {
    const st = new Stage({ preset: 'cine_night', focus: [0, 0, 0], shadowSpan: 26, clouds: false });
    const v = new Voxels();
    island(v, 0.5, 0, 0.5, 5, 400);
    const bases = TEAM8.map((tm, i) => {
      const a = i / 8 * Math.PI * 2, x = Math.round(Math.cos(a) * 18), z = Math.round(Math.sin(a) * 18);
      island(v, x + 0.5, 0, z + 0.5, 3.6, 401 + i);
      return [x + 0.5, z + 0.5, a, tm];
    });
    v.set(-2, 1, 0, 'copper'); v.set(0, 1, 0, 'iron'); v.set(2, 1, 0, 'gold');   // 中岛上的三种资源点
    st.add(buildVoxelMesh(v));
    bases.forEach(([x, z, a, tm]) => { const b = makeBed(tm); at(b, x, 1, z, -a + Math.PI / 2); st.add(b); });
    const lamps = bases.filter((b, i) => i % 2 === 0).map(([x, z]) => lantern(st, x + 1.6, lampPost(st, x + 1.6, z + 1.6, 1.6) + 0.18, z + 1.6, { i: 5, size: 0.32, d: 9, glow: 1.6 }));
    const pops = [['ingot_bronze', -1.5], ['ingot_iron', 0.5], ['ingot_gold', 2.5]].map(([pal, x]) => popper(st, 'ingot', pal, x, 1.85, 0.5, 3, 0.5));
    const motes = new Motes(200, [[-24, 0.5, -24], [24, 8, 24]], { color: '#cfe0ff', size: 0.06, opacity: 0.4, seed: 41 }); st.add(motes);
    const mists = [mistLayer({ y: -7, color: '#2c3d4e', opacity: 0.55 }), mistLayer({ y: -12, color: '#18222c', opacity: 0.9, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, lamps, pops, motes, mists };
  });
}
const MAP_TOPS = [['grass', 'dirt', 'stone'], ['sandstone', 'sandstone', 'stone'], ['snow', 'dirt', 'stone'], ['end_stone', 'end_stone', 'obsidian'], ['clay', 'clay', 'stone_dark'], ['stone', 'stone_dark', 'stone_dark'], ['bricks', 'clay', 'stone_dark']];
function mapsWorld() {
  return once('maps', () => {
    const st = new Stage({ preset: 'cine_moon', focus: [0, 0, -6], shadowSpan: 30, clouds: false });
    const maps = MAP_TOPS.map(([top, mid, bottom], i) => {
      const v = new Voxels(); island(v, 0, 0, 0, 2.6, 420 + i, { top, mid, bottom, depth: 4 });
      const grp = new THREE.Group(); grp.add(buildVoxelMesh(v));
      const b = makeBed(TEAM8[i]); at(b, 0.5, 1, 0.5, 0.4); grp.add(b.group);
      grp.position.set((i - 3) * 6.5, 0, 0); st.add(grp);
      return grp;
    });
    // BedwarsRel 之后：远处一座座小岛冒出来（各家服务器都开了）
    const R = rng(430), many = [];
    for (let i = 0; i < 26; i++) {
      const v = new Voxels(); const [top, mid, bottom] = MAP_TOPS[i % 7];
      island(v, 0, 0, 0, 1.4 + R() * 1.2, 440 + i, { top, mid, bottom, depth: 3 });
      const grp = new THREE.Group(); grp.add(buildVoxelMesh(v));
      grp.position.set((R() - 0.5) * 70, -4 + R() * 9, -12 - R() * 45); grp.visible = false; st.add(grp);
      many.push({ grp, t: R() });
    }
    const mists = [mistLayer({ y: -7, color: '#2f4256', opacity: 0.55 }), mistLayer({ y: -12, color: '#18222c', opacity: 0.9, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, maps, many, mists };
  });
}
function gerT() {
  return { tMaps: L('G02').start - 0.1, tForum: L('G03').start - 0.12, tRes: L('G05').start - 0.12, tRel: L('G06').start - 0.12 };
}
SCENES.germany = {
  year: 2014,
  cuts() { const T = gerT(); return [T.tMaps, T.tForum, T.tRes, T.tRel]; },
  cues(s) {
    const T = gerT(), c = [{ t: s.start, sfx: 'score', name: 'germany' }];
    for (let i = 0; i < 7; i++) c.push({ t: wordTime('G02', '一口气') + i * 0.22, sfx: 'pluck' });
    c.push({ t: T.tForum, sfx: 'score', name: 'forum' }, { t: L('G04').start, sfx: 'click' });
    c.push({ t: T.tRes, sfx: 'score', name: 'germany2' });
    return c;
  },
  frame(t, s) {
    const T = gerT();
    if (t < T.tMaps || (t >= T.tForum && t < T.tRel)) {
      const S = ringWorld(), st = S.st;
      S.motes.update(t); S.mists.forEach(m => m.update(t)); S.lamps.forEach((l, i) => l.set(candle(t, i)));
      S.pops.forEach(p => p.update(t, 1.3, t >= T.tRes));
      if (t < T.tMaps) {
        const a = 0.5 + 0.25 * E.inOutSine(prog(t, s.start, T.tMaps - s.start));
        st.look([Math.cos(a) * 34, 17, Math.sin(a) * 34], [0, -1, 0], 40);
      } else if (t < T.tRes) {
        st.look([Math.cos(1.2) * 30, 14, Math.sin(1.2) * 30], [0, 0, 0], 40);
      } else {
        // 资源点特写
        const k = E.inOutSine(prog(t, T.tRes, T.tRel - T.tRes));
        st.look([lerp(1.6, 0.9, k), lerp(3.3, 3.1, k), lerp(8.4, 7.2, k)], [0.5, 2.25, 0.5], 34);
      }
      return st;
    }
    const S = mapsWorld(), st = S.st;
    S.mists.forEach(m => m.update(t));
    const t7 = wordTime('G02', '一口气');
    S.maps.forEach((m, i) => { const k = E.outCubic(prog(t, T.tMaps + 0.3 + i * 0.3, 0.8)); m.visible = t >= T.tRel || k > 0; m.scale.setScalar(t >= T.tRel ? 1 : Math.max(0.001, k)); m.position.y = (1 - (t >= T.tRel ? 1 : k)) * -3; });
    S.many.forEach(({ grp, t: r }) => { const k = E.outCubic(prog(t, T.tRel + 0.6 + r * 3.2, 0.7)); grp.visible = k > 0.01; grp.scale.setScalar(Math.max(0.001, k)); });
    if (t < T.tForum) {
      const k = E.inOutSine(prog(t, T.tMaps, T.tForum - T.tMaps));
      st.look([lerp(-5, 5, k), 10, 40], [lerp(-2, 2, k), 0, 0], 38);
    } else {
      const k = E.inOutSine(prog(t, T.tRel, s.end - T.tRel));
      st.look([lerp(4, 0, k), lerp(10, 16, k), lerp(32, 40, k)], [0, 0, -12], 40);
    }
    return st;
  },
  blur(t) { const T = gerT(); return t >= T.tForum && t < T.tRes ? 1 : 0; },
  label() { return { right: '示意画面' }; },
  overlay(g, t, s, stage) {
    const T = gerT();
    if (t < T.tMaps) {
      O.scrim(g, W / 2, 520, 700, 220, env(t, s.start + 0.3, T.tMaps, 0.6, 0.3));
      O.filmText(g, t, s.start + 0.4, T.tMaps + 0.1, 'BedWars', W / 2, 540, { size: 150, weight: 900, spacing: 8, spread: 26, fout: 0.3 });
      const k = E.inOutCubic(prog(t, s.start + 1.0, 0.8)), a = env(t, s.start + 1.0, T.tMaps + 0.1, 0.5, 0.3);
      g.save(); g.globalAlpha = a;
      ['#1c1c1c', '#c8323a', '#e0b030'].forEach((c, i) => { g.fillStyle = c; g.fillRect(W / 2 - 105 + i * 70, 590, 70 * k, 5); });
      g.restore();
    } else if (t < T.tForum) {
      dateline(g, t, T.tMaps + 0.1, T.tForum + 0.1, { kicker: 'GOMMEHD.NET', date: '2014.06', caption: '上线 BedWars，首发 7 张地图', y: 330 });
      const t7 = wordTime('G02', '一口气');
      S_maps_numbers(g, t, t7, T.tForum, stage);
    } else if (t < T.tRes) {
      quoteCard(g, t, T.tForum + 0.15, T.tRes + 0.1, 330, 250, 980, '玩家提问', '“BedWars 是你们发明的吗？”');
      quoteCard(g, t, L('G04').start - 0.05, T.tRes + 0.1, 610, 470, 1000, '官方回复', '“不是。它改编自别的服务器上已有的 Rush 玩法。”', { note: '论坛帖子大意，原帖为德语' });
    } else if (t < T.tRel) {
      [['铜', -1.5], ['铁', 0.5], ['金', 2.5]].forEach(([w, x], i) => {
        const [px, py] = project(stage, x, 1.5, 1.02);
        O.filmText(g, t, wordTime('G05', w) - 0.05, T.tRel, w, px, py + 16, { size: 46, weight: 900, spacing: 2, spread: 8, fin: 0.5, blurIn: 5 });
      });
    } else {
      dateline(g, t, T.tRel + 0.1, s.end + 0.3, { kicker: 'SPIGOT · 开源插件', date: '2015.05', caption: 'BedwarsRel 发布，谁都能开一局', y: 330 });
    }
  },
};
// 七张地图下面的编号
function S_maps_numbers(g, t, t7, t1, stage) {
  for (let i = 0; i < 7; i++) {
    const [x, y] = project(stage, (i - 3) * 6.5 + 0.5, -4.2, 0.5);
    O.filmText(g, t, t7 + i * 0.22 + 0.2, t1, String(i + 1), x, y, { size: 40, weight: 600, spacing: 0, spread: 4, fin: 0.4, blurIn: 4, alpha: 0.8 });
  }
}

// =================================================================== 6. EggWars（2015）
// 末地一样的紫色夜：床在台子上慢慢变成龙蛋 → 资源点一级一级升上去 → “EggWars” → 守床和守蛋的两座岛并排
function eggWorld() {
  return once('egg', () => {
    const st = new Stage({ preset: 'cine_end', focus: [0, 0, 0], shadowSpan: 22, clouds: false });
    const v = new Voxels();
    island(v, 9.5, 0, 0.5, 4.6, 470, { top: 'end_stone', mid: 'end_stone', bottom: 'obsidian' });
    island(v, -8.5, 0, 0.5, 4.6, 471);
    v.fill(9, 1, 0, 10, 1, 1, 'obsidian');           // 放蛋的台子
    v.set(13, 1, -3, 'iron');                         // 资源点
    island(v, 2.5, -4, -22.5, 6, 473, { top: 'end_stone', mid: 'end_stone', bottom: 'obsidian' }); island(v, -26.5, 3, -36.5, 5, 474);
    st.add(buildVoxelMesh(v));
    const bed = makeBed('red'); at(bed, 9.9, 2, 0.95, 0); st.add(bed);
    const egg = dragonEgg(1.25); egg.position.set(10, 2, 1); st.add(egg);
    const eggGlow = makeGlow('#b45cff', 3.4, 0.5); eggGlow.position.set(10, 2.8, 1); st.add(eggGlow);
    const bed2 = makeBed('red'); at(bed2, -8.5, 1, 0.5, 0); st.add(bed2);
    const egg2 = dragonEgg(1.25); egg2.position.set(10, 2, 1); egg2.visible = false;
    const pop = popper(st, 'ingot', 'ingot_iron', 13.5, 1.9, -2.5, 3, 0.5);
    const motes = new Motes(180, [[-16, 0.5, -8], [18, 7, 8]], { color: '#d6c8ff', size: 0.05, opacity: 0.45, seed: 47 }); st.add(motes);
    const mists = [mistLayer({ y: -7, color: '#3a2c55', opacity: 0.55 }), mistLayer({ y: -12, color: '#160f22', opacity: 0.9, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, bed, egg, eggGlow, pop, motes, mists };
  });
}
function eggT() {
  return { tMorph: wordTime('W01', '床换成'), tUp: wordTime('W01', '资源点') - 0.1, tTitle: wordTime('W01', 'EggWars') - 0.15, tBoth: L('W02').start - 0.12 };
}
SCENES.eggwars = {
  year: 2015,
  cuts() { const T = eggT(); return [T.tUp, T.tBoth]; },
  cues(s) {
    const T = eggT(), c = [{ t: s.start, sfx: 'score', name: 'egg' }, { t: T.tMorph + 0.2, sfx: 'swell', dur: 1.2 }];
    for (let i = 0; i < 3; i++) c.push({ t: T.tUp + 0.5 + i * 0.45, sfx: 'ding' });
    c.push({ t: T.tTitle, sfx: 'boom' }, { t: T.tBoth, sfx: 'score', name: 'both' });
    return c;
  },
  frame(t, s) {
    const T = eggT(), S = eggWorld(), st = S.st;
    S.motes.update(t); S.mists.forEach(m => m.update(t));
    const km = E.inOutCubic(prog(t, T.tMorph + 0.2, 1.0));
    S.bed.group.scale.setScalar(Math.max(0.001, 1 - km)); S.bed.group.visible = km < 0.99;
    S.egg.scale.setScalar(Math.max(0.001, km) * 1.25 / 16); S.egg.visible = km > 0.01;
    S.egg.rotation.y = t * 0.3;
    S.eggGlow.material.opacity = 0.5 * km * (0.85 + 0.15 * Math.sin(t * 3));
    const lvl = t < T.tUp + 0.5 ? 0 : t < T.tUp + 0.95 ? 1 : t < T.tUp + 1.4 ? 2 : 3;
    S.pop.update(t, [1.6, 1.2, 0.8, 0.5][lvl], true);
    if (t < T.tUp) {
      const k = E.inOutSine(prog(t, s.start, T.tUp - s.start));
      st.look([lerp(17.5, 16.2, k), lerp(5.0, 4.4, k), lerp(10, 8.6, k)], [10, 2.5, 1], 32);
    } else if (t < T.tBoth) {
      const k = E.inOutSine(prog(t, T.tUp, T.tBoth - T.tUp));
      st.look([lerp(18.2, 18.8, k), lerp(3.9, 4.4, k), lerp(3.2, 5.0, k)], [lerp(13.4, 12.6, k), 2.3, lerp(-2.6, -1.8, k)], 36);
    } else {
      const k = E.inOutSine(prog(t, T.tBoth, s.end - T.tBoth + 0.4));
      st.look([0.5, lerp(5.5, 6.5, k), lerp(25, 21, k)], [0.5, 1.4, 0.5], 40);
    }
    return st;
  },
  label() { return { right: '示意画面' }; },
  overlay(g, t, s, stage) {
    const T = eggT();
    if (t >= T.tUp && t < T.tBoth) {
      const [x, y] = project(stage, 13.5, 2.2, -2.5);
      const lvl = t < T.tUp + 0.5 ? 0 : t < T.tUp + 0.95 ? 1 : t < T.tUp + 1.4 ? 2 : 3;
      if (lvl > 0) O.txt(g, ['', 'I', 'II', 'III'][lvl], x + 90, y - 30, { size: 64, family: O.FONT.serif, weight: 600, color: O.COL.brass, shadowBlur: 20 });
      O.kicker(g, '资源点升级', x + 92, y + 12, env(t, T.tUp + 0.4, T.tTitle, 0.4, 0.3), { align: 'left', size: 24, spacing: 4, color: O.COL.bone, family: O.FONT.sans });
      O.scrim(g, W / 2, 470, 620, 200, env(t, T.tTitle, T.tBoth + 0.2, 0.5, 0.3));
      O.filmText(g, t, T.tTitle, T.tBoth + 0.2, 'EggWars', W / 2, 500, { size: 140, weight: 900, spacing: 8, spread: 24, fout: 0.3 });
      O.kicker(g, 'CUBECRAFT  ·  2015.06', W / 2, 562, env(t, T.tTitle + 0.4, T.tBoth + 0.2, 0.5, 0.3), { size: 24, spacing: 8, color: O.COL.brass });
    }
    if (t >= T.tBoth) {
      const a = env(t, T.tBoth + 0.3, s.end + 0.3, 0.6, 0.3);
      const [lx, ly] = project(stage, -8.5, 3.2, 0.5), [rx, ry] = project(stage, 10, 4.2, 1);
      O.kicker(g, '守床', lx, ly, a, { size: 34, spacing: 8, color: O.COL.bone, family: O.FONT.serif, weight: 600 });
      O.kicker(g, '守蛋', rx, ry, a, { size: 34, spacing: 8, color: O.COL.bone, family: O.FONT.serif, weight: 600 });
    }
  },
};

// =================================================================== 7. 国内：YC（2015–2016）
// 回到开场那座深夜的主城（就是它）→ “YOURCRAFT · 2015” → 采访回顾 → 两个年轻人隔着半个地球 → 资源池、回城卷轴、击退棒
// → “起床”这个网名变成“起床战争” → 同时在线破万、进服排队 → 关服的两种说法 → 2016.09 熄灯 → 只剩一张床，名字留了下来
function farWorld() {
  return once('far', () => {
    const st = new Stage({ preset: 'cine_moon', focus: [0, 0, 0], shadowSpan: 30, clouds: false });
    const v = new Voxels();
    island(v, -10.5, 0, 0.5, 3.4, 480); island(v, 11.5, 0, 0.5, 3.4, 481);
    st.add(buildVoxelMesh(v));
    const a = makePlayer({ classic: 'alex' }); at(a, -10.5, 1, 0.5, Math.PI / 2); st.add(a);
    const b = makePlayer({ classic: 'steve' }); at(b, 11.5, 1, 0.5, -Math.PI / 2); st.add(b);
    const l1 = lantern(st, -9.2, lampPost(st, -9.2, -0.8, 1.6) + 0.18, -0.8, { i: 4, size: 0.3, d: 7 });
    const l2 = lantern(st, 12.8, lampPost(st, 12.8, -0.8, 1.6) + 0.18, -0.8, { i: 4, size: 0.3, d: 7 });
    const mists = [mistLayer({ y: -6, color: '#2f4256', opacity: 0.55 }), mistLayer({ y: -11, color: '#18222c', opacity: 0.9, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, a, b, lamps: [l1, l2], mists };
  });
}
function showcaseWorld() {
  return once('showcase', () => {
    const st = new Stage({ preset: 'cine_room', focus: [0, 0, 0], shadowSpan: 10, clouds: false });
    const v = new Voxels();
    for (let x = -7; x <= 7; x++) for (let z = -4; z <= 3; z++) v.set(x, 0, z, 'stone_dark');
    for (const x of [-3, 0, 3]) { v.set(x, 1, 0, 'stone'); v.set(x, 2, 0, 'stone_dark'); }
    v.set(-3, 3, 0, 'iron');
    st.add(buildVoxelMesh(v));
    const scroll = itemMesh('scroll', 'scroll', 1.15), stick = itemMesh('stick', 'stick_kb', 1.15);
    st.add(scroll); st.add(stick);
    const spots = [-2.5, 0.5, 3.5].map(x => { const l = new THREE.SpotLight('#ffe2b8', 30, 9, 0.42, 0.6, 1.5); l.position.set(x, 7, 2.2); l.target.position.set(x, 2.5, 0.5); st.add(l); st.add(l.target); return l; });
    const pop = popper(st, 'ingot', 'ingot_gold', -2.5, 3.9, 0.5, 3, 0.55);
    return { st, scroll, stick, pop, spots };
  });
}
function ycT() {
  return {
    tB: L('Y02').start - 0.1, tC: L('Y03').start - 0.1, tD: L('Y04').start - 0.1, tE: L('Y05').start - 0.1, tE2: wordTime('Y05', '加上了'),
    tF: L('Y07').start - 0.1, tG: L('Y08').start - 0.1, tH: L('Y09').start - 0.1, tI: L('Y11').start - 0.1, tJ: L('Y12').start - 0.3,
  };
}
SCENES.yc = {
  year: 2015,
  cuts() { const T = ycT(); return [T.tB, T.tC, T.tD, T.tE, T.tE2, T.tF, T.tG, T.tH, T.tI, { t: T.tJ, style: 'dip' }]; },
  cues(s) {
    const T = ycT(), c = [{ t: s.start, sfx: 'score', name: 'yc' }];
    c.push({ t: T.tE2, sfx: 'pluck' }, { t: wordTime('Y06', '回城卷轴'), sfx: 'pluck' }, { t: wordTime('Y06', '击退棒'), sfx: 'pluck' });
    c.push({ t: wordTime('Y07', '起床') + 0.2, sfx: 'ding' }, { t: T.tG + 0.3, sfx: 'count' });
    c.push({ t: T.tH, sfx: 'score', name: 'decline' });
    for (let i = 0; i < 9; i++) c.push({ t: T.tI + 0.35 + i * 0.12, sfx: 'snuff' });
    c.push({ t: T.tI + 1.5, sfx: 'off' }, { t: T.tJ, sfx: 'score', name: 'remain' });
    return c;
  },
  frame(t, s) {
    const T = ycT();
    {
      if (t < T.tC || t >= T.tG) {
        // 主城：活着的（Y01–Y02、Y08）、衰落（Y09–Y10，模糊做底）、熄灯（Y11）、空了（Y12）
        const S = plazaWorld(), st = S.st;
        S.motes.update(t); S.mists.forEach(m => m.update(t));
        const out = i => T.tI + 0.35 + (i % 9) * 0.12;
        S.lamps.forEach((l, i) => l.set(t < T.tI ? candle(t, i) : (t < out(i) ? candle(t, i) : (t >= T.tJ && i === 8 ? candle(t, i) * 0.8 : 0))));
        const gone = i => t >= T.tJ || (t >= T.tI && t >= T.tI + 0.3 + hash(i * 5 + 1) * 1.1);
        S.crowd.update(t, i => (gone(i) ? 0 : 1), 0);
        if (S.bedY === undefined) { S.bedY = makeBed('red'); at(S.bedY, 0.6, 2, 1.7, 0.25); st.add(S.bedY); }
        S.bedY.group.visible = t >= T.tJ;
        if (t < T.tB) {
          const k = E.inOutSine(prog(t, s.start, T.tB - s.start));
          st.look([lerp(-12, -6, k), lerp(11, 7, k), lerp(24, 22, k)], [0.5, 1.5, 0.5], 34);
        } else if (t < T.tC) {
          const k = E.inOutSine(prog(t, T.tB, T.tC - T.tB));
          st.look([lerp(16, 12, k), lerp(4.5, 3.8, k), lerp(16, 13, k)], [lerp(3, 1, k), 2, 0.5], 34);
        } else if (t < T.tH) {
          st.look([lerp(4, 2, prog(t, T.tG, 7)), 15, 26], [0.5, 0, 0], 36);
        } else if (t < T.tJ) {
          const k = E.inOutSine(prog(t, T.tH, T.tJ - T.tH));
          st.look([lerp(2.2, 1.6, k), lerp(4.6, 4.1, k), lerp(21, 17, k)], [0.5, 1.7, 0.5], 28);
        } else {
          const k = E.inOutSine(prog(t, T.tJ, s.end - T.tJ + 0.5));
          st.look([lerp(3.6, 3.0, k), lerp(3.0, 3.5, k), lerp(8.8, 10.8, k)], [0.6, 2.7, 1.0], 34);
        }
        return st;
      }
    }
    if (t >= T.tD && t < T.tE) {
      const S = farWorld(), st = S.st;
      S.mists.forEach(m => m.update(t)); S.lamps.forEach((l, i) => l.set(candle(t, i)));
      S.a.pose({ look: [0, -0.05] }); S.b.pose({ look: [0, -0.05] });
      const k = E.inOutSine(prog(t, T.tD, T.tE - T.tD));
      st.look([0.5, lerp(3.2, 4.0, k), lerp(21, 25, k)], [0.5, 2.6, 0], 40);
      return st;
    }
    if (t >= T.tE2 && t < T.tF) {
      const S = showcaseWorld(), st = S.st;
      S.scroll.position.set(0.5, 3.9 + 0.05 * Math.sin(t * 2), 0.5); S.scroll.rotation.y = t * 0.9;
      S.stick.position.set(3.5, 3.9 + 0.05 * Math.sin(t * 2 + 1), 0.5); S.stick.rotation.y = t * 0.9 + 1;
      S.pop.update(t, 1.2, true);
      const on = [T.tE2, wordTime('Y06', '回城卷轴'), wordTime('Y06', '击退棒')];
      S.spots.forEach((l, i) => { l.intensity = 30 * E.outCubic(prog(t, on[i] - 0.1, 0.4)); });
      S.scroll.visible = t >= on[1] - 0.1; S.stick.visible = t >= on[2] - 0.1;
      const k = E.inOutSine(prog(t, T.tE2, T.tF - T.tE2));
      st.look([lerp(0.3, 0.7, k), 4.3, lerp(8.4, 7.6, k)], [0.5, 3.0, 0.5], 40);
      return st;
    }
    return blankWorld();
  },
  blur(t) { const T = ycT(); return t >= T.tH && t < T.tI ? 1 : 0; },
  look(t) {
    const T = ycT();
    if (t >= T.tH && t < T.tJ) return 'saturate(0.6) brightness(0.85)';
    if (t >= T.tJ) return `saturate(0.75) brightness(${(0.9).toFixed(2)})`;
    return '';
  },
  label(t) { const T = ycT(); return t < T.tC || (t >= T.tD && t < T.tF) || t >= T.tG ? { right: '示意画面' } : null; },
  overlay(g, t, s, stage) {
    const T = ycT();
    if (t >= T.tB && t < T.tC) dateline(g, t, T.tB + 0.1, T.tC + 0.1, { kicker: 'YOURCRAFT', date: '2015', caption: '大家都叫它 YC', y: 360 });
    if (t >= T.tC && t < T.tD) interview(g, t, T.tC, T.tD);
    if (t >= T.tD && t < T.tE) {
      const [ax, ay] = project(stage, -10.5, 2.3, 0.5), [bx, by] = project(stage, 11.5, 2.3, 0.5);
      const k = E.inOutCubic(prog(t, T.tD + 0.6, 1.4)), a = 1 - prog(t, T.tE - 0.3, 0.3);
      g.save(); g.globalAlpha = a * 0.8; g.strokeStyle = O.COL.brass; g.lineWidth = 1.5; g.setLineDash([6, 8]);
      g.beginPath(); g.moveTo(ax, ay - 40); g.quadraticCurveTo((ax + bx) / 2, ay - 200, lerp(ax, bx, k), lerp(ay - 40, by - 40, k) - Math.sin(k * Math.PI) * 120 * 0); g.stroke(); g.restore();
      pin(g, t, wordTime('Y04', '初中生') - 0.1, T.tE, ax, ay - 10, '樱花', '初中生', { dx: 60, dy: -150, len: 150 });
      pin(g, t, wordTime('Y04', '在澳洲') - 0.1, T.tE, bx, by - 10, '起床', '在澳洲留学的网友', { dx: -60, dy: -150, len: 220 });
    }
    if (t >= T.tE && t < T.tE2) {
      // “参考德国的玩法 + 借鉴 MOBA”
      const a1 = env(t, T.tE + 0.1, T.tE2 + 0.1, 0.5, 0.3);
      O.filmText(g, t, T.tE + 0.15, T.tE2 + 0.1, 'BedWars', W / 2 - 260, 540, { size: 96, weight: 900, spacing: 4, spread: 12, fout: 0.3 });
      O.kicker(g, '德国的玩法', W / 2 - 260, 600, a1, { size: 24, spacing: 6 });
      O.filmText(g, t, wordTime('Y05', '借鉴') - 0.1, T.tE2 + 0.1, '+', W / 2, 530, { size: 80, weight: 600, spacing: 0, spread: 0, color: O.COL.brass, fout: 0.3 });
      O.filmText(g, t, wordTime('Y05', 'MOBA'), T.tE2 + 0.1, 'MOBA', W / 2 + 240, 540, { size: 96, weight: 900, spacing: 4, spread: 12, fout: 0.3 });
      O.kicker(g, '经济系统', W / 2 + 240, 600, env(t, wordTime('Y05', 'MOBA') + 0.3, T.tE2 + 0.1, 0.5, 0.3), { size: 24, spacing: 6 });
    }
    if (t >= T.tE2 && t < T.tF) {
      const lab = [['可升级的资源池', T.tE2, -2.5], ['回城卷轴', wordTime('Y06', '回城卷轴'), 0.5], ['击退棒', wordTime('Y06', '击退棒'), 3.5]];
      for (const [w, t0, x] of lab) { const [px, py] = project(stage, x, 1.2, 1.1); O.filmText(g, t, t0, T.tF + 0.1, w, px, py, { size: 34, weight: 600, spacing: 3, spread: 6, fin: 0.5, blurIn: 5, fout: 0.3 }); }
    }
    if (t >= T.tF && t < T.tG) nameMoment(g, t, T.tF, T.tG);
    if (t >= T.tG && t < T.tH) {
      const k = E.outCubic(prog(t, T.tG + 0.3, 1.6)), k2 = E.outCubic(prog(t, wordTime('Y08', '最多') - 0.1, 1.2));
      const n = t < wordTime('Y08', '最多') - 0.1 ? 10000 * k : 10000 + 3000 * k2;
      O.scrim(g, W / 2, 470, 760, 230, env(t, T.tG + 0.2, T.tH, 0.5, 0.3));
      O.kicker(g, '同时在线 · 据采访', W / 2, 380, env(t, T.tG + 0.2, T.tH, 0.5, 0.3), { size: 24, spacing: 8, color: O.COL.brass });
      O.txt(g, O.fmt(n) + (k2 >= 1 ? '' : n >= 10000 && t < wordTime('Y08', '最多') ? '+' : ''), W / 2, 520, { size: 140, family: O.FONT.serif, weight: 900, align: 'center', color: O.COL.bone, alpha: env(t, T.tG + 0.2, T.tH, 0.4, 0.3), shadowBlur: 30 });
      // 排队
      const tq = wordTime('Y08', '排队') - 0.6;
      if (t >= tq) {
        const a = env(t, tq, T.tH, 0.4, 0.3), left = Math.max(1, Math.round(2341 - (t - tq) * 37));
        g.save(); g.globalAlpha = a;
        g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(W / 2 - 330, 600, 660, 120);
        HUD.mcText(g, '正在排队进入服务器……', W / 2, 648, { size: 30, align: 'center', color: '#ffffff' });
        HUD.mcText(g, [['你前面还有 ', '#aaaaaa'], [O.fmt(left), '#ffff55'], [' 人', '#aaaaaa']], W / 2, 698, { size: 30, align: 'center' });
        g.restore();
      }
    }
    if (t >= T.tH && t < T.tI) {
      O.kicker(g, '关服原因 · 说法不一', W / 2, 250, env(t, T.tH + 0.2, T.tI, 0.5, 0.3), { size: 24, spacing: 8, color: O.COL.brass });
      quoteCard(g, t, wordTime('Y09', '有玩家') - 0.1, T.tI + 0.1, 300, 300, 900, '说法一 · 玩家回忆', '服务器一直被攻击', { size: 44 });
      quoteCard(g, t, L('Y10').start - 0.05, T.tI + 0.1, 720, 520, 900, '说法二 · 采访', '有人拿备案问题举报，当时的服主还未成年', { size: 40 });
    }
    if (t >= T.tI && t < T.tJ) {
      if (t >= T.tI + 1.5) HUD.disconnect(g, t, T.tI + 1.5, '服务器已关闭');
      if (t < T.tI + 1.5) dateline(g, t, T.tI + 0.1, T.tI + 1.55, { kicker: 'YOURCRAFT', date: '2016.09', caption: 'YC 关服', y: 360 });
    }
    if (t >= T.tJ) {
      const tw = wordTime('Y12', '起床战争');
      O.scrim(g, W / 2, 300, 640, 170, env(t, tw, s.end + 0.3, 0.8, 0.3));
      O.filmText(g, t, tw, s.end + 0.3, '起床战争', W / 2, 330, { size: 110, weight: 900, spacing: 12, spread: 24, fin: 1.0, glow: 'rgba(255,190,120,0.35)', glowBlur: 40 });
    }
  },
};
// 采访回顾：一条暖色的声波 + 引号卡（不点名做节目的 UP 主）
function interview(g, t, t0, t1) {
  const a = env(t, t0 + 0.1, t1 + 0.1, 0.5, 0.3);
  g.save(); g.globalAlpha = a;
  const n = 64, x0 = W / 2 - 520, w = 1040, y = 420;
  for (let i = 0; i < n; i++) {
    const amp = (0.25 + 0.75 * Math.abs(Math.sin(i * 0.7 + t * 3.1) * Math.sin(i * 0.23 + t * 1.7))) * 70 * Math.sin(Math.PI * i / (n - 1));
    g.fillStyle = i % 2 ? O.COL.brass : 'rgba(207,174,116,0.6)';
    g.fillRect(x0 + i * (w / n), y - amp, w / n - 6, amp * 2);
  }
  g.restore();
  O.kicker(g, '采访回顾', W / 2, 300, a, { size: 24, spacing: 10, color: O.COL.brass });
  O.filmText(g, t, t0 + 0.4, t1 + 0.1, '一位 UP 主联系上了当年的 YC 服主「樱花」', W / 2, 600, { size: 46, weight: 600, spacing: 3, spread: 8, fout: 0.3 });
}
// 名字的来历：网名“起床” → “起床战争”
function nameMoment(g, t, t0, t1) {
  const tn = wordTime('Y07', '起床') + 0.1, a = env(t, t0 + 0.1, t1 + 0.1, 0.5, 0.3);
  // 先是一个游戏里的名牌
  const k = E.inOutCubic(prog(t, tn + 0.6, 0.9));
  g.save(); g.globalAlpha = a * (1 - k);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(W / 2 - 120, 400, 240, 88);
  HUD.mcText(g, '起床', W / 2, 466, { size: 64, align: 'center', shadow: false });
  g.restore();
  O.kicker(g, '那位网友的网名', W / 2, 350, a * (1 - k), { size: 22, spacing: 6 });
  if (k > 0) {
    O.txt(g, '起床', W / 2 - 128 + 12, 540, { size: 128, family: O.FONT.serif, weight: 900, align: 'center', color: O.COL.brass, alpha: a * k, spacing: 12 });
    O.filmText(g, t, tn + 1.1, t1 + 0.1, '战争', W / 2 + 128 + 12, 540, { size: 128, weight: 900, spacing: 12, spread: 20, fout: 0.3 });
  }
}

// =================================================================== 8. Hypixel（2017）
// 画面第一次亮起来：金色下午的四队地图 → “2017.01 原型大厅” 一排游戏卡，Bed Wars 在里面 → “2017.06 转正”
// → 铁金在自家岛、钻石在外岛、绿宝石在中岛 → 钻石买团队升级、绿宝石换神装
function hypixelWorld() {
  return once('hypixel', () => {
    const st = new Stage({ preset: 'cine_gold', focus: [0, 0, 0], shadowSpan: 34, clouds: false });
    const v = new Voxels();
    island(v, 0.5, 2, 0.5, 5.2, 500);                                                   // 中岛（绿宝石）
    const bases = [[0, -24, 'red', 0], [24, 0, 'blue', -Math.PI / 2], [0, 24, 'green', Math.PI], [-24, 0, 'yellow', Math.PI / 2]];
    bases.forEach(([x, z], i) => island(v, x + 0.5, 0, z + 0.5, 4.6, 501 + i));
    const dias = [[-13, -13], [13, -13], [13, 13], [-13, 13]];
    dias.forEach(([x, z], i) => island(v, x + 0.5, 1, z + 0.5, 2.6, 510 + i));
    dias.forEach(([x, z]) => v.set(x, 2, z, 'diamond'));
    v.set(-1, 3, 0, 'emerald'); v.set(1, 3, 0, 'emerald');
    bases.forEach(([x, z]) => { v.set(x + (x ? -Math.sign(x) * 3 : 2), 1, z + (z ? -Math.sign(z) * 3 : 2), 'iron'); });
    st.add(buildVoxelMesh(v));
    st.add(decoMesh(bases.flatMap(([x, z], i) => scatterDeco(v, x + 0.5, z + 0.5, 4.6, 520 + i, 0.15)).filter(d => d[3] === 0)));
    const beds = bases.map(([x, z, tm, ry]) => { const b = makeBed(tm); at(b, x + 0.5, 1, z + 0.5, ry); st.add(b); return b; });
    const players = bases.map(([x, z, tm, ry], i) => { const p = makePlayer({ classic: ['steve', 'alex', 'steve_hoodie', 'alex_blue'][i], armor: tm }); at(p, x + 0.5 + Math.sin(ry) * 2, 1, z + 0.5 + Math.cos(ry) * 2, ry + Math.PI); st.add(p); return p; });
    const forge = bases.map(([x, z]) => [x + (x ? -Math.sign(x) * 3 : 2) + 0.5, z + (z ? -Math.sign(z) * 3 : 2) + 0.5]);
    const pops = [
      ...forge.map(([x, z]) => popper(st, 'ingot', 'ingot_iron', x, 1.9, z, 2, 0.42)),
      ...forge.map(([x, z]) => popper(st, 'ingot', 'ingot_gold', x + 0.3, 1.9, z + 0.3, 1, 0.42)),
      ...dias.map(([x, z]) => popper(st, 'gem', 'gem_diamond', x + 0.5, 2.9, z + 0.5, 2, 0.5)),
      popper(st, 'gem', 'gem_emerald', -0.5, 3.9, 0.5, 2, 0.55), popper(st, 'gem', 'gem_emerald', 1.5, 3.9, 0.5, 2, 0.55),
    ];
    const mists = [mistLayer({ y: -7, color: '#e8c8a8', opacity: 0.5 }), mistLayer({ y: -13, color: '#6a5a6e', opacity: 0.85, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    const motes = new Motes(220, [[-30, 0.5, -30], [30, 9, 30]], { color: '#fff0d0', size: 0.07, opacity: 0.4, seed: 51 }); st.add(motes);
    return { st, beds, players, pops, forge, dias, mists, motes };
  });
}
function hypT() {
  return { tProto: L('H02').start - 0.1, tRel: L('H03').start - 0.12, tMap: L('H04').start - 0.12, tDia: wordTime('H04', '钻石') - 0.1, tBuy: L('H05').start - 0.1, tStd: wordTime('H05', '这套规则') - 0.1 };
}
const PROTO = ['█████', '████ ███', 'Bed Wars', '███ ████', '██████'];
SCENES.hypixel = {
  year: 2017,
  cuts() { const T = hypT(); return [T.tProto, T.tMap, T.tDia, T.tStd]; },
  cues(s) {
    const T = hypT();
    return [{ t: s.start, sfx: 'score', name: 'hypixel' }, { t: T.tRel + 0.4, sfx: 'stamp' }, { t: T.tMap, sfx: 'score', name: 'hypixel2' },
      { t: wordTime('H05', '团队升级'), sfx: 'ding' }, { t: wordTime('H05', '神装'), sfx: 'ding' }];
  },
  frame(t, s) {
    const T = hypT(), S = hypixelWorld(), st = S.st;
    S.mists.forEach(m => m.update(t)); S.motes.update(t);
    S.pops.forEach(p => p.update(t, 1.3, true));
    S.players.forEach((p, i) => p.pose({ look: [Math.sin(t * 0.7 + i) * 0.4, 0] }));
    if (t < T.tProto) {
      // 从云海上方升起，俯瞰整张四队地图
      const k = E.inOutSine(prog(t, s.start - 0.3, T.tProto - s.start + 0.6));
      st.look([lerp(30, 34, k), lerp(8, 30, k), lerp(34, 30, k)], [0, lerp(2, -2, k), 0], 40);
    } else if (t < T.tMap) {
      const a = 0.9 + 0.2 * prog(t, T.tProto, T.tMap - T.tProto);
      st.look([Math.cos(a) * 46, 28, Math.sin(a) * 46], [0, 0, 0], 40);
    } else if (t < T.tDia) {
      // 自家岛的锻炉：铁和金
      const k = E.inOutSine(prog(t, T.tMap, T.tDia - T.tMap));
      st.look([lerp(31, 29.5, k), lerp(6.5, 5.8, k), lerp(10.5, 9.5, k)], [21.3, 1.6, 1.6], 38);
    } else if (t < T.tStd) {
      // 外岛的钻石、中岛的绿宝石
      const k = E.inOutSine(prog(t, T.tDia, T.tStd - T.tDia));
      st.look([lerp(25, 22, k), lerp(12, 13, k), lerp(24, 22, k)], [6.5, 1.5, 6.5], 40);
    } else {
      const k = E.inOutSine(prog(t, T.tStd, s.end - T.tStd + 0.4));
      st.look([lerp(-28, -36, k), lerp(20, 26, k), lerp(30, 38, k)], [0, 0, 0], 40);
    }
    return st;
  },
  blur(t) { const T = hypT(); return t >= T.tProto && t < T.tMap ? 1 : 0; },
  label(t) { return { right: '示意画面' }; },
  overlay(g, t, s, stage) {
    const T = hypT();
    if (t < T.tProto) {
      O.scrim(g, W / 2, 470, 700, 210, env(t, wordTime('H01', 'Hypixel') - 0.2, T.tProto + 0.1, 0.6, 0.3));
      O.filmText(g, t, wordTime('H01', 'Hypixel') - 0.2, T.tProto + 0.1, 'Hypixel', W / 2, 510, { size: 150, weight: 900, spacing: 8, spread: 24, fout: 0.3 });
    } else if (t < T.tMap) {
      // 原型大厅：一排游戏卡，只有 Bed Wars 看得清；转正时它被抬起来，换上“正式上线”的标
      const rel = E.inOutCubic(prog(t, T.tRel + 0.2, 0.9));
      dateline(g, t, T.tProto + 0.1, T.tRel + 0.15, { kicker: 'PROTOTYPE LOBBY', date: '2017.01', caption: '原型大厅开放，Bed Wars 在第一批里', y: 300 });
      if (t >= T.tRel) dateline(g, t, T.tRel + 0.15, T.tMap + 0.1, { kicker: 'RELEASED', date: '2017.06', caption: '正式上线，第一个“转正”的原型游戏', y: 300 });
      const a = env(t, T.tProto + 0.3, T.tMap + 0.1, 0.5, 0.3);
      PROTO.forEach((name, i) => {
        const hot = i === 2, x = W / 2 - 2 * 300 + i * 300, y = 640 - (hot ? rel * 70 : 0);
        g.save(); g.globalAlpha = a * (hot ? 1 : 0.55 * (1 - 0.5 * rel)) * prog(t, T.tProto + 0.3 + i * 0.12, 0.4);
        g.fillStyle = 'rgba(10,12,16,0.78)'; g.fillRect(x - 130, y - 80, 260, 160);
        g.strokeStyle = hot ? O.COL.brass : 'rgba(239,234,224,0.2)'; g.lineWidth = hot ? 2 : 1; g.strokeRect(x - 130 + 0.5, y - 80 + 0.5, 259, 159);
        if (hot) { O.pixelIcon(g, 'tile:wool_red', x, y - 22, 44); O.txt(g, name, x, y + 46, { size: 32, family: O.FONT.serif, weight: 600, align: 'center', color: O.COL.bone, shadow: false }); }
        else { g.filter = 'blur(5px)'; O.txt(g, name, x, y + 12, { size: 28, family: O.FONT.sans, weight: 700, align: 'center', color: 'rgba(239,234,224,0.7)', shadow: false }); g.filter = 'none'; }
        g.restore();
      });
      O.kicker(g, rel > 0.5 ? '正式游戏' : '原型游戏 · 测试中', W / 2, 800, a, { size: 22, spacing: 8, color: rel > 0.5 ? O.COL.brass : O.COL.dim });
    } else if (t < T.tStd) {
      if (t < T.tDia) {
        const [px, py] = project(stage, 21.5, 2.7, 2.5);
        pin(g, t, T.tMap + 0.2, T.tDia + 0.1, px, py, '铁 · 金', '自家岛上的资源点', { dx: -120, dy: -130, len: 200, size: 38 });
      } else {
        const [dx, dy] = project(stage, 13.5, 3.5, 13.5), [cx, cy] = project(stage, 0.5, 4.9, 0.5);
        pin(g, t, wordTime('H04', '钻石') - 0.05, T.tBuy + 0.2, dx, dy, '钻石', '外岛', { dx: 110, dy: -120, len: 150, size: 38 });
        pin(g, t, wordTime('H04', '中岛') - 0.1, T.tBuy + 0.2, cx, cy, '绿宝石', '中岛', { dx: -110, dy: -120, len: 170, size: 38 });
      }
      if (t >= T.tBuy) {
        quoteCard(g, t, wordTime('H05', '钻石') - 0.1, T.tStd + 0.1, 210, 300, 640, '钻石', '买团队升级', { size: 44, accent: '#5fe8de' });
        quoteCard(g, t, wordTime('H05', '绿宝石') - 0.1, T.tStd + 0.1, 1070, 300, 640, '绿宝石', '换神装', { size: 44, accent: '#3fd28a' });
      }
    } else {
      O.scrim(g, W / 2, 470, 760, 180, env(t, T.tStd + 0.4, s.end + 0.3, 0.6, 0.3));
      O.filmText(g, t, wordTime('H05', '标准答案') - 0.2, s.end + 0.3, '标准答案', W / 2, 500, { size: 110, weight: 900, spacing: 14, spread: 24 });
    }
  },
};

// =================================================================== 9. 中国版（2016–2020）
// 夜里一片浮岛，每座岛上一盏红灯笼：代理（2016.05）→ 开测、Hypixel 入驻（2017.07），灯一盏盏亮起来
// → 下载量 60 万 → 2020 停运，但这时候镜头拉远：满世界的岛上都是床，“遍地开花”
function lanternField() {
  return once('lanterns', () => {
    const st = new Stage({ preset: 'cine_moon', focus: [0, 0, -10], shadowSpan: 34, clouds: false });
    const R = rng(600), isl = [];
    const v = new Voxels();
    for (let i = 0; i < 46; i++) {
      const a = R() * Math.PI * 2, r = 4 + Math.sqrt(R()) * 46;
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r * 0.8) - 14, y = Math.round((R() - 0.5) * 8);
      if (isl.some(p => Math.hypot(p[0] - x, p[2] - z) < 7)) continue;
      island(v, x + 0.5, y, z + 0.5, 1.8 + R() * 1.6, 610 + i, { depth: 3 });
      isl.push([x + 0.5, y, z + 0.5, R()]);
    }
    st.add(buildVoxelMesh(v));
    // 灯笼：只有近处几盏是真的点光源，远处的用发光方块 + 光晕
    const lamps = isl.map(([x, y, z], i) => {
      const lit = blockMesh('lantern', 0.4); lit.position.set(x + 0.9, y + 2.0, z + 0.4); st.add(lit);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), POST_MAT); post.position.set(x + 0.9, y + 1.5, z + 0.4); st.add(post);
      const glow = makeGlow('#ffae5e', 3.4, 0.85); glow.position.copy(lit.position); st.add(glow);
      const bed = makeBed(TEAM8[i % 8]); at(bed, x - 0.4, y + 1, z, (i * 1.3) % 3); bed.group.visible = false; st.add(bed);
      return { lit, glow, bed };
    });
    const near = [0, 1, 2].map(i => { const l = new THREE.PointLight('#ffae5e', 0, 9, 1.5); st.add(l); return l; });
    const mists = [mistLayer({ y: -9, color: '#2f4256', opacity: 0.55 }), mistLayer({ y: -14, color: '#18222c', opacity: 0.9, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, isl, lamps, near, mists };
  });
}
function cnT() {
  return { tJava: L('N02').start - 0.1, tDl: L('N03').start - 0.1, tEnd: L('N04').start - 0.1, tBloom: wordTime('N04', '但那时') - 0.1 };
}
SCENES.china = {
  year: 2017,
  cuts() { const T = cnT(); return [T.tDl, T.tEnd]; },
  cues(s) {
    const T = cnT();
    return [{ t: s.start, sfx: 'score', name: 'china' }, { t: T.tDl + 0.3, sfx: 'count' }, { t: T.tEnd, sfx: 'score', name: 'bloom' }];
  },
  frame(t, s) {
    const T = cnT(), S = lanternField(), st = S.st;
    S.mists.forEach(m => m.update(t));
    // 亮灯的比例：代理时很少，开测后越来越多，“遍地开花”时全亮，而且每座岛上都有了床
    const on = t < T.tJava ? 0.25 : t < T.tEnd ? lerp(0.25, 0.85, E.inOutSine(prog(t, T.tJava + 0.5, 6))) : t < T.tBloom ? 0.85 : 1;
    S.lamps.forEach((l, i) => {
      const k = clamp((on - S.isl[i][3] * 0.98) * 20);
      l.lit.visible = k > 0.05; l.glow.material.opacity = 0.85 * k * candle(t, i);
      l.bed.group.visible = t >= T.tBloom && t >= T.tBloom + S.isl[i][3] * 1.2;
    });
    // 近处三盏真灯跟着最近的三座岛
    const cam = t < T.tDl ? [lerp(-6, 6, prog(t, s.start, T.tDl - s.start)), 6, 22] : t < T.tEnd ? [0, 7, 24] : [0, lerp(9, 30, E.inOutSine(prog(t, T.tEnd, s.end - T.tEnd))), lerp(26, 52, E.inOutSine(prog(t, T.tEnd, s.end - T.tEnd)))];
    const order = S.isl.map((p, i) => [i, Math.hypot(p[0] - cam[0], p[2] - cam[2])]).sort((a, b) => a[1] - b[1]);
    S.near.forEach((l, j) => { const i = order[j][0], [x, y, z] = S.isl[i]; l.position.set(x + 0.9, y + 2.0, z + 0.4); l.intensity = S.lamps[i].lit.visible ? 7 : 0; });
    st.look(cam, [cam[0] * 0.5, t < T.tEnd ? 1 : lerp(1, -4, prog(t, T.tEnd, 5)), -14], 40);
    return st;
  },
  label() { return { right: '示意画面' }; },
  overlay(g, t, s) {
    const T = cnT();
    if (t < T.tJava) dateline(g, t, wordTime('N01', '2016') - 0.1, T.tJava + 0.1, { kicker: 'NETEASE · 网易', date: '2016.05', caption: '拿下《我的世界》中国代理', y: 330 });
    else if (t < T.tDl) dateline(g, t, T.tJava + 0.1, T.tDl + 0.1, { kicker: '中国版 · JAVA 版开测', date: '2017.07', caption: 'Hypixel 随中国版入驻', y: 330 });
    else if (t < T.tEnd) {
      const k = E.outCubic(prog(t, T.tDl + 0.3, 1.8)), a = env(t, T.tDl + 0.2, T.tEnd, 0.5, 0.3);
      O.scrim(g, W / 2, 480, 760, 220, a);
      O.kicker(g, '下载量 · 不到一个月 · 据当时报道', W / 2, 390, a, { size: 24, spacing: 6, color: O.COL.brass });
      O.txt(g, O.fmt(600000 * k) + (k >= 1 ? '+' : ''), W / 2, 530, { size: 140, family: O.FONT.serif, weight: 900, align: 'center', color: O.COL.bone, alpha: a, shadowBlur: 30 });
    } else {
      if (t < T.tBloom + 0.4) dateline(g, t, T.tEnd + 0.1, T.tBloom + 0.4, { kicker: 'HYPIXEL 中国版', date: '2020.06', caption: '合作到期，停止运营', y: 330 });
      O.scrim(g, W / 2, 470, 700, 190, env(t, wordTime('N04', '遍地开花') - 0.2, s.end + 0.3, 0.6, 0.3));
      O.filmText(g, t, wordTime('N04', '遍地开花') - 0.2, s.end + 0.3, '遍地开花', W / 2, 500, { size: 110, weight: 900, spacing: 16, spread: 24 });
    }
  },
};

// =================================================================== 10. 巅峰（2021）
// 金色地图上满是玩家 → “约 216,000 · 同时在线纪录” → 方块床和圆润的床并排：拆床，已经走出了我的世界
function peakWorld() {
  return once('peak', () => {
    const st = new Stage({ preset: 'cine_gold', focus: [0, 0, 0], shadowSpan: 12, clouds: false });
    const v = new Voxels();
    island(v, -4.5, 0, 0.5, 3.6, 700); island(v, 5.5, 0, 0.5, 3.6, 701, { top: 'sandstone', mid: 'sandstone', bottom: 'stone' });
    v.fill(-5, 1, 0, -4, 1, 0, 'stone_dark'); v.fill(5, 1, 0, 6, 1, 0, 'stone_dark');
    st.add(buildVoxelMesh(v));
    const vb = makeBed('red'); at(vb, -4.5, 2, 0.5, 0); st.add(vb);
    const sb = makeSmoothBed({ eyes: false }); sb.group.scale.setScalar(0.85); at(sb, 5.5, 2, 0.5, 0); st.add(sb);
    const mists = [mistLayer({ y: -7, color: '#e8c8a8', opacity: 0.5 }), mistLayer({ y: -13, color: '#6a5a6e', opacity: 0.85, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, sb, mists };
  });
}
SCENES.peak = {
  year: 2021,
  cuts() { return [L('P02').start - 0.1]; },
  cues(s) { return [{ t: s.start, sfx: 'score', name: 'peak' }, { t: s.start + 0.6, sfx: 'count' }, { t: L('P02').start - 0.1, sfx: 'score', name: 'beyond' }]; },
  frame(t, s) {
    const tB = L('P02').start - 0.1;
    if (t < tB) {
      // 回到 Hypixel 的四队地图，这回每座岛上都站满了人
      const S = hypixelWorld(), st = S.st;
      S.mists.forEach(m => m.update(t)); S.motes.update(t); S.pops.forEach(p => p.update(t, 1.3, true));
      if (!S.crowd) {
        const R = rng(710), spots = [];
        [[0, -24], [24, 0], [0, 24], [-24, 0], [0, 0]].forEach(([x, z], j) => { for (let i = 0; i < 9; i++) { const a = R() * 6.28, r = 1 + R() * 2.6; spots.push([x + 0.5 + Math.cos(a) * r, j === 4 ? 3 : 1, z + 0.5 + Math.sin(a) * r, R() * 6.28, CROWD[(i + j) % CROWD.length]]); } });
        S.crowd = makeCrowd(spots, 13); S.st.add(S.crowd);
      }
      S.crowd.group.visible = true; S.crowd.update(t, () => 1, 0);
      const a = 0.6 + 0.25 * E.inOutSine(prog(t, s.start, tB - s.start));
      st.look([Math.cos(a) * 40, 24, Math.sin(a) * 40], [0, -1, 0], 40);
      return st;
    }
    const hs = peek('hypixel'); if (hs && hs.crowd) hs.crowd.group.visible = false;
    const S = peakWorld(), st = S.st;
    S.mists.forEach(m => m.update(t));
    const k = E.inOutSine(prog(t, tB, s.end - tB + 0.4));
    st.look([lerp(0.5, 0.5, k), lerp(3.6, 4.4, k), lerp(12, 15, k)], [0.5, 2.2, 0.5], 40);
    return st;
  },
  label() { return { right: '示意画面' }; },
  overlay(g, t, s, stage) {
    const tB = L('P02').start - 0.1;
    if (t < tB) {
      const k = E.outCubic(prog(t, s.start + 0.6, 2.4)), a = env(t, s.start + 0.4, tB + 0.1, 0.5, 0.3);
      O.scrim(g, W / 2, 470, 760, 220, a);
      O.kicker(g, '2021.04 · HYPIXEL 同时在线纪录', W / 2, 380, a, { size: 24, spacing: 6, color: O.COL.brass });
      O.txt(g, '约 ' + O.fmt(216000 * k), W / 2, 520, { size: 130, family: O.FONT.serif, weight: 900, align: 'center', color: O.COL.bone, alpha: a, shadowBlur: 30 });
    } else {
      const a = env(t, tB + 0.3, s.end + 0.3, 0.6, 0.3);
      const [lx, ly] = project(stage, -4.5, 3.6, 0.5), [rx, ry] = project(stage, 5.5, 3.6, 0.5);
      O.kicker(g, 'MINECRAFT', lx, ly, a, { size: 36, spacing: 10, color: O.COL.bone, family: O.FONT.serif, weight: 600 });
      O.kicker(g, 'ROBLOX', rx, ry, a, { size: 36, spacing: 10, color: O.COL.bone, family: O.FONT.serif, weight: 600 });
    }
  },
};

// =================================================================== 11. 结尾
// 一张床、一个问题 → 五座岛连成一条桥：Rush / BedWars / EggWars / 起床战争 / Bed Wars，各是谁的功劳
// → 天亮了，他一格一格搭向对面（和开场呼应）→ 片尾卡：你第一次玩起床战争，是在哪个服务器？
const CHAIN = [
  ['Xisuma', 'Rush', '2012', 'F03', 'Xisuma'], ['GommeHD', 'BedWars', '2014', 'F03', 'GommeHD'], ['CubeCraft', 'EggWars', '2015', 'F04', 'CubeCraft'],
  ['YC', '起床战争', '2015', 'F04', 'YC'], ['Hypixel', 'Bed Wars', '2017', 'F04', 'Hypixel'],
];
function chainWorld() {
  return once('chain', () => {
    const st = new Stage({ preset: 'cine_dawn', focus: [0, 0, 0], shadowSpan: 34, clouds: false });
    const v = new Voxels();
    const tops = [['grass', 'dirt', 'stone'], ['grass', 'dirt', 'stone'], ['end_stone', 'end_stone', 'obsidian'], ['stone', 'stone_dark', 'stone_dark'], ['grass', 'dirt', 'stone']];
    CHAIN.forEach((c, i) => island(v, (i - 2) * 14 + 0.5, 0, 0.5, 3.4, 720 + i, { top: tops[i][0], mid: tops[i][1], bottom: tops[i][2] }));
    for (let x = -31; x <= 31; x++) if (!v.get(x, 0, 0)) v.set(x, 0, 0, 'wool_white');
    st.add(buildVoxelMesh(v));
    const beds = CHAIN.map((c, i) => { const b = makeBed(['red', 'blue', 'purple', 'red', 'yellow'][i]); at(b, (i - 2) * 14 + 0.5, 1, 2.0, 0); st.add(b); return b; });
    const egg = dragonEgg(1.0); egg.position.set(0.5, 1, -1.5); egg.scale.setScalar(1 / 16); st.add(egg);
    // 最后搭桥的那一段：两座岛之间，一格一格出现
    const gapIsl = new Voxels(); island(gapIsl, 0.5, 0, 40.5, 3.6, 730); island(gapIsl, 0.5, 0, 62.5, 3.6, 731);
    const g2 = buildVoxelMesh(gapIsl); st.add(g2);
    const tail = []; for (let z = 44; z <= 58; z++) { const b = blockMesh('wool_blue'); b.position.set(0.5, 0.5, z + 0.5); b.visible = false; st.add(b); tail.push(b); }
    const builder = makePlayer({ classic: 'steve' }); builder.hold(blockMesh('wool_blue', 0.3)); st.add(builder);
    const bedFar = makeBed('red'); at(bedFar, 0.5, 1, 62.5, Math.PI / 2); st.add(bedFar);
    const mists = [mistLayer({ y: -7, color: '#e0b090', opacity: 0.5 }), mistLayer({ y: -13, color: '#4a3a46', opacity: 0.85, repeat: 3, speed: 0.002 })];
    mists.forEach(m => st.add(m));
    return { st, beds, tail, builder, mists };
  });
}
function endT() {
  return { tChain: L('F03').start - 0.15, tBuild: L('F05').start - 0.1, tCard: L('F07').start - 0.2 };
}
SCENES.ending = {
  cuts() { const T = endT(); return [T.tChain, { t: T.tBuild, style: 'dip' }, { t: T.tCard, style: 'dip' }]; },
  cues(s) {
    const T = endT(), c = [{ t: s.start, sfx: 'score', name: 'question' }, { t: T.tChain, sfx: 'score', name: 'chain' }];
    CHAIN.forEach(([w, , , id]) => c.push({ t: wordTime(id, w), sfx: 'pluck' }));
    for (let i = 0; i < 15; i++) c.push({ t: T.tBuild + 0.9 + i * 0.32, sfx: 'place' });
    c.push({ t: T.tCard, sfx: 'score', name: 'outro' });
    return c;
  },
  frame(t, s) {
    const T = endT();
    if (t < T.tChain) {
      // 夜里，一张床
      const S = titleWorld(), st = S.st;
      S.lamp.set(candle(t, 3)); S.motes.update(t); S.mists.forEach(m => m.update(t));
      const k = E.inOutSine(prog(t, s.start, T.tChain - s.start));
      st.look([lerp(4.5, 3.4, k), lerp(2.6, 2.2, k), lerp(8.5, 6.8, k)], [0.8, 1.4, 1.2], 34);
      return st;
    }
    const S = chainWorld(), st = S.st;
    S.mists.forEach(m => m.update(t));
    if (t < T.tBuild) {
      // 沿着桥从左到右：每说到一个名字，镜头就走到那座岛
      const xs = CHAIN.map(([w, , , id]) => [wordTime(id, w), (CHAIN.findIndex(c => c[0] === w) - 2) * 14 + 0.5]);
      let x = xs[0][1];
      for (let i = 0; i < xs.length; i++) if (t > xs[i][0] - 0.3) x = lerp(i ? xs[i - 1][1] : xs[0][1], xs[i][1], E.inOutCubic(prog(t, xs[i][0] - 0.3, 0.9)));
      st.look([x + 3, 5.5, 15], [x, 1.2, 0], 36);
      return st;
    }
    // 天亮了，他一格一格搭向对面
    const nB = 15, t0 = T.tBuild + 0.9, dt = 0.32;
    const placed = clamp(Math.floor((t - t0) / dt) + 1, 0, nB);
    S.tail.forEach((b, i) => { b.visible = i < placed; });
    const zp = lerp(43.2, 57.6, clamp((t - t0) / (nB * dt)));
    at(S.builder, 0.5, 1, zp, 0);
    const sw = t > t0 && t < t0 + nB * dt ? ((t - t0) / dt) % 1 : null;
    S.builder.pose({ walk: t * 6, walkAmt: 0.4, swing: sw, look: [0, 0.5] });
    const k = E.inOutSine(prog(t, T.tBuild, T.tCard - T.tBuild));
    st.look([lerp(6, 4.5, k), lerp(3.2, 4.2, k), zp - lerp(5, 7, k)], [0.5, 1.2, zp + 6], 38);
    return st;
  },
  label(t) { const T = endT(); return t >= T.tChain && t < T.tCard ? { right: '示意画面' } : null; },
  overlay(g, t, s, stage) {
    const T = endT();
    if (t >= T.tChain && t < T.tBuild) {
      CHAIN.forEach(([w, game, year, id], i) => {
        const t0 = wordTime(id, w);
        const [px, py] = project(stage, (i - 2) * 14 + 0.5, 3.2, 1);
        if (px < -200 || px > W + 200) return;
        const a = env(t, t0, T.tBuild + 0.1, 0.5, 0.3);
        O.filmText(g, t, t0, T.tBuild + 0.1, game, px, py - 60, { size: 64, weight: 900, spacing: 4, spread: 10, fin: 0.6 });
        O.kicker(g, `${w} · ${year}`, px, py - 10, a, { size: 24, spacing: 6, color: O.COL.brass });
      });
    }
    if (t >= T.tCard) {
      const a = env(t, T.tCard + 0.2, s.end + 1, 0.8, 0.6);
      g.save(); g.globalAlpha = a; g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H); g.restore();
      O.filmText(g, t, T.tCard + 0.3, s.end + 1, '你第一次玩起床战争，', W / 2, 420, { size: 68, weight: 900, spacing: 6, spread: 12 });
      O.filmText(g, t, T.tCard + 0.6, s.end + 1, '是在哪个服务器？', W / 2, 510, { size: 68, weight: 900, spacing: 6, spread: 12 });
      O.kicker(g, '评论区聊聊', W / 2, 600, env(t, wordTime('F07', '评论区') - 0.1, s.end + 1, 0.5, 0.5), { size: 30, spacing: 10, color: O.COL.brass, family: O.FONT.sans, weight: 500 });
      O.rule(g, W / 2, 680, 420, E.inOutCubic(prog(t, wordTime('F07', '下期见') - 0.3, 0.8)), a);
      O.kicker(g, '我的世界小游戏起源 · 第一期 · 下期见', W / 2, 730, env(t, wordTime('F07', '下期见') - 0.2, s.end + 1, 0.5, 0.5), { size: 22, spacing: 8 });
    }
  },
};

// B 站封面（16:9 不加黑边）：黄昏里史蒂夫一镐子下去、床炸开的那一刻，左边压暗写大字
// 封面都取冷开场里挖床的那一刻：床还在、裂纹已经很深，镐子举在半空；从红队的床后面看（守床的人看到的样子）
// （镜头就是守床的人的眼睛，所以红队那个人和他身后的锻炉都不入画）
const coverFrame = () => {
  const T = coldT(), st = SCENES.cold.frame(T.tBreak - 0.1, TL.scenes[0]), S = arenaWorld();
  S.redForge.visible = false; S.guards[0].group.visible = false;
  return st;
};
// 16:9：左边放字，人和床在右边
SCENES.__cover = {
  bars: () => 0,
  glow: 0.18,
  look() { return 'saturate(1.2) brightness(1.02)'; },
  frame() {
    const st = coverFrame();
    st.look([-0.6, 1.65, -19.9], [2.7, 2.35, -14.0], 38);
    return st;
  },
  overlay(g) {
    const gr = g.createLinearGradient(0, 0, W * 0.72, 0);
    gr.addColorStop(0, 'rgba(6,12,24,0.78)'); gr.addColorStop(0.6, 'rgba(6,12,24,0.4)'); gr.addColorStop(1, 'rgba(6,12,24,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    O.kicker(g, '我的世界小游戏起源 · 第一期', 118, 330, 1, { align: 'left', size: 40, spacing: 8, color: O.COL.brass, family: O.FONT.serif, weight: 600 });
    O.txt(g, '起床战争', 104, 590, { size: 250, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 12, shadowBlur: 40, shadowColor: 'rgba(0,0,0,0.6)' });
    O.txt(g, '到底是谁发明的？', 116, 740, { size: 104, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 6, shadowBlur: 30, shadowColor: 'rgba(0,0,0,0.6)' });
  },
};
// 4:3：只用画面中间 1440 宽（render.mjs 导出时裁掉两边）；上面是天空和片名，下面是拆床
SCENES.__cover43 = {
  bars: () => 0,
  glow: 0.18,
  look() { return 'saturate(1.2) brightness(1.02)'; },
  frame() {
    const st = coverFrame();
    st.look([-0.4, 1.7, -20.2], [0.8, 3.0, -14.0], 40);
    return st;
  },
  overlay(g) {
    const gr = g.createLinearGradient(0, 0, 0, H * 0.64);
    gr.addColorStop(0, 'rgba(6,12,24,0.8)'); gr.addColorStop(0.65, 'rgba(6,12,24,0.42)'); gr.addColorStop(1, 'rgba(6,12,24,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H * 0.64);
    O.kicker(g, '我的世界小游戏起源 · 第一期', W / 2, 130, 1, { size: 42, spacing: 8, color: O.COL.brass, family: O.FONT.serif, weight: 600 });
    O.txt(g, '起床战争', W / 2, 372, { size: 236, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 14, align: 'center', shadowBlur: 40, shadowColor: 'rgba(0,0,0,0.65)' });
    O.txt(g, '到底是谁发明的？', W / 2, 510, { size: 96, family: O.FONT.serif, weight: 900, color: O.COL.bone, spacing: 6, align: 'center', shadowBlur: 30, shadowColor: 'rgba(0,0,0,0.6)' });
  },
};

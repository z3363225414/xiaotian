// v2 场景。每个场景：frame(t) 摆好 3D 舞台并返回它；overlay(g, t) 画 2D 叠加层；cues() 列出音效点。
// 所有动作都锚定在旁白上：L('C02').start、wordTime('C02', '起床战争') 等，改了配音时长画面会自动跟着走。
import * as THREE from 'three';
import { W, H, L, TL, wordTime, prog, clamp, lerp, E, env, hash, rng } from './util.js';
import { Stage, island, tree, decoMesh, scatterDeco, Voxels, buildVoxelMesh } from './world.js';
import { makePlayer, makeBed, Bursts, voxelText, makeGlow, makeCrowd, makeFPV, makeBeam } from './entities.js';
import { blockMesh, itemMesh } from './voxel.js';
import * as O from './overlay.js';
import * as HUD from './hud.js';
import { once, project, shot, at, scaleIn, lamp, cuts, phase, dim, glitch } from './kit.js';

export const SCENES = {};

// =================================================================== 0. 冷开场：满服 → 断线 → 第一人称拆床 → 定格
// 夜里的小游戏服广场：灯笼、人群、烟花
function lobbyWorld() {
  return once('lobby', () => {
    const st = new Stage({ preset: 'night', focus: [0, 0, 0], shadowSpan: 24, cloudY: 30 });
    const v = new Voxels(); island(v, 0.5, 0, 0.5, 10, 300, { depth: 7 });
    const posts = [[-7, -4], [7, -4], [-7, 5], [7, 5], [0, -8], [0, 8]];
    for (const [x, z] of posts) { for (let h = 1; h <= 3; h++) v.set(x, h, z, 'dark_planks'); v.set(x, 4, z, 'lantern'); }
    v.fill(-1, 1, -1, 1, 1, 1, 'iron'); v.set(0, 1, 0, 'diamond');
    tree(v, -8, 1, 0, 301, 5); tree(v, 8, 1, 1, 302, 4);
    st.add(buildVoxelMesh(v)); st.add(decoMesh(scatterDeco(v, 0.5, 0.5, 10, 303, 0.1, (x, z) => Math.abs(x) < 6 && Math.abs(z) < 6)));
    const lamps = posts.map(([x, z]) => lamp(st, x + 0.5, 4.5, z + 0.5, '#ffb070', 13, 13));
    const R = rng(304), spots = [];
    for (let i = 0; i < 90; i++) { const a = R() * Math.PI * 2, r = 2.8 + Math.sqrt(R()) * 6.4; spots.push([0.5 + Math.cos(a) * r, 1, 0.5 + Math.sin(a) * r, R() * Math.PI * 2, ['red', 'blue', 'green', 'yellow'][i % 4]]); }
    const crowd = makeCrowd(spots, 11); st.add(crowd);
    const beam = makeBeam('#bfeeff', 40, 0.42); beam.position.set(0.5, 1.5, 0.5); st.add(beam);
    const fx = new Bursts(600); st.add(fx.mesh);
    const C = [['#ff5a5a', '#ffd24d'], ['#5fe8de', '#ffffff'], ['#a98bff', '#ffd24d'], ['#3fd28a', '#ffffff']];
    for (let i = 0; i < 7; i++) fx.add(0.25 + i * 0.62, [-9 + ((i * 5) % 7) * 3, 11 + (i % 3) * 2.5, -8 - (i % 2) * 5], { n: 70, speed: 7, gravity: 3, size: 0.16, colors: C[i % 4], seed: 400 + i, life: 1.6, up: 0, upVar: 1.2 });
    return { st, lamps, crowd, fx, n: spots.length };
  });
}
// 第一人称：从自家岛搭路冲到红队岛，把床挖掉
const BR = { z0: 17.6, zEdge: 6.6, zMine: 3.6, eye: 2.55 };
function fpvWorld() {
  return once('fpv', () => {
    const st = new Stage({ preset: 'bright', focus: [0, 0, 8], shadowSpan: 26, cloudY: 34 });
    const v = new Voxels();
    island(v, 0.5, 0, 0.5, 5, 310);                       // 红队岛
    island(v, 0.5, 0, 21.5, 4.4, 311);                    // 自家岛（蓝）
    island(v, -14.5, 0, 6.5, 3.6, 312); island(v, 15.5, 0, 9.5, 3.4, 313);   // 远处的岛
    island(v, 0.5, -6, -18.5, 6, 314);
    v.set(-2, 1, -2, 'iron');
    v.set(-3, 1, 2, 'gold'); v.set(-14, 1, 6, 'diamond'); v.set(15, 1, 9, 'diamond');
    tree(v, 4, 1, -3, 315, 4); tree(v, -4, 1, 21, 316, 4); tree(v, 3, -5, -20, 317, 5);
    st.add(buildVoxelMesh(v));
    st.add(decoMesh([...scatterDeco(v, 0.5, 0.5, 5, 318, 0.18, (x, z) => Math.abs(x) < 2.5 && z > -1), ...scatterDeco(v, 0.5, 21.5, 4.4, 319, 0.15, (x, z) => Math.abs(x) < 2)]));
    const bed = makeBed('red'); at(bed, 0.5, 1, 0.6, 0); st.add(bed);
    // 桥：每块单独放，按时间出现
    const bridge = [];
    for (let z = 6; z <= 16; z++) { const b = blockMesh('wool_blue'); b.position.set(0.5, 0.5, z + 0.5); st.add(b); bridge.push({ z, mesh: b }); }
    const guards = [makePlayer({ team: 'red', seed: 21 }), makePlayer({ team: 'green', seed: 22 })];
    at(guards[0], 3.2, 1, -2.4, -0.6); at(guards[1], -14.2, 1, 7.4, 2.2); guards.forEach(p => st.add(p));
    const fx = new Bursts(400); st.add(fx.mesh);
    // 第一人称手臂挂在相机上
    st.scene.add(st.camera);
    const fpv = makeFPV({ team: 'blue', seed: 2 }); st.camera.add(fpv.group);
    const wool = blockMesh('wool_blue', 0.32), pick = itemMesh('pickaxe', 'pickaxe_diamond', 0.62);
    // 原版的方块描边框：准星对准的那一格
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0.7 }));
    st.add(outline);
    return { st, bed, bridge, guards, fx, fpv, wool, pick, outline };
  });
}
// 拆床时间轴（都从旁白推出来）
function coldT() {
  const c2 = L('C02');
  const tBr0 = c2.start + 0.05, tBreak = wordTime('C02', '起床战争') - 0.05;   // 开始搭路、床碎
  const tBr1 = tBr0 + 0.5 * (tBreak - tBr0);                                   // 搭到对岸
  const tWalk1 = tBr1 + 0.4, tMine0 = tWalk1 + 0.05;                           // 走上岛、开挖
  return { tBr0, tBr1, tWalk1, tMine0, tBreak, tFreeze: tBreak + 0.55, tOff: wordTime('C01', '突然'), tDc: wordTime('C01', '关服') + 0.12 };
}
// 搭路时匀速前进；第 z 格在人走到它前面两格时放下
const bridgeZ = (T, t) => lerp(BR.z0, BR.zEdge, clamp((t - T.tBr0) / (T.tBr1 - T.tBr0)));
const blockTime = (T, z) => T.tBr0 + (BR.z0 - (z + 2)) / (BR.z0 - BR.zEdge) * (T.tBr1 - T.tBr0);
SCENES.cold = {
  cuts() { return [L('C02').start - 0.08, L('C03').start - 0.08]; },
  cues() {
    const T = coldT(), c = [{ t: 0.0, sfx: 'rise' }];
    for (let i = 0; i < 7; i++) c.push({ t: 0.25 + i * 0.62 + 0.05, sfx: 'pop' });
    c.push({ t: T.tOff, sfx: 'glitch' }, { t: T.tDc - 0.05, sfx: 'off' }, { t: T.tDc - 0.05, sfx: 'music_off' }, { t: L('C02').start - 0.1, sfx: 'music_on' }, { t: L('C02').start - 0.12, sfx: 'whoosh' });
    for (let z = 16; z >= 6; z--) c.push({ t: blockTime(T, z), sfx: 'place' });
    for (let k = 0; T.tMine0 + k * 0.26 < T.tBreak - 0.1; k++) c.push({ t: T.tMine0 + k * 0.26 + 0.08, sfx: 'hit' });
    c.push({ t: T.tBreak, sfx: 'break' }, { t: T.tBreak + 0.06, sfx: 'boom' }, { t: L('C03').start - 0.06, sfx: 'scratch' });
    return c;
  },
  frame(t, s) {
    const T = coldT();
    if (t < L('C02').start - 0.08) {
      // 满服的广场：镜头慢慢压近；“突然”之后灯闪、人一个个掉线
      const S = lobbyWorld(), st = S.st;
      S.fx.update(t);
      const off = prog(t, T.tOff, T.tDc - T.tOff);
      const flick = t > T.tOff ? (hash(Math.floor(t * 18)) > 0.4 + off * 0.5 ? 1 : 0.1) * (1 - off) : 1;
      S.lamps.forEach(l => { l.intensity = 13 * flick; });
      S.crowd.update(t, i => (t < T.tOff ? 1 : 1 - E.inCubic(prog(t, T.tOff + hash(i) * (T.tDc - T.tOff - 0.2), 0.2))), 0.12);
      shot(st, t, [[0, [16, 13, 22, 0.5, 1.5, 0.5, 40]], [T.tOff, [9, 6.5, 13.5, 0.5, 2, 0.5, 40]]], E.inOutSine);
      if (t > T.tOff) { st.camera.position.x += (hash(Math.floor(t * 40)) - 0.5) * 0.25; st.camera.position.y += (hash(Math.floor(t * 40) + 9) - 0.5) * 0.2; }
      return st;
    }
    // 第一人称拆床；C03 起定格在床刚碎的那一刻
    const S = fpvWorld(), st = S.st;
    const tt = t >= L('C03').start - 0.08 ? T.tFreeze : t;
    S.bridge.forEach(b => { const k = E.outBack(prog(tt, blockTime(T, b.z) - 0.04, 0.12)); b.mesh.visible = k > 0.01; b.mesh.scale.setScalar(Math.max(0.01, k)); });
    S.bed.group.visible = tt < T.tBreak;
    S.bed.setCrack(clamp((tt - T.tMine0) / (T.tBreak - T.tMine0)));
    if (!S.burst) { S.fx.add(T.tBreak, [0.5, 1.3, 0.9], { n: 120, speed: 4.6, gravity: 14, size: 0.09, up: 0.6, upVar: 0.8, colors: ['#c8423b', '#a8302b', '#e9ecec', '#b08a57', '#7f603a'], seed: 31, life: 1.4 }); S.burst = true; }
    S.fx.update(tt);
    S.guards[0].pose({ walk: tt * 6, walkAmt: 0.3, look: [0.3, 0] });
    S.guards[1].pose({ look: [Math.sin(tt) * 0.4, 0] });
    // 相机：桥上前进（带走路晃动）→ 走上岛 → 低头对准床
    const zc = tt < T.tBr1 ? bridgeZ(T, tt) : lerp(BR.zEdge, BR.zMine, E.outCubic(prog(tt, T.tBr1, T.tWalk1 - T.tBr1)));
    const walking = tt < T.tWalk1, bob = tt * 11;
    // 搭路时低头看脚下的桥和虚空，上岛后对准床
    const kL = E.inOutSine(prog(tt, T.tBr1, 0.5));
    const look = [0.5, lerp(-0.2, 1.1, kL), lerp(zc - 2.4, 0.8, kL)];
    // 描边框：搭路时框住下一格要放的位置，挖床时框住床
    const next = S.bridge.find(b => blockTime(T, b.z) > tt);
    S.outline.visible = !(tt >= T.tBreak) && (tt >= T.tMine0 || !!next);
    if (tt >= T.tMine0) { S.outline.position.set(0.5, 1.28, 0.6); S.outline.scale.set(1, 0.56, 2); }
    else if (next) { S.outline.position.set(0.5, 0.5, next.z + 0.5); S.outline.scale.set(1, 1, 1); }
    st.look([0.5 + Math.sin(bob) * 0.03 * walking, BR.eye + Math.abs(Math.cos(bob)) * 0.045 * walking, zc], look, 70);
    // 手：搭路时每放一块挥一下，挖床时连续挥
    const mining = tt >= T.tMine0;
    S.fpv.hold(mining ? S.pick : S.wool, mining ? 'sword' : 'block');
    let swing = null;
    if (mining && tt < T.tBreak + 0.2) swing = ((tt - T.tMine0) / 0.26) % 1;
    else if (!mining) for (let z = 6; z <= 16; z++) { const d = tt - blockTime(T, z); if (d >= 0 && d < 0.2) swing = d / 0.2; }
    S.fpv.update({ swing, bob, bobAmt: walking ? 1 : 0 });
    return st;
  },
  look(t) {
    const T = coldT();
    if (t >= T.tDc && t < L('C02').start - 0.08) return 'brightness(0)';   // 断线时 3D 画面全黑，转场时不会透出广场
    return t >= L('C03').start - 0.08 ? 'grayscale(0.85) brightness(0.72) contrast(1.1)' : '';
  },
  // 合成后的整帧上做的效果（故障切片要切整幅画面）
  post(g, t) { const T = coldT(); if (t > T.tOff && t < T.tDc) glitch(g, t); },
  subLift(t) { return t >= L('C02').start - 0.08 ? H - HUD.HUD_TOP - 34 : 0; },
  overlay(g, t, s) {
    const T = coldT();
    if (t < L('C02').start - 0.08) {
      if (t >= T.tDc) HUD.disconnect(g, t, T.tDc, '服务器已关闭');
      return;
    }
    const freeze = t >= L('C03').start - 0.08, tt = freeze ? T.tFreeze : t;
    // 游戏界面
    const placed = Math.max(0, Math.min(11, Math.floor((tt - T.tBr0) / ((T.tBr1 - T.tBr0) / 10)) + 1));
    const mining = tt >= T.tMine0;
    HUD.hotbar(g, [{ icon: 'sprite:sword:sword_iron' }, { icon: 'tile:wool_blue', n: 64 - placed }, { icon: 'sprite:pickaxe:pickaxe_diamond' }, { icon: 'sprite:gem:gem_emerald', n: 3 }, { icon: 'sprite:ingot:ingot_gold', n: 12 }, { icon: 'sprite:ingot:ingot_iron', n: 27 }], mining ? 2 : 1, { level: 7, xp: 0.42, hearts: 8.5, armor: 6 });
    HUD.crosshair(g, freeze ? 0 : 1);
    const broke = tt >= T.tBreak;
    HUD.scoreboard(g, '起床战争', [
      { name: '红队', color: '#ff5555', state: broke ? 'no' : 'yes' }, { name: '蓝队（你）', color: '#5555ff', state: 'yes' },
      { name: '绿队', color: '#55ff55', state: 'no' }, { name: '黄队', color: '#ffff55', state: 2 }],
    [['击杀：', 3], ['最终击杀：', 1], ['拆床数：', broke ? 1 : 0]]);
    HUD.chat(g, tt, [
      { t: T.tBr0 + 0.3, parts: [['[系统] ', '#ffaa00'], ['绿队已被淘汰！', '#55ff55']] },
      { t: T.tBreak + 0.05, parts: [['床被破坏 > ', '#ffffff'], ['红队的床', '#ff5555'], ['被', '#aaaaaa'], ['你', '#5555ff'], ['拆了！', '#aaaaaa']] },
    ]);
    O.punch(g, t, T.tBreak + 0.05, freeze ? L('C03').start + 0.3 : 99, '起床战争', { size: 190, y: H * 0.36 });
    if (freeze) {
      // 定格：三个“名字”跳出来
      const tags = [['Rush？', 520, 300, -0.08, wordTime('C03', '既不是')], ['BedWars？', 1400, 330, 0.06, wordTime('C03', '既不是') + 0.35], ['EggWars？', 960, 600, -0.03, wordTime('C03', '最早')]];
      for (const [str, x, y, rot, t0] of tags) O.punch(g, t, t0, s.end + 0.3, str, { size: 110, x, y, rot, family: O.FONT.title, gradient: ['#ffffff', '#d7e3ff'], stroke: '#0c1430', strokeW: 14 });
    }
  },
};

// =================================================================== 1. 标题
function titleWorld() {
  return once('title', () => {
    const st = new Stage({ preset: 'bright', focus: [0, 0, -12], shadowSpan: 40, cloudY: 26 });
    const v = new Voxels(), deco = [];
    for (const [x, y, z, r, sd] of [[0, 0, 0, 6, 1], [16, -3, -12, 4, 2], [-15, 2, -18, 5, 3], [26, 4, -34, 5, 4], [-26, -3, -40, 4, 5], [6, 7, -52, 5, 6]]) {
      island(v, x + 0.5, y, z + 0.5, r, 340 + sd);
      if (sd !== 1) tree(v, x + Math.round(r * 0.4), y + 1, z - Math.round(r * 0.3), 350 + sd, 4 + (sd % 2));
      deco.push(...scatterDeco(v, x + 0.5, z + 0.5, r, 360 + sd, 0.2));
    }
    st.add(buildVoxelMesh(v)); st.add(decoMesh(deco));
    const b = makeBed('red'); at(b, -1.5, 1, 1.5, 0.4); st.add(b);
    const word = voxelText('起床战争', { block: 'gold', size: 0.34, seed: 12 }); word.mesh.position.set(0.5, 7.8, -2); st.add(word.mesh);
    const fx = new Bursts(200); st.add(fx.mesh);
    return { st, word, fx };
  });
}
SCENES.title = {
  cues(s) { return [{ t: s.start + 0.05, sfx: 'whoosh' }, { t: s.start + 0.95, sfx: 'boom' }]; },
  frame(t, s) {
    const S = titleWorld();
    if (!S.burst) { S.fx.add(s.start + 0.95, [0.5, 7.8, -2], { n: 90, speed: 7, gravity: 6, size: 0.12, colors: ['#ffd24d', '#ffffff', '#ff8a3a'], seed: 13, life: 1.5 }); S.burst = true; }
    S.word.update(t, s.start + 0.1, 0.9, 1.1);
    S.fx.update(t);
    const k = E.outCubic(prog(t, s.start, s.end - s.start));
    S.st.look([lerp(-6, 4, k), lerp(5, 8.5, k), lerp(22, 17, k)], [0.5, 6.6, -2], 46);
    return S.st;
  },
  overlay(g, t, s) {
    const a = env(t, s.start + 0.3, s.end, 0.4, 0.35);
    if (a <= 0) return;
    g.save(); g.globalAlpha = a;
    O.txt(g, '我的世界小游戏起源', W / 2, 190, { size: 64, family: O.FONT.title, align: 'center', color: '#ffffff', stroke: 'rgba(8,20,48,0.8)', strokeW: 10 });
    const k2 = E.outBack(prog(t, s.start + 1.1, 0.4));
    g.translate(W / 2, 880); g.scale(k2, k2);
    O.chip(g, 0, 0, '第一期 · 起床战争的由来', { size: 40, align: 'center', color: '#ffd24d', icon: 'tile:wool_red' });
    g.restore();
  },
};

// =================================================================== 其余场景：v2 重写中，先占位
function stub(id, label) {
  SCENES[id] = {
    frame() {
      return once('stub', () => { const st = new Stage({ preset: 'bright', focus: [0, 0, 0] }); const v = new Voxels(); island(v, 0.5, 0, 0.5, 6, 900); st.add(buildVoxelMesh(v)); st.look([10, 7, 14], [0.5, 1, 0.5], 40); return { st }; }).st;
    },
    overlay(g) { O.txt(g, `（${label}：画面制作中）`, W / 2, 200, { size: 48, align: 'center' }); },
  };
}
[['bed', '床'], ['rush', 'Rush'], ['europe', '欧洲'], ['germany', '德国'], ['eggwars', 'EggWars'], ['yc', 'YC'], ['hypixel', 'Hypixel'], ['china', '中国版'], ['peak', '巅峰'], ['ending', '结尾']].forEach(([id, label]) => stub(id, label));
const titleScene = () => TL.scenes.find(x => x.id === 'title');
SCENES.__cover = { frame: () => SCENES.title.frame(titleScene().end - 0.6, titleScene()), overlay() {} };

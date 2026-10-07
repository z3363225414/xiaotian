// 主循环：3D 舞台渲染 → 2D 合成（叠加层、调色、转场、HUD、字幕）。
import { W, H, TL, prog, env } from './util.js';
import { buildAtlas } from './textures.js';
import { createRenderer } from './world.js';
import * as O from './overlay.js';
import { SCENES } from './scenes.js';

const cv = document.getElementById('c');
const g = cv.getContext('2d');
let renderer = null;
const DIP = 0.3;      // 黑场过渡（场景可用 trans: 'dip' 指定）
const TW = 0.2;       // 甩镜转场的半宽
const NO_SUB = new Set(['T01']);

const canvas2 = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// 便宜的模糊：缩到 1/8 再放大（论坛卡片背后用）
let small = null;
function blurred(src) {
  small = small || canvas2(W / 8, H / 8);
  const s = small.getContext('2d');
  s.imageSmoothingEnabled = true;
  s.drawImage(src, 0, 0, W / 8, H / 8);
  g.imageSmoothingEnabled = true;
  g.drawImage(small, 0, 0, W, H);
}
// 甩镜：同一帧沿水平方向错开叠几层，越靠近切点拖影越长
function smear(src, k, dir) {
  g.drawImage(src, 0, 0, W, H);
  const n = 6, amp = 140 * k * k * dir;
  g.globalAlpha = 0.24;
  for (let i = 1; i <= n; i++) g.drawImage(src, (i / n) * amp, 0, W, H);
  g.globalAlpha = 1;
}
// 柔光：只留亮部、糊开，再用“滤色”叠回去
let glowC = null;
function glow(src, a) {
  glowC = glowC || canvas2(W / 4, H / 4);
  const s = glowC.getContext('2d');
  s.filter = 'brightness(0.85) contrast(3.2) blur(5px)';
  s.clearRect(0, 0, W / 4, H / 4);
  s.drawImage(src, 0, 0, W / 4, H / 4);
  s.filter = 'none';
  g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = a; g.imageSmoothingEnabled = true;
  g.drawImage(glowC, 0, 0, W, H);
  g.restore();
}
// 叠加层先画到离屏画布，转场时整体淡一点
let ovC = null;

function drawSubtitle(t, lift) {
  let cur = null;
  for (let i = 0; i < TL.lines.length; i++) {
    const ln = TL.lines[i], nx = TL.lines[i + 1];
    const until = Math.min(ln.end + 0.35, nx ? nx.start - 0.02 : ln.end + 0.6);
    if (t >= ln.start - 0.06 && t < until) { cur = { ln, until }; break; }
  }
  if (!cur || NO_SUB.has(cur.ln.id)) return;
  const a = Math.min(prog(t, cur.ln.start - 0.06, 0.12), 1 - prog(t, cur.until - 0.12, 0.12));
  O.subtitle(g, cur.ln.sub, a, lift);
}

// 所有转场点：场景交界 + 场景内切镜
function transitions() {
  const out = [];
  TL.scenes.forEach((s, i) => {
    const sc = SCENES[s.id];
    if (i > 0) out.push({ t: s.start, style: (sc && sc.trans) || 'whip', dir: i % 2 ? 1 : -1 });
    if (sc && sc.cuts) sc.cuts().forEach((c, j) => out.push({ t: c, style: sc.cutStyle || 'whip', dir: (i + j) % 2 ? -1 : 1 }));
  });
  return out;
}

export function renderAt(t) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.filter = 'none';
  const cover = t < 0;
  let i = TL.scenes.findIndex(s => t >= s.start && t < s.end);
  if (i < 0) i = TL.scenes.length - 1;
  const s = cover ? null : TL.scenes[i];
  const sc = cover ? SCENES.__cover : SCENES[s.id];
  const stage = sc.frame(t, s);
  stage.tick(Math.max(0, t));
  renderer.toneMappingExposure = stage.exposure;
  renderer.render(stage.scene, stage.camera);
  const src = renderer.domElement;
  // 转场强度
  let whip = 0, dir = 1, dip = 0, flash = 0;
  if (!cover) for (const b of transitions()) {
    const d = Math.abs(t - b.t);
    if (b.style === 'dip') { if (d < DIP) dip = Math.max(dip, 1 - d / DIP); }
    else if (d < TW) { const k = 1 - d / TW; if (k > whip) { whip = k; dir = b.dir; } flash = Math.max(flash, 1 - d / 0.07); }
  }
  // 3D 画面：调色 + 转场拖影 + 柔光
  g.imageSmoothingEnabled = true;
  g.filter = `saturate(1.16) contrast(1.05) ${(sc.look && sc.look(t)) || ''}`;
  if (sc.blur && sc.blur(t) > 0) blurred(src);
  else if (whip > 0.02) smear(src, whip, dir);
  else g.drawImage(src, 0, 0, W, H);
  g.filter = 'none';
  glow(src, sc.glow ?? 0.16);
  // 叠加层
  ovC = ovC || canvas2(W, H);
  const o = ovC.getContext('2d');
  o.setTransform(1, 0, 0, 1, 0, 0); o.globalAlpha = 1; o.clearRect(0, 0, W, H);
  o.save(); sc.overlay(o, t, s, stage); o.restore();
  g.globalAlpha = 1 - 0.85 * whip;
  g.drawImage(ovC, 0, 0);
  g.globalAlpha = 1;
  if (sc.post) sc.post(g, t, s);
  O.grade(g, Math.max(0, t), { grain: 0, vignette: 0.3 });
  if (cover) return;
  if (flash > 0) { g.fillStyle = `rgba(255,255,255,${0.4 * flash})`; g.fillRect(0, 0, W, H); }
  O.fadeBlack(g, dip);
  const yr = typeof sc.year === 'function' ? sc.year(t) : sc.year;
  if (yr !== undefined) { const a = env(t, s.start + 0.3, s.end, 0.5, 0.4); O.seriesBadge(g, a); O.yearBar(g, yr, a); }
  drawSubtitle(t, sc.subLift ? sc.subLift(t) : 0);
}

function collectCues() {
  const out = [];
  for (const s of TL.scenes) {
    const sc = SCENES[s.id];
    if (sc && sc.cues) for (const c of sc.cues(s)) out.push({ ...c, scene: s.id });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function init() {
  await Promise.all([
    document.fonts.load('48px FP', '起床战争'), document.fonts.load('48px Smiley', '起床战争'),
    document.fonts.load('500 48px NotoSC', '起床战争'), document.fonts.load('700 48px NotoSC', '起床战争'), document.fonts.load('900 48px NotoSC', '起床战争'),
  ]);
  await document.fonts.ready;
  buildAtlas();
  renderer = createRenderer();
}

window.__ready = init();
window.renderAt = renderAt;
window.collectCues = collectCues;

// ---------------------------------------------------------------- 浏览器预览（带声音）
if (!/[?&]render\b/.test(location.search)) {
  const audio = document.getElementById('audio');
  const btn = document.getElementById('play');
  const seek = document.getElementById('seek');
  const tlab = document.getElementById('time');
  let clock0 = null, offset = 0, playing = false, hasAudio = true;
  audio.addEventListener('error', () => { hasAudio = false; });
  const now = () => (hasAudio ? audio.currentTime : playing ? offset + (performance.now() - clock0) / 1000 : offset);
  const mmss = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  btn.onclick = () => {
    playing = !playing;
    if (playing) { clock0 = performance.now(); if (hasAudio) audio.play().catch(() => { hasAudio = false; }); }
    else { offset = now(); if (hasAudio) audio.pause(); }
    btn.textContent = playing ? '❚❚ 暂停' : '▶ 播放';
  };
  seek.oninput = () => { const x = seek.value / 1000 * TL.duration; offset = x; clock0 = performance.now(); if (hasAudio) audio.currentTime = x; };
  window.__ready.then(() => {
    const loop = () => {
      const t = Math.min(now(), TL.duration - 0.001);
      renderAt(t);
      seek.value = Math.round(t / TL.duration * 1000);
      tlab.textContent = `${mmss(t)} / ${mmss(TL.duration)}`;
      requestAnimationFrame(loop);
    };
    loop();
  });
} else {
  document.body.classList.add('render');
}

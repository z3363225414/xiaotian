// 主循环：3D 舞台渲染 → 2D 合成（叠加层、调色、转场、HUD、字幕）。
import { W, H, TL, prog, env } from './util.js';
import { buildAtlas } from './textures.js';
import { createRenderer } from './world.js';
import * as O from './overlay.js';
import { SCENES } from './scenes.js';

const cv = document.getElementById('c');
const g = cv.getContext('2d');
let renderer = null;
const DIP = 0.3;
const NO_SUB = new Set(['L04']);

// 便宜的模糊：缩到 1/8 再放大（论坛卡片背后用）
let small = null;
function blurred(src) {
  if (!small) { small = document.createElement('canvas'); small.width = W / 8; small.height = H / 8; }
  const s = small.getContext('2d');
  s.imageSmoothingEnabled = true;
  s.drawImage(src, 0, 0, W / 8, H / 8);
  g.imageSmoothingEnabled = true;
  g.drawImage(small, 0, 0, W, H);
}

function drawSubtitle(t) {
  let cur = null;
  for (let i = 0; i < TL.lines.length; i++) {
    const ln = TL.lines[i], nx = TL.lines[i + 1];
    const until = Math.min(ln.end + 0.35, nx ? nx.start - 0.02 : ln.end + 0.6);
    if (t >= ln.start - 0.06 && t < until) { cur = { ln, until }; break; }
  }
  if (!cur || NO_SUB.has(cur.ln.id)) return;
  const a = Math.min(prog(t, cur.ln.start - 0.06, 0.12), 1 - prog(t, cur.until - 0.12, 0.12));
  O.subtitle(g, cur.ln.sub, a);
}

export function renderAt(t) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  const cover = t < 0;
  let i = TL.scenes.findIndex(s => t >= s.start && t < s.end);
  if (i < 0) i = TL.scenes.length - 1;
  const s = cover ? null : TL.scenes[i];
  const sc = cover ? SCENES.__cover : SCENES[s.id];
  const stage = sc.frame(t, s);
  stage.tick(Math.max(0, t));
  renderer.toneMappingExposure = stage.exposure;
  renderer.render(stage.scene, stage.camera);
  if (sc.blur && sc.blur(t) > 0) blurred(renderer.domElement);
  else { g.imageSmoothingEnabled = true; g.drawImage(renderer.domElement, 0, 0, W, H); }
  g.save(); sc.overlay(g, t, s, stage); g.restore();
  O.grade(g, Math.max(0, t));
  if (cover) return;
  // 场景之间、场景内切镜处：黑场过渡
  let dip = 0;
  if (i < TL.scenes.length - 1) dip = Math.max(dip, prog(t, s.end - DIP, DIP));
  if (i > 0) dip = Math.max(dip, 1 - prog(t, s.start, DIP));
  if (sc.cuts) for (const c of sc.cuts()) dip = Math.max(dip, 1 - Math.abs(t - c) / 0.22);
  O.fadeBlack(g, dip);
  const yr = typeof sc.year === 'function' ? sc.year(t) : sc.year;
  if (yr !== undefined) { const a = env(t, s.start + 0.3, s.end, 0.5, 0.4); O.seriesBadge(g, a); O.yearBar(g, yr, a); }
  drawSubtitle(t);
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
window.__scenes = SCENES;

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

// 主循环：按时间轴挑场景、做转场、叠加 HUD 和字幕。
'use strict';

const TL = window.TIMELINE;
const LINE = Object.fromEntries(TL.lines.map(l => [l.id, l]));
const SCENE = Object.fromEntries(TL.scenes.map(s => [s.id, s]));
const L = id => LINE[id];
const since = (id, t) => t - LINE[id].start;
const lineProg = (id, t) => prog(t, LINE[id].start, LINE[id].end - LINE[id].start);
// 估算某个词在这句旁白里被读到的时间（按字数比例）
function wordTime(id, word, after = 0) {
  const ln = LINE[id];
  const chars = [...ln.sub];
  const idx = ln.sub.indexOf(word, after);
  const before = idx < 0 ? 0 : [...ln.sub.slice(0, idx)].length;
  return ln.start + (ln.end - ln.start) * (before / chars.length);
}

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;

// ---------------------------------------------------------------- 转场：像素方块遮罩
const WIPE = 0.34;
function blockWipe(g, k, dir, seed) {
  const cols = 16, rows = 9, cw = W / cols, ch = H / rows;
  g.save();
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const order = 0.15 * (i / cols) + 0.85 * hash2(i + seed, j);
    const on = dir === 'in' ? k > order * 0.85 : k < 0.15 + order * 0.85;
    if (!on) continue;
    g.fillStyle = '#0b0d14';
    g.fillRect(Math.floor(i * cw), Math.floor(j * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(Math.floor(i * cw), Math.floor(j * ch), Math.ceil(cw), 4);
  }
  g.restore();
}

// ---------------------------------------------------------------- HUD：系列名 + 年份进度条
const YEARS = [2011, 2021];
function sceneYear(s, t) {
  const def = SCENES[s.id] && SCENES[s.id].year;
  if (typeof def === 'function') return def(t);
  return def;
}
function hud(g, t, s) {
  const intro = s.id === 'hook' || s.id === 'title';
  if (!intro) {
    // 左上角系列标签
    g.save();
    g.globalAlpha = 0.9;
    panel(g, 28, 26, 330, 52, { fill: 'rgba(16,16,24,0.78)', border: 'rgba(0,0,0,0.6)', px: 3 });
    drawBedIcon(g, 64, 52, 2.2, 'red');
    text(g, '我的世界小游戏起源 · EP01', 214, 53, { size: 24, color: '#f3e7c9' });
    g.restore();
  }
  const y = sceneYear(s, t);
  if (y === undefined) return;
  const x0 = 560, x1 = 1360, yy = 52;
  const k = env(t, s.start, s.end, 0.4, 0.4);
  g.save();
  g.globalAlpha = k;
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x0 - 8, yy - 6, x1 - x0 + 16, 12);
  g.fillStyle = '#5a5f73'; g.fillRect(x0, yy - 2, x1 - x0, 4);
  for (let yr = YEARS[0]; yr <= YEARS[1]; yr++) {
    const x = lerp(x0, x1, (yr - YEARS[0]) / (YEARS[1] - YEARS[0]));
    const passed = yr <= y;
    g.fillStyle = passed ? '#ffd84a' : '#8a8fa3';
    g.fillRect(Math.round(x) - 4, yy - 8, 8, 16);
    if (yr === YEARS[0] || yr === YEARS[1] || yr === Math.round(y)) {
      text(g, String(yr), x, yy + 28, { size: 24, color: yr === Math.round(y) ? '#ffd84a' : '#b8bccb' });
    }
  }
  const xm = lerp(x0, x1, (clamp(y, YEARS[0], YEARS[1]) - YEARS[0]) / (YEARS[1] - YEARS[0]));
  g.fillStyle = '#ffd84a'; g.fillRect(x0, yy - 2, xm - x0, 4);
  drawBedIcon(g, xm, yy - 22, 2, 'red');
  g.restore();
}

// ---------------------------------------------------------------- 字幕
const SUB_SIZE = 48, SUB_MAX = 1640;
const NO_SUB = new Set(['L04']);
function wrapSub(g, str) {
  if (measure(g, str, SUB_SIZE) <= SUB_MAX) return [str];
  // 断点优先级：标点之后 > 空格 > 汉字之间；两行都要放得下、且较短的一行不少于三成；
  // 不拆英文单词，不让标点或后引号落到行首，不在前引号之后断开
  const chars = [...str], n = chars.length, mid = n / 2;
  const fits = i => {
    const a = chars.slice(0, i).join('').trim(), b = chars.slice(i).join('').trim();
    return measure(g, a, SUB_SIZE) <= SUB_MAX && measure(g, b, SUB_SIZE) <= SUB_MAX && Math.min(i, n - i) >= n * 0.3;
  };
  const kinds = [
    i => '，。；：、！？）”'.includes(chars[i - 1]) && !'，。；：、！？）”'.includes(chars[i]),
    i => chars[i - 1] === ' ' || chars[i] === ' ',
    i => !/[A-Za-z0-9.]/.test(chars[i - 1] + chars[i]) && !'，。；：、！？）”'.includes(chars[i]) && chars[i - 1] !== '“',
  ];
  for (const ok of kinds) {
    let best = -1;
    for (let i = 2; i < n - 1; i++) if (ok(i) && fits(i) && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
    if (best > 0) return [chars.slice(0, best).join('').trim(), chars.slice(best).join('').trim()];
  }
  const half = Math.ceil(mid);
  return [chars.slice(0, half).join(''), chars.slice(half).join('')];
}
function subtitles(g, t) {
  let cur = null;
  for (let i = 0; i < TL.lines.length; i++) {
    const ln = TL.lines[i], nx = TL.lines[i + 1];
    const until = Math.min(ln.end + 0.35, nx ? nx.start - 0.02 : ln.end + 0.6);
    if (t >= ln.start - 0.06 && t < until) { cur = { ln, until }; break; }
  }
  if (!cur || NO_SUB.has(cur.ln.id)) return;
  const a = Math.min(prog(t, cur.ln.start - 0.06, 0.1), 1 - prog(t, cur.until - 0.1, 0.1));
  const rows = wrapSub(g, cur.ln.sub);
  const lh = 66, base = H - 76 - (rows.length - 1) * lh;
  g.save();
  g.globalAlpha = a;
  g.fillStyle = 'rgba(6,7,12,0.62)';
  rows.forEach((r, i) => {
    const w = measure(g, r, SUB_SIZE) + 40;
    g.fillRect(Math.round(W / 2 - w / 2), Math.round(base + i * lh - 33), Math.round(w), 66);
  });
  g.restore();
  rows.forEach((r, i) => text(g, r, W / 2, base + i * lh, { size: SUB_SIZE, color: '#ffffff', shadowColor: 'rgba(0,0,0,0.9)', alpha: a }));
}

// 小床图标（2D 侧视），HUD 与各场景通用
function drawBedIcon(g, x, y, s, team = 'red') {
  const c = TEAM[team];
  g.save();
  g.translate(Math.round(x), Math.round(y));
  const P = (px, py, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(px * s), Math.round(py * s), Math.ceil(w * s), Math.ceil(h * s)); };
  P(-8, 2, 16, 3, '#7a5638');      // 床架
  P(-8, 5, 2, 3, '#5a3e26'); P(6, 5, 2, 3, '#5a3e26');
  P(-8, -2, 16, 4, rgb(c));        // 床单
  P(-8, -2, 16, 1, rgb(c, 1.2));
  P(-8, -4, 5, 3, '#eef0f2');      // 枕头
  g.restore();
}

// ---------------------------------------------------------------- 封面（t < 0 时渲染）
function renderCover() {
  const g = ctx;
  SCENES.hook.draw(g, L('L02').start + 2.6, SCENE.hook);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  panel(g, 40, 40, 620, 76, { fill: 'rgba(16,16,24,0.85)' });
  drawBedIcon(g, 88, 80, 3, 'red');
  text(g, '我的世界小游戏起源 · EP01', 392, 79, { size: 36, color: '#f3e7c9' });
  stamp(g, '从 Rush 到起床战争', W / 2, 880, 10, { size: 96, rot: -0.03 });
  text(g, '2012 → 2014 → 2015 → 2017', W / 2, 1010, { size: 48, color: '#ffd84a', outline: '#101018' });
}

// ---------------------------------------------------------------- 渲染一帧
function renderAt(t) {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.imageSmoothingEnabled = false;
  if (t < 0) return renderCover();
  let i = TL.scenes.findIndex(s => t >= s.start && t < s.end);
  if (i < 0) i = t < 0 ? 0 : TL.scenes.length - 1;
  const s = TL.scenes[i];
  const sc = SCENES[s.id];
  g.save();
  if (sc) sc.draw(g, t, s); else { g.fillStyle = '#222'; g.fillRect(0, 0, W, H); text(g, s.id, W / 2, H / 2); }
  g.restore();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const nx = TL.scenes[i + 1];
  if (nx && t > s.end - WIPE) blockWipe(g, (t - (s.end - WIPE)) / WIPE, 'in', i * 31);
  if (i > 0 && t < s.start + WIPE) blockWipe(g, (t - s.start) / WIPE, 'out', (i - 1) * 31);
  hud(g, t, s);
  subtitles(g, t);
}

// 所有场景声明的音效提示点（给混音脚本用）
function collectCues() {
  const out = [];
  for (const s of TL.scenes) {
    const sc = SCENES[s.id];
    if (sc && sc.cues) for (const c of sc.cues(s)) out.push({ ...c, scene: s.id });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function init() {
  await document.fonts.load(`48px ${FONT}`, '起床战争ABC123');
  await document.fonts.ready;
  buildTextures();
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

# 我的世界小游戏起源

用代码做的 Minecraft 小游戏历史科普短片系列。做法借鉴 [awesome-opus5-5-videos](https://github.com/yihui-dev/awesome-opus5-5-videos)：让模型把整段动画写成网页代码（Canvas / SVG），再把网页逐帧录成视频。不用游戏截图，也不用素材库。

| 集数 | 主题 | 成片 | 时长 |
|------|------|------|------|
| EP01 | 起床战争（Bed Wars）的由来 | [`ep01-bedwars/out/bedwars-origin-1080p.mp4`](ep01-bedwars/out/bedwars-origin-1080p.mp4) | 4:03 |

EP01 相关文件：

- 成片 1080p30，H.264 + AAC，约 20 MB
- [`facts.md`](ep01-bedwars/facts.md)：史实核查表，每个日期、人名、服务器都附出处和置信度，还列了查不实、因此没写进片子的说法
- [`script.json`](ep01-bedwars/script.json)：分镜和旁白。`sub` 是字幕原文，`say` 是送进 TTS 的读法
- [`publish.md`](ep01-bedwars/publish.md)：B 站标题、简介、标签、章节时间点
- `out/cover.png` 是封面，`out/subtitles.srt` 是 CC 字幕
- [`index.html`](ep01-bedwars/index.html)：可以直接在浏览器里带声音播放的动画本体（见下文“预览”）

## 怎么做出来的

```
facts.md ──> script.json ──tts.py──> 每句配音 + timeline.json（每句真实时长）
                                          │
                 js/scenes.js（动画锚定在旁白句子和关键词上）
                                          │
          render.mjs cues ──> cues.json ──audio.py──> BGM + 音效 + 旁白混音
                                          │
          render.mjs frames ──> 7288 帧 PNG ──ffmpeg──> MP4
```

1. **先核实史实，再写稿。** 每条史实至少两处来源交叉印证；只有社区考证的说法（比如“起床战争”这个中文名来自 Yourcraft），在旁白里明确说“据玩家考证”。
2. **配音**用离线的 [Kokoro](https://github.com/k2-fsa/sherpa-onnx) 中文男声（zm_yunxi），逐句合成。英文专名单独补了读音词典。合成完再用 SenseVoice 语音识别回听，逐句算字错率，读不准的句子改写后重新合成。
3. **时间轴由配音决定。** 每句的起止时间写进 `timeline.json`，动画都按“某句话里的某个词”触发，比如 `wordTime('L11', '方块')`。改了配音时长，画面会自动跟着对齐。
4. **画面全部是 Canvas 代码。** 方块纹理是程序生成的 16×16 噪声图，等距投影的岛屿、床、人物、物品图标都是字符画。`renderAt(t)` 是纯函数，同一个 t 永远画出同一帧，所以可以多进程并行逐帧渲染。
5. **声音全部由代码合成。** BGM 是 112 BPM 的芯片音乐，每个场景用不同的和弦进行和鼓组强度；音效包括拆床、盖章、弹出、计数等。旁白响起时 BGM 自动压低。最后按 EBU R128 标准化到 -15 LUFS。混音前后用语音识别对比，平均字错率 0.110 → 0.117，说明背景音乐没有盖住人声。
6. **检查。** 每轮都抽帧拼成联系表看一遍（`render.mjs sheet`），检查字幕断行、元素遮挡和出现时机。

## 复现

依赖：Node 18+、Python 3.10+、ffmpeg、Playwright 和 Chromium。

```bash
pip install -r requirements.txt

# 模型（放在 ./models，或用 MODELS_DIR 指定）
mkdir -p models && cd models
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2  # 只用于回听校对，可不下
for f in *.tar.bz2; do tar xjf "$f"; done; cd ..

# 像素字体（仓库里已带裁剪好的子集；改了文字才需要原字体重新裁剪）
# https://github.com/TakWolf/fusion-pixel-font/releases → fusion-pixel-font-12px-proportional-ttf-*.zip

FONT_TTF=/path/to/fusion-pixel-12px-proportional-zh_hans.ttf tools/build.sh ep01-bedwars
```

分步运行：

```bash
python tools/tts.py ep01-bedwars              # 配音、回听校对、时间轴、SRT
node tools/render.mjs ep01-bedwars stills 3.5,20.1   # 截指定时刻
node tools/render.mjs ep01-bedwars sheet 36   # 联系表
node tools/render.mjs ep01-bedwars cues       # 导出音效点
python tools/audio.py ep01-bedwars            # BGM、音效、混音
node tools/render.mjs ep01-bedwars frames --workers 4
```

## 预览

在 `ep01-bedwars/` 目录起一个静态服务器（浏览器不允许 `file://` 加载字体）：

```bash
cd ep01-bedwars && python3 -m http.server 8000
# 打开 http://localhost:8000/ ，点“播放”
```

## 做下一集

复制 `ep01-bedwars/` 的结构即可：

1. 写 `facts.md`
2. 写 `script.json`
3. 在 `js/scenes.js` 里为每个场景写 `draw` 和 `cues`

`js/engine.js` 里的方块纹理、等距投影、人物、图标、盖章、粒子都可以直接复用。

## 版权

- 画面、BGM、音效均为原创代码生成；Minecraft、Hypixel 等名称仅作历史叙述引用，本项目与 Mojang、Microsoft、Hypixel、网易无关联。
- 字体：Fusion Pixel Font，SIL Open Font License 1.1，见 `ep01-bedwars/assets/fonts/OFL.txt`。
- 配音模型 Kokoro-82M 采用 Apache-2.0 许可，模型文件不随仓库分发。

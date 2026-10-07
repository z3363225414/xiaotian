# 我的世界小游戏起源

用代码做的 Minecraft 小游戏历史科普短片系列。做法借鉴 [awesome-opus5-5-videos](https://github.com/yihui-dev/awesome-opus5-5-videos)：让模型把整段动画写成网页代码，再把网页逐帧录成视频。画面是用 Three.js 现搭的 3D 方块世界，不用游戏截图，也不用素材库。

| 集数 | 主题 | 成片 | 时长 |
|------|------|------|------|
| EP01 | 起床战争（Bed Wars）的由来 | [`ep01-bedwars/out/ep01-bedwars-1080p.mp4`](ep01-bedwars/out/ep01-bedwars-1080p.mp4) | 4:36 |

EP01 相关文件：

- 成片 1080p30，H.264 + AAC，约 76 MB
- [`facts.md`](ep01-bedwars/facts.md)：史实核查表，每个日期、人名、服务器都附出处和置信度，还列了查不实、因此没写进片子的说法
- [`script.json`](ep01-bedwars/script.json)：分镜和旁白。`sub` 是字幕原文，`say` 是送进 TTS 的读法
- [`publish.md`](ep01-bedwars/publish.md)：B 站标题、简介、标签、章节时间点
- `out/cover.png` 是封面，`out/subtitles.srt` 是 CC 字幕
- [`index.html`](ep01-bedwars/index.html)：可以直接在浏览器里带声音播放的动画本体（见下文“预览”）

## 怎么做出来的

```
facts.md ──> script.json ──tts.py──> 每句配音 + timeline.json（每句真实时长）
                                          │
          src/scenes.js（3D 场景和镜头都锚定在旁白句子和关键词上）
                                          │
          render.mjs cues ──> cues.json ──audio.py──> BGM + 音效 + 旁白混音
                                          │
          render.mjs frames ──> 7288 帧 JPEG ──ffmpeg──> MP4
```

1. **先核实史实，再写稿。** 每条史实至少两处来源交叉印证；只有社区考证的说法（比如“起床战争”这个中文名来自 Yourcraft），在旁白里明确说“据玩家考证”。用户提供的参考视频先转写成文字、逐帧核对，采用的内容在旁白里交代来源但不点名（“有位 UP 主联系上了当年的服主……按节目里的说法”），没采用的说法在 `facts.md` 里写明理由。
2. **配音**用离线的 [Kokoro](https://github.com/k2-fsa/sherpa-onnx) 中文男声（zm_yunxi），逐句合成。英文专名单独补了读音词典。合成完再用 SenseVoice 语音识别回听，逐句算字错率，读不准的句子改写后重新合成。
3. **时间轴由配音决定。** 每句的起止时间写进 `timeline.json`，镜头和动画都按“某句话里的某个词”触发，比如 `wordTime('L11', '方块')`。改了配音时长，画面会自动跟着对齐。
4. **画面是实时渲染的 3D 方块世界**，全部由代码生成：
   - 方块纹理是程序生成的 16×16 像素图，拼成一张纹理图集；
   - 体素网格只生成露在外面的面，并按顶点计算环境光遮蔽（AO），方块的拐角和缝隙会自然变暗；
   - 太阳光、柔和阴影、天空渐变和雾，ACES 色调映射；每个场景选一套光照预设（白天、黄昏、夜晚、演播室……）；
   - 人物按 Minecraft 经典 64×64 皮肤布局程序生成贴图；剑、镐、锭、宝石等物品由像素图挤出成立体模型；粒子和人群用 InstancedMesh 批量绘制；
   - 年份、字卡、标注和字幕画在 3D 画面上面的 2D Canvas 层里，最后加暗角和胶片颗粒。

   `renderAt(t)` 是纯函数：随机数都用固定种子，同一个 t 永远画出同一帧，所以可以多进程并行逐帧渲染。无头 Chromium 用 SwiftShader 软件渲染 WebGL，不需要显卡；两个进程大约每秒 2 帧，4 分钟的片子渲染一小时左右。
5. **声音全部由代码合成。** BGM 是 112 BPM 的芯片音乐，每个场景用不同的和弦进行和鼓组强度；音效包括拆床、盖章、弹出、计数等，时间点从场景代码里导出。旁白响起时 BGM 自动压低。最后按 EBU R128 标准化到 -15 LUFS。混音前后用语音识别对比，平均字错率 0.110 → 0.117，说明背景音乐没有盖住人声。
6. **检查。** 每轮都截关键时刻（`render.mjs stills`）和抽帧联系表（`render.mjs sheet`）看一遍，检查构图、遮挡、字幕断行和出现时机。

## 复现

依赖：Node 18+、Python 3.10+、ffmpeg、Playwright 和 Chromium（不需要显卡）。

```bash
pip install -r requirements.txt

# 模型（放在 ./models，或用 MODELS_DIR 指定）
mkdir -p models && cd models
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2  # 只用于回听校对，可不下
for f in *.tar.bz2; do tar xjf "$f"; done; cd ..

tools/build.sh ep01-bedwars     # 配音 → 音效点 → 混音 → 封面 → 逐帧渲染 → 编码
```

仓库里已带裁剪好的字体子集。改了字幕或字卡文字，要先用原字体重新裁剪，否则新出现的字会缺字形：

```bash
# Fusion Pixel：https://github.com/TakWolf/fusion-pixel-font/releases → fusion-pixel-font-12px-proportional-ttf-*.zip
# Noto Sans SC：https://github.com/notofonts/noto-cjk/releases → 需要 NotoSansSC-{Medium,Bold,Black}.otf
python tools/subset_font.py ep01-bedwars \
    --pixel /path/to/fusion-pixel-12px-proportional-zh_hans.ttf \
    --noto  /path/to/dir-with-NotoSansSC-otf
```

分步运行：

```bash
python tools/tts.py ep01-bedwars                     # 配音、回听校对、时间轴、SRT
node tools/render.mjs ep01-bedwars stills 3.5,20.1   # 截指定时刻
node tools/render.mjs ep01-bedwars sheet 36          # 联系表
node tools/render.mjs ep01-bedwars cues              # 导出音效点
python tools/audio.py ep01-bedwars                   # BGM、音效、混音
node tools/render.mjs ep01-bedwars cover             # 封面
node tools/render.mjs ep01-bedwars frames --workers 2
```

## 预览

在 `ep01-bedwars/` 目录起一个静态服务器（浏览器不允许 `file://` 加载字体和模块）：

```bash
cd ep01-bedwars && python3 -m http.server 8000
# 打开 http://localhost:8000/ ，点“播放”
```

预览按音频时钟取帧，浏览器没有 GPU 加速时会掉帧，但逐帧录制不受影响。

## 做下一集

复制 `ep01-bedwars/` 的结构即可：

1. 写 `facts.md`
2. 写 `script.json`
3. 在 `src/scenes.js` 里为每个场景写 `frame`（搭场景、摆镜头）、`overlay`（2D 字卡）和 `cues`（音效点）

其余模块可以直接复用：

| 文件 | 内容 |
|------|------|
| `src/textures.js` | 方块纹理图集、人物皮肤、像素物品 |
| `src/voxel.js` | 体素网格（面剔除 + AO）、物品模型 |
| `src/entities.js` | 人物（经典皮肤 + 队伍皮革护甲）、村民、床、粒子、浮尘、人群 |
| `src/world.js` | 渲染器、光照预设、天空、云、岛屿生成 |
| `src/overlay.js` | 字卡、标注、盖章、字幕、调色 |

## 版权

- 画面、BGM、音效均为原创代码生成；Minecraft、Hypixel 等名称仅作历史叙述引用，本项目与 Mojang、Microsoft、Hypixel、网易无关联。
- [Three.js](https://threejs.org/)：MIT 许可，见 `ep01-bedwars/vendor/three/LICENSE`。
- 字体均为 SIL Open Font License 1.1，许可证在 `ep01-bedwars/assets/fonts/`：Fusion Pixel Font、Noto Sans SC、Noto Serif SC（均为裁剪子集）。
- 配音模型 Qwen3-TTS（Qwen3-TTS-12Hz-1.7B-CustomVoice，自带音色，未克隆任何真人声音）与 Kokoro-82M 均为 Apache-2.0 许可，模型文件不随仓库分发。
- 人物是照着原版“史蒂夫 / 亚历克斯”配色和五官布局自己画的像素皮肤，村民同理；不含任何游戏原始素材文件。

# 我的世界小游戏起源

用代码做的 Minecraft 小游戏历史科普短片系列。做法借鉴 [awesome-opus5-5-videos](https://github.com/yihui-dev/awesome-opus5-5-videos)：让模型把整段动画写成网页代码，再把网页逐帧录成视频。画面是用 Three.js 现搭的 3D 方块世界，不用游戏截图，也不用素材库。

| 集数 | 主题 | 成片 | 时长 |
|------|------|------|------|
| EP01 | 起床战争（Bed Wars）的由来 | [`ep01-bedwars/out/ep01-bedwars-1080p.mp4`](ep01-bedwars/out/ep01-bedwars-1080p.mp4) | 4:32 |
| EP02 | 空岛战争（SkyWars）的起源 | [`ep02-skywars/out/ep02-skywars-1080p.mp4`](ep02-skywars/out/ep02-skywars-1080p.mp4) | （制作中） |

EP02 的史实核查表在 [`ep02-skywars/facts.md`](ep02-skywars/facts.md)，制作进度和断点续做的步骤在 [`ep02-skywars/PROGRESS.md`](ep02-skywars/PROGRESS.md)。
EP02 的旁白沿用 EP01 设计出来的那个声音：制作环境下载不了 HuggingFace 上的 Qwen3-TTS，改用 GitHub 上能下载的 ZipVoice（sherpa-onnx）做零样本合成，
以 EP01 的 `narrator_ref.wav`（复制到了 `ep02-skywars/assets/voice/`）为参考音色（`script.json` 里 `voice.engine = "zipvoice"`）；长片改用可断点续做的分段渲染 `tools/render_parts.sh`。
EP02 之后单独放进新仓库 `z3363225414/mc-minigame-origins-ep02-skywars`（不和 EP01 混在一起），新仓库的首页说明见 [`README-ep02-standalone.md`](README-ep02-standalone.md)；这里的分支只是临时备份。

EP01 相关文件：

- 成片 1080p30（2.39:1 宽银幕构图），H.264 + AAC，约 57 MB
- [`facts.md`](ep01-bedwars/facts.md)：史实核查表，每个日期、人名、服务器都附出处和置信度，还列了查不实、因此没写进片子的说法
- [`script.json`](ep01-bedwars/script.json)：分镜和旁白。`sub` 是字幕原文；`voice` 是旁白声音的设置（声音描述、参考音频、随机种子）
- `assets/voice/narrator_ref.wav`：按文字描述“设计”出来的旁白参考声音（不是真人录音），整片都用这一个音色
- [`publish.md`](ep01-bedwars/publish.md)：B 站标题、简介、标签、章节时间点
- `out/cover.png`（16:9）和 `out/cover-4x3.png`（4:3）是封面，`out/subtitles.srt` 是 CC 字幕
- [`index.html`](ep01-bedwars/index.html)：可以直接在浏览器里带声音播放的动画本体（见下文“预览”）

## 怎么做出来的

```
facts.md ──> script.json ──tts.py──> 每句配音 + timeline.json（每句真实时长）
                                          │
          src/scenes.js（3D 场景和镜头都锚定在旁白句子和关键词上）
                                          │
          render.mjs cues ──> cues.json ──audio.py──> 配乐 + 音效 + 旁白混音
                                          │
          render.mjs frames ──> 8172 帧 JPEG ──ffmpeg──> MP4
```

1. **先核实史实，再写稿。** 每条史实至少两处来源交叉印证；只有社区考证的说法（比如“起床战争”这个中文名来自 Yourcraft），在旁白里明确说“据玩家考证”。用户提供的参考视频先转写成文字、逐帧核对，采用的内容在旁白里交代来源但不点名（“有位 UP 主联系上了当年的服主……按节目里的说法”），没采用的说法在 `facts.md` 里写明理由。
2. **配音**用离线的 [Qwen3-TTS](https://huggingface.co/Qwen)（Apache-2.0）。先用 VoiceDesign 模型按一段文字描述生成旁白的声音（“专业播音员，标准普通话，字正腔圆，沉稳庄重，像纪录片解说”，见 `script.json` 的 `voice.design`），存成 `assets/voice/narrator_ref.wav`；再用 Base 模型以它为固定音色逐句合成，整片一个声音。全程没有克隆任何真人的声音。送进 TTS 的文字由字幕原文整理而来：去掉引号和破折号，去掉“2016年，”这类时间词后面的逗号（否则“年”会被单独拖出来）。合成完用 SenseVoice 语音识别回听，逐句算字错率，读得不对的句子换一个 `take`（随机种子）重新合成。早期版本用的 Kokoro 也还保留在 `tools/tts.py` 里（`voice.engine = "kokoro"`）。
3. **时间轴由配音决定。** 每句的起止时间写进 `timeline.json`，镜头和动画都按“某句话里的某个词”触发，比如 `wordTime('L11', '方块')`。改了配音时长，画面会自动跟着对齐。
4. **画面是实时渲染的 3D 方块世界**，全部由代码生成，整体按电影纪录片的路子做：
   - 2.39:1 宽银幕，上下黑边里放字幕和小字；画面只光栅化中间那一条，软件渲染能省下约四分之一的时间；
   - 方块纹理是程序生成的 16×16 像素图；体素网格只生成露在外面的面，并按顶点计算环境光遮蔽（AO）；
   - 光照按电影的思路布：开场是晴天正午的一局起床战争，后面有深夜的灯笼、黄昏逆光、月夜、金色下午，主光之外再补一盏不投影的补光；浮岛下面是几层缓慢漂移的云海，空气里有被灯照亮的浮尘；方形的月亮；
   - 人物是照着原版“史蒂夫 / 亚历克斯”的配色和五官布局自己画的 64×64 皮肤（还有几种换了衣服的变体），起床战争里的玩家穿队伍颜色的皮革护甲；村民是长脑袋、大鼻子、抱臂的原版样式；
   - 调色：略降饱和、提反差，暗部偏青、亮部偏暖，高光溢出（柔光），淡淡的胶片颗粒和暗角；
   - 字卡用思源宋体，从模糊、字距松散慢慢收拢到清晰；日期栏、引文卡、指向标注、时间线都是同一套样式。

   `renderAt(t)` 是纯函数：随机数都用固定种子，同一个 t 永远画出同一帧，所以可以多进程并行逐帧渲染。无头 Chromium 用 SwiftShader 软件渲染 WebGL，不需要显卡；在 4 核 CPU 上开两个进程大约每秒 0.8 帧，4 分半的片子要渲染近三个小时。中途断了，用 `frames --from <秒>` 从断点接着渲染即可。只改了开头、后面的画面整体往后挪了整数帧时（比如 EP01 换开场时，把冷开场的 `tail` 调到让后面正好挪 64 帧），只重渲开头，后面的帧改个编号直接复用。
5. **声音全部由代码合成。** 配乐有两套，由 `script.json` 的 `music` 选：EP01 用的是轻快的 `cheer`——一条从头到尾不断的 110 BPM 节拍，Karplus-Strong 合成的尤克里里扫弦、圆润的贝斯、马林巴主旋律、钟琴、响指和沙锤；每个场景 cues 里的 `score` 提示点决定这一段用哪套编配（开场热闹、讲关服那段只留铺底和零星的拨弦、片尾全体奏一个 G 和弦收住），换段都落在小节线上。另一套 `cine` 是电影感配乐（钢琴、铺底、低频冲击），代码也还在。音效（拆床、放方块、脚步、灯笼熄灭……）的时间点从场景代码里导出。旁白响起时配乐自动压低：人声频段（250 Hz–4 kHz）压得最狠，鼓和贝斯少压一点，节奏不断；最后按 EBU R128 标准化到 -15 LUFS。
6. **检查。** 每轮都截关键时刻（`render.mjs stills`）和抽帧联系表（`render.mjs sheet`）看一遍，检查构图、遮挡、字幕断行和出现时机。

## 复现

依赖：Node 18+、Python 3.10+、ffmpeg、Playwright 和 Chromium（不需要显卡）。

```bash
pip install -r requirements.txt

# Qwen3-TTS 依赖 torch，建议单独一个环境，用 QWEN_PY 告诉 tools/tts.py 它在哪
python3 -m venv qwen-env && qwen-env/bin/pip install torch torchaudio qwen-tts soundfile
export QWEN_PY=$PWD/qwen-env/bin/python

# 模型（放在 ./models，或用 MODELS_DIR 指定）
mkdir -p models && cd models
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2  # 只用于回听校对，可不下
for f in *.tar.bz2; do tar xjf "$f"; done
huggingface-cli download Qwen/Qwen3-TTS-12Hz-1.7B-Base --local-dir Qwen3-TTS-12Hz-1.7B-Base
huggingface-cli download Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign --local-dir Qwen3-TTS-12Hz-1.7B-VoiceDesign  # 只在重新设计声音时需要
cd ..

# （可选）按 script.json 里的描述重新设计旁白声音，会覆盖 assets/voice/narrator_ref.wav
$QWEN_PY tools/design_voice.py ep01-bedwars

tools/build.sh ep01-bedwars     # 配音 → 音效点 → 混音 → 封面 → 逐帧渲染 → 编码
```

仓库里已带裁剪好的字体子集。改了字幕或字卡文字，要先用原字体重新裁剪，否则新出现的字会缺字形：

```bash
# Fusion Pixel：https://github.com/TakWolf/fusion-pixel-font/releases → fusion-pixel-font-12px-proportional-ttf-*.zip
# Noto Sans SC / Noto Serif SC：https://github.com/notofonts/noto-cjk → Sans/SubsetOTF/SC、Serif/SubsetOTF/SC
python tools/subset_font.py ep01-bedwars \
    --pixel /path/to/fusion-pixel-12px-proportional-zh_hans.ttf \
    --noto  /path/to/dir-with-NotoSansSC-otf \
    --serif /path/to/dir-with-NotoSerifSC-otf
```

分步运行：

```bash
python tools/tts.py ep01-bedwars                     # 配音、回听校对、时间轴、SRT
node tools/render.mjs ep01-bedwars stills 3.5,20.1   # 截指定时刻
node tools/render.mjs ep01-bedwars sheet 36          # 联系表
node tools/render.mjs ep01-bedwars cues              # 导出音效点
python tools/audio.py ep01-bedwars                   # 配乐、音效、混音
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
- 配音模型 Qwen3-TTS（Qwen3-TTS-12Hz-1.7B-VoiceDesign 按文字描述设计声音，-Base 逐句合成；未克隆任何真人声音）与 Kokoro-82M 均为 Apache-2.0 许可，模型文件不随仓库分发。
- 人物是照着原版“史蒂夫 / 亚历克斯”配色和五官布局自己画的像素皮肤，村民同理；不含任何游戏原始素材文件。

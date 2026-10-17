# 我的世界小游戏起源 EP02：空岛战争的起源

《我的世界小游戏起源》第二期：空岛战争（SkyWars）是从哪来的，为什么叫“空岛”。
和第一期《起床战争的由来》一样，这是一部用代码做的 3D 纪录短片：画面是 Three.js 现搭的方块世界（不用游戏截图，也不用素材库），旁白、配乐、音效也都由代码生成。
第一期在 `z3363225414/xiaotian` 仓库里；这一期沿用它的整套工具和旁白声音，单独放在这个仓库。

| 成片 | 时长 | 规格 |
|------|------|------|
| [`ep02-skywars/out/ep02-skywars-1080p.mp4`](ep02-skywars/out/ep02-skywars-1080p.mp4) | 3:24 | 1080p30，2.39:1 宽银幕构图，H.264 + AAC |

> 成片正在分段渲染，渲完的段在 `ep02-skywars/out/parts/`。制作进度和断点续做的步骤见 [`ep02-skywars/PROGRESS.md`](ep02-skywars/PROGRESS.md)。

## 这一期讲了什么

2011 年 Noobcrew 的生存地图 Skyblock（空岛生存）→ 2012 年一张同名的 Sky Wars 地图（按作者自己的说法，更像起床战争）→
2013 年 3 月 SwipeShot 的 Skyblock Warriors：四座空岛、四支队伍、一个赢家 → 同年 7 月开源插件 SkyWars 让它自动运行，SkyWars 正是 Skyblock Warriors 的缩写 →
2015 年 Hypixel 上线空岛战争和超级模式 → 2017 年随中国版来到国内，“空岛战争”这个名字正好和“空岛生存”凑成一对。

每条史实的出处和置信度见 [`facts.md`](ep02-skywars/facts.md)；查不实、因此没写进片子的说法也列在里面。

## 文件

| 路径 | 内容 |
|------|------|
| [`ep02-skywars/facts.md`](ep02-skywars/facts.md) | 史实核查表：18 条时间线，每条附出处和置信度 |
| [`ep02-skywars/script.json`](ep02-skywars/script.json) | 分镜和旁白：9 个场景、39 句。`sub` 是字幕原文，`voice` 是配音设置 |
| `ep02-skywars/src/` | 3D 场景代码。`scenes.js` 是这一期的分镜，其余模块与第一期同源 |
| `ep02-skywars/assets/voice/narrator_ref.wav` | 旁白参考音色：第一期按文字描述“设计”出来的播音员声音（不是真人录音） |
| `ep02-skywars/data/tts/*.flac` | 挑好的每一句旁白；`data/narration.flac` 是整条旁白 |
| `ep02-skywars/data/timeline.json` | 时间轴：每句的真实时长决定画面节奏 |
| `ep02-skywars/data/cues.json` | 音效和配乐提示点，从场景代码导出 |
| `ep02-skywars/assets/audio/mix.m4a` | 配乐 + 音效 + 旁白的混音（-15 LUFS） |
| `ep02-skywars/out/` | 封面（`cover.png` 16:9、`cover-4x3.png` 4:3）、CC 字幕 `subtitles.srt`、联系表、分段渲染 `parts/`、成片 |
| [`ep02-skywars/publish.md`](ep02-skywars/publish.md) | B 站标题、简介、出处、章节时间点、标签 |
| [`ep02-skywars/PROGRESS.md`](ep02-skywars/PROGRESS.md) | 制作进度、断点续做的步骤、环境准备 |
| `tools/` | 制作工具：配音 `tts.py`、混音 `audio.py`、渲染 `render.mjs`、分段渲染 `render_parts.sh`、字体裁剪 `subset_font.py` 等 |

## 怎么做出来的

```
facts.md ──> script.json ──tts.py──> 每句配音 + timeline.json（每句真实时长）
                                          │
          src/scenes.js（3D 场景和镜头都锚定在旁白句子和关键词上）
                                          │
          render.mjs cues ──> cues.json ──audio.py──> 配乐 + 音效 + 旁白混音
                                          │
          render_parts.sh：每 20 秒一段，逐帧渲染 → 编码 → 提交，最后拼接成片
```

1. **先查证，再写稿。** 每条史实尽量找两处来源交叉印证；只有单一来源或当事人自述的说法，旁白里交代出处（“按作者自己的说法”“据说”“据当时的游戏媒体介绍”）。
   SkyWars 插件的来历直接查了它的开源仓库：首次提交的日期，以及 README 里那句 “Plugin for automating the Skyblock Warriors map!”。
2. **配音。** 沿用第一期设计出来的旁白声音：以 `narrator_ref.wav` 为参考，用 [ZipVoice](https://github.com/k2-fsa/ZipVoice)（经 sherpa-onnx 运行）零样本合成，整片一个音色。
   ZipVoice 每次念得都不一样，所以每句念 4 遍，用 SenseVoice 语音识别回听、算字错率，留最准的一遍。英文专名用 `voice.replace` 换成好念的写法（Hypixel 念作“嗨皮克斯”，和第一期一致）。
   挑好的每句存成 FLAC 提交进仓库，以后只改一句时，其余句子原样复用。
3. **时间轴由配音决定。** 每句的起止时间写进 `timeline.json`，镜头和动画按“某句话里的某个词”触发（比如 `wordTime('C01', '碎')` 就是笼子碎开的那一下），改了配音，画面自动对齐。
4. **画面是代码实时渲染的 3D 方块世界**：2.39:1 宽银幕、电影感布光、云海浮尘、调色 + 胶片颗粒 + 暗角、思源宋体字卡。
   这一期新做了玻璃笼、能开盖的箱子、可穿脱的铁甲、L 形的空岛，和八座岛环绕中岛的空岛战争地图。
   `renderAt(t)` 是纯函数，同一个 t 永远画出同一帧，可以多进程并行、断点续渲；无头 Chromium 用 SwiftShader 软件渲染，不需要显卡，4 核 CPU 开 3 个进程大约每秒 1.5 帧。
5. **声音全部由代码合成**：轻快的 `cheer` 配乐（尤克里里、贝斯、马林巴、钟琴）和音效（笼子碎、开箱、放方块、击打、坠落……）。旁白响起时配乐自动压低，最后按 EBU R128 标准化到 -15 LUFS。
6. **检查。** 每轮都截关键时刻（`render.mjs stills`）和抽帧联系表（`render.mjs sheet`），看构图、遮挡、字幕断行和出现时机。

## 复现 / 接着做

依赖：Node 18+、Python 3.10+、ffmpeg、Playwright 和 Chromium（不需要显卡）。

```bash
# 只重新渲染画面、出成片：配音和混音都在仓库里，不需要模型
COMMIT=1 WORKERS=3 tools/render_parts.sh ep02-skywars

# 改了旁白、要重新配音时：先按 PROGRESS.md“环境”一节下载模型
pip install -r requirements.txt
python3 tools/tts.py ep02-skywars          # 只合成缓存里没有的句子
node tools/render.mjs ep02-skywars cues
python3 tools/audio.py ep02-skywars
```

截图、联系表、封面等命令见 `tools/render.mjs` 开头的说明。
在浏览器里预览：`cd ep02-skywars && python3 -m http.server 8000`，打开 http://localhost:8000/ 点“播放”（浏览器不允许 `file://` 加载字体和模块）。

## 版权

- 画面、配乐、音效均为原创代码生成；Minecraft、Hypixel 等名称仅作历史叙述引用，本项目与 Mojang、Microsoft、Hypixel、网易均无关联。
- [Three.js](https://threejs.org/)：MIT 许可，见 `ep02-skywars/vendor/three/LICENSE`。
- 字体均为 SIL Open Font License 1.1（Fusion Pixel Font、Noto Sans SC、Noto Serif SC 的裁剪子集），许可证在 `ep02-skywars/assets/fonts/`。
- 旁白参考声音是第一期用 Qwen3-TTS VoiceDesign 按文字描述设计出来的，未克隆任何真人的声音。
  ZipVoice 的代码是 Apache-2.0 许可；它的预训练模型权重，上游仓库没有单独写明许可，商用前请自行确认。模型文件不随仓库分发。
- 人物是照着原版“史蒂夫 / 亚历克斯”的配色和五官布局自己画的像素皮肤，不含任何游戏原始素材文件。

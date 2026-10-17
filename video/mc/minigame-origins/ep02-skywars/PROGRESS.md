# EP02 空岛战争 · 制作进度（断点续做用）

> 这份文件记录做到哪一步、下一步做什么。额度用完或中途停下时，下次打开会话先读这里，
> 从“下一步”接着做，不用从头开始。下文的命令都在仓库根目录运行
> （独立仓库的根目录；在 xiaotian 仓库里则是系列目录 `video/mc/minigame-origins/`）。

**仓库**：按用户要求（不要放进已有内容的仓库），这一期的正式仓库是独立的 `z3363225414/mc-minigame-origins-ep02-skywars`（`main` 分支）。
会话里的 GitHub 集成没有新建仓库的权限（403），要由用户先在 GitHub 上建好这个空仓库、给 Claude GitHub App 授权，才能推送。
在那之前，同样的内容临时备份在 EP01 所在的 `z3363225414/xiaotian` 仓库的 `claude/dazzling-newton-vr4g4r` 分支
（系列目录 `video/mc/minigame-origins/`，不在 main 上）。从那里导出独立仓库（`README-ep02-standalone.md` 就是独立仓库的首页说明）：

```bash
# 在 xiaotian 仓库根目录运行；新仓库建好、add_repo 授权之后再 push
S=video/mc/minigame-origins; NEW=../mc-minigame-origins-ep02-skywars
mkdir -p $NEW && git archive HEAD $S/.gitignore $S/requirements.txt $S/tools $S/ep02-skywars $S/README-ep02-standalone.md \
  | tar -x --strip-components=3 -C $NEW
cd $NEW && mv README-ep02-standalone.md README.md && git init -b main && git add -A && git commit -m "EP02 空岛战争"
git remote add origin <新仓库地址> && git push -u origin main
```

旁白参考音是 EP01 设计出来的声音，复制到了 `ep02-skywars/assets/voice/`（缓存的每句配音也改成了对应的新文件名，不用重新配音）。

## 目标

按 EP01《起床战争的由来》的同一套流程，做 EP02《我的世界小游戏起源：空岛战争的起源》：
史实核查 → 分镜旁白 → 配音定时间轴 → 代码渲染 3D 画面 → 代码合成配乐音效 → 逐帧渲染 → 编码成片。

## EP01 是怎么做出来的（流程解读）

1. **先查证，再写稿**：`facts.md` 里每个日期、人名、服务器都附出处和置信度，至少两处来源交叉印证；
   只有单一来源的说法，旁白里用“据玩家考证”“按节目里的说法”“据说”交代出处；查不实的写进“没采用的说法”。
2. **写分镜和旁白**：`script.json` 按场景（cold 冷开场、title 片名、按年份排的章节、ending 结尾）分好，
   每句 `sub` 是字幕原文；`voice` 写旁白声音的设置。
3. **配音决定时间轴**：`tools/tts.py` 逐句合成（Qwen3-TTS，用 VoiceDesign 按文字描述“设计”的播音员声音，
   不克隆真人），SenseVoice 回听算字错率，读错的换 `take` 重录；每句真实时长写进 `data/timeline.json`。
4. **画面是代码**：`src/scenes.js` 里每个场景写 `frame(t)`（Three.js 3D 方块世界 + 镜头）、
   `overlay(g, t)`（2D 字卡、标注、字幕）和 `cues()`（音效 / 配乐提示点）；
   所有动作都锚定在“某句旁白里的某个词”上（`wordTime('C01', '拆床')`），改了配音画面自动对齐。
   风格：2.39:1 宽银幕、电影感布光、云海浮尘、调色 + 胶片颗粒 + 暗角、思源宋体字卡。
5. **声音是代码**：`tools/audio.py` 合成配乐（`cheer` 轻快：尤克里里、贝斯、马林巴、钟琴）和音效，
   旁白响起时配乐自动压低，EBU R128 标准化到 -15 LUFS。
6. **逐帧渲染**：`tools/render.mjs` 用无头 Chromium + SwiftShader（不需要显卡）调用纯函数 `renderAt(t)`，
   可多进程、可断点续渲；ffmpeg 编码成 1080p30 MP4；抽帧拼联系表检查。
7. **发布物料**：封面 16:9 / 4:3、SRT 字幕、`publish.md`（标题、简介、章节、标签、出处）。
   后续修订里去掉了画面上的“示意画面”字样（用户要求），EP02 不加这类标注。

## 本次环境的限制（2026-10-17）

- 出口网络策略拦截了 huggingface.co、维基、B 站、Hypixel 论坛等；WebFetch 同样打不开，
  史料只能靠多次 WebSearch 检索、交叉比对（EP01 也是这样做的）。
- Qwen3-TTS 的模型权重在 HuggingFace 上，下载不了。GitHub Releases 可以下载，
  所以改用 sherpa-onnx 的模型：ZipVoice（零样本声音克隆，用 EP01 设计出来的 `narrator_ref.wav`
  做参考，保持同一个旁白音色），SenseVoice 回听校对。
  如果以后环境放开 huggingface.co，`tools/tts.py` 的 qwen 引擎原样可用，改 `script.json` 的 `voice` 即可切回。

## 进度

- [x] 读懂 EP01 的全部代码与流程（见上）
- [x] 史料检索 → `facts.md`（18 条时间线 + 没采用的说法；SkyWars 插件仓库的提交记录做了一手核对）
- [x] 分镜旁白 → `script.json`（9 个场景、39 句，约 1200 字；故事线见下）
- [x] 配音 → `data/tts/*.flac`（39 句，每句念 4 遍挑回听最准的）、`data/narration.flac`、`data/timeline.json`、`out/subtitles.srt`（全片 3:24）
- [x] 3D 场景 → `src/scenes.js`（其余模块从 EP01 复制；新增箱子、玻璃笼、可穿脱的铁甲；按最终时间轴逐场景截图检查过）
- [x] 音效点、混音 → `data/cues.json`（144 个）、`assets/audio/mix.m4a`（-14.9 LUFS）
- [x] 封面 → `out/cover.png`、`out/cover-4x3.png`；联系表 `out/contact-sheet.jpg`
- [x] 逐帧渲染 → 编码 → `out/ep02-skywars-1080p.mp4`（11 段 × 20 秒分段渲染后拼接；6118 帧，约 62 MB）
- [x] `publish.md`（标题、简介、出处、章节时间点、标签）
- [x] 成片检查：画面 203.93 秒、声音 203.93 秒；结尾配乐是渐弱的，按画面长度裁掉的 0.5 秒尾巴约 -59 dB（近乎无声）；
  均匀抽 24 帧拼联系表逐张看过，场景、字幕、字卡都对
- [ ] 推送到独立仓库 `z3363225414/mc-minigame-origins-ep02-skywars`（等用户在 GitHub 上建好空仓库）

## 故事线（script.json）

cold 冷开场（一局空岛战争：倒数、笼子碎、开箱、搭路、打下虚空）→ title 片名 →
skyblock（2011 Noobcrew 的 Skyblock，中文叫空岛生存）→ name（2012 年的 Sky Wars 只是同名，按作者说法更像起床战争）→
warriors（2013.03 SwipeShot 的 Skyblock Warriors：四座空岛四支队伍；上过 Reddit 首页；求人做插件）→
plugin（2013.07 开源插件 SkyWars：让 Skyblock Warriors 自动运行；SkyWars 就是缩写）→
hypixel（2015.06 上线、据说一个多星期做完；超级模式；每月约 190 万玩家）→
china（2017.07 Hypixel 中国版首批就有空岛战争；天空战争/岛屿战争/空岛战争；2020 停运）→ ending（不是某一个人；评论区提问）

## 下一步

片子已经做完。剩下的只有搬家：

1. 用户在 GitHub 上建好空仓库 `z3363225414/mc-minigame-origins-ep02-skywars`、给 Claude GitHub App 授权后：
   `add_repo`（access=push）→ 把独立仓库推到它的 `main` 分支（本地没有独立仓库，就按文件开头的导出步骤从 xiaotian 分支重建）。
2. 推完问用户要不要删掉 xiaotian 仓库里的临时备份分支 `claude/dazzling-newton-vr4g4r`。

以后要改片子（比如改一句旁白）：改 `script.json` → `python3 tools/tts.py ep02-skywars`（只重念改过的句子）→
`node tools/render.mjs ep02-skywars cues` → `python3 tools/audio.py ep02-skywars` → 删掉 `out/parts/` →
`COMMIT=1 WORKERS=3 tools/render_parts.sh ep02-skywars`（每段 20 秒，可断点续做，渲完自动拼接）。

## 环境（新会话要先装好）

```bash
pip install "sherpa-onnx>=1.12" numpy soundfile scipy fonttools brotli
mkdir -p models && cd models    # 不进仓库（.gitignore）
R=https://github.com/k2-fsa/sherpa-onnx/releases/download
curl -LO $R/tts-models/sherpa-onnx-zipvoice-distill-zh-en-emilia.tar.bz2
curl -LO $R/tts-models/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia.tar.bz2   # 只用它的 lexicon.txt
curl -LO $R/vocoder-models/vocos_24khz.onnx
curl -LO $R/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2
for f in *.tar.bz2; do tar xjf $f && rm $f; done
cd sherpa-onnx-zipvoice-distill-zh-en-emilia && ln -sf text_encoder.onnx encoder.onnx && ln -sf fm_decoder.onnx decoder.onnx \
  && cp ../sherpa-onnx-zipvoice-distill-int8-zh-en-emilia/lexicon.txt .
```

渲染需要 playwright 和 Chromium（云端容器里已经预装；本机没有就 `npm i -g playwright && npx playwright install chromium`）。

字体原文件（重新裁剪字体时才需要）：Noto Sans/Serif SC 从 `raw.githubusercontent.com/notofonts/noto-cjk/main/{Sans,Serif}/SubsetOTF/SC/` 下载，
Fusion Pixel 从 `github.com/TakWolf/fusion-pixel-font/releases`（用的 2026.09.25 版 12px proportional）。

#!/usr/bin/env bash
# 一键出片：旁白 → 时间轴 → 音效点 → 混音 → 逐帧渲染 → 编码
#   FONT_TTF=/path/to/fusion-pixel-12px-proportional-zh_hans.ttf tools/build.sh ep01-bedwars
set -euo pipefail
EP=${1:?usage: tools/build.sh <episode-dir>}
cd "$(dirname "$0")/.."
PY=${PYTHON:-python3}
$PY tools/tts.py "$EP"
if [ -n "${FONT_TTF:-}" ]; then $PY tools/subset_font.py "$EP" "$FONT_TTF"; fi
node tools/render.mjs "$EP" cues
$PY tools/audio.py "$EP"
node tools/render.mjs "$EP" cover
rm -rf "$EP/out/frames"
node tools/render.mjs "$EP" frames --workers "${WORKERS:-4}"
ffmpeg -y -loglevel error -framerate 30 -i "$EP/out/frames/%06d.png" -i "$EP/assets/audio/mix.m4a" \
  -map 0:v -map 1:a -c:v libx264 -preset slow -crf 20 -tune animation -pix_fmt yuv420p \
  -c:a copy -movflags +faststart -shortest "$EP/out/video-1080p.mp4"
node tools/render.mjs "$EP" sheet 36
echo "done: $EP/out/video-1080p.mp4"

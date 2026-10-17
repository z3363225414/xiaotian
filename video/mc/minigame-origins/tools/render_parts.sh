#!/usr/bin/env bash
# 分段渲染（可断点续做）：每段 SEG 秒（默认 20 秒 = 600 帧）渲染完立刻编码成 out/parts/partNNN.mp4，
# 设了 COMMIT=1 时每段编码完就提交、推送到当前分支。中途断了（额度用完、容器被回收），
# 下次重新运行同一条命令，已经有的段会跳过，从缺的那段接着渲染；全部完成后拼接成片、混入音轨。
#   COMMIT=1 tools/render_parts.sh ep02-skywars
# GIT_TRAILERS 里的文字会附在每个提交说明的末尾（比如署名行）。
# 前提：data/timeline.json 和 assets/audio/mix.m4a 已经是最终版（改了配音或画面，要先删掉 out/parts 重来）。
set -euo pipefail
EP=${1:?usage: tools/render_parts.sh <episode-dir>}
cd "$(dirname "$0")/.."
SEG=${SEG:-20}
DUR=$(python3 -c "import json; print(json.load(open('$EP/data/timeline.json'))['duration'])")
N=$(python3 -c "import math; print(math.ceil($DUR / $SEG))")
mkdir -p "$EP/out/parts"
for ((i = 0; i < N; i++)); do
  part=$(printf "%s/out/parts/part%03d.mp4" "$EP" "$i")
  [ -f "$part" ] && continue
  from=$((i * SEG))
  to=$(python3 -c "print(min($DUR, ($i + 1) * $SEG))")
  rm -rf "$EP/out/frames"
  node tools/render.mjs "$EP" frames --workers "${WORKERS:-2}" --from "$from" --to "$to"
  # 画面每帧都有胶片颗粒；CRF 23 和 tools/build.sh 一致
  ffmpeg -y -loglevel error -framerate 30 -start_number $((from * 30)) -i "$EP/out/frames/%06d.jpg" \
    -c:v libx264 -preset slow -crf "${CRF:-23}" -tune animation -pix_fmt yuv420p "$part.tmp.mp4"
  mv "$part.tmp.mp4" "$part"
  rm -rf "$EP/out/frames"
  echo "part $((i + 1))/$N done: $part"
  if [ -n "${COMMIT:-}" ]; then
    git add "$part"
    git commit -q -m "$EP: rendered part $((i + 1))/$N (${from}s–${to}s)" -m "Partial render saved so an interrupted render can resume from the next part." ${GIT_TRAILERS:+-m "$GIT_TRAILERS"}
    for d in 2 4 8 16; do git push -q origin HEAD && break || sleep $d; done
  fi
done
# 拼接：各段编码参数相同，直接拷贝码流；再混入音轨
list="$EP/out/parts/list.txt"
: > "$list"
for ((i = 0; i < N; i++)); do printf "file 'part%03d.mp4'\n" "$i" >> "$list"; done
ffmpeg -y -loglevel error -f concat -safe 0 -i "$list" -i "$EP/assets/audio/mix.m4a" \
  -map 0:v -map 1:a -c:v copy -c:a copy -movflags +faststart -shortest "$EP/out/$EP-1080p.mp4"
rm -f "$list"
echo "done: $EP/out/$EP-1080p.mp4"

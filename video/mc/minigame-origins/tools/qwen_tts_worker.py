#!/usr/bin/env python3
"""Qwen3-TTS 合成子进程：由 tools/tts.py 调用（Qwen3-TTS 依赖 torch，和 sherpa-onnx 分开装）。

用法：$QWEN_PY tools/qwen_tts_worker.py jobs.json
jobs.json: {"model": 模型目录, "speaker": "Dylan", "instruct": "...", "language": "Chinese", "seed": 7,
            "jobs": [{"text": "...", "out": "xxx.wav"}, ...]}
模型：Qwen3-TTS-12Hz-1.7B-CustomVoice（Apache-2.0），https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice
"""
import json
import os
import sys
import time

import numpy as np
import soundfile as sf
import torch

torch.set_num_threads(int(os.environ.get('TTS_THREADS', '3')))
from qwen_tts import Qwen3TTSModel  # noqa: E402


def main():
    cfg = json.load(open(sys.argv[1], encoding='utf-8'))
    t0 = time.time()
    model = Qwen3TTSModel.from_pretrained(cfg['model'], device_map='cpu', dtype=torch.float32)
    print(f'qwen3-tts loaded in {time.time() - t0:.0f}s', flush=True)
    for i, job in enumerate(cfg['jobs']):
        # 每句固定随机种子：同一句话重跑结果一样，换一个 seed 就是“重录一遍”
        torch.manual_seed(cfg.get('seed', 7) + job.get('take', 0))
        t1 = time.time()
        wavs, sr = model.generate_custom_voice(text=job['text'], language=cfg.get('language', 'Chinese'),
                                               speaker=cfg['speaker'], instruct=cfg.get('instruct') or None)
        x = np.asarray(wavs[0], dtype=np.float32)
        sf.write(job['out'], x, sr)
        print(f"  [{i + 1}/{len(cfg['jobs'])}] {len(x) / sr:.1f}s audio, {time.time() - t1:.0f}s", flush=True)


if __name__ == '__main__':
    main()

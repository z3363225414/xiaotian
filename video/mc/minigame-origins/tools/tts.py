#!/usr/bin/env python3
"""逐句合成旁白，回听校对，生成时间轴。

用法：
  python tools/tts.py ep01-bedwars            # 合成 + 回听 + 写 timeline / narration.wav / .srt
  python tools/tts.py ep01-bedwars --force    # 忽略缓存重新合成

两种引擎（script.json 的 voice.engine）：
  qwen    Qwen3-TTS CustomVoice（Apache-2.0），自带音色 + 文字描述语气，最像真人说话。
          依赖 torch，单独装在 $QWEN_PY 指向的 Python 里，见 tools/qwen_tts_worker.py
  kokoro  Kokoro（sherpa-onnx，Apache-2.0），快，但语调平
依赖：pip install sherpa-onnx numpy soundfile
模型（放在 $MODELS_DIR，默认 ./models）：
  Qwen3-TTS-12Hz-1.7B-CustomVoice                         （TTS）
  kokoro-multi-lang-v1_0                                  （TTS）
  sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17      （仅用于回听校对）
下载地址见 README。
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
import sherpa_onnx
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.environ.get('MODELS_DIR', os.path.join(ROOT, 'models'))
SR = 48000
DEFAULT_GAP = 0.25

# Kokoro 的英文词典里没有、或在中文句子里容易吞音的专名，补上读音（音素集合见模型 tokens.txt）
CUSTOM_EN = """\
xisuma z ɪ s ˈ u m ə
hypixel h ˈ I p ɪ k s ᵊ l
gomme ɡ ˈ ɑ m ə
pvp p ˌ i v ˌ i p ˈ i
roblox ɹ ˈ O b l ɑ k s
bedwars b ˈ ɛ d w ˌ ɔ ɹ z
eggwars ˈ ɛ ɡ w ˌ ɔ ɹ z
cubecraft k j ˈ u b k ɹ ˌ æ f t
yourcraft j ˈ ʊ ɹ k ɹ ˌ æ f t
rel ɹ ˈ ɛ l
"""


def kokoro():
    d = os.path.join(MODELS, 'kokoro-multi-lang-v1_0')
    lex = os.path.join(d, 'lexicon-us-en-custom.txt')
    if not os.path.exists(lex):
        with open(lex, 'w', encoding='utf-8') as f:
            f.write(CUSTOM_EN)
            with open(os.path.join(d, 'lexicon-us-en.txt'), encoding='utf-8') as base:
                f.write(base.read())
    cfg = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
                model=f'{d}/model.onnx', voices=f'{d}/voices.bin', tokens=f'{d}/tokens.txt',
                data_dir=f'{d}/espeak-ng-data', dict_dir=f'{d}/dict',
                lexicon=f'{lex},{d}/lexicon-zh.txt'),
            num_threads=4),
        rule_fsts=f'{d}/date-zh.fst,{d}/phone-zh.fst,{d}/number-zh.fst',
        max_num_sentences=1)
    return sherpa_onnx.OfflineTts(cfg)


def qwen_text(line):
    """Qwen3-TTS 能直接念英文名和数字，就用字幕原文，只做两处处理：
    去掉引号和破折号（换成逗号），去掉“2016年，”这类时间词后面的逗号（不然“年”会被单独拖出来）。"""
    if 'say_qwen' in line:
        return line['say_qwen']
    s = line['sub'].replace('“', '').replace('”', '').replace('——', '，')
    s = re.sub(r'([0-9]+年(?:[0-9]+月)?)，', r'\1', s)
    s = re.sub(r'\s+', ' ', s).replace(' ，', '，')
    return s


def synth_qwen(todo, voice):
    """todo: [(line, say, path)]。一次起一个子进程把缺的句子全合成完（模型只加载一次）。"""
    py = os.environ.get('QWEN_PY', sys.executable)
    with tempfile.TemporaryDirectory() as tmp:
        jobs = [{'text': say, 'out': os.path.join(tmp, f"{line['id']}.wav"), 'take': line.get('take', 0)} for line, say, _ in todo]
        cfg = {'mode': voice.get('mode', 'custom'), 'model': os.path.join(MODELS, voice.get('model', 'Qwen3-TTS-12Hz-1.7B-CustomVoice')),
               'speaker': voice.get('speaker'), 'instruct': voice.get('instruct', ''), 'language': voice.get('language', 'Chinese'),
               'seed': voice.get('seed', 7), 'jobs': jobs}
        if cfg['mode'] == 'clone':
            # 参考音频随仓库提供（设计出来的声音，不是真人）
            cfg['ref_audio'] = os.path.join(ROOT, voice['ref_audio'])
            cfg['ref_text'] = open(os.path.join(ROOT, voice['ref_text']), encoding='utf-8').read().strip()
        jf = os.path.join(tmp, 'jobs.json')
        json.dump(cfg, open(jf, 'w', encoding='utf-8'), ensure_ascii=False)
        subprocess.run([py, os.path.join(ROOT, 'tools', 'qwen_tts_worker.py'), jf], check=True)
        for (line, say, path), job in zip(todo, jobs):
            x, sr = sf.read(job['out'], dtype='float32')
            x = trim(x, sr)
            if voice.get('tighten'):
                x = tighten(x, sr, **voice['tighten'])
            sf.write(path, resample(x, sr, SR), SR)


def synth_kokoro(todo, voice):
    tts = kokoro()
    for line, say, path in todo:
        a = tts.generate(say, sid=voice['speaker'], speed=voice.get('speed', 1.0))
        x = trim(np.array(a.samples, dtype=np.float32), a.sample_rate)
        if voice.get('tighten'):
            x = tighten(x, a.sample_rate, **voice['tighten'])
        sf.write(path, resample(x, a.sample_rate, SR), SR)


def sense_voice():
    d = os.path.join(MODELS, 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17')
    if not os.path.exists(d):
        return None
    return sherpa_onnx.OfflineRecognizer.from_sense_voice(
        model=f'{d}/model.int8.onnx', tokens=f'{d}/tokens.txt', language='auto', use_itn=True, num_threads=4)


def resample(x, sr_in, sr_out):
    if sr_in == sr_out:
        return x
    n = int(round(len(x) * sr_out / sr_in))
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


def trim(x, sr, thresh=0.012, pad=0.04):
    """去掉首尾静音，留一点余量，并做 10ms 淡入淡出。"""
    win = int(sr * 0.01)
    env = np.convolve(np.abs(x), np.ones(win) / win, mode='same')
    idx = np.where(env > thresh)[0]
    if len(idx) == 0:
        return x
    a = max(0, idx[0] - int(pad * sr))
    b = min(len(x), idx[-1] + int(pad * sr))
    y = x[a:b].copy()
    f = min(win, len(y) // 2)
    y[:f] *= np.linspace(0, 1, f)
    y[-f:] *= np.linspace(1, 0, f)
    return y


def tighten(x, sr, longest=0.22, keep=0.16, thresh=0.01):
    """句中超过 longest 秒的停顿收短到 keep 秒，像剪辑时剪掉多余的气口，读起来更连贯。"""
    win = int(sr * 0.01)
    quiet = np.convolve(np.abs(x), np.ones(win) / win, mode='same') < thresh
    out, i, n = [], 0, len(x)
    while i < n:
        j = i
        while j < n and quiet[j] == quiet[i]:
            j += 1
        seg = x[i:j]
        if quiet[i] and 0 < i and j < n and (j - i) / sr > longest:
            k = int(keep * sr)
            seg = np.concatenate([seg[:k // 2], seg[-(k - k // 2):]])
        out.append(seg)
        i = j
    return np.concatenate(out)


def norm(s):
    return re.sub(r'[^\w]|_', '', s.lower())


def cer(ref, hyp):
    r, h = norm(ref), norm(hyp)
    dp = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, dp[0] = dp[0], i
        for j in range(1, len(h) + 1):
            cur = dp[j]
            dp[j] = min(dp[j] + 1, dp[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
            prev = cur
    return dp[len(h)] / max(1, len(r))


def srt_time(t):
    ms = int(round(t * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'


def main():
    ep = sys.argv[1]
    force = '--force' in sys.argv
    epdir = os.path.join(ROOT, ep)
    script = json.load(open(os.path.join(epdir, 'script.json'), encoding='utf-8'))
    voice = script['voice']
    cache_dir = os.path.join(epdir, 'data', 'tts')
    os.makedirs(cache_dir, exist_ok=True)

    asr = sense_voice()
    clips, report = {}, []
    # 先找出缓存里没有的句子（同一句话 + 同一套声音设置 + 同一个 take 才算命中）
    todo, paths = [], {}
    for scene in script['scenes']:
        for line in scene['lines']:
            say = qwen_text(line) if voice.get('engine') == 'qwen' else line.get('say', line['sub'])
            key = hashlib.sha1(json.dumps([say, voice, line.get('take', 0)], ensure_ascii=False).encode()).hexdigest()[:12]
            path = os.path.join(cache_dir, f"{line['id']}-{key}.wav")
            paths[line['id']] = path
            if force or not os.path.exists(path):
                todo.append((line, say, path))
    if todo:
        print(f"synthesizing {len(todo)} lines with {voice.get('engine', 'kokoro')}")
        (synth_qwen if voice.get('engine') == 'qwen' else synth_kokoro)(todo, voice)
    for scene in script['scenes']:
        for line in scene['lines']:
            say = qwen_text(line) if voice.get('engine') == 'qwen' else line.get('say', line['sub'])
            x, _ = sf.read(paths[line['id']], dtype='float32')
            clips[line['id']] = x
            if asr is not None:
                s = asr.create_stream()
                s.accept_waveform(SR, x)
                asr.decode_stream(s)
                heard = re.sub(r'<\|[^|]*\|>', '', s.result.text)
                score = min(cer(line['sub'], heard), cer(say, heard))
                report.append((line['id'], score, heard))

    # 时间轴：每句真实时长 + 句间停顿 + 场景前后留白
    t, lines, scenes = 0.0, [], []
    for scene in script['scenes']:
        s0 = t
        t += scene.get('lead', 0.3)
        for line in scene['lines']:
            dur = len(clips[line['id']]) / SR
            lines.append({'id': line['id'], 'scene': scene['id'], 'start': round(t, 3),
                          'end': round(t + dur, 3), 'sub': line['sub']})
            t += dur + line.get('gap', DEFAULT_GAP)
        t += scene.get('tail', 0.3)
        scenes.append({'id': scene['id'], 'start': round(s0, 3), 'end': round(t, 3)})
    duration = round(t, 3)

    narration = np.zeros(int(duration * SR) + SR, dtype=np.float32)
    for ln in lines:
        x = clips[ln['id']]
        i = int(ln['start'] * SR)
        narration[i:i + len(x)] += x
    narration = narration[:int(duration * SR)]
    peak = np.abs(narration).max()
    narration *= 0.89 / peak  # 约 -1 dBFS

    data = os.path.join(epdir, 'data')
    sf.write(os.path.join(data, 'narration.wav'), narration, SR)
    tl = {'title': script['title'], 'duration': duration, 'fps': 30, 'scenes': scenes, 'lines': lines}
    json.dump(tl, open(os.path.join(data, 'timeline.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    with open(os.path.join(data, 'timeline.js'), 'w', encoding='utf-8') as f:
        f.write('window.TIMELINE = ' + json.dumps(tl, ensure_ascii=False) + ';\n')
    with open(os.path.join(epdir, 'out', 'subtitles.srt'), 'w', encoding='utf-8') as f:
        for i, ln in enumerate(lines, 1):
            f.write(f"{i}\n{srt_time(ln['start'])} --> {srt_time(ln['end'])}\n{ln['sub']}\n\n")

    print(f'duration {duration:.2f}s, {len(lines)} lines, {len(scenes)} scenes')
    for sc in scenes:
        print(f"  {sc['id']:9s} {sc['start']:7.2f} → {sc['end']:7.2f}  ({sc['end'] - sc['start']:.1f}s)")
    if report:
        print('\n回听校对（CER 越低越好，>0.25 需人工确认）:')
        for lid, score, heard in report:
            flag = '  <-- check' if score > 0.25 else ''
            print(f'  {lid} {score:.2f} {heard}{flag}')


if __name__ == '__main__':
    main()

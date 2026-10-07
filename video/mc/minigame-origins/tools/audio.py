#!/usr/bin/env python3
"""合成原创芯片风 BGM 与音效，并和旁白混成成片音轨。

用法：python tools/audio.py ep01-bedwars
输入：data/narration.wav、data/timeline.json、data/cues.json（render.mjs cues 导出）
输出：data/mix.wav、assets/audio/mix.m4a（EBU R128 响度标准化到 -15 LUFS，用于成片）、mix.mp3（网页预览）

所有声音都由代码合成（方波/三角波/噪声），不含任何采样素材。
"""
import json
import os
import subprocess
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

SR = 48000
BPM = 112
BEAT = 60 / BPM
BAR = 4 * BEAT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RNG = np.random.default_rng(7)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def tvec(n):
    return np.arange(n) / SR


def wave(kind, f, n, duty=0.5):
    ph = (f * tvec(n)) % 1.0
    if kind == 'square':
        return np.where(ph < duty, 1.0, -1.0)
    if kind == 'tri':
        return 4 * np.abs(ph - 0.5) - 1
    if kind == 'saw':
        return 2 * ph - 1
    return np.sin(2 * np.pi * ph)


def env(n, a=0.004, d=0.08, s=0.6, r=0.05):
    e = np.full(n, s)
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    na = min(na, n)
    e[:na] = np.linspace(0, 1, na, endpoint=False)
    nd = min(nd, n - na)
    e[na:na + nd] = np.linspace(1, s, nd, endpoint=False)
    nr = min(nr, n)
    e[n - nr:] *= np.linspace(1, 0, nr)
    return e


def lp(x, fc, order=2):
    return sosfilt(butter(order, fc, 'low', fs=SR, output='sos'), x)


def hp(x, fc, order=2):
    return sosfilt(butter(order, fc, 'high', fs=SR, output='sos'), x)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)


def noise(n):
    return RNG.uniform(-1, 1, n)


def add(buf, t0, x, gain=1.0, pan=0.0):
    i = int(round(t0 * SR))
    if i >= buf.shape[1] or i + len(x) <= 0:
        return
    j0 = max(0, -i)
    x = x[j0:]
    i = max(0, i)
    n = min(len(x), buf.shape[1] - i)
    l, r = np.sqrt(0.5 * (1 - pan)), np.sqrt(0.5 * (1 + pan))
    buf[0, i:i + n] += x[:n] * gain * l
    buf[1, i:i + n] += x[:n] * gain * r


# ---------------------------------------------------------------- 鼓
def kick():
    n = int(0.32 * SR)
    t = tvec(n)
    f = 48 + 130 * np.exp(-t * 32)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)


def snare():
    n = int(0.2 * SR)
    t = tvec(n)
    return 0.7 * bp(noise(n), 900, 6000) * np.exp(-t * 22) + 0.4 * np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30)


def hat():
    n = int(0.05 * SR)
    return hp(noise(n), 7000) * np.exp(-tvec(n) * 70)


def crash():
    n = int(1.4 * SR)
    return hp(noise(n), 4000) * np.exp(-tvec(n) * 3.2)


DRUM = {'kick': kick(), 'snare': snare(), 'hat': hat(), 'crash': crash()}

# ---------------------------------------------------------------- 和声
CH = {
    'Am': (45, [57, 60, 64]), 'F': (41, [53, 57, 60]), 'C': (48, [55, 60, 64]), 'G': (43, [55, 59, 62]),
    'Em': (40, [52, 55, 59]), 'Fmaj7': (41, [53, 57, 60, 64]), 'Em7': (40, [55, 59, 62]),
    'Dm7': (38, [57, 60, 65]), 'Cmaj7': (48, [55, 59, 64]),
}
PROG = {
    'main': ['Am', 'F', 'C', 'G'], 'calm': ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7'], 'title': ['Am', 'F', 'G', 'Am'],
    'epic': ['F', 'G', 'Em', 'Am'], 'china': ['Am', 'C', 'G', 'Am'],
}
PENTA = [69, 72, 74, 76, 79, 81]
STYLE = {
    'cold': ('main', 'full', 16), 'title': ('title', 'fill', 8), 'bed': ('calm', 'none', 8),
    'rush': ('main', 'light', 8), 'europe': ('calm', 'light', 8), 'germany': ('main', 'mid', 16),
    'eggwars': ('main', 'light', 8), 'yc': ('china', 'light', 8), 'hypixel': ('epic', 'full', 16),
    'china': ('calm', 'light', 8), 'peak': ('epic', 'full', 16), 'ending': ('calm', 'none', 8),
}
# 场景的 cues 里可以放 music_off / music_on：那段时间音乐静音（比如断线那一下）
MUSIC_CTRL = ('music_off', 'music_on')


def scene_at(tl, t):
    for s in tl['scenes']:
        if s['start'] <= t < s['end']:
            return s['id']
    return tl['scenes'][-1]['id']


def bgm(tl, n):
    buf = np.zeros((2, n))
    nbars = int(np.ceil(tl['duration'] / BAR)) + 1
    music_start = 0.0
    last_scene = None
    for k in range(nbars):
        tb = k * BAR
        if tb + BAR < music_start:
            continue
        sid = scene_at(tl, tb + 0.05)
        prog, drums, arp_div = STYLE[sid]
        chord = PROG[prog][k % 4]
        root, tones = CH[chord]
        new_scene = sid != last_scene
        last_scene = sid
        # 低音（三角波）
        steps = 8 if drums in ('full', 'mid') else 2
        for i in range(steps):
            t0 = tb + i * BAR / steps
            if t0 < music_start:
                continue
            m = root + (12 if (steps == 8 and i % 4 == 2) else 0)
            d = BAR / steps * 0.85
            x = wave('tri', hz(m), int(d * SR)) * env(int(d * SR), 0.003, 0.05, 0.7, 0.03)
            add(buf, t0, x, 0.32)
        # 琶音（窄方波）
        pool = PENTA if prog == 'china' else sorted(set(tones + [x + 12 for x in tones]))
        for i in range(arp_div):
            t0 = tb + i * BAR / arp_div
            if t0 < music_start:
                continue
            seq = [0, 1, 2, 3, 2, 1, 0, 2] if prog != 'china' else [0, 2, 3, 4, 3, 2, 1, 0]
            m = pool[seq[i % 8] % len(pool)] + (0 if prog == 'china' else 12)
            d = BAR / arp_div * 0.7
            x = wave('square', hz(m), int(d * SR), duty=0.125) * env(int(d * SR), 0.002, 0.04, 0.35, 0.02)
            add(buf, t0, lp(x, 5000, 1), 0.06, pan=(-0.35 if i % 2 else 0.35))
        # 铺底（滤波锯齿波和弦）
        d = BAR
        for m in tones:
            x = wave('saw', hz(m), int(d * SR)) + 0.6 * wave('saw', hz(m) * 1.004, int(d * SR))
            x = lp(x, 1400, 2) * env(int(d * SR), 0.25, 0.3, 0.8, 0.35)
            add(buf, tb, x, 0.035)
        # 鼓
        if new_scene and drums in ('full', 'fill', 'mid') and tb >= music_start:
            add(buf, tb, DRUM['crash'], 0.18)
        for b in range(4):
            tt = tb + b * BEAT
            if tt < music_start:
                continue
            if drums == 'full':
                if b in (0, 2):
                    add(buf, tt, DRUM['kick'], 0.55)
                if b == 2:
                    add(buf, tt + BEAT / 2, DRUM['kick'], 0.35)
                if b in (1, 3):
                    add(buf, tt, DRUM['snare'], 0.28)
                for h in (0, 0.5):
                    add(buf, tt + h * BEAT, DRUM['hat'], 0.10 if h else 0.06, pan=0.2)
            elif drums == 'mid':
                if b in (0, 2):
                    add(buf, tt, DRUM['kick'], 0.45)
                if b in (1, 3):
                    add(buf, tt, DRUM['snare'], 0.16)
                add(buf, tt + BEAT / 2, DRUM['hat'], 0.08, pan=0.2)
            elif drums == 'light':
                if b == 0:
                    add(buf, tt, DRUM['kick'], 0.35)
                add(buf, tt + BEAT / 2, DRUM['hat'], 0.06, pan=0.2)
            elif drums == 'fill':
                add(buf, tt, DRUM['kick'], 0.45)
                add(buf, tt + BEAT / 2, DRUM['hat'], 0.08)
    # 片尾：最后一个和弦拉长收住
    tend = tl['duration'] - 2.4
    for m in [45, 57, 60, 64, 69]:
        d = 2.4
        x = (wave('square', hz(m), int(d * SR), 0.25) * 0.4 + wave('tri', hz(m), int(d * SR))) * env(int(d * SR), 0.01, 0.4, 0.5, 1.5)
        add(buf, tend, lp(x, 3000), 0.05)
    return buf


# ---------------------------------------------------------------- 音效
def sweep(f0, f1, dur, kind='sine', curve='exp'):
    n = int(dur * SR)
    t = tvec(n) / dur
    f = f0 * (f1 / f0) ** t if curve == 'exp' else f0 + (f1 - f0) * t
    ph = np.cumsum(f) / SR
    if kind == 'square':
        return np.where(ph % 1 < 0.5, 1.0, -1.0)
    return np.sin(2 * np.pi * ph)


def sfx(name):
    if name == 'scratch':
        # 唱片急停：音高来回抖 + 噪声
        n = int(0.4 * SR)
        t = tvec(n)
        f = 330 + 240 * np.sin(2 * np.pi * 3.4 * t) * np.exp(-t * 2.5)
        x = 0.45 * np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) + 0.6 * bp(noise(n), 700, 4200)
        return x * np.exp(-t * 5.5) * 0.7
    if name == 'hit':
        n = int(0.12 * SR)
        return 0.6 * bp(noise(n), 1500, 6000) * np.exp(-tvec(n) * 45) + 0.6 * np.sin(2 * np.pi * 140 * tvec(n)) * np.exp(-tvec(n) * 30)
    if name == 'break':
        n = int(0.6 * SR)
        x = lp(noise(n), 3500) * np.exp(-tvec(n) * 7)
        grains = np.zeros(n)
        for k in range(14):
            i = int(RNG.uniform(0, 0.35) * SR)
            g = bp(noise(int(0.03 * SR)), 800, 4000) * np.exp(-tvec(int(0.03 * SR)) * 120)
            grains[i:i + len(g)] += g[:n - i]
        thump = sweep(180, 50, 0.4) * np.exp(-tvec(int(0.4 * SR)) * 8)
        out = 0.7 * x + 0.6 * grains
        out[:len(thump)] += 0.9 * thump
        return out
    if name in ('kill', 'boom'):
        dur = 1.2 if name == 'boom' else 0.7
        n = int(dur * SR)
        sub = sweep(90, 35, dur) * np.exp(-tvec(n) * (3 if name == 'boom' else 5))
        nz = lp(noise(n), 1200) * np.exp(-tvec(n) * 6)
        return 0.9 * sub + 0.45 * nz
    if name == 'pop':
        return sweep(520, 980, 0.09) * env(int(0.09 * SR), 0.002, 0.03, 0.5, 0.04) * 0.6
    if name == 'stamp':
        n = int(0.25 * SR)
        return 0.9 * sweep(160, 55, 0.25) * np.exp(-tvec(n) * 14) + 0.5 * lp(noise(n), 2500) * np.exp(-tvec(n) * 40)
    if name in ('click', 'tick'):
        d = 0.03 if name == 'click' else 0.015
        n = int(d * SR)
        return wave('square', 1300 if name == 'click' else 2200, n, 0.5) * np.exp(-tvec(n) * 140) * (0.35 if name == 'click' else 0.2)
    if name == 'ding':
        n = int(1.0 * SR)
        t = tvec(n)
        return (np.sin(2 * np.pi * 1046.5 * t) + 0.5 * np.sin(2 * np.pi * 1568 * t) + 0.25 * np.sin(2 * np.pi * 2093 * t)) * np.exp(-t * 4.5) * 0.35
    if name == 'whoosh':
        n = int(0.55 * SR)
        x = noise(n)
        out = np.zeros(n)
        for k in range(8):
            a, b = k * n // 8, (k + 1) * n // 8
            f = 400 + 3000 * (k / 7)
            out[a:b] = bp(x, f * 0.7, min(f * 1.4, 20000))[a:b]
        return out * np.sin(np.pi * tvec(n) / 0.55) * 0.5
    if name == 'rise':
        n = int(0.7 * SR)
        return sweep(300, 1200, 0.7) * np.sin(np.pi * tvec(n) / 0.7) ** 2 * 0.3 + 0.1 * hp(noise(n), 6000) * tvec(n) / 0.7
    if name == 'place':
        n = int(0.08 * SR)
        return 0.6 * lp(noise(n), 1800) * np.exp(-tvec(n) * 50) + 0.5 * np.sin(2 * np.pi * 210 * tvec(n)) * np.exp(-tvec(n) * 45)
    if name == 'coin':
        a = wave('square', hz(83), int(0.06 * SR), 0.5)
        b = wave('square', hz(88), int(0.16 * SR), 0.5) * np.exp(-tvec(int(0.16 * SR)) * 14)
        return np.concatenate([a, b]) * 0.18
    if name == 'heart':
        n = int(0.18 * SR)
        beat = np.sin(2 * np.pi * 60 * tvec(n)) * np.exp(-tvec(n) * 18)
        out = np.zeros(int(0.5 * SR))
        out[:n] += beat
        i = int(0.22 * SR)
        out[i:i + n] += 0.7 * beat
        return out * 0.9
    if name == 'confetti':
        out = np.zeros(int(1.2 * SR))
        for k in range(10):
            i = int(RNG.uniform(0, 0.9) * SR)
            f = RNG.uniform(1500, 3500)
            p = np.sin(2 * np.pi * f * tvec(int(0.05 * SR))) * np.exp(-tvec(int(0.05 * SR)) * 80)
            out[i:i + len(p)] += p * 0.3
        return out
    if name == 'glitch':
        n = int(0.7 * SR)
        x = np.round(noise(n) * 4) / 4
        gate = np.repeat((RNG.uniform(0, 1, n // 1200 + 1) > 0.45).astype(float), 1200)[:n]
        return lp(x, 4000) * gate * 0.35
    if name == 'count':
        out = np.zeros(int(1.3 * SR))
        tt, k = 0.0, 0
        while tt < 1.2:
            p = wave('square', 1800 + 30 * k, int(0.012 * SR), 0.5) * 0.12
            i = int(tt * SR)
            out[i:i + len(p)] += p[:len(out) - i]
            tt += 0.09 * (1 - tt / 1.4) + 0.02
            k += 1
        return out
    if name == 'off':
        n = int(0.6 * SR)
        return sweep(500, 40, 0.6) * np.exp(-tvec(n) * 3) * 0.5
    raise ValueError(name)


def speech_env(x):
    """旁白包络：50ms RMS，快起慢落，用来压低 BGM。"""
    win = int(0.05 * SR)
    rms = np.sqrt(np.convolve(x * x, np.ones(win) / win, mode='same'))
    act = np.clip(rms / 0.05, 0, 1)
    out = np.zeros_like(act)
    a_up, a_dn = np.exp(-1 / (0.03 * SR)), np.exp(-1 / (0.45 * SR))
    v = 0.0
    # 逐块近似（每 10ms 一步，避免 Python 逐样本循环太慢）
    step = int(0.01 * SR)
    for i in range(0, len(act), step):
        target = act[i:i + step].max()
        k = a_up ** step if target > v else a_dn ** step
        v = target + (v - target) * k
        out[i:i + step] = v
    return out


def main():
    ep = sys.argv[1]
    epdir = os.path.join(ROOT, ep)
    tl = json.load(open(os.path.join(epdir, 'data', 'timeline.json'), encoding='utf-8'))
    cues = json.load(open(os.path.join(epdir, 'data', 'cues.json'), encoding='utf-8'))
    voice, sr = sf.read(os.path.join(epdir, 'data', 'narration.wav'), dtype='float64')
    assert sr == SR
    n = int((tl['duration'] + 0.5) * SR)
    voice = np.pad(voice, (0, max(0, n - len(voice))))[:n]

    music = bgm(tl, n)
    music *= 0.11 / (np.sqrt(np.mean(music ** 2)) + 1e-9)        # BGM 约 -19 dBFS RMS
    gain = np.ones(n)
    ons = sorted(c['t'] for c in cues if c['sfx'] == 'music_on')
    for t0 in sorted(c['t'] for c in cues if c['sfx'] == 'music_off'):
        t1 = next((x for x in ons if x > t0), tl['duration'])
        a, b = int(t0 * SR), int(t1 * SR)
        f = int(0.04 * SR)
        gain[a:b] = 0
        gain[max(0, a - f):a] = np.linspace(1, 0, a - max(0, a - f))
    music *= gain[None, :]
    duck = 1 - 0.62 * speech_env(voice)
    music *= duck[None, :]

    fx = np.zeros((2, n))
    cache = {}
    for c in cues:
        if c['sfx'] in MUSIC_CTRL:
            continue
        if c['sfx'] not in cache:
            cache[c['sfx']] = sfx(c['sfx'])
        add(fx, c['t'], cache[c['sfx']], 0.55, pan=float(RNG.uniform(-0.25, 0.25)))

    mix = music + fx + np.stack([voice, voice]) * 0.95
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)                       # 软限幅
    mix *= 0.95 / np.abs(mix).max()
    data = os.path.join(epdir, 'data')
    sf.write(os.path.join(data, 'mix.wav'), mix.T.astype(np.float32), SR, subtype='FLOAT')
    out = os.path.join(epdir, 'assets', 'audio', 'mix.m4a')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', os.path.join(data, 'mix.wav'),
                    '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11', '-ar', str(SR), '-c:a', 'aac', '-b:a', '192k', out], check=True)
    # 网页预览用 MP3（各浏览器都能解码）
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', out, '-c:a', 'libmp3lame', '-b:a', '160k', out[:-4] + '.mp3'], check=True)
    print(f'mix: {n / SR:.2f}s, {len(cues)} cues -> {out} (+ .mp3)')


if __name__ == '__main__':
    main()

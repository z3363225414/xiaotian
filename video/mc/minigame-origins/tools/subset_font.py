#!/usr/bin/env python3
"""把像素字体裁成只含本集用到的字（几 MB → 几十 KB）。

用法：python tools/subset_font.py ep01-bedwars path/to/fusion-pixel-12px-proportional-zh_hans.ttf
字体：Fusion Pixel Font（SIL OFL 1.1，https://github.com/TakWolf/fusion-pixel-font）
"""
import glob
import os
import sys

from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ep, src = sys.argv[1], sys.argv[2]
    epdir = os.path.join(ROOT, ep)
    chars = set(chr(c) for c in range(0x20, 0x7f))
    chars |= set('，。；：、！？“”‘’（）《》——…·×→←↑↓★☆✖✔')
    files = [os.path.join(epdir, 'script.json'), os.path.join(epdir, 'index.html')] + glob.glob(os.path.join(epdir, 'js', '*.js'))
    for f in files:
        with open(f, encoding='utf-8') as fh:
            chars |= set(fh.read())
    chars = {c for c in chars if c.isprintable()}
    out = os.path.join(epdir, 'assets', 'fonts', 'fusion-pixel-12px-zh_hans.woff2')
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    font = subset.load_font(src, opts)
    sub = subset.Subsetter(opts)
    sub.populate(text=''.join(sorted(chars)))
    sub.subset(font)
    subset.save_font(font, out, opts)
    print(f'{len(chars)} chars -> {out} ({os.path.getsize(out) // 1024} KB)')


if __name__ == '__main__':
    main()

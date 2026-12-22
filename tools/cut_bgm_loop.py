#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 hajimi.mp3 截成一段可循环的短 BGM（纯帧级切割，不依赖 ffmpeg）。
- 原文件备份到 tools/hajimi.full.mp3.bak（不放 resources 内，不会被打包）
- 按 MPEG1 Layer3 帧边界切，避免半帧爆音
- 可通过参数调整起点/时长：python tools/cut_bgm_loop.py [start_sec] [dur_sec]
"""
import os
import sys
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'resources', 'audio', 'hajimi.mp3')
BAK = os.path.join(ROOT, 'tools', 'hajimi.full.mp3.bak')

start_sec = float(sys.argv[1]) if len(sys.argv) > 1 else 55.0
dur_sec = float(sys.argv[2]) if len(sys.argv) > 2 else 20.0

# 已从原文件切过就不再重复切（防止二次截短）
if os.path.exists(BAK):
    print('已切过（备份存在），跳过。要重切请先删除：' + BAK)
    sys.exit(0)

data = open(SRC, 'rb').read()

# 解析所有 MPEG1 Layer3 帧的 (偏移, 帧长)
frames = []
i = 0
rates = [44100, 48000, 32000]
bits = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
while i < len(data) - 4:
    if data[i] == 0xFF and (data[i + 1] & 0xE0) == 0xE0:
        b1, b2 = data[i + 1], data[i + 2]
        ver = (b1 >> 3) & 3
        layer = (b1 >> 1) & 3
        br = (b2 >> 4) & 15
        sr = (b2 >> 2) & 3
        pad = (b2 >> 1) & 1
        if ver == 3 and layer == 1 and br not in (0, 15) and sr != 3:
            fs = int(144 * bits[br] * 1000 / rates[sr]) + pad
            if fs < 1:
                break
            frames.append((i, fs))
            i += fs
            continue
    i += 1

if not frames:
    print('未找到 MP3 帧， abort')
    sys.exit(1)

fsec = 44100 / 1152  # 每秒帧数
start = int(start_sec * fsec)
end = min(start + int(dur_sec * fsec), len(frames))
off_s = frames[start][0]
off_e = frames[end][0] if end < len(frames) else len(data)
clip = data[off_s:off_e]

# 备份原文件（放 resources 外，避免被 Cocos 打包）
shutil.copy2(SRC, BAK)
# 覆盖源文件
with open(SRC, 'wb') as f:
    f.write(clip)

print('原始: %.2f MB (%d 帧)' % (len(data) / 1024 / 1024, len(frames)))
print('截取: %.1fs ~ %.1fs' % (start / fsec, end / fsec))
print('结果: %.0f KB' % (len(clip) / 1024))
print('备份: ' + BAK)

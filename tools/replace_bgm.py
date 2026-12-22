#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
用指定 MP3 截取前 15 秒，替换游戏 BGM。
- 保持 assets/resources/audio/hajimi.mp3 的文件名与 uuid 不变，代码无需改
- 按 MPEG 帧边界切割，兼容 MPEG1/2/2.5 Layer3，自动跳过 ID3v2 头
- 当前 BGM 备份到 tools/hajimi.prev.mp3.bak（不进 resources，不会被打包）
"""
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(os.path.expanduser('~'), 'Downloads', 'ap1000_us0_pi409_s2580639376.mp3')
DST = os.path.join(ROOT, 'assets', 'resources', 'audio', 'hajimi.mp3')
BAK = os.path.join(ROOT, 'tools', 'hajimi.prev.mp3.bak')
DUR_SEC = 15.0

RATES = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]}
BRS = {
    3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
    2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
    0: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
}

data = open(SRC, 'rb').read()

# 跳过 ID3v2 头
i = 0
if len(data) >= 10 and data[:3] == b'ID3':
    i = 10 + ((data[6] << 21) | (data[7] << 14) | (data[8] << 7) | data[9])

# 扫描 MPEG Layer3 帧
frames = []
while i < len(data) - 4:
    if data[i] == 0xFF and (data[i + 1] & 0xE0) == 0xE0:
        ver = (data[i + 1] >> 3) & 3
        layer = (data[i + 1] >> 1) & 3
        if ver in RATES and layer == 1:
            br_idx = (data[i + 2] >> 4) & 15
            sr_idx = (data[i + 2] >> 2) & 3
            pad = (data[i + 2] >> 1) & 1
            if br_idx not in (0, 15) and sr_idx != 3:
                sr = RATES[ver][sr_idx]
                br = BRS[ver][br_idx] * 1000
                spf = 1152 if ver == 3 else 576
                flen = (144 if ver == 3 else 72) * br // sr + pad
                if flen > 4:
                    frames.append((i, flen, sr, spf))
                    i += flen
                    continue
    i += 1

if not frames:
    raise SystemExit('未找到 MPEG Layer3 帧，abort')

sr, spf = frames[0][2], frames[0][3]
need = min(int(round(DUR_SEC * sr / spf)), len(frames))
off_s = frames[0][0]
off_e = frames[need][0] if need < len(frames) else len(data)
clip = data[off_s:off_e]

if os.path.exists(DST):
    shutil.copy2(DST, BAK)
with open(DST, 'wb') as f:
    f.write(clip)

print('源: %.2f MB, 采样率 %d Hz' % (len(data) / 1024 / 1024, sr))
print('截取: %.2f 秒, %d 帧' % (need * spf / sr, need))
print('结果: %.0f KB -> %s' % (len(clip) / 1024, DST))
print('旧 BGM 备份: ' + BAK)

# -*- coding: utf-8 -*-
"""
批量生成吐槽语音（活泼卡通女声）。

读 assets/scripts/core/Taunts.ts 里的每条台词，用微软 Edge 在线语音合成
（zh-CN-XiaoyiNeural，语速 +12%、音调 +15Hz，比默认朗读俏皮）各生成一个 mp3，
落到 assets/resources/audio/taunt/<kind>_<序号>.mp3。

改了 Taunts.ts 的台词之后重跑一遍即可（会覆盖旧文件）。

依赖：pip install --user edge-tts
用法：py tools/gen_taunt_voice.py
"""

import asyncio
import os
import re

import edge_tts

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'scripts', 'core', 'Taunts.ts')
OUT = os.path.join(ROOT, 'assets', 'resources', 'audio', 'taunt')

VOICE = 'zh-CN-XiaoyiNeural'   # 卡通 / 活泼女声
RATE = '+12%'
PITCH = '+15Hz'


def parse_lines(text):
    """从 Taunts.ts 里解析出 { kind: [台词...] }，不执行 TS，直接正则抠字符串"""
    body = text[text.index('export const LINES'):]
    end = body.find('\n};')
    if end > 0:
        body = body[:end]
    out = {}
    for m in re.finditer(r'(\w+)\s*:\s*\[([^\]]*)\]', body):
        items = re.findall(r"'([^']*)'", m.group(2))
        if items:
            out[m.group(1)] = items
    return out


async def main():
    with open(SRC, encoding='utf-8') as f:
        lines = parse_lines(f.read())
    os.makedirs(OUT, exist_ok=True)

    made = 0
    failed = 0
    for kind, items in lines.items():
        for i, text in enumerate(items):
            path = os.path.join(OUT, '%s_%d.mp3' % (kind, i))
            try:
                await edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH).save(path)
                made += 1
                print('OK   %s_%d  %s' % (kind, i, text))
            except Exception as e:  # 网络抖动：跳过这一条，重跑会补
                failed += 1
                print('FAIL %s_%d  %s  -> %s' % (kind, i, text, e))
    print('\n生成 %d 个，失败 %d 个 -> %s' % (made, failed, OUT))


asyncio.run(main())

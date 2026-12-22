#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
撤销音乐/返回按钮的精灵改造，恢复成原来的矢量按钮版本：
- 音乐按钮：矢量软糖块 + 胖音符（drawMusicButton），不显示精灵
- 返回按钮：矢量奶油猫耳按钮 + "返回"文字（drawButton + label）
命中判定保留圆角几何（内联判定），精确且不影响外观。
幂等，可重复运行。
"""
import os, re, json, base64

ROOT = 'E:/project/cathome'
PATHS = [f'{ROOT}/build/{d}/assets/main/index.js' for d in ('wechatgame', 'wechatgame-001')]

# 音乐节点压缩：去掉 anchor + position
MUSIC_CREATE_RE = re.compile(
    r'(?P<v>\w+)\.addComponent\(o\)\.setAnchorPoint\(\.5,\.5\)\.setContentSize\(46,46\),'
    r'(?P=v)\.setPosition\(e\.MUSIC_X\+e\.MUSIC_R,-\(e\.MUSIC_Y\+e\.MUSIC_R\),0\),'
    r'this\.musicSprite=(?P=v)\.addComponent\(u\)'
)

# 旧圆角命中判定（精灵改造前）
OLD_HIT_HEAD = (
    'n.hit=function(t,i){var s=e.MUSIC_X+e.MUSIC_R,n=e.MUSIC_Y+e.MUSIC_R,'
    'o=t-s,h=i-n;if(function(a,c){var r=e.MUSIC_R,H=r*1.04,R=r*.82,'
    'q=c<0?(a<0?R*1.06:R*.93):(a<0?R*.96:R*1.04),'
    'x=a<0?-a:a,y=c<0?-c:c;if(x>H||y>H)return!1;'
    'var ex=x-(H-q),ey=y-(H-q);return ex<=0||ey<=0||ex*ex+ey*ey<=q*q}(o,h))return"bgm";'
)


def restore_music_create(m):
    v = m.group('v')
    return f'{v}.addComponent(o).setContentSize(46,46),this.musicSprite={v}.addComponent(u)'


def new_draw(draw_fn):
    """纯矢量绘制：隐藏精灵 + clear + drawMusicButton"""
    return (
        'n.drawMusicBtn=function(){'
        'var t=this.bgmOn;'
        'this.musicSprite&&this.musicSprite.node.active&&(this.musicSprite.node.active=!1);'
        'var i=this.musicGfx;'
        f'i&&(i.clear(),{draw_fn}(i,e.MUSIC_X+e.MUSIC_R,e.MUSIC_Y+e.MUSIC_R,e.MUSIC_R,t,this.t))'
        '}'
    )


def new_hit(old_hit):
    """把精灵判定头换成圆角判定头，保留 buttons 循环尾部"""
    m = re.search(r'for\(var h=null,a=1/0,o=0;o<this\.buttons\.length;o\+\+\).*?return h\}', old_hit, re.S)
    tail = m.group(0) if m else None
    if not tail:
        raise RuntimeError('hit tail not found')
    return OLD_HIT_HEAD + tail


def patch_js(path):
    s = open(path, encoding='utf-8').read()
    orig = s
    hits = []

    # 1) 音乐节点：去 anchor + position
    s, n = MUSIC_CREATE_RE.subn(restore_music_create, s, count=1)
    if n:
        hits.append(f'music-create x{n}')

    # 2) 删除 BackFace 节点创建段
    s, n = re.subn(
        r'var _bk=new \w+\("BackFace"\);.*?this\.loadBackFace\(\);',
        '', s, count=1,
    )
    if n:
        hits.append(f'back-node removed x{n}')

    # 3) 删除 loadBackFace 函数
    s, n = re.subn(
        r',n\.loadBackFace=function\(\)\{/\*__BACKSPRITE__\*/.*?(?=,n\.\w+=function)',
        '', s, count=1,
    )
    if n:
        hits.append(f'loadBackFace removed x{n}')

    # 4) drawMusicBtn：恢复纯矢量
    dm = re.search(r'n\.drawMusicBtn=function\(\)\{.*?(?=,n\.\w+=function)', s, re.S)
    if dm and 'musicFrames' in dm.group():
        seg = dm.group()
        fnm = re.search(r'i\.clear\(\),(\w+)\(', seg)
        draw_fn = fnm.group(1) if fnm else ('$' if 'wechatgame-001' in path else 'Z')
        s = s[:dm.start()] + new_draw(draw_fn) + s[dm.end():]
        hits.append(f'drawMusicBtn vector (fn={draw_fn})')

    # 5) hit：恢复圆角判定
    hm = re.search(r'n\.hit=function\(t,i\)\{.*?(?=,n\.\w+=function)', s, re.S)
    if hm and 'this.musicSprite' in hm.group():
        s = s[:hm.start()] + new_hit(hm.group()) + s[hm.end():]
        hits.append('hit rounded-rect')

    # 6) btn：删除 back 精灵分支
    s, n = re.subn(
        r'if\("back"===i&&this\.backFrame\)\{this\.buttons\.push\(\{id:i,x:s,y:e,w:\w+,h:\w+\}\);return\}',
        '', s, count=1,
    )
    if n:
        hits.append(f'btn-back removed x{n}')

    # 7) render：删除 back 精灵显示段
    s, n = re.subn(
        r'this\.backSprite&&\(this\.backFrame&&\("level"===this\.scene\|\|"adopt"===this\.scene\)\?'
        r'.*?this\.backSprite\.node\.active&&\(this\.backSprite\.node\.active=!1\)\),',
        '', s, count=1,
    )
    if n:
        hits.append(f'render-back removed x{n}')

    if s != orig:
        open(path, 'w', encoding='utf-8').write(s)
    return hits


def clean_bundle():
    """从 config.json 移除 back 资源，删注入的 png/json"""
    UUID_FULL = 'b3f1c7a5-8d24-4e6f-9a31-5c0e2d7b4816'
    hh = UUID_FULL.replace('-', '')
    CU = hh[:2] + base64.b64encode(bytes.fromhex(hh[2:])).decode()
    out = []
    for d in ('wechatgame', 'wechatgame-001'):
        base = f'{ROOT}/build/{d}/assets/resources'
        cfgp = f'{base}/config.json'
        cfg = json.load(open(cfgp, encoding='utf-8'))
        rm_idx = [i for i, u in enumerate(cfg['uuids'])
                  if u == CU or u == CU + '@6c48a' or u == CU + '@f9941']
        for i in rm_idx:
            cfg['paths'].pop(str(i), None)
        for i in sorted(rm_idx, reverse=True):
            cfg['uuids'].pop(i)
        with open(cfgp, 'w', encoding='utf-8') as f:
            json.dump(cfg, f, ensure_ascii=False, separators=(',', ':'))
        out.append(f'{d}: removed {len(rm_idx)} uuids')
        for fp in [
            f'{base}/native/{CU[:2]}/{UUID_FULL}.png',
            f'{base}/import/{CU[:2]}/{UUID_FULL}.json',
            f'{base}/import/{CU[:2]}/{UUID_FULL}@6c48a.json',
            f'{base}/import/{CU[:2]}/{UUID_FULL}@f9941.json',
        ]:
            if os.path.exists(fp):
                os.remove(fp)
    return out


for p in PATHS:
    if not os.path.exists(p):
        print('SKIP', p)
        continue
    r = patch_js(p)
    print(os.path.basename(os.path.dirname(os.path.dirname(p))), '->', r or 'NO CHANGE')

print('BUNDLE:', clean_bundle())

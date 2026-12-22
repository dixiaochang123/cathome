/**
 * 14 种猫贴图的批处理：归一化 → 抠图 → 方形裁切 → 缩放
 *
 * 用法：node tools/build_cats.mjs
 *
 * 输入：docs/cats_raw/<映射表里的文件>
 * 输出：
 *   assets/resources/cats/cat01.png ... cat14.png   256×256 归一化贴图（游戏用）
 *   docs/cats_cut/cat01.png ... cat14.png          抠图原始尺寸（质检用）
 *   docs/cats_cut/report.json                      每只猫的统计
 */

import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng, cutout } from './cutout.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const RAW = path.join(ROOT, 'docs', 'cats_raw');
const BASE = path.join(ROOT, 'docs', 'baseline');
const CUT = path.join(ROOT, 'docs', 'cats_cut');
const OUT = path.join(ROOT, 'assets', 'resources', 'cats');

// id → [来源目录, 文件名, 中文名]
const MAP = [
    [1, BASE, 'Japanese_kawaii_cartoon_style__2026-12-07T07-22-42.png', '橘猫'],
    [2, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-29-07.png', '黑猫'],
    [3, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-29-20.png', '白猫'],
    [4, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-29-29.png', '灰猫'],
    [5, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-29-41.png', '奶牛猫'],
    [6, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-29-55.png', '三花猫'],
    [7, BASE, 'Japanese_kawaii_cartoon_style__2026-12-07T07-22-54.png', '暹罗猫'],
    [8, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-30-07.png', '狸花猫'],
    [9, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-30-37.png', '橘白猫'],
    [10, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-30-50.png', '白脸猫'],
    [11, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-31-00.png', '棕猫'],
    [12, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-31-13.png', '蓝猫'],
    [13, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-31-25.png', '斑点猫'],
    [14, RAW, 'Japanese_kawaii_cartoon_style__2026-12-07T07-31-37.png', '红猫'],
];

const OUT_SIZE = 256;   // 游戏贴图边长
const FILL = 0.92;      // 头部包围盒占输出画布的比例

fs.mkdirSync(CUT, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

/**
 * 只保留最大的不透明连通域，其余（散点、碎屑、被切断的胡须残段）一律清掉。
 * 猫头是单一连通图形，所以这个约束是安全的；返回被清掉的连通域数量与像素数。
 */
function keepLargest(img, alphaMin = 24) {
    const { w, h, px } = img;
    const n = w * h;
    const label = new Int32Array(n);
    let best = 0, bestSize = 0, comps = 0, removedPx = 0;
    const stack = [];
    for (let s = 0; s < n; s++) {
        if (label[s] || px[s * 4 + 3] <= alphaMin) continue;
        comps++;
        const id = comps;
        let size = 0;
        label[s] = id; stack.push(s);
        while (stack.length) {
            const i = stack.pop();
            size++;
            const x = i % w, y = (i / w) | 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue;
                    const xx = x + dx, yy = y + dy;
                    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                    const j = yy * w + xx;
                    if (!label[j] && px[j * 4 + 3] > alphaMin) { label[j] = id; stack.push(j); }
                }
            }
        }
        if (size > bestSize) { bestSize = size; best = id; }
    }
    for (let i = 0; i < n; i++) {
        if (label[i] && label[i] !== best) { px[i * 4 + 3] = 0; removedPx++; }
    }
    return { comps, removed: comps - 1, removedPx };
}

/** alpha > 128 的包围盒 */
function alphaBBox(img) {
    const { w, h, px } = img;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (px[(y * w + x) * 4 + 3] > 128) {
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
            }
        }
    }
    return { x0, y0, x1, y1, bw: x1 - x0 + 1, bh: y1 - y0 + 1 };
}

/**
 * 以 (cx, cy) 为中心、边长 side 的方形区域，盒式降采样到 size×size。
 * alpha 预乘，避免透明区把边缘拉黑。越界部分按透明处理。
 */
function cropResize(src, cx, cy, side, size) {
    const { w, h, px } = src;
    const out = Buffer.alloc(size * size * 4);
    const k = side / size;
    const sx0 = cx - side / 2, sy0 = cy - side / 2;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const ax = Math.floor(sx0 + x * k), bx = Math.max(ax + 1, Math.ceil(sx0 + (x + 1) * k));
            const ay = Math.floor(sy0 + y * k), by = Math.max(ay + 1, Math.ceil(sy0 + (y + 1) * k));
            let r = 0, g = 0, b = 0, a = 0, cnt = 0;
            for (let yy = ay; yy < by; yy++) {
                for (let xx = ax; xx < bx; xx++) {
                    cnt++;
                    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                    const i = (yy * w + xx) * 4;
                    const al = px[i + 3] / 255;
                    r += px[i] * al; g += px[i + 1] * al; b += px[i + 2] * al; a += al;
                }
            }
            const d = (y * size + x) * 4;
            if (a > 0) {
                out[d] = Math.round(r / a);
                out[d + 1] = Math.round(g / a);
                out[d + 2] = Math.round(b / a);
            }
            out[d + 3] = Math.round((a / Math.max(1, cnt)) * 255);
        }
    }
    return { w: size, h: size, px: out };
}

const report = [];
for (const [id, dir, file, name] of MAP) {
    const src = path.join(dir, file);
    if (!fs.existsSync(src)) { console.log('缺失', src); continue; }
    const img = decodePng(src);
    const res = cutout(img, { feather: 2, erode: 1, minIslet: 400 });
    const speck = keepLargest(res);

    const tag = 'cat' + String(id).padStart(2, '0');
    fs.writeFileSync(path.join(CUT, tag + '.png'), encodePng(res.w, res.h, res.px));

    const bb = alphaBBox(res);
    const side = Math.max(bb.bw, bb.bh) / FILL;
    const cx = (bb.x0 + bb.x1 + 1) / 2, cy = (bb.y0 + bb.y1 + 1) / 2;
    const norm = cropResize(res, cx, cy, side, OUT_SIZE);
    fs.writeFileSync(path.join(OUT, tag + '.png'), encodePng(norm.w, norm.h, norm.px));

    const row = {
        id, name, tag,
        src: path.basename(src),
        mode: res.mode,
        transparent: +(res.stats.transparent * 100).toFixed(1),
        islets: res.islets,
        specks: speck.removed,
        speckPx: speck.removedPx,
        bbox: `${bb.bw}x${bb.bh}`,
        bboxRatio: +(Math.max(bb.bw, bb.bh) / Math.min(res.w, res.h) * 100).toFixed(1),
        offCenterX: +((cx - res.w / 2) / res.w * 100).toFixed(1),
        offCenterY: +((cy - res.h / 2) / res.h * 100).toFixed(1),
        touchesEdge: bb.x0 <= 1 || bb.y0 <= 1 || bb.x1 >= res.w - 2 || bb.y1 >= res.h - 2,
    };
    report.push(row);
    console.log(
        tag, name.padEnd(4, '　'),
        '模式', res.mode,
        '透明', row.transparent + '%',
        '包围盒', row.bbox, '(' + row.bboxRatio + '%)',
        '偏移', row.offCenterX + '%/' + row.offCenterY + '%',
        '碎屑', row.islets,
        '散点', row.specks + '个/' + row.speckPx + 'px',
        row.touchesEdge ? '⚠️贴边' : '',
    );
}
fs.writeFileSync(path.join(CUT, 'report.json'), JSON.stringify(report, null, 2));
console.log('\n完成：' + report.length + ' / ' + MAP.length);

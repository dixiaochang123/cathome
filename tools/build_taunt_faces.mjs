/**
 * 吐槽开关表情贴图：抠图 → 去右下角水印 → 归一化 256×256。
 *
 * 输入：temp/taunt_face/<两张生成图>
 * 输出：assets/resources/ui/taunt_on.png（吐槽：怒眼+张嘴+口水）
 *       assets/resources/ui/taunt_off.png（捂嘴：眨眼+双爪）
 *
 * 用法：node tools/build_taunt_faces.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng, cutout } from './cutout.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const RAW = path.join(ROOT, 'temp', 'taunt_face');
const OUT = path.join(ROOT, 'assets', 'resources', 'ui');
const SIZE = 256;
const FILL = 0.86;

const MAP = [
    // 吐槽：生成的（怒眼 + 张嘴 + 口水飞溅）
    ['taunt_on', 'Cute_chubby_orange_tabby_cat_f_2026-12-07T11-04-09.png'],
    // 捂嘴：用用户提供的参考原图（眨眼 + 双爪捂嘴），临时复制到 temp/taunt_face 下
    ['taunt_off', 'user_cover_mouth.png'],
    // 音乐按钮：唱歌猫（音乐开）/ 嘘声猫（音乐关）
    ['music_on', 'music_on_src.png'],
    ['music_off', 'music_off_src.png'],
];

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

/** 保留最大连通域：水印文字、飞溅小水滴之外的散点会被清掉；但口水水滴本来就是分离的小块，
 *  所以这里保留 alpha 面积 ≥ 阈值的所有连通域，只清掉极小的噪点。 */
function keepComponents(img, minArea) {
    const { w, h, px } = img;
    const n = w * h;
    const label = new Int32Array(n);
    const sizes = [0];
    const stack = [];
    let id = 0;
    for (let s = 0; s < n; s++) {
        if (label[s] || px[s * 4 + 3] <= 24) continue;
        id++;
        sizes.push(0);
        label[s] = id; stack.push(s);
        while (stack.length) {
            const i = stack.pop();
            sizes[id]++;
            const x = i % w, y = (i / w) | 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue;
                    const xx = x + dx, yy = y + dy;
                    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                    const j = yy * w + xx;
                    if (!label[j] && px[j * 4 + 3] > 24) { label[j] = id; stack.push(j); }
                }
            }
        }
    }
    // 只保留最大的 N 个：猫头 + 紧邻的口水（离猫头近），右下角水印面积很小会被排除
    const keep = new Set();
    const order = sizes.map((sz, i) => i).filter((i) => i > 0).sort((a, b) => sizes[b] - sizes[a]);
    for (const k of order) {
        if (sizes[k] < minArea) break;
        keep.add(k);
    }
    let removed = 0;
    for (let i = 0; i < n; i++) {
        if (label[i] && !keep.has(label[i])) { px[i * 4 + 3] = 0; removed++; }
    }
    return { removed, components: keep.size };
}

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
            if (a > 0) { out[d] = Math.round(r / a); out[d + 1] = Math.round(g / a); out[d + 2] = Math.round(b / a); }
            out[d + 3] = Math.round((a / Math.max(1, cnt)) * 255);
        }
    }
    return { w: size, h: size, px: out };
}

fs.mkdirSync(OUT, { recursive: true });
for (const [tag, file] of MAP) {
    const src = path.join(RAW, file);
    if (!fs.existsSync(src)) { console.log('缺失', src); continue; }
    const img = decodePng(src);
    const res = cutout(img, { feather: 2, erode: 1, minIslet: 300, tol: 30 });
    // 右下角水印：直接在这个区域强制透明（猫脸居中，右下角无有效内容）
    const { w, h } = res;
    for (let y = Math.floor(h * 0.88); y < h; y++) {
        for (let x = Math.floor(w * 0.78); x < w; x++) res.px[(y * w + x) * 4 + 3] = 0;
    }
    const cleaned = keepComponents(res, (w * h) * 0.00004);
    const bb = alphaBBox(res);
    const side = Math.max(bb.bw, bb.bh) / FILL;
    const cx = (bb.x0 + bb.x1 + 1) / 2, cy = (bb.y0 + bb.y1 + 1) / 2;
    const norm = cropResize(res, cx, cy, side, SIZE);
    fs.writeFileSync(path.join(OUT, tag + '.png'), encodePng(norm.w, norm.h, norm.px));
    console.log(tag, '透明', (res.stats.transparent * 100).toFixed(1) + '%',
        '包围盒', bb.bw + 'x' + bb.bh, '清理连通域', cleaned.components, '去掉像素', cleaned.removed);
}

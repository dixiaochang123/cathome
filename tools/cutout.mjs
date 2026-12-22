/**
 * 写实猫头贴图抠图工具（零依赖，纯 Node）
 *
 * 针对 ImageGen 输出「RGB 无 alpha」的问题：
 *   1. 从四条边界采样，推断背景色
 *   2. 从边界向内做连通域泛洪（flood fill），只吃掉与背景色相近的像素
 *   3. 泛洪边界做 1–2px 羽化，得到软边 alpha
 *   4. 去白边（defringe）：边缘像素的颜色向内取样，避免残留白晕
 *   5. 输出 RGBA PNG
 *
 * 用法：
 *   node tools/cutout.mjs <in.png> <out.png> [--tol 26] [--feather 2] [--erode 1]
 *   node tools/cutout.mjs --probe <in.png>      只报告背景色与边界情况
 */

import fs from 'node:fs';
import zlib from 'node:zlib';

// ---------------- PNG 解码 ----------------

function decodePng(file) {
    const b = fs.readFileSync(file);
    let p = 8, ihdr = null;
    const idat = [];
    while (p < b.length) {
        const len = b.readUInt32BE(p);
        const type = b.toString('ascii', p + 4, p + 8);
        const data = b.slice(p + 8, p + 8 + len);
        if (type === 'IHDR') {
            ihdr = {
                w: data.readUInt32BE(0), h: data.readUInt32BE(4),
                depth: data[8], ct: data[9], interlace: data[12],
            };
        } else if (type === 'IDAT') idat.push(data);
        p += 12 + len;
    }
    if (ihdr.depth !== 8) throw new Error('仅支持 8 位深度，当前 ' + ihdr.depth);
    if (ihdr.interlace) throw new Error('不支持隔行扫描');
    const bpp = ihdr.ct === 6 ? 4 : (ihdr.ct === 2 ? 3 : 0);
    if (!bpp) throw new Error('仅支持 RGB / RGBA，colorType=' + ihdr.ct);

    const { w, h } = ihdr;
    const stride = w * bpp;
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const px = Buffer.alloc(w * h * 4);
    let prev = Buffer.alloc(stride);

    for (let y = 0; y < h; y++) {
        const base = y * (stride + 1);
        const ft = raw[base];
        const line = raw.slice(base + 1, base + 1 + stride);
        const cur = Buffer.alloc(stride);
        for (let i = 0; i < stride; i++) {
            const a = i >= bpp ? cur[i - bpp] : 0;
            const bb = prev[i];
            const c = i >= bpp ? prev[i - bpp] : 0;
            let v = line[i];
            if (ft === 1) v += a;
            else if (ft === 2) v += bb;
            else if (ft === 3) v += (a + bb) >> 1;
            else if (ft === 4) {
                const pa = Math.abs(bb - c), pb = Math.abs(a - c), pc = Math.abs(a + bb - 2 * c);
                v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? bb : c);
            }
            cur[i] = v & 255;
        }
        for (let x = 0; x < w; x++) {
            const s = x * bpp, d = (y * w + x) * 4;
            px[d] = cur[s];
            px[d + 1] = cur[s + 1];
            px[d + 2] = cur[s + 2];
            px[d + 3] = bpp === 4 ? cur[s + 3] : 255;
        }
        prev = cur;
    }
    return { w, h, px, ct: ihdr.ct };
}

// ---------------- PNG 编码 ----------------

const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
}

function encodePng(w, h, px) {
    const stride = w * 4;
    const raw = Buffer.alloc((stride + 1) * h);
    for (let y = 0; y < h; y++) {
        raw[y * (stride + 1)] = 0;
        px.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

// ---------------- 背景推断 ----------------

/** 统计四条边界像素的颜色直方图，取出现最多的颜色作为背景色 */
function inferBackground(img) {
    const { w, h, px } = img;
    const bins = new Map();
    const add = (x, y) => {
        const i = (y * w + x) * 4;
        const key = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
        const e = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        e.n++; e.r += px[i]; e.g += px[i + 1]; e.b += px[i + 2];
        bins.set(key, e);
    };
    for (let x = 0; x < w; x++) { add(x, 0); add(x, h - 1); }
    for (let y = 0; y < h; y++) { add(0, y); add(w - 1, y); }
    let best = null;
    for (const e of bins.values()) if (!best || e.n > best.n) best = e;
    return {
        r: Math.round(best.r / best.n), g: Math.round(best.g / best.n), b: Math.round(best.b / best.n),
        ratio: best.n / (2 * w + 2 * h),
    };
}

/**
 * 「中性亮色」判定：低饱和 + 高亮度。
 * 用来吃掉生成器画出来的假透明棋盘格（灰格 ~235 / 白格 ~255），
 * 同时不会误伤猫的奶油色毛发（rgb(251,225,189)，min=189 远低于阈值）。
 */
function isNeutralBright(r, g, b, minBright = 215, maxChroma = 14) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mn >= minBright && (mx - mn) <= maxChroma;
}

/** 边界像素里「中性亮色」的占比，用来自动判断是否是棋盘格背景 */
function neutralBorderRatio(img) {
    const { w, h, px } = img;
    let hit = 0, tot = 0;
    const test = (x, y) => {
        const i = (y * w + x) * 4;
        tot++;
        if (isNeutralBright(px[i], px[i + 1], px[i + 2])) hit++;
    };
    for (let x = 0; x < w; x += 2) { test(x, 0); test(x, h - 1); }
    for (let y = 0; y < h; y += 2) { test(0, y); test(w - 1, y); }
    return hit / tot;
}

// ---------------- 抠图 ----------------

function cutout(img, opt = {}) {
    const tol = opt.tol ?? 26;
    const feather = opt.feather ?? 2;
    const erode = opt.erode ?? 1;
    const { w, h, px } = img;
    const bg = opt.bg || inferBackground(img);
    const n = w * h;

    // 模式：'neutral' 吃棋盘格（中性亮色），'color' 吃单一背景色
    const auto = neutralBorderRatio(img);
    const mode = opt.mode || (auto >= 0.85 ? 'neutral' : 'color');

    // 1) 背景候选
    const cand = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
        const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
        if (mode === 'neutral') {
            cand[i] = isNeutralBright(r, g, b) ? 1 : 0;
        } else {
            const dr = r - bg.r, dg = g - bg.g, db = b - bg.b;
            cand[i] = (dr * dr + dg * dg + db * db) <= tol * tol ? 1 : 0;
        }
    }

    // 2) 从四条边界向内泛洪（8 邻域，能穿过细缝）
    const bgMask = new Uint8Array(n);
    const stack = [];
    const pushIf = (x, y) => {
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i = y * w + x;
        if (cand[i] && !bgMask[i]) { bgMask[i] = 1; stack.push(i); }
    };
    for (let x = 0; x < w; x++) { pushIf(x, 0); pushIf(x, h - 1); }
    for (let y = 0; y < h; y++) { pushIf(0, y); pushIf(w - 1, y); }
    while (stack.length) {
        const i = stack.pop();
        const x = i % w, y = (i / w) | 0;
        pushIf(x + 1, y); pushIf(x - 1, y); pushIf(x, y + 1); pushIf(x, y - 1);
        pushIf(x + 1, y + 1); pushIf(x - 1, y + 1); pushIf(x + 1, y - 1); pushIf(x - 1, y - 1);
    }

    // 2b) 小连通域剔除：候选但泛洪没到达的碎屑（被胡须/描边围住的小块背景）
    //     面积阈值远小于眼白/高光，只吃掉真正的小碎屑
    const minIslet = opt.minIslet ?? 400;
    let islets = 0, isletPx = 0;
    if (minIslet > 0) {
        const seen = new Uint8Array(n);
        for (let s = 0; s < n; s++) {
            if (!cand[s] || bgMask[s] || seen[s]) continue;
            const comp = [s];
            seen[s] = 1;
            let head = 0;
            while (head < comp.length) {
                const i = comp[head++];
                const x = i % w, y = (i / w) | 0;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (!dx && !dy) continue;
                        const xx = x + dx, yy = y + dy;
                        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                        const j = yy * w + xx;
                        if (cand[j] && !bgMask[j] && !seen[j]) { seen[j] = 1; comp.push(j); }
                    }
                }
            }
            if (comp.length < minIslet) {
                islets++;
                isletPx += comp.length;
                for (const i of comp) bgMask[i] = 1;
            }
        }
    }

    // 3) 腐蚀：吃掉贴边的背景残留（细碎白边）
    let fg = new Uint8Array(n);
    for (let i = 0; i < n; i++) fg[i] = bgMask[i] ? 0 : 1;
    for (let k = 0; k < erode; k++) {
        const next = new Uint8Array(fg);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = y * w + x;
                if (!fg[i]) continue;
                if (x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
                    !fg[i - 1] || !fg[i + 1] || !fg[i - w] || !fg[i + w]) next[i] = 0;
            }
        }
        fg = next;
    }

    // 4) 羽化：对前景做距离近似，边缘 alpha 渐变
    const alpha = new Float32Array(n);
    for (let i = 0; i < n; i++) alpha[i] = fg[i] ? 1 : 0;
    for (let k = 0; k < feather; k++) {
        const next = Float32Array.from(alpha);
        for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
                const i = y * w + x;
                const m = Math.max(alpha[i], alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
                next[i] = (alpha[i] * 2 + m) / 3;
            }
        }
        alpha.set(next);
    }

    // 5) 去白边：边缘像素的颜色改为向内 3px 处取样
    const out = Buffer.alloc(n * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = y * w + x, d = i * 4;
            let r = px[d], g = px[d + 1], b = px[d + 2];
            if (alpha[i] > 0 && alpha[i] < 1) {
                // 向内找第一个完全不透明的像素
                let bx = x, by = y, found = false;
                for (let k = 1; k <= 4 && !found; k++) {
                    for (const [ox, oy] of [[0, -k], [0, k], [-k, 0], [k, 0], [-k, -k], [k, k], [-k, k], [k, -k]]) {
                        const xx = x + ox, yy = y + oy;
                        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                        const j = yy * w + xx;
                        if (alpha[j] >= 1) { bx = xx; by = yy; found = true; break; }
                    }
                }
                if (found) {
                    const j = (by * w + bx) * 4;
                    r = px[j]; g = px[j + 1]; b = px[j + 2];
                }
            }
            out[d] = r; out[d + 1] = g; out[d + 2] = b;
            out[d + 3] = Math.round(Math.max(0, Math.min(1, alpha[i])) * 255);
        }
    }

    let a0 = 0, a255 = 0, part = 0;
    for (let i = 0; i < n; i++) {
        const a = out[i * 4 + 3];
        if (a === 0) a0++; else if (a === 255) a255++; else part++;
    }
    return {
        w, h, px: out, bg, mode, islets, isletPx,
        stats: { transparent: a0 / n, opaque: a255 / n, partial: part / n },
    };
}

// ---------------- 圆形裁切 + 缩放 ----------------

/** 居中圆形裁切并缩放到 size×size，圆形外 alpha=0 */
function circleCrop(src, size, radiusRatio = 0.98) {
    const { w, h, px } = src;
    const s = Math.min(w, h);
    const ox = ((w - s) / 2) | 0, oy = ((h - s) / 2) | 0;
    const out = Buffer.alloc(size * size * 4);
    const R = size / 2 * radiusRatio;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const fx = (x + 0.5) / size * s + ox;
            const fy = (y + 0.5) / size * s + oy;
            const sx = Math.min(w - 1, Math.max(0, Math.floor(fx)));
            const sy = Math.min(h - 1, Math.max(0, Math.floor(fy)));
            const si = (sy * w + sx) * 4, di = (y * size + x) * 4;
            const dx = x + 0.5 - size / 2, dy = y + 0.5 - size / 2;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const k = Math.max(0, Math.min(1, (R - dist) / 1.2));
            out[di] = px[si]; out[di + 1] = px[si + 1]; out[di + 2] = px[si + 2];
            out[di + 3] = Math.round(px[si + 3] * k);
        }
    }
    return { w: size, h: size, px: out };
}

/** 盒式降采样（alpha 预乘，避免边缘发黑） */
function resize(src, size) {
    const { w, h, px } = src;
    if (w === size && h === size) return src;
    const out = Buffer.alloc(size * size * 4);
    const k = w / size;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let r = 0, g = 0, b = 0, a = 0, cnt = 0;
            const x0 = Math.floor(x * k), x1 = Math.min(w, Math.ceil((x + 1) * k));
            const y0 = Math.floor(y * k), y1 = Math.min(h, Math.ceil((y + 1) * k));
            for (let yy = y0; yy < y1; yy++) {
                for (let xx = x0; xx < x1; xx++) {
                    const i = (yy * w + xx) * 4;
                    const al = px[i + 3] / 255;
                    r += px[i] * al; g += px[i + 1] * al; b += px[i + 2] * al; a += al; cnt++;
                }
            }
            const d = (y * size + x) * 4;
            if (a > 0) { out[d] = Math.round(r / a); out[d + 1] = Math.round(g / a); out[d + 2] = Math.round(b / a); }
            out[d + 3] = Math.round((a / cnt) * 255);
        }
    }
    return { w: size, h: size, px: out };
}

// ---------------- CLI ----------------

const argv = process.argv.slice(2);
if (argv[0] === '--probe') {
    for (const f of argv.slice(1)) {
        const img = decodePng(f);
        const bg = inferBackground(img);
        console.log(f);
        console.log('  尺寸', img.w + 'x' + img.h, 'colorType', img.ct);
        console.log('  推断背景色 rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')  边界占比 ' + (bg.ratio * 100).toFixed(1) + '%');
    }
} else if (argv.length >= 2) {
    const opt = {};
    for (let i = 2; i < argv.length; i += 2) {
        const k = argv[i].replace(/^--/, '');
        opt[k] = Number(argv[i + 1]);
    }
    const img = decodePng(argv[0]);
    const res = cutout(img, opt);
    fs.writeFileSync(argv[1], encodePng(res.w, res.h, res.px));
    console.log(argv[1]);
    console.log('  模式 ' + res.mode + (res.mode === 'neutral' ? '（棋盘格/中性亮色）' : '（单一背景色）') +
        '  推断背景 rgb(' + res.bg.r + ',' + res.bg.g + ',' + res.bg.b + ')');
    console.log('  透明 ' + (res.stats.transparent * 100).toFixed(1) + '%  不透明 ' +
        (res.stats.opaque * 100).toFixed(1) + '%  半透明 ' + (res.stats.partial * 100).toFixed(2) + '%');
    console.log('  剔除碎屑连通域 ' + res.islets + ' 个，共 ' + res.isletPx + ' 像素');
} else {
    console.log('用法: node tools/cutout.mjs <in.png> <out.png> [--tol 26] [--feather 2] [--erode 1] [--mode neutral|color] [--minIslet 400]');
    console.log('      node tools/cutout.mjs --probe <in.png>');
}

export { decodePng, encodePng, inferBackground, cutout, circleCrop, resize, isNeutralBright, neutralBorderRatio };

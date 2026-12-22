/**
 * 猫的绘制器（Cocos Graphics 版）
 *
 * 识别性优先于可爱度：14 种猫在箱内 r=12 的最小尺寸下也必须能一眼区分。
 * 采用「三重编码」—— ① 色块布局（主特征）② 轮廓（耳型 + 脸型）③ 眼色，
 * 任一维度失效时仍可辨认。详见 docs/cathome-UI规格.md 第 10 节。
 *
 * 坐标约定：与 GFX 节点一致，y 向下为正（GFX 子节点 scale.y = -1）。
 *
 * Graphics 不支持 clip()，所有花纹都是**内接形状**：
 * 归一化约束 sqrt(dx² + dy²) + ρ ≤ 0.95（dx/dy 以 rx/ry 归一化，ρ 以 rx/ry 归一化）。
 *
 * LOD 两档（禁止大图缩到小尺寸充数）：
 * - LOD-A  r ≥ 22：内耳、虹膜 + 瞳孔 + 高光、嘴线、腮红、4 根胡须
 * - LOD-B  r < 22：主特征 + 耳型 + 眼色；省内耳/腮红/嘴线/高光，胡须减为 2 根且 r ≥ 14 才画
 */

import { Graphics, Color } from 'cc';

export type EarShape = 'point' | 'round' | 'small' | 'big';
export type FaceShape = 'round' | 'wide' | 'wedge';
export type CatPattern =
    | 'solid' | 'stripes' | 'eyepatch' | 'split' | 'cap'
    | 'mask' | 'tabby' | 'vee' | 'muzzle' | 'spots' | 'chin';
export type CatMood = 'normal' | 'smug' | 'sleep';

export interface Coat {
    id: number;
    name: string;
    nick: string;
    /** 脸底色 */
    base: string;
    /** 花纹主色 */
    dark: string;
    /** 花纹副色（仅三花用） */
    accent: string | null;
    pattern: CatPattern;
    ear: EarShape;
    earL: string;
    earR: string;
    face: FaceShape;
    /** 虹膜色 */
    eye: string;
    /** 口鼻 / 下巴色块；null = 无 */
    muzzle: string | null;
    earInner: string;
    /** [左, 右] 眼睛是否落在深色块上；缺省按脸底亮度推断 */
    eyeOnDark?: [boolean, boolean];
}

export const COATS: Coat[] = [
    { id: 1, name: '橘猫', nick: '橘橘', base: '#F4A63A', dark: '#C9701C', accent: null, pattern: 'stripes', ear: 'point', earL: '#C9701C', earR: '#C9701C', face: 'round', eye: '#FFD23F', muzzle: null, earInner: '#F7C6B0' },
    { id: 2, name: '黑猫', nick: '煤球', base: '#3E3D48', dark: '#26252E', accent: null, pattern: 'solid', ear: 'point', earL: '#26252E', earR: '#26252E', face: 'round', eye: '#FFD23F', muzzle: null, earInner: '#6B5A5A' },
    { id: 3, name: '白猫', nick: '雪球', base: '#FDFAF3', dark: '#D9D0C2', accent: null, pattern: 'solid', ear: 'round', earL: '#E4DCCF', earR: '#E4DCCF', face: 'round', eye: '#6EC1E4', muzzle: null, earInner: '#F7B8C0' },
    { id: 4, name: '灰猫', nick: '小雾', base: '#6E7078', dark: '#4A4C53', accent: null, pattern: 'solid', ear: 'point', earL: '#4A4C53', earR: '#4A4C53', face: 'wide', eye: '#8FD694', muzzle: null, earInner: '#A9A9A9' },
    { id: 5, name: '奶牛猫', nick: '奶糖', base: '#FDFAF3', dark: '#2B2A33', accent: null, pattern: 'eyepatch', ear: 'point', earL: '#2B2A33', earR: '#FDFAF3', face: 'round', eye: '#FFD23F', muzzle: null, earInner: '#F7B8C0', eyeOnDark: [true, false] },
    { id: 6, name: '三花猫', nick: '花花', base: '#FDFAF3', dark: '#2B2A33', accent: '#F4A63A', pattern: 'split', ear: 'point', earL: '#2B2A33', earR: '#F4A63A', face: 'round', eye: '#8FD694', muzzle: null, earInner: '#F7B8C0', eyeOnDark: [true, false] },
    { id: 7, name: '暹罗猫', nick: '可可', base: '#F0E3CB', dark: '#5E4130', accent: null, pattern: 'mask', ear: 'big', earL: '#5E4130', earR: '#5E4130', face: 'wedge', eye: '#6EC1E4', muzzle: null, earInner: '#8A6A52' },
    { id: 8, name: '狸花猫', nick: '虎斑', base: '#A97540', dark: '#5E3A18', accent: null, pattern: 'tabby', ear: 'point', earL: '#5E3A18', earR: '#5E3A18', face: 'round', eye: '#8FD694', muzzle: null, earInner: '#D9A98A' },
    { id: 9, name: '橘白猫', nick: '团子', base: '#FDFAF3', dark: '#F4A63A', accent: null, pattern: 'cap', ear: 'point', earL: '#F4A63A', earR: '#F4A63A', face: 'round', eye: '#FFD23F', muzzle: null, earInner: '#F7C6B0' },
    { id: 10, name: '白脸猫', nick: '阿墨', base: '#2B2A33', dark: '#FDFAF3', accent: null, pattern: 'vee', ear: 'point', earL: '#2B2A33', earR: '#2B2A33', face: 'round', eye: '#FFD23F', muzzle: null, earInner: '#6B5A5A' },
    { id: 11, name: '棕猫', nick: '咖啡', base: '#7A4A2A', dark: '#4B2A15', accent: null, pattern: 'muzzle', ear: 'round', earL: '#4B2A15', earR: '#4B2A15', face: 'wide', eye: '#FFD23F', muzzle: '#C89B72', earInner: '#B98A6A' },
    { id: 12, name: '蓝猫', nick: '蓝蓝', base: '#7C9EE0', dark: '#4A66A8', accent: null, pattern: 'muzzle', ear: 'small', earL: '#4A66A8', earR: '#4A66A8', face: 'wide', eye: '#E0A458', muzzle: '#EDF2FB', earInner: '#A9B7D6' },
    { id: 13, name: '斑点猫', nick: '蛋挞', base: '#EFD27A', dark: '#6B4423', accent: null, pattern: 'spots', ear: 'point', earL: '#6B4423', earR: '#6B4423', face: 'round', eye: '#8FD694', muzzle: null, earInner: '#E0B58A' },
    { id: 14, name: '红猫', nick: '辣椒', base: '#CF4B2C', dark: '#8F2D17', accent: null, pattern: 'chin', ear: 'point', earL: '#8F2D17', earR: '#8F2D17', face: 'wedge', eye: '#FFD23F', muzzle: '#FDFAF3', earInner: '#E89A84' },
];

/** 取第 id 号猫（1 起算，超出范围循环） */
export function byId(id: number): Coat {
    return COATS[Math.abs(id - 1) % COATS.length];
}

// ---------- 颜色工具（带缓存，避免每帧 new Color） ----------

const colorCache = new Map<string, Color>();

/** '#rrggbb' → Color */
export function hex(s: string, alpha: number = 255): Color {
    const key = s + '|' + alpha;
    let c = colorCache.get(key);
    if (!c) {
        const v = parseInt(s.slice(1), 16);
        c = new Color((v >> 16) & 255, (v >> 8) & 255, v & 255, alpha);
        colorCache.set(key, c);
    }
    return c;
}

/** 相对亮度（0–1），用来判断脸底是深是浅 */
function luminance(s: string): number {
    const v = parseInt(s.slice(1), 16);
    return (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
}

const INK = hex('#3B3028');
const NOSE = hex('#E58A8A');
const BLUSH = hex('#F49B9B', 110);
const WHISKER = hex('#3B3028', 150);
const PUPIL = hex('#2A2420');
const PUPIL_DARK = hex('#14120F');
const GLINT = hex('#FFFFFF');
const MOUTH = hex('#3B3028');

// ---------- 几何参数 ----------

/** 脸型 → 椭圆半径。r 是不变的基准尺寸，箱体布局按 r 排布。 */
function faceRadii(r: number, f: FaceShape): { rx: number; ry: number } {
    switch (f) {
        case 'wide': return { rx: r * 1.08, ry: r * 0.94 };
        case 'wedge': return { rx: r * 0.9, ry: r };
        default: return { rx: r, ry: r };
    }
}

/**
 * 耳朵轮廓（全部以 rx / ry 归一化，负 y 朝上）。
 * ox/oy = 外侧耳根，tx/ty = 耳尖，ix/iy = 内侧耳根。
 */
interface EarGeo { ox: number; oy: number; tx: number; ty: number; ix: number; iy: number; round: boolean }

const EARS: Record<EarShape, EarGeo> = {
    point: { ox: 0.92, oy: -0.42, tx: 0.52, ty: -1.18, ix: 0.12, iy: -0.86, round: false },
    big: { ox: 0.96, oy: -0.34, tx: 0.64, ty: -1.42, ix: 0.16, iy: -0.90, round: false },
    round: { ox: 0.90, oy: -0.46, tx: 0.52, ty: -1.06, ix: 0.14, iy: -0.84, round: true },
    small: { ox: 0.82, oy: -0.58, tx: 0.48, ty: -1.00, ix: 0.20, iy: -0.84, round: true },
};

/** side: -1 = 左耳，1 = 右耳 */
function earPath(g: Graphics, cx: number, cy: number, rx: number, ry: number, e: EarGeo, side: number): void {
    const ox = cx + side * e.ox * rx, oy = cy + e.oy * ry;
    const tx = cx + side * e.tx * rx, ty = cy + e.ty * ry;
    const ix = cx + side * e.ix * rx, iy = cy + e.iy * ry;
    g.moveTo(ox, oy);
    if (e.round) {
        // 圆耳：外弧与内弧各一条二次曲线，耳尖被磨圆
        g.quadraticCurveTo(cx + side * e.ox * 1.02 * rx, cy + e.ty * 1.02 * ry, tx, ty);
        g.quadraticCurveTo(cx + side * e.ix * 1.6 * rx, cy + e.ty * 0.98 * ry, ix, iy);
    } else {
        g.lineTo(tx, ty);
        g.lineTo(ix, iy);
    }
    g.close();
}

/** 内耳：把耳朵轮廓朝重心收缩 k 倍 */
function earInnerPath(g: Graphics, cx: number, cy: number, rx: number, ry: number, e: EarGeo, side: number, k: number = 0.55): void {
    const mx = (e.ox + e.tx + e.ix) / 3, my = (e.oy + e.ty + e.iy) / 3;
    const px = (n: number): number => cx + side * (mx + (n - mx) * k) * rx;
    const py = (n: number): number => cy + (my + (n - my) * k) * ry;
    g.moveTo(px(e.ox), py(e.oy));
    g.lineTo(px(e.tx), py(e.ty));
    g.lineTo(px(e.ix), py(e.iy));
    g.close();
}

/** 内接椭圆：dx/dy/prx/pry 全部归一化 */
function inEllipse(g: Graphics, cx: number, cy: number, rx: number, ry: number, dx: number, dy: number, prx: number, pry: number): void {
    g.ellipse(cx + dx * rx, cy + dy * ry, prx * rx, pry * ry);
}

/** 竖条纹：x 归一化，y 从 y0 到 y1 归一化，w 以 r 归一化 */
function vBar(g: Graphics, cx: number, cy: number, rx: number, ry: number, r: number, x: number, y0: number, y1: number, w: number): void {
    g.lineWidth = w * r;
    g.moveTo(cx + x * rx, cy + y0 * ry);
    g.lineTo(cx + x * rx, cy + y1 * ry);
    g.stroke();
}

// ---------- 花纹（全部是内接形状） ----------

function drawPattern(g: Graphics, cx: number, cy: number, rx: number, ry: number, r: number, c: Coat): void {
    const dark = hex(c.dark);
    switch (c.pattern) {
        case 'stripes': {
            // 橘猫：额头三道粗纹（线宽 0.22–0.24r，r=12 时约 2.7px，箱内可辨）
            g.strokeColor = dark;
            vBar(g, cx, cy, rx, ry, r, -0.36, -0.80, -0.30, 0.22);
            vBar(g, cx, cy, rx, ry, r, 0, -0.90, -0.22, 0.24);
            vBar(g, cx, cy, rx, ry, r, 0.36, -0.80, -0.30, 0.22);
            break;
        }
        case 'eyepatch': {
            // 奶牛猫：左眼罩，占脸 36%
            g.fillColor = dark;
            inEllipse(g, cx, cy, rx, ry, -0.32, -0.14, 0.60, 0.60);
            g.fill();
            break;
        }
        case 'split': {
            // 三花：左黑 + 右橙对称双斑，合计约 60%
            g.fillColor = dark;
            inEllipse(g, cx, cy, rx, ry, -0.38, -0.10, 0.55, 0.55);
            g.fill();
            g.fillColor = hex(c.accent as string);
            inEllipse(g, cx, cy, rx, ry, 0.38, -0.10, 0.55, 0.55);
            g.fill();
            break;
        }
        case 'cap': {
            // 橘白：额头整片橙帽，占脸 35%
            g.fillColor = dark;
            inEllipse(g, cx, cy, rx, ry, 0, -0.46, 0.80, 0.50);
            g.fill();
            break;
        }
        case 'mask': {
            // 暹罗：深褐面具覆盖眼鼻中下部，占脸 43%
            g.fillColor = hex(c.dark, 240);
            inEllipse(g, cx, cy, rx, ry, 0, 0.30, 0.74, 0.58);
            g.fill();
            break;
        }
        case 'tabby': {
            // 狸花：额头 M 纹 + 双颊横纹
            g.strokeColor = dark;
            vBar(g, cx, cy, rx, ry, r, -0.36, -0.80, -0.34, 0.22);
            vBar(g, cx, cy, rx, ry, r, 0, -0.90, -0.26, 0.24);
            vBar(g, cx, cy, rx, ry, r, 0.36, -0.80, -0.34, 0.22);
            g.lineWidth = 0.14 * r;
            g.moveTo(cx - 0.94 * rx, cy - 0.12 * ry);
            g.lineTo(cx - 0.52 * rx, cy - 0.06 * ry);
            g.moveTo(cx + 0.94 * rx, cy - 0.12 * ry);
            g.lineTo(cx + 0.52 * rx, cy - 0.06 * ry);
            g.moveTo(cx - 0.90 * rx, cy + 0.20 * ry);
            g.lineTo(cx - 0.56 * rx, cy + 0.22 * ry);
            g.moveTo(cx + 0.90 * rx, cy + 0.20 * ry);
            g.lineTo(cx + 0.56 * rx, cy + 0.22 * ry);
            g.stroke();
            break;
        }
        case 'vee': {
            // 白脸猫：下半椭圆白面罩 + 鼻梁竖条，占脸 45%
            g.fillColor = dark;
            inEllipse(g, cx, cy, rx, ry, 0, 0.42, 0.72, 0.50);
            g.fill();
            g.strokeColor = dark;
            vBar(g, cx, cy, rx, ry, r, 0, -0.56, 0.30, 0.34);
            break;
        }
        case 'muzzle': {
            // 棕猫 / 蓝猫：浅色口鼻，占脸 21%
            g.fillColor = hex(c.muzzle as string);
            inEllipse(g, cx, cy, rx, ry, 0, 0.52, 0.58, 0.36);
            g.fill();
            break;
        }
        case 'spots': {
            // 斑点猫：额头 + 双颊三大斑，占脸 37%
            g.fillColor = dark;
            inEllipse(g, cx, cy, rx, ry, 0, -0.44, 0.38, 0.38);
            g.fill();
            inEllipse(g, cx, cy, rx, ry, -0.50, 0.28, 0.34, 0.34);
            g.fill();
            inEllipse(g, cx, cy, rx, ry, 0.50, 0.28, 0.34, 0.34);
            g.fill();
            break;
        }
        case 'chin': {
            // 红猫：白下巴，占脸 19%
            g.fillColor = hex(c.muzzle as string);
            inEllipse(g, cx, cy, rx, ry, 0, 0.56, 0.56, 0.34);
            g.fill();
            break;
        }
        default:
            break;
    }
}

// ---------- 猫头 ----------

/**
 * 画一个猫头，中心 (x, y)，基准半径 r。
 * mood: 'normal' 圆眼 | 'smug' 眯眼得意 | 'sleep' 闭眼打盹
 */
export function drawCat(g: Graphics, id: number, x: number, y: number, r: number, mood: CatMood = 'normal'): void {
    const c = byId(id);
    const { rx, ry } = faceRadii(r, c.face);
    const lw = Math.max(1, r * 0.11);
    const detail = r >= 22; // LOD-A
    const e = EARS[c.ear];
    const cx = x, cy = y;

    // ---- 耳朵 ----
    g.lineWidth = lw;
    g.strokeColor = INK;
    g.fillColor = hex(c.earL);
    earPath(g, cx, cy, rx, ry, e, -1);
    g.fill();
    g.stroke();
    g.fillColor = hex(c.earR);
    earPath(g, cx, cy, rx, ry, e, 1);
    g.fill();
    g.stroke();
    if (detail) {
        g.fillColor = hex(c.earInner);
        earInnerPath(g, cx, cy, rx, ry, e, -1);
        g.fill();
        earInnerPath(g, cx, cy, rx, ry, e, 1);
        g.fill();
    }

    // ---- 脸 ----
    g.fillColor = hex(c.base);
    g.ellipse(cx, cy, rx, ry);
    g.fill();

    // ---- 花纹（内接形状，不需要 clip） ----
    drawPattern(g, cx, cy, rx, ry, r, c);

    // ---- 脸描边 ----
    g.strokeColor = INK;
    g.lineWidth = lw;
    g.ellipse(cx, cy, rx, ry);
    g.stroke();

    // ---- 眼睛 ----
    const ex = 0.40 * rx, ey = -0.02 * ry;
    const baseDark = luminance(c.base) < 0.45;
    const onDark = c.eyeOnDark || [baseDark, baseDark];
    if (mood === 'smug') {
        g.strokeColor = INK;
        g.lineWidth = Math.max(1.2, r * 0.13);
        g.moveTo(cx - ex - r * 0.16, cy + ey);
        g.lineTo(cx - ex + r * 0.16, cy + ey);
        g.moveTo(cx + ex - r * 0.16, cy + ey);
        g.lineTo(cx + ex + r * 0.16, cy + ey);
        g.stroke();
    } else if (mood === 'sleep') {
        g.strokeColor = INK;
        g.lineWidth = Math.max(1.2, r * 0.12);
        g.moveTo(cx - ex - r * 0.17, cy + ey - r * 0.03);
        g.quadraticCurveTo(cx - ex, cy + ey + r * 0.14, cx - ex + r * 0.17, cy + ey - r * 0.03);
        g.moveTo(cx + ex - r * 0.17, cy + ey - r * 0.03);
        g.quadraticCurveTo(cx + ex, cy + ey + r * 0.14, cx + ex + r * 0.17, cy + ey - r * 0.03);
        g.stroke();
    } else if (detail) {
        // LOD-A：虹膜 + 瞳孔 + 高光
        const iris = hex(c.eye);
        for (let s = -1; s <= 1; s += 2) {
            const px = cx + s * ex, py = cy + ey;
            g.fillColor = iris;
            g.circle(px, py, r * 0.16);
            g.fill();
            g.fillColor = onDark[s < 0 ? 0 : 1] ? PUPIL_DARK : PUPIL;
            g.circle(px, py, r * 0.09);
            g.fill();
            g.fillColor = GLINT;
            g.circle(px - r * 0.05, py - r * 0.06, r * 0.04);
            g.fill();
        }
    } else {
        // LOD-B：只画一个点；深底用亮虹膜，浅底用深瞳孔
        for (let s = -1; s <= 1; s += 2) {
            const dark = onDark[s < 0 ? 0 : 1];
            g.fillColor = dark ? hex(c.eye) : PUPIL;
            g.circle(cx + s * ex, cy + ey, r * 0.13);
            g.fill();
        }
    }

    // ---- 鼻子 ----
    g.fillColor = NOSE;
    g.moveTo(cx - r * 0.12, cy + r * 0.30);
    g.lineTo(cx + r * 0.12, cy + r * 0.30);
    g.lineTo(cx, cy + r * 0.44);
    g.close();
    g.fill();

    // ---- 嘴（LOD-A） ----
    if (detail && mood !== 'smug') {
        g.strokeColor = MOUTH;
        g.lineWidth = Math.max(1, r * 0.06);
        g.moveTo(cx - r * 0.20, cy + r * 0.56);
        g.quadraticCurveTo(cx - r * 0.10, cy + r * 0.66, cx, cy + r * 0.48);
        g.quadraticCurveTo(cx + r * 0.10, cy + r * 0.66, cx + r * 0.20, cy + r * 0.56);
        g.stroke();
    }

    // ---- 腮红（LOD-A） ----
    if (detail && mood !== 'smug') {
        g.fillColor = BLUSH;
        inEllipse(g, cx, cy, rx, ry, -0.60, 0.32, 0.15, 0.11);
        g.fill();
        inEllipse(g, cx, cy, rx, ry, 0.60, 0.32, 0.15, 0.11);
        g.fill();
    }

    // ---- 胡须 ----
    if (detail || r >= 14) {
        g.strokeColor = WHISKER;
        g.lineWidth = Math.max(0.8, r * 0.05);
        const y0 = detail ? 0.40 : 0.46;
        g.moveTo(cx - r * 0.20, cy + r * y0);
        g.lineTo(cx - r * 0.75, cy + r * (y0 - 0.06));
        g.moveTo(cx + r * 0.20, cy + r * y0);
        g.lineTo(cx + r * 0.75, cy + r * (y0 - 0.06));
        if (detail) {
            g.moveTo(cx - r * 0.20, cy + r * 0.52);
            g.lineTo(cx - r * 0.72, cy + r * 0.56);
            g.moveTo(cx + r * 0.20, cy + r * 0.52);
            g.lineTo(cx + r * 0.72, cy + r * 0.56);
        }
        g.stroke();
    }
}

// ---------- 带身体的小猫（标题页 / 走路进度） ----------

/** (x, y) 是脚底中心，s 是身长，phase 是走路相位（秒） */
export function drawWalker(g: Graphics, id: number, x: number, y: number, s: number, phase: number, mood: CatMood = 'normal'): void {
    const c = byId(id);
    const bob = Math.sin(phase * 8) * s * 0.03;
    const oy = y + bob;

    // 尾巴
    g.strokeColor = hex(c.dark);
    g.lineWidth = s * 0.1;
    g.moveTo(x - s * 0.45, oy - s * 0.35);
    g.quadraticCurveTo(x - s * 0.8, oy - s * 0.55, x - s * 0.7, oy - s * 0.85);
    g.stroke();

    // 腿
    const sw = Math.sin(phase * 10) * s * 0.12;
    g.strokeColor = hex(c.base);
    g.lineWidth = s * 0.14;
    g.moveTo(x - s * 0.28, oy - s * 0.35);
    g.lineTo(x - s * 0.28 + sw, oy);
    g.moveTo(x + s * 0.12, oy - s * 0.35);
    g.lineTo(x + s * 0.12 - sw, oy);
    g.stroke();

    // 身体
    g.fillColor = hex(c.base);
    g.ellipse(x - s * 0.1, oy - s * 0.45, s * 0.48, s * 0.26);
    g.fill();
    g.strokeColor = INK;
    g.lineWidth = Math.max(1, s * 0.04);
    g.ellipse(x - s * 0.1, oy - s * 0.45, s * 0.48, s * 0.26);
    g.stroke();

    // 头
    drawCat(g, id, x + s * 0.38, oy - s * 0.68, s * 0.24, mood);
}

// ---------- 小房子 ----------

/** (x, y) 是地面中心，s 是墙宽 */
export function drawHouse(g: Graphics, x: number, y: number, s: number): void {
    const lw = Math.max(1.5, s * 0.05);
    g.lineWidth = lw;
    g.strokeColor = INK;

    // 墙
    g.fillColor = hex('#FFF3DC');
    g.rect(x - s * 0.5, y - s * 0.62, s, s * 0.62);
    g.fill();
    g.stroke();

    // 屋顶
    g.fillColor = hex('#D9623F');
    g.moveTo(x - s * 0.62, y - s * 0.6);
    g.lineTo(x, y - s * 1.05);
    g.lineTo(x + s * 0.62, y - s * 0.6);
    g.close();
    g.fill();
    g.stroke();

    // 门
    g.fillColor = hex('#A8743F');
    g.rect(x - s * 0.13, y - s * 0.36, s * 0.26, s * 0.36);
    g.fill();
    g.stroke();

    // 窗
    g.fillColor = hex('#FFD97A');
    g.rect(x + s * 0.2, y - s * 0.45, s * 0.18, s * 0.16);
    g.fill();
    g.stroke();
}

/**
 * 视觉主题与布局。
 * 设计分辨率 390x780（竖屏），所有坐标以左上为原点，y 向下。
 * 色值在 Palette.ts，绘制组件在 Painter.ts。
 */

import { C, DESIGN_W, DESIGN_H } from './Palette';

export { DESIGN_W, DESIGN_H };

/**
 * UI 配色转出。实际色值定义在 Palette.ts 的 `C`（绘本风色阶），
 * 这里只做常用项的转出，保持既有调用点（PAL.xxx）不必逐个改。
 */
export const PAL = {
    sky: C.skyBot,
    grass: C.grass,
    grassDark: C.grassDark,
    box: C.box,
    boxDark: C.boxDark,
    boxEdge: C.boxEdge,
    ink: C.ink,
    inkSoft: C.inkSoft,
    white: C.white,
    btn: C.orange,
    btnDark: C.orangeDark,
    hint: C.mint,
    danger: C.coral,
    panel: C.cream,
    bubble: C.cream,
    mask: C.mask,
    line: C.line,
};

/** 单个纸箱的布局信息 */
export interface BoxLayout {
    x: number;
    y: number;
    w: number;
    h: number;
    /** 每只猫占的格高 */
    slotH: number;
    /** 箱内上下留白 */
    pad: number;
    /** 底部前挡板高度 */
    foot: number;
    /** 猫头半径 */
    r: number;
}

/** 整局的布局结果 */
export interface GridLayout {
    boxes: BoxLayout[];
    gridBottom: number;
    progressY: number;
    buttonsY: number;
    /** 箱子左右可点区域的外扩量 */
    tapPad: number;
}

/**
 * 箱子布局（移植自甲方 demo 的 buildLayout）：
 * 5 箱一行 5 列，12 箱 6×2，16 箱（第二关 14 色）8×2。列多时收紧边距，让猫脸尽量大。
 */
export function buildLayout(tubeCount: number, cap: number): GridLayout {
    const n = tubeCount;
    const cols = n > 12 ? 8 : (n > 5 ? 6 : 5);
    const rows = Math.ceil(n / cols);
    const tight = cols === 8;
    // 左右留白加大，避免贴边箱子被屏幕边缘裁掉（原 10/14 贴太紧）
    const margin = tight ? 16 : 20;
    const gap = tight ? 5 : 7;
    const bw = (DESIGN_W - margin * 2 - gap * (cols - 1)) / cols;
    const slotH = rows > 1 ? 28 : 40;
    const pad = 7;
    const foot = 4;
    const bh = cap * slotH + pad * 2 + foot;
    const top = rows > 1 ? 158 : 203;
    const rowGap = 33;
    const rBase = rows > 1 ? Math.min(tight ? 13 : 14, bw / 2 - (tight ? 7 : 8)) : 18;

    const boxes: BoxLayout[] = [];
    for (let i = 0; i < n; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        boxes.push({
            x: margin + col * (bw + gap),
            y: top + row * (bh + rowGap),
            w: bw,
            h: bh,
            slotH,
            pad,
            foot,
            r: Math.min(rBase, bw / 2 - 6),
        });
    }

    const gridBottom = top + rows * (bh + rowGap) - rowGap;
    return {
        boxes,
        gridBottom,
        progressY: gridBottom + 25,
        buttonsY: 542,
        // 窄箱不能外扩太多，否则点在两箱之间会抢
        tapPad: tight ? 2 : 6,
    };
}

/** 箱内第 k 只小猫（0 = 最底下）的中心。底部留出前挡板，保证每只猫的脸都露在挡板上方。 */
export function slotPos(b: BoxLayout, k: number): { x: number; y: number } {
    return {
        x: b.x + b.w / 2,
        y: b.y + b.h - b.foot - b.pad - b.r - k * b.slotH,
    };
}

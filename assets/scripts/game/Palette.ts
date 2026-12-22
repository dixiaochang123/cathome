/**
 * 设计尺寸与绘本色阶（无任何依赖，避免循环引用）。
 *
 * 绘本风锚点：
 *   - 深棕均匀描边 #4A3B32，线宽 2
 *   - 硬投影（不用模糊）
 *   - 奶油底 + 暖橙主色 + 薄荷绿正反馈 + 珊瑚红危险
 */

import { Color } from 'cc';

/** 设计分辨率 390x780（竖屏），所有坐标以左上为原点，y 向下。 */
export const DESIGN_W = 390;
export const DESIGN_H = 780;

/** 配色 */
export const C = {
    line: new Color(93, 57, 37, 255),          // 描边深棕
    lineSoft: new Color(74, 59, 50, 90),

    skyTop: new Color(168, 216, 240, 255),
    skyBot: new Color(232, 246, 238, 255),
    cloud: new Color(255, 255, 255, 235),
    cloudShade: new Color(226, 240, 248, 235),
    hillFar: new Color(168, 214, 190, 255),
    hillNear: new Color(140, 200, 160, 255),
    grass: new Color(160, 214, 122, 255),
    grassDark: new Color(128, 190, 96, 255),
    grassLight: new Color(190, 230, 150, 255),
    flowerW: new Color(255, 250, 240, 255),
    flowerY: new Color(255, 214, 102, 255),
    flowerP: new Color(255, 170, 190, 255),

    box: new Color(226, 188, 140, 255),
    boxLight: new Color(240, 208, 164, 255),
    boxDark: new Color(196, 152, 104, 255),
    boxDeep: new Color(164, 120, 78, 255),
    boxEdge: new Color(140, 100, 64, 255),
    boxIn: new Color(150, 108, 70, 255),
    tape: new Color(246, 232, 200, 255),
    tapeEdge: new Color(210, 188, 150, 255),

    cream: new Color(255, 248, 236, 255),
    creamDark: new Color(238, 226, 206, 255),
    ink: new Color(62, 52, 46, 255),
    inkSoft: new Color(104, 78, 59, 255),

    orange: new Color(255, 166, 71, 255),
    orangeDark: new Color(224, 120, 34, 255),
    orangeLight: new Color(255, 198, 132, 255),

    mint: new Color(92, 203, 138, 255),
    mintDark: new Color(60, 166, 104, 255),
    mintLight: new Color(150, 228, 180, 255),

    coral: new Color(242, 107, 94, 255),
    coralDark: new Color(204, 78, 66, 255),

    star: new Color(255, 200, 64, 255),
    starDark: new Color(226, 160, 30, 255),
    starOff: new Color(214, 200, 184, 255),

    wood: new Color(206, 160, 108, 255),
    woodDark: new Color(168, 122, 76, 255),
    woodLight: new Color(226, 186, 136, 255),

    shadow: new Color(60, 44, 32, 46),
    shadowDeep: new Color(60, 44, 32, 80),
    mask: new Color(46, 36, 30, 150),
    white: new Color(255, 255, 255, 255),
};

/** 线性插值两色 */
export function mix(a: Color, b: Color, k: number): Color {
    const t = Math.max(0, Math.min(1, k));
    return new Color(
        Math.round(a.r + (b.r - a.r) * t),
        Math.round(a.g + (b.g - a.g) * t),
        Math.round(a.b + (b.b - a.b) * t),
        Math.round(a.a + (b.a - a.a) * t),
    );
}

/**
 * 绘本风 UI 绘制组件库。所有函数往传入的 Graphics 上画，坐标为设计坐标（左上原点，y 向下）。
 *
 * 性能注意：每帧全量重画，所以纹理用「少量大色块 + 稀疏线条」而不是逐像素。
 */

import { Color, Graphics } from 'cc';
import { DESIGN_W, DESIGN_H, C, mix } from './Palette';

// ==================== 背景 ====================

/**
 * 绘本风背景：天空渐变 → 云 → 远山两层 → 草地三层 → 小花。
 * 上下各外扩 200px，20:9 长屏不会露白。
 * @param t     动画时间（秒），驱动云缓慢漂移
 * @param groundY 地平线 y
 */
export function drawScene(g: Graphics, t: number, groundY: number, deco: string): void {
    const EXT = 200;

    // ---- 天空：24 条色带近似线性渐变 ----
    const bands = 24;
    for (let i = 0; i < bands; i++) {
        const k = i / (bands - 1);
        g.fillColor = mix(C.skyTop, C.skyBot, k);
        g.rect(-EXT, -EXT + ((groundY + EXT) * i) / bands, DESIGN_W + EXT * 2, (groundY + EXT) / bands + 1);
        g.fill();
    }

    // ---- 太阳 / 月亮 ----
    if (deco === 'sun' || deco === 'sunset') {
        const sun = deco === 'sun' ? new Color(255, 244, 190, 255) : new Color(255, 170, 110, 255);
        const halo = deco === 'sun' ? new Color(255, 244, 190, 70) : new Color(255, 170, 110, 70);
        g.fillColor = halo;
        g.circle(318, groundY - 150, 62);
        g.fill();
        g.fillColor = sun;
        g.circle(318, groundY - 150, 40);
        g.fill();
    } else if (deco === 'moon') {
        g.fillColor = new Color(255, 248, 220, 70);
        g.circle(318, groundY - 150, 52);
        g.fill();
        g.fillColor = new Color(255, 248, 220, 255);
        g.circle(318, groundY - 150, 32);
        g.fill();
        g.fillColor = C.skyTop;
        g.circle(330, groundY - 158, 28);
        g.fill();
    }

    // ---- 云：三朵，缓慢横向漂移 ----
    const drift = (t * 4) % (DESIGN_W + 240);
    drawCloud(g, ((60 + drift) % (DESIGN_W + 240)) - 120, groundY - 300, 1.0);
    drawCloud(g, ((250 + drift * 0.6) % (DESIGN_W + 240)) - 120, groundY - 240, 0.72);
    drawCloud(g, ((170 + drift * 1.3) % (DESIGN_W + 240)) - 120, groundY - 356, 0.56);

    // ---- 远山两层（用二次曲线画圆润山脊）----
    g.fillColor = C.hillFar;
    g.moveTo(-EXT, groundY + 4);
    g.lineTo(-EXT, groundY - 34);
    g.quadraticCurveTo(40, groundY - 78, 130, groundY - 40);
    g.quadraticCurveTo(220, groundY - 6, 300, groundY - 52);
    g.quadraticCurveTo(360, groundY - 84, DESIGN_W + EXT, groundY - 40);
    g.lineTo(DESIGN_W + EXT, groundY + 4);
    g.close();
    g.fill();

    g.fillColor = C.hillNear;
    g.moveTo(-EXT, groundY + 4);
    g.lineTo(-EXT, groundY - 10);
    g.quadraticCurveTo(70, groundY - 44, 170, groundY - 14);
    g.quadraticCurveTo(260, groundY + 8, DESIGN_W + EXT, groundY - 26);
    g.lineTo(DESIGN_W + EXT, groundY + 4);
    g.close();
    g.fill();

    // ---- 草地：亮带 + 主体 + 暗带 ----
    g.fillColor = C.grassLight;
    g.rect(-EXT, groundY, DESIGN_W + EXT * 2, 10);
    g.fill();

    g.fillColor = C.grass;
    g.rect(-EXT, groundY + 6, DESIGN_W + EXT * 2, DESIGN_H - groundY + EXT);
    g.fill();

    g.fillColor = C.grassDark;
    g.rect(-EXT, groundY + 96, DESIGN_W + EXT * 2, DESIGN_H - groundY + EXT);
    g.fill();

    // 草地弧形起伏（让草地不是死平的）
    g.fillColor = C.grass;
    g.moveTo(-EXT, groundY + 130);
    g.quadraticCurveTo(120, groundY + 78, 280, groundY + 124);
    g.quadraticCurveTo(360, groundY + 144, DESIGN_W + EXT, groundY + 118);
    g.lineTo(DESIGN_W + EXT, groundY + 200);
    g.lineTo(-EXT, groundY + 200);
    g.close();
    g.fill();

    // ---- 小花：固定伪随机分布，不用 Math.random（避免每帧抖动）----
    for (let i = 0; i < 16; i++) {
        const fx = ((i * 97 + 31) % 360) + 15;
        const fy = groundY + 30 + ((i * 53 + 17) % 200);
        const kind = i % 3;
        g.fillColor = kind === 0 ? C.flowerW : (kind === 1 ? C.flowerY : C.flowerP);
        g.circle(fx, fy, 3.2);
        g.fill();
        g.fillColor = C.flowerY;
        g.circle(fx, fy, 1.3);
        g.fill();
    }

    // ---- 草丛：几簇三角草叶 ----
    for (let i = 0; i < 9; i++) {
        const gx = ((i * 131 + 47) % 350) + 20;
        const gy = groundY + 14 + ((i * 71 + 9) % 170);
        g.fillColor = C.grassDark;
        g.moveTo(gx - 5, gy);
        g.lineTo(gx - 2, gy - 9);
        g.lineTo(gx, gy);
        g.lineTo(gx + 3, gy - 11);
        g.lineTo(gx + 6, gy);
        g.close();
        g.fill();
    }
}

/** 一朵圆润的云（三个圆 + 底部圆角矩形） */
export function drawCloud(g: Graphics, x: number, y: number, s: number): void {
    g.fillColor = C.cloudShade;
    g.roundRect(x - 46 * s, y - 4 * s, 92 * s, 22 * s, 11 * s);
    g.fill();
    g.fillColor = C.cloud;
    g.circle(x - 20 * s, y - 2 * s, 16 * s);
    g.circle(x + 4 * s, y - 10 * s, 22 * s);
    g.circle(x + 26 * s, y - 1 * s, 15 * s);
    g.roundRect(x - 46 * s, y - 6 * s, 92 * s, 20 * s, 10 * s);
    g.fill();
}

// ==================== 纸箱 ====================

/**
 * 质感纸箱。
 * 层次：投影 → 箱体 → 瓦楞竖纹 → 箱口内侧暗部 → 前挡板 → 胶带 → 描边。
 * 选中态：整体上移 6px、投影加深、橙色发光描边 + 四角高光。
 *
 * @param lift 额外上移量（动画用，落位回弹）
 */
export function drawBox(
    g: Graphics, x: number, y: number, w: number, h: number,
    selected: boolean, lift: number = 0,
    canGet: boolean = false, t: number = 0,
): void {
    const R = 10;
    const up = (selected ? 6 : 0) + lift;
    const bx = x, by = y - up;

    // 箱体（无投影：用户要求效果不带阴影）

    // 箱体
    g.fillColor = C.box;
    g.roundRect(bx, by, w, h, R);
    g.fill();

    // 瓦楞竖纹：稀疏细线，只画在箱体中段（上下被箱口和挡板盖住）
    g.strokeColor = new Color(206, 164, 116, 150);
    g.lineWidth = 1;
    const step = w > 56 ? 7 : 5;
    for (let lx = bx + step; lx < bx + w - 2; lx += step) {
        g.moveTo(lx, by + 10);
        g.lineTo(lx, by + h - 10);
    }
    g.stroke();

    // 箱口内侧暗部（顶部一条，表示箱口有深度）
    g.fillColor = C.boxIn;
    g.roundRect(bx + 2, by + 2, w - 4, 9, 6);
    g.fill();

    // 箱口高光
    g.fillColor = C.boxLight;
    g.rect(bx + 4, by + 11, w - 8, 2);
    g.fill();

    // 前挡板（底部深色，猫坐在它后面）
    const foot = Math.max(8, Math.min(12, h * 0.07));
    g.fillColor = C.boxDark;
    g.roundRect(bx, by + h - foot, w, foot, 5);
    g.fill();
    g.fillColor = C.boxDeep;
    g.rect(bx + 2, by + h - foot, w - 4, 2);
    g.fill();

    // 胶带：横跨箱口正中
    const tw = Math.min(w * 0.42, 30);
    g.fillColor = C.tape;
    g.rect(bx + (w - tw) / 2, by + 2, tw, 15);
    g.fill();
    g.strokeColor = C.tapeEdge;
    g.lineWidth = 1;
    g.rect(bx + (w - tw) / 2, by + 2, tw, 15);
    g.stroke();

    // 描边
    g.strokeColor = selected ? C.orange : C.boxEdge;
    g.lineWidth = selected ? 3.5 : 2;
    g.roundRect(bx, by, w, h, R);
    g.stroke();

    // 承接态：紧贴箱体的橙色呼吸描边（不留空隙、无阴影）
    if (canGet) {
        const alpha = 0.55 + Math.sin(t * 6) * 0.25;
        g.strokeColor = new Color(11, 121, 93, Math.round(150 + alpha * 120));
        g.lineWidth = 3;
        g.roundRect(bx - 1.5, by - 1.5, w + 3, h + 3, R + 1);
        g.stroke();
    }
}

/**
 * 一箱归位时的庆祝爆星（借鉴羊了个羊的消除反馈）：扩散光环 + 星星向外飞。
 * @param p 0→1 的进度
 */
export function drawMatchBurst(g: Graphics, cx: number, cy: number, p: number): void {
    if (p <= 0 || p >= 1) return;
    const fade = 1 - p;

    // 扩散光环
    g.strokeColor = new Color(255, 200, 64, Math.round(230 * fade));
    g.lineWidth = 3;
    g.circle(cx, cy, 10 + p * 48);
    g.stroke();

    // 12 颗小星星向外炸开，带一点上抛
    for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const dist = p * (30 + (i % 3) * 12);
        const x = cx + Math.cos(ang) * dist;
        const y = cy + Math.sin(ang) * dist - p * 16;
        const r = (4 + (i % 3) * 1.6) * fade;
        if (r < 0.6) continue;
        const pts: number[] = [];
        for (let k = 0; k < 8; k++) {
            const a = -Math.PI / 2 + (k * Math.PI) / 4;
            const rr = k % 2 === 0 ? r : r * 0.42;
            pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        g.fillColor = i % 3 === 0 ? C.coral : C.star;
        g.moveTo(pts[0], pts[1]);
        for (let k = 2; k < pts.length; k += 2) g.lineTo(pts[k], pts[k + 1]);
        g.close();
        g.fill();
    }
}

// ==================== 按钮 ====================

/**
 * 立体按钮：硬投影 + 本体 + 顶部高光 + 描边。
 * @param pressed 按下态（投影收缩、本体下移）
 * @param disabled 禁用态（去色）
 */
export function drawButton(
    g: Graphics, x: number, y: number, w: number, h: number,
    primary: boolean, pressed: boolean = false, disabled: boolean = false,
): void {
    const r = Math.min(h/2, 29);
    const top = y+(pressed?3:0);
    const base = disabled ? C.creamDark : primary ? new Color(255,184,68) : new Color(255,249,229);
    const edge = disabled ? C.starOff : primary ? new Color(194,90,25) : new Color(194,128,75);
    g.fillColor = C.shadow; g.roundRect(x-1,y+6,w+2,h+1,r);g.fill();
    g.fillColor = edge; g.roundRect(x,y+4,w,h,r);g.fill();
    g.fillColor = primary ? new Color(245,133,37) : new Color(245,210,162);
    g.roundRect(x,top,w,h,r);g.fill();
    g.fillColor=base;g.roundRect(x+1.5,top+1,w-3,h-5,r-2);g.fill();
    g.fillColor = new Color(255,255,255,primary?66:130);
    g.roundRect(x+r*.46,top+3,w-r*.92,h*.36,r*.42);g.fill();
    g.strokeColor=primary ? new Color(255,231,146) : C.white;
    g.lineWidth=1.6;
    g.roundRect(x+2,top+1.5,w-4,h-5,r-2);g.stroke();
}

/** 奶油色浮层 */
export function cloudCard(g:Graphics,x:number,y:number,w:number,h:number,r=22):void {
    g.fillColor=new Color(97,53,22,45);g.roundRect(x,y+4,w,h,r);g.fill();
    g.fillColor=new Color(255,248,228,241);g.roundRect(x,y,w,h,r);g.fill();
    g.strokeColor=new Color(255,255,255,227);g.lineWidth=2;g.roundRect(x+1,y+1,w-2,h-2,r-1);g.stroke();
}

/** 猫爪印，给主页和足迹动画共用。 */
export function drawPaw(g: Graphics, x: number, y: number, r: number, color: Color): void {
    g.fillColor = color;
    g.ellipse(x, y + r * 0.36, r * 0.61, r * 0.46);
    g.fill();
    for (let i = 0; i < 4; i++) {
        const dx = i - 1.5;
        g.ellipse(x + dx * r * 0.5, y + (Math.abs(dx) - 2) * r * 0.4, r * 0.19, r * 0.26);
        g.fill();
    }
}

// ==================== 面板 / 弹层 ====================

/** 奶油面板（弹层、卡片），带硬投影和描边 */
export function drawPanel(g: Graphics, x: number, y: number, w: number, h: number, R: number = 22): void {
    cloudCard(g,x,y,w,h,Math.min(R,h/2));
}

/** 面板顶部装饰条（让弹层不至于一片白） */
export function drawPanelHeader(g: Graphics, x: number, y: number, w: number, color: Color): void {
    g.fillColor = color;
    g.roundRect(x + 14, y + 14, w - 28, 6, 3);
    g.fill();
}

// ==================== 木牌标题 ====================

/**
 * 木牌横幅（关卡名 / 首页标题）。
 * 两根吊绳 + 木板 + 木纹 + 描边。
 */
export function drawSign(g: Graphics, cx: number, cy: number, w: number, h: number): void {
    const x = cx - w / 2, y = cy - h / 2;

    // 吊绳
    g.strokeColor = C.line;
    g.lineWidth = 2;
    g.moveTo(x + 18, y - 14);
    g.lineTo(x + 18, y + 2);
    g.moveTo(x + w - 18, y - 14);
    g.lineTo(x + w - 18, y + 2);
    g.stroke();

    // 投影
    g.fillColor = C.shadow;
    g.roundRect(x, y + 5, w, h, 12);
    g.fill();

    // 木板
    g.fillColor = new Color(127, 74, 46);
    g.roundRect(x, y, w, h, 12);
    g.fill();

    // 木纹（两条浅色横线）
    g.strokeColor = new Color(255, 223, 163, 35);
    g.lineWidth = 2;
    g.moveTo(x + 14, y + h * 0.32);
    g.lineTo(x + w - 20, y + h * 0.32);
    g.moveTo(x + 22, y + h * 0.72);
    g.lineTo(x + w - 14, y + h * 0.72);
    g.stroke();

    // 底部暗边
    g.fillColor = C.woodDark;
    g.roundRect(x, y + h - 5, w, 5, 3);
    g.fill();

    // 描边
    g.strokeColor = C.line;
    g.lineWidth = 2;
    g.roundRect(x, y, w, h, 12);
    g.stroke();

    // 钉子
    g.fillColor = C.line;
    g.circle(x + 18, y + 4, 2.5);
    g.circle(x + w - 18, y + 4, 2.5);
    g.fill();
}

/**
 * 右上角音乐按钮：绘本风「软糖方块」外形 + 常规八分音符（不画猫脸）。
 * 开 = 橙色软糖块 + 白色音符 + 右侧声波随节拍脉动；
 * 关 = 灰色软糖块 + 白色音符 + 斜杠（一眼可辨）。
 * 外形卡通：圆角方块 + 深棕描边 + 左上高光；音符保持常规，辨识度优先。
 */
/** 音乐按钮几何：绘制与点击判定共用同一份，改这里两边同步，不再各写一套常量 */
export interface MusicBtnGeom { half: number; tl: number; tr: number; br: number; bl: number; }
export function musicBtnGeom(r: number): MusicBtnGeom {
    const half = r * 1.04;
    const rr = r * 0.82;
    // 四角半径微差异 → 手绘感「一点点不规则」
    return { half, tl: rr * 1.06, tr: rr * 0.93, br: rr * 1.04, bl: rr * 0.96 };
}

/**
 * 音乐按钮命中判定：与绘制形状同为「圆角方块」。
 * 四边微鼓 <=0.5px 可忽略，按四角圆弧做精确判定：
 * 点方块内任意处触发，方块外一律不触发。
 */
export function hitMusicBtn(r: number, dx: number, dy: number): boolean {
    const g = musicBtnGeom(r);
    const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    if (ax > g.half || ay > g.half) return false;
    // 按象限取对应圆角半径（设计坐标 y 向下）
    const rr = dx < 0 ? (dy < 0 ? g.tl : g.bl) : (dy < 0 ? g.tr : g.br);
    const ex = ax - (g.half - rr), ey = ay - (g.half - rr);
    if (ex <= 0 || ey <= 0) return true;      // 直边区
    return ex * ex + ey * ey <= rr * rr;      // 圆角区
}

export function drawMusicButton(g: Graphics, cx: number, cy: number, r: number, on: boolean, t: number): void {
    const bg = on ? C.orange : new Color(158, 148, 140, 255);
    const geo = musicBtnGeom(r);
    const half = geo.half;
    const tl = geo.tl, tr = geo.tr, br = geo.br, bl = geo.bl;

    // 四边微鼓 → 手绘感，不做成死板的正圆角矩形
    const q = 0.9;
    const softPath = (): void => {
        g.moveTo(cx - half + tl, cy - half);
        g.quadraticCurveTo(cx, cy - half - q * 0.5, cx + half - tr, cy - half); // 上边微鼓
        g.quadraticCurveTo(cx + half, cy - half, cx + half, cy - half + tr);    // 右上圆角
        g.quadraticCurveTo(cx + half + q, cy, cx + half, cy + half - br);       // 右边微鼓
        g.quadraticCurveTo(cx + half, cy + half, cx + half - br, cy + half);    // 右下圆角
        g.quadraticCurveTo(cx, cy + half + q * 0.6, cx - half + bl, cy + half); // 下边微鼓
        g.quadraticCurveTo(cx - half, cy + half, cx - half, cy + half - bl);    // 左下圆角
        g.quadraticCurveTo(cx - half - q, cy, cx - half, cy - half + tl);       // 左边微鼓
        g.quadraticCurveTo(cx - half, cy - half, cx - half + tl, cy - half);    // 左上圆角
        g.close();
    };

    // 胖软糖底板 + 深棕描边（与全页绘本描边统一），不画投影
    g.fillColor = bg;
    softPath();
    g.fill();
    g.strokeColor = C.line;
    g.lineWidth = 4.2;  // 粗边：实心软糖感，不再是细线框
    softPath();
    g.stroke();

    // 左上高光：一小段白色弧，软糖质感（关时更淡）
    g.strokeColor = new Color(255, 255, 255, on ? 190 : 120);
    g.lineWidth = 3;
    g.moveTo(cx - half * 0.56, cy - half * 0.26);
    g.quadraticCurveTo(cx - half * 0.44, cy - half * 0.6, cx - half * 0.06, cy - half * 0.64);
    g.stroke();

    // 白色八分音符：整体加胖（符头更大、符干符尾更粗），静态不旋转
    const white = C.white;
    g.fillColor = white;
    g.circle(cx - 3.9, cy + 5.0, 5.0);
    g.fill();
    g.strokeColor = white;
    g.lineWidth = 3.4;
    g.moveTo(cx + 1.0, cy + 5.0);
    g.lineTo(cx + 1.0, cy - 7.8);
    g.stroke();
    g.lineWidth = 3.6;
    g.moveTo(cx + 1.0, cy - 7.8);
    g.lineTo(cx + 6.2, cy - 5.0);
    g.stroke();

    if (on) {
        // 声波：两条粗弧，随节拍轻微渐隐渐现（不是旋转）
        const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
        g.strokeColor = new Color(255, 255, 255, Math.round(110 + pulse * 145));
        g.lineWidth = 2.6;
        g.moveTo(cx + 7.2, cy - 3);
        g.quadraticCurveTo(cx + 11.0, cy, cx + 7.2, cy + 3);
        g.stroke();
        g.strokeColor = new Color(255, 255, 255, Math.round(70 + pulse * 110));
        g.moveTo(cx + 10.5, cy - 5);
        g.quadraticCurveTo(cx + 15.0, cy, cx + 10.5, cy + 5);
        g.stroke();
    } else {
        // 静音斜杠：粗线贯穿音符，一眼看出关
        g.strokeColor = white;
        g.lineWidth = 3.4;
        g.moveTo(cx - 9, cy + 9);
        g.lineTo(cx + 9, cy - 9);
        g.stroke();
    }
}

// ==================== 进度条 / 星星 ====================

/** 胶囊进度条 */
export function drawBar(g: Graphics, x: number, y: number, w: number, h: number, k: number, color: Color): void {
    const kk = Math.max(0, Math.min(1, k));
    g.fillColor = C.cream;
    g.roundRect(x, y, w, h, h / 2);
    g.fill();
    if (kk > 0.02) {
        g.fillColor = color;
        g.roundRect(x + 2, y + 2, Math.max(h - 4, (w - 4) * kk), h - 4, (h - 4) / 2);
        g.fill();
    }
    g.strokeColor = C.line;
    g.lineWidth = 2;
    g.roundRect(x, y, w, h, h / 2);
    g.stroke();
}

/** 五角星（on=false 时是灰色空心星） */
export function drawStar(g: Graphics, cx: number, cy: number, r: number, on: boolean): void {
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r : r * 0.46;
        pts.push(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
    }
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.close();
    g.fillColor = on ? C.star : C.starOff;
    g.fill();
    g.strokeColor = on ? C.starDark : C.line;
    g.lineWidth = 2;
    g.stroke();
}

// ==================== 气泡 / Toast ====================

/** 吐槽气泡（带小尾巴） */
export function drawBubble(g: Graphics, x: number, y: number, w: number, h: number): void {
    g.fillColor = C.shadow;
    g.roundRect(x, y + 4, w, h, h / 2);
    g.fill();
    g.fillColor = C.cream;
    g.roundRect(x, y, w, h, h / 2);
    g.fill();
    // 尾巴
    g.moveTo(x + 34, y + h - 2);
    g.lineTo(x + 26, y + h + 10);
    g.lineTo(x + 48, y + h - 2);
    g.close();
    g.fill();
    g.strokeColor = C.line;
    g.lineWidth = 2;
    g.roundRect(x, y, w, h, h / 2);
    g.stroke();
}

/**
 * 吐槽开关的小猫表情：开 = 张嘴吐槽（露出小尖牙 + 话泡），关 = 爪子捂嘴。
 * @param on 吐槽是否开启
 * @param t  动画时间，开启时嘴会一张一合
 */
export function drawTauntFace(g: Graphics, cx: number, cy: number, r: number, on: boolean, t: number): void {
    // 耳朵
    g.fillColor = C.starDark;
    g.strokeColor = C.line;
    g.lineWidth = 1.6;
    g.moveTo(cx - r * 0.9, cy - r * 0.5);
    g.lineTo(cx - r * 0.8, cy - r * 1.75);
    g.lineTo(cx - r * 0.1, cy - r * 0.85);
    g.close(); g.fill(); g.stroke();
    g.moveTo(cx + r * 0.9, cy - r * 0.5);
    g.lineTo(cx + r * 0.8, cy - r * 1.75);
    g.lineTo(cx + r * 0.1, cy - r * 0.85);
    g.close(); g.fill(); g.stroke();
    // 内耳
    g.fillColor = C.flowerP;
    g.moveTo(cx - r * 0.72, cy - r * 0.72);
    g.lineTo(cx - r * 0.66, cy - r * 1.45);
    g.lineTo(cx - r * 0.28, cy - r * 0.9);
    g.close(); g.fill();
    g.moveTo(cx + r * 0.72, cy - r * 0.72);
    g.lineTo(cx + r * 0.66, cy - r * 1.45);
    g.lineTo(cx + r * 0.28, cy - r * 0.9);
    g.close(); g.fill();
    // 脸
    g.fillColor = C.star;
    g.circle(cx, cy, r);
    g.fill();
    g.strokeColor = C.line;
    g.lineWidth = 1.6;
    g.circle(cx, cy, r);
    g.stroke();
    // 眼睛：开 = 笑眯眼（两条弯线），关 = 圆点眼 + 斜眼
    g.strokeColor = C.line;
    g.lineWidth = 1.8;
    if (on) {
        g.moveTo(cx - r * 0.55, cy - r * 0.15);
        g.quadraticCurveTo(cx - r * 0.32, cy - r * 0.42, cx - r * 0.1, cy - r * 0.15);
        g.stroke();
        g.moveTo(cx + r * 0.1, cy - r * 0.15);
        g.quadraticCurveTo(cx + r * 0.32, cy - r * 0.42, cx + r * 0.55, cy - r * 0.15);
        g.stroke();
    } else {
        g.fillColor = C.line;
        g.circle(cx - r * 0.38, cy - r * 0.12, 1.7); g.fill();
        g.circle(cx + r * 0.38, cy - r * 0.12, 1.7); g.fill();
    }
    // 腮红
    g.fillColor = new Color(255, 150, 150, 150);
    g.circle(cx - r * 0.78, cy + r * 0.12, r * 0.22); g.fill();
    g.circle(cx + r * 0.78, cy + r * 0.12, r * 0.22); g.fill();
    // 鼻子
    g.fillColor = C.coral;
    g.moveTo(cx - r * 0.14, cy + r * 0.2);
    g.lineTo(cx + r * 0.14, cy + r * 0.2);
    g.lineTo(cx, cy + r * 0.38);
    g.close(); g.fill();

    if (on) {
        // 张嘴吐槽：一张一合，露出小尖牙
        const open = 0.5 + 0.5 * Math.sin(t * 4.5);
        const mh = 2.5 + open * 3.5;
        g.fillColor = C.line;
        g.roundRect(cx - r * 0.34, cy + r * 0.42, r * 0.68, mh, 2);
        g.fill();
        g.fillColor = C.coral;
        g.roundRect(cx - r * 0.2, cy + r * 0.42 + mh * 0.55, r * 0.4, mh * 0.45, 1.5);
        g.fill();
        // 右上角话泡两点
        g.fillColor = C.cream;
        g.circle(cx + r * 1.15, cy - r * 0.85, 2.2); g.fill();
        g.circle(cx + r * 1.55, cy - r * 1.25, 3.2); g.fill();
    } else {
        // 捂嘴：一只小爪子盖在嘴上（肉垫朝下）
        g.fillColor = C.cream;
        g.strokeColor = C.line;
        g.lineWidth = 1.4;
        g.ellipse(cx, cy + r * 0.62, r * 0.52, r * 0.36);
        g.fill(); g.stroke();
        g.fillColor = C.flowerP;
        g.circle(cx - r * 0.22, cy + r * 0.66, 1.5); g.fill();
        g.circle(cx, cy + r * 0.76, 1.7); g.fill();
        g.circle(cx + r * 0.22, cy + r * 0.66, 1.5); g.fill();
    }
}

/** 底部 Toast（深色胶囊） */
export function drawToastBox(g: Graphics, w: number, y: number): void {
    const h = 42;
    g.fillColor = new Color(46, 36, 30, 215);
    g.roundRect((DESIGN_W - w) / 2, y, w, h, 21);
    g.fill();
}

// ==================== 庆祝动效 ====================

/**
 * 彩带 + 星星庆祝（通关时画在弹层上）。
 * @param p 进度 0..1
 */
export function drawConfetti(g: Graphics, p: number): void {
    if (p <= 0 || p >= 1) return;
    const cols = [C.orange, C.mint, C.star, C.coral, C.flowerP, C.white];
    for (let i = 0; i < 46; i++) {
        const seed = i * 37.7;
        const x0 = ((i * 53 + 11) % 360) + 15;
        const spread = (((i * 29) % 60) - 30);
        const fall = p * (560 + ((i * 41) % 200));
        const x = x0 + spread * p;
        const y = -20 + fall;
        if (y > DESIGN_H) continue;
        const rot = seed + p * 9;
        const sw = 5 + (i % 4);
        g.fillColor = cols[i % cols.length];
        g.moveTo(x + Math.cos(rot) * sw, y + Math.sin(rot) * sw);
        g.lineTo(x - Math.sin(rot) * sw * 0.6, y + Math.cos(rot) * sw * 0.6);
        g.lineTo(x - Math.cos(rot) * sw, y - Math.sin(rot) * sw);
        g.lineTo(x + Math.sin(rot) * sw * 0.6, y - Math.cos(rot) * sw * 0.6);
        g.close();
        g.fill();
    }
}

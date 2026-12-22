/**
 * 生成 UI 预览页：把 Painter.ts / Palette.ts 的真实绘制逻辑 1:1 复刻到 Canvas 2D。
 *
 * 做法：用 node 的类型剥离直接加载 .ts，拿到函数对象后用 toString() 内联进 HTML，
 * 保证预览与游戏内是同一份绘制代码（不是手抄的近似版）。
 *
 * 用法：node tools/build_ui_preview.mjs
 * 产物：docs/ui-preview.html（浏览器直接打开）
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { pathToFileURL } from 'node:url';

const MOD = path.join(ROOT, 'assets', 'scripts', 'game');
const modUrl = (f) => pathToFileURL(path.join(MOD, f)).href;

// ---- 1) 加载 Palette.ts，得到色阶 ----
const pal = await import(modUrl('Palette.ts'));
const C = pal.C;
const DESIGN_W = pal.DESIGN_W;
const DESIGN_H = pal.DESIGN_H;

// ---- 2) 加载 Painter.ts ----
const painter = await import(modUrl('Painter.ts'));
const FN_NAMES = [
    'drawScene', 'drawCloud', 'drawBox', 'drawButton', 'drawPanel', 'drawPanelHeader',
    'drawSign', 'drawBar', 'drawStar', 'drawBubble', 'drawToastBox', 'drawConfetti',
    'drawMusicButton', 'drawMatchBurst', 'drawTauntFace',
];

const fnSrc = FN_NAMES.map((n) => {
    const f = painter[n];
    if (typeof f !== 'function') throw new Error('Painter 缺少导出: ' + n);
    // toString() 可能带也可能不带 "function" 关键字，统一剥掉再补回，保证函数名正确
    return 'function ' + f.toString().replace(/^function\s+/, '') + '\n';
}).join('\n');

// mix 需要单独导出
const mixSrc = 'function ' + pal.mix.toString().replace(/^function\s+/, '') + '\n';

// ---- 3) 序列化色阶 ----
const colorObj = (c) => `{r:${c.r},g:${c.g},b:${c.b},a:${c.a}}`;
const C_SRC = 'const C = {\n' + Object.keys(C).map((k) => `  ${k}: ${colorObj(C[k])},`).join('\n') + '\n};\n';

const html = `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<title>流浪小猫回家 · UI 重画预览</title>
<style>
  body { margin:0; padding:20px; background:#2A2420; font-family:"Microsoft YaHei",sans-serif; color:#E8DCC8; }
  h2 { font-size:15px; margin:18px 0 8px; font-weight:600; }
  .row { display:flex; gap:18px; flex-wrap:wrap; align-items:flex-start; }
  .card { background:#3A322C; border-radius:10px; padding:10px; }
  .card canvas { display:block; border-radius:6px; background:#fff; }
  .cap { font-size:12px; margin-top:6px; opacity:.8; }
</style>
</head>
<body>
<h2>UI 重画预览（1:1 复刻 Painter.ts 真实绘制逻辑，390×780）</h2>
<div class="row" id="root"></div>

<script>
// ====== 色阶与尺寸（来自 Palette.ts）======
const DESIGN_W = ${DESIGN_W};
const DESIGN_H = ${DESIGN_H};
class Color { constructor(r,g,b,a=255){this.r=r;this.g=g;this.b=b;this.a=a;} }
${C_SRC}
${mixSrc}

// ====== 绘制组件（来自 Painter.ts，toString 内联）======
${fnSrc}

// ====== Graphics → Canvas2D 适配器 ======
function makeG(ctx) {
  const css = (c) => \`rgba(\${c.r},\${c.g},\${c.b},\${c.a/255})\`;
  return {
    set fillColor(v){ this._f = css(v); },
    set strokeColor(v){ this._s = css(v); },
    set lineWidth(v){ this._w = v; },
    moveTo(x,y){ ctx.moveTo(x,y); },
    lineTo(x,y){ ctx.lineTo(x,y); },
    quadraticCurveTo(a,b,c,d){ ctx.quadraticCurveTo(a,b,c,d); },
    close(){ ctx.closePath(); },
    circle(x,y,r){ ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); },
    ellipse(x,y,rx,ry){ ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2); },
    rect(x,y,w,h){ ctx.beginPath(); ctx.rect(x,y,w,h); },
    roundRect(x,y,w,h,r){ ctx.beginPath(); ctx.roundRect(x,y,w,h,Math.max(0,r)); },
    fill(){ ctx.fillStyle=this._f; ctx.fill(); ctx.beginPath(); },
    stroke(){ ctx.strokeStyle=this._s; ctx.lineWidth=this._w; ctx.stroke(); ctx.beginPath(); },
  };
}

// ====== 文字（对应游戏里的 Label）======
function text(ctx, s, x, y, size, color, bold, align) {
  ctx.font = (bold ? 'bold ' : '') + size + 'px "Microsoft YaHei",sans-serif';
  ctx.fillStyle = \`rgba(\${color.r},\${color.g},\${color.b},\${color.a/255})\`;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

// ====== 猫贴图（真实贴图文件）======
const CAT_DIR = '../assets/resources/cats/';
const imgs = {};
const loads = [];
for (let i = 1; i <= 14; i++) {
  const im = new Image();
  imgs[i] = im;
  loads.push(new Promise((res) => { im.onload = res; im.onerror = res; im.src = CAT_DIR + 'cat' + String(i).padStart(2, '0') + '.png'; }));
}
const FACE_CY = 0.62, SCALE = 1.15;
function cat(ctx, id, x, y, r) {
  const im = imgs[((id - 1) % 14) + 1];
  if (!im || !im.complete || !im.naturalWidth) return;
  const d = r * 2 * SCALE;
  ctx.drawImage(im, x - d / 2, (y - (FACE_CY - 0.5) * d) - d / 2, d, d);
}

// 错误可见化：出问题直接显示在页面上
window.addEventListener('error', (e) => {
  const d = document.createElement('pre');
  d.style.cssText = 'color:#FF9F45;padding:16px;white-space:pre-wrap;font-size:13px';
  d.textContent = '脚本错误: ' + e.message + '\\n' + (e.error && e.error.stack ? e.error.stack : '');
  document.body.appendChild(d);
});

// ====== 页面容器 ======
const root = document.getElementById('root');
function addPanel(title, drawFn) {
  const card = document.createElement('div');
  card.className = 'card';
  const cv = document.createElement('canvas');
  cv.width = DESIGN_W; cv.height = DESIGN_H;
  card.appendChild(cv);
  const cap = document.createElement('div');
  cap.className = 'cap'; cap.textContent = title;
  card.appendChild(cap);
  root.appendChild(card);
  const ctx = cv.getContext('2d');
  drawFn(ctx);
}

// 先同步渲染一次（图片未到就跳过猫），图片全部到位后再重画
renderAll();
Promise.all(loads).then(renderAll);
setTimeout(renderAll, 800);

function renderAll() {
  root.innerHTML = '';

  // ---------- ① 首页 ----------
  addPanel('① 首页（开场结束态）', (ctx) => {
    const g = makeG(ctx);
    drawScene(g, 3.0, 500, 'sun');
    drawSign(g, DESIGN_W / 2, 118, 300, 66);
    text(ctx, '流浪小猫回家', DESIGN_W / 2, 118, 30, C.cream, true);
    text(ctx, '周一，先把小猫安顿好', DESIGN_W / 2, 168, 14, C.ink, true);
    drawSign(g, DESIGN_W / 2, 262, 250, 136);
    text(ctx, '猫屋', DESIGN_W / 2, 216, 14, C.woodDark, true);
    text(ctx, '还空着，通关后来领养', DESIGN_W / 2, 272, 13, C.woodDark, false);
    // 主次分明：大主按钮 + 两个小角标
    drawButton(g, DESIGN_W / 2 - 140, 420, 280, 72, true);
    text(ctx, '开始游戏', DESIGN_W / 2, 456, 19, C.white, true);
    // 左下：第二关角标
    drawButton(g, 26, 528, 148, 42, false);
    drawSign(g, 47, 549, 24, 20);
    text(ctx, '第二关', 68, 542, 12, C.inkSoft, false, 'left');
    text(ctx, '每日挑战', 68, 558, 14, C.ink, true, 'left');
    // 右下：吐槽角标
    drawButton(g, DESIGN_W - 174, 528, 148, 42, false);
    drawTauntFace(g, DESIGN_W - 148, 549, 15, true, 0);
    text(ctx, '小猫吐槽', DESIGN_W - 82, 549, 14, C.ink, true);
  });

  // ---------- ② 首页（开场进行中）----------
  addPanel('② 首页（开场 1.5 秒：木牌已落、按钮上滑中）', (ctx) => {
    const g = makeG(ctx);
    drawScene(g, 1.5, 500, 'sun');
    drawSign(g, DESIGN_W / 2, 118, 300, 66);
    text(ctx, '流浪小猫回家', DESIGN_W / 2, 118, 30, C.cream, true);
    drawSign(g, DESIGN_W / 2, 232 + 40, 250, 132);
    text(ctx, '猫屋', DESIGN_W / 2, 236, 14, C.woodDark, true);
    drawButton(g, DESIGN_W / 2 - 120, 400 + 60, 240, 60, true);
    text(ctx, '开始游戏', DESIGN_W / 2, 490, 17, C.white, true);
    // 蹦跳中的小猫
    cat(ctx, 1, 120, 548 - 30, 20);
    cat(ctx, 3, 60, 548 - 12, 20);
    text(ctx, '点击屏幕跳过', DESIGN_W / 2, 700, 12, C.inkSoft, false);
  });

  // ---------- ③ 关卡页（5 列）----------
  addPanel('③ 关卡页 · 5 列（第一关）', (ctx) => {
    const g = makeG(ctx);
    drawScene(g, 3.0, 500, 'sun');
    // 顶部信息区
    drawButton(g, 26, 26, 62, 36, false);
    text(ctx, '返回', 57, 44, 15, C.ink, true);
    drawSign(g, DESIGN_W / 2 + 26, 42, 196, 40);
    text(ctx, '第一关 · 楼下花坛', DESIGN_W / 2 + 26, 42, 16, C.cream, true);
    drawBar(g, 88, 76, 216, 16, 0.9, C.mint);
    text(ctx, '剩 18 步', DESIGN_W / 2 + 26, 84, 11, C.ink, true);
    drawStar(g, 100, 106, 9, true); drawStar(g, 122, 106, 9, true); drawStar(g, 144, 106, 9, true);
    text(ctx, '最优 8 步三星', 156, 106, 11, C.inkSoft, false, 'left');

    // 纸箱 + 猫
    const cols = 5, margin = 14, gap = 8;
    const bw = (DESIGN_W - margin * 2 - gap * (cols - 1)) / cols;
    const slotH = 40, pad = 7, foot = 4, cap = 4, r = 18;
    const bh = cap * slotH + pad * 2 + foot;
    const tubes = [[1,1,1,2],[3,3,1,1],[],[3],[2,2,2]];
    for (let i = 0; i < 5; i++) {
      const bx = margin + i * (bw + gap), by = 170;
      drawBox(g, bx, by, bw, bh, i === 0, 0);
      for (let k = 0; k < tubes[i].length; k++) {
        cat(ctx, tubes[i][k], bx + bw / 2, by + bh - foot - pad - r - k * slotH, r);
      }
    }
    // 进度
    text(ctx, '回家 0 / 3', 24, 434, 15, C.ink, true, 'left');
    drawBar(g, 130, 427, 130, 14, 0, C.mint);
    // 底部按钮
    drawButton(g, 20, 498, 104, 46, false); text(ctx, '撤销', 72, 521, 15, C.ink, true);
    drawButton(g, 140, 498, 110, 46, false); text(ctx, '重来', 195, 521, 15, C.ink, true);
    drawButton(g, 266, 498, 104, 46, false); text(ctx, '打乱 ×1', 318, 521, 15, C.ink, true);
  });

  // ---------- ④ 关卡页（8 列 + 选中态）----------
  addPanel('④ 关卡页 · 8 列（第二关每日挑战，选中态 + 吐槽气泡）', (ctx) => {
    const g = makeG(ctx);
    drawScene(g, 3.0, 500, 'sun');
    drawButton(g, 26, 26, 62, 36, false);
    text(ctx, '返回', 57, 44, 15, C.ink, true);
    drawSign(g, DESIGN_W / 2 + 26, 42, 196, 40);
    text(ctx, '每日挑战 · 深巷纸箱堆', DESIGN_W / 2 + 26, 42, 16, C.cream, true);
    drawBar(g, 88, 76, 216, 16, 0.2, C.coral);
    text(ctx, '剩 4 步', DESIGN_W / 2 + 26, 84, 11, C.ink, true);
    drawStar(g, 100, 106, 9, true); drawStar(g, 122, 106, 9, false); drawStar(g, 144, 106, 9, false);
    text(ctx, '最优 45 步三星', 156, 106, 11, C.inkSoft, false, 'left');
    text(ctx, '今日剩 3 次', DESIGN_W - 14, 106, 11, C.inkSoft, false, 'right');

    const cols = 8, margin = 10, gap = 6;
    const bw = (DESIGN_W - margin * 2 - gap * (cols - 1)) / cols;
    const slotH = 28, pad = 7, foot = 4, cap = 4, r = 13;
    const bh = cap * slotH + pad * 2 + foot;
    const order = [1,2,3,4,5,6,7,8,9,10,11,12,13,14];
    for (let i = 0; i < 16; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const bx = margin + col * (bw + gap), by = 108 + row * (bh + 48);
      const sel = i === 3;
      drawBox(g, bx, by, bw, bh, sel, 0);
      const n = [4,3,4,2,4,1,3,4][i % 8];
      for (let k = 0; k < n; k++) {
        cat(ctx, order[i % 14], bx + bw / 2, by + bh - foot - pad - r - k * slotH - (sel ? 6 : 0), r);
      }
    }
    drawBubble(g, 20, 112, DESIGN_W - 40, 42);
    cat(ctx, 1, 48, 133, 14);
    text(ctx, '就这？再想想吧', DESIGN_W / 2 + 14, 133, 13, C.ink, false);
    text(ctx, '回家 2 / 14', 24, 452, 15, C.ink, true, 'left');
    drawBar(g, 130, 445, 130, 14, 2 / 14, C.mint);
    drawButton(g, 20, 516, 104, 46, false); text(ctx, '撤销', 72, 539, 15, C.ink, true);
    drawButton(g, 140, 516, 110, 46, false); text(ctx, '重来', 195, 539, 15, C.ink, true);
    drawButton(g, 266, 516, 104, 46, false); text(ctx, '打乱 ×2', 318, 539, 15, C.ink, true);
    // 一键通关（体验用，仅第二关）
    drawButton(g, DESIGN_W / 2 - 110, 576, 220, 44, true);
    text(ctx, '一键通关 · 看后续', DESIGN_W / 2, 598, 17, C.white, true);
  });

  // ---------- ⑤ 通关弹层 ----------
  addPanel('⑤ 通关弹层（彩带 + 星星弹出）', (ctx) => {
    const g = makeG(ctx);
    drawScene(g, 3.0, 500, 'sun');
    ctx.fillStyle = 'rgba(46,36,30,0.59)';
    ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
    drawConfetti(g, 0.45);
    drawPanel(g, 45, 214, 300, 336);
    drawPanelHeader(g, 45, 214, 300, C.orange);
    text(ctx, '小猫到家啦！', DESIGN_W / 2, 262, 26, C.ink, true);
    drawStar(g, DESIGN_W / 2 - 44, 314, 17, true);
    drawStar(g, DESIGN_W / 2, 314, 17, true);
    drawStar(g, DESIGN_W / 2 + 44, 314, 17, true);
    text(ctx, '用了 12 步，最优 8 步', DESIGN_W / 2, 358, 15, C.inkSoft, false);
    text(ctx, '还行吧，勉强及格', DESIGN_W / 2, 390, 14, C.ink, false);
    drawButton(g, 80, 430, 230, 50, true); text(ctx, '下一关', 195, 455, 17, C.white, true);
    drawButton(g, 80, 492, 230, 44, false); text(ctx, '再玩一次', 195, 514, 15, C.ink, true);
  });

  // ---------- ⑥ 失败弹层 + 领养页 ----------
  addPanel('⑥ 失败弹层', (ctx) => {
    const g = makeG(ctx);
    drawScene(g, 3.0, 500, 'sun');
    ctx.fillStyle = 'rgba(46,36,30,0.59)';
    ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
    drawPanel(g, 45, 226, 300, 304);
    drawPanelHeader(g, 45, 226, 300, C.coral);
    text(ctx, '步数用完了', DESIGN_W / 2, 274, 26, C.ink, true);
    text(ctx, '还有 5 箱没到家', DESIGN_W / 2, 316, 15, C.inkSoft, false);
    text(ctx, '就这？我都替你着急', DESIGN_W / 2, 348, 14, C.ink, false);
    drawButton(g, 80, 392, 230, 50, true); text(ctx, '看广告 +10 步（剩 3 次）', 195, 417, 17, C.white, true);
    drawButton(g, 80, 454, 230, 46, false); text(ctx, '重来', 195, 477, 15, C.ink, true);
  });

  addPanel('⑦ 领养页', (ctx) => {
    const g = makeG(ctx);
    drawScene(g, 3.0, 500, 'sun');
    drawButton(g, 26, 26, 62, 36, false);
    text(ctx, '返回', 57, 44, 15, C.ink, true);
    drawSign(g, DESIGN_W / 2 + 26, 42, 196, 40);
    text(ctx, '选一只带回家', DESIGN_W / 2 + 26, 42, 16, C.cream, true);
    for (let i = 0; i < 14; i++) {
      const col = i % 5, row = Math.floor(i / 5);
      const x = 48 + col * 73, y = 190 + row * 92;
      ctx.fillStyle = 'rgba(60,44,32,0.18)';
      ctx.beginPath(); ctx.arc(x, y + 4, 33, 0, Math.PI * 2); ctx.fill();
      const sel = i === 5;
      ctx.fillStyle = sel ? 'rgba(255,198,132,1)' : 'rgba(255,248,236,1)';
      ctx.beginPath(); ctx.arc(x, y, 33, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = sel ? 'rgba(224,120,34,1)' : 'rgba(74,59,50,1)';
      ctx.lineWidth = sel ? 3.5 : 2;
      ctx.stroke();
      cat(ctx, i + 1, x, y, 24);
    }
    text(ctx, '三花猫 · 默认叫「小三」', DESIGN_W / 2, 486, 15, C.ink, true);
    drawButton(g, DESIGN_W / 2 - 110, 520, 220, 52, true); text(ctx, '带它回家', DESIGN_W / 2, 546, 17, C.white, true);
  });

  // ---------- ⑧ 组件拆解 ----------
  addPanel('⑧ 组件拆解（纸箱四态 / 按钮四态 / 星 / 进度条）', (ctx) => {
    const g = makeG(ctx);
    ctx.fillStyle = '#EAF3E4'; ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
    text(ctx, '纸箱：常态 / 选中 / 落位回弹', DESIGN_W / 2, 30, 14, C.ink, true);
    drawBox(g, 20, 50, 70, 150, false, 0);
    drawBox(g, 110, 50, 70, 150, true, 0);
    drawBox(g, 200, 50, 70, 150, false, 5);
    drawBox(g, 290, 50, 70, 150, false, 0);
    cat(ctx, 1, 55, 190, 18); cat(ctx, 3, 145, 184, 18); cat(ctx, 5, 235, 190, 18); cat(ctx, 2, 325, 190, 18);

    text(ctx, '按钮：主 / 次 / 按下 / 禁用', DESIGN_W / 2, 240, 14, C.ink, true);
    drawButton(g, 20, 258, 160, 52, true);
    drawButton(g, 200, 258, 160, 52, false);
    drawButton(g, 20, 328, 160, 52, true, true);
    drawButton(g, 200, 328, 160, 52, false, false, true);

    text(ctx, '星星 / 进度条 / 气泡 / Toast', DESIGN_W / 2, 412, 14, C.ink, true);
    drawStar(g, 60, 440, 16, true); drawStar(g, 100, 440, 16, true); drawStar(g, 140, 440, 16, false);
    drawBar(g, 180, 432, 180, 16, 0.7, C.mint);
    drawBar(g, 180, 456, 180, 16, 0.15, C.coral);
    drawBubble(g, 20, 490, DESIGN_W - 40, 42);
    cat(ctx, 1, 48, 511, 14);
    text(ctx, '就这？再想想吧', DESIGN_W / 2 + 14, 511, 13, C.ink, false);
    drawToastBox(g, 220, 560);
    text(ctx, '加 10 步', DESIGN_W / 2, 581, 14, C.white, true);
    drawSign(g, DESIGN_W / 2, 660, 300, 66);
    text(ctx, '流浪小猫回家', DESIGN_W / 2, 660, 30, C.cream, true);
  });

  // ---------- ⑧ 吐槽开关：开 / 关 两种猫脸 ----------
  addPanel('⑧ 吐槽开关表情（开=吐槽猫 / 关=捂嘴猫）', (ctx) => {
    const g = makeG(ctx);
    drawButton(g, 20, 60, 160, 60, false);
    drawTauntFace(g, 55, 90, 19, true, 0);
    text(ctx, '小猫吐槽（开）', 130, 90, 14, C.ink, true);
    drawButton(g, 210, 60, 160, 60, false);
    drawTauntFace(g, 245, 90, 19, false, 0);
    text(ctx, '小猫吐槽（关）', 320, 90, 14, C.ink, true);
  });

  // ---------- ⑨ 音乐按钮：常规音符（开=声波 / 关=斜杠）----------
  addPanel('⑨ 音乐按钮（开=橙底声波 / 关=灰底斜杠）', (ctx) => {
    const g = makeG(ctx);
    drawMusicButton(g, 70, 80, 34, true, 0.45);
    text(ctx, '音乐开 · 橙底+声波', 140, 80, 14, C.ink, true);
    drawMusicButton(g, 70, 160, 34, false, 0);
    text(ctx, '音乐关 · 灰底+斜杠', 140, 160, 14, C.ink, true);
  });
}
</script>
</body>
</html>
`;

const out = path.join(ROOT, 'docs', 'ui-preview.html');
fs.writeFileSync(out, html);
console.log('已生成', out, '(' + (html.length / 1024).toFixed(1) + ' KB)');

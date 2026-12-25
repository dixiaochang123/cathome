import { createRoom } from '../core/CatRoom';
/**
 * 流浪小猫回家 —— 主控制器
 *
 * 玩法移植自甲方 demo 的 js/core.js，绘制改用 Cocos Graphics + Label。
 * 当前处于「方案 C 第一阶段」：玩法已完整对齐甲方，UI 为功能完整但未经美化的临时版，
 * UI 重画阶段会按新规格整体替换绘制部分。
 *
 * 坐标约定：设计分辨率 390x780，左上原点，y 向下。
 */

import {
    _decorator, Component, Node, Graphics, UITransform, Label, Color,
    Vec3, EventTouch, input, Input, sys, view, ResolutionPolicy, director, game, Game,
    AudioSource, AudioClip, resources, Sprite, SpriteFrame, assetManager, ImageAsset, Texture2D,
} from 'cc';
import { LevelData, Storage, pickL1, pickL2 } from '../core/Levels';
import { canPour, pourCount, isSolved, isMono, legalMoves, solve, Tubes } from '../core/SortSolver';
import { pick as pickLine, LINES } from '../core/Taunts';
import { forDate, dayKey, DailyTheme } from '../core/DailyThemes';
import { DESIGN_W, DESIGN_H, PAL, buildLayout, slotPos, GridLayout } from './Theme';
import { drawCat, drawHouse, hex, byId } from './CatPainter';
import { Panorama, Resident, roomWidth } from './CatWorld';
import { CatScenes } from './CatScenes';
import { CatSprites } from './CatSprites';
import { C } from './Palette';
import { TAUNT_ON_UUID, TAUNT_OFF_UUID } from './TauntFaceUuids';
import { setupPlatform, checkPrivacy, getSafeAreaPx, readAuthorizedProfile, requestUserProfile, cancelUserProfile } from '../platform/WechatPlatform';
import {
    drawScene, drawBox, drawButton, drawPanel, cloudCard, drawPanelHeader, drawSign,
    drawBar, drawStar, drawBubble, drawToastBox, drawConfetti, drawMusicButton, drawMatchBurst, drawTauntFace,
    hitMusicBtn, drawPaw,
} from './Painter';

const { ccclass } = _decorator;

// ==================== 数值（与甲方 demo 一致） ====================

/** 每次广告加的步数 */
const AD_STEPS = 10;
/** 每关最多看几次广告：超过 3 次说明方向错了，重来比继续刷广告体验更好 */
const AD_MAX = 3;
/** 测试模拟广告时长（秒），正式激励视频一般 15–30 秒 */
const TEST_AD_SEC = 5;

/** 每天免费挑战次数（只管第二关；第一关是上手关，不限次） */
const FREE_TRIES = 3;
/** 看一次广告加几次 */
const AD_TRIES = 1;
/** 转发一次加几次 */
const SHARE_TRY = 1;
/** 每天最多靠转发拿几次 */
const SHARE_MAX = 3;
/** 与云端合并时逐项取较大值的累计计数 */
const FIELDS = ['entries', 'grants', 'ads', 'shares'];

const STORE = 'cat-home-adoptions';
const STORE_MUTE = 'cat-home-mute';
const STORE_BGM = 'cat-home-bgm';
const STORE_DAILY = 'cat-home-daily';

type Scene = 'title' | 'level' | 'adopt' | 'room';

interface Btn {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

interface AdoptedCat {
    coat: number;
    name: string;
    at: number;
}

interface DailyState {
    date: string;
    entries: number;
    grants: number;
    ads: number;
    shares: number;
    cleared: boolean;
    clearedAt?: number;
}

interface HistoryEntry {
    swaps: number;
    scouts: number;
    taunt: { fired: number; nextAt: number; armed: boolean };
    tubes: Tubes;
    moves: number;
    shuffles: number;
}

interface Bubble {
    text: string;
    kind: string;
    since: number;
    until: number;
}

/** 平台无关的本地存档：Cocos 用 sys.localStorage 实现 */
const storage: Storage = {
    get(k: string): string | null {
        try { return sys.localStorage.getItem(k); } catch (e) { return null; }
    },
    set(k: string, v: string): void {
        try { sys.localStorage.setItem(k, v); } catch (e) { /* 隐私模式下忽略 */ }
    },
};

function isDoneTube(t: number[], cap: number): boolean {
    return t.length === cap && isMono(t);
}

/**
 * 打乱的一步洗牌（纯函数）。
 * 已归位的箱子不动；各箱猫数不变，所以空箱数不变；
 * 洗出来的局面必须和原来不同、不白送一箱。是否有解由调用方用求解器验证。
 */
function shuffleOnce(tubes: Tubes, cap: number): Tubes | null {
    const idx: number[] = [];
    const pool: number[] = [];
    for (let i = 0; i < tubes.length; i++) {
        if (tubes[i].length && !isDoneTube(tubes[i], cap)) {
            idx.push(i);
            for (const c of tubes[i]) pool.push(c);
        }
    }
    if (idx.length < 2) return null;
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
    }
    const out: Tubes = tubes.map((t) => t.slice());
    let p = 0;
    for (const i of idx) {
        const n = tubes[i].length;
        const nt: number[] = [];
        for (let k = 0; k < n; k++) nt.push(pool[p++]);
        out[i] = nt;
    }
    if (JSON.stringify(out) === JSON.stringify(tubes)) return null;
    for (const i of idx) if (isDoneTube(out[i], cap)) return null;
    return out;
}

@ccclass('StrayCatGame')
export class StrayCatGame extends Component {
    // ---------- 状态 ----------
    private scene: Scene = 'title';
    private room = createRoom(storage);
    private roomPanel = 'home';
    private hostUntil = 0;
    private visitor = false;
    private ball: {from:number; x:number; y:number; at:number} | null = null;
    private roomIndex = 0;
    private visiting = '';
    private networking = false;
    private cloudReady = false;
    private profileError = '';
    /** 首次头像昵称引导弹层是否正在显示（显示期间拦截所有游戏内点击） */
    private profileOnboarding = false;
    private li = 0;
    private boards: LevelData[] = [];
    private stage = 0;
    private previewingBoards = false;
    private swaps = 2;
    private scouts = 2;
    private swapping = false;
    private hint: { from: number; to: number; until: number } | null = null;
    private catTaps = 0;
    private get starGoals(): number[] {
        return [0, 1].map(i => this.boards.reduce((sum, board) => sum + board.stars[i], 0));
    }
    private level: LevelData | null = null;
    private tubes: Tubes = [];
    private cap = 4;
    private layout: GridLayout | null = null;
    private selected = -1;
    private history: HistoryEntry[] = [];
    private moves = 0;
    private shuffles = 0;
    private stuck = false;

    private anim: { c: number; n: number; x0: number; y0: number; x1: number; y1: number; t0: number; dur: number; to: number } | null = null;
    /** 一箱归位时的爆星（羊了个羊式正反馈） */
    private celebrate: { x: number; y: number; t0: number } | null = null;
    private shakeI = -1;
    private shakeT = -9;
    private toast = '';
    private toastUntil = 0;
    private win: { stars: number; moves: number; line: string } | null = null;

    private pick = -1;
    private cats: AdoptedCat[] = [];
    private buttons: Btn[] = [];
    private adoptPos: { x: number; y: number }[] = [];
    private t = 0;
    private t0 = 0;
    private dayAt = -9;

    private shuffling = false;
    private bubble: Bubble | null = null;
    private taunt = { fired: 0, nextAt: 0, armed: false };
    private mute = false;
    /** 当前按下的按钮 id（按下 0.12 秒内显示按下态） */
    private pressedId = '';
    private pressedUntil = 0;
    /** 每个箱子最近一次「有猫落进来」的时间，用于落位回弹 */
    private boxHitT: number[] = [];
    /** 通关弹层出现的时间，用于星星逐颗弹出与彩带 */
    private winAt = -9;
    /** 上次画背景的时间（云朵漂移不需要每帧重画） */
    private lastSceneDraw = 0;
    /** 每次加载游戏时播放一次。返回首页复用当前场景，-1 表示播放结束。 */
    private introT = 0;
    private introPrivacyPending = false;
    private introHidden = false;
    private introWarmup = 0.55;
    private hideIntroClock(): void { this.introHidden = true; }
    private showIntroClock(): void { this.introHidden = false; }
    /** 开场时长（秒） */
    private static readonly INTRO_DUR = 4.2;
    private lastLine = '';

    /** 步数限制：bonus = 广告加的步数；over = 步数用完；ad = 正在播放的广告 */
    private bonus = 0;
    private over: { left: number; line: string } | null = null;
    private ad: { until: number; total: number; kind: string } | null = null;
    private adBusy = false;
    private adKind = 'steps';

    /**
     * 第二关有两种进入模式：
     * - 'story' 主线：第一关通关点「下一关」进来，不限次数、不锁当天、不显示剩余次数
     * - 'daily' 每日挑战：首页角标进来，每天 3 次 + 广告/转发 +1，通关锁当天
     */
    private l2Mode: 'story' | 'daily' = 'daily';

    /** 每日挑战：dailyLock = 弹窗（'out' 免费次数用完 / 'cleared' 今天已通关）；pending = 拿到次数后接着做的动作 */
    private daily: DailyState | null = null;
    private dailyLock: 'out' | 'cleared' | null = null;
    private pending: (() => void) | null = null;
    private shareBusy = false;
    private theme: DailyTheme = forDate();

    // ---------- 渲染资源 ----------
    // 分层（自下而上）：GFX → CatLayer → LabelBack → GFX2 → LabelFront
    // 猫是 Sprite，必须夹在「背景/纸箱」和「弹层」之间，所以拆成前后两层 Graphics + 两套 Label 池。
    private catScenes!: CatScenes;
    private garden!: Sprite;
    private interior!: Sprite;
    private syncAgain = false;
    private field = new Panorama();
    private lounge = new Panorama();
    private residents: Resident[] = [];
    private household = '';
    private spots: ReturnType<CatScenes['showRoom']> = [];
    private gesture: {id:number; camera:Panorama; start:number; y:number; last:number; at:number; moved:boolean} | null = null;
    private gardenHeight = 780;
    private roomFrame = 0;

    private get living() {
        return this.scene === 'room' && (this.roomPanel === 'home' || this.roomPanel === 'visit');
    }
    private gfx: Graphics | null = null;
    private gfx2: Graphics | null = null;
    private catSprites: CatSprites | null = null;
    /** 吐槽开关表情：用真实贴图（吐槽=张嘴带口水，捂嘴=双爪） */
    private tauntSprite: Sprite | null = null;
    private tauntFrames: { on: SpriteFrame | null; off: SpriteFrame | null } = { on: null, off: null };
    /** 好友头像 Sprite：加载微信头像 URL，失败时回退昵称首字圆 */
    private avatarSprite: Sprite | null = null;
    private avatarUrl = '';
    private avatarRetryAt = 0;
    private profileRequest = 0;
    private labelBack: Node | null = null;
    private labelFront: Node | null = null;
    private labelPool: Node[] = [];
    private labelPoolFront: Node[] = [];
    private labelUsed = 0;
    private labelUsedFront = 0;
    /** 当前是否在画弹层（决定 label 走哪套池） */
    private frontPass = false;

    // 平台回调：接了真实激励视频 / 分享后由平台赋值
    /** 平台可通过 onAd 接入真实激励视频广告；没接就播放测试模拟广告 */
    public onAd: ((done: (ok: boolean) => void) => void) | null = null;
    /** 平台可通过 onShare 接真实分享；没接就当作转发成功 */
    public onShare: ((done: (ok: boolean) => void) => void) | null = null;
    /** 分享是否发奖励：微信环境 false（诱导分享违规），编辑器预览 true */
    public rewardShare = true;

    // ==================== 生命周期 ====================

    onLoad(): void {
        // 幂等防护：场景里若残留上次运行时创建的子节点，先清空再重建，避免两套 UI 叠加。
        if (this.node.children.length > 0) {
            this.node.children.slice().forEach((n) => {
                n.removeFromParent();
                n.destroy();
            });
        }

        // 移动端竖屏适配：强制设计分辨率 390x780，SHOW_ALL 保证整屏可见不裁切
        view.setDesignResolutionSize(DESIGN_W, DESIGN_H, ResolutionPolicy.SHOW_ALL);

        const uit = this.node.getComponent(UITransform) || this.node.addComponent(UITransform);
        uit.setAnchorPoint(0, 1);
        uit.setContentSize(DESIGN_W, DESIGN_H);

        // SHOW_ALL 在长屏上已居中留白，只补足胶囊底部到首排按钮之间缺少的距离。
        const globalWx = (globalThis as unknown as { wx?: unknown }).wx;
        const inWx = !!globalWx;
        const safe = inWx ? getSafeAreaPx() : null;
        let inset = 0;
        if (inWx) {
            const frame = view.getFrameSize();
            const screenH = frame.width > 0 ? Math.max(DESIGN_H, DESIGN_W * frame.height / frame.width) : DESIGN_H;
            const topMargin = (screenH - DESIGN_H) / 2;
            if (safe && safe.windowHeightPx > 0 && safe.menuBottomPx > 0) {
                const bottom = Math.max(safe.topPx, safe.menuBottomPx) * screenH / safe.windowHeightPx;
                const buttonTop = StrayCatGame.MUSIC_Y - 2; // 包含外描边
                inset = Math.max(0, bottom + 10 - topMargin - buttonTop);
            } else {
                // 胶囊坐标不可用时保留原来的保底量。
                const status = safe && safe.windowHeightPx > 0 ? safe.topPx * screenH / safe.windowHeightPx : 0;
                inset = Math.max(38, status + 6 - topMargin);
            }
        }
        this.safeInset = inset;
        this.node.setPosition(-DESIGN_W / 2, DESIGN_H / 2 - inset, 0);

        // Graphics 专用子节点：scale.y = -1，把 Cocos 的「y 向上」翻转成设计坐标的「y 向下」
        const mkGfx = (name: string): Graphics => {
            const n = new Node(name);
            n.setParent(this.node);
            const u = n.addComponent(UITransform);
            u.setAnchorPoint(0, 0);
            u.setContentSize(DESIGN_W, DESIGN_H);
            n.setPosition(0, 0, 0);
            n.setScale(1, -1, 1);
            return n.addComponent(Graphics);
        };
        const mkLayer = (name: string): Node => {
            const n = new Node(name);
            n.setParent(this.node);
            n.addComponent(UITransform);
            n.setPosition(0, 0, 0);
            return n;
        };

        // 顺序即渲染顺序：后建的盖在上面
        const illustration = (name: string): Sprite => {
            const layer = mkLayer(name);
            const sprite = layer.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            layer.active = false;
            resources.load('ui/' + name + '/spriteFrame', SpriteFrame, (error, frame) => {
                if (!error && frame && layer.isValid) { sprite.spriteFrame = frame; this.render(); }
            });
            return sprite;
        };
        this.garden = illustration('meadow');
        this.interior = illustration('loft');
        this.gfx = mkGfx('GFX');                 // 背景 / 纸箱 / 按钮底板 / 气泡
        this.catScenes = new CatScenes(this.node, () => this.render());
        this.catSprites = new CatSprites(mkLayer('CatLayer')); // 猫贴图
        this.labelBack = mkLayer('LabelBack');   // 棋盘上的文字
        this.gfx2 = mkGfx('GFX2');               // 通关 / 失败 / 每日锁 / 广告 / Toast 弹层
        this.labelFront = mkLayer('LabelFront'); // 弹层上的文字
        this.musicGfx = mkGfx('MusicBtn');       // 右上角音乐按钮矢量兜底（贴图加载失败时用）

        // 吐槽表情 Sprite：夹在 LabelBack 和 GFX2 之间，避免被弹层盖住
        const tauntNode = new Node('TauntFace');
        tauntNode.setParent(this.node);
        const tuit = tauntNode.addComponent(UITransform);
        tuit.setContentSize(40, 40);
        this.tauntSprite = tauntNode.addComponent(Sprite);
        this.tauntSprite.trim = false; // 关闭自动裁边，避免表情偏移
        // 必须锁 CUSTOM，否则 Sprite 会按贴图原始 256×256 渲染，盖住整屏按钮
        this.tauntSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        tauntNode.active = false;
        this.loadTauntFaces();

        // 好友头像 Sprite：夹在背景与弹层之间，尺寸在 drawRoom 里按需设置
        const avatarNode = new Node('AvatarFace');
        avatarNode.setParent(this.node);
        avatarNode.addComponent(UITransform);
        this.avatarSprite = avatarNode.addComponent(Sprite);
        this.avatarSprite.trim = false;
        this.avatarSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        avatarNode.active = false;

        this.initAudio();                        // 《窗边暖阳》 + 吐槽朗读

        // 微信平台注入：广告位配了才接管 onAd；微信环境关掉分享奖励（合规）
        const caps = setupPlatform(this);
        this.rewardShare = caps.rewardShare;

        this.t0 = Date.now();
        this.mute = storage.get(STORE_MUTE) === '1';
        try {
            this.cats = JSON.parse(storage.get(STORE) || '[]') || [];
        } catch (e) {
            this.cats = [];
        }
        if (!Array.isArray(this.cats)) this.cats = [];
        this.room.adoptAll(this.cats);
        this.room.coinLogin();
        this.daily = this.dayState();
        try {
            if (this.savedDaily && JSON.parse(this.savedDaily).date !== dayKey()) this.savedDaily = null;
        } catch { this.savedDaily = null; }

        for (const event of [Input.EventType.TOUCH_START, Input.EventType.TOUCH_MOVE, Input.EventType.TOUCH_END, Input.EventType.TOUCH_CANCEL] as const) {
            input.on(event, this.onTouch, this);
        }
        game.on(Game.EVENT_HIDE, this.hideIntroClock, this);
        game.on(Game.EVENT_SHOW, this.showIntroClock, this);
        if (inWx) this.prepareEntryProfile();
        this.render();
        // 猫贴图异步加载；加载完再重画一帧（首帧可能只有纸箱没有猫）
        this.catSprites!.load().then(() => this.render());
    }

    onDestroy(): void {
        cancelUserProfile();
        game.off(Game.EVENT_HIDE, this.hideIntroClock, this);
        game.off(Game.EVENT_SHOW, this.showIntroClock, this);
        this.catScenes?.destroy();
        for (const event of [Input.EventType.TOUCH_START, Input.EventType.TOUCH_MOVE, Input.EventType.TOUCH_END, Input.EventType.TOUCH_CANCEL] as const) {
            input.off(event, this.onTouch, this);
        }
        // 停掉三路音频，避免切场景后 BGM / 朗读继续响
        try {
            if (this.bgm) this.bgm.stop();
            if (this.voice) this.voice.stop();
            if (this.sfx) this.sfx.stop();
        } catch (e) { /* 平台不支持时忽略 */ }
        this.voiceCache = {};
    }

    update(dt: number): void {
        this.drawMusicBtn();
        this.t = (Date.now() - this.t0) / 1000;
        let need = false;
        const camera = this.living ? this.lounge : this.scene === 'title' ? this.field : null;
        if (camera && !this.gesture) need = camera.tick(Math.min(dt, 0.05));
        if (this.living && this.residents.length) {
            this.roomFrame += dt;
            // 跑动时保持位移平滑，休息时降低重绘频率。
            const fps = this.residents.some(c => c.action === 'run') ? 60 :
                this.residents.some(c => c.walking || c.age < .7 || c.action === 'rise' || c.action === 'lie') ? 30 : 15;
            if (this.roomFrame >= 1 / fps - .0001) {
                for (const c of this.residents) c.step(Math.min(this.roomFrame, 0.08), this.residents);
                this.roomFrame = 0;
                need = true;
            }
        }

        if (this.anim && this.t - this.anim.t0 >= this.anim.dur) {
            this.finishAnim();
            this.checkpoint();
            need = true;
        }
        if (this.ad && this.t >= this.ad.until) {
            this.applyAd(true); // 测试模拟广告播完
            need = true;
        }
        // 每日状态与主题每秒刷一次：跨过零点自动换一天
        if (this.t - this.dayAt >= 1) {
            this.dayAt = this.t;
            if (this.daily?.date !== dayKey()) this.savedDaily = null;
            this.daily = this.dayState();
            this.theme = forDate();
            this.room.coinLogin();
            need = true;
        }
        if (this.hint && this.t >= this.hint.until) { this.hint = null; need = true; }
        if (this.bubble && this.t >= this.bubble.until) { this.bubble = null; need = true; }
        if (this.toast && this.t >= this.toastUntil) { this.toast = ''; need = true; }
        if (this.shakeI >= 0 && this.t - this.shakeT > 0.4) { this.shakeI = -1; need = true; }
        if (this.anim || this.ad || this.shuffling || this.shakeI >= 0 || this.hint || this.selected >= 0) need = true;
        // 爆星动效 0.9 秒：期间持续重画，结束帧清一次
        if (this.celebrate) {
            const cp = this.t - this.celebrate.t0;
            if (cp >= 0 && cp <= 0.9) need = true;
            else { this.celebrate = null; need = true; }
        }

        // ---- 动效驱动的重画 ----
        // 按钮按下态
        if (this.pressedId) {
            if (this.t >= this.pressedUntil) { this.pressedId = ''; need = true; }
            else need = true;
        }
        // 箱体落位回弹（0.35 秒）
        for (let i = 0; i < this.boxHitT.length; i++) {
            const dt = this.t - this.boxHitT[i];
            if (dt >= 0 && dt <= 0.35) need = true;
        }
        // 通关庆祝：彩带 2.4 秒 + 星星弹出
        if (this.win) {
            const wp = this.t - this.winAt;
            if (wp >= 0 && wp <= 2.6) need = true;
        }
        // 背景云朵缓慢漂移：每 0.1 秒重画一次即可（4px/秒，肉眼看不出跳变）
        if (this.t - this.lastSceneDraw >= (this.scene === 'title' ? 0.04 : 0.1)) { this.lastSceneDraw = this.t; need = true; }

        // 开场动画推进
        if (this.introT >= 0) {
            // 加载、隐私弹窗、切后台和卡顿不消耗跑动时间。首屏先留出渲染缓冲。
            if (!this.introHidden && !this.introPrivacyPending && !this.profileOnboarding && this.catScenes.ready &&
                (this.garden.spriteFrame || this.t >= 3)) {
                const step = Math.min(dt, 0.05);
                if (this.introWarmup > 0) this.introWarmup -= step;
                else this.introT += step * StrayCatGame.INTRO_DUR / 5.4;
                need = true;
            }
            if (this.introT >= StrayCatGame.INTRO_DUR) {
                this.introT = -1;
            }
        }

        if (need) this.render();
    }

    /** 开场动画的错峰进度：把 [a, b] 秒映射成 0..1 的 easeOutCubic */
    private introK(a: number, b: number): number {
        if (this.introT < 0) return 1;
        const k = Math.max(0, Math.min(1, (this.introT - a) / (b - a)));
        return 1 - Math.pow(1 - k, 3);
    }

    // ==================== 关卡 ====================

    // 主线和每日各保留一局，只记录已落地的棋盘，避免在飞行动画中丢猫。
    private savedStory = storage.get('cat-run-story');
    private savedDaily = storage.get('cat-run-daily');
    private runDate = '';
    private stageStart = 0;

    private checkpoint(): void {
        if (this.previewingBoards || this.dailyLock || this.anim || this.scene !== 'level') return;
        const mode = this.li === 1 ? this.l2Mode : 'story';
        const data = this.win || this.over ? '' : JSON.stringify({
            date: this.runDate, li: this.li, boards: this.boards, stage: this.stage,
            stageStart: this.stageStart, tubes: this.tubes, history: this.history,
            moves: this.moves, bonus: this.bonus, swaps: this.swaps, scouts: this.scouts,
            shuffles: this.shuffles, taunt: this.taunt, stuck: this.stuck,
        });
        if (mode === 'daily') this.savedDaily = data;
        else this.savedStory = data;
        storage.set('cat-run-' + mode, data);
    }

    private resumeGame(mode: 'story' | 'daily'): boolean {
        const raw = mode === 'daily' ? this.savedDaily : this.savedStory;
        if (!raw) return false;
        try {
            const s = JSON.parse(raw);
            if (mode === 'daily' && (s.date !== dayKey() || this.dayState().cleared)) return false;
            const board = s.boards[s.stage];
            if (!board || s.tubes.length !== board.tubes.length || !Array.isArray(s.history)
                || !s.tubes.every((tube: number[]) => Array.isArray(tube) && tube.length <= board.cap)) return false;
            this.li = s.li;
            this.l2Mode = mode;
            this.boards = s.boards;
            this.stage = s.stage;
            this.level = board;
            this.cap = board.cap;
            this.scene = 'level';
            this.previewingBoards = false;
            this.runDate = s.date;
            this.moves = s.moves;
            this.bonus = s.bonus;
            this.resetLevel();
            this.stageStart = s.stageStart;
            this.tubes = s.tubes;
            this.history = s.history;
            this.swaps = s.swaps;
            this.scouts = s.scouts;
            this.shuffles = s.shuffles;
            this.taunt = s.taunt;
            this.stuck = s.stuck;
            this.render();
            return true;
        } catch { return false; }
    }

    private startLevel(i: number): void {
        this.runDate = dayKey();
        this.li = i;
        this.catTaps = 0;
        this.boards = i === 0 ? [pickL1(storage)] : [pickL2(storage)];
        this.stage = 0;
        this.previewingBoards = false;
        this.moves = 0;
        this.bonus = 0;
        this.level = this.boards[0];
        this.cap = this.level.cap;
        this.scene = 'level';
        this.resetLevel();
        if (i === 0 || this.l2Mode === 'story') this.checkpoint();
    }

    private resetLevel(): void {
        const lv = this.level!;
        this.tubes = lv.tubes.map((t) => t.slice());
        this.layout = buildLayout(lv.tubes.length, lv.cap);
        this.stageStart = this.moves;
        this.selected = -1;
        this.history = [];
        this.swaps = this.scouts = 2;
        this.swapping = false;
        this.hint = null;
        this.shuffles = lv.shuffles;
        this.anim = null;
        this.celebrate = null;
        this.stuck = false;
        this.win = null;
        this.winAt = -9;
        this.boxHitT = [];
        this.shakeI = -1;
        this.bubble = null;
        this.over = null;
        this.ad = null;
        this.adBusy = false;
        this.shuffling = false;
        // 第一次开口：步数刚超过最优
        this.taunt = { fired: 0, nextAt: this.moves + lv.optimal + 1, armed: false };
        this.render();
    }

    private say(kind: string): void {
        if (this.mute) return;
        this.lastLine = pickLine(kind, this.lastLine);
        const dur = kind === 'redeem' ? 2.2 : 3.4;
        this.bubble = { text: this.lastLine, kind, since: this.t, until: this.t + dur };
        this.playVoice(this.lastLine);
    }

    /** 只播报不弹气泡：重来 / 打乱 / 单猫进箱这类高频操作用 */
    private speak(kind: string): void {
        if (this.mute) return;
        const line = pickLine(kind, this.lastLine);
        if (!line) return;
        this.lastLine = line;
        this.playVoice(line);
    }

    // ==================== 吐槽表情贴图 ====================

    /** 加载两张表情贴图；resources 清单异常时用 uuid 直载兜底（与猫贴图同一套机制） */
    private loadTauntFaces(): void {
        const load = (path: string, uuid: string, slot: 'on' | 'off'): void => {
            const save = (frame: SpriteFrame): void => { this.tauntFrames[slot] = frame; };
            resources.load(path, SpriteFrame, (err, frame) => {
                if (!err && frame) { save(frame); return; }
                assetManager.loadAny({ uuid }, (e2, f2) => {
                    if (!e2 && f2) save(f2 as SpriteFrame);
                });
            });
        };
        load('ui/taunt_on', TAUNT_ON_UUID, 'on');
        load('ui/taunt_off', TAUNT_OFF_UUID, 'off');
    }

    /** 把表情放到按钮左侧；贴图没加载好就回退到矢量猫脸 */
    private showTauntFace(x: number, y: number, on: boolean): void {
        const frame = on ? this.tauntFrames.on : this.tauntFrames.off;
        if (!this.tauntSprite || !frame) return;
        const n = this.tauntSprite.node;
        n.active = true;
        // 父节点锚点左上、子节点锚点居中(0.5) → position 就是表情中心的设计坐标取负 y
        n.setPosition(x, -y, 0);
        this.tauntSprite.spriteFrame = frame;
    }

    /**
     * 好友头像：加载微信头像 URL 显示成圆形贴图。
     * 微信头像跨域在真机可直连；加载失败保持隐藏，由 drawRoom 画的首字圆兜底。
     * 同一个 URL 只加载一次（缓存 this.avatarUrl），避免每帧重复请求。
     */
    /** 隐藏好友头像（离开关卡 / 无好友时调用） */
    private hideAvatar(): void {
        if (this.avatarSprite && this.avatarSprite.node.active) this.avatarSprite.node.active = false;
    }

    private showAvatar(url: string, x: number, y: number, d: number): void {
        const sp = this.avatarSprite;
        if (!sp) return;
        const n = sp.node;
        n.setPosition(x, -y, 0);
        n.getComponent(UITransform)!.setContentSize(d, d);
        if (!url) { n.active = false; return; }
        if (this.avatarUrl === url && (!this.avatarRetryAt || this.t<this.avatarRetryAt)) { n.active = !!sp.spriteFrame; return; }
        this.avatarRetryAt=0;
        this.avatarUrl = url;
        sp.spriteFrame = null;
        n.active = false;
        assetManager.loadRemote<ImageAsset>(url, { ext: '.png' }, (err, img) => {
            if (this.avatarUrl !== url || !sp.isValid) return;
            if(err || !img) {this.avatarRetryAt=this.t+12;return;}
            const tex = new Texture2D();
            tex.image = img;
            const frame = new SpriteFrame();
            frame.texture = tex;
            sp.spriteFrame = frame;
            this.render();
        });
    }

    // ==================== 音频 ====================
    // bgm 循环播放《窗边暖阳》（右上角可关），voice 一次性放吐槽朗读。
    private bgm: AudioSource | null = null;
    private bgmNode: Node | null = null;
    private bgmClip: AudioClip | null = null;
    /** 用户开关（持久化）。默认开 */
    private bgmOn = true;
    /** 平台普遍要求首次点击后才能出声：记一个「还没真正播起来」的标记，第一次触摸时补播 */
    private bgmPending = false;
    private loadingMusic = false;
    private voice: AudioSource | null = null;
    /** 归位音效：独立 AudioSource，和吐槽朗读互不打断 */
    private sfx: AudioSource | null = null;
    private sfxClip: AudioClip | null = null;
    /** 右上角音乐按钮：矢量音符绘制 */
    private musicGfx: Graphics | null = null;
    private static readonly MUSIC_X = DESIGN_W - 60;
    // 音乐按钮中线对齐顶部招牌（招牌中线 40）：MUSIC_Y + R = 40
    private static readonly MUSIC_Y = 15;
    private static readonly MUSIC_R = 20;
    /** 顶部安全区下移量（设计单位）：微信刘海/胶囊避让，编辑器为 0 */
    private safeInset = 0;
    private voiceCache: Record<string, AudioClip> = {};
    /** 台词 → resources 路径（audio/taunt/<kind>_<序号>），由 Taunts.ts 的 LINES 推出 */
    private tauntPath: Record<string, string> = {};

    private initAudio(): void {
        // 台词 → 音频文件映射
        for (const kind of Object.keys(LINES)) {
            const list = LINES[kind];
            for (let i = 0; i < list.length; i++) this.tauntPath[list[i]] = 'audio/taunt/' + kind + '_' + i;
        }

        const nb = new Node('Bgm');
        nb.setParent(this.node);
        this.bgmNode = nb;
        this.bgm = nb.addComponent(AudioSource);
        this.bgm.loop = true;
        this.bgm.volume = 0.55;

        const nv = new Node('Voice');
        nv.setParent(this.node);
        this.voice = nv.addComponent(AudioSource);
        this.voice.volume = 1;

        const ns = new Node('Sfx');
        ns.setParent(this.node);
        this.sfx = ns.addComponent(AudioSource);
        this.sfx.volume = 0.8;

        this.bgmOn = storage.get(STORE_BGM) !== '0';
        if(this.bgmOn) this.loadMusic();
        resources.load('audio/match', AudioClip, (err, clip) => {
            if (!err && clip) this.sfxClip = clip;
        });
    }

    /** 归位「叮咚」：独立音效，不受音乐开关影响，缺文件时静默降级 */
    private playCeleb(): void {
        if (!this.sfx || !this.sfxClip) return;
        try {
            this.sfx.stop();
            this.sfx.clip = this.sfxClip;
            this.sfx.play();
        } catch (e) { /* 平台不支持：只留爆星动效 */ }
    }

    private loadMusic(): void {
        if(this.loadingMusic || this.bgmClip) return;
        this.loadingMusic=true;
        const fail=()=>{
            this.loadingMusic=false;
            if(this.bgmOn){
                this.bgmOn=false;
                this.showToast('音乐加载失败，点音乐按钮可重试');
                this.render();
            }
        };
        assetManager.loadBundle('music',(err,bundle)=>{
            if(!this.isValid)return;
            if(err){fail();return;}
            bundle.load('sunbeam',AudioClip,(error,clip)=>{
                if(!this.isValid)return;
                if(error || !clip){fail();return;}
                this.loadingMusic=false;
                this.bgmClip=clip;
                if(this.bgmOn)this.startBgm();
            });
        });
    }

    private startBgm(): void {
        if (!this.bgm || !this.bgmClip) return;
        try {
            // 只动 BGM 自己的 player：不碰 node.active、不卸 clip。
            // 之前用 active=false + clip=null 强制静音，会触发引擎销毁 AudioPlayer、
            // 回收音频缓存，在微信小游戏的 InnerAudioContext 上可能连带影响朗读/音效。
            this.bgm.clip = this.bgmClip;
            this.bgm.loop = true;
            this.bgmDuckSeq++;            // 作废旧的恢复定时任务
            this.bgm.volume = 0.55;
            this.bgm.play();
            this.bgmPending = true; // 若平台拦了自动播放，等第一次触摸时补播
        } catch (e) {
            this.bgmPending = true;
        }
    }

    private stopBgm(): void {
        if (!this.bgm) return;
        this.bgmPending = false; // 先关自动补播，否则下次触摸又把它拉起来
        this.bgmDuckSeq++;        // 作废播报压低音量的恢复任务
        try {
            this.bgm.stop();
            // 音量归零兜底：微信上 stop() 偶发掐不断 loop，volume=0 保证听不见。
            // 关键是「只作用于 BGM 自己」——不停用节点、不卸 clip，
            // 因此吐槽朗读(voice)和归位音效(sfx)不受任何影响。
            this.bgm.volume = 0;
        } catch (e) { /* 忽略 */ }
    }

    /** 右上角音乐按钮：绘本软糖方块 + 常规音符，始终走矢量绘制；小猫贴图保留备用，暂不启用 */
    private drawMusicBtn(): void {
        const on = this.bgmOn;
        const g = this.musicGfx;
        if (!g) return;
        g.clear();
        const cx = StrayCatGame.MUSIC_X + StrayCatGame.MUSIC_R;
        const cy = StrayCatGame.MUSIC_Y + StrayCatGame.MUSIC_R;
        drawMusicButton(g, cx, cy, StrayCatGame.MUSIC_R, on, this.t);
    }

    /** 右上角开关：开 → 循环播放；关 → 立刻停 */
    private toggleBgm(): void {
        this.bgmOn = !this.bgmOn;
        storage.set(STORE_BGM, this.bgmOn ? '1' : '0');
        if (this.bgmOn) { if(this.bgmClip)this.startBgm();else this.loadMusic(); } else this.stopBgm();
        this.showToast(this.bgmOn ? '背景音乐：开' : '背景音乐：关', 1200);
        this.render();
    }

    /** 第一次触摸时补播（平台自动播放策略） */
    private ensureBgm(): void {
        if (!this.bgmOn || !this.bgmPending || !this.bgm || !this.bgmClip) return;
        try {
            if (!this.bgm.playing) this.bgm.play();
            this.bgmPending = false;
        } catch (e) { /* 下次触摸再试 */ }
    }

    /** 播报期间把 BGM 压低，播完恢复；多次播报用序号只让最后一次生效 */
    private bgmDuckSeq = 0;
    private duckBgm(dur: number): void {
        if (!this.bgmOn || !this.bgm) return;
        const seq = ++this.bgmDuckSeq;
        // 播报期间彻底静音：0.14 仍能盖住台词，用户反馈干扰
        try { this.bgm.volume = 0; } catch (e) { /* 忽略 */ }
        // 留足余量再恢复：短句至少静音 1.2 秒，长句按音频时长 +0.4
        this.scheduleOnce(() => {
            if (seq !== this.bgmDuckSeq || !this.bgm) return;
            try { this.bgm.volume = 0.55; } catch (e) { /* 忽略 */ }
        }, Math.max(1.2, dur) + 0.4);
    }

    /** 朗读一句吐槽台词；没有对应音频就静默，只留文字气泡 */
    private playVoice(text: string): void {
        if (this.mute || !this.voice) return;
        const p = this.tauntPath[text];
        if (!p) return;
        const cached = this.voiceCache[p];
        const go = (clip: AudioClip): void => {
            if (!this.voice) return;
            this.duckBgm(clip.getDuration()); // 播报时压低音乐，听清台词
            try {
                this.voice.stop();
                this.voice.clip = clip;
                this.voice.play();
            } catch (e) { /* 平台不支持或被占用：静默降级 */ }
        };
        if (cached) { go(cached); return; }
        resources.load(p, AudioClip, (err, clip) => {
            if (err || !clip) return;
            this.voiceCache[p] = clip;
            go(clip);
        });
    }

    private limitNow(): number {
        return this.boards.reduce((sum, board) => sum + board.limit, this.bonus);
    }

    private adsLeft(): number {
        return Math.max(0, AD_MAX - Math.floor(this.bonus / AD_STEPS));
    }

    /** 嘲讽节奏。completed = 这一步是否刚归位了一箱。 */
    private onMoveDone(completed: boolean): void {
        const lv = this.level!;
        if (this.mute || this.win || this.over) return;
        if (completed && this.taunt.armed) {
            // 被嘲讽后归位一箱：小猫改口，并且把下一次嘲讽往后推一个间隔
            this.taunt.armed = false;
            this.taunt.nextAt = Math.max(this.taunt.nextAt, this.moves + this.tauntStep(lv));
            this.say('redeem');
            return;
        }
        if (this.moves >= this.taunt.nextAt) {
            const kind = this.taunt.fired === 0 ? 'mild' : 'taunt';
            const base = this.stageStart + lv.stars[1] + 1;
            const k = this.tauntStep(lv);
            this.taunt.fired++;
            this.taunt.nextAt = this.taunt.fired === 1 ? base : Math.max(base + k * (this.taunt.fired - 1), this.moves + 1);
            if (kind === 'taunt') this.taunt.armed = true;
            this.say(kind);
        }
    }

    /** 嘲讽间隔：最优步数的 1/6，最少 4 步 */
    private tauntStep(lv: LevelData): number {
        return Math.max(4, Math.ceil(lv.optimal / 6));
    }

    private countDone(): number {
        let n = 0;
        for (const t of this.tubes) if (isDoneTube(t, this.cap)) n++;
        return n;
    }

    private tryPour(to: number): void {
        const from = this.selected;
        if (canPour(this.tubes, from, to, this.cap)) {
            this.doPour(from, to);
        } else if (this.tubes[to].length) {
            this.selected = to; // 换一箱拿
        } else {
            this.shakeI = to; // 箱子满了：抖一下
            this.shakeT = this.t;
        }
    }

    private doPour(from: number, to: number): void {
        this.rememberMove();
        const n = pourCount(this.tubes, from, to, this.cap);
        const c = this.tubes[from][this.tubes[from].length - 1];
        for (let k = 0; k < n; k++) this.tubes[from].pop();
        const p0 = slotPos(this.layout!.boxes[from], this.tubes[from].length);
        const p1 = slotPos(this.layout!.boxes[to], this.tubes[to].length);
        this.anim = { c, n, x0: p0.x, y0: p0.y - 18, x1: p1.x, y1: p1.y, t0: this.t, dur: 0.3 + 0.05 * n, to };
        // 「进去啦」只在整箱归位成功时播报，不在每只猫飞进去时念（见 finishAnim）
        this.selected = -1;
        this.moves++;
        this.stuck = false;
    }

    /** 步数用完且还没到家：失败。压线通关由 finishAnim 先判胜，不会走到这里。 */
    private setOver(): void {
        const line = this.mute ? '' : pickLine('over', this.lastLine);
        this.over = { left: this.boards.slice(this.stage).reduce((sum, board) => sum + board.colors, 0) - this.countDone(), line };
        if (line) this.playVoice(line);
        this.bubble = null;
        this.selected = -1;
        this.stuck = false;
    }

    private finishAnim(): void {
        const a = this.anim!;
        const before = this.countDone();
        for (let k = 0; k < a.n; k++) this.tubes[a.to].push(a.c);
        this.anim = null;
        // 落位回弹：目标箱记一次落位时间
        this.boxHitT[a.to] = this.t;
        // 一箱归位：爆星 + 音效 +「进去啦」播报（整箱成功才算进去）
        if (this.countDone() > before) {
            this.celebrateAt(a.to);
            this.speak('pour');
        }
        if (isSolved(this.tubes, this.cap)) {
            if (this.stage + 1 < this.boards.length) {
                this.level = this.boards[++this.stage];
                this.resetLevel();
                if (this.moves >= this.limitNow()) this.setOver();
                else this.showToast('进入第 ' + (this.stage + 1) + ' 副');
                return;
            }
            // 只有每日挑战通关才锁当天；主线第二关随便玩，不影响每日挑战
            if (this.previewingBoards) {
                this.scene = 'title';
                this.showToast('第二关已体验完');
            } else this.declareWin(this.l2Mode === 'daily');
        } else {
            if (this.moves >= this.limitNow()) { this.setOver(); return; }
            this.stuck = legalMoves(this.tubes, this.cap).length === 0;
            this.onMoveDone(this.countDone() > before);
        }
    }

    /**
     * 进入通关结算面板。
     * @param markDaily 是否写入「今日已通关」。正常通关=true；「一键通关」体验=false，
     *                  免得只是看看后续，当天就把第二关锁掉。
     */
    private declareWin(markDaily: boolean, preview = false): void {
        const st = this.starGoals;
        const stars = this.moves <= st[0] ? 3 : (this.moves <= st[1] ? 2 : 1);
        const wline = this.mute ? '' : pickLine('win' + stars, this.lastLine);
        if (!preview) this.room.coinWin(this.level!.id, stars);
        this.win = { stars, moves: this.moves, line: wline };
        this.checkpoint();
        if (wline) this.playVoice(wline);
        this.winAt = this.t;
        this.bubble = null;
        if (markDaily && this.level!.id === 2) {
            // 今天通关，锁到明天
            const ds = this.dayState();
            ds.cleared = true;
            ds.clearedAt = Date.now();
            this.saveDaily(ds);
        }
    }

    /** 一箱归位：在该箱中心爆星，并播一声清脆的「叮咚」 */
    private celebrateAt(i: number): void {
        const b = this.layout && this.layout.boxes[i];
        if (!b) return;
        this.celebrate = { x: b.x + b.w / 2, y: b.y + b.h / 2, t0: this.t };
        this.playCeleb();
    }

    private rememberMove(): void {
        this.history.push({ tubes: this.tubes.map(t => t.slice()), moves: this.moves,
            shuffles: this.shuffles, swaps: this.swaps, scouts: this.scouts, taunt: { ...this.taunt } });
        this.hint = null;
        this.swapping = false;
        this.selected = -1;
    }

    private tapSwap(i: number): void {
        const tube = this.tubes[i];
        if (!tube.length || isDoneTube(tube, this.cap)) { this.showToast('请选择尚未归位且有猫的箱子'); return; }
        const from = this.selected;
        if (from < 0 || from === i) { this.selected = from === i ? -1 : i; return; }
        const board = this.tubes.map(t => t.slice());
        const a = board[from], b = board[i];
        const x = a.length - 1, y = b.length - 1;
        if (a[x] === b[y]) { this.selected = i; this.showToast('请选择不同花色'); return; }
        [a[x], b[y]] = [b[y], a[x]];
        if (isDoneTube(a, this.cap) || isDoneTube(b, this.cap)
            || !solve(board, this.cap, { optimal: false, maxNodes: 120000, timeCapMs: 300 }).solved) {
            this.showToast('这组不能换，试试其他箱子'); return;
        }
        this.rememberMove();
        this.tubes = board;
        this.swaps--;
        this.finishSkill();
    }

    private scout(): void {
        if (this.limitNow() - this.moves <= 2) { this.showToast('留点步数移动小猫吧'); return; }
        if (this.anim || !this.scouts) { this.showToast('当前无法探路'); return; }
        // 初始牌面直接用已验证的解。求解超时不收费，避免提示无意义的倒空箱循环。
        const initial = this.history.length === 0 ? this.level?.solution?.[0] : undefined;
        const move = initial || solve(this.tubes, this.cap, { optimal: false, maxNodes: 120000, timeCapMs: 180 }).path?.[0];
        if (!move) { this.showToast('暂未找到解法，试试打乱'); return; }
        this.rememberMove();
        this.scouts--;
        this.hint = { from: move[0], to: move[1], until: this.t + 3 };
        this.selected = move[0];
        this.finishSkill();
    }

    private finishSkill(): void {
        this.moves += 2;
        this.stuck = false;
        if (this.moves >= this.limitNow()) this.setOver();
        else this.onMoveDone(false);
        this.checkpoint();
        this.render();
    }

    /** 打乱：算 1 步，每关次数有限。求解器分片跑（每片让出主线程），画面不卡。 */
    private doShuffle(): void {
        if (this.anim || this.win || this.over || this.ad || this.shuffling) return;
        if (this.shuffles <= 0) { this.showToast('打乱用完了'); this.render(); return; }
        const before = this.tubes.map((t) => t.slice());
        const cap = this.cap;
        const st = { found: null as Tubes | null, tries: 0, start: Date.now() };
        this.shuffling = true;
        this.selected = -1;
        this.speak('shuffle');
        this.render();

        const step = () => {
            const until = Date.now() + 50; // 单片最多约 50ms，留时间给动画
            while (!st.found && Date.now() < until) {
                st.tries++;
                const c = shuffleOnce(before, cap);
                if (c && solve(c, cap, { optimal: false, maxNodes: 120000, timeCapMs: 300 }).solved) st.found = c;
            }
            if (!st.found && st.tries < 40 && Date.now() - st.start < 3000) {
                this.scheduleOnce(step, 0.016);
                return;
            }
            this.shuffling = false;
            if (!st.found) {
                this.showToast('这局洗不出新局面，点重来试试');
                this.render();
                return;
            }
            this.rememberMove();
            this.tubes = st.found;
            this.moves++;
            this.shuffles--;
            this.stuck = false;
            this.bubble = null;
            this.showToast('打乱了 · ' + this.shuffles + ' 次剩余');
            // 打乱也算 1 步：压线同样判失败
            if (this.moves >= this.limitNow()) this.setOver();
            this.checkpoint();
            this.render();
        };
        step();
    }

    private toggleMute(): void {
        this.mute = !this.mute;
        this.bubble = null;
        storage.set(STORE_MUTE, this.mute ? '1' : '0');
        this.showToast(this.mute ? '小猫不吐槽了' : '小猫开始吐槽');
        this.render();
    }

    private adoptCat(name: string): void {
        if (this.pick < 0) return;
        const c = byId(this.pick + 1);
        const nm = (name || '').trim() || c.nick;
        const cat: AdoptedCat = { coat: c.id, name: nm, at: Date.now() };
        this.cats.push(cat);
        storage.set(STORE, JSON.stringify(this.cats));
        this.room.adopt(cat);
        this.openRoom();
        this.roomIndex = this.room.summary().cats.length - 1;
        this.focusResident();
        this.pick = -1;
        this.showToast(c.name + '「' + nm + '」到家了', 2500);
        this.render();
    }

    // ==================== 每日挑战 ====================

    /** daily = { date, entries, grants, ads, shares, cleared }：entries 进关次数，grants 靠广告/转发换到的次数 */
    private dayState(): DailyState {
        let s: DailyState | null = null;
        try { s = JSON.parse(storage.get(STORE_DAILY) || 'null'); } catch (e) { s = null; }
        const key = dayKey();
        if (!s || typeof s !== 'object' || s.date !== key) {
            s = { date: key, entries: 0, grants: 0, ads: 0, shares: 0, cleared: false };
        }
        for (const k of FIELDS) {
            const v = (s as unknown as Record<string, unknown>)[k];
            if (typeof v !== 'number' || !(v >= 0)) (s as unknown as Record<string, unknown>)[k] = 0;
        }
        s.cleared = !!s.cleared;
        return s;
    }

    private saveDaily(s: DailyState): void {
        this.daily = s;
        storage.set(STORE_DAILY, JSON.stringify(s));
    }

    private triesLeft(s?: DailyState): number {
        const d = s || this.dayState();
        return Math.max(0, FREE_TRIES + d.grants - d.entries);
    }

    /**
     * 进第二关：先切到第二关页面，再谈次数。
     * 次数面板必须盖在第二关棋盘上 —— 早先在进关前就拦下来，面板会盖在第一关的通关界面上，
     * 看起来像「第一关也要收费」。
     * 没机会 / 今天已通关时仍然进页面（牌面先发好但不能动），看广告或转发补到次数后再重新发牌开局。
     */
    private enterL2(): boolean {
        this.l2Mode = 'daily';
        const s = this.dayState();
        // 当天第一次进第二关：无条件放行、不弹面板（相当于每天送一局），
        // 但必须记一次 entries——否则 entries 永远是 0，后面的次数限制形同虚设。
        if (s.entries === 0 && !s.cleared) {
            s.entries = 1;
            this.saveDaily(s);
            this.dailyLock = null;
            this.pending = null;
            this.startLevel(1);
            this.checkpoint();
            return true;
        }
        if (s.cleared) {
            this.startLevel(1);
            this.dailyLock = 'cleared';
            this.render();
            return false;
        }
        if (this.triesLeft(s) <= 0) {
            this.startLevel(1);
            this.dailyLock = 'out';
            this.pending = () => { this.enterL2(); };
            this.render();
            return false;
        }
        s.entries++;
        this.saveDaily(s);
        this.dailyLock = null;
        this.pending = null;
        this.startLevel(1);
        this.checkpoint();
        return true;
    }

    /**
     * 主线第二关：第一关通关后点「下一关」进来。
     * 与每日挑战彻底分开——不查次数、不扣 entries、不锁当天、不弹次数面板。
     */
    private enterStoryL2(): void {
        this.l2Mode = 'story';
        this.dailyLock = null;
        this.pending = null;
        this.startLevel(1);
    }

    /** 拿到一次机会：先接着做刚才想做的动作（多半是进关），没有就在原地提示 */
    private afterGrant(s: DailyState): void {
        const go = this.pending;
        this.pending = null;
        this.dailyLock = null;
        this.saveDaily(s);
        if (go) {
            go();
        } else {
            this.showToast('加 ' + AD_TRIES + ' 次挑战机会', 1600);
            this.render();
        }
    }

    private requestShare(): void {
        if (this.shareBusy || this.ad || this.dailyLock !== 'out') return;
        if (!this.rewardShare) {
            // 微信环境：分享换奖励属诱导分享，提审会被拒。这里只做传播，不发次数。
            if (this.onShare) this.onShare(() => {});
            return;
        }
        let s = this.dayState();
        if (s.shares >= SHARE_MAX) {
            this.showToast('今天靠转发拿的机会用完了，看广告吧');
            this.render();
            return;
        }
        this.shareBusy = true;
        const finish = (ok: boolean) => {
            this.shareBusy = false;
            if (!ok) { this.showToast('没有转发成功'); this.render(); return; }
            s = this.dayState();
            s.grants += SHARE_TRY;
            s.shares++;
            this.showToast('转发成功 · 加 ' + SHARE_TRY + ' 次挑战机会', 1800);
            this.afterGrant(s);
        };
        if (this.onShare) this.onShare(finish);
        else finish(true); // 网页版没法核实是否真的转发了
    }

    // ==================== 广告 ====================

    private applyAd(ok: boolean): void {
        const kind = this.adKind;
        this.ad = null;
        this.adBusy = false;
        if (!ok) {
            this.showToast(kind === 'tries' ? '广告没看完，机会没加上' : '广告没看完，步数没加上');
            this.render();
            return; // 面板保持打开，可以再看或转发
        }
        if (kind === 'tries') {
            const s = this.dayState();
            s.grants += AD_TRIES;
            s.ads++;
            this.afterGrant(s);
            return;
        }
        this.bonus += AD_STEPS;
        this.over = null;
        this.checkpoint();
        if (!this.mute) {
            this.lastLine = pickLine('bonus', this.lastLine);
            this.bubble = { text: this.lastLine, kind: 'bonus', since: this.t, until: this.t + 2.6 };
            this.playVoice(this.lastLine);
        }
        this.showToast('加 ' + AD_STEPS + ' 步', 1600);
        this.render();
    }

    /** kind = 'steps'（步数用完的面板）| 'tries'（每日机会用完的面板） */
    private requestAd(kind?: string): void {
        const k = kind || (this.dailyLock === 'out' ? 'tries' : 'steps');
        if (this.ad || this.adBusy || this.shareBusy) return;
        if (k === 'steps' && (!this.over || this.adsLeft() <= 0)) return;
        if (k === 'tries' && this.dailyLock !== 'out') return;
        this.adKind = k;
        this.adBusy = true;
        this.bubble = null;
        if (this.onAd) { this.onAd((ok) => this.applyAd(ok)); this.render(); return; }
        this.adBusy = false;
        this.ad = { until: this.t + TEST_AD_SEC, total: TEST_AD_SEC, kind: k };
        this.render();
    }

    // ==================== 输入 ====================

    private handleButton(id: string): void {
        if (id === 'room') { this.openRoom(); return; }
        if (this.scene === 'room' && id.startsWith('room:')) {
            void this.roomAction(id.slice(5));
            return;
        }
        switch (id) {
            case 'intro':
                this.field = new Panorama();
                this.introWarmup = 0;
                this.introT = 0;
                this.render();
                break;
            case 'start': if (!this.resumeGame('story')) this.startLevel(0); break;
            case 'l2': if (!this.resumeGame('daily')) this.enterL2(); break;
            case 'back':
                if (this.scene === 'adopt') { this.scene = 'level'; this.pick = -1; this.render(); } // 从挑猫页返回结算页，奖还在
                else { this.scene = 'title'; this.win = null; this.render(); }
                break;
            case 'back2': this.scene = 'title'; this.win = null; this.render(); break;
            // 重开：第一关不扣次数，但每次都换一局新牌面；第二关每日挑战每次重开算一次机会，主线重开不扣
            case 'restart':
            case 'again':
                this.speak('restart');
                if (this.li === 1) {
                    if (this.l2Mode === 'daily') this.enterL2();
                    else this.startLevel(1); // 主线：直接换一局新牌面，不碰每日次数
                } else this.startLevel(0);
                break;
            case 'scout': this.scout(); break;
            case 'swap':
                if (this.limitNow() - this.moves <= 2) { this.showToast('留点步数移动小猫吧'); break; }
                if (!this.anim && this.swaps) {
                    this.swapping = !this.swapping; this.selected = -1; this.hint = null;
                    this.showToast(this.swapping ? '点两个箱子交换顶猫，消耗 2 步' : '已取消换位');
                } else this.showToast('当前无法换位');
                this.render(); break;
            case 'shuffle': this.doShuffle(); break;
            case 'next': this.enterStoryL2(); break;
            case 'autoWin':
                if (this.anim) break;
                this.over = null;
                this.selected = -1;
                this.hint = null;
                this.swapping = false;
                this.declareWin(false, true);
                this.render();
                break;
            case 'previewNext':
                if (this.li === 0) this.enterStoryL2();
                else if (this.stage + 1 < this.boards.length) {
                    this.previewingBoards = true;
                    this.level = this.boards[++this.stage];
                    this.resetLevel();
                }
                break;
            case 'adopt': this.scene = 'adopt'; this.pick = -1; this.render(); break;
            case 'adoptok': this.adoptCat(''); break;
            case 'mute': this.toggleMute(); break;
            case 'bgm': this.toggleBgm(); break;
            // 次数没补上就关面板：这一局不能白玩，直接回首页
            case 'panelclose':
                this.dailyLock = null; this.pending = null;
                this.scene = 'title'; this.win = null; this.render();
                break;
            case 'ad': this.requestAd(); break;
            case 'share': this.requestShare(); break;
            case 'adclose': if (this.ad) this.applyAd(false); break;
            default: break;
        }
    }

    private tapLevel(x: number, y: number): void {
        if (this.anim || this.over || this.ad || this.shuffling || !this.layout) return;
        const boxes = this.layout.boxes;
        const pad = Math.min(this.layout.tapPad, 3);
        for (let i = 0; i < boxes.length; i++) {
            const b = boxes[i];
            if (x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - 21 && y <= b.y + b.h + 6) {
                if (this.swapping) { this.tapSwap(i); this.render(); return; }
                if (this.hint && i === this.hint.from) { this.selected = i; return; }
                this.hint = null;
                if (this.selected < 0) {
                    if (this.tubes[i].length) this.selected = i;
                } else if (this.selected === i) {
                    this.selected = -1;
                } else {
                    this.tryPour(i);
                }
                this.render();
                return;
            }
        }
        if (this.selected >= 0) { this.selected = -1; this.hint = null; this.render(); }
    }

    private tapAdopt(x: number, y: number): void {
        for (let i = 0; i < this.adoptPos.length; i++) {
            const p = this.adoptPos[i];
            const dx = x - p.x, dy = y - p.y;
            if (dx * dx + dy * dy <= 34 * 34) { this.pick = i; this.render(); return; }
        }
    }

    private hit(x: number, y: number): string | null {
        // 音乐按钮：判定形状与绘制共用同一份几何（Painter.hitMusicBtn），
        // 点圆角方块内任意处触发、块外不触发，不再用单独调半径的圆形近似。
        const mx = StrayCatGame.MUSIC_X + StrayCatGame.MUSIC_R;
        const my = StrayCatGame.MUSIC_Y + StrayCatGame.MUSIC_R;
        if (hitMusicBtn(StrayCatGame.MUSIC_R, x - mx, y - my)) return 'bgm';
        // 点击区严格贴齐视觉按钮，只外扩 2px 补偿描边线宽：点按钮图标外一律不触发。
        // （此前外扩到 88×88，导致「按钮图标外一大圈也能触发」，用户反馈按钮都不精确。）
        const PAD = 2;
        let best: string | null = null;
        let bestD = Infinity;
        for (let i = 0; i < this.buttons.length; i++) {
            const b = this.buttons[i];
            if (x < b.x - PAD || x > b.x + b.w + PAD || y < b.y - PAD || y > b.y + b.h + PAD) continue;
            const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
            const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
            if (d < bestD) { bestD = d; best = b.id; }
        }
        return best;
    }

    private onTap(x: number, y: number): void {
        this.ensureBgm(); // 第一次触摸时补播 BGM（平台自动播放策略）
        // 只响应明确的跳过操作，避免微信原生按钮的触摸穿透。
        if (this.profileOnboarding) {
            if (Math.abs(x - 195) <= 95 && Math.abs(y - 495) <= 24) this.closeProfileOnboard();
            else if (this.profileError && Math.abs(x - 195) <= 120 && Math.abs(y - 427) <= 23) {
                this.closeProfileOnboard();
                this.prepareEntryProfile(true);
            }
            return;
        }
        // 开场动画期间：点一下直接跳过
        if (this.introT >= 0) {
            if (this.introPrivacyPending || this.introHidden || this.introWarmup > 0) return;
            this.introT = -1;
            this.render();
            return;
        }
        if (this.scene === 'title' && !this.dailyLock) {
            if (Math.hypot(x - 195 + this.field.offset, y - (390 - this.safeInset - this.gardenHeight * 0.19)) <= 27) {
                if (++this.catTaps === 7) { this.catTaps = 0; this.showToast('爱你小姜同学', 3500); }
                this.render(); return;
            }
            this.catTaps = 0;
        }
        const id = this.hit(x, y);
        if (id) {
            // 按下反馈：0.12 秒内显示按下态
            this.pressedId = id;
            this.pressedUntil = this.t + 0.12;
        }
        // 背景音乐开关任何时候都要能点（包括弹层盖着的时候）
        if (id === 'bgm') { this.handleButton('bgm'); return; }
        if (this.dailyLock) { if (id) this.handleButton(id); return; } // 每日机会用完 / 今日已通关：只认面板按钮
        if (this.ad) { if (id === 'adclose') this.handleButton(id); return; } // 广告播放中只能关广告
        if (this.adBusy || this.shuffling || this.shareBusy) return;
        if (this.scene === 'level' && this.win) {
            // 第二关通关后只有「挑猫」「回首页」
            if (id === 'next' || id === 'again' || id === 'adopt' || id === 'back2') this.handleButton(id);
            return;
        }
        if (this.scene === 'level' && this.over) { if (id) this.handleButton(id); return; } // 只响应面板上的按钮
        if (id) { this.handleButton(id); return; }
        if (this.scene === 'title' && this.garden.spriteFrame) {
            const u = (x - 195 + this.field.offset) / this.gardenHeight;
            const v = (y - 390 + this.safeInset) / this.gardenHeight;
            if (Math.abs(x-195+this.field.offset)<54 && y>382 && y<509) this.hostUntil=this.t+1.25;
            else if (Math.abs(u) < .06 && Math.abs(v) < .075) this.openRoom();
            else if (Math.abs(u + .485) < .09 && Math.abs(v + .05) < .13) this.showToast('秋千还在晃，谁刚刚跳下去了？');
            else if (Math.abs(u - .55) < .13 && Math.abs(v - .14) < .08) this.showToast('嘘，小鸭子在排队游泳呢');
            this.render();
        }
        if (this.living) {
            for (let i = this.spots.length - 1; i >= 0; i--) {
                const p = this.spots[i];
                if (Math.abs(x-p.x) > p.width*.5 || Math.abs(y-p.y) > p.size*.5) continue;
                this.roomIndex = p.index;
                if(this.visitor) this.residents[p.index].react('pet','呼噜…还想再摸摸');
                else if (this.roomPanel === 'home') void this.roomAction('pet');
                else this.residents[p.index].react('pet','喵，你好呀');
                return;
            }
            if (this.roomPanel === 'home' && y >= 365 && y <= 577) {
                this.ball=null;
                this.residents[this.roomIndex]?.call(x - 195 + this.lounge.offset, y);
            }
        }
        if (this.scene === 'level') this.tapLevel(x, y);
        else if (this.scene === 'adopt') this.tapAdopt(x, y);
    }

    private onTouch(e: EventTouch): void {
        const node = this.gfx?.node;
        if (!node) return;
        const camera = director.root?.batcher2D.getFirstRenderCamera(node);
        const transform = node.getComponent(UITransform);
        if (!camera || !transform) return;
        // 与引擎 UI 命中流程一致：屏幕 → 实际渲染相机 → 绘制节点局部坐标。
        // GFX 自带 y 翻转；逆变换同时还原安全区、父节点位移和缩放。
        const p = e.getLocation();
        const world = camera.screenToWorld(new Vec3(), new Vec3(p.x, p.y, 0));
        const local = transform.convertToNodeSpaceAR(world);
        const {x, y} = local;
        const type = e.type;
        if (type === Input.EventType.TOUCH_START) {
            if (this.gesture || this.profileOnboarding || this.dailyLock || this.ad || this.introT >= 0) return;
            const camera = this.living ? this.lounge : this.scene === 'title' ? this.field : null;
            if (!camera) return;
            camera.speed = 0;
            camera.target = null;
            this.gesture = {id:e.getID(), camera, start:x, y, last:x, at:Date.now(), moved:false};
            return;
        }
        const drag = this.gesture;
        if (drag && drag.id !== e.getID()) return;
        if (type === Input.EventType.TOUCH_CANCEL) {
            if (drag) drag.camera.speed = 0;
            this.gesture = null;
            return;
        }
        if (drag) {
            const now = Date.now();
            if (Math.hypot(x-drag.start, y-drag.y) > 8) drag.moved = true;
            if (drag.moved && x !== drag.last) {
                drag.camera.drag(x-drag.last, (now-drag.at)/1000);
                drag.last = x;
                drag.at = now;
                this.render();
            }
            if (type === Input.EventType.TOUCH_END) {
                this.gesture = null;
                if (now-drag.at > 85) drag.camera.speed = 0;
            }
            if (drag.moved) return;
        }
        if (type === Input.EventType.TOUCH_END) this.onTap(x, y);
    }

    private showToast(msg: string, ms: number = 1400): void {
        this.toast = msg;
        this.toastUntil = this.t + ms / 1000;
    }

    // ==================== 渲染 ====================

    private render(): void {
        const g = this.gfx;
        const g2 = this.gfx2;
        if (!g || !g2) return;
        if (!this.profileOnboarding) cancelUserProfile();
        g.clear();
        g2.clear();
        this.clearDynamic();
        this.hideAvatar();
        // 表情 Sprite 只在首页显示；离开关页立即隐藏，避免残留
        if (this.tauntSprite) this.tauntSprite.node.active = false;
        if (this.introT < 0 || this.scene !== 'title') this.catScenes.race(g, -1, 0);
        this.catSprites?.begin();
        this.catScenes.begin();

        // ---- 后景：背景 + 场景（纸箱、按钮底板、气泡）----
        this.frontPass = false;
        this.drawBackground(g);
        if (this.scene === 'title') this.drawTitle(g);
        else if (this.scene === 'level') this.drawLevel(g);
        else if (this.scene === 'adopt') this.drawAdopt(g);
        else if (this.scene === 'room') this.drawRoom(g);

        // ---- 猫（Sprite 层，夹在背景与弹层之间）----
        this.catSprites?.end();
        this.catScenes.end();

        // ---- 弹层：盖住猫和棋盘 ----
        // 弹层严格互斥，只画最上层的那个：广告 > 每日锁 > 通关 / 失败。
        // （曾经三个一起画，点「下一关」时机会用完 → 通关面板和每日锁面板叠成一团）
        this.frontPass = true;
        if (this.profileOnboarding || this.ad || this.dailyLock || (this.scene === 'level' && (this.win || this.over))) this.buttons = [];
        if (this.profileOnboarding) {
            this.hideAvatar();
            this.drawProfileOnboard(g2);
        } else if (this.ad) {
            this.drawAd(g2);
        } else if (this.dailyLock) {
            this.drawDailyLock(g2);
        } else if (this.scene === 'level') {
            if (this.win) this.drawWin(g2);
            else if (this.over) this.drawOver(g2);
        }
        this.drawToast(g2);
        this.drawCatDebug();
        this.frontPass = false;
    }

    /**
     * 画一只猫。参数与旧矢量版 drawCat 同义：id 品种、x/y 脸中心、r 脸半径。
     *
     * 贴图 14 张全部就绪才走 Sprite（避免贴图猫与矢量猫混在一屏里割裂）；
     * 未加载完或有任何一张失败时整体回退矢量绘制，保证箱子里不会空着。
     */
    private cat(id: number, x: number, y: number, r: number): void {
        const cs = this.catSprites;
        if (cs && cs.ready && cs.failed === 0) {
            cs.draw(id, x, y, r);
            return;
        }
        const g = this.gfx;
        if (g) drawCat(g, id, x, y, r);
    }

    /** 画面内诊断（临时）：只在贴图出问题时显示，正常状态不留任何调试文字 */
    private drawCatDebug(): void {
        const cs = this.catSprites;
        if (!cs) return;
        if (cs.ready && cs.failed === 0) return;
        const msg = !cs.ready
            ? '猫贴图加载中…'
            : '贴图失败 ' + cs.failed + ' 张 → 矢量兜底（成功 ' + cs.loaded + '/14）';
        this.label(msg, DESIGN_W / 2, DESIGN_H - 10, 10, PAL.inkSoft, false, 'center');
    }

    private drawBackground(g: Graphics): void {
        const frame = view.getFrameSize();
        const viewport = Math.max(390, 780 * frame.width / frame.height);
        this.interior.node.active = this.scene === 'room' && !!this.interior.spriteFrame;
        if (!this.living) this.catScenes.hideRoom();
        this.garden.node.active = this.scene !== 'room' && !!this.garden.spriteFrame;
        if (this.living) {
            this.lounge.resize(roomWidth, viewport);
            this.interior.node.getComponent(UITransform)!.setContentSize(roomWidth, 860);
            this.interior.node.setPosition(195-this.lounge.offset,-378);
            g.fillColor=new Color(164,90,42);
            g.rect(-700,808,1800,480);g.fill();
            g.fillColor=new Color(126,149,96);
            g.rect(-700,-500,1800,448);g.fill();
            for(let i=0;i<19;i++){
                const x=(i*107+this.t*4)%490-50;
                const y=110+(i*61+this.t*8)%240;
                g.fillColor=new Color(255,255,220,Math.floor(90+80*Math.sin(this.t*1.4+i)));
                g.circle(x,y,1+i%3*.44);g.fill();
            }
            return;
        }
        if (this.scene === 'room') {
            this.interior.node.getComponent(UITransform)!.setContentSize(roomWidth,860);
            this.interior.node.setPosition(195-this.lounge.offset,-378);
            g.fillColor = new Color(255, 233, 201, 156);
            g.rect(-250, -350, 890, 1450); g.fill();
            const print = new Color(237, 191, 146, 36);
            for (let y = -120; y < 990; y += 84) {
                for (let x = -60; x < 500; x += 94) {
                    drawPaw(g, x + (y % 168 === 48 ? 47 : 0), y, 10, print);
                }
            }
            return;
        }
        if (this.garden.node.active) {
            const h = this.gardenHeight = Math.max(780, 390 * frame.height / frame.width, viewport / 1.5);
            this.field.resize(h * 1.5, viewport);
            this.garden.node.getComponent(UITransform)!.setContentSize(h * 1.5, h);
            this.garden.node.setPosition(195 - (this.scene === 'title' ? this.field.offset : 0), -390 + this.safeInset);
        } else drawScene(g, this.t, 440, this.theme.deco);
        if (this.scene !== 'title') {
            g.fillColor = new Color(255, 244, 215, 204);
            g.rect(-250, -350, 890, 1450); g.fill();
        }
    }

    // ==================== 首次头像昵称引导 ====================

    /** 首屏先处理授权，不让检查权限和显示原生按钮消耗动画时长。 */
    private prepareEntryProfile(manual=false): void {
        const request=++this.profileRequest;
        this.introPrivacyPending = true;
        checkPrivacy(allowed => {
            if (!this.isValid || request!==this.profileRequest) return;
            if (!allowed) {
                this.introPrivacyPending = false;
                this.profileOnboarding = true;
                this.profileError = '未完成隐私确认，可以重试或跳过';
                this.render();
                return;
            }
            readAuthorizedProfile(info => {
                if (!this.isValid || request!==this.profileRequest) return;
                this.introPrivacyPending = false;
                if (!info || !info.nick || !info.avatar) {
                    const state=this.room.state();
                    if(info) this.room.setMyProfile(info.nick,info.avatar);
                    if(!manual && state.myNick && state.myAvatar){this.render();return;}
                    this.startProfileOnboard();return;
                }
                if(manual) this.showToast('已更新微信头像和昵称');
                this.profileOnboarding=false;
                cancelUserProfile();
                if (this.room.setMyProfile(info.nick, info.avatar) && (globalThis as any).wx?.cloud) {
                    void this.roomAction('sync');
                }
                this.render();
            });
        });
    }

    private startProfileOnboard(): void {
        this.profileError = '';
        this.profileOnboarding = true;
        this.render(); // 先画遮罩，原生按钮随后浮上来盖在上面
        const request=this.profileRequest;
        requestUserProfile((info, reason) => {
            if (!this.profileOnboarding || request!==this.profileRequest || !this.isValid) return; // 已被 skip 关掉
            if (info) {
                this.room.setMyProfile(info.nick, info.avatar);
                this.showToast(info.nick && info.avatar?'已设置微信头像和昵称':info.nick?'昵称已保存，头像可在好友页重试':'头像已保存，昵称可在好友页重试');
                if ((globalThis as any).wx?.cloud) void this.roomAction('sync');
            } else {
                this.profileError = reason || '未获取到微信资料';
                this.render();
                return;
            }
            this.closeProfileOnboard();
        }, { text: '使用微信头像和昵称', centerY: 427 + this.safeInset });
    }

    /** 关闭首次引导：收起遮罩、销毁可能还挂着的原生按钮 */
    private closeProfileOnboard(): void {
        if (!this.profileOnboarding) return;
        this.profileRequest++;
        this.profileOnboarding = false;
        cancelUserProfile();
        this.render();
    }

    /** 首次引导弹层：全屏暗遮罩 + 居中木牌说明（原生授权按钮由微信浮在木牌下方，不在游戏层里画按钮） */
    private drawProfileOnboard(g: Graphics): void {
        const g2 = g;
        g2.fillColor = C.mask;
        g2.rect(0, 0, DESIGN_W, DESIGN_H);
        g2.fill();
        drawPanel(g2, 30, 244, 330, 293);
        this.label('让好友认出你', 195, 283, 23, C.ink, true);
        this.label('微信头像和昵称会保存在本机和云端', 195, 324, 15, C.inkSoft);
        this.label('好友和知道猫舍号的访客可见', 195, 350, 15, C.inkSoft);
        this.label(this.profileError || '可以跳过，不影响闯关和领养', 195, 379, 13, C.inkSoft);
        if (this.profileError) {
            drawButton(g2, 75, 404, 240, 46, true, false);
            this.label('重试', 195, 427, 16, C.ink, true);
        }
        drawButton(g2, 100, 474, 190, 42, false, false);
        this.label('暂时跳过', 195, 495, 16, C.ink, true);
    }

    private openRoom(): void {
        this.win = null;
        this.scene = 'room';
        this.roomPanel = 'home';
        this.roomIndex = 0;
        this.room.coinLogin();
        this.render();
        this.focusResident();
        if ((globalThis as any).wx?.cloud) void this.roomAction('sync');
    }

    private focusResident() {
        const c = this.residents[this.roomIndex];
        if (c) this.lounge.focus(c.x);
    }

    private async roomAction(action: string): Promise<void> {
        const room = this.room, state = room.state();
        const cats: any[] = room.summary().cats;
        const wx = (globalThis as any).wx;
        const remote = async (data: any) => {
            if (!wx?.cloud) throw Error('好友互动需在微信小游戏中使用');
            if (!this.cloudReady) { wx.cloud.init({ env: 'catroom-d7grjtydn3a9a91b1' }); this.cloudReady = true; }
            return (await wx.cloud.callFunction({ name: 'catRoom', data })).result;
        };
        const sync = async () => {
            let cursor = '';
            do {
                const page = await remote({op:'sync', expectedCode:state.friendCode, profile:room.profileSnapshot(), cursor});
                if (state.friendCode && state.friendCode !== page.code) throw Error('当前微信账号与猫舍不匹配');
                room.setMyCode(page.code);
                room.consume(page.events); cursor = page.cursor;
            } while (cursor);
            while (state.outbox.length) {
                const event = state.outbox[0];
                const reply = await remote(event);
                if (reply.rejected && event.kind === 'feed') {
                    state.stock.food++; delete state.lastFeedAt[event.target];
                } else if (!reply.rejected && event.kind === 'invite') {
                    state.guests = [{ name:event.name, coat:event.coat, until: Date.now()+3600000 }];
                }
                state.outbox.shift(); room.save();
                if (reply.rejected) throw Error(reply.rejected);
            }
        };
        const social = ['friends','add','visit','gift','invite','sync','public'].indexOf(action) >= 0;
        if (social && this.networking) { if(action==='sync') this.syncAgain=true; return; }
        if (social) this.networking = true;
        try {
            if (action === 'start') { this.handleButton('start'); return; }
            if(action==='authorize'){
                if(!wx){this.showToast('请在微信小游戏内授权');return;}
                if(!this.introPrivacyPending) this.prepareEntryProfile(true);
                return;
            }
            if (action === 'throw') {
                const c=this.residents[this.roomIndex];
                if(!c) return;
                const from=this.lounge.offset;
                const x=from+(c.x>from?-112:112);
                this.ball={from,x,y:533,at:this.t};
                c.call(x,533);
                return;
            }
            if (action === 'back') {
                const keepCat = this.roomPanel === 'journal' || this.roomPanel === 'shop';
                if (this.roomPanel === 'home') this.scene = 'title';
                else this.roomPanel = this.roomPanel === 'visit' ? 'friends' : 'home';
                if (!keepCat) this.roomIndex = 0;
            } else if (this.living && ['prev','next','find'].indexOf(action) >= 0) {
                const n = this.residents.length;
                if (n && action !== 'find') this.roomIndex = (this.roomIndex + (action === 'next' ? 1 : -1) + n) % n;
                this.focusResident();
            } else if (action === 'prev') this.roomIndex = Math.max(0,this.roomIndex-1);
            else if (action === 'next') this.roomIndex++;
            else if (action === 'shop') this.roomPanel = 'shop';
            else if (action === 'journal' && cats.length) this.roomPanel = 'journal';
            else if (action.startsWith('buy/')) {
                const result = room.buy(action.slice(4));
                this.showToast(result.ok ? '已购入' : result.msg!);
            } else if (['pet','feed','play'].indexOf(action) >= 0) {
                const key = cats[this.roomIndex]?.key;
                if (key) {
                    const r = action === 'pet' ? room.pet(key, Date.now()/1000) : action === 'feed' ? room.feed(key) : room.play(key);
                    if (r.ok || action === 'pet') {
                        this.residents[this.roomIndex]?.react(action, r.text || '呼噜呼噜…');
                        this.focusResident();
                    } else if (r.msg) this.showToast(r.msg);
                }
            } else if (social) {
                if (action === 'friends') { this.roomPanel = 'friends'; this.roomIndex=0; }
                if (action === 'public') {
                    state.publicRoom = !state.publicRoom; room.save();
                }
                this.render();
                await sync();
                if (action === 'add') {
                    const dialog: any = await new Promise((resolve,reject) => wx.showModal({title:'输入好友的六位猫舍号', editable:true, success:resolve, fail:reject}));
                    if (!dialog.confirm) return;
                    const code = String(dialog.content || '').trim().toUpperCase();
                    if (!/^[A-F0-9]{6}$/.test(code)) throw Error('请输入有效的六位猫舍号');
                    const profile = await remote({op:'visit',target:code});
                    const result = room.addFriend({code, name:(profile && profile.nick) || code});
                    if (!result.ok) throw Error(result.msg);
                    room.applyFriendProfile(code,profile);
                    this.visiting=code;
                } else if (action === 'visit') {
                    this.visiting=room.friendList()[this.roomIndex].code;
                    room.applyFriendProfile(this.visiting,await remote({op:'visit',target:this.visiting}));
                    this.roomIndex=0; this.roomPanel='visit';
                }
                if (action === 'add' || action === 'gift' || action === 'invite') {
                    const friend=state.friends[this.visiting], cat=friend.cats?.[this.roomIndex];
                    if (action !== 'add' && !cat) throw Error('好友还没有领养猫');
                    if (action === 'gift') {
                        const now=Date.now();
                        if (!state.stock.food) throw Error('请先购买猫粮');
                        if (now-(state.lastFeedAt[this.visiting]||0)<room.ROOM.VISIT_COOLDOWN_H*3600000) throw Error('稍后再来喂这位好友的猫');
                        state.stock.food--; state.lastFeedAt[this.visiting]=now;
                    }
                    if (action==='invite' && !(state.publicRoom && friend.publicRoom)) throw Error('双方需开启公共区域');
                    state.outbox.push({op:'send',kind:action==='gift'?'feed':action==='add'?'friend':'invite',
                        target:this.visiting,coat:cat?.coat || 0,catKey:cat?.key || '',name:cat?.name || '',
                        nonce:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)});
                    room.save(); await sync();
                    this.showToast(action==='add'?'已添加好友':action==='gift'?'已送出猫粮':'已邀请好友猫来玩');
                }
            }
        } catch (error) {
            // 微信云调用失败返回的是普通对象 {errCode, errMsg}，不是 Error 实例。
            // 业务错误藏在 errMsg 里的 "errMsg: Error: <业务消息>" 段，要提取出来，
            // 否则填假号/无好友等真实提示会被误判成「云端暂未连接」。
            const e = error as { errMsg?: string; message?: string };
            const raw = String(e?.errMsg || e?.message || (error instanceof Error ? error.message : '') || '');
            const m = raw.match(/errMsg:\s*Error:\s*([^\n]+)/i)
                || raw.match(/cloud\.callFunction[^\n]*?Error:\s*([^\n]+)/i);
            const bizText = m && m[1] ? m[1].split('(callId')[0].split('(trace')[0].trim() : '';
            const text = bizText
                || (raw && !/cloud\.|callFunction|functions execute fail/i.test(raw) ? raw : '云端暂未连接，可稍后同步');
            this.showToast(text);
        } finally {
            if (social) {
                this.networking=false;
                if(this.syncAgain){this.syncAgain=false;void this.roomAction('sync');}
            }
            this.render();
        }
    }

    private drawRoom(g: Graphics): void {
        const r=this.room, s=r.summary(), state=r.state();
        this.hideAvatar(); // 每帧先收起，下面有好友头像的分支再按需显示
        const button=(id:string,x:number,y:number,w:number,text:string,primary=false) =>
            this.btn(g,'room:'+id,x,y,w,40,text,primary);
        const label=(text:string,y:number,size=16) => this.label(text,195,y,size,C.ink,true);
        const pager=(n:number) => {
            this.roomIndex=Math.min(this.roomIndex,Math.max(0,n-1));
            if(n>1) {
                if(this.roomIndex>0) button('prev',35,450,90,'上一位');
                label((this.roomIndex+1)+' / '+n,470);
                if(this.roomIndex+1<n) button('next',265,450,90,'下一位');
            }
        };
        if (this.living) {
            cloudCard(g,97,17,133,41,21);
            this.label(this.roomPanel==='home'?'我的猫舍':'好友猫舍',state.myAvatar && this.roomPanel==='home'?181:164,37,17,C.line,true);
            cloudCard(g,240,20,79,35,17);
            this.catScenes.icon(7,256,36,30);
            this.label(''+s.coins,292,37,14,C.line,true);
        } else {
            if(this.roomPanel!=='shop')drawPanel(g,12,95,366,465);
            cloudCard(g,112,20,166,48,24);
            label(({shop:'猫舍商店',friends:'我的好友',journal:'回家手账'} as Record<string,string>)[this.roomPanel],46,22);
        }
        button('back',14,16,72,'返回');
        if (this.roomPanel === 'journal') {
            pager(s.cats.length);
            const entry = s.cats[this.roomIndex];
            if (!entry) return;
            const cat = r.catByKey(entry.key);
            const notes = cat.memories || {};
            const date = (at: number) => {
                const d = new Date(at);
                return d.getFullYear() + '年' + (d.getMonth()+1) + '月' + d.getDate() + '日';
            };
            this.cat(cat.coat, 72, 151, 34);
            this.label(cat.name + '的回家日', 226, 134, 21, C.ink, true);
            this.label(date(cat.at), 226, 166, 15, C.inkSoft);
            const rows = [
                ['pet', '第一次抚摸', '轻点猫舍里的我'],
                ['feed', '第一顿饭', '等我饿了再喂我'],
                ['play', '第一次玩耍', '用逗猫棒陪我玩'],
            ];
            rows.forEach(([key, title, tip], i) => {
                const y = 225 + 54*i;
                g.fillColor = notes[key] ? new Color(255, 230, 189) : new Color(244, 236, 223);
                g.roundRect(32, y-21, 326, 42, 16); g.fill();
                drawPaw(g, 54, y, 11, notes[key] ? C.orangeDark : C.starOff);
                this.label(title, 123, y, 15, C.ink, true);
                this.label(notes[key] ? date(notes[key]) : tip, 270, y, 14, C.inkSoft);
            });
            label(notes.pet && notes.feed && notes.play ? '「听到你的脚步声，我就知道是家了。」'
                : notes.pet ? '「' + r.line(cat, 'pet') + '」' : '「今晚，我有地方睡啦。」', 403, 16);
            label('你已给 ' + s.cats.length + ' 只小猫一个家', 525, 15);
            return;
        }
        if (this.roomPanel === 'home' && state.myAvatar) {
            this.label((state.myNick||'我').slice(0,1),120,37,14,C.ink,true);
            this.showAvatar(state.myAvatar,120,37,30);
        }

        if(this.roomPanel==='shop') {
            cloudCard(g,20,87,350,49,24);
            [s.coins,s.stock.food,s.stock.toy].forEach((n,i)=>{
                this.catScenes.icon([7,4,5][i],55+i*112,111,38);
                this.label(String(n),100+i*112,112,17,C.line,true);
            });
            r.ITEMS.forEach((it:any,i:number) => {
                const x=16+(i%2)*184, y=153+Math.floor(i/2)*141;
                const owned=s.decor.indexOf(it.id)>=0;
                cloudCard(g,x,y,174,130,21);
                this.catScenes.icon(i<2?4+i:10+i,x+40,y+36,62);
                this.label(it.name,x+116,y+34,17,C.line,true);
                this.label(it.desc,x+87,y+73,12,C.inkSoft,true);
                if(owned) this.label('✓ 已摆放',x+87,y+103,14,C.mintDark,true);
                else {
                    const id='room:buy/'+it.id;
                    drawButton(g,x+25,y+87,124,32,s.coins>=it.price,this.pressedId===id);
                    this.catScenes.icon(7,x+56,y+102,26);
                    this.label(String(it.price),x+98,y+103,15,C.line,true);
                    this.buttons.push({id,x:x+25,y:y+87,w:124,h:32});
                }
            });
            return;
        }
        if(this.roomPanel==='friends') {
            this.label(state.myNick?'我 · '+Array.from(String(state.myNick)).slice(0,8).join(''):'游客',113,128,15,C.ink,true);
            button('authorize',214,107,141,state.myAvatar && state.myNick?'更新微信资料':'授权头像昵称');
            label('我的猫舍号　'+(s.friendCode || '待同步'),172);
            button('add',28,220,155,'加好友',true); button('sync',206,220,155,this.networking?'同步中':'同步');
            pager(s.friends.length);
            const f=s.friends[this.roomIndex];
            if(f) {
                // 好友头像：有 URL 走贴图，否则画首字圆兜底
                const fcx=120, fcy=300, fr=26;
                g.fillColor=C.cream; g.circle(fcx,fcy,fr); g.fill();
                this.label((f.nick||f.name||f.code).slice(0,1),fcx,fcy,22,C.ink,true);
                this.showAvatar(f.avatar||'',fcx,fcy,fr*2);
                this.label((f.nick||f.name||f.code),232,284,17,C.ink,true);
                this.label('猫舍号 '+f.code,232,310,12,C.ink);
                button('visit',75,350,240,'拜访 TA 的猫舍',true);
            } else {
                this.hideAvatar();
                label('还没有好友',340);
            }
            return;
        }
        const own=this.roomPanel==='home', profile=own?s:state.friends[this.visiting];
        this.visitor = own && !profile?.cats?.length;
        const cats:any[]=this.visitor ? [{name:'小橘',coat:1}] : (profile?.cats || []);
        const household = this.visitor ? 'visitor' : own ? 'home' : this.visiting;
        if (household !== this.household) {
            this.household = household;
            this.residents = [];
            this.lounge.offset = this.lounge.speed = 0;
            this.lounge.target = null;
            this.interior.node.setPosition(195, -378);
            this.ball=null;
        }
        while (this.residents.length < cats.length) this.residents.push(new Resident(this.residents.length));
        this.residents.length = cats.length;
        this.roomIndex = Math.min(this.roomIndex, Math.max(0, cats.length - 1));
        const cat = cats[this.roomIndex];
        this.catScenes.furnish(g,profile?.decor || [],this.lounge.offset);
        this.spots = this.catScenes.showRoom(g, cats, this.residents, this.roomIndex, this.lounge.offset);

        if (own) {
            this.shortcut(g,'room:shop',0,43,113,'商店');
            this.shortcut(g,'room:friends',1,347,113,'好友');
            if (!this.visitor) this.shortcut(g,'room:journal',2,43,193,'手账');
            this.shortcut(g,'room:public',3,347,193,s.publicRoom?'公共区开':'公共区关');
            const guest=state.guests.find((v:any)=>v.until>Date.now());
            if(guest && s.publicRoom) {
                this.cat(guest.coat,195,160,24);
                label(guest.name+' 来玩了',196,13);
            }
        } else if (profile) {
            drawPanel(g,87,126,216,46,22);
            this.showAvatar(profile.avatar||'',115,149,32);
            this.label((profile.nick||profile.name||this.visiting).slice(0,10),211,149,15,C.ink,true);
        }
        if (this.ball) {
            const b=this.ball, age=this.t-b.at;
            if(age>2.3) this.ball=null;
            else {
                const k=Math.min(1,age/.72);
                const bx=195+b.from-this.lounge.offset+(b.x-b.from)*(1-(1-k)**2);
                const by=600+(b.y-600)*k-Math.abs(Math.sin(k*Math.PI*2))*100*(1-k);
                this.catScenes.icon(10,bx,by,40,k*320);
            }
        }
        if (cat) {
            const c = this.residents[this.roomIndex];
            const p = this.spots.find(v => v.index === this.roomIndex)!;
            const visible = p.x > 12 && p.x < 378;
            if (visible) {
                const active = c.age < 1.65;
                const msg = active ? c.message : cat.name.slice(0,8) + (c.action==='sleep'?' · 睡着了':c.action==='groom'?' · 洗脸':cat.hungry?' · 饿啦':cat.sad?' · 陪我玩':cat.picky?' · 挑剔':'');
                const w = Math.max(62, msg.length * 14 + 28);
                const x = Math.max(w/2+5,Math.min(385-w/2,p.x)), y = Math.max(256,p.y-p.size/2-24);
                const overlay = this.gfx2;
                overlay.fillColor = C.cream;
                overlay.roundRect(x-w/2,y-15,w,30,15); overlay.fill();
                this.frontPass = true;
                this.label(msg,x,y,13,C.ink,true);
                if (active) {
                    const k = c.age / 1.65;
                    if (c.effect==='feed') this.catScenes.icon(4,p.x+17,c.y-6,55);
                    if (c.effect==='play') this.catScenes.icon(5,p.x+Math.cos(k*9)*58,c.y-147,72,Math.sin(k*8)*25);
                    if(c.effect==='pet') {
                        for(let i=0;i<3;i++)this.catScenes.icon(6,x+(i-1)*(18+23*k),y-20-46*k-i%2*12,22-9*k);
                    }
                }
                this.frontPass = false;
            }
            cloudCard(g,16,586,358,137,30);
            if(cats.length>1) {
                button('prev',25,592,45,'‹');
                button('next',320,592,45,'›');
            }
            const title=this.visitor?'来串门的小橘':cat.name.slice(0,7)+'  ·  '+r.persona(cat.coat).trait+'   '+(this.roomIndex+1)+'/'+cats.length;
            label(visible?title:'找找 '+cat.name.slice(0,7)+'  ›',612,16);
            this.buttons.push({id:'room:find',x:76,y:590,w:238,h:44});
            if(own && !this.visitor) {
                this.label('饱食 '+cat.hunger,68,648,12,C.line,true);
                drawBar(g,103,642,71,11,cat.hunger/100,C.orange);
                this.label('心情 '+cat.mood,229,648,12,C.line,true);
                drawBar(g,266,642,71,11,cat.mood/100,C.mint);
                this.actionChip(g,'room:feed',4,27,668,110,'喂食 '+s.stock.food);
                this.actionChip(g,'room:throw',10,143,668,103,'抛球');
                this.actionChip(g,'room:play',5,252,668,111,'逗猫 '+s.stock.toy);
            } else if (this.visitor) {
                label('通过第二关，就能领养自己的小猫',644,14);
                this.actionChip(g,'room:throw',10,38,665,121,'抛球');
                this.actionChip(g,'start',11,172,665,178,'去闯关',true);
            } else {
                this.actionChip(g,'room:gift',4,35,652,151,'代喂猫粮');
                this.actionChip(g,'room:invite',10,204,652,151,'邀请来玩');
            }
        } else {
            cloudCard(g,42,610,306,54);
            label('好友还没有领养猫',637);
        }
        const hint = (own?'左右滑动看全屋   ·   点地毯叫猫咪过来':'点猫咪打招呼');
        if(!this.toast)this.caption(g,hint,195,748,Math.min(354,hint.length*13+32));
    }

    private caption(g:Graphics,text:string,x:number,y:number,w:number) {
        g.fillColor=new Color(92,50,26,162);
        g.roundRect(x-w/2,y-13,w,26,13);g.fill();
        this.label(text,x,y,Math.min(13,Math.floor((w-8)/text.length)),C.white,true);
    }

    private shortcut(g:Graphics,id:string,icon:number,x:number,y:number,text:string) {
        const pressed=this.pressedId===id;
        this.catScenes.icon(icon,x,y+(pressed?4:0),pressed?50:57);
        this.caption(g,text,x,y+32,Math.max(53,text.length*13+14));
        this.buttons.push({id,x:x-33,y:y-30,w:66,h:74});
    }

    private actionChip(g:Graphics,id:string,icon:number,x:number,y:number,w:number,text:string,primary=false) {
        const pressed=this.pressedId===id;
        drawButton(g,x,y,w,43,primary,pressed);
        const cy=y+21+(pressed?3:0);
        const loaded=this.catScenes.icon(icon,x+23,cy-2,40);
        this.label(text,x+w/2+(loaded?17:0),cy,Math.min(16,Math.floor((w-44)/text.length)),C.line,true);
        this.buttons.push({id,x,y,w,h:43});
    }

    private drawTitle(g: Graphics): void {
        const playing = this.introT >= 0;
        const fall = this.introK(0.05, 0.85);
        const titleY = 116-165*(1-fall);
        this.label('流浪小猫回家',195,titleY,37,C.line,true);
        const logo=this.labelPool[this.labelUsed-1].getComponent(Label)!;
        logo.enableOutline=true;
        logo.outlineWidth=5;
        logo.outlineColor=C.cream;
        drawPaw(g,64,titleY-7,13,C.orangeDark);
        drawPaw(g,326,titleY-7,13,C.orangeDark);

        if (playing) {
            this.catScenes.race(g, this.introT, 390 - this.safeInset + this.gardenHeight * .045);
            if (this.introPrivacyPending || this.profileOnboarding) return;
            if (this.introT < 3.5) {
                g.fillColor = C.cream;
                g.roundRect(145, 697, 100, 32, 16); g.fill();
                this.label('轻触跳过', 195, 713, 14, C.ink, true);
                return;
            }
        }
        // 滑到两侧时让出野餐垫和鸭塘，按钮只沿纵向移动。
        const side = playing ? 0 : Math.min(1, Math.max(0, (Math.abs(this.field.offset) - 105) / 185));
        const drop = side * Math.min(68, 82 - this.safeInset / 2);
        const mainY = 528 + drop + 310 * (1 - this.introK(3.5, 4.02));
        const rowY = 605 + drop + 250 * (1 - this.introK(3.65, 4.2));
        if (!playing) {
            const x=195-this.field.offset;
            this.catScenes.doorstep(g,x,497,this.t,this.t<this.hostUntil);
            if(this.t<this.hostUntil) this.catScenes.icon(6,x+36,365+20*(this.hostUntil-this.t),33);
        }
        this.btn(g,'start',71,mainY,248,57,this.savedStory?'继续游戏':'开始游戏',true);
        this.actionChip(g,'l2',9,36,rowY,151,this.savedDaily?'继续挑战':'每日挑战');
        this.actionChip(g,'room',8,203,rowY,151,'我的猫舍');
        if (playing) return;
        this.caption(g,this.field.offset < -170 ? '‹  苹果树秋千  ›' : this.field.offset > 170 ? '‹  风车鸭塘  ›' : '‹  左右滑动逛花园  ›',195,684+drop,166);
        this.btn(g, 'intro', 18, 16, 78, 34, '重播开场', false);
        drawButton(g, 200, 16, 111, 34, false, this.pressedId === 'mute');
        this.label(this.mute ? '吐槽关' : '吐槽开', 271, 33, 15, C.ink, true);
        this.buttons.push({ id: 'mute', x: 200, y: 16, w: 111, h: 34 });
        if (this.tauntFrames.on && this.tauntFrames.off) this.showTauntFace(220, 32, !this.mute);
        else drawTauntFace(g, 220, 32, 15, !this.mute, this.t);
    }

    private drawLevel(g: Graphics): void {
        const lv = this.level!;
        const lay = this.layout!;
        const limit = this.limitNow();
        const rest = Math.max(0, limit - this.moves);

        this.btn(g, 'back', 16, 15, 65, 40, '返回', false);
        const title = this.li === 0 ? lv.name : (this.previewingBoards ? '试玩' :
            this.l2Mode === 'daily' ? '每日挑战' : lv.name);
        drawSign(g, 195, 35, 196, 42);
        this.label(title, 195, 35, 16, C.cream, true);
        drawPanel(g, 16, 71, 358, 53, 18);
        const k = rest / limit;
        drawBar(g, 30, 83, 229, 12, k, k > 0.5 ? C.mint : k > 0.25 ? C.orange : C.coral);
        this.label('剩 ' + rest + ' 步', 315, 89, 15, C.ink, true);
        const goals = this.starGoals;
        const stars = this.moves <= goals[0] ? 3 : this.moves <= goals[1] ? 2 : 1;
        for (let i = 0; i < 3; i++) drawStar(g, 39 + 19 * i, 110, 8, stars > i);
        this.label(goals[0] + ' 步内三星', 97, 110, 12, C.inkSoft, true, 'left');
        if (this.li === 1 && this.l2Mode === 'daily') {
            this.label('今日剩 ' + this.triesLeft() + ' 次', 315, 110, 12, C.inkSoft);
        }

        // ---- 纸箱 + 猫（点击效果复刻甲方 demo 的 drawBox）----
        for (let i = 0; i < this.tubes.length; i++) {
            const b = lay.boxes[i];
            const sAge = this.t - this.shakeT;
            const shaking = this.shakeI === i && sAge < 0.4
                ? Math.sin(sAge * 60) * 4 * (1 - sAge / 0.4) : 0;
            const lift = this.boxLift(i);
            const sel = this.selected === i || this.hint?.from === i;
            // 承接箱子：当前选中的猫可以倒进来 → 甲方 demo 的橙色呼吸外框
            const canGet = this.hint?.to === i || (!this.swapping && this.selected >= 0 && !sel && canPour(this.tubes, this.selected, i, this.cap));
            drawBox(g, b.x + shaking, b.y, b.w, b.h, sel, lift, canGet, this.t);
            const t = this.tubes[i];
            if (isDoneTube(t, this.cap) || this.hint?.to === i) {
                const cx = b.x + b.w / 2;
                const cy = b.y + b.h - 2;
                g.fillColor = new Color(30, 125, 89);
                g.circle(cx, cy, 10); g.fill();
                this.label(this.hint?.to === i ? '↓' : '✓', cx, cy, 14, C.white, true);
            }
            for (let j = 0; j < t.length; j++) {
                const p = slotPos(b, j);
                // 甲方 demo：选中箱最上面那只猫抬 16px 并持续轻轻浮动
                const topLift = sel && j === t.length - 1 ? 16 + Math.sin(this.t * 7) * 3 : 0;
                this.cat(t[j], p.x + shaking, p.y - lift - topLift, b.r);
            }
        }

        // ---- 飞行中的猫：甲方 demo 逐只错开 0.045 秒、弧高 70 ----
        if (this.anim) {
            const a = this.anim;
            const el = this.t - a.t0;
            for (let k = 0; k < a.n; k++) {
                const u = Math.max(0, Math.min(1, (el - k * 0.045) / (a.dur - 0.1)));
                if (u <= 0) continue;
                const x = a.x0 + (a.x1 - a.x0) * u;
                const y = a.y0 + (a.y1 - a.y0) * u - Math.sin(Math.PI * u) * 70;
                this.cat(a.c, x, y - k * 15, lay.boxes[0].r);
            }
        }

        // ---- 归位爆星：画在最上层（纸箱和飞猫之上）----
        if (this.celebrate) {
            const cp = this.t - this.celebrate.t0;
            if (cp >= 0 && cp <= 0.9) drawMatchBurst(g, this.celebrate.x, this.celebrate.y, cp / 0.9);
        }

        const done = this.countDone();
        const progressY = lay.progressY;
        drawPanel(g, 17, progressY - 14, 356, 30, 15);
        this.label('归位 ' + done + '/' + lv.colors, 32, progressY + 1, 13, C.ink, true, 'left');
        drawBar(g, 115, progressY - 5, 147, 12, done / lv.colors, C.mint);
        this.label('已走 ' + this.moves + ' 步', 358, progressY + 1, 13, C.ink, true, 'right');

        if (!this.win && !this.over) {
            const by = lay.buttonsY;
            let tip = this.swapping ? '选两个箱子交换顶猫 · 消耗 2 步'
                : this.hint ? '点绿色标记的箱子，把小猫送过去'
                : this.stuck ? '暂时没有走法，试试打乱'
                : this.selected >= 0 ? '点同色或空箱移动，再点原箱取消'
                : this.li === 0 ? '点一箱猫，再点同色或空箱' : '换位和探路各用 2 步';
            if (this.shuffling) tip = '正在寻找可解的牌面…';
            if (this.bubble && !this.hint && !this.swapping) this.drawBubble(g, this.bubble.text, by - 49);
            else {
                g.fillColor = new Color(255, 249, 232, 235);
                g.roundRect(35, by - 46, 320, 32, 16); g.fill();
                this.label(tip, 195, by - 30, 14, C.ink, true);
            }
            const skills: [string, string, number, boolean][] = [
                ['shuffle', '打乱', this.shuffles, !this.shuffles || rest <= 1],
                ['swap', this.swapping ? '取消' : '换位', this.swaps, !this.swaps || rest <= 2],
                ['scout', '探路', this.scouts, !this.scouts || rest <= 2],
            ];
            // 去掉撤销后只剩 3 个技能键：84 宽、间距 54，左右各留 15，均匀铺满 360
            skills.forEach(([id, name, count, disabled], i) => {
                const x = 15 + i * 138;
                const locked = disabled || !!this.anim || this.shuffling;
                const dy = this.pressedId === id ? 3 : 0;
                drawButton(g, x, by, 84, 56, id === 'swap' && this.swapping, !!dy, locked);
                this.label(name, x + 42, by + 18 + dy, 16, locked ? C.inkSoft : C.ink, true);
                const detail = id === 'swap' && this.swapping ? '取消换位' : (i === 0 ? '1' : '2') + ' 步 · ' + count + ' 次';
                this.label(detail, x + 42, by + 39 + dy, 11, C.inkSoft, false);
                if (!locked) this.buttons.push({ id, x, y: by, w: 84, h: 56 });
            });
            const hasNext = this.li === 0 || this.stage + 1 < this.boards.length;
            this.btn(g, 'restart', 15, by + 72, hasNext ? 108 : 174, 40, '重来', false);
            if (hasNext) this.btn(g, 'previewNext', 135, by + 72, 112, 40, '下一关', false);
            this.btn(g, 'autoWin', hasNext ? 259 : 201, by + 72, hasNext ? 116 : 174, 40, '一键通关', true);
        }
    }

    /** 箱子落位回弹的抬升量（猫落进箱子后 0.35 秒内轻微下沉再回弹） */
    private boxLift(i: number): number {
        const t0 = this.boxHitT[i];
        if (t0 === undefined || t0 < 0) return 0;
        const dt = this.t - t0;
        if (dt < 0 || dt > 0.35) return 0;
        return Math.sin((dt / 0.35) * Math.PI) * 5;
    }

    private drawBubble(g: Graphics, text: string, y: number): void {
        drawBubble(g, 20, y, DESIGN_W - 40, 38);
        this.cat(1, 48, y + 19, 13);
        this.label(text, DESIGN_W / 2 + 14, y + 19, 13, C.ink, false);
    }

    private drawWin(g: Graphics): void {
        const g2 = g; // 弹层画在 front pass 传入的 GFX2 上，盖住猫
        g2.fillColor = PAL.mask;
        g2.rect(0, 0, DESIGN_W, DESIGN_H);
        g2.fill();
        drawPanel(g2, 45, 214, 300, 336);
        drawPanelHeader(g2, 45, 214, 300, C.orange);

        const w = this.win!;
        // 彩带庆祝（弹层出现后播 2.4 秒）
        const wp = this.winAt >= 0 ? (this.t - this.winAt) / 2.4 : 1;
        if (wp > 0 && wp < 1) drawConfetti(g2, wp);

        this.label('小猫到家啦！', DESIGN_W / 2, 262, 26, C.ink, true);
        // 三颗星：逐颗弹出
        for (let i = 0; i < 3; i++) {
            const sp = this.winAt >= 0 ? (this.t - this.winAt - 0.15 - i * 0.18) / 0.28 : 1;
            const sc = sp <= 0 ? 0 : (sp >= 1 ? 1 : 1 + Math.sin(sp * Math.PI) * 0.35);
            if (sc > 0) drawStar(g2, DESIGN_W / 2 + (i - 1) * 44, 314, 17 * sc, i < w.stars);
        }
        this.label('用了 ' + w.moves + ' 步，最优 ' + this.starGoals[0] + ' 步', DESIGN_W / 2, 358, 15, C.inkSoft);
        if (w.line) this.label(w.line, DESIGN_W / 2, 390, 14, C.ink);

        const isL2 = this.li === 1;
        if (isL2) {
            this.btn(g2, 'adopt', 80, 430, 230, 50, '去挑猫', true);
            this.btn(g2, 'back2', 80, 492, 230, 44, '回到首页', false);
        } else {
            this.btn(g2, 'next', 80, 430, 230, 50, '下一关', true);
            this.btn(g2, 'again', 80, 492, 230, 44, '再玩一次', false);
        }
    }

    private drawOver(g: Graphics): void {
        const g2 = g; // 弹层画在 front pass 传入的 GFX2 上，盖住猫
        g2.fillColor = C.mask;
        g2.rect(0, 0, DESIGN_W, DESIGN_H);
        g2.fill();
        drawPanel(g2, 45, 226, 300, 304);
        drawPanelHeader(g2, 45, 226, 300, C.coral);

        const o = this.over!;
        this.label('步数用完了', DESIGN_W / 2, 274, 26, C.ink, true);
        this.label('还有 ' + o.left + ' 箱没到家', DESIGN_W / 2, 316, 15, C.inkSoft);
        if (o.line) this.label(o.line, DESIGN_W / 2, 348, 14, C.ink);

        const left = this.adsLeft();
        if (left > 0) {
            this.btn(g2, 'ad', 80, 392, 230, 50, '看广告 +' + AD_STEPS + ' 步（剩 ' + left + ' 次）', true);
        } else {
            this.label('今天的广告用完了', DESIGN_W / 2, 416, 14, C.inkSoft);
        }
        this.btn(g2, 'again', 80, 454, 105, 46, '重来', false);
        this.btn(g2, 'autoWin', 195, 454, 115, 46, '一键通关', true);
    }

    private drawDailyLock(g: Graphics): void {
        const g2 = g; // 弹层画在 front pass 传入的 GFX2 上，盖住猫
        g2.fillColor = C.mask;
        g2.rect(0, 0, DESIGN_W, DESIGN_H);
        g2.fill();
        drawPanel(g2, 45, 226, 300, 304);
        drawPanelHeader(g2, 45, 226, 300, C.mint);

        if (this.dailyLock === 'cleared') {
            this.label('第二关今天已经通关啦', DESIGN_W / 2, 276, 22, C.ink, true);
            this.label('明天零点换新牌面，再来挑战', DESIGN_W / 2, 318, 14, C.inkSoft);
            this.btn(g2, 'panelclose', 80, 420, 230, 48, '回首页', true);
            return;
        }
        this.label('第二关 · 今天的机会用完了', DESIGN_W / 2, 276, 21, C.ink, true);
        const shareTip = this.rewardShare
            ? '看一次广告加 ' + AD_TRIES + ' 次，或转发加 ' + SHARE_TRY + ' 次'
            : '看一次广告加 ' + AD_TRIES + ' 次挑战机会';
        this.label(shareTip, DESIGN_W / 2, 316, 13, C.inkSoft);
        this.btn(g2, 'ad', 80, 360, 230, 48, '看广告 +' + AD_TRIES + ' 次', true);
        if (this.rewardShare) {
            this.btn(g2, 'share', 80, 420, 230, 46, '转发 +' + SHARE_TRY + ' 次', false);
            this.btn(g2, 'panelclose', 80, 478, 230, 42, '回首页', false);
        } else {
            // 微信环境不放「分享换次数」按钮，避免诱导分享判罚；只留广告和回首页
            this.btn(g2, 'panelclose', 80, 430, 230, 46, '回首页', false);
        }
    }

    private drawAd(g: Graphics): void {
        const g2 = g; // 弹层画在 front pass 传入的 GFX2 上，盖住猫
        g2.fillColor = new Color(20, 18, 16, 235);
        g2.rect(0, 0, DESIGN_W, DESIGN_H);
        g2.fill();
        const a = this.ad!;
        const rest = Math.max(0, Math.ceil(a.until - this.t));
        this.label('测试广告播放中', DESIGN_W / 2, 330, 22, PAL.white, true);
        this.label('还剩 ' + rest + ' 秒', DESIGN_W / 2, 370, 16, PAL.white);
        this.label('（正式版接入激励视频广告）', DESIGN_W / 2, 404, 12, PAL.inkSoft);
        this.btn(g2, 'adclose', DESIGN_W / 2 - 80, 450, 160, 44, '关闭', false);
    }

    private drawAdopt(g: Graphics): void {
        this.btn(g, 'back', 26, 22, 62, 36, '返回', false);
        drawSign(g, DESIGN_W / 2, 40, 196, 38);
        this.label('选一只带回家', DESIGN_W / 2, 40, 16, C.cream, true);
        this.adoptPos = [];
        for (let i = 0; i < 14; i++) {
            const col = i % 5, row = Math.floor(i / 5);
            const x = (row === 2 ? 85.5 : 49) + col * 73, y = 153 + row * 99;
            this.adoptPos.push({ x, y });
            // 每只猫垫一张奶油圆牌，选中时变橙并带描边
            g.fillColor = C.shadow;
            g.circle(x, y + 4, 33);
            g.fill();
            g.fillColor = this.pick === i ? C.orangeLight : C.cream;
            g.circle(x, y, 33);
            g.fill();
            g.strokeColor = this.pick === i ? C.orangeDark : C.line;
            g.lineWidth = this.pick === i ? 3.5 : 2;
            g.circle(x, y, 33);
            g.stroke();
            this.cat(i + 1, x, y, 24);
        }
        if (this.pick >= 0) {
            const c = byId(this.pick + 1);
            const persona = this.room.persona(c.id);
            drawPanel(g, 29, 413, 332, 91);
            this.label(c.nick + ' · ' + persona.trait, 195, 440, 19, C.ink, true);
            this.label('「' + persona.lines.pet + '」', 195, 475, 14, C.inkSoft);
            this.btn(g, 'adoptok', DESIGN_W / 2 - 110, 520, 220, 52, '带它回家', true);
        } else {
            drawPanel(g, 52, 437, 286, 48);
            this.label('点一只小猫，听听它怎么说', 195, 461, 16, C.ink, true);
        }
        this.label('猫舍已有 ' + this.cats.length + ' 只小猫', 195, 86, 14, C.ink, true);
    }

    private drawToast(g: Graphics): void {
        if (!this.toast) return;
        const w = Math.min(340, 30 + this.toast.length * 15);
        const y = this.scene === 'room' && (this.roomPanel === 'home' || this.roomPanel==='shop') ? 710 : 642;
        drawToastBox(g, w, y);
        this.label(this.toast, DESIGN_W / 2, y + 21, Math.min(14, Math.floor(312 / this.toast.length)), C.white, true);
    }

    // ==================== UI 辅助 ====================

    /** 文字（Label 池复用，避免每帧销毁重建）。弹层期间走 LabelFront 池，保证被弹层盖住的棋盘文字不会透出来 */
    private label(
        text: string, x: number, y: number, size: number, color: Color, bold: boolean = false,
        align: 'center' | 'left' | 'right' = 'center',
    ): void {
        const front = this.frontPass;
        const pool = front ? this.labelPoolFront : this.labelPool;
        const parent = front ? this.labelFront : this.labelBack;
        let node = pool[front ? this.labelUsedFront : this.labelUsed];
        if (!node) {
            node = new Node('Label');
            node.setParent(parent || this.node);
            node.addComponent(UITransform);
            const l = node.addComponent(Label);
            l.verticalAlign = Label.VerticalAlign.CENTER;
            l.overflow = Label.Overflow.NONE;
            pool.push(node);
        }
        node.active = true;
        // 父节点锚点在左上，子节点 position 相对左上角（y 向上为正，故取负）
        node.setPosition(x, -y, 0);
        const l = node.getComponent(Label)!;
        l.enableOutline=false;
        l.string = text;
        l.fontSize = size;
        l.lineHeight = Math.round(size * 1.4);
        l.color = color;
        l.isBold = bold;
        l.horizontalAlign = align === 'left'
            ? Label.HorizontalAlign.LEFT
            : (align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER);
        // overflow=NONE 时内容区宽度 = 文字宽度，Label 不会动锚点（默认 0.5），
        // 所以 LEFT/RIGHT 必须自己把 anchorX 设成 0/1，否则 x 是文字中心而非左/右边界。
        node.getComponent(UITransform)!.setAnchorPoint(
            align === 'left' ? 0 : (align === 'right' ? 1 : 0.5), 0.5);
        if (front) this.labelUsedFront++;
        else this.labelUsed++;
    }

    /** 按钮：登记点击区 + 画立体底板 + 文字 */
    private btn(g: Graphics, id: string, x: number, y: number, w: number, h: number, text: string, primary: boolean): void {
        const pressed = this.pressedId === id;
        drawButton(g, x, y, w, h, primary, pressed, false);
        const size = id === 'start' ? 23 : Math.min(primary ? 17 : 15, Math.floor((w - 12) / text.length));
        this.label(text, x + w / 2, y + h / 2 + (pressed ? 3 : 0), size, C.ink, true);
        this.buttons.push({ id, x, y, w, h });
    }

    private clearDynamic(): void {
        for (let i = this.labelUsed; i < this.labelPool.length; i++) this.labelPool[i].active = false;
        for (let i = this.labelUsedFront; i < this.labelPoolFront.length; i++) this.labelPoolFront[i].active = false;
        this.labelUsed = 0;
        this.labelUsedFront = 0;
        this.buttons = [];
    }
}


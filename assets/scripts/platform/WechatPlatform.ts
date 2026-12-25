/**
 * 微信小游戏平台适配层
 *
 * 设计目标：
 *   1. 账号还没注册时，游戏照常跑（保留 StrayCatGame 里的 mock 广告/分享）；
 *   2. 注册后只需在下方填广告位 ID，真实激励视频立即生效，无需改业务代码；
 *   3. 隐私协议、诱导分享等微信审核红线在这里统一处理。
 *
 * 微信 API 与基础库版本：
 *   - wx.createRewardedVideoAd ....... 基础库 2.0.9+
 *   - wx.getPrivacySetting ............ 基础库 2.32.3+（2023.9 起强制要求）
 *   - wx.requirePrivacyAuthorize ...... 基础库 2.32.3+
 *   - wx.shareAppMessage ............... 基础库 1.0.1+（不能用来发奖励，见下）
 *
 * 合规要点（提审必看）：
 *   - 激励视频是官方唯一认可的「看广告换奖励」方式；
 *   - 「分享换次数」属于诱导分享，微信明确禁止，提审会被拒。
 *     因此本层在微信环境下 share 只做传播，不发奖励（rewardShare=false）；
 *     编辑器/浏览器预览仍保留 mock 的 +1 次，方便本地调试玩法。
 */

// ==================== 配置区（注册账号后填这里） ====================

/** 加步数广告位 ID（mp 后台 → 流量主 → 广告位管理 → 激励视频） */
const AD_UNIT_STEPS = '';
/** 加挑战次数广告位 ID（同上，可复用同一个广告位） */
const AD_UNIT_TRIES = '';
/** 是否启用隐私协议弹窗（game.json 需同时配 __usePrivacyCheck__: true） */
const ENABLE_PRIVACY = true;

// ==================== 类型（避免依赖 @types/wx） ====================

type Done = (ok: boolean) => void;

interface WxAd {
    load(): Promise<void>;
    show(): Promise<void>;
    onClose(cb: (res: { isEnded?: boolean }) => void): void;
    offClose(cb: (res: { isEnded?: boolean }) => void): void;
    onError(cb: (err: unknown) => void): void;
    offError(cb: (err: unknown) => void): void;
}

interface WxUserInfo {
    nickName?: string;
    avatarUrl?: string;
}

type ProfileReply = {userInfo?: WxUserInfo | string; rawData?: string; errMsg?: string; errCode?: number; errno?: number};

interface WxUserInfoButton {
    onTap(cb: (res: ProfileReply) => void): void;
    offTap?(cb: (res: { userInfo?: WxUserInfo }) => void): void;
    destroy(): void;
    show?(): void;
    hide?(): void;
}

interface Wx {
    getSetting?(opt: {
        success: (res: { authSetting?: Record<string, boolean> }) => void;
        fail: () => void;
    }): void;
    getUserInfo?(opt: {
        withCredentials: false;
        lang: 'zh_CN';
        success: (res: ProfileReply) => void;
        fail: () => void;
    }): void;
    createRewardedVideoAd(opt: { adUnitId: string }): WxAd;
    createUserInfoButton?(opt: {
        type: 'text';
        withCredentials: false;
        lang: 'zh_CN';
        text: string;
        style: Record<string, string | number>;
    }): WxUserInfoButton;
    shareAppMessage(opt: { title: string; path?: string; imageUrl?: string }): void;
    getPrivacySetting(opt: {
        success?: (res: { needAuthorization: boolean }) => void;
        fail?: (err: unknown) => void;
    }): void;
    requirePrivacyAuthorize(opt: { success?: () => void; fail?: () => void }): void;
    showToast?(opt: { title: string; icon?: string }): void;
}

/** 取全局 wx；浏览器/编辑器里没有，返回 null */
function getWx(): Wx | null {
    try {
        const g = globalThis as unknown as { wx?: Wx };
        return g.wx && typeof g.wx.createRewardedVideoAd === 'function' ? g.wx : null;
    } catch (e) {
        return null;
    }
}

// ==================== 能力声明 ====================

export interface PlatformCaps {
    /** 真机微信环境 */
    isWx: boolean;
    /** 微信环境不发「分享换奖励」，编辑器预览保留 mock */
    rewardShare: boolean;
    /** 广告位是否已配置 */
    adReady: boolean;
}

/** 主控制器要实现的注入口（与 StrayCatGame 的 public 字段一致） */
export interface PlatformHost {
    onAd: ((done: Done) => void) | null;
    onShare: ((done: Done) => void) | null;
    rewardShare: boolean;
}

// ==================== 实现 ====================

/** 当前广告实例缓存：同一广告位只创建一个，重复 show 才不会报错 */
const adCache: Record<string, WxAd> = {};

function getAd(unitId: string): WxAd | null {
    const wx = getWx();
    if (!wx || !unitId) return null;
    if (!adCache[unitId]) {
        try {
            adCache[unitId] = wx.createRewardedVideoAd({ adUnitId: unitId });
        } catch (e) {
            return null;
        }
    }
    return adCache[unitId];
}

/** 播放激励视频：只有完整看完（isEnded）才发奖励 */
function playAd(kind: 'steps' | 'tries'): (done: Done) => void {
    const unitId = kind === 'steps' ? AD_UNIT_STEPS : AD_UNIT_TRIES;
    return (done: Done): void => {
        const ad = getAd(unitId);
        if (!ad) { done(false); return; }

        let settled = false;
        const finish = (ok: boolean): void => {
            if (settled) return;
            settled = true;
            ad.offClose(onClose);
            ad.offError(onError);
            done(ok);
        };
        const onClose = (res: { isEnded?: boolean }): void => finish(!!(res && res.isEnded));
        const onError = (_e: unknown): void => finish(false);

        ad.onClose(onClose);
        ad.onError(onError);
        // load 失败也尝试直接 show（微信有时会自动预加载）
        ad.load()
            .then(() => ad.show())
            .catch(() => { ad.show().catch(() => finish(false)); });
    };
}

/** 分享：微信环境只做传播，不给奖励（合规要求） */
function shareOnly(): void {
    const wx = getWx();
    if (!wx) return;
    wx.shareAppMessage({
        title: '流浪小猫回家 · 帮小猫找到家',
        path: '',
    });
}

/** 隐私检查通过后才能继续请求微信头像昵称。 */
export function checkPrivacy(done: Done): void {
    const wx = getWxDirect();
    if (!wx || !ENABLE_PRIVACY || typeof wx.getPrivacySetting !== 'function') {
        done(true);
        return;
    }
    try {
        wx.getPrivacySetting({
            success: (res) => {
                if (!res || !res.needAuthorization) { done(true); return; }
                if (typeof wx.requirePrivacyAuthorize !== 'function') { done(false); return; }
                wx.requirePrivacyAuthorize({
                    success: () => done(true),
                    fail: () => done(false),
                });
            },
            fail: () => done(false),
        });
    } catch (e) {
        done(false);
    }
}

// ==================== 头像昵称授权 ====================

/** 当前挂着的原生授权按钮（微信群 / canvas 之上），切换场景或重复点击时先销毁，避免叠加 */
let profileBtn: WxUserInfoButton | null = null;

/** 直接取全局 wx，不用 getWx()——后者以广告 API 判环境，没开流量主的正式号会被误判成编辑器 */
function getWxDirect(): (Wx & { getWindowInfo?: () => { windowWidth?: number; windowHeight?: number }; getSystemInfoSync?: () => { windowWidth?: number; windowHeight?: number } }) | null {
    try {
        const g = globalThis as unknown as { wx?: Wx & { getWindowInfo?: () => { windowWidth?: number; windowHeight?: number }; getSystemInfoSync?: () => { windowWidth?: number; windowHeight?: number } } };
        return g.wx || null;
    } catch (e) {
        return null;
    }
}

type PlayerProfile = { nick: string; avatar: string };

function parseProfile(res?: ProfileReply): PlayerProfile | null {
    let nick='', avatar='';
    for(const raw of [res?.userInfo,res?.rawData]){
        if(!raw) continue;
        try {
            const u:WxUserInfo=typeof raw==='string'?JSON.parse(raw):raw;
            const name=typeof u?.nickName==='string'?u.nickName.trim():'';
            if(name==='微信用户' || name==='WeChat User') continue;
            if(!nick && name) nick=name;
            if(!avatar && typeof u?.avatarUrl==='string'){
                const url=u.avatarUrl.trim().replace(/^http:\/\/((?:[\w-]+\.)*qlogo\.cn)\//i,'https://$1/');
                if(/^https:\/\//i.test(url))avatar=url;
            }
        } catch { /* 个别基础库只填充其中一个字段 */ }
    }
    return nick || avatar ? {nick,avatar} : null;
}

function readInfo(wx:Wx,done:(p:PlayerProfile|null)=>void){
    let settled=false;
    const finish=(profile:PlayerProfile|null)=>{
        if(settled)return;
        settled=true;clearTimeout(timer);done(profile);
    };
    const timer=setTimeout(()=>finish(null),4000);
    try {
        if(!wx.getUserInfo){finish(null);return;}
        wx.getUserInfo({withCredentials:false,lang:'zh_CN',success:r=>finish(parseProfile(r)),fail:()=>finish(null)});
    } catch {finish(null);}
}

/** 只读已有授权。未授权或微信未返回完整资料时，交给首页的原生按钮。 */
export function readAuthorizedProfile(done: (profile: PlayerProfile | null) => void): void {
    const wx = getWxDirect();
    if (!wx?.getSetting || !wx.getUserInfo) { done(null); return; }
    let settled = false;
    const finish = (value: PlayerProfile | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        done(value);
    };
    const fail = () => finish(null);
    const timer = setTimeout(fail, 4000);
    try {
        wx.getSetting({
            success: res => {
                if (settled || !res?.authSetting?.['scope.userInfo']) { fail(); return; }
                readInfo(wx,finish);
            },
            fail,
        });
    } catch { fail(); }
}

export interface ProfileBtnOpt {
    /** 按钮文案，默认「点此授权头像和昵称」 */
    text?: string;
    /** SHOW_ALL 设计坐标，包含游戏节点的安全区偏移。 */
    centerY?: number;
}
export function requestUserProfile(
    done: (info: PlayerProfile | null, reason?: string) => void,
    opt?: ProfileBtnOpt,
): void {
    const wx = getWxDirect();
    if (!wx || typeof wx.createUserInfoButton !== 'function') { done(null, '当前微信环境不支持头像授权'); return; }
    try {
        const info = wx.getWindowInfo?.() ?? wx.getSystemInfoSync?.();
        const w = (info && info.windowWidth) || 390, h = (info && info.windowHeight) || 780;
        const scale = Math.min(w / 390, h / 780);
        const bw = Math.round(240 * scale), bh = Math.round(46 * scale);
        const style: Record<string, string | number> = {
            left: Math.round((w - bw) / 2),
            top: Math.round(h / 2 + ((opt?.centerY ?? 440) - 390) * scale - bh / 2),
            width: bw, height: bh, lineHeight: bh,
            backgroundColor: '#e79a3c', color: '#ffffff',
            textAlign: 'center', fontSize: 16, borderRadius: 23,
        };
        cancelUserProfile(); // 先清掉上一次的，避免叠加
        const btn = wx.createUserInfoButton({ type: 'text', withCredentials:false, lang:'zh_CN', text: (opt && opt.text) || '点此授权头像和昵称', style });
        profileBtn = btn;
        let settled = false;
        btn.onTap((res) => {
            if (settled || profileBtn !== btn) return;
            settled = true;
            try { btn.destroy(); } catch (e) { /* ignore */ }
            if (profileBtn === btn) profileBtn = null;
            const profile = parseProfile(res);
            const msg = res?.errMsg || '';
            if (/privacy/i.test(msg)) {
                // 仅凭 privacy 不能区分未声明接口、授权未完成等情况。不要记录用户资料。
                console.warn('[微信头像昵称] createUserInfoButton.onTap', res?.errno ?? res?.errCode, msg);
                done(null, '微信隐私授权未完成，请重试或跳过');
                return;
            }
            if (/deny|denied|cancel/i.test(msg)) { done(null, '已取消授权'); return; }
            if (profile?.nick && profile.avatar) {done(profile);return;}
            // 按钮已确认授权时直接补读，避免 getSetting 尚未刷新导致误判。
            if (/:ok\b/i.test(msg) || profile) {
                readInfo(wx, extra=>{
                    const nick=profile?.nick || extra?.nick || '';
                    const avatar=profile?.avatar || extra?.avatar || '';
                    if(nick || avatar) done({nick,avatar});
                    else done(null,'微信未返回头像昵称，请检查授权设置');
                });
                return;
            }
            console.warn('[微信资料] 按钮回调异常',res?.errno ?? res?.errCode,msg);
            done(null,'微信未返回资料，可重试或跳过');
        });
        btn.show?.();
    } catch (e) {
        cancelUserProfile();
        console.warn('[微信头像昵称] 原生按钮创建失败', e);
        done(null, '微信授权按钮创建失败');
    }
}

/** 销毁尚未点击的授权按钮（切场景 / 点返回时调用），避免原生按钮残留在画面上 */
export function cancelUserProfile(): void {
    if (profileBtn) {
        try { profileBtn.destroy(); } catch (e) { /* ignore */ }
        profileBtn = null;
    }
}

/**
 * 把平台能力注入主控制器。浏览器/编辑器或广告位未配置时：
 *   - onAd / onShare 保持 null → StrayCatGame 继续走 mock，本地玩法不受影响；
 *   - rewardShare 保持 true → 预览里「转发 +1 次」照旧可测。
 * 真机微信且配了广告位时：onAd 换成真实激励视频，rewardShare 关掉。
 */
/** 微信安全区（像素），用于避让刘海状态栏与右上角胶囊按钮 */
export interface SafeAreaPx {
    /** 刘海/状态栏下沿距屏幕顶部的像素 */
    topPx: number;
    /** 胶囊按钮下沿距屏幕顶部的像素 */
    menuBottomPx: number;
    /** 窗口高度像素，用于把像素换算到设计坐标 */
    windowHeightPx: number;
}

/**
 * 读取微信安全区。编辑器/浏览器没有 wx，返回 null（此时 UI 保持原位、不下移）。
 * 只依赖全版本都有的 getSystemInfoSync，胶囊接口缺失时按 0 处理。
 */
export function getSafeAreaPx(): SafeAreaPx | null {
    // 注意：这里不能调用 getWx()——它以 createRewardedVideoAd 是否存在判微信环境，
    // 测试号/未开流量主的账号没有广告 API，会被误判成编辑器环境，安全区整个失效。
    // 安全区只依赖各基础库版本都有的系统信息接口，直接看 globalThis.wx 即可。
    try {
        type WxFull = Wx & {
            getWindowInfo?: () => { safeArea?: { top: number }; statusBarHeight?: number; windowHeight?: number; screenHeight?: number };
            getSystemInfoSync?: () => { safeArea?: { top: number }; statusBarHeight?: number; windowHeight?: number; screenHeight?: number };
            getMenuButtonBoundingClientRect?: () => { bottom: number };
        };
        const g = globalThis as unknown as { wx?: WxFull };
        const w = g.wx;
        if (!w) return null;
        const info = w.getWindowInfo ? w.getWindowInfo() : (w.getSystemInfoSync ? w.getSystemInfoSync() : null);
        if (!info) return null;
        const topPx = (info.safeArea && info.safeArea.top) || info.statusBarHeight || 0;
        const windowHeightPx = info.windowHeight || info.screenHeight || 0;
        let menuBottomPx = 0;
        if (w.getMenuButtonBoundingClientRect) {
            const m = w.getMenuButtonBoundingClientRect();
            if (m) menuBottomPx = m.bottom || 0;
        }
        if (!windowHeightPx) return null;
        return { topPx: topPx || 0, menuBottomPx: menuBottomPx || 0, windowHeightPx };
    } catch (e) {
        return null;
    }
}

export function setupPlatform(host: PlatformHost): PlatformCaps {
    const wx = getWx();
    if (!wx) {
        return { isWx: false, rewardShare: true, adReady: false };
    }
    const adReady = !!(AD_UNIT_STEPS || AD_UNIT_TRIES);
    if (adReady) {
        host.onAd = (done: Done): void => {
            const wxAd = getWx();
            // 用 「步数」 广告位兜底：两个 ID 都没填时不会走到这里
            const kind = AD_UNIT_STEPS ? 'steps' : 'tries';
            if (wxAd) playAd(kind)(done); else done(false);
        };
    }
    host.onShare = (done: Done): void => {
        shareOnly();
        done(false); // 微信环境不发分享奖励
    };
    return { isWx: true, rewardShare: false, adReady };
}

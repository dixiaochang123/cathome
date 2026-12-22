/**
 * 每日主题（移植自甲方 demo 的 js/themes.js）。
 *
 * 按「今天是星期几」给一套背景配色和一句主题词；固定节日优先于星期。
 * 只决定观感（天空、地面、地平线上的装饰）和文案，不影响玩法与难度。
 *
 * 想加节日：往 SPECIAL 里加一条，键是 '月-日'。农历节日（春节、中秋等）每年日期不同，
 * 需要另接日历，这里先不放。
 *
 * 主题是写死的表，不是每天现生成的；以后要「每天 AI 生成主题」时，
 * 把 forDate 换成读接口结果即可，字段不变。
 */

export interface DailyTheme {
    id: string;
    name: string;
    tagline: string;
    /** 天空渐变 [顶部, 底部] */
    sky: [string, string];
    ground: string;
    /** 地平线上的装饰 */
    deco: 'sun' | 'sunset' | 'moon' | 'none';
    /** 标题页飘几朵云 */
    clouds: boolean;
    special?: boolean;
}

/** 索引 0 是占位（Date.getDay() 的 0 = 周日），实际从 1 开始用 */
export const WEEK: (DailyTheme | null)[] = [
    null,
    { id: 'mon', name: '周一', tagline: '周一，先把小猫安顿好', sky: ['#dcebff', '#f1e6d6'], ground: '#cfdcc4', deco: 'none', clouds: false },
    { id: 'tue', name: '周二', tagline: '周二，慢慢倒不着急', sky: ['#e3f1ff', '#f6ead8'], ground: '#d4dfc6', deco: 'sun', clouds: true },
    { id: 'wed', name: '周三', tagline: '周三过半，归位过半', sky: ['#d6e9f7', '#f3e4cf'], ground: '#ccdcc9', deco: 'none', clouds: true },
    { id: 'thu', name: '周四', tagline: '周四，尾巴摇一摇再倒', sky: ['#e9e6ff', '#f7e7d6'], ground: '#d6d9c6', deco: 'sun', clouds: false },
    { id: 'fri', name: '周五', tagline: '抓到猫猫就下班', sky: ['#ffd9a8', '#ffb98a'], ground: '#e9b985', deco: 'sunset', clouds: false },
    { id: 'sat', name: '周六', tagline: '周六，晒着太阳慢慢来', sky: ['#bfe3ff', '#fdf3e3'], ground: '#cfe5b4', deco: 'sun', clouds: true },
    { id: 'sun', name: '周日', tagline: '周日，把小猫送回家歇着', sky: ['#d5e8ff', '#f4e6d2'], ground: '#d9dcc4', deco: 'none', clouds: true },
];

export const SPECIAL: Record<string, DailyTheme> = {
    '01-01': { id: 'newyear', name: '元旦', tagline: '新年第一天，小猫也要回家', sky: ['#ffe3ec', '#fff1d6'], ground: '#e3c9b4', deco: 'sun', clouds: true, special: true },
    '02-14': { id: 'valentine', name: '情人节', tagline: '带一只小猫回家过节', sky: ['#ffd9e3', '#ffe9d6'], ground: '#ecc4b4', deco: 'sunset', clouds: true, special: true },
    '05-01': { id: 'labour', name: '劳动节', tagline: '劳动节，把纸箱整理干净', sky: ['#ffe9c9', '#ffd9a8'], ground: '#dcc59a', deco: 'sun', clouds: false, special: true },
    '06-01': { id: 'children', name: '儿童节', tagline: '儿童节，小猫也想过节', sky: ['#c9ecff', '#fdf3e3'], ground: '#cfe5b4', deco: 'sun', clouds: true, special: true },
    '10-01': { id: 'national', name: '国庆节', tagline: '国庆节，给小猫一面红旗', sky: ['#ffd9c2', '#ffe6c9'], ground: '#e6bf94', deco: 'sun', clouds: false, special: true },
    '12-31': { id: 'yearend', name: '跨年夜', tagline: '今年最后一箱，送它回家', sky: ['#cfc6f3', '#f7cdb8'], ground: '#b9a7d4', deco: 'moon', clouds: false, special: true },
};

function pad2(n: number): string {
    return (n < 10 ? '0' : '') + n;
}

/** 本地日期键：年-月-日。「每天」按设备本地时区算，零点换一天。 */
export function dayKey(now?: number): string {
    const d = new Date(now === undefined ? Date.now() : now);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function forDate(now?: number): DailyTheme {
    const d = new Date(now === undefined ? Date.now() : now);
    const key = pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    return SPECIAL[key] || (WEEK[d.getDay()] as DailyTheme);
}

/** 距离明天零点还有多少毫秒 */
export function msToTomorrow(now?: number): number {
    const d = new Date(now === undefined ? Date.now() : now);
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
    return next.getTime() - d.getTime();
}

export function countdown(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    return pad2(h) + ':' + pad2(m) + ':' + pad2(ss);
}

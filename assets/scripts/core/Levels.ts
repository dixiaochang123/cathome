/**
 * 关卡数据（移植自甲方 demo 的 js/levels.js）。
 *
 * 第一关固定：数值来源 tools/gen_levels.js 扫描（400 个种子全部可解）。
 *   optimal = 求解器算出的最优步数；traps = 求解器探过的分支节点数。
 *   limit = 步数上限，用完即失败（可看广告加步或重来）。
 *     20 = 最优的 2.5 倍：上手关给足容错；机器「随便走」正好 20 步，刚好压线能过。未经试玩验证 [PLACEHOLDER]。
 *   shuffles = 每关可用的「打乱」次数（打乱算 1 步）：上手关只给 1 次免得被当抽卡刷。
 *
 * 第二关随机：每次进入从关卡池（core/PoolL2.ts，离线生成）取一局，
 *   并避开本机最近玩过的 RECENT_N 局。14 色 / 16 箱 / 2 空箱。
 *   星级线与步数上限按每局最优步数等比给，比例沿用原第二关（二星 4/3，上限 1.25），
 *   难度来自牌局本身，不靠卡步数。未经试玩验证 [PLACEHOLDER]。
 *   池子缺失时退回原固定牌局（种子 58，10 色）。
 */

import { POOL_L2 } from './PoolL2';
import { solve } from './SortSolver';

/** 存档接口：平台无关。Cocos 侧用 sys.localStorage 实现。 */
export interface Storage {
    get(key: string): string | null;
    set(key: string, value: string): void;
}

export type SolutionStep = [number, number];

export interface LevelData {
    id: number;
    name: string;
    colors: number;
    cap: number;
    seed: number;
    optimal: number;
    /** 求解器探过的分支节点数（池子生成的关卡没有这个值） */
    traps?: number;
    /** [三星步数上限, 二星步数上限] */
    stars: number[];
    /** 步数上限，用完即失败 */
    limit: number;
    /** 可用的「打乱」次数（打乱算 1 步） */
    shuffles: number;
    tip: string[];
    tubes: number[][];
    /** 最优走法（仅关卡池生成的第二关有） */
    solution?: SolutionStep[];
    /** 标记这一关要从池子里取 */
    pool?: boolean;
}

const L1: LevelData = {
    id: 1,
    name: '第一关 · 楼下花坛',
    colors: 3,
    cap: 4,
    seed: 41,
    optimal: 8,
    traps: 17,
    stars: [8, 11],
    limit: 20,
    shuffles: 1,
    tip: ['点纸箱拿起最上面的小猫，再点另一个纸箱放进去。', '只能放在同色小猫上面，或者空箱里。'],
    tubes: [[2, 1, 3, 1], [1, 3, 1, 3], [2, 2, 2, 3], [], []],
};

const L2_TIP = ['把所有小猫按花色归位到纸箱里就能通关。', '卡住就点「打乱」（算 1 步），步数用完可看广告加步。'];

const RECENT_KEY = 'cat-home-l2-recent';
const RECENT_N = 12;

/** 原固定牌局，只做兜底 */
const L2_FIXED: LevelData = {
    id: 2,
    name: '第二关 · 深巷纸箱堆',
    colors: 10,
    cap: 4,
    seed: 58,
    optimal: 33,
    traps: 57386,
    stars: [33, 44],
    limit: 42,
    shuffles: 3,
    tip: L2_TIP,
    tubes: [[1, 6, 10, 10], [3, 5, 4, 2], [9, 4, 8, 2], [3, 2, 5, 6], [9, 7, 6, 6], [3, 7, 8, 1], [9, 3, 1, 2], [10, 9, 4, 10], [8, 4, 5, 8], [1, 7, 7, 5], [], []],
};

/** 第二关模板：进入时再填牌面 */
const L2_TEMPLATE = { id: 2, name: '第二关 · 深巷纸箱堆', colors: 14, cap: 4, shuffles: 3, tip: L2_TIP, pool: true };

/**
 * 关卡池条目：最优步数|16 箱牌面|最优走法
 * 牌面每箱 4 位，1-9、a-e 是毛色（1..14），0 是空位；走法每步 2 位十六进制 = 起点、终点箱号。
 */
function decode(entry: string): { optimal: number; tubes: number[][]; solution: SolutionStep[] } {
    const p = entry.split('|');
    const tubes: number[][] = [];
    for (let i = 0; i < 16; i++) {
        const t: number[] = [];
        for (let k = 0; k < 4; k++) {
            const c = parseInt(p[1].charAt(i * 4 + k), 36);
            if (c) t.push(c);
        }
        tubes.push(t);
    }
    const solution: SolutionStep[] = [];
    for (let k = 0; k < p[2].length; k += 2) {
        solution.push([parseInt(p[2].charAt(k), 16), parseInt(p[2].charAt(k + 1), 16)]);
    }
    return { optimal: parseInt(p[0], 10), tubes, solution };
}

/** 用池里第 index 局拼出一关 */
function buildL2(index: number): LevelData {
    const d = decode(POOL_L2[index]);
    const lv: LevelData = {
        ...L2_TEMPLATE,
        seed: index,
        optimal: d.optimal,
        tubes: d.tubes,
        solution: d.solution,
        stars: [d.optimal, Math.ceil((d.optimal * 4) / 3)],
        limit: Math.ceil(d.optimal * 1.25),
    };
    return lv;
}

/** 随机取一局，避开本机最近玩过的几局；把这次取的记进最近列表 */
export function pickL2(storage: Storage): LevelData {
    if (!POOL_L2 || !POOL_L2.length) return L2_FIXED;
    let recent: number[] = [];
    try {
        recent = JSON.parse(storage.get(RECENT_KEY) || '[]') || [];
    } catch (e) {
        recent = [];
    }
    if (!Array.isArray(recent)) recent = [];
    const fresh: number[] = [];
    for (let i = 0; i < POOL_L2.length; i++) if (recent.indexOf(i) < 0) fresh.push(i);
    if (!fresh.length) fresh.push(0);
    const index = fresh[Math.floor(Math.random() * fresh.length)];
    recent.push(index);
    if (recent.length > RECENT_N) recent = recent.slice(recent.length - RECENT_N);
    try {
        storage.set(RECENT_KEY, JSON.stringify(recent));
    } catch (e) {
        /* 存不了就只随机不避重 */
    }
    return buildL2(index);
}

export const LEVELS: LevelData[] = [L1, L2_TEMPLATE as LevelData];

export { L2_FIXED };

// ==================== 第一关随机牌面 ====================
// 第一关原本是写死的一局（seed 41），每次进去小猫位置都一样。
// 现在每次进第一关都现生成一局：3 色 / 5 箱（3 满 2 空），用求解器验证可解，
// 并把最优步数卡在 7~10 之间，保证它仍然是「上手关」而不是变难。

const L1_RECENT_KEY = 'cat-home-l1-recent';
const L1_RECENT_N = 12;
/** 最优步数允许区间（原来那局是 8） */
const L1_OPT_MIN = 7;
const L1_OPT_MAX = 10;

/** 随机生成一局可解的第一关；200 次尝试都失败返回 null，由调用方退回固定牌局 */
function genL1(): { tubes: number[][]; optimal: number } | null {
    for (let attempt = 0; attempt < 200; attempt++) {
        const cats: number[] = [];
        for (let c = 1; c <= 3; c++) for (let k = 0; k < 4; k++) cats.push(c);
        // Fisher-Yates 洗牌
        for (let i = cats.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = cats[i]; cats[i] = cats[j]; cats[j] = tmp;
        }
        const tubes = [cats.slice(0, 4), cats.slice(4, 8), cats.slice(8, 12), [], []];
        // 有已经纯色的满箱 = 白送一箱，重抽（空箱要排除，否则 every 恒为 true）
        if (tubes.some((t) => t.length > 0 && t.every((c) => c === t[0]))) continue;
        const r = solve(tubes, 4, { maxNodes: 20000, timeCapMs: 60 });
        if (!r.solved) continue;
        if (r.optimal < L1_OPT_MIN || r.optimal > L1_OPT_MAX) continue;
        return { tubes, optimal: r.optimal };
    }
    return null;
}

/** 进第一关时取一局：随机生成 + 避开本机最近玩过的几局 */
export function pickL1(storage: Storage): LevelData {
    let recent: string[] = [];
    try {
        recent = JSON.parse(storage.get(L1_RECENT_KEY) || '[]') || [];
    } catch (e) {
        recent = [];
    }
    if (!Array.isArray(recent)) recent = [];

    let g: { tubes: number[][]; optimal: number } | null = null;
    for (let round = 0; round < 6 && !g; round++) {
        const cand = genL1();
        if (!cand) break;
        const k = cand.tubes.map((t) => t.join('')).join('|');
        if (recent.indexOf(k) < 0) { g = cand; break; }
    }
    // 生成失败（极端情况）或一直撞到最近玩过的：退回固定牌局
    if (!g) return L1;

    const key = g.tubes.map((t) => t.join('')).join('|');
    recent.push(key);
    if (recent.length > L1_RECENT_N) recent = recent.slice(recent.length - L1_RECENT_N);
    try {
        storage.set(L1_RECENT_KEY, JSON.stringify(recent));
    } catch (e) {
        /* 存不了就只随机不避重 */
    }

    return {
        ...L1,
        seed: 0,
        optimal: g.optimal,
        tubes: g.tubes,
        // 星级线与步数上限按最优步数等比给（沿用原第一关的比例：二星 4/3，上限 2.5 倍）
        stars: [g.optimal, Math.ceil((g.optimal * 4) / 3)],
        limit: Math.ceil(g.optimal * 2.5),
    };
}

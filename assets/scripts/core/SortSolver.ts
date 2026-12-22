/**
 * Sort Puzzle 求解器（Cocos Creator / TypeScript 版）
 * 状态：tubes = [色号...][]，每个数组从下到上，色号 1..n。
 * 规则：一次把源容器顶部连续同色的一段全倒入目标容器；目标须为空或顶色相同且未满。
 * 难度标尺：最优步数（optimal）。
 *
 * 移植自原 Canvas 项目的 solver.js，算法逻辑未改动，仅将 UMD 包装换成 ES module。
 */

export type Tube = number[];
export type Tubes = Tube[];
export type Move = [number, number];

export interface SolveResult {
    solved: boolean;
    path: Move[] | null;
    optimal: number;
    nodes: number;
    ms: number;
    aborted: boolean;
}

export interface SolveOptions {
    maxNodes?: number;
    timeCapMs?: number;
    /**
     * 是否要求最优解。默认 true（IDA* 迭代加深）。
     * 打乱验证可解性时传 false：只跑一轮不限界的 DFS，找到任意解就返回，快得多。
     */
    optimal?: boolean;
}

/** 顶部连续同色的段长 */
export function topRun(t: Tube): number {
    if (!t.length) return 0;
    const c = t[t.length - 1];
    let n = 1;
    while (n < t.length && t[t.length - 1 - n] === c) n++;
    return n;
}

/** 容器是否单色（含空容器） */
export function isMono(t: Tube): boolean {
    for (let i = 1; i < t.length; i++) if (t[i] !== t[0]) return false;
    return true;
}

/** 是否通关：每个非空容器都装满且单色 */
export function isSolved(tubes: Tubes, cap: number): boolean {
    for (let i = 0; i < tubes.length; i++) {
        const t = tubes[i];
        if (t.length === 0) continue;
        if (t.length !== cap || !isMono(t)) return false;
    }
    return true;
}

/** 能否从 from 倒入 to */
export function canPour(tubes: Tubes, from: number, to: number, cap: number): boolean {
    if (from === to) return false;
    const a = tubes[from], b = tubes[to];
    if (!a.length || b.length >= cap) return false;
    return b.length === 0 || b[b.length - 1] === a[a.length - 1];
}

/** 实际倒出的数量 = min(顶部同色段长, 目标剩余空间) */
export function pourCount(tubes: Tubes, from: number, to: number, cap: number): number {
    const a = tubes[from];
    return Math.min(topRun(a), cap - tubes[to].length);
}

/** 执行一次倒猫，返回新状态（不改原状态） */
export function apply(tubes: Tubes, from: number, to: number, cap: number): Tubes {
    const n = pourCount(tubes, from, to, cap);
    const next = tubes.map((t) => t.slice());
    const c = next[from][next[from].length - 1];
    for (let k = 0; k < n; k++) { next[from].pop(); next[to].push(c); }
    return next;
}

/** 第一个空容器的下标，没有则 -1 */
function firstEmptyIndex(tubes: Tubes): number {
    for (let k = 0; k < tubes.length; k++) if (!tubes[k].length) return k;
    return -1;
}

/**
 * 求解用的合法步：玩家可走的所有步，再剪掉两种对最优解无意义的
 * （单色容器倒进空容器；多个空容器只认第一个）。
 */
export function moves(tubes: Tubes, cap: number): Move[] {
    const out: Move[] = [];
    const firstEmpty = firstEmptyIndex(tubes);
    for (let i = 0; i < tubes.length; i++) {
        const a = tubes[i];
        if (!a.length) continue;
        const mono = isMono(a);
        for (let j = 0; j < tubes.length; j++) {
            if (!canPour(tubes, i, j, cap)) continue;
            if (j === firstEmpty) {
                if (mono) continue;
            } else if (!tubes[j].length) {
                continue;
            }
            out.push([i, j]);
        }
    }
    return out;
}

/** 单个容器内的同色分段数 */
function segCount(t: Tube): number {
    let s = 0;
    for (let i = 0; i < t.length; i++) if (i === 0 || t[i] !== t[i - 1]) s++;
    return s;
}

/** 当前局面有多少种颜色 */
function colorCount(tubes: Tubes): number {
    const seen: Record<number, boolean> = Object.create(null);
    let n = 0;
    for (let i = 0; i < tubes.length; i++) {
        for (let k = 0; k < tubes[i].length; k++) {
            const c = tubes[i][k];
            if (!seen[c]) { seen[c] = true; n++; }
        }
    }
    return n;
}

/**
 * 可采纳下界 h = (所有容器的同色分段总数) - (颜色数)。
 * 每步最多让分段数减 1，终态每种颜色恰好 1 段，所以这是可采纳下界。
 */
export function heuristic(tubes: Tubes): number {
    let seg = 0;
    for (let i = 0; i < tubes.length; i++) seg += segCount(tubes[i]);
    return Math.max(0, seg - colorCount(tubes));
}

/** 状态去重键：容器内容排序后拼接，消除容器排列的对称性 */
export function key(tubes: Tubes): string {
    const parts = tubes.map((t) => t.join(''));
    parts.sort();
    return parts.join('|');
}

/** IDA* 求最优解；opts.optimal=false 时只求任意解（打乱验证用） */
export function solve(tubes: Tubes, cap: number, opts: SolveOptions = {}): SolveResult {
    const maxNodes = opts.maxNodes || 400000;
    const timeCap = opts.timeCapMs || 1500;
    const wantOptimal = opts.optimal !== false;
    const t0 = Date.now();
    let nodes = 0, aborted = false;
    let path: Move[] = [];
    let seen: Record<string, number>;
    let bound = heuristic(tubes);
    let lastTo = -1, lastFrom = -1; // 保留原实现字段，供后续扩展

    function dfs(state: Tubes, g: number, bound2: number, pFrom: number, pTo: number): number {
        if (isSolved(state, cap)) return 1;
        const f = g + heuristic(state);
        if (f > bound2) return -1;
        if (++nodes > maxNodes || Date.now() - t0 > timeCap) { aborted = true; return -1; }
        const k = key(state);
        if (seen[k] !== undefined && seen[k] <= g) return -1;
        seen[k] = g;
        const ms = moves(state, cap);
        // 排序：倒向非空容器优先（通常是归位步）
        ms.sort((x, y) => {
            const nx = state[x[1]].length ? 0 : 1, ny = state[y[1]].length ? 0 : 1;
            return nx - ny;
        });
        for (let idx = 0; idx < ms.length; idx++) {
            const i = ms[idx][0], j = ms[idx][1];
            if (i === pTo && j === pFrom) continue; // 不立刻撤回
            const ns = apply(state, i, j, cap);
            path.push([i, j]);
            const r = dfs(ns, g + 1, bound2, i, j);
            if (r === 1) return 1;
            path.pop();
            if (aborted) return -1;
        }
        return -1;
    }

    while (!aborted) {
        nodes = 0; path = []; seen = Object.create(null);
        // optimal=false：bound 放到无穷，单轮 DFS 找到任意解即返回
        const r = dfs(tubes, 0, wantOptimal ? bound : Infinity, -1, -1);
        if (r === 1) {
            return {
                solved: true,
                path: path.slice(),
                optimal: wantOptimal ? path.length : -1,
                nodes,
                ms: Date.now() - t0,
                aborted: false,
            };
        }
        if (aborted || !wantOptimal) break;
        bound += 1;
    }
    return { solved: false, path: null, optimal: -1, nodes, ms: Date.now() - t0, aborted: true };
}

/** 玩家当前可走的全部步（不剪枝），用于死局判断 */
export function legalMoves(tubes: Tubes, cap: number): Move[] {
    const out: Move[] = [];
    for (let i = 0; i < tubes.length; i++) {
        for (let j = 0; j < tubes.length; j++) {
            if (canPour(tubes, i, j, cap)) out.push([i, j]);
        }
    }
    return out;
}

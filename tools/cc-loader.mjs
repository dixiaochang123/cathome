/**
 * Node loader：把 `cc`（Cocos 引擎）替换成最小 mock，
 * 让 Palette.ts / Painter.ts 这类纯绘制模块能在 Node 里直接加载（供离线预览、几何校验用）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CC_MOCK = `
export class Color { constructor(r, g, b, a = 255) { this.r = r; this.g = g; this.b = b; this.a = a; } }
export class Graphics {}
export class Node {}
export class Sprite {}
export class SpriteFrame {}
export class UITransform {}
`;

export async function resolve(specifier, context, next) {
    if (specifier === 'cc') {
        return {
            url: 'data:text/javascript,' + encodeURIComponent(CC_MOCK),
            shortCircuit: true,
            format: 'module',
        };
    }
    // Cocos 工程里的相对导入不写扩展名（'./Palette'），Node ESM 不认，这里补上 .ts
    if ((specifier.startsWith('./') || specifier.startsWith('../'))
        && !/\.(ts|js|mjs|cjs|json)$/.test(specifier)
        && context.parentURL && context.parentURL.startsWith('file:')) {
        const cand = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier + '.ts');
        if (fs.existsSync(cand)) {
            return { url: pathToFileURL(cand).href, shortCircuit: true, format: 'module-typescript' };
        }
    }
    return next(specifier, context);
}

/**
 * 猫贴图精灵层（日系卡通贴图路线）
 *
 * 职责：
 *   1. 从 resources/cats 异步加载 14 张 SpriteFrame
 *   2. 提供节点池，每帧 begin() → draw() × N → end()，避免每帧销毁重建
 *
 * 坐标约定：与 Label 一致 —— 父节点（GameRoot）锚点在左上、y 向上，
 * 所以设计坐标 (x, y) 对应节点坐标 (x, -y)。
 *
 * 头像来自新版角色图集，保留每格的原始透明间距。
 */

import { Node, Sprite, SpriteFrame, UITransform, resources, assetManager } from 'cc';
import { CAT_FRAME_UUIDS } from './CatUuids';

export const CAT_COUNT = 14;
const DIR = 'cats';

/** 两位补零（工程 lib 目标低于 es2017，不能用 String.padStart） */
const pad2 = (n: number): string => (n < 10 ? '0' + n : '' + n);

/** 脸中心在贴图高度中的占比 */
const FACE_CY = 0.56;
/** 贴图显示边长 = 脸半径 × 2 × SCALE（脸宽占画布 91%，故 SCALE≈1.1 才等大，取 1.15 略放大更讨喜） */
const SCALE = 1.09;

export class CatSprites {
    private frames: (SpriteFrame | null)[] = new Array(CAT_COUNT).fill(null);
    private layer: Node;
    private pool: Node[] = [];
    private used = 0;
    /** 14 张是否全部加载完成 */
    public ready = false;
    /** 加载失败的张数（>0 说明有贴图缺失，猫不会显示） */
    public failed = 0;
    /** 成功加载的张数 */
    public loaded = 0;
    /** 其中靠 uuid 兜底救回来的张数（>0 说明 resources bundle 清单不完整） */
    public viaUuid = 0;

    /** 某品种的贴图是否可用（不可用时上层应回退到矢量绘制） */
    has(id: number): boolean {
        return !!this.frames[Math.abs(id - 1) % CAT_COUNT];
    }

    constructor(layer: Node) {
        this.layer = layer;
    }

    /**
     * 加载全部贴图；无论成败都 resolve，便于上层继续跑。
     *
     * 两路加载：
     *   1. `resources.load` —— 主路径，正式打包后一定可用。
     *   2. `assetManager.loadAny({ uuid })` —— 兜底。编辑器内预览（PreviewInEditor）下
     *      resources bundle 的清单可能不完整（asset-db 走 IPC，日志出现
     *      `IPC message has been lost`），报 `Bundle resources doesn't contain cats/catNN`。
     *      uuid 解析同样走 asset-db 但不经 bundle 清单，所以能救回来。
     */
    load(): Promise<void> {
        const jobs: Promise<void>[] = [];
        for (let i = 0; i < CAT_COUNT; i++) {
            const id = i + 1;
            jobs.push(this.loadOne(i, id));
        }
        return Promise.all(jobs).then(() => {
            this.ready = true;
        });
    }

    /** 单张：先 resources，失败再走 uuid 兜底 */
    private loadOne(i: number, id: number): Promise<void> {
        const path = `${DIR}/cat${pad2(id)}`;
        return new Promise<void>((resolve) => {
            resources.load(path, SpriteFrame, (err, sf) => {
                if (!err && sf) {
                    this.frames[i] = sf;
                    this.loaded++;
                    resolve();
                    return;
                }
                // 主路径失败 → uuid 兜底
                const uuid = CAT_FRAME_UUIDS[i];
                if (!uuid) {
                    this.failed++;
                    console.error('[CatSprites] 加载失败 id=' + id + ' path=' + path
                        + '（且无 uuid 可兜底）', err && err.message ? err.message : err);
                    resolve();
                    return;
                }
                assetManager.loadAny({ uuid }, (e2, asset) => {
                    if (e2 || !asset) {
                        this.failed++;
                        console.error('[CatSprites] 加载失败 id=' + id + ' path=' + path
                            + ' uuid=' + uuid, e2 && e2.message ? e2.message : e2);
                    } else {
                        this.frames[i] = asset as SpriteFrame;
                        this.loaded++;
                        this.viaUuid++;
                    }
                    resolve();
                });
            });
        });
    }

    /** 每帧开始：回收计数归零 */
    begin(): void {
        this.used = 0;
    }

    /**
     * 画一只猫。
     * @param id  品种编号 1..14（超出循环）
     * @param x   设计坐标 x（脸中心）
     * @param y   设计坐标 y（脸中心，y 向下）
     * @param r   脸半径（与旧矢量版 drawCat 的 r 同义）
     */
    draw(id: number, x: number, y: number, r: number): void {
        const sf = this.frames[Math.abs(id - 1) % CAT_COUNT];
        if (!sf) return;
        let node = this.pool[this.used];
        if (!node) {
            node = new Node('Cat');
            node.setParent(this.layer);
            node.addComponent(UITransform);
            const sp = node.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            // 关键：导入器对贴图做了自动裁边（trimType: auto，cat01 被裁成 238×230）。
            // trim=true（默认）会把「裁边后的图」直接拉伸满内容区 → 猫变形且位置偏移。
            // trim=false 时引擎按 spriteFrame.trimmedBorder 把原始画布 布局还原到内容区，
            // 这样 setContentSize(d, d) 才等价于「整张原图等比缩放到 d」。
            sp.trim = false;
            this.pool.push(node);
        }
        const d = r * 2 * SCALE;
        node.active = true;
        node.getComponent(UITransform)!.setContentSize(d, d);
        // 精灵中心 = 脸中心 - (FACE_CY - 0.5) × d（设计坐标 y 向下，故上移为减）
        node.setPosition(x, -(y - (FACE_CY - 0.5) * d), 0);
        node.getComponent(Sprite)!.spriteFrame = sf;
        this.used++;
    }

    /** 每帧结束：隐藏本帧没用到的池节点 */
    end(): void {
        for (let i = this.used; i < this.pool.length; i++) this.pool[i].active = false;
    }

    /** 当前帧实际画了几只（调试用） */
    get drawn(): number {
        return this.used;
    }
}

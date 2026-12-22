/**
 * 猫贴图的 SpriteFrame uuid 表。
 *
 * 用途：`resources.load` 依赖 resources bundle 的清单，而编辑器内预览（PreviewInEditor）
 * 下该清单可能不完整（asset-db 走 IPC，日志里出现过 `IPC message has been lost`），
 * 报错为 `Bundle resources doesn't contain cats/catNN`。
 * 此时用 `assetManager.loadAny({ uuid })` 直载兜底 —— uuid 解析同样走 asset-db，
 * 但不经过 bundle 清单，所以编辑器内预览也能加载。
 *
 * 正式打包（微信小游戏）时 bundle 清单由构建生成，`resources.load` 本身就是好的，
 * 所以这里只做兜底，不替换主路径。
 *
 * 生成方式（贴图重新导入后 uuid 会变，需重新生成）：
 *   读取 assets/resources/cats/catNN.png.meta，取 subMetas 里 importer === 'sprite-frame' 的 uuid。
 */

export const CAT_FRAME_UUIDS: string[] = [
    '85ef950f-61d6-4253-ad43-4adbc75ea377@f9941', // cat01 橘猫
    '3b81dc59-6b68-433e-b336-1d39aad9b559@f9941', // cat02 黑猫
    '20f911bf-c7c9-4a89-a0ba-35449b662a5b@f9941', // cat03 白猫
    '99d80f6c-06e5-486e-9606-88705a56c24a@f9941', // cat04 灰猫
    '01bd3971-9672-4e10-a257-c10abec4fc0a@f9941', // cat05 奶牛猫
    '218d714e-6e95-478c-9bd0-f6d65ef63973@f9941', // cat06 三花猫
    'c30de239-e3c3-440b-995d-333829cc2e46@f9941', // cat07 暹罗猫
    'd2d34af4-8915-427d-8a56-4956323cc1cb@f9941', // cat08 狸花猫
    '7eb9c83b-427e-46c6-b43f-80679b09a233@f9941', // cat09 橘白猫
    '66e6f32a-1703-4483-a7a8-4b84e7bb8c87@f9941', // cat10 白脸猫
    'b533db10-62ca-4f8e-9c56-a4071a1076a6@f9941', // cat11 棕猫
    '64aa0eee-493c-4854-b533-83a55f43b346@f9941', // cat12 蓝猫
    '6fef919e-c78c-46a3-8fbe-29ecb291c309@f9941', // cat13 斑点猫
    '06d6d095-07d7-4d6b-865d-be31288bb431@f9941', // cat14 红猫
];

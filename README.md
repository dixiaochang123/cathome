# 流浪小猫回家

一款竖屏微信小游戏，核心玩法是 Sort Puzzle（分类解谜）：把混乱管道里的小猫按颜色归类，帮助流浪小猫回家。后续加入猫舍养成、好友猫舍互访与云同步。

## 项目信息

- 引擎：Cocos Creator 3.8.8
- 语言：TypeScript
- 平台：微信小游戏
- AppID：`wx776bca07bf0a1697`
- 云开发环境：`catroom-d7grjtydn3a9a91b1`

## 玩法

- 点击管道，把最上方的小猫移动到另一根管道
- 只有颜色相同（或目标为空）且目标管道有空位时才能移动
- 所有同色小猫归为一管即通关
- 卡关时可观看激励视频获得一步提示

## 目录结构

```
assets/
  scripts/
    core/       核心玩法逻辑（关卡、分类求解器、猫舍数据）
    game/       场景与游戏主循环、猫咪绘制
    platform/   微信平台能力（云开发、授权、激励视频）
  resources/    图片、音频、图集等资源
cloudfunctions/
  catRoom/      云函数（猫舍数据同步、好友互访）
build-templates/wechatgame/
               微信构建模板（AppID、隐私、云函数、基础库配置）
extensions/wechat-autopatch/
               构建后自动补丁（分包、game.js、体积检查）
tools/          构建与美术辅助脚本
docs/           UI 规格、美术参考、提审清单
```

## 本地开发

1. 用 Cocos Creator 3.8.8 打开项目
2. 在编辑器中预览调试
3. 构建目标选择「微信小游戏」
4. 用微信开发者工具打开构建输出目录（默认 `build/wechatgame`）

## 云开发

- 数据库集合：`room_profiles`、`room_events`
- 云函数：`catRoom`，包含 `sync`（同步自己的猫舍）、`visit`（访问好友猫舍）等操作
- 部署方式：微信开发者工具中右键 `cloudfunctions/catRoom` → 上传并部署

## 构建发布

构建后会自动执行 `extensions/wechat-autopatch` 中的补丁，处理以下事项：

- 写入正式 AppID 与隐私协议配置
- 配置 `cloudfunctionRoot` 及基础库版本（2.32.3）
- 自动将猫咪动画和原创循环配乐《窗边暖阳》分别放入 `subpackages/kittens/` 和 `subpackages/music/`。
- 按未压缩目录检查项目预算，主包为 3.5 MiB，各分包分别为 4 MiB，总计 20 MiB。上传时再核对开发者工具的统计。

手动补丁脚本位于 `tools/patch_wechat_build.mjs` 与 `patch_build.bat`，作为兜底方案。

## 注意事项

- 微信自 2021 年起不再允许静默获取用户头像昵称，首次进入游戏通过原生按钮引导授权
- 好友页可重新授权。开发者工具和真机都走微信资料流程。提审前按 [微信提审清单](docs/微信提审清单.md) 核对隐私指引、头像下载和真机授权。
- 激励视频仅在 `onClose` 回调中 `res.isEnded === true` 时发奖
- 激励视频广告位 ID 需在 `assets/scripts/platform/WechatPlatform.ts` 中填写后才能使用
- 上传前请确认主包体积、隐私协议、类目与备案均已配置完成

## 提审

参见 `docs/微信提审清单.md`。

'use strict';

// 用 '*' 通配所有平台，确保 onAfterBuild 一定被注册。
// 微信平台的内部构建名可能是 wechatgame / wechat-game 等，
// 若写死平台名而名字不匹配，钩子不会触发（扩展显示已启用但毫无效果）。
// 平台过滤改在 hooks/patch.js 内部按输出目录判断。
exports.configs = {
    '*': {
        hooks: './hooks/patch.js',
    },
};

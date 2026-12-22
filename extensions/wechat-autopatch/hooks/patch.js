'use strict';

const path = require('path');
const fs = require('fs');

// hooks/patch.js -> wechat-autopatch -> extensions -> 项目根
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');
const BUILD_ROOT = path.join(PROJECT_ROOT, 'build');

const APPID = 'wx776bca07bf0a1697';
const LIB_VERSION = '2.32.3';
const CLOUD_FUNC_SRC = path.join(PROJECT_ROOT, 'cloudfunctions', 'catRoom');

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}
function writeJson(file, obj) {
    fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}
function dirSize(dir) {
    let total = 0;
    const walk = (d) => {
        try {
            for (const e of fs.readdirSync(d, { withFileTypes: true })) {
                const p = path.join(d, e.name);
                if (e.isDirectory()) walk(p);
                else total += fs.statSync(p).size;
            }
        } catch (_) {}
    };
    walk(dir);
    return total;
}
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(2) + ' MB';

/**
 * 对单个构建包打补丁（幂等，纯 fs 操作，不依赖 node 子进程）。
 */
function patchBuild(BUILD) {
    const tag = '[wechat-autopatch][' + path.basename(BUILD) + '] ';
    console.log(tag + '开始自动补丁');

    const gamePath = path.join(BUILD, 'game.json');
    const game = readJson(gamePath);
    if (!game) { console.error(tag + 'game.json 无效，跳过'); return; }

    // 1. 隐私开关
    if (game.__usePrivacyCheck__ !== true) {
        game.__usePrivacyCheck__ = true;
        console.log(tag + '已加隐私开关');
    }

    // 2. 猫咪贴图 Bundle -> 分包（移动目录 + 写 game.json/settings.json 声明）
    const source = path.join(BUILD, 'assets', 'kittens');
    const pack = path.join(BUILD, 'subpackages', 'kittens');
    const settingsPath = path.join(BUILD, 'src', 'settings.json');
    if (fs.existsSync(path.join(source, 'config.json')) || fs.existsSync(path.join(pack, 'config.json'))) {
        const settings = readJson(settingsPath);
        if (settings && settings.assets && Array.isArray(settings.assets.projectBundles) && settings.assets.projectBundles.includes('kittens')) {
            if (fs.existsSync(source) && !fs.existsSync(pack)) {
                fs.mkdirSync(path.dirname(pack), { recursive: true });
                fs.renameSync(source, pack);
                console.log(tag + 'kittens -> subpackages/kittens');
            }
            const names = settings.assets.subpackages || (settings.assets.subpackages = []);
            if (!names.includes('kittens')) names.push('kittens');
            const packs = game.subpackages || (game.subpackages = []);
            if (!packs.some((p) => p.name === 'kittens')) packs.push({ name: 'kittens', root: 'subpackages/kittens/' });
            // 微信要求每个分包 root 目录下必须有 game.js 入口文件，否则报
            // "未找到 [subpackages][0][root] 对应的 game.js 文件"。空文件即可。
            const entry = path.join(pack, 'game.js');
            if (!fs.existsSync(entry)) fs.writeFileSync(entry, '', 'utf8');
            writeJson(settingsPath, settings);
            console.log(tag + '猫咪动作分包 ' + mb(dirSize(pack)) + '（含 game.js 入口）');
        } else {
            console.warn(tag + 'settings.json 缺少 kittens bundle 配置，跳过分包');
        }
    }
    writeJson(gamePath, game);

    // 3. project.config.json：AppID / 云函数根目录 / 基础库版本
    const projPath = path.join(BUILD, 'project.config.json');
    const proj = readJson(projPath);
    if (proj) {
        proj.appid = APPID;
        proj.cloudfunctionRoot = 'cloudfunctions/';
        const setting = proj.setting || (proj.setting = {});
        setting.libVersion = LIB_VERSION;
        writeJson(projPath, proj);
        console.log(tag + 'AppID / 云函数 / 基础库已配置');
    }

    // 4. 复制云函数代码进包
    if (fs.existsSync(CLOUD_FUNC_SRC)) {
        try {
            fs.cpSync(CLOUD_FUNC_SRC, path.join(BUILD, 'cloudfunctions', 'catRoom'), { recursive: true });
            console.log(tag + '云函数已同步');
        } catch (e) { console.error(tag + '云函数同步失败：' + e.message); }
    }

    // 5. 体积检查
    const size = dirSize(BUILD) - (fs.existsSync(pack) ? dirSize(pack) : 0);
    console.log(tag + '主包体积：' + mb(size) + (size > 4 * 1024 * 1024 ? ' ⚠️ 超过 4MB！' : ' ✅'));
}

function runPatch(options) {
    // 诊断标记：证明钩子真的被 Cocos 调用过（写项目 outputs 目录，构建后可读）
    try {
        const stamp = path.join(PROJECT_ROOT, 'outputs', '_autopatch_triggered.txt');
        fs.mkdirSync(path.dirname(stamp), { recursive: true });
        fs.writeFileSync(stamp, new Date().toISOString() + '  options=' + JSON.stringify(options || {}) + '\n', 'utf8');
    } catch (_) {}

    const outputName = (options && (options.outputName || options.taskName)) || '';
    let builds = [];
    if (/^wechatgame/.test(outputName)) {
        const p = path.join(BUILD_ROOT, outputName);
        if (fs.existsSync(path.join(p, 'game.json'))) builds = [p];
    }
    if (!builds.length && fs.existsSync(BUILD_ROOT)) {
        builds = fs.readdirSync(BUILD_ROOT, { withFileTypes: true })
            .filter((e) => e.isDirectory() && /^wechatgame/.test(e.name))
            .map((e) => path.join(BUILD_ROOT, e.name))
            .filter((p) => fs.existsSync(path.join(p, 'game.json')));
    }
    if (!builds.length) {
        console.warn('[wechat-autopatch] 未找到待处理的 wechatgame 构建包');
        return;
    }
    for (const b of builds) {
        try { patchBuild(b); }
        catch (e) { console.error('[wechat-autopatch] 补丁异常：' + (e && e.stack || e)); }
    }
    console.log('[wechat-autopatch] 完成 ✔ 分包/隐私/AppID/云函数已自动打好，可直接上传。');
}

exports.load = function () {};
exports.unload = function () {};

exports.onAfterBuild = function (options, result) {
    try {
        runPatch(options || {});
    } catch (e) {
        console.error('[wechat-autopatch] 未预期错误：' + (e && e.stack || e));
    }
};

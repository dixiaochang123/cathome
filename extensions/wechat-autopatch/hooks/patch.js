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
const bundles=require('./bundles.cjs');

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

    bundles.install(BUILD,game);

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

    bundles.verify(BUILD,game);
}

function runPatch(options) {
    // 诊断标记：证明钩子真的被 Cocos 调用过（写项目 outputs 目录，构建后可读）
    try {
        const stamp = path.join(PROJECT_ROOT, 'outputs', '_autopatch_triggered.txt');
        fs.mkdirSync(path.dirname(stamp), { recursive: true });
        fs.writeFileSync(stamp, new Date().toISOString() + '  options=' + JSON.stringify(options || {}) + '\n', 'utf8');
    } catch (_) {}

    const outputName = (options && (options.outputName || options.taskName)) || '';
    if(options.platform && !/^wechat-?game$/.test(options.platform))return;
    if(!outputName || path.basename(outputName)!==outputName)return;
    const dir=options.dest || path.join(BUILD_ROOT,outputName);
    if(fs.existsSync(path.join(dir,'game.json')))patchBuild(dir);
}

exports.load = function () {};
exports.unload = function () {};

exports.onAfterBuild = function (options, result) {
    runPatch(options || {});
};

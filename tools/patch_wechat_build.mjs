/**
 * 微信小游戏构建后补丁（支持任意构建包，不写死目录名）
 *
 * 用法：
 *   node tools/patch_wechat_build.mjs                       # 自动处理 build 下所有 wechatgame* 包
 *   node tools/patch_wechat_build.mjs wechatgame-003        # 只处理指定包
 *   node tools/patch_wechat_build.mjs wechatgame-004 --appid wxXXXX  # 指定包 + 临时覆盖 AppID
 *
 * 作用（每个包都做，幂等可重复跑）：
 *   1. game.json 加 __usePrivacyCheck__: true（隐私协议检查）
 *   2. project.config.json 的 appid 设为正式号 APPID（避免测试号无法上传）
 *   3. project.config.json 加 cloudfunctionRoot: "cloudfunctions/"
 *   4. 把项目根的 cloudfunctions/catRoom 复制进构建包（开发者工具才能上传部署）
 *   5. 基础库版本设为 LIB_VERSION
 *   6. 主包体积检查（微信硬限制 4MB）
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname || path.dirname(new URL(import.meta.url).pathname), '..');
const BUILD_ROOT = path.join(ROOT, 'build');

// ===== 可按需修改的配置 =====
const APPID = 'wx776bca07bf0a1697';   // 正式小游戏 AppID（甲方账号）
const LIB_VERSION = '2.32.3';         // 隐私 API 最低基础库版本
const CLOUD_FUNC_SRC = path.join(ROOT, 'cloudfunctions', 'catRoom');
// ============================

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}
function writeJson(file, obj) {
    fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}
function dirSize(dir) {
    let total = 0;
    const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else total += fs.statSync(p).size;
        }
    };
    walk(dir);
    return total;
}
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(2) + ' MB';

// ---- 解析参数：构建包列表 ----
const args = process.argv.slice(2);
const appidArgIdx = args.indexOf('--appid');
const appid = appidArgIdx >= 0 && args[appidArgIdx + 1] ? args[appidArgIdx + 1] : APPID;
const reservedIdx = new Set();
if (appidArgIdx >= 0) reservedIdx.add(appidArgIdx + 1);
const nameArg = args.find((a, i) => !a.startsWith('--') && !reservedIdx.has(i));

let builds = [];
if (nameArg) {
    const p = path.isAbsolute(nameArg) ? nameArg : path.join(BUILD_ROOT, nameArg);
    if (!fs.existsSync(path.join(p, 'game.json'))) {
        console.error('[patch] 指定目录没有 game.json：' + p);
        process.exit(1);
    }
    builds = [p];
} else {
    if (!fs.existsSync(BUILD_ROOT)) {
        console.error('[patch] 找不到 build 目录：' + BUILD_ROOT);
        process.exit(1);
    }
    builds = fs.readdirSync(BUILD_ROOT, { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^wechatgame/.test(e.name))
        .map((e) => path.join(BUILD_ROOT, e.name))
        .filter((p) => fs.existsSync(path.join(p, 'game.json')));
}

if (!builds.length) {
    console.error('[patch] 没有找到任何含 game.json 的 wechatgame* 包。请先构建。');
    process.exit(1);
}

console.log('[patch] AppID = ' + appid);
console.log('[patch] 待处理构建包：' + builds.map((p) => path.basename(p)).join(', '));

for (const BUILD of builds) {
    const tag = '[' + path.basename(BUILD) + '] ';
    console.log('\n' + tag + '开始处理');

    // 1. 隐私开关
    const gamePath = path.join(BUILD, 'game.json');
    const game = readJson(gamePath);
    if (!game) { console.error(tag + 'game.json 格式错误，跳过'); continue; }
    if (game.__usePrivacyCheck__ === true) {
        console.log(tag + '隐私开关已开启，跳过');
    } else {
        game.__usePrivacyCheck__ = true;
        writeJson(gamePath, game);
        console.log(tag + '已加 __usePrivacyCheck__: true');
    }

    // 将纯贴图 Bundle 放到引擎适配器约定的分包路径，入口仅包含空模块。
    const source = path.join(BUILD, 'assets', 'kittens');
    const pack = path.join(BUILD, 'subpackages', 'kittens');
    const settingsPath = path.join(BUILD, 'src', 'settings.json');
    if (fs.existsSync(path.join(source,'config.json')) || fs.existsSync(path.join(pack,'config.json'))) {
        const settings = readJson(settingsPath);
        if (!settings?.assets?.projectBundles?.includes('kittens')) throw Error('缺少 kittens 构建配置');
        if (fs.existsSync(source)) {
            if (fs.existsSync(pack)) throw Error('分包与原目录同时存在，请使用新构建目录');
            fs.mkdirSync(path.dirname(pack),{recursive:true});
            fs.renameSync(source,pack);
        }
        const names = settings.assets.subpackages ||= [];
        if (!names.includes('kittens')) names.push('kittens');
        const packs = game.subpackages ||= [];
        if (!packs.some(p=>p.name==='kittens')) packs.push({name:'kittens',root:'subpackages/kittens/'});
        // 微信要求每个分包 root 目录下必须有 game.js 入口文件，否则报
        // "未找到 [subpackages][0][root] 对应的 game.js 文件"。Cocos 资源通过
        // config.json + loadBundle 加载，此入口不执行业务逻辑，空文件即可。
        const entry = path.join(pack, 'game.js');
        if (!fs.existsSync(entry)) fs.writeFileSync(entry, '', 'utf8');
        writeJson(settingsPath,settings);
        writeJson(gamePath,game);
        console.log(tag+'猫咪动作分包 '+mb(dirSize(pack))+'（含 game.js 入口）');
    }
    // 2/3/5. project.config.json：appid + 云函数根目录 + 基础库版本
    const projPath = path.join(BUILD, 'project.config.json');
    const proj = readJson(projPath);
    if (proj) {
        if (proj.appid !== appid) {
            proj.appid = appid;
            console.log(tag + 'AppID 设为 ' + appid);
        } else {
            console.log(tag + 'AppID 已是 ' + appid + '，跳过');
        }
        if (proj.cloudfunctionRoot !== 'cloudfunctions/') {
            proj.cloudfunctionRoot = 'cloudfunctions/';
            console.log(tag + '已加 cloudfunctionRoot: cloudfunctions/');
        } else {
            console.log(tag + 'cloudfunctionRoot 已配置，跳过');
        }
        const setting = proj.setting || {};
        if (setting.libVersion !== LIB_VERSION) {
            setting.libVersion = LIB_VERSION;
            proj.setting = setting;
            console.log(tag + '基础库版本设为 ' + LIB_VERSION);
        }
        writeJson(projPath, proj);
    } else {
        console.error(tag + 'project.config.json 格式错误，云函数配置跳过');
    }

    // 4. 复制云函数代码进构建包
    if (!fs.existsSync(CLOUD_FUNC_SRC)) {
        console.error(tag + '源云函数目录不存在：' + CLOUD_FUNC_SRC);
    } else {
        const dest = path.join(BUILD, 'cloudfunctions', 'catRoom');
        fs.cpSync(CLOUD_FUNC_SRC, dest, { recursive: true });
        console.log(tag + '云函数 catRoom 已同步到包内');
    }


    // 6. 体积检查
    const size = dirSize(BUILD) - (fs.existsSync(pack) ? dirSize(pack) : 0);
    console.log(tag + '主包体积：' + mb(size));
    if (size > 4 * 1024 * 1024) {
        console.error(tag + '⚠️ 超过微信 4MB 主包上限！需压缩 resources 图片或开「小游戏分包」（注意：初始场景分包不减体积）。');
    } else {
        console.log(tag + '体积在 4MB 限制内');
    }
}

console.log('\n[patch] 完成。用微信开发者工具打开对应构建包即可。');
console.log('[patch] 云函数部署：开发者工具里右键 cloudfunctions/catRoom → 上传并部署：云端安装依赖。');
console.log('[patch] 提示：AppID/隐私/云函数/基础库均已固化在 build-templates 与源码，');
console.log('[patch]       正常情况下新构建无需再跑本脚本；本脚本仅作幂等兜底 + 体积检查。');


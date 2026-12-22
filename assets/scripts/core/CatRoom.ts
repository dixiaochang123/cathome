// @ts-nocheck
// 甲方猫舍规则，适配 Cocos 本地存档。
import { dayKey } from './DailyThemes';
  var STORE = 'cat-home-room';

  /* ---------- 数值配置：全部 [PLACEHOLDER]，等原型数据收敛 ---------- */
  var ROOM = {
    COIN_LOGIN: 10,                 // 每日首次登录
    COIN_WIN: [0, 5, 20],           // 通关第一 / 二关（下标 = 关卡 id）
    COIN_STAR: [0, 0, 2, 5],        // 星级额外奖励，下标 = stars
    COIN_FRIEND_FIRST: 5,           // 加第一个好友的一次性奖励（鼓励开社交）
    HUNGER_DECAY: 25, MOOD_DECAY: 18,   // 每过一天掉的饥饿 / 心情
    MIN_STAT: 10, MAX_STAT: 100,
    FEED_GAIN: 40, PET_GAIN: 12, TOY_GAIN: 28,   // 喂食 / 抚摸 / 玩玩具
    PET_COOLDOWN: 1.2,              // 同一只猫两次抚摸的最小间隔（秒），防连点刷心情
    LIKE_BONUS: 6, DISLIKE_PENALTY: 7, // 房间里有喜欢 / 讨厌的家具时，每日心情增减
    HUNGRY_AT: 35, SAD_AT: 35,      // 低于阈值显示"饿" / "不开心"
    FRIEND_CODE_LEN: 6,
    VISIT_COOLDOWN_H: 20            // 同一好友代喂的冷却（小时），防刷
  };

  /* 商品表。food/toy 是消耗品（买了进库存，用时消耗）；其余是家具/装饰（买一次永久摆放）。
   * kind: 'food' | 'toy' | 'decor'；tag 用于猫的偏好匹配。价格均 [PLACEHOLDER]。 */
  var ITEMS = [
    { id: 'food',   name: '猫粮',     kind: 'food',  price: 5,  tag: 'eat',    desc: '喂一只猫，饱食 +40' },
    { id: 'toy',    name: '逗猫棒',   kind: 'toy',   price: 12, tag: 'play',   desc: '陪一只猫玩，心情 +28' },
    { id: 'bed',    name: '软猫窝',   kind: 'decor', price: 40, tag: 'cozy',   desc: '暖和，多数猫喜欢' },
    { id: 'tower',  name: '猫爬架',   kind: 'decor', price: 60, tag: 'climb',  desc: '能爬高，活泼猫最爱' },
    { id: 'mat',    name: '猫抓板',   kind: 'decor', price: 25, tag: 'scratch',desc: '磨爪子，务实猫喜欢' },
    { id: 'plant',  name: '绿植',     kind: 'decor', price: 20, tag: 'calm',   desc: '安静，高冷猫喜欢' },
    { id: 'lamp',   name: '落地灯',   kind: 'decor', price: 18, tag: 'warm',   desc: '暖光，黏人猫喜欢' },
    { id: 'fish',   name: '小鱼缸',   kind: 'decor', price: 45, tag: 'watch',  desc: '能看半天，好奇猫喜欢' }
  ];
  function item(id) { for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i]; return null; }

  /* 14 只猫的性格 / 偏好 / 专属台词。与 cats.js 的毛色 id 一一对应，不动 cats.js 任何绘制代码。
   * likes / dislikes 是家具 tag；lines 的四个 key 对应抚摸 / 饿 / 开心 / 嫌弃。台词 ≤ 16 字。 */
  var PERSONA = {
    1:  { name: '大橘',   trait: '贪吃话痨', likes: ['eat', 'warm'],   dislikes: ['calm'],
          lines: { pet: '摸够了没？上饭！', hungry: '饿得能吞下一整箱。', happy: '这窝我要了。', dislike: '绿植能当饭吃？' } },
    2:  { name: '煤球',   trait: '高冷独行', likes: ['calm', 'climb'], dislikes: ['warm'],
          lines: { pet: '……行吧，就一下。', hungry: '我自己能找吃的。', happy: '高处才配得上我。', dislike: '灯太亮，刺眼。' } },
    3:  { name: '雪球',   trait: '胆小黏人', likes: ['warm', 'cozy'],  dislikes: ['watch'],
          lines: { pet: '别走，再陪会儿。', hungry: '饿……但我不敢说。', happy: '有你在就好。', dislike: '那鱼缸盯着我。' } },
    4:  { name: '小雾',   trait: '佛系随缘', likes: ['calm', 'cozy'],  dislikes: [],
          lines: { pet: '嗯，随便摸。', hungry: '饿不饿……看心情。', happy: '这样挺好。', dislike: '' } },
    5:  { name: '奶糖',   trait: '调皮捣蛋', likes: ['scratch', 'climb'], dislikes: ['calm'],
          lines: { pet: '再来！挠这儿！', hungry: '先玩，吃的待会儿。', happy: '看我爬上去！', dislike: '绿植有什么好玩的。' } },
    6:  { name: '花花',   trait: '精明算计', likes: ['cozy', 'eat'],   dislikes: ['scratch'],
          lines: { pet: '摸可以，鱼干呢？', hungry: '亏待我，你看着办。', happy: '这窝值我住。', dislike: '抓板蹭坏我的毛。' } },
    7:  { name: '可可',   trait: '温柔黏人', likes: ['warm', 'cozy'],  dislikes: [],
          lines: { pet: '呼噜呼噜……', hungry: '有点饿了呢。', happy: '最暖的位置给我？', dislike: '' } },
    8:  { name: '虎斑',   trait: '务实猎手', likes: ['scratch', 'watch'], dislikes: ['cozy'],
          lines: { pet: '别挠头，看我巡视。', hungry: '猎物呢？饿。', happy: '鱼缸里有情况。', dislike: '软窝太娘了。' } },
    9:  { name: '团子',   trait: '撒娇精',   likes: ['cozy', 'warm'],  dislikes: ['climb'],
          lines: { pet: '还要！还要摸！', hungry: '饿啦，快喂我～', happy: '窝里打滚真舒服。', dislike: '爬架太高，怕。' } },
    10: { name: '阿墨',   trait: '暗中观察', likes: ['watch', 'climb'], dislikes: ['warm'],
          lines: { pet: '被发现了……哼。', hungry: '（默默看着空碗）', happy: '这个位置视野好。', dislike: '灯晃眼，挪走。' } },
    11: { name: '咖啡',   trait: '慢热慵懒', likes: ['cozy', 'calm'],  dislikes: ['climb'],
          lines: { pet: '慢慢来，不着急。', hungry: '饿……困得不想动。', happy: '就这儿躺一天。', dislike: '爬架看着就累。' } },
    12: { name: '蓝蓝',   trait: '安静沉思', likes: ['calm', 'watch'], dislikes: ['scratch'],
          lines: { pet: '嗯，谢谢。', hungry: '该补充点能量了。', happy: '看着鱼缸发呆，好。', dislike: '抓板太吵。' } },
    13: { name: '蛋挞',   trait: '好奇宝宝', likes: ['watch', 'climb'], dislikes: [],
          lines: { pet: '咦？你摸我干嘛？', hungry: '饿！什么能吃？', happy: '高处发现新大陆！', dislike: '' } },
    14: { name: '辣椒',   trait: '暴躁小炮', likes: ['scratch', 'eat'], dislikes: ['cozy'],
          lines: { pet: '手拿开……好吧不拿。', hungry: '饿急了别怪我。', happy: '磨爪子真解气！', dislike: '软窝？给我拆了。' } }
  };
  function persona(coat) { return PERSONA[coat] || PERSONA[1]; }

  function keyOf(cat) { return cat.coat + '|' + cat.name + '|' + (cat.at || cat.adopted_at); }
  function clamp(v) { return Math.max(ROOM.MIN_STAT, Math.min(ROOM.MAX_STAT, v)); }
  function today() { return dayKey(); }

  /* ---------- 状态 ---------- */
  function blank() {
    return {
      day: today(), coins: 0,
      stock: { food: 0, toy: 0 },        // 消耗品库存
      decor: [],                          // 已摆放的家具 id（永久）
      cats: {},                           // key -> { coat, name, at, hunger, mood, lastPet, likeTags, dislikeTags }
      loginDay: '',                       // 上次领每日积分的日期
      winMarks: {},                       // 'levelId:day' -> 已领标志，防重复领
      friendCode: '',                     // 自己的公开猫舍号（云同步时由服务端/客户端生成）
      myNick: '',                         // 自己的微信昵称（用户主动授权后填写）
      myAvatar: '',                       // 自己的微信头像 URL（用户主动授权后填写）
      friends: {},                        // code -> { code, name, coat, at, nick, avatar } 本机缓存
      publicRoom: false,                  // 公共区域开关
      lastFeedAt: {},                     // code -> 毫秒，代喂冷却
      eventLog: {},                       // 已消费的事件 id -> true
      outbox: [], guests: [], version: 1
    };
  }

  export function createRoom(storage) {
    var s;
    try { s = JSON.parse(storage.get(STORE) || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object' || s.version !== 1) s = blank();
    // 补齐缺失字段，老存档也能升级
    var b = blank(), k;
    for (k in b) if (s[k] === undefined) s[k] = b[k];
    if (!s.stock || typeof s.stock !== 'object') s.stock = { food: 0, toy: 0 };
    if (!Array.isArray(s.decor)) s.decor = [];
    if (!s.cats || typeof s.cats !== 'object') s.cats = {};
    if (!s.friends || typeof s.friends !== 'object') s.friends = {};
    if (!s.eventLog || typeof s.eventLog !== 'object') s.eventLog = {};
    if (!s.lastFeedAt || typeof s.lastFeedAt !== 'object') s.lastFeedAt = {};

    function save() { storage.set(STORE, JSON.stringify(s)); }
    function state() { return s; }

    /* 每日结算：跨过了几天就扣几天的饥饿/心情（clamp 到下限）。
     * 房间偏好：有猫喜欢的家具 +心情，有讨厌的 -心情（每只猫独立算）。 */
    function settle() {
      var now = today(), changed = false;
      if (s.day < now) {
        var days = Math.max(1, Math.min(30, Math.round((new Date(now) - new Date(s.day)) / 86400000)));
        s.day = now;
        for (var key in s.cats) {
          var c = s.cats[key];
          c.hunger = clamp(c.hunger - ROOM.HUNGER_DECAY * days);
          c.mood = clamp(c.mood - ROOM.MOOD_DECAY * days);
          applyRoomTaste(c);
        }
        changed = true;
      }
      if (changed) save();
      return changed;
    }

    /* 房间陈设对某只猫心情的即时影响（购买/摆放后重算，不必等第二天） */
    function applyRoomTaste(cat) {
      if (!s.decor.length) return;
      var p = persona(cat.coat), tags = {}, i, j;
      for (i = 0; i < s.decor.length; i++) {
        var it = item(s.decor[i]);
        if (it) tags[it.tag] = true;
      }
      var like = 0, dislike = 0;
      for (i = 0; i < p.likes.length; i++) if (tags[p.likes[i]]) like++;
      for (j = 0; j < p.dislikes.length; j++) if (tags[p.dislikes[j]]) dislike++;
      cat.mood = clamp(cat.mood + like * ROOM.LIKE_BONUS - dislike * ROOM.DISLIKE_PENALTY);
      cat.taste = { like: like, dislike: dislike }; // 给界面显示"嫌弃"
    }

    /* 积分来源 */
    function earn(n, reason) {
      if (!(n > 0)) return 0;
      s.coins += n; save();
      return n;
    }
    function coinLogin() {
      settle();
      if (s.loginDay === s.day) return 0;
      s.loginDay = s.day; save();
      return earn(ROOM.COIN_LOGIN, 'login');
    }
    function coinWin(levelId, stars) {
      var base = ROOM.COIN_WIN[levelId] || 0, mark = levelId + ':' + s.day;
      if (!base || s.winMarks[mark]) return 0;   // 同一关当天只给一次，防刷
      s.winMarks[mark] = true; save();
      return earn(base + (ROOM.COIN_STAR[stars] || 0), 'win');
    }

    /* 领养：core 的 adoptCat 会调用，把这只猫登记进猫舍（已存在则跳过，不覆盖玩家养的状态） */
    function adopt(cat) {
      settle();
      var key = keyOf(cat);
      if (s.cats[key]) return false;
      var p = persona(cat.coat);
      s.cats[key] = {
        coat: cat.coat, name: cat.name, at: cat.at || cat.adopted_at || Date.now(),
        hunger: ROOM.MAX_STAT, mood: ROOM.MAX_STAT, lastPet: 0, taste: { like: 0, dislike: 0 }
      };
      applyRoomTaste(s.cats[key]);
      save();
      return true;
    }
    /* 从 core 的领养列表整体导入（老玩家 / 云端合并下来的猫） */
    function adoptAll(list) {
      var added = 0;
      for (var i = 0; i < (list || []).length; i++) if (adopt(list[i])) added++;
      return added;
    }

    /* 商店 */
    function buy(id) {
      var it = item(id);
      if (!it) return { ok: false, msg: '没有这件商品' };
      if (s.coins < it.price) return { ok: false, msg: '积分不够，还差 ' + (it.price - s.coins) };
      if (it.kind === 'decor' && s.decor.indexOf(id) >= 0) return { ok: false, msg: '这件已经摆过了' };
      s.coins -= it.price;
      if (it.kind === 'decor') {
        s.decor.push(id);
        for (var key in s.cats) applyRoomTaste(s.cats[key]); // 新家具立刻影响所有猫
      } else {
        s.stock[id] = (s.stock[id] || 0) + 1;
      }
      save();
      return { ok: true, item: it };
    }

    function catByKey(key) { return s.cats[key] || null; }
    function line(cat, kind) {
      var arr = persona(cat.coat).lines[kind];
      return arr || '';
    }

    // 手账只记成功的第一次，和猫的其他状态一起存档，不进入好友快照。
    function remember(c, action) {
      if (!c.memories) c.memories = {};
      if (!c.memories[action]) c.memories[action] = Date.now();
      save();
    }

    /* 喂食：消耗 1 猫粮 */
    function feed(key) {
      var c = catByKey(key);
      if (!c) return { ok: false, msg: '这只猫不在猫舍' };
      if (!(s.stock.food > 0)) return { ok: false, msg: '没猫粮了，去商店买' };
      if (c.hunger >= ROOM.MAX_STAT) return { ok: false, msg: persona(c.coat).name + '还不饿' };
      s.stock.food--; c.hunger = clamp(c.hunger + ROOM.FEED_GAIN); remember(c, 'feed');
      return { ok: true, text: line(c, 'happy'), cat: c };
    }
    /* 抚摸：不消耗物品，有短冷却，心情小涨 */
    function pet(key, nowSec) {
      var c = catByKey(key);
      if (!c) return { ok: false, msg: '这只猫不在猫舍' };
      var t = nowSec || 0;
      if (t - (c.lastPet || 0) < ROOM.PET_COOLDOWN) return { ok: false, msg: '' };
      c.lastPet = t; c.mood = clamp(c.mood + ROOM.PET_GAIN); remember(c, 'pet');
      return { ok: true, text: line(c, 'pet'), cat: c };
    }
    /* 玩玩具：消耗 1 逗猫棒 */
    function play(key) {
      var c = catByKey(key);
      if (!c) return { ok: false, msg: '这只猫不在猫舍' };
      if (!(s.stock.toy > 0)) return { ok: false, msg: '没有逗猫棒，去商店买' };
      s.stock.toy--; c.mood = clamp(c.mood + ROOM.TOY_GAIN); remember(c, 'play');
      return { ok: true, text: line(c, 'happy'), cat: c };
    }

    /* ---------- 社交 ---------- */
    /* 猫舍号：把公开 id 稳定映射成 6 位大写码（不含易混字符）。不带昵称等个人信息。 */
    function codeFromId(id) {
      var str = String(id || ''), h = 0, i;
      for (i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) >>> 0; }
      var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = '';
      for (i = 0; i < ROOM.FRIEND_CODE_LEN; i++) { out += alphabet[h % alphabet.length]; h = Math.floor(h / alphabet.length) + 7; }
      return out;
    }
    function setMyCode(code) { if (code && !s.friendCode) { s.friendCode = code; save(); } }
    /* 微信授权后写入自己的昵称/头像；任一字段为空则保留原值，避免误清 */
    function setMyProfile(nick, avatar) {
      var changed = false;
      var n = String(nick || '').trim().slice(0, 32);
      var a = String(avatar || '').trim().slice(0, 500);
      if (n && n !== s.myNick) { s.myNick = n; changed = true; }
      if (a && a !== s.myAvatar) { s.myAvatar = a; changed = true; }
      if (changed) save();
      return changed;
    }
    function addFriend(info) {
      var code = String(info.code || '').toUpperCase().trim();
      if (!code) return { ok: false, msg: '请输入猫舍号' };
      if (code === s.friendCode) return { ok: false, msg: '这是你自己的猫舍号' };
      if (s.friends[code]) return { ok: false, msg: '已经是好友了' };
      s.friends[code] = { code: code, name: info.name || '新朋友', coat: info.coat || 1, at: Date.now() };
      var bonus = 0;
      if (Object.keys(s.friends).length === 1) bonus = earn(ROOM.COIN_FRIEND_FIRST, 'friend');
      save();
      return { ok: true, friend: s.friends[code], bonus: bonus };
    }
    function removeFriend(code) { if (s.friends[code]) { delete s.friends[code]; save(); return true; } return false; }
    function friendList() { var out = [], k; for (k in s.friends) out.push(s.friends[k]); return out; }

    /* 代喂好友的猫：本机扣 1 份猫粮，写一条 feed 事件给对方（对方同步时消费）。
     * 冷却按好友维度，防同一天刷同一个好友。 */
    function feedFriend(code, coat) {
      var f = s.friends[code];
      if (!f) return { ok: false, msg: '还不是好友' };
      var now = Date.now(), last = s.lastFeedAt[code] || 0;
      if (now - last < ROOM.VISIT_COOLDOWN_H * 3600 * 1000) return { ok: false, msg: '今天已经喂过 ' + f.name + ' 的猫了' };
      if (!(s.stock.food > 0)) return { ok: false, msg: '没猫粮了，去商店买' };
      s.stock.food--; s.lastFeedAt[code] = now; save();
      return { ok: true, event: { kind: 'feed', target: code, from: s.friendCode, fromName: '一位朋友', coat: coat || f.coat, at: now } };
    }
    /* 邀请好友的猫来公共区域玩：不消耗物品，写 invite 事件 */
    function inviteFriend(code, coat) {
      var f = s.friends[code];
      if (!f) return { ok: false, msg: '还不是好友' };
      if (!s.publicRoom) return { ok: false, msg: '先在猫舍打开公共区域' };
      return { ok: true, event: { kind: 'invite', target: code, from: s.friendCode, fromName: '一位朋友', coat: coat || f.coat, at: Date.now() } };
    }

    /* 消费别人发给我的事件： feed -> 我对应毛色的猫饱食 +；invite -> 心情 +。
     * events 形如 [{id, kind, target, from, coat, at}]，只处理 target == 我的号且没消费过的。 */
    function consume(events) {
      var gained = [], i, e, key, c, found;
      for (i = 0; i < (events || []).length; i++) {
        e = events[i];
        if (!e.id || e.target !== s.friendCode || s.eventLog[e.id]) continue;
        s.eventLog[e.id] = true;
        if (e.kind === 'friend') {
          if (!s.friends[e.from]) s.friends[e.from] = { code:e.from, name:e.from, at:Date.now() };
          continue;
        }
        found = null;
        for (key in s.cats) if (e.catKey ? key === e.catKey : s.cats[key].coat === e.coat) { found = s.cats[key]; break; }
        if (!found) continue;
        if (e.kind === 'feed') { found.hunger = clamp(found.hunger + ROOM.FEED_GAIN); gained.push({ id: e.id, coat: e.coat, what: '被喂了猫粮' }); }
        else if (e.kind === 'invite') { found.mood = clamp(found.mood + ROOM.TOY_GAIN); gained.push({ id: e.id, coat: e.coat, what: '出去玩了一圈' }); }
      }
      if (events && events.length) save();
      return gained;
    }

    /* ---------- 云序列化：整包状态，取较大值合并（积分/库存取大，猫状态取大，好友取并集） ---------- */
    function toRemote() {
      return {
        coins: s.coins, day: s.day, stock: { food: s.stock.food || 0, toy: s.stock.toy || 0 },
        decor: s.decor.slice(), cats: JSON.parse(JSON.stringify(s.cats)), login_day: s.loginDay,
        win_marks: JSON.parse(JSON.stringify(s.winMarks)), friend_code: s.friendCode,
        friends: JSON.parse(JSON.stringify(s.friends)), public_room: !!s.publicRoom,
        event_log: JSON.parse(JSON.stringify(s.eventLog))
      };
    }
    function merge(remote) {
      if (!remote || typeof remote !== 'object') return false;
      var changed = false, key;
      if ((+remote.coins || 0) > s.coins) { s.coins = +remote.coins; changed = true; }
      ['food', 'toy'].forEach(function (k) { var v = +(remote.stock && remote.stock[k]) || 0; if (v > (s.stock[k] || 0)) { s.stock[k] = v; changed = true; } });
      (remote.decor || []).forEach(function (id) { if (s.decor.indexOf(id) < 0) { s.decor.push(id); changed = true; } });
      for (key in (remote.cats || {})) {
        var rc = remote.cats[key], lc = s.cats[key];
        if (!lc) { s.cats[key] = rc; changed = true; }
        else {
          if ((+rc.hunger || 0) > (+lc.hunger || 0)) { lc.hunger = +rc.hunger; changed = true; }
          if ((+rc.mood || 0) > (+lc.mood || 0)) { lc.mood = +rc.mood; changed = true; }
          for (const action of ['pet', 'feed', 'play']) {
            const date = Number(rc.memories?.[action]);
            if (Number.isFinite(date) && date > 0 && (!lc.memories?.[action] || date < lc.memories[action])) {
              if (!lc.memories) lc.memories = {};
              lc.memories[action] = date;
              changed = true;
            }
          }
        }
      }
      for (key in (remote.friends || {})) if (!s.friends[key]) { s.friends[key] = remote.friends[key]; changed = true; }
      for (key in (remote.event_log || {})) if (!s.eventLog[key]) { s.eventLog[key] = true; changed = true; }
      if (remote.friend_code && !s.friendCode) { s.friendCode = remote.friend_code; changed = true; }
      if (remote.public_room && !s.publicRoom) { s.publicRoom = true; changed = true; }
      if (changed) save();
      return changed;
    }

    /* 给好友拜访用的公开快照：只含猫的毛色/名字/状态，不含积分、库存、猫舍号等私有信息。
     * 写成一条 kind='profile' 的公共事件，好友按我的猫舍号读到后展示真实猫舍。 */
    function profileSnapshot() {
      var list = [], key, c;
      for (key in s.cats) {
        c = s.cats[key];
        list.push({ key: key, coat: c.coat, name: c.name, hunger: c.hunger, mood: c.mood });
      }
      return { cats: list.slice(0, 12), decor: s.decor.slice(), publicRoom: !!s.publicRoom,
               nick: String(s.myNick || '').slice(0, 32), avatar: String(s.myAvatar || '').slice(0, 500),
               friendName: '', at: Date.now() };
    }
    /* 读到好友的公开快照：更新本机好友缓存，拜访页就能显示它真实的猫 */
    function applyFriendProfile(code, profile) {
      var f = s.friends[code];
      if (!f || !profile) return false;
      f.cats = (profile.cats || []).slice(0, 12);
      f.decor = (profile.decor || []).slice();
      f.publicRoom = !!profile.publicRoom;
      if (profile.nick) f.nick = String(profile.nick).slice(0, 32);
      if (profile.avatar) f.avatar = String(profile.avatar).slice(0, 500);
      save();
      return true;
    }

    /* 界面用的摘要 */
    function summary() {
      var list = [], key, c, p;
      for (key in s.cats) {
        c = s.cats[key]; p = persona(c.coat);
        list.push({
          key: key, coat: c.coat, name: c.name, hunger: c.hunger, mood: c.mood,
          trait: p.trait, hungry: c.hunger < ROOM.HUNGRY_AT, sad: c.mood < ROOM.SAD_AT,
          picky: !!(c.taste && c.taste.dislike), taste: c.taste || { like: 0, dislike: 0 }
        });
      }
      list.sort(function (a, b) { return a.at - b.at; });
      return { coins: s.coins, stock: s.stock, decor: s.decor.slice(), cats: list,
               publicRoom: s.publicRoom, friendCode: s.friendCode, friends: friendList() };
    }

    settle();
    return {
      ROOM: ROOM, ITEMS: ITEMS, PERSONA: PERSONA, state: state, save: save, settle: settle,
      coinLogin: coinLogin, coinWin: coinWin, earn: earn, adopt: adopt, adoptAll: adoptAll,
      buy: buy, feed: feed, pet: pet, play: play, catByKey: catByKey, line: line, persona: persona, item: item, keyOf: keyOf,
      codeFromId: codeFromId, setMyCode: setMyCode, setMyProfile: setMyProfile, addFriend: addFriend, removeFriend: removeFriend,
      friendList: friendList, feedFriend: feedFriend, inviteFriend: inviteFriend, consume: consume,
      profileSnapshot: profileSnapshot, applyFriendProfile: applyFriendProfile,
      toRemote: toRemote, merge: merge, summary: summary
    };
  }


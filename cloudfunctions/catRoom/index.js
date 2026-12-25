const cloud = require('wx-server-sdk');
const crypto = require('crypto');
cloud.init({env: cloud.DYNAMIC_CURRENT_ENV});
const db = cloud.database();
const profiles = db.collection('room_profiles'), events = db.collection('room_events');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
async function read(ref) {
  try { return (await ref.get()).data; }
  catch (e) { if (/document.*(not exist|does not exist)/i.test(e.message || e.errMsg)) return null; throw e; }
}
exports.main = async function (req) {
  const uid = cloud.getWXContext().OPENID;
  if (!uid) throw Error('请先登录微信');
  const owner = hash(uid);
  let code, mine;
  for (let salt=0; salt<32; salt++) {
    code = hash(uid + ':' + salt).slice(0,6).toUpperCase();
    mine = await read(profiles.doc(code));
    if (mine && mine.owner === owner) break;
    if (!mine && req.op === 'sync') {
      await db.runTransaction(async tx => {
        const ref = tx.collection('room_profiles').doc(code);
        if (!await read(ref)) await ref.set({data:{owner, cats:[], decor:[], publicRoom:false}});
      });
      mine = await read(profiles.doc(code));
      if (mine.owner === owner) break;
    }
  }
  if (!mine || mine.owner !== owner) throw Error('请先同步猫舍');
  if (req.op === 'sync') {
    if(req.expectedCode && req.expectedCode !== code) throw Error('当前账号与猫舍不匹配');
    const p=req.profile || {};
    const cats=(p.cats || []).slice(0,12).filter(c=>Number.isInteger(c.coat)&&c.coat>=1&&c.coat<=14)
      .map(c=>({key:String(c.key).slice(0,160),coat:c.coat,name:String(c.name).slice(0,20)}));
    await profiles.doc(code).update({data:{cats,decor:(p.decor || []).slice(0,6).map(String),publicRoom:!!p.publicRoom,
      ...(p.nick ? {nick:String(p.nick).slice(0,32)} : {}),
      ...(p.avatar ? {avatar:String(p.avatar).slice(0,500)} : {})
    }});
    const query={target:code};
    if (req.cursor) query._id=db.command.gt(String(req.cursor));
    const rows=(await events.where(query).orderBy('_id','asc').limit(100).get()).data;
    return {code,events:rows.map(e=>({id:e._id,kind:e.kind,target:code,from:e.from,catKey:e.catKey,coat:e.coat})),cursor:rows.length===100?rows[99]._id:null};
  }
  if (!/^[A-F0-9]{6}$/.test(req.target) || req.target===code) throw Error('猫舍号无效');
  const target=await read(profiles.doc(req.target));
  if (!target) throw Error('没有找到这个猫舍');
  if (req.op==='visit') return {cats:target.cats,decor:target.decor,publicRoom:target.publicRoom,nick:target.nick||'',avatar:target.avatar||''};
  if (req.op!=='send' || !['friend','feed','invite'].includes(req.kind) || !/^[0-9a-z-]{1,80}$/.test(req.nonce)) throw Error('事件无效');
  const id=hash(owner+':'+req.nonce);
  if (await read(events.doc(id))) return {ok:true};
  if(req.kind!=='friend') {
    const sent=await events.where({from:code,target:req.target,kind:'friend'}).limit(1).get();
    if (!sent.data.length) {
      const received=await events.where({from:req.target,target:code,kind:'friend'}).limit(1).get();
      if(!received.data.length) return {rejected:'请先添加好友'};
    }
  }
  if(req.kind!=='friend' && !target.cats.some(c=>c.key===req.catKey && c.coat===req.coat)) return {rejected:'这只猫已不在猫舍'};
  if(req.kind==='invite' && !(mine.publicRoom && target.publicRoom)) return {rejected:'双方需开启公共区域'};
  await events.doc(id).set({data:{owner,from:code,target:req.target,kind:req.kind,catKey:req.catKey||'',coat:req.coat||0}});
  return {ok:true};
};

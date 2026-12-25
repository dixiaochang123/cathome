import assert from 'node:assert/strict';
import fs from 'node:fs';
import {checkPrivacy,readAuthorizedProfile,requestUserProfile,cancelUserProfile} from '../assets/scripts/platform/WechatPlatform.ts';
let tap,ok,style,result;
globalThis.wx={
 getPrivacySetting:({success})=>success({needAuthorization:true}),
 requirePrivacyAuthorize:({fail})=>fail(),
 getWindowInfo:()=>({windowWidth:390,windowHeight:844}),
 createUserInfoButton:opt=>{assert.equal(opt.withCredentials,false);style=opt.style;return {onTap(cb){tap=cb},destroy(){}}}
};
checkPrivacy(v=>ok=v);assert.equal(ok,false);
wx.requirePrivacyAuthorize=({success})=>success();
checkPrivacy(v=>ok=v);assert.equal(ok,true);
const userInfo={nickName:'小喵',avatarUrl:'https://example.com/1'};
wx.getSystemInfoSync=()=>({platform:'devtools'});
wx.getSetting=({success})=>success({authSetting:{'scope.userInfo':false}});
let reads=0;
wx.getUserInfo=({success,withCredentials})=>{
 assert.equal(withCredentials,false);
 reads++;
 success({userInfo});
};
readAuthorizedProfile(r=>result=r);
assert.equal(reads,0);
assert.equal(result,null);
wx.getSetting=({success})=>success({authSetting:{'scope.userInfo':true}});
readAuthorizedProfile(r=>result=r);
assert.deepEqual(result,{nick:'小喵',avatar:'https://example.com/1'});
requestUserProfile(r=>result=r);
tap({errMsg:'getUserInfo:ok'});
assert.equal(reads,2);
assert.equal(result.nick,'小喵');
requestUserProfile((r,reason)=>result=reason);
tap({errMsg:'getUserInfo:fail auth deny'});
assert.equal(result,'已取消授权');
assert.equal(reads,2);
requestUserProfile((r,reason)=>result=reason);
tap({errMsg:'getUserInfo:fail privacy permission is not authorized'});
assert.equal(result,'微信隐私授权未完成，请重试或跳过');
assert.equal(reads,2);
requestUserProfile(r=>result=r);
tap({userInfo:{nickName:'橘子',avatarUrl:'http://thirdwx.qlogo.cn/avatar'}});
assert.equal(result.avatar,'https://thirdwx.qlogo.cn/avatar');
for(const user of [undefined,{...userInfo,nickName:'微信用户'},userInfo]){
 result=undefined;
 requestUserProfile(r=>result=r,{centerY:470});
 assert.equal(style.top+style.height/2,502);
 tap({userInfo:user});
 assert.deepEqual(result,user===userInfo?{nick:user.nickName,avatar:user.avatarUrl}:null);
}
wx.getSetting=({success})=>success({authSetting:{}});
requestUserProfile(r=>result=r);
tap({rawData:JSON.stringify(userInfo)});
assert.equal(result.nick,'小喵');
requestUserProfile(r=>result=r);
tap({errMsg:'getUserInfo:ok',userInfo:JSON.stringify({nickName:'小白'})});
assert.deepEqual(result,{nick:'小白',avatar:userInfo.avatarUrl});
wx.getUserInfo=({fail})=>fail();
requestUserProfile(r=>result=r);
tap({userInfo:{nickName:'小白'}});
assert.deepEqual(result,{nick:'小白',avatar:''});
requestUserProfile(()=>assert.fail('late tap'));cancelUserProfile();tap({userInfo});
const src=fs.readFileSync('assets/scripts/game/StrayCatGame.ts','utf8');
assert.doesNotMatch(src,/STORE_INTRO|cat-home-intro-eight/);
assert.doesNotMatch(src,/STORE_PROFILE_ONBOARD|button\('profile'/);
const tick=new Function('dt','StrayCatGame','let need=false;'+src.split('// 开场动画推进')[1].split('if (need) this.render();')[0]);
const state={introT:Number(src.match(/private introT = (-?\d+);/)[1]),introWarmup:.55,catScenes:{ready:false},garden:{spriteFrame:{}},t:12};
const frame=dt=>tick.call(state,dt,{INTRO_DUR:4.2});
frame(12);state.catScenes.ready=true;state.introPrivacyPending=true;frame(10);state.introPrivacyPending=false;
state.introHidden=true;frame(10);state.introHidden=false;frame(9);assert.equal(state.introT,0);
for(let i=0;i<320;i++)frame(1/60);
assert.ok(state.introT>0 && state.introT<4.2);
for(let i=0;i<50;i++)frame(1/60);
assert.equal(state.introT,-1);
state.introHidden=true;frame(10);state.introHidden=false;frame(1/60);
assert.equal(state.introT,-1);
console.log('PASS: privacy, grant, reject, anonymous, cancellation, native position, intro timing');


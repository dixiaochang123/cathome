import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import puppeteer from 'puppeteer-core';
const source = ['CatWorld','CatFrames'].map(file=>stripTypeScriptTypes(
    fs.readFileSync('assets/scripts/game/'+file+'.ts','utf8')
).replace(/^import .*$/gm,'').replace(/export /g,'')).join('\n');
const html = `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>喵喵的世界 · 动作预览</title>
<style>body{margin:0;background:#f9efdf;color:#633d2b;text-align:center;font:16px system-ui}canvas{width:min(100%,1000px);display:block;margin:auto}h2{margin:14px}button,select{padding:8px 16px;border:1px solid #986854;border-radius:15px;background:#fff9ee;color:inherit;font:inherit}</style>
<h2>喵喵的世界</h2>
<select id="coat"></select> <button id="pause">暂停</button>
<canvas width="1080" height="760"></canvas>
<script>
${source}
const names='大橘 煤球 雪球 小雾 奶糖 花花 可可 虎斑 团子 阿墨 咖啡 蓝蓝 蛋挞 辣椒'.split(' ');
const menu=document.querySelector('select'),button=document.querySelector('button');
names.forEach((n,i)=>menu.add(new Option(n,i+1)));
const canvas=document.querySelector('canvas'),g=canvas.getContext('2d');
let time=0,paused=false,last=0;
button.onclick=()=>{paused=!paused;button.textContent=paused?'播放':'暂停'};
function render(sheet){
 canvas.height=sheet?900:760;
 const rows=['walk','run','lie','sleep','groom','sit'];
 const labels=['散步','奔跑','趴下','睡觉','舔毛','坐姿'];
 g.textAlign='center';g.font='bold 20px system-ui';
 rows.forEach((action,i)=>{
  for(let j=0;j<(sheet?6:1);j++){
   const cat=new Resident(0);
   cat.action=action;cat.wait=8;cat.tx=300;
   const f=sheet?j/6:time;
   cat.phase=sheet?f:f*(i===0?76/54:285/108)%1;
   cat.elapsed=i<2?1:sheet?(i===2?f*.72:i===4?f*1.7:1+f*2):i===2?Math.min(.6,(1-Math.cos(time*2.5))*.45):i===4?f%3.2:f;
   const x=sheet?90+180*j:180+360*(i%3), y=sheet?125+i*150:260+Math.floor(i/3)*355;
   g.fillStyle='#ffffff88';g.beginPath();g.roundRect(x-(sheet?86:172),y-(sheet?116:226),sheet?172:344,sheet?138:323,22);g.fill();
   g.save();g.translate(x,y);if(!sheet)g.scale(1.9,1.9);
   g.fillStyle='#79442b32';g.beginPath();g.ellipse(0,0,i<4?42:31,6,0,0,tau);g.fill();
   paintCat(g,sheet&&i===5?j+1:Number(menu.value),pose(cat));g.restore();
   if(!sheet){g.fillStyle=ink;g.fillText(labels[i],x,y+55)}
  }
 });
}
function tick(t){if(!paused)time+=(t-last)/1000;last=t;render(false);requestAnimationFrame(tick)}
if(!location.hash)requestAnimationFrame(tick);else render(true);
</script></html>`;
fs.writeFileSync('outputs/cat-actions.html',html);
const browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
 const page=await browser.newPage();
 await page.setViewport({width:1080,height:1000});
 page.on('pageerror',console.error);
 await page.goto(new URL('../outputs/cat-actions.html#sheet',import.meta.url).href);
 await page.addStyleTag({content:'canvas{width:1080px}'});
 await (await page.$('canvas')).screenshot({path:'outputs/cat-frames.png'});
}finally{await browser.close()}


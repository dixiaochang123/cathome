'use strict';
const fs=require('fs');
const path=require('path');
const bundles=['kittens','music'];
const limit=4*1024*1024;
const mainBudget=3.5*1024*1024;
const mb=n=>(n/1024/1024).toFixed(2)+' MiB';
function bytes(dir){
    let total=0;
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
        const item=path.join(dir,entry.name);
        total+=entry.isDirectory()?bytes(item):fs.statSync(item).size;
    }
    return total;
}
function install(build,game){
    const config=path.join(build,'src','settings.json');
    const settings=JSON.parse(fs.readFileSync(config,'utf8'));
    const assets=settings.assets;
    for(const name of bundles){
        const src=path.join(build,'assets',name);
        const root='subpackages/'+name;
        const dst=path.join(build,root);
        if(!assets.projectBundles.includes(name))continue;
        if(fs.existsSync(src)){
            if(fs.existsSync(dst))throw Error(name+' 同时出现在主包和分包，请使用干净的构建目录');
            fs.mkdirSync(path.dirname(dst),{recursive:true});
            fs.renameSync(src,dst);
        }
        if(!fs.existsSync(path.join(dst,'config.json')))throw Error(name+' 缺少资源清单');
        const entry=path.join(dst,'game.js');
        if(!fs.existsSync(entry) || !fs.statSync(entry).size)fs.writeFileSync(entry,"'use strict';\n");
        const names=assets.subpackages || (assets.subpackages=[]);
        if(!names.includes(name))names.push(name);
        const packs=game.subpackages || (game.subpackages=[]);
        const pack=packs.find(p=>p.name===name);
        if(pack)pack.root=root;else packs.push({name,root});
    }
    // Cocos 运行时按 UUID 读取分包资源，不能按静态引用裁剪。
    for(const file of ['project.config.json','project.private.config.json']){
        const target=path.join(build,file);
        if(!fs.existsSync(target))continue;
        const project=JSON.parse(fs.readFileSync(target,'utf8'));
        const setting=project.setting || (project.setting={});
        setting.ignoreDevUnusedFiles=false;
        if(file==='project.config.json'){
            setting.ignoreUploadUnusedFiles=false;
            const options=project.packOptions ||= {};
            const include=options.include ||= [];
            for(const {root,name} of game.subpackages || []){
                if(bundles.includes(name) && !include.some(i=>i.value===root))include.push({type:'folder',value:root});
            }
        }
        fs.writeFileSync(target,JSON.stringify(project,null,2)+'\n');
    }
    fs.writeFileSync(config,JSON.stringify(settings));
    fs.writeFileSync(path.join(build,'game.json'),JSON.stringify(game,null,2)+'\n');
}
function verify(build,game){
    const total=bytes(build);
    let main=total;
    for(const {name,root} of game.subpackages||[]){
        const size=bytes(path.join(build,root));
        console.log(name+' 分包 '+mb(size));
        if(size>limit)throw Error(name+' 超出项目分包预算');
        main-=size;
    }
    console.log('主包 '+mb(main)+'，全部文件 '+mb(total));
    if(main>mainBudget || total>20*1024*1024) throw Error('超出项目体积预算，请压缩后重新构建');
}
module.exports={install,verify};

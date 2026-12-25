import { assetManager, Color, Graphics, Node, Rect, resources, Size, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { cuts, soles, kittenPose } from './CatFrames';
import { catScale, Resident } from './CatWorld';
import { C } from './Palette';

// 起跑时间、跑动秒数、横向距离、纵向距离、毛色行、每秒步频。
// 每一条路线的终点都在画面外，最后两只沿小径朝近景跑。
const paths = [
    [0.05, 1.23, -330,  94, 5, 3.4],
    [0.27, 1.30,  330, 115, 2, 3.2],
    [0.51, 1.58, -360, 292, 3, 3.5],
    [0.75, 1.61,  360, 340, 7, 3.3],
    [0.99, 1.42, -337, 161, 4, 3.6],
    [1.22, 1.37,  337,  86, 0, 3.1],
    [1.46, 1.78, -121, 670, 6, 3.3],
    [1.78, 1.78,  102, 670, 1, 3.5],
];

function sprite(parent: Node, name: string): Sprite {
    const node = new Node(name);
    node.setParent(parent);
    node.addComponent(UITransform);
    const result = node.addComponent(Sprite);
    result.sizeMode = Sprite.SizeMode.CUSTOM;
    return result;
}

function region(texture: Texture2D, x: number, y: number, width: number, height: number): SpriteFrame {
    const frame = new SpriteFrame();
    frame.reset({ texture, rect: new Rect(x, y, width, height), originalSize: new Size(width, height) });
    return frame;
}

export class CatScenes {
    private running: SpriteFrame[] = [];
    private seated: SpriteFrame[] = [];
    private runners: Sprite[];
    private residents: Sprite[] = [];
    private poses: SpriteFrame[][] = [];
    private icons: SpriteFrame[] = [];
    private decor: Sprite[] = [];
    private charms=new Node('Charms');
    private furnishings: Sprite[] = [];
    private used = 0;
    private parent: Node;
    private hero: Sprite;
    private loading = new Set<number>();

    private installPair(pair: number, texture: Texture2D) {
        const k = texture.width/768;
        for (let i=0;i<2;i++) {
            const list:SpriteFrame[] = [];
            for(let j=0;j<12;j++) {
                const row = i*3 + Math.floor(j/4);
                list.push(region(texture,(j%4*192+1)*k,cuts[row]*k,190*k,(cuts[row+1]-cuts[row])*k));
            }
            this.poses[pair*2+i+1] = list;
        }
    }

    // 第一对随主包加载，其余毛色只在猫舍实际出现后解码。
    private requestPair(pair: number) {
        if (!pair || this.loading.has(pair)) return;
        this.loading.add(pair);
        assetManager.loadBundle('kittens',(error,bundle)=>{
            if (!this.parent.isValid) return;
            if (error) { this.retryPair(pair); return; }
            bundle.load('pair'+pair+'/texture',Texture2D,(err,texture)=>{
                if (!this.parent.isValid) return;
                if (err) this.retryPair(pair);
                else this.installPair(pair,texture);
            });
        });
    }

    private retryPair(pair:number) {
        setTimeout(()=>this.loading.delete(pair),10000);
    }

    begin() {
        this.used=0;
        this.hero.node.active=false;
        this.furnishings.forEach(s=>s.node.active=false);
    }

    end() {
        for(let i=this.used;i<this.decor.length;i++) this.decor[i].node.active=false;
    }

    icon(id:number,x:number,y:number,size:number,angle=0) {
        if(!this.icons[id]) return false;
        const n=this.used++;
        const icon=this.decor[n] || (this.decor[n]=sprite(this.charms,'Charm'));
        icon.node.active=true;
        icon.spriteFrame=this.icons[id];
        icon.node.getComponent(UITransform)!.setContentSize(size,size);
        icon.node.setPosition(x,-y);
        icon.node.setRotationFromEuler(0,0,angle);
        return true;
    }

    furnish(g:Graphics,items:string[],offset:number) {
        const map:[string,number,number,number][]=[
            ['bed',-166,436,118],['tower',-307,412,154],['mat',315,462,89],
            ['plant',173,395,95],['lamp',22,386,150],['fish',-67,388,83],
        ];
        map.forEach(([id,worldX,feet,size],i)=>{
            const x=195+worldX-offset;
            if(items.indexOf(id)<0 || !this.icons[12+i] || x < -size || x>390+size)return;
            const prop=this.furnishings[i] || (this.furnishings[i]=sprite(this.parent,'Furniture'));
            if(prop.node.getSiblingIndex()>this.window.getSiblingIndex())prop.node.setSiblingIndex(this.window.getSiblingIndex());
            prop.node.active=true;
            prop.spriteFrame=this.icons[12+i];
            prop.node.getComponent(UITransform)!.setContentSize(size,size);
            prop.node.setPosition(x,-feet+size*.43);
            g.fillColor=new Color(99,55,25,53);
            g.ellipse(x,feet,size*.35,6);g.fill();
        });
    }

    doorstep(g:Graphics,x:number,y:number,t:number,happy:boolean) {
        if(!this.poses[1] || x < -100 || x>490) return;
        const cat=this.hero;
        cat.node.active=true;
        cat.spriteFrame=this.poses[1][happy?1:t%7>5.6?2:t%4.6>4.42?1:0];
        cat.node.getComponent(UITransform)!.setContentSize(122,130);
        cat.node.setPosition(x,-y+58);
        g.fillColor=new Color(108,63,30,70);g.ellipse(x,y,43,8);g.fill();
    }

    private window = new Node('Residents');
    ready = false;

    constructor(parent: Node, redraw: () => void) {
        this.parent=parent;
        this.window.setParent(parent);
        this.window.addComponent(UITransform);
        this.hero=sprite(parent,'Host');
        this.charms.setParent(parent);
        this.charms.addComponent(UITransform);
        resources.load('ui/furniture/texture',Texture2D,(err,texture)=>{
            if(err || !parent.isValid) return;
            for(let i=0;i<6;i++)this.icons[12+i]=region(texture,i%3*192+1,Math.floor(i/3)*192+1,190,190);
            redraw();
        });
        this.hero.node.active=false;
        resources.load('ui/pair0/texture',Texture2D,(err,texture)=>{
            if(err || !parent.isValid) return;
            this.installPair(0,texture);
            redraw();
        });
        resources.load('ui/charms/texture',Texture2D,(err,texture)=>{
            if(err || !parent.isValid) return;
            const cell=texture.width/4;
            for(let i=0;i<12;i++) this.icons[i]=region(texture,i%4*cell+3,Math.floor(i/4)*cell+3,cell-6,cell-6);
            redraw();
        });
        this.runners = paths.map(() => sprite(parent, 'Runner'));
        this.runners.forEach(s => s.node.active = false);
        // 弱网下允许跳过跑动动画，避免分包下载阻塞开场。
        const finish = () => {
            if (!parent.isValid || this.ready) return;
            this.ready = true;
            redraw();
        };
        const timeout = setTimeout(finish, 5000);
        assetManager.loadBundle('kittens', (error, bundle) => {
            if (!parent.isValid) return;
            if (error || !bundle) {
                clearTimeout(timeout);
                finish();
                return;
            }
            bundle.load('gallop/texture', Texture2D, (err, tex) => {
                if (!parent.isValid) return;
                if (!err) {
                    // 每两只猫并排，按正面、斜前方、侧面各四帧拆分。
                    const cell = tex.width / 8;
                    for (let breed = 0; breed < 8; breed++) for (let i = 0; i < 12; i++) {
                        const x = breed % 2 * 4 + i % 4;
                        const y = Math.floor(breed / 2) * 3 + Math.floor(i / 4);
                        this.running.push(region(tex, x * cell, y * cell, cell, cell));
                    }
                }
                clearTimeout(timeout);
                this.ready = true;
                redraw();
            });
            bundle.load('residents/texture', Texture2D, (err, tex) => {
                if (err || !parent.isValid) return;
                for (let i = 0; i < 14; i++) {
                    this.seated.push(region(tex, i % 4 * 160, Math.floor(i / 4) * 160, 160, 160));
                }
                redraw();
            });
        });
    }

    race(g: Graphics, time: number, doorY: number): void {
        this.runners.forEach((runner, i) => {
            const [start, duration, dx, dy, row, speed] = paths[i];
            const age = time - start;
            const t = age / duration;
            runner.node.active = t >= 0 && t < 1 && this.running.length > 0;
            if (!runner.node.active) return;
            const stride = age * speed;
            const pose = Math.floor(stride * 4) % 4;
            const close = dy > 500;
            const lateral = dy < 200;
            const view = close || t < (lateral ? 0.19 : 0.32) ? 0 : lateral && t > 0.49 ? 2 : 1;
            // 从门口向前迈步，转弯时横向加速。近景按深度放大。
            const depth = close ? t * (0.32 + 0.68 * t) : t;
            const x = 195 + dx * t * (close ? 1 : 0.22 + 0.78 * t);
            const feet = doorY + dy * depth + (lateral ? 28 : 0) * Math.sin(t * Math.PI);
            const size = (46 + (close ? 188 : lateral ? 48 : 92) * depth) * [1, 1.07, 1.42][view];
            const lift = (1 + Math.cos(stride * Math.PI * (view === 0 ? 4 : 2))) / 2;
            g.fillColor = C.shadowDeep;
            g.ellipse(x, feet, size * ([0.22, 0.31, 0.38][view] - lift * 0.06), size * 0.047); g.fill();
            runner.spriteFrame = this.running[row * 12 + view * 4 + pose];
            runner.node.getComponent(UITransform)!.setContentSize(size, size);
            runner.node.setScale(Math.sign(dx), 1, 1);
            runner.node.setPosition(x, -feet + size * (0.48 + 0.075 * lift));
        });
    }

    hideRoom(): void {
        this.window.active = false;
    }

    showRoom(g: Graphics, cats: {coat:number}[], group: Resident[], selected: number, offset: number) {
        this.window.active = true;
        const hits: {index:number; x:number; y:number; size:number; width:number}[] = [];
        const order = group.map((_, i) => i).sort((a,b) => group[a].y - group[b].y);
        order.forEach((index, layer) => {
            const c = group[index], x = 195 + c.x - offset;
            const cat = this.residents[layer] || (this.residents[layer] = sprite(this.window, 'Resident'));
            const coat = cats[index].coat;
            const scale=catScale(c.y);
            const {frame,lift}=kittenPose(c);
            const low=frame===4 || frame===5;
            const side=frame>=6;
            const width=(side?130:low?123:96)*scale;
            const size=(side?102:low?(frame===5?75:96):126)*scale;
            const y=c.y-size/2-lift;
            hits.push({index,x,y,size,width});
            cat.node.active=x>-100 && x<490;
            if(!cat.node.active) return;
            const list=this.poses[coat];
            if(!list) this.requestPair(Math.floor((coat-1)/2));
            cat.spriteFrame=list?.[frame] || this.seated[coat-1] || null;
            const ui=cat.node.getComponent(UITransform)!;
            if(list) {
                const row=(coat-1)%2*3+Math.floor(frame/4);
                const unit=scale*(side ? .79 : .71);
                const h=(cuts[row+1]-cuts[row])*unit;
                const sole=soles[row]-(frame===10?19:0);
                ui.setContentSize(190*unit,h);
                cat.node.setPosition(x,-c.y+lift+(sole-cuts[row])*unit-h/2-2);
                cat.node.setScale(side?c.facing:1,1,1);
            } else {
                ui.setContentSize(125*scale,125*scale);
                cat.node.setPosition(x,-c.y+61*scale);
                cat.node.setScale(1,1,1);
            }
            const shadow=(low?53:side?47:41)*scale;
            for(let n=3;n>0;n--) {
                g.fillColor=new Color(111,59,25,26);
                g.ellipse(x,c.y,shadow*(.66+n*.15)-lift*.17,(4+2*n)*scale);g.fill();
            }
            if(index===selected && group.length>1) {
                g.strokeColor=new Color(255,252,223,205);g.lineWidth=1.6;
                g.ellipse(x,c.y,shadow+5,10*scale);g.stroke();
            }
        });
        for (let i = group.length; i < this.residents.length; i++) this.residents[i].node.active = false;
        return hits;
    }

    destroy(): void {
        this.poses.forEach(list=>list.forEach(frame=>frame.destroy()));
        this.icons.forEach(frame=>frame.destroy());
        for (const frame of [...this.running, ...this.seated]) frame.destroy();
    }
}

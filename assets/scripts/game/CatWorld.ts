const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x));

export class Panorama {
    offset = 0;
    limit = 0;
    speed = 0;
    target: number | null = null;

    resize(width: number, viewport: number) {
        this.limit = Math.max(0, (width - viewport) / 2);
        this.offset = clamp(this.offset, this.limit);
    }

    focus(x: number) {
        this.target = clamp(x, this.limit);
        this.speed = 0;
    }

    drag(dx: number, dt: number) {
        this.target = null;
        this.offset = clamp(this.offset - dx, this.limit);
        this.speed = clamp(-dx / Math.max(0.016, dt), 1250);
    }

    tick(dt: number) {
        if (this.target !== null) {
            const goal = clamp(this.target, this.limit);
            this.offset += (goal - this.offset) * (1 - Math.exp(-12 * dt));
            if (Math.abs(goal - this.offset) < 0.5) {
                this.offset = goal;
                this.target = null;
            }
        } else if (Math.abs(this.speed) > 5) {
            this.offset = clamp(this.offset + this.speed * dt, this.limit);
            this.speed *= Math.exp(-6 * dt);
            if (Math.abs(this.offset) === this.limit) this.speed = 0;
        } else return false;
        return true;
    }
}

// 原点在房间中线。猫脚的位置决定遮挡顺序和远近大小。
export const roomWidth = 1290;
export const edge = roomWidth / 2 - 66;

export type Activity = 'sit' | 'walk' | 'run' | 'lie' | 'rest' | 'sleep' | 'rise' | 'groom';
export const strideLength = { walk: 54, run: 108 };
export const catScale = (y: number) => .82 + (y - 382) * .0023;

export class Resident {
    x: number;
    y: number;
    tx: number;
    ty: number;
    wait: number;
    called = false;
    effect = '';
    age = 2;
    message = '';
    action: Activity = 'sit';
    elapsed = 0;
    phase = 0;
    facing = 1;
    depth = 0;
    private speed = 0;
    private sprint = false;
    private afterRest: Activity = 'sit';

    constructor(index: number) {
        const column = [0,-1,1,-2,2,-3,3][index % 7];
        this.x = this.tx = column * 125 + (index >= 7 ? 60 : 0);
        this.y = this.ty = 427 + ((index * 2 + 1) % 3) * 61;
        this.wait = 2.8 + (index % 7) * 0.67;
        this.facing = this.x > 0 ? -1 : 1;
        this.elapsed = index * .37;
        if(index%4===1) this.enter('groom',3.2);
        if(index%4===2) this.enter('rest',3.6);
        if(index%4===3) this.enter('sleep',6+Math.random()*4);
    }

    get walking() { return this.action === 'walk' || this.action === 'run'; }

    private enter(action: Activity, duration: number) {
        this.action = action;
        this.elapsed = 0;
        this.wait = duration;
    }

    private wake() {
        if (this.action === 'sleep' || this.action === 'rest' || this.action === 'lie') {
            const progress = this.action === 'lie' ? this.elapsed / .6 : 1;
            this.enter('rise', .42 * progress);
            this.elapsed = .42 * (1 - progress);
        } else if (this.action !== 'rise') this.enter('sit', 0);
    }

    call(x: number, y: number) {
        this.tx = clamp(x, edge);
        this.ty = Math.max(408, Math.min(560, y));
        this.wake();
        this.called = true;
        this.sprint = Math.hypot(this.tx-this.x,this.ty-this.y) > 70;
        this.age = 2;
        this.effect = '';
    }

    react(effect: string, message: string) {
        this.called = false;
        this.speed = 0;
        this.tx = this.x;
        this.ty = this.y;
        this.wake();
        if (this.action !== 'rise') this.wait = 2;
        this.effect = effect;
        this.age = 0;
        this.message = message;
    }

    private wander(group: Resident[]) {
        for (let i = 0; i < 12; i++) {
            const x = clamp(this.x + (Math.random() * 2 - 1) * 350, edge);
            const y = 408 + Math.random() * 152;
            if (Math.hypot(x-this.x, y-this.y) < 90) continue;
            if (group.some(c => c !== this && Math.hypot(c.tx-x, c.ty-y) < 124)) continue;
            this.tx = x;
            this.ty = y;
            this.sprint = Math.abs(x-this.x) > 200 && Math.random() < .22;
            return;
        }
        this.tx = this.x;
        this.ty = this.y;
    }

    step(dt: number, group: Resident[]) {
        this.age += dt;
        this.elapsed += dt;
        if (!this.walking && (this.wait -= dt) > 0) return;
        if (!this.walking && !this.called) {
            switch (this.action) {
                case 'lie': return this.enter('rest', 1.5 + Math.random()*3);
                case 'rest':
                    return this.afterRest === 'sleep' ? this.enter('sleep', 6 + Math.random()*11) : this.enter('rise', .42);
                case 'sleep': return this.enter('rise', .42);
                case 'rise': case 'groom': return this.enter('sit', 1.7 + Math.random()*1.8);
            }
            const choice = Math.random();
            if (choice < .22) return this.enter('groom', 3.2);
            if (choice < .48) {
                this.afterRest = Math.random() < .68 ? 'sleep' : 'rise';
                return this.enter('lie', .6);
            }
            this.wander(group);
        }

        const dx = this.tx-this.x, dy = this.ty-this.y;
        const dist = Math.hypot(dx,dy);
        if (dist < .6) {
            this.x = this.tx;
            this.y = this.ty;
            this.called = false;
            this.speed = 0;
            this.enter('sit', 1.8 + Math.random()*2.4);
            return;
        }
        if (!this.walking) {
            this.enter(this.sprint ? 'run' : 'walk', 0);
            this.facing = dx < 0 ? -1 : 1;
            this.depth = Math.abs(dy) > Math.abs(dx)*1.25 ? Math.sign(dy) : 0;
            this.phase = 0;
        }
        const run = this.action === 'run';
        const accel = run ? 1650 : 490;
        const scale = catScale(this.y);
        this.speed = Math.min(this.speed + dt*accel, (run ? 285 : 76)*scale, Math.sqrt(2*accel*dist));
        const travel = Math.min(dist,dt*this.speed);
        this.x += dx * travel / dist;
        this.y += dy * travel / dist;
        // 用实际移动距离驱动步频，改变设备帧率或加减速时脚掌依然贴地。
        this.phase = (this.phase + travel / (scale * (run ? strideLength.run : strideLength.walk))) % 1;
    }
}

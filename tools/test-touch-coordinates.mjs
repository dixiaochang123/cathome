// Run: node tools/test-touch-coordinates.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Exercise the production handler, with reversible camera/node transforms.
const source = fs.readFileSync(new URL('../assets/scripts/game/StrayCatGame.ts', import.meta.url), 'utf8');
const body = source.match(/private onTouch\(e: EventTouch\): void \{([\s\S]*?)\n    \}\n/)[1];
class Vec3 { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } }
const UITransform = Symbol('UITransform');
let count = 0;
for (const inset of [0, 56, 90]) {
    for (const [width, height, dpr] of [[390, 780, 1], [375, 812, 3], [430, 932, 3], [1280, 720, 2]]) {
        for (const nodeScale of [1, 0.8, 1.2]) {
            const scale = Math.min(width / 390, height / 780) * dpr;
            const ox = (width * dpr - 390 * scale) / 2;
            const oy = (height * dpr - 780 * scale) / 2;
            const camera = { screenToWorld(out, p) {
                return Object.assign(out, { x: (p.x - ox) / scale, y: (p.y - oy) / scale });
            } };
            const node = { getComponent(type) {
                assert.equal(type, UITransform);
                return { convertToNodeSpaceAR(p) {
                    return { x: (p.x - 13) / nodeScale, y: (780 - inset - p.y) / nodeScale };
                } };
            } };
            const director = { root: { batcher2D: { getFirstRenderCamera(n) { assert.equal(n, node); return camera; } } } };
            const handler = new Function('director', 'UITransform', 'Vec3', 'e', 'const Input={EventType:{TOUCH_START:1,TOUCH_MOVE:2,TOUCH_END:3,TOUCH_CANCEL:4}};'+body);
            // Cover top controls, board, bottom buttons and panel edges.
            for (const x of [0, 20, 195, 350, 390]) for (const y of [0, 40, 100, 390, 700, 780]) {
                const event = { type:3, getLocation: () => ({ x: ox + (13 + x * nodeScale) * scale, y: oy + (780 - inset - y * nodeScale) * scale }) };
                handler.call({ gfx: { node }, onTap(actualX, actualY) {
                    assert.ok(Math.abs(actualX - x) < 1e-8);
                    assert.ok(Math.abs(actualY - y) < 1e-8);
                    count++;
                } }, director, UITransform, Vec3, event);
            }
            handler.call({ gfx: null }, director, UITransform, Vec3, {});
        }
    }
}
console.log(`PASS: ${count} touch coordinates (safe area, aspect ratio, DPR, node transforms)`);


const inputHandler = new Function('director','UITransform','Vec3','e',
    'const Input={EventType:{TOUCH_START:1,TOUCH_MOVE:2,TOUCH_END:3,TOUCH_CANCEL:4}};'+body);
const { Panorama } = await import('../assets/scripts/game/CatWorld.ts');
const field = new Panorama();
field.resize(1170,390);
let taps=0;
const state = {
    field,scene:'title',introT:-1,render(){},onTap(){taps++},
    gfx:{node:{getComponent:()=>({convertToNodeSpaceAR:p=>p})}}
};
const director={root:{batcher2D:{getFirstRenderCamera:()=>({screenToWorld:(_,p)=>p})}}};
function touch(type,x,y=350) {
    inputHandler.call(state,director,UITransform,Vec3,{type,getID:()=>1,getLocation:()=>({x,y})});
}
touch(1,200);touch(2,204);touch(3,205);
assert.equal(taps,1);
touch(1,200);touch(2,140);touch(3,120);
assert.equal(taps,1);
assert.equal(field.offset,80);
touch(1,120);touch(2,250);touch(4,250);
assert.equal(field.speed,0);
assert.equal(state.gesture,null);
assert.equal(taps,1);
console.log('PASS: tap jitter, drag suppression and cancellation');

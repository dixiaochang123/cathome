import assert from 'node:assert/strict';
import { Panorama, Resident, edge, roomWidth, strideLength, catScale } from '../assets/scripts/game/CatWorld.ts';

const camera = new Panorama();
camera.resize(roomWidth,390);
camera.drag(-150,0.15);
assert.equal(camera.offset,150);
for(let i=0;i<100;i++)camera.tick(1/60);
assert.ok(camera.offset>150 && camera.offset<=camera.limit);
camera.focus(-edge);
for(let i=0;i<100;i++)camera.tick(1/60);
assert.equal(camera.offset,-camera.limit);
camera.resize(400,600);
assert.equal(Math.abs(camera.offset),0);

const cats = Array.from({length:14},(_,i)=>new Resident(i));
const first = cats[0];
first.call(900,700);
for(let i=0;i<92;i++) first.step(1/30,cats);
assert.equal(first.x,edge);
assert.equal(first.y,560);
first.react('pet','喵');
for(let i=0;i<45;i++)first.step(1/30,cats);
assert.equal(first.x,edge);
assert.equal(first.walking,false);
for(let i=0;i<1800;i++)for(const cat of cats) {
    cat.step(1/30,cats);
    assert.ok(Math.abs(cat.x)<=edge && cat.y>=408 && cat.y<=560);
}
console.log('PASS: drag inertia, camera bounds, focus, recall, reactions and 14 roaming cats');


const { register } = await import('node:module');
register('./cc-loader.mjs',import.meta.url);
const {kittenPose} = await import('../assets/scripts/game/CatFrames.ts');
const test = new Resident(0);
function advance(seconds,fps=30) {
    for(let i=0;i<Math.round(seconds*fps);i++)test.step(1/fps,[test]);
}
const original = Math.random;
try {
    Math.random=()=>.3;
    test.wait=0;
    advance(.2);
    assert.equal(test.action,'lie');
    assert.equal(kittenPose(test).frame,0);
    advance(.6);
    assert.equal(test.action,'rest');
    advance(3);
    assert.equal(test.action,'sleep');
    assert.equal(kittenPose(test).frame,5);
    
    test.call(-200,470);
    assert.equal(test.action,'rise');
    advance(.3);
    assert.equal(test.x,0);
    advance(.3);
    assert.equal(test.action,'run');
    assert.equal(test.facing,-1);
    advance(1);
    assert.equal(test.x,-200);
    assert.equal(test.action,'sit');
    Math.random=()=>.1;
    test.wait=0;
    advance(.4);
    assert.equal(test.action,'groom');
    assert.equal(kittenPose(test).frame,2);
    test.react('pet','喵');
    assert.equal(test.action,'sit');
    assert.equal(kittenPose(test).lift,0);
    test.call(-200,412);
    advance(.2);
    assert.equal(test.action,'walk');
    assert.equal(test.depth,-1);
    advance(1.2);
    assert.equal(test.y,412);
    test.action='sleep';
    test.react('pet','醒啦');
    advance(.5);
    assert.equal(test.action,'sit');
    assert.equal(test.message,'醒啦');
} finally { Math.random=original; }

for(const action of ['walk','run']) {
    const cat=new Resident(0);
    cat.action=action;
    const frames=new Set();
    for(let i=0;i<60;i++) {
        cat.phase=i/60;
        frames.add(kittenPose(cat).frame);
    }
    assert.deepEqual([...frames],action==='walk'?[6,7,8,9]:[9,10,6,11]);
}
for(const fps of [15,24,30,60]) {
    const cat=new Resident(0);
    cat.call(400,cat.y);
    for(let i=0;i<fps;i++)cat.step(1/fps,[cat]);
    assert.ok(Math.abs(cat.phase-(cat.x/(108*catScale(cat.y)))%1)<1e-6);
}
console.log('PASS: lie, rest, sleep, wake, call, grooming, sprite cycles, stride timing at 15–60 fps');




import { Resident } from './CatWorld';

// 每只猫共享十二个姿势的排列，按落脚点对齐，避免每一格的透明留白影响步态。
export const cuts = [0, 202, 372, 576, 783, 950, 1152];
export const soles = [192, 360, 352+192, 770, 941, 1126];

export function kittenPose(c: Resident) {
    const {action, phase, elapsed, age, effect} = c;
    const run = action === 'run';
    const happy = effect === 'pet' && age < 1.2;
    let frame = 0;
    let lift = 0;
    if (run) {
        frame = [9,10,10,6,11,11][Math.floor(phase*6)];
        lift = Math.max(0, Math.sin(phase*Math.PI*2)) * 12;
    } else if (action === 'walk') {
        frame = 6 + Math.floor(phase*4);
        lift = Math.sin(phase*Math.PI*4)*1.5;
    } else if (action === 'groom') {
        frame = [1,2,2,3,3,2,2,3,3,1][Math.min(9,Math.floor(elapsed/.32))];
    } else if (action === 'sleep') {
        frame = 5;
    } else if (action === 'rest' || (action === 'lie' && elapsed>.22) || (action === 'rise' && elapsed<.22)) {
        frame = 4;
    } else if (effect === 'play' && age < .85) {
        frame = age < .16 ? 4 : age < .56 ? 10 : age < .7 ? 11 : 1;
        lift = 54*Math.sin(Math.PI * Math.max(0, Math.min(1,(age-.16)/.54)));
    } else if (effect === 'feed' && age < 1.6) {
        frame = age < 1 ? 4 : 2;
    } else if (happy || elapsed%5.3>5.1) {
        frame = 1;
    }
    return {frame,lift};
}

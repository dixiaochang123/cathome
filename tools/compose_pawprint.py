"""爪印小径 / Pawprint Lane. Original 6/8 miniature. Requires numpy and ffmpeg."""
import sys

import subprocess
from pathlib import Path
import numpy as np

# One bar = six eighths at dotted quarter = 80. D major, A / B / A'.
score = [
    # Bass, plucked voicing, melody. Dots rest, dashes hold.
    (38, [57,62,66,71], 'F#4 A4 - E5 D5 -'),
    (37, [57,61,64,71], 'C#5 - A4 B4 - .'),
    (35, [54,59,62,69], 'D5 - F#5 E5 D5 A4'),
    (33, [54,57,62,66], 'F#4 - - . E4 F#4'),
    (43, [55,59,62,69], 'B4 D5 - A4 - G4'),
    (42, [57,62,66,69], 'F#4 - A4 D5 - .'),
    (40, [55,59,62,66], 'E5 - D5 B4 A4 G4'),
    (33, [55,59,61,64], 'E4 - - . A3 C#4'),

    (35, [54,59,62,69], 'D4 - F#4 A4 - B4'),
    (42, [54,57,61,64], 'C#5 - - A4 - .'),
    (43, [55,59,62,66], '. B4 D5 F#5 - E5'),
    (38, [57,62,66,69], 'D5 - - - . A4'),
    (40, [55,59,62,66], 'G4 B4 - E5 - D5'),
    (42, [54,57,61,64], 'C#5 A4 - F#4 - .'),
    (43, [55,59,62,69], 'G4 - B4 D5 - B4'),
    (33, [57,61,64,67], 'A4 - - . E4 -'),

    (38, [57,62,66,71], 'F#4 A4 - E5 D5 -'),
    (37, [57,61,64,71], 'C#5 - A4 B4 - C#5'),
    (35, [54,59,62,69], 'D5 - F#5 A5 F#5 E5'),
    (33, [54,57,62,66], 'D5 - - . A4 F#4'),
    (43, [55,59,62,69], 'G4 B4 - D5 - A4'),
    (40, [55,59,62,66], 'B4 - - G4 F#4 E4'),
    (33, [55,57,61,64], 'E5 - C#5 A4 - G4'),
    (38, [54,57,62,64], 'D4 - - . . .'),
]
rate = 24000
unit = rate // 4
mix = np.zeros(len(score)*6*unit)
rng = np.random.default_rng(2718)
# Harmonic ratios, levels, decay, attack and release times in seconds.
voices = {
    'felt': ([1,1.0016,2.002,3.008,4.018,5.04], [1,.32,.41,.16,.07,.04], .60,.008,.18),
    'pluck': ([1,2.001,3,4,5,6], [1,.46,.30,.12,.15,.05], .24,.004,.09),
    'bass': ([1,2,3,4], [1,.68,.24,.09], .49,.014,.11),
    'glass': ([1,2.01,3.98,5.43], [1,.19,.12,.044], .47,.005,.32),
}

def add(beat, signal):
    start = round(beat * unit) + rng.integers(-110,111)
    mix[(np.arange(len(signal))+start) % len(mix)] += signal

def note(beat, pitch, duration, voice, gain):
    ratios, levels, decay, attack, release = voices[voice]
    t = np.arange(int((duration/4 + release*6)*rate))/rate
    phase = 2*np.pi*440*2**((pitch-69)/12)*t
    env = (1-np.exp(-t/attack))*np.exp(-np.maximum(t-duration/4,0)/release)
    wave = sum(a*np.sin(r*phase)*np.exp(-t*r**.72/decay) for r,a in zip(ratios,levels))
    add(beat, wave*env*gain*rng.uniform(.93,1.07))

for bar,(root,chord,line) in enumerate(score):
    b = bar*6
    notes = line.split()
    assert len(notes)==6
    for i,key in enumerate(notes):
        if key in ('.','-'):
            continue
        midi = 12*(int(key[-1])+1)+'C D EF G A B'.index(key[0])+int('#' in key)
        length = 1
        while i+length<6 and notes[i+length]=='-':
            length += 1
        note(b+i,midi,length-.12,'felt',.42 if i in (0,3) else .34)
        if i==0 and bar in (0,4,12,16,20,23) or key=='A5':
            note(b+i+.04,midi+12,length,'glass',.08)
    note(b,root,2.3,'bass',.33)
    if bar!=23:
        note(b+3, chord[0]-12,1.65,'bass',.21)
    pattern = [0,2,1,3,2,1] if 8<=bar<16 else [0,1,2,1,3,2]
    for i,k in enumerate(pattern):
        if (bar in (3,7,11,15,19,23) and i>=4) or (bar<4 and i==3):
            continue
        note(b+i+.04,chord[k],1.1,'pluck',.14 if i%3 else .11)
    if bar in (1,5,9,13,17,23):
        for i,k in enumerate((2,3)):
            note(b+4.5+i*.5,chord[k]+12, .6,'glass',.095)
    if 3<bar<23:
        for i in (2,3,5):
            t = np.arange(3600)/rate
            brush = np.diff(rng.normal(size=len(t)+1))
            add(b+i,brush*(1-np.exp(-t/.007))*np.exp(-t/.034)*(.019 if i==3 else .009))

# Circular room reflections let the final chord ring into the opening.
dry = mix.copy()
for ms,gain in [(31,.068),(54,.075),(81,.049),(124,.045),(375,.067)]:
    mix += np.roll(dry,ms*rate//1000)*gain
for delay in rng.integers(3300,24000,160):
    mix += np.roll(dry,delay)*rng.choice([-1,1])*.021*np.exp(-delay/8800)
mix = np.tanh(mix*1.25)
mix *= .62/np.max(abs(mix))
out = Path(__file__).resolve().parents[1]/'assets/resources/audio/pawprint-lane.mp3'
ffmpeg = sys.argv[1] if len(sys.argv)>1 else 'ffmpeg'
subprocess.run([ffmpeg,'-v','error','-y','-f','f32le','-ar',str(rate),'-ac','1','-i','-',
                '-codec:a','libmp3lame','-ar','16000','-b:a','24k','-metadata','title=Pawprint Lane',
                str(out)],input=mix.astype('<f4').tobytes(),check=True)
pcm = subprocess.check_output([ffmpeg,'-v','error','-i',str(out),'-ar',str(rate),'-f','f32le','-'])
decoded = np.frombuffer(pcm,'<f4')
assert len(decoded)==len(mix) and np.max(abs(decoded))<1
assert abs(decoded[-1]-decoded[0])<.02
print(out.stat().st_size,'bytes',len(decoded)/rate,'sec, peak',np.max(abs(decoded)),
      'loop delta',abs(decoded[-1]-decoded[0]))

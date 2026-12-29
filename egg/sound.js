(() => {
'use strict';

// All takes are the local mono field recordings listed in ../assets/sfx/CREDITS.md.
const counts = {shell:6, press:5, sand:5, mash:4, oil:4};
const bank = {powder:[], pack:[], grains:[]}, last = {};
// Reuse the dry stretches between bubbles, the muffled first contact and a
// few crumbs. Cue points are seconds after onset, independent of MP3 padding.
const iceCuts = {
  powder:{sand1:.18, sand2:.002, sand3:.002, sand5:.061},
  pack:{press3:0, press4:.002},
  grains:{shell1:.108, shell3:.091, shell4:.10}
};
for (const key of Object.keys(counts)) bank[key] = [];
let audio, bus, loading, primed = false;
let first = -Infinity, lastPress = -Infinity, fingers = 0;
const random = (a,b) => a + Math.random() * (b-a);
const clamp = (x,lo,hi) => Math.min(hi, Math.max(lo,x));

// The MP3 takes have different lead-ins. Align the first substantial transient
// once on decode, so the shell really breaks 25 ms after contact on every take.
function onset(buffer) {
  const s = buffer.getChannelData(0), step = Math.round(buffer.sampleRate / 1000);
  const end = Math.min(s.length, step*210);
  for (let i=0; i+step<=end; i+=step) {
    let energy = 0;
    for (let j=i; j<i+step; j++) energy += s[j]*s[j];
    if (energy > .065**2 * step) return Math.max(0,(i-step*2)/buffer.sampleRate);
  }
  return 0;
}

async function load(key,i) {
  try {
    const response = await fetch('../assets/sfx/'+key+i+'.mp3');
    if (!response.ok) return;
    const data = await response.arrayBuffer();
    const buffer = await new Promise((ok,fail) => audio.decodeAudioData(data,ok,fail));
    const offset=onset(buffer);
    bank[key].push({buffer, offset});
    for (const [name,cuts] of Object.entries(iceCuts)) {
      const cue=cuts[key+i];
      if (cue!==undefined) bank[name].push({buffer,offset:offset+cue});
    }
  } catch { /* A missed download must never block input or trigger a late sound. */ }
}

// A tiny dry impact and brittle ticks cover taps before the first MP3 arrives.
// Build both at load time, never synthesize a buffer in the pointer handler.
function backup(crisp) {
  const rate = audio.sampleRate, b = audio.createBuffer(1,Math.ceil(rate*.14),rate);
  const samples = b.getChannelData(0);
  let phase=0, low=0;
  for (let i=0; i<samples.length; i++) {
    const t=i/rate, noise=random(-1,1);
    low += .135*(noise-low);
    phase += Math.PI*2*(94+155*Math.exp(-t/.015))/rate;
    samples[i] = crisp
      ? .5*(noise-low)*Math.exp(-t/.042)*Math.exp(-(t%.013)/.0025)
      : (.44*Math.sin(phase)+.38*low)*Math.exp(-t/.025);
  }
  return {buffer:b,offset:0};
}

let pressure, brittle;
function preload() {
  if (audio) return loading;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  try { audio = new Context({latencyHint:'interactive'}); } catch { return; }
  bus = audio.createBiquadFilter();
  bus.type='highshelf'; bus.frequency.value=5800; bus.gain.value=-3.5;
  const limiter = audio.createDynamicsCompressor();
  limiter.threshold.value=-13; limiter.knee.value=7; limiter.ratio.value=6;
  limiter.attack.value=.002; limiter.release.value=.11;
  const level = audio.createGain();
  level.gain.value=.85;
  bus.connect(limiter); limiter.connect(level); level.connect(audio.destination);
  pressure=backup(false); brittle=backup(true);
  const jobs=[];
  // Prioritize a playable take of each material over additional variations.
  for (let i=1; i<=Math.max(...Object.values(counts)); i++) for (const [key,n] of Object.entries(counts))
    if (i<=n) jobs.push(load(key,i));
  loading = Promise.all(jobs);
  return loading;
}

function unlock(e) {
  if (!audio) preload();
  if (!audio || (primed && audio.state==='running')) return;
  if (e?.type==='pointerdown' && navigator.userActivation?.hasBeenActive===false) return;
  try {
    if (navigator.audioSession && navigator.audioSession.type!=='playback')
      navigator.audioSession.type='playback';
  } catch {}
  if (audio.state!=='running') audio.resume().catch(()=>{});
  if (!primed) {
    const silent=audio.createBufferSource();
    silent.buffer=audio.createBuffer(1,1,audio.sampleRate);
    silent.connect(audio.destination); silent.start();
    primed=true;
  }
}
// Some mobile browsers only grant activation when the first finger lifts.
// Audio scheduled on the suspended context starts once, with its spacing intact.
window.addEventListener('touchend',unlock,{passive:true});
window.addEventListener('pointerup',unlock,{passive:true});

function choose(key) {
  const list=bank[key];
  if (!list.length) {
    if (key==='shell') return brittle;
    return key==='press' || key==='mash' || key==='pack' ? pressure : null;
  }
  let i=Math.floor(Math.random()*list.length);
  if (list.length>1 && list[i]===last[key]) i=(i+1)%list.length;
  return last[key]=list[i];
}

function hit(kind,pan=0,power=.75,ice=false) {
  if (!audio) preload();
  if (!audio) return;
  const t=audio.currentTime, force=clamp(power,0,1), x=clamp(pan,-1,1)*.34;
  const tap=kind==='crack' || kind==='break' || kind==='white' || kind==='yolk';
  let gain=.70+.33*force, busy=false;
  if (tap) {
    // Preserve left/right detail on a chord without stacking four full-volume
    // attacks. Rapid single-finger tapping also shortens the wet and chip tails.
    if (t-first>.035) { first=t; fingers=0; }
    if (++fingers>2) return;
    busy=t-lastPress<.13;
    if (busy) gain*=fingers===2 ? .46 : .76;
    lastPress=t;
  }
  const rate=random(.97,1.04)*(1.04-.10*force)*(ice?1.12:1);
  function layer(key,volume,delay,speed,length,cutoff=0,spread=0) {
    const take=choose(key);
    if (!take) return;
    const src=audio.createBufferSource(), amp=audio.createGain();
    src.buffer=take.buffer;
    src.playbackRate.value=rate*speed;
    const at=t+delay, duration=Math.min(length,(src.buffer.duration-take.offset)/(rate*speed));
    const v=gain*volume, end=at+duration;
    amp.gain.setValueAtTime(0,at);
    if (key==='powder') {
      // Two overlapping scrapes under a single impact. No second attack on release.
      amp.gain.linearRampToValueAtTime(v,at+.011);
      amp.gain.linearRampToValueAtTime(v*.67,at+duration*.31);
      amp.gain.linearRampToValueAtTime(v*.88,at+duration*.45);
      amp.gain.linearRampToValueAtTime(v*.26,at+duration*.76);
    } else {
      amp.gain.linearRampToValueAtTime(v,at+.001);
      amp.gain.setValueAtTime(v,end-Math.min(.092,duration*.38));
    }
    amp.gain.linearRampToValueAtTime(0,end);
    src.connect(amp);
    let out=amp;
    if (cutoff) {
      const eq=audio.createBiquadFilter();
      eq.type=cutoff<0 ? 'highpass' : 'lowpass'; eq.frequency.value=Math.abs(cutoff);
      eq.Q.value=-3;
      out.connect(eq); out=eq;
    }
    if (audio.createStereoPanner) {
      const stereo=audio.createStereoPanner();
      stereo.pan.value=clamp(x+spread,-.65,.65);
      out.connect(stereo); out=stereo;
    }
    out.connect(bus);
    src.start(at,take.offset); src.stop(end);
  }
  const chips=()=>{
    if (!busy) layer('shell',ice?.15:.23,random(.160,.212),random(1.22,1.45),.055,-1750,random(-.28,.28));
  };
  if (ice && (kind==='white' || kind==='yolk')) {
    const dense=kind==='yolk';
    // The flakes rub together while the scoop is compressed. Cut off before
    // any suction/release, especially on fast presses into the same dent.
    layer('pack',dense ? 1.22 : .96,0,.84,.051,dense ? 800 : 1010);
    layer('powder',dense ? 1.55 : 1.45,.002,dense ? .68 : .78,
      busy ? .079 : dense ? .125 : .157,dense ? 4350 : 5300);
    if (!busy) layer('grains',dense ? .48 : .35,random(.014,.028),.77,.069,-1210,random(-.13,.13));
    return;
  }
  switch (kind) {
    case 'crack':
    case 'break': {
      const broken=kind==='break';
      const length=broken ? .291 : .185;
      layer('press',.86,0,.83,broken ? .134 : .084,1650);
      layer('shell',broken ? 1.12 : 1.08,ice?.016:.025,broken ? .93 : 1.04,ice?.108:busy ? .119 : length);
      if (broken) layer('sand',.47,.067,.96,busy ? .13 : .27,5400);
      chips();
      break;
    }
    case 'white':
      layer('press',1.08,0,.84,.20,3600);
      layer('sand',.34,.034,.89,busy ? .11 : .23,2550);
      break;
    case 'yolk':
      layer('press',.79,0,.77,.152,1900);
      layer('sand',1.02,.016,.98,busy ? .16 : .35);
      if (!busy) layer('oil',.49,.069,.91,.41,4300,-x*.42);
      break;
    case 'finish':
      layer('press',.88,0,.73,.13,1750);
      layer('shell',.66,.025,.88,.21);
      layer('mash',1.13,.046,.94,1.08);
      layer('oil',.67,.151,.93,1.13,5300,-x*.83);
      chips();
      break;
    case 'swap':
      layer(bank.sand.length ? 'sand' : 'press',.38,0,1.37,.215,3000,.14);
      break;
    case 'land':
      layer('press',.69,0,.78,.125,1600);
      layer('shell',.21,.019,1.09,.049);
      break;
  }
}

window.EggSound={preload,unlock,hit};
})();

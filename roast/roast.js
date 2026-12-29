(() => {
'use strict';
const W=592,H=1152,CX=296,CY=572,N=15,PI=Math.PI,TAU=2*PI;
const canvas=document.querySelector('#stage'), screen=canvas.getContext('2d',{alpha:false});
const status=document.querySelector('#live'), state=document.body.dataset;
const flavors=[
  {key:'roast',name:'烤红薯',sub:'',base:'roast',torn:'baked',end:'mash',vent:[266,449],
   lines:['红薯：我还热着呢','薯皮先投降了','刚出炉就被你发现了']},
  {key:'honey',name:'蜜薯',sub:'流心的',base:'honey',torn:'baked',end:'lava',vent:[296,466],
   lines:['蜜蜂看了都眼红','这口蜜，藏不住了','黏手了吧']},
  {key:'violet',name:'紫薯',sub:'心是紫的',base:'violet',torn:'deep',end:'purple',vent:[282,455],
   lines:['紫薯：我可没脸红','连指尖都染紫了','紫到心里去了']}
];
const random=(a=0,b=1)=>a+Math.random()*(b-a);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b));
const smooth=x=>(x=clamp(x),x*x*(3-2*x));
const pick=a=>a[Math.floor(Math.random()*a.length)];
const clock=()=>performance.now();
function layer(w=W,h=H,read=false){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  return c.getContext('2d',{willReadFrequently:read});
}
const textures={},sounds={},last={};
async function texture(k){
  const img=new Image();
  img.src=(k==='paper'?'':'texture/')+k+'.webp';
  await img.decode();textures[k]=img;
}

// Initialize the audio device along with the textures. On some browsers
// constructing the context can otherwise stall the very first press.
const groups={crack:5,soft:4,finish:2,swap:1};
let audio,bus,decoder,buffered=[],lastSound=-Infinity;
function preload(){
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  try{decoder=new Offline(1,1,44100)}catch{return}
  for(let i=1;i<=5;i++)for(const [type,n] of Object.entries(groups)) {
    if(i>n)continue;
    const key=type+i;
    sounds[key]=fetch('sound/'+key+'.mp3').then(r=>r.arrayBuffer())
      .then(data=>new Promise((ok,fail)=>decoder.decodeAudioData(data,ok,fail))).catch(()=>null);
  }
}
function prepareAudio() {
  if(!audio){
    try{
      const AC=window.AudioContext||window.webkitAudioContext;
      audio=new AC({latencyHint:'interactive'});
      bus=audio.createDynamicsCompressor();
      bus.threshold.value=-9;bus.knee.value=7;bus.ratio.value=5;
      bus.attack.value=.003;bus.release.value=.11;bus.connect(audio.destination);
    }catch{audio=null}
  }
}
function unlock(e) {
  if(!audio)prepareAudio();
  if(!audio)return;
  if(e.type==='pointerdown'&&navigator.userActivation?.hasBeenActive===false)return;
  try{if(navigator.audioSession&&navigator.audioSession.type!=='playback')navigator.audioSession.type='playback'}catch{}
  if(audio.state!=='running')audio.resume().catch(()=>{});
  for(const sound of buffered.splice(0))play(...sound);
}
function play(key,volume,rate,pan){
  if(!audio){buffered=[[key,volume,rate,pan]];return}
  const t=clock();
  Promise.resolve(sounds[key]).then(buf=>{
    if(clock()-t>200)return;
    if(!buf){const el=new Audio('sound/'+key+'.mp3');el.volume=Math.min(volume,1);el.play().catch(()=>{});return}
    const node=audio.createBufferSource(),gain=audio.createGain();
    node.buffer=buf;node.playbackRate.value=rate;gain.gain.value=volume;
    node.connect(gain);
    if(pan&&audio.createStereoPanner){
      const p=audio.createStereoPanner();p.pan.value=pan;
      gain.connect(p);p.connect(bus);
    }else gain.connect(bus);
    node.start();
  });
}
function sound(type,forced=0,x=CX) {
  const t=clock(),gap=t-lastSound,impact=type==='crack'||type==='soft';
  if(impact&&gap<41)return;
  let i=forced||Math.floor(random(1,(type==='crack'?4:groups[type])+1));
  if(!forced && last[type]===i)i=i%(type==='crack'?4:groups[type])+1;
  last[type]=i;lastSound=t;
  play(type+i,impact&&gap<125?.68:1,impact?random(.974,1.032):1,(x-CX)*.00132);
}

let width,height,scale,sx,sy,paper;
const body=layer(),shadow=layer(),shade=layer(),temp=layer(W,H,true),honey=layer(W/2,H/2);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const result=body.createImageData(W,H),surface=new Uint32Array(result.data.buffer);
const strain=new Float32Array(W*H),relief=new Float32Array(W*H);
const flakes=[],flights=[],clouds=[],syrup=[],presses=[],crumbs=[];
let round,skin,open,mashed,crown,edges,steam,pending=false;
function resize(){
  const d=Math.min(2,devicePixelRatio||1);
  width=canvas.width=Math.round(innerWidth*d);height=canvas.height=Math.round(innerHeight*d);
  canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px';
  scale=Math.min(width/592,height/1175);
  sx=width*.5;sy=height*.477;
  if(textures.paper){
    paper=layer(width,height);
    const im=textures.paper,s=Math.max(width/im.width,height/im.height);
    paper.drawImage(im,(width-im.width*s)/2,(height-im.height*s)/2,im.width*s,im.height*s);
    paper.fillStyle='rgba(43,38,73,.20)';paper.fillRect(0,0,width,height);
    const vignette=paper.createLinearGradient(0,0,0,height);
    vignette.addColorStop(0,'#200b001a');vignette.addColorStop(.5,'#0000');vignette.addColorStop(1,'#210a0047');
    paper.fillStyle=vignette;paper.fillRect(0,0,width,height);
  }
  wake();
}
function read(key) {
  temp.clearRect(0,0,W,H);
  temp.drawImage(textures[key],0,0);
  return new Uint32Array(temp.getImageData(0,0,W,H).data.buffer);
}
function prepare(){
  // Low and high frequency relief are fixed in material coordinates.
  for(const [step,amp] of [[46,13],[19,8],[8,5],[3,3],[1,1.3]]){
    const n=Math.ceil(W/step)+1;
    const grid=Float32Array.from({length:n*(Math.ceil(H/step)+1)},()=>random(-amp,amp));
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const j=(y/step|0)*n+(x/step|0),u=x/step%1,v=y/step%1;
      relief[y*W+x]+=(1-v)*((1-u)*grid[j]+u*grid[j+1])+v*((1-u)*grid[j+n]+u*grid[j+n+1]);
    }
  }
  // The recording ends before the purple potato is fully mashed. Use the
  // striated end material in its purple palette, retaining the toasted flecks.
  const violet=layer();
  const pixels=read('mash');
  const dst=new Uint32Array(result.data.buffer);
  for(let i=0;i<pixels.length;i++){
    const c=pixels[i],v=(c&255)*.34+((c>>8)&255)*.51+((c>>16)&255)*.15;
    const q=Math.max(0,(v-60)*.006);
    const r=Math.min(255,16+144*q),g=Math.min(255,3+54*q*q),b=Math.min(255,14+130*q);
    dst[i]=(c&0xff000000)|(b<<16)|(g<<8)|r;
  }
  violet.putImageData(result,0,0);textures.purple=violet.canvas;
  steam=mistTexture();crown=read('top');
}
function reset(index,t) {
  const def=flavors[index];
  round={def,index,count:0,birth:t,phase:'play',end:0,swap:0};
  for(const list of [flakes,flights,clouds,syrup,presses,crumbs])list.length=0;
  strain.fill(0);skin=read(def.base);open=read(def.torn);mashed=read(def.end);surface.set(skin);
  if(index===1){
    const soft=read('syrup');
    for(let i=0;i<soft.length;i++)if(soft[i]>>>24>185)open[i]=soft[i];
  }
  edges=[];
  for(let y=0;y<H;y+=2) {
    let x=0,r=W-1;
    while(x<W&&skin[y*W+x]>>>24<180)x++;
    while(r>x&&skin[y*W+r]>>>24<180)r--;
    if(x<r)edges.push([x,r,y]);
  }
  body.putImageData(result,0,0);
  const [x,y]=def.vent;
  if(index===0){
    drip(x-35,y-19,t-1100,209,-18,9);
    drip(x-5,y,t-1210,342,-27,11);
    drip(x+23,y-2,t-970,238,-10,9);
  }else drip(x,y,t-60,index===1?259:104,12,10);
  clouds.push({x,y:y-44,t:t-260,dx:random(-18,18),duration:2020,size:140,opacity:.19});
  state.phase='play';state.count='0';state.kind=def.key;
  status.textContent=def.name;
}
function closest(x,y){
  let d=Infinity,px,py;
  for(const [a,b,v] of edges) {
    const u=clamp(x,a,b),r=(u-x)**2+(v-y)**2;
    if(r<d){px=u;py=v;d=r}
  }
  return [px,py];
}
function mix(a,b,k){
  const u=256-k;
  return 0xff000000|((((a&0xff00ff)*u+(b&0xff00ff)*k)>>>8)&0xff00ff)
         |((((a&0xff00)*u+(b&0xff00)*k)>>>8)&0xff00);
}
function damage(x,y,r,fatigue) {
  const l=Math.max(0,x-r-43|0),top=Math.max(0,y-r-53|0);
  const right=Math.min(W,Math.ceil(x+r+43)),bottom=Math.min(H,Math.ceil(y+r+53));
  const a=random(-.2,.2),s=Math.sin(a),c=Math.cos(a);
  // Slip the upper layer apart along its fibres. On subsequent contact the
  // raised ridges between wounds give way before new peel at the outside.
  for(let j=top;j<bottom;j++){
    const dy=j-y;
    for(let i=l;i<right;i++){
      const m=j*W+i,dx=i-x;
      const u=c*dx+s*dy,v=(c*dy-s*dx)*.94;
      const d=Math.sqrt(u*u+v*v)+relief[m]+.09*dx*dy/r;
      if(d>r+5)continue;
      const old=strain[m];
      const load=clamp(.5+(r-d)*.126);
      const force=strain[m]+=load*(.55+.58*smooth(1-d/r));
      const tip=round.index===0&&crown[m]>>>24>155&&force<=1.13;
      const tissue=tip?crown[m]:open[m]>>>24>150?open[m]:mashed[m];
      if(tissue>>>24<100)continue;
      const outer=skin[m]>>>24<100;
      const crease=clamp((force-.64+relief[m]*.012)/1.58);
      let color=tissue;
      if(mashed[m]>>>24>150 && force>1.14) {
        // The pressure gradient pushes hot strands out to either side.
        const packing=clamp((force-1.10)/4);
        const ix=clamp(i-Math.round(dx*packing*.26+Math.sin(j*.023+fatigue)*packing*9),1,W-1);
        const iy=clamp(j-Math.round(dy*packing*.13+Math.cos(i*.018+fatigue)*packing*8),1,H-1);
        const m2=iy*W+ix, filling=mashed[m2]>>>24>160?mashed[m2]:mashed[m];
        color=mix(tissue,filling,Math.round(256*smooth(crease)));
      }
      if(old<.5 && d>r-5 && !outer)color=mix(color,round.index===2?0xffe899c8:0xff83d3ff,106);
      if(!outer&&load<1&&old<.5)color=mix(surface[m],color,Math.round(load*256));
      surface[m]=color;
    }
  }
  body.putImageData(result,0,0,l,top,right-l,bottom-top);
}

// A wisp is a thin, displaced plume. Use the same noise at several scales
// so the steam has a detailed filament as well as a soft outer envelope.
function mistTexture(){
  const g=layer(172,224),im=g.createImageData(172,224);
  const noise=Float32Array.from({length:4096},()=>Math.random());
  function at(u,v){
    const i=(Math.floor(v)&63)*64+(Math.floor(u)&63),s=u-Math.floor(u),t=v-Math.floor(v);
    return (1-t)*((1-s)*noise[i]+s*noise[(i+1)&4095])+t*((1-s)*noise[(i+64)&4095]+s*noise[(i+65)&4095]);
  }
  for(let y=0;y<224;y++)for(let x=0;x<172;x++){
    const k=(y*172+x)*4, f=y/224;
    const dx=x-86+36*(at(x/78,y/58)-.5)+14*Math.sin(.056*y);
    const blur=at(x/19,y/22)*.6+at(x/9,y/7)*.2+at(x/41,y/36)*.5;
    const falloff=Math.sin(PI*f)*Math.exp(-Math.pow(dx/(6+35*(1-f)),2));
    im.data.set([255,245,228,clamp((blur-.28)*1.68)*falloff*255],k);
  }
  g.putImageData(im,0,0);return g.canvas;
}
function puff(x,y,t,big=false){
  const n=big?7:3;
  for(let i=0;i<n;i++)clouds.push({
    x:x+random(-58,58),y:y+random(-10,53),t:t+random(-90,80),dx:random(-72,56),
    duration:random(880,1720),size:random(112,big?305:220),opacity:random(.19,.43)
  });
  if(clouds.length>28)clouds.splice(0,clouds.length-28);
}
function drawClouds(g,t){
  for(const q of clouds){
    const f=clamp((t-q.t)/q.duration),size=q.size*(.43+f*.99);
    if(f===0||f===1)continue;
    g.save();g.globalAlpha=q.opacity*smooth(f*6)*(1-smooth((f-.24)/.76));
    g.translate(q.x+q.dx*f+Math.sin(f*6)*11,q.y-f*q.size*1.11);
    g.rotate(Math.sin(f*5+q.y)*.18);
    g.drawImage(steam,-size*.52,-size*1.14,size,size*1.35);
    g.restore();
  }
}
function drip(x,y,t,len,dx,w){
  const purple=round.index===2;
  syrup.push({x,y,t,len:Math.min(len,970-y),dx,w,delay:random(3000,5300),phase:random(0,PI),purple});
}
function liquid(g,q,t){
  const u=clamp((t-q.t)/q.delay),v=1-Math.pow(1-u,1.38);
  if(v<=0||q.len<8)return;
  const {x,y,w,dx,len,phase,purple}=q,h=v*len;
  const strand=new Path2D();strand.moveTo(x,y-6);
  let bx=x,by=y;
  const count=Math.ceil(h/5);
  for(let j=1;j<=count;j++){
    const d=h*j/count;
    bx=x+dx*(d/len)+Math.min(d/27,1)*(Math.sin(.044*d+phase)*7+Math.sin(.021*d+phase*3)*6+Math.sin(.087*d)*1.8);
    by=y+d;strand.lineTo(bx,by);
  }
  g.save();g.lineCap=g.lineJoin='round';
  function trail(offsetX,offsetY,r,col){
    g.save();g.translate(offsetX,offsetY);g.lineWidth=r*w;g.strokeStyle=col;g.stroke(strand);g.restore();
  }
  trail(6,6,1.96,'#2a0d0059');trail(2,2,1.46,purple?'#320825a5':'#67210090');
  trail(0,0,1.24,purple?'#6f084ebb':'#a339009f');
  trail(-1,0,.92,purple?'#c24d9399':'#e2790a95');
  trail(-2,-1,.34,purple?'#ffbbdd80':'#ffd67577');
  const bead=g.createRadialGradient(bx-w*.41,by-w*.5,.1,bx,by,w*1.24);
  bead.addColorStop(0,purple?'#fff1ed':'#fff4ae');
  bead.addColorStop(.28,purple?'#e895cf':'#ffbf38');
  bead.addColorStop(.7,purple?'#9a338b':'#c66709');
  bead.addColorStop(1,purple?'#4f06359e':'#812e00af');
  g.translate(bx,by);g.rotate(.41);
  g.scale(Math.min(1,h/15),Math.min(1,h/15));
  g.fillStyle=bead;
  // Gradient coordinates follow the path's transform.
  g.beginPath();g.ellipse(0,0,w*.86,w*1.26,0,0,TAU);
  g.save();g.translate(-bx,-by);g.fill();g.restore();
  g.restore();
}

// Each ridge is hinged at a point on the tear. Its inner edge is free to
// flip through the picture plane. Clip the piece from the actual skin.
function plate(x,y,angle,size,inner=false){
  const w=Math.ceil(size),h=Math.ceil(size*random(.49,.98)),g=layer(w,h);
  g.beginPath();g.moveTo(0,h*.87);
  for(let i=0;i<=8;i++){
    const u=i/8;
    g.lineTo(u*w,h*(random(.035,.33)+.42*Math.pow(2*u-1,2)));
  }
  g.lineTo(w,h*.8);g.lineTo(w*.53,h);g.lineTo(w*.12,h*.92);g.closePath();g.clip();
  const ox=clamp(x-w/2,156,338),oy=clamp(y-h/2,275,752);
  g.fillStyle='#4a271f';g.fillRect(0,0,w,h);
  g.drawImage(textures[inner?round.def.torn:round.def.base],ox,oy,w,h,0,0,w,h);
  const light=g.createLinearGradient(0,0,0,h);
  light.addColorStop(0,'#ffdc8088');light.addColorStop(.4,'#6a230219');light.addColorStop(1,'#140601a8');
  g.fillStyle=light;g.fillRect(0,0,w,h);
  g.strokeStyle=round.index===2?'#efbdd783':'#ffcf838a';g.lineWidth=w>28?2.3:.72;g.stroke();
  return {img:g.canvas,w,h,x,y,angle};
}
function peel(x,y,r,t,old){
  const n=old?5:13;
  for(let i=0;i<n;i++){
    const a=(i+random(.05,.9))*TAU/n,ux=Math.cos(a),uy=Math.sin(a);
    const d=r*random(.84,.99),px=x+ux*d,py=y+uy*d;
    if(px<38||px>=557||py<121||py>=1017)continue;
    const j=(py|0)*W+(px|0);
    if(strain[j]>.93||skin[j]>>>24<85)continue;
    const slab=plate(px,py,a,random(28,old?51:73));
    flakes.push({...slab,birth:t+13,angle:a+random(-.29,.29),arc:random(1.18,2.6),life:random(88,167)});
  }
}
function debris(x,y,t,soft,big=false) {
  const count=big?17:soft?4:8;
  for(let i=0;i<count;i++){
    const a=random(0,TAU),d=random(20,87),ux=Math.cos(a),uy=Math.sin(a);
    const v=random(88,big?700:530),dur=random(.25,.61);
    const tile=plate(x+ux*d,y+uy*d,a,random(4,i<2?29:14),soft||Math.random()<.32);
    flights.push({...tile,birth:t,dur,vx:ux*v,vy:uy*v+random(55,140),vz:dur*765,spin:random(-11,11)});
  }
}
function drawPeel(g,t){
  for(const p of flakes){
    const f=clamp((t-p.birth)/p.life);
    const angle=p.arc*(1-Math.pow(1-f,3))+.12*Math.sin(f*PI*2);
    const z=Math.sin(angle)*p.h*.49,projection=Math.cos(angle);
    g.save();g.translate(p.x,p.y);
    g.shadowColor='#190500c9';g.shadowOffsetX=z*.43;g.shadowOffsetY=z*.58;g.shadowBlur=1+z*.18;
    g.translate(0,-z*.29);
    g.rotate(p.angle-PI/2);g.scale(1,Math.abs(projection)<.06?.06:projection);
    g.drawImage(p.img,-p.w/2,-p.h);g.restore();
  }
}
function fly(g,t){
  for(let i=flights.length-1;i>=0;i--){
    const p=flights[i],u=clamp((t-p.birth)/1000,0,p.dur),z=u*(p.vz-765*u);
    const x=p.x+p.vx*u,y=p.y+p.vy*u+103*u*u;
    const angle=p.angle+p.spin*u;
    g.save();
    if(u>=p.dur){
      flights.splice(i,1);
      if((x>0&&x<W&&y>0&&y<H&&(surface[(y|0)*W+(x|0)]>>>24)>125) || p.w<12) {
        crumbs.push({x,y,angle,img:p.img,w:p.w,h:p.h});
      }
    }
    g.translate(x,y-z*.7);g.rotate(angle);g.scale(1,Math.cos(u*p.spin*1.8));
    g.shadowColor='#21080088';g.shadowOffsetX=z*.83+2;g.shadowOffsetY=z*.81+2;g.shadowBlur=z*.1;
    g.drawImage(p.img,-p.w/2,-p.h/2);g.restore();
  }
}
function scatter(g){
  for(const p of crumbs){
    g.save();g.translate(p.x,p.y);g.rotate(p.angle);
    g.drawImage(p.img,-p.w/2,-p.h/2,p.w,p.h*.79);g.restore();
  }
}


function clearNear(list,x,y,r){
  for(let i=list.length-1;i>=0;i--){
    if((list[i].x-x)**2+(list[i].y-y)**2<r*r)list.splice(i,1);
  }
}
// When a spot has already collapsed, compression travels along the fibres
// until it reaches a strip of skin still attached to the flesh.
function splitRidge(x,y,r,t,fatigue){
  if(fatigue<2.06)return;
  const reach=r*.88+Math.min(93,fatigue*6),step=TAU/20;
  let best=0,tip;
  for(let a=random(0,step);a<TAU;a+=step){
    const u=Math.cos(a),v=Math.sin(a);
    let score=(.5+Math.abs(.19*u+.98*v))*.6;
    const x1=Math.round(x+reach*u),y1=Math.round(y+reach*v);
    if(x1<80||x1>507||y1<161||y1>985)continue;
    for(let offset=-24;offset<=48;offset+=12){
      const j=Math.round(y1+v*offset)*W+Math.round(x1+u*offset);
      if(skin[j]>>>24>155)score+=clamp(.86-strain[j]);
    }
    if(score>best){best=score;tip=[x1,y1]}
  }
  if(best<1.2)return;
  const [i,j]=tip,size=random(64,89);
  clearNear(flakes,i,j,size);
  damage(i,j,size,fatigue);peel(i,j,size,t,true);
}
// Displace texels according to the local slope of a shallow pressure well.
// A crisp skin resists for the first few milliseconds, then gives way.
// Soft flesh yields immediately, pushing material out into the adjacent rim.
const SIDE=304,halfSide=SIDE/2;
const imprint=shade.createImageData(SIDE,SIDE),warped=new Uint32Array(imprint.data.buffer);
function imprintAt(g,t,p){
  const ms=t-p.t,soft=p.soft;
  if(ms>=221)return;
  const release=soft?smooth(ms/55):.17*smooth(ms/29)+.83*smooth((ms-21)/39);
  const push=(.08+.92*release)*(1-smooth((ms-65)/156));
  const reveal=soft?1:smooth((ms+3)/74);
  const x0=p.x-halfSide,y0=p.y-halfSide;
  const ir=1/Math.min(149,p.r*1.1);
  for(let j=0;j<SIDE;j++){
    const v=(j-halfSide)*ir,m=(j+y0)*W+x0;
    for(let i=0;i<SIDE;i++){
      const u=(i-halfSide)*ir,d=u*u+v*v;
      const n=m+i,k=j*SIDE+i;
      if(d>=1||surface[n]>>>24<110){warped[k]=surface[n];continue}
      const radial=(1-d)*(1-d)*push;
      const bulge=radial*(d-.32)*115;
      const du=Math.round(-u*bulge+radial*6),dv=Math.round(-v*bulge-radial*(soft?27:21));
      const from=n+dv*W+du;
      let c=surface[from]>>>24>110?surface[from]:surface[n];
      const old=k+dv*SIDE+du;
      if(reveal<1&&p.before[old]>>>24>110){
        const gap=clamp(reveal+.38-d*.63+relief[n]*.014);
        c=mix(p.before[old],c,Math.round(256*gap));
      }
      warped[k]=c;
    }
  }
  g.putImageData(imprint,x0,y0);
}
let lastPulse=-Infinity;
function tactile(t,final){
  if(!navigator.vibrate||reduceMotion.matches||t-lastPulse<105)return;
  lastPulse=t;
  try{navigator.vibrate(final?[14,30,22]:9)}catch{}
}
function strike(x,y,t) {
  [x,y]=closest(Math.round(x),Math.round(y));
  const fatigue=strain[y*W+x],soft=fatigue>.74;
  const r=120+Math.min(120,Math.sqrt(fatigue)*21+fatigue*3.5)+random(-5,6);
  const n=++round.count;
  state.count=n;
  clearNear(flakes,x,y,r+11);clearNear(crumbs,x,y,r*.89);clearNear(syrup,x,y,r*.9);
  let before;
  if(!soft){
    before=new Uint32Array(SIDE*SIDE);
    for(let j=0;j<SIDE;j++){
      const row=(y-halfSide+j)*W+x-halfSide;
      if(row>=0&&row+SIDE<=W*H)before.set(surface.subarray(row,row+SIDE),j*SIDE);
    }
  }
  presses.push({x,y,r,t,soft,before,crack:n%2?'cracks':'crackB'});
  if(!soft||n===N)tactile(t,n===N);
  if(n===N)sound('finish',0,x);
  else sound(soft?'soft':'crack',soft?0:n===8?5:n===1?1:0,x);
  damage(x,y,r,fatigue);
  splitRidge(x,y,r,t,fatigue);
  peel(x,y,r,t,soft);debris(x,y,t,soft);puff(x,y,t,n===8);
  if(n<N){
    if(y<843&&(round.index===1||n%3===1&&n>1||syrup.length<2)){
      const ox=clamp(x+random(-39,39),138,445),oy=y+random(18,68);
      const reach=Math.min(round.index===1?293:173,960-oy);
      drip(ox,oy,t+41,random(.66,1)*reach,random(-31,29),random(6,10));
      if(round.index===1)drip(ox-33,oy-16,t+115,reach*.71,-10,7);
      if(syrup.length>7)syrup.splice(0,syrup.length-7);
    }
  }else{
    round.phase=state.phase='finish';round.end=t;
    round.line=round.index?pick(round.def.lines):round.def.lines[0];
    debris(CX,CY,t+110,true,true);
    puff(x,y,t+141,true);puff(CX+54,CY+124,t+131,true);
    status.textContent='捏了'+N+'下，成泥了。点一下，换一个';
  }
}
function compression(g,t,p){
  const u=(t-p.t)/221;
  if(u>=1||u<0)return;
  imprintAt(g,t,p);
  const {x,y,r,soft}=p, sink=Math.sin(PI*Math.pow(u,.6))*(1-u*.5);
  g.save();g.translate(x,y);
  g.globalCompositeOperation='source-atop';
  if(!soft&&round.index!==2&&u<.48){
    g.globalAlpha=.81*(1-smooth(u/.48));
    const half=p.crack==='cracks';
    g.rotate(.076*Math.cos(y));
    g.drawImage(textures[p.crack],half?107:99,half?131:632,259,218,-129,-108,258,221);
  }
  // The thumb drives the centre down, displacing the illuminated near rim.
  const depth=g.createRadialGradient(-10,-15,r*.21,0,0,r);
  depth.addColorStop(0,'#260500c7');depth.addColorStop(.62,'#49100085');
  depth.addColorStop(.84,round.index===2?'#ffcbeb55':'#ffd78352');depth.addColorStop(1,'#ffd78700');
  g.globalAlpha=sink*.76;g.fillStyle=depth;g.fillRect(-r,-r,2*r,2*r);
  g.restore();
}
function renderRoot(t,amount){
  const g=shade;
  g.clearRect(0,0,W,H);
  if(amount<1){
    g.globalAlpha=1-amount;g.drawImage(body.canvas,0,0);g.globalAlpha=1;
    for(const p of presses)compression(g,t,p);
    drawPeel(g,t);
  }
  if(amount>0){
    g.globalAlpha=amount;g.drawImage(textures[round.def.end],0,0);g.globalAlpha=1;
  }
  shadow.clearRect(0,0,W,H);shadow.drawImage(g.canvas,0,0);
  shadow.globalCompositeOperation='source-in';
  shadow.fillStyle='#240e07';shadow.fillRect(0,0,W,H);
  shadow.globalCompositeOperation='source-over';
}
function paintRoot(g,t,amount){
  renderRoot(t,amount);
  const off=1-amount*.46;
  g.save();
  g.globalAlpha=.52;g.drawImage(shadow.canvas,97*off,73*off);
  g.globalAlpha=.58;g.shadowColor='#240b00f0';g.shadowBlur=scale*22;
  g.drawImage(shadow.canvas,11,17);
  g.restore();
  g.drawImage(shade.canvas,0,0);
  honey.clearRect(0,0,W,H);honey.save();honey.scale(.5,.5);
  for(const q of syrup)liquid(honey,q,t);
  honey.restore();
  g.save();g.globalAlpha=1-amount*.68;
  g.drawImage(honey.canvas,0,0,W,H);
  g.restore();scatter(g);fly(g,t);drawClouds(g,t);
}
function type(g,txt,x,y,size,color='#fff3d8',tilt=0){
  g.save();g.translate(x,y);g.rotate(tilt);
  g.font='900 '+size+'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
  g.textAlign='center';g.textBaseline='middle';g.lineJoin=g.lineCap='round';
  g.strokeStyle='#281208';g.lineWidth=size*.245;g.strokeText(txt,0,1.4);
  g.fillStyle=g.strokeStyle=color;g.lineWidth=size*.03;g.strokeText(txt,0,0);g.fillText(txt,0,0);
  g.restore();
}
function caption(g,t){
  const end=round.phase==='finish',def=round.def;
  if(end?t-round.end<880:round.count!==0)return;
  const age=t-(end?round.end+880:round.birth);
  const z=age<235?1-.15*Math.exp(-age*.014)*Math.cos(age*.025):1;
  g.save();g.translate(CX,285);g.scale(z,z);
  if(end){
    type(g,'捏了',-181,3,47,'#fff4df',-.046);
    type(g,String(N),-79,-9,85,'#ffeed2',.086);
    type(g,'下，成泥了',108,1,47,'#fff3db',-.024);
    type(g,round.line,0,71,35,'#ffce74',-.02);
    type(g,'点一下，换一个',0,124,26);
  }else{
    type(g,def.name,0,0,57,'#fff4dd',-.026);
    if(def.sub)type(g,'（'+def.sub+'）',0,61,30,'#ffebba',.018);
  }
  g.restore();
}
function wake(){
  if(!pending&&round){pending=true;requestAnimationFrame(draw)}
}
function draw(){
  pending=false;
  const t=clock(),g=screen;
  const elapsed=t-round.swap;
  if(round.phase==='swap'&&elapsed>=840)reset((round.index+1)%flavors.length,t);
  for(const list of [presses,clouds]){
    for(let i=list.length-1;i>=0;i--){
      const p=list[i];
      if(p.before&&t-p.t>80)p.before=null;
      if(t-p.t>(p.duration||430))list.splice(i,1);
    }
  }
  let zoom=0,shake=0;
  for(const p of presses){
    const dt=t-p.t;
    const strength=reduceMotion.matches?0:p.soft?.43:1;
    zoom+=strength*(.011*(1-smooth(dt/147))-.0037*Math.exp(-(((dt-264)/89)**2)));
    shake+=strength*Math.sin(1+dt*.062)*1.9*(1-smooth(dt/126));
  }
  const size=scale*(1+clamp(zoom,-.009,.031));
  g.drawImage(paper.canvas,0,0);
  g.save();g.translate(sx+shake*scale,sy+shake*.58*scale);
  g.scale(size,size);g.translate(-CX,-CY);
  const done=round.phase!=='play',swapping=round.phase==='swap';
  let finish=done?smooth((t-round.end-94)/107):0;
  if(swapping){
    const drop=(height*.5/size+550);
    if(elapsed<343){
      const f=elapsed/343;g.translate(43*f,drop*f*f);paintRoot(g,t,1);
    }
    if(elapsed>=264){
      const f=clamp((elapsed-264)/471),after=clamp((elapsed-735)/105);
      const next=textures[flavors[(round.index+1)%flavors.length].base];
      g.translate(0,drop*(f*f-1)-Math.sin(PI*after)*14);
      g.globalAlpha=.45*f;g.drawImage(next,98,73);g.globalAlpha=1;g.drawImage(next,0,0);
    }
  }else{
    paintRoot(g,t,finish);caption(g,t);
  }
  g.restore();
  if(swapping||t-round.birth<260||presses.length||flights.length||clouds.length||
     syrup.some(q=>t<q.t+q.delay)||(done&&t-round.end<1190))wake();
}
function press(x,y,e){
  if(!round)return;
  unlock(e);
  const t=clock();
  if(round.phase==='finish'){
    if(t-round.end<880)return;
    round.phase=state.phase='swap';round.swap=t;sound('swap');
  }else if(round.phase==='play'){
    strike(CX+(x/innerWidth*width-sx)/scale,CY+(y/innerHeight*height-sy)/scale,t);
  }
  wake();
}
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  e.preventDefault();press(e.clientX,e.clientY,e);
});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('pointerup',unlock);
window.addEventListener('touchend',unlock,{passive:true});
window.addEventListener('keydown',e=>{
  if((e.code==='Space'||e.code==='Enter')&&!e.repeat){
    e.preventDefault();press(innerWidth/2,innerHeight/2,e);
  }
});
window.addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
async function init(){
  const wait=document.querySelector('#wait');
  try{
    const images=['paper','roast','baked','cracks','crackB','top','mash','honey','lava','violet','deep','syrup'];
    const loaded=Promise.all(images.map(texture));
    preload();prepareAudio();await loaded;
    resize();prepare();reset(0,clock());draw();
    wait.remove();state.ready='1';
  }catch(err){
    console.error(err);wait.textContent='加载失败，点这里重试';
    wait.onclick=()=>location.reload();
  }
}
init();
})();

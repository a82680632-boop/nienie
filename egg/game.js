import {W,H,CX,CY,layer,clamp,smooth,photo,load,materials,closest,pick} from './materials.js?v=8';
import {resetField,probe,fracture,deform} from './fracture.js?v=11';
import {Matter} from './motion.js?v=10';
import {WebHaptics} from './haptics/index.mjs';

const canvas=document.querySelector('#stage'),g=canvas.getContext('2d',{alpha:false});
const state=document.body.dataset,live=document.querySelector('#live');
const query=new URLSearchParams(location.search);
const toy=query.get('toy');
const order=toy==='ice'?['ice','egg','egg2']:toy==='egg2'?['egg2','egg']:['egg','egg2'];
const quiet=query.has('still')||matchMedia('(prefers-reduced-motion: reduce)').matches;
const settings=Object.freeze({
  reduceMotion:quiet,shakeScale:quiet?0:clamp(Number(query.get('shake')??1)),flashes:false,hitStop:false,
  haptics:!quiet&&!query.has('noVibration'),audio:!query.has('mute'),
  fragments:!quiet&&!query.has('noChips'),maxFragments:86,syrup:!query.has('noDrip'),
  breakMs:25,sinkMs:41,creamPressMs:68,creamLiftMs:50,
  captionMs:880,swapMs:810,landingMs:695,
  minPulseGap:108,shakeMs:140,flattenMs:330
});
const haptics=new WebHaptics(),sound=window.EggSound;
const matter=new Matter(settings),hits=[];
const surface=layer(),shadow=layer();
let bg,table,sx,sy,scale,round,queued=false,position=0,previousPulse=-Infinity;
const now=()=>performance.now();
const nextKind=()=>order[(position+1)%order.length];
function resize(){
  const d=Math.min(devicePixelRatio||1,2);
  const w=canvas.width=Math.round(innerWidth*d),h=canvas.height=Math.round(innerHeight*d);
  sx=w*.5;sy=h*.494;scale=Math.min(w/603,h/1164);
  if(!bg)return;
  table=layer(w,h);
  const s=Math.max(w/bg.width,h/bg.height);
  table.drawImage(bg,(w-s*bg.width)/2,(h-s*bg.height)/2,s*bg.width,s*bg.height);
  const light=table.createLinearGradient(0,h*.12,w*.63,h);
  light.addColorStop(0,'#ffe9bb38');light.addColorStop(.55,'#88513113');light.addColorStop(1,'#44230f42');
  table.fillStyle=light;table.fillRect(0,0,w,h);
  wake();
}
function setup(mat,t){
  const opts=Object.freeze({...settings,breakMs:mat.ice?16:25});
  resetField(mat);
  round={mat,opts,born:t,count:0,target:pick([25,30]),phase:'play',start:0,finish:0,landed:false,prepared:null};
  Object.assign(state,{kind:mat.kind,count:0,target:round.target,phase:'play'});
  hits.length=0;matter.clear();live.textContent=mat.name;
  // Fetch the replacement after the first frame. No image decoding on a hit.
  const r=round;
  load(nextKind()).then(images=>{if(round===r)r.prepared=images}).catch(()=>{});
}
function play(kind,pan,force){
  if(settings.audio)sound.hit(kind,pan,force,round.mat.ice);
}
function buzz(final,t){
  if(!settings.haptics||(!final&&t-previousPulse<settings.minPulseGap))return;
  previousPulse=t;
  const pattern=final?[17,29,19]:round.mat.ice?9:14;
  haptics.trigger(pattern,{intensity:.88}).catch(()=>{});
}
function press(px,py,id,e){
  if(!round||round.phase==='swap')return;
  const t=now();
  if(settings.audio)sound.unlock(e);
  if(round.phase==='finish'){
    if(t-round.finish>=settings.captionMs)swap(t);
    return;
  }
  const {mat}=round;
  const tx=CX+(px*canvas.width/innerWidth-sx)/scale/round.scaleX;
  const ty=CY+(py*canvas.height/innerHeight-sy)/scale/round.scaleY;
  const [x,y]=closest(mat,tx,ty);
  const h={x,y,id,time:t,up:Infinity,...probe(mat,x,y)};
  if(mat.rim.contact(tx,ty)){
    h.tip={x:Math.round(tx),y:Math.round(ty)};
    h.stiff=false;h.kind='white';
  }
  const n=++round.count,final=n===round.target;
  state.count=n;
  const power=final?1:h.stiff?.94:Math.min(.96,.52+h.load*.046);
  play(final?'finish':h.kind,clamp(((h.tip||h).x-CX)/221,-1,1),power);
  if(h.stiff||final)buzz(final,t);
  fracture(mat,h,n/round.target);
  if(!h.stiff&&!final&&h.tiles.length>3&&n>1&&t-previousPulse>220)buzz(false,t);
  matter.impact(mat,h,final);
  for(const m of hits)if(m.id===id&&m.up===Infinity)m.up=t;
  hits.push(h);
  if(final){
    round.phase=state.phase='finish';round.finish=t;h.up=t+45;
    for(const m of hits)if(!Number.isFinite(m.up))m.up=t;
    live.textContent='捏了'+n+'下，'+mat.ending+'。点一下，换一个';
  }
  wake();
}
function release(id){
  for(const p of hits)if((id===undefined||p.id===id)&&p.up===Infinity)p.up=now();
  wake();
}
async function swap(t){
  const r=round;
  r.phase=state.phase='swap';r.start=t;
  play('swap',0,.68);
  try{
    const k=nextKind(),source=r.prepared||await load(k);
    r.incoming=materials(k,source);
    r.start=now();
    r.preview=layer();r.preview.putImageData(new ImageData(new Uint8ClampedArray(r.incoming.tex[0].buffer),W,H),0,0);
  }catch{
    r.phase=state.phase='finish';r.failed=true;
  }
  wake();
}
function wake(){
  if(!queued&&round){queued=true;requestAnimationFrame(draw)}
}
function type(txt,x,y,size,color='#fff6e1',tilt=0){
  g.save();g.translate(x,y);g.rotate(tilt);
  g.font='900 '+size+'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  g.lineWidth=size*.245;g.strokeStyle='#321709';g.strokeText(txt,0,1);
  g.lineWidth=size*.035;g.strokeStyle=g.fillStyle=color;g.strokeText(txt,0,0);g.fillText(txt,0,0);
  g.restore();
}
function labels(t){
  const {count,mat,phase,finish,born}=round,done=phase==='finish';
  if(phase==='swap'||!done&&count)return;
  const dt=done?t-finish-settings.captionMs:t-born;
  if(dt<0)return;
  const z=quiet?1:1-.23*Math.exp(-dt/86)*Math.cos(dt*.028);
  g.save();g.translate(CX,mat.ice?118:162);g.scale(z,z);
  if(done){
    type('捏了',-177,0,47,'#fff7e2',-.04);
    type(String(count),-78,-11,84,'#fff5dd',.076);
    type('下，'+mat.ending,101,1,47,'#fff7df',-.015);
    type(mat.line,0,71,34,'#ffce72',-.024);
    type(round.failed?'没加载好，点一下重试':'点一下，换一个',0,126,26);
  }else type(mat.name,0,0,59,'#fff5df',-.038);
  g.restore();
}
function cast(img,offset,raised,lowered=false){
  shadow.clearRect(0,0,W,H);
  shadow.drawImage(img,0,0);
  shadow.globalCompositeOperation='source-in';
  shadow.fillStyle='#270e03';shadow.fillRect(0,0,W,H);
  shadow.globalCompositeOperation='source-over';
  g.save();
  if(raised){
    // The pile touches the paper. Only the higher parts of the bar can
    // still cast a long shadow across the table.
    g.globalAlpha=.4;g.shadowColor='#2b0e03dd';g.shadowBlur=10*scale;
    g.drawImage(shadow.canvas,4,5);g.shadowBlur=0;g.shadowColor='transparent';
    shadow.globalCompositeOperation='destination-in';
    shadow.drawImage(raised,0,0);
    shadow.globalCompositeOperation='source-over';
  }
  if(lowered){
    g.shadowColor='#381a09b3';g.shadowBlur=12*scale;
  }
  g.globalAlpha=lowered?.23:.41;g.drawImage(shadow.canvas,offset*.89,offset*.79);
  if(!raised){
    g.globalAlpha=.48;g.shadowColor='#2b0e03dd';g.shadowBlur=13*scale;
    g.drawImage(shadow.canvas,6,8);
  }
  g.restore();
}
function root(t,amount){
  const {mat,opts}=round;
  surface.clearRect(0,0,W,H);
  if(amount<1){
    surface.drawImage(mat.base.canvas,0,0);
    for(const h of hits)deform(mat,surface,h,t,opts);
    if(round.count){
      if(mat.ice)surface.clearRect(0,817,W,H-817);
      mat.rim.paint(surface,t,quiet,round.count/round.target,hits);
      if(amount>0){
        surface.save();surface.globalCompositeOperation='destination-out';
        surface.globalAlpha=amount;surface.fillRect(0,0,W,H);surface.restore();
      }
    }
  }
  if(amount>0){
    surface.save();
    surface.globalAlpha=amount;
    if(amount<1)surface.globalCompositeOperation='lighter';
    surface.drawImage(mat.final.canvas,0,0);
    surface.restore();
  }
  const p=round.count/round.target;
  const settling=smooth((p-.33)/.72)*(mat.ice?.045:.12);
  const collapse=Math.max(amount,smooth((p-.73)/.32)*.87);
  const zoomOut=collapse*(mat.ice?.016:.156);
  const ax=round.scaleX=1-zoomOut,ay=round.scaleY=1-zoomOut*.78;
  g.save();g.translate(CX,CY);g.scale(ax,ay);g.translate(-CX,-CY);
  const raised=round.count&&amount<1?mat.base.canvas:null;
  // Crushed albumen lies on the paper. The remaining dome loses height
  // with each impact and never rises again on release.
  const lowered=raised&&!mat.ice;
  const load=lowered?round.count-1+(quiet?1:smooth((t-mat.rim.stamp)/124)):0;
  const height=mat.ice?41:83/(1+.64*load);
  cast(surface.canvas,Math.max(mat.ice?0:5.6,height*Math.max(.068,1-collapse*.83-settling*1.56)),raised,lowered);
  g.drawImage(surface.canvas,0,0);
  const alive=matter.paint(g,t,amount);
  g.restore();return alive;
}
function draw(){
  queued=false;
  const t=now();
  if(round.phase==='swap'&&round.incoming&&t-round.start>=settings.swapMs){
    position=(position+1)%order.length;setup(round.incoming,t);
  }
  let shake=0,busy=false;
  for(let i=hits.length-1;i>=0;i--){
    const p=hits[i],age=t-p.time;
    if(t-p.up>settings.creamLiftMs&&age>settings.shakeMs){hits.splice(i,1);continue}
    if(age>115)p.before=null;
    if(age<285||Number.isFinite(p.up))busy=true;
    if(p.stiff&&age<settings.shakeMs){
      const f=age/settings.shakeMs;
      shake+=Math.sin(f*9)*Math.pow(1-f,2)*settings.shakeScale;
    }
  }
  g.drawImage(table.canvas,0,0);
  const swapping=round.phase==='swap'&&round.incoming;
  const dt=t-round.start;
  const end=round.count===round.target?t-round.finish:-1;
  const amount=smooth((end-71)/(quiet?124:settings.flattenMs));
  const slide=canvas.height*.53/scale+560;
  g.save();g.translate(sx+clamp(shake,-1,1)*scale*3,sy+clamp(shake,-1,1)*scale*2);
  g.scale(scale,scale);g.translate(-CX,-CY);
  if(!swapping||dt<313){
    g.save();
    if(swapping){
      const f=clamp(dt/313);g.globalAlpha=quiet?1-f:1;
      if(!quiet)g.translate(-32*f,slide*f*f);
    }
    busy=root(t,amount)||busy;
    g.restore();
  }
  if(swapping&&dt>274){
    const f=clamp((dt-274)/(settings.landingMs-274)),after=clamp((dt-settings.landingMs)/115);
    if(f>=1&&!round.landed){play('land',0,.89);round.landed=true}
    g.save();
    if(quiet)g.globalAlpha=f;
    else g.translate(0,slide*(f*f-1)-Math.sin(Math.PI*after)*12);
    cast(round.preview.canvas,(round.incoming.ice?41:83)+(1-f)*133);
    g.drawImage(round.preview.canvas,0,0);g.restore();
  }
  labels(t);g.restore();
  if(busy||swapping||t-round.born<320||end>=0&&end<settings.captionMs+350)wake();
}
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  e.preventDefault();
  if(e.isTrusted)canvas.setPointerCapture?.(e.pointerId);
  press(e.clientX,e.clientY,e.pointerId,e);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])
  window.addEventListener(event,e=>release(e.pointerId));
window.addEventListener('blur',()=>release());
window.addEventListener('resize',resize);
window.addEventListener('keydown',e=>{
  if(!e.repeat&&(e.code==='Space'||e.code==='Enter')){
    e.preventDefault();press(innerWidth/2,innerHeight*.494,e.code,e);
  }
});
window.addEventListener('keyup',e=>release(e.code));
canvas.addEventListener('contextmenu',e=>e.preventDefault());
async function init(){
  const msg=document.querySelector('#message');
  try{
    const source=load(order[0]),paper=photo('../roast/paper.webp');
    if(settings.audio)sound.preload();
    bg=await paper;resize();
    const mat=materials(order[0],await source);
    setup(mat,now());draw();
    msg.remove();state.ready='1';
  }catch(e){
    console.error(e);msg.textContent='加载没成功，点这里重试';
    msg.onclick=()=>location.reload();
  }
}
init();

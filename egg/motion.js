import {W,H,CX,CY,clamp,random,pick,smooth,layer} from './materials.js?v=8';
const TAU=Math.PI*2;
const cast=new WeakMap();
function underside(img){
  if(cast.has(img))return cast.get(img);
  const g=layer(img.width,img.height);
  g.drawImage(img,0,0);g.globalCompositeOperation='source-in';
  g.fillStyle='#351602';g.fillRect(0,0,img.width,img.height);
  cast.set(img,g.canvas);
  return g.canvas;
}
export class Matter{
  constructor(options){
    this.options=options;this.motes=[];this.pool=[];this.drops=[];
  }
  clear(){
    this.pool.push(...this.motes);
    for(const m of this.pool)m.img=null;
    this.motes.length=this.drops.length=0;
  }
  launch(img,x,y,w,h,a,speed,t,tile=false){
    const arr=this.motes,slow=this.options.reduceMotion;
    const obj=arr.length>=this.options.maxFragments?arr.shift():this.pool.pop()||{};
    const vx=Math.cos(a)*speed,vy=Math.sin(a)*speed;
    const duration=random(.25,.54);
    const endX=x+vx*duration*.82,endY=y+vy*duration*.82;
    // A plate that falls clear of the food lands lower than one caught on
    // the lip. Both rotate about their tangent and rebound once on contact.
    const outside=((endX-CX)/215)**2+((endY-CY)/322)**2>1;
    arr.push(Object.assign(obj,{img,x,y,w,h,t,a,vx,vy,duration,
      z0:outside?random(58,94):0,lift:slow?4:random(29,tile?75:106),
      tilt:random(2.5,9.6),turn:random(-3.7,3.7),angle:tile?0:random(0,TAU),
      tile,rest:false,crumb:false,retain:outside||(!tile&&Math.random()<.31)||Math.random()<.26}));
  }
  crumble(mat,hit){
    const {x,y}=hit.tip||hit,{time,punch,angle}=hit;
    const crumbs=mat.ice?mat.crumbs:hit.kind==='yolk'?mat.filling:mat.white;
    for(let i=0;i<9;i++){
      const a=angle+TAU*(i+Math.random())/9,r=random(.25,.65)*punch;
      const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;
      const k=(py>>1)*(W>>1)+(px>>1);
      if(!mat.packed[k]&&!mat.rim.contact(px,py))continue;
      const w=random(5,i%3?13:20);
      this.launch(pick(crumbs),px,py,w,w*random(.64,.94),a,random(64,167),time+random(7,36));
      const p=this.motes[this.motes.length-1];
      // Dense flakes shear away and lodge at the lip instead of bouncing
      // through the air like dry fragments of shell.
      p.crumb=true;p.duration=random(.112,.198);p.z0=0;p.lift=random(3,10);
      p.tilt=.52;p.turn*=.18;p.retain=i%3===0;
    }
  }
  impact(mat,hit,final=false){
    const {x,y}=hit.tip||hit,{time,kind,stiff,angle,tiles}=hit;
    const opts=this.options;
    // A second press can dislodge loose shell that was caught in a crack.
    for(let i=this.motes.length-1;i>=0;i--){
      const p=this.motes[i];
      if(!p.rest||Math.hypot(p.px-x,p.py-y)>116)continue;
      this.motes.splice(i,1);p.img=null;this.pool.push(p);
    }
    for(let i=this.drops.length-1;i>=0;i--){
      const d=this.drops[i];
      if(Math.hypot(d.x-x,d.y-y)<82)this.drops.splice(i,1);
    }
    if(opts.fragments&&!opts.reduceMotion){
      for(const p of tiles){
        const a=Math.atan2(p.y-y,p.x-x)+random(-.51,.51);
        this.launch(p.img,p.x,p.y,p.w,p.h,a,random(315,815),time+opts.breakMs,true);
      }
      const soft=!stiff&&!final;
      if(soft)this.crumble(mat,hit);
      const n=soft?0:final?26:11;
      for(let i=0;i<n;i++){
        const a=angle+TAU*(i+Math.random())/n,d=random(10,final?190:80);
        const shards=stiff||final&&i%4===0;
        const src=shards?mat.shells:kind==='white'?mat.white:mat.filling;
        const img=pick(src),w=random(4,shards?25:13)*(final?1.32:1);
        this.launch(img,x+Math.cos(a)*d,y+Math.sin(a)*d,w,w*img.height/img.width,
          a,random(210,shards?990:675),time+(stiff?opts.breakMs:13)+random(0,21));
      }
    }
    hit.tiles.length=0;
    if(opts.syrup&&(final||!mat.ice&&kind==='yolk'&&hit.load>2.48)){
      const n=final?4:mat.ice?1:2;
      for(let i=0;i<n;i++){
        const a=angle+TAU*i/n;
        const px=final?CX+random(-180,180):x+Math.cos(a)*random(15,67);
        const py=final?CY+random(-151,148):y+Math.sin(a)*random(12,65);
        const target=mat.ice?random(34,111):random(21,83);
        this.drops.push({x:px,y:py,t:time+random(53,113),width:random(5,mat.ice?13:10),
          dx:random(-21,21),length:Math.min(mat.bottom+43-py,target),life:random(810,2100),
          ice:mat.ice,final,phase:random(0,TAU)});
      }
      while(this.drops.length>7)this.drops.shift();
    }
  }
  paint(g,t,finish){
    let moving=false;
    for(const d of this.drops){
      const f=this.options.reduceMotion?1:clamp((t-d.t)/d.life);
      if(f<1)moving=true;
      if(f>0)drip(g,d,f,d.final?finish:1-finish);
    }
    const arr=this.motes;
    for(let i=arr.length-1;i>=0;i--){
      const p=arr[i],ms=t-p.t;
      if(p.crumb&&finish>=1){arr.splice(i,1);p.img=null;this.pool.push(p);continue}
      if(ms<0){moving=true;continue}
      const f=ms/(1000*p.duration),u=clamp(f),b=clamp((f-1)/.31);
      const distance=p.duration*(u*(1-.18*u)+.095*b);
      const z=p.lift*(4*u*(1-u)+.42*b*(1-b))+p.z0*(1-u*u);
      const x=p.x+p.vx*distance,y=p.y+p.vy*distance+p.z0*.36*u*u;
      const angle=p.angle+p.turn*(u+.12*b);
      const retreat=1-smooth((f-1)/.34)*(p.retain?0:1);
      const scale=retreat*(p.tile?1-.49*smooth(u):p.crumb?1-finish:1);
      const w=p.w*scale,h=p.h*scale;
      if(f>=1.34){
        if(!p.retain||x<-60||x>W+60||y<0||y>H){
          arr.splice(i,1);p.img=null;this.pool.push(p);continue;
        }
        p.rest=true;p.px=x;p.py=y;
      }else moving=true;
      const tilt=Math.cos(p.tilt*u);
      g.save();
      g.translate(x+z*.58+2,y+z*.49+3);g.rotate(angle);
      g.globalAlpha=.34-.22*clamp(z/100);
      g.drawImage(underside(p.img),-w/2,-h*.36,w,h*.72);
      g.restore();
      g.save();
      g.translate(x,y-z*.5);g.rotate(angle);
      const edge=Math.max(.066,Math.abs(tilt))*(1-b)+b*.84;
      g.scale(1,edge);
      if(p.tile&&tilt<0)g.scale(1,-1);
      g.drawImage(p.img,-w/2,-h/2,w,h);
      if(tilt<0){
        g.globalAlpha=(1-b)*.48;
        g.drawImage(underside(p.img),-w/2,-h/2,w,h);
      }
      g.restore();
    }
    return moving;
  }
}
// A syrup thread tapers behind its meniscus. The head has two separate
// highlights, one from the paper and a narrow one from the key light.
function drip(g,d,f,opacity){
  if(opacity<.02||d.length<=0)return;
  const u=1-Math.pow(1-f,1.62),dy=d.length*u;
  const w=d.width*(.44+.56*smooth(f*4)),berry=d.ice;
  const path=new Path2D();path.moveTo(0,0);
  const point=f=>d.dx*f+5*Math.sin(f*6+d.phase)*Math.min(1,f*10);
  const x=point(u);
  for(let j=1;j<=14;j++)path.lineTo(point(j*u/14),j*dy/14);
  g.save();g.translate(d.x,d.y);g.globalAlpha=opacity*.76;g.lineCap=g.lineJoin='round';
  const stroke=(dx,dy,k,c)=>{
    g.save();g.translate(dx,dy);g.strokeStyle=c;g.lineWidth=w*k;g.stroke(path);g.restore();
  };
  stroke(2,3,1.1,'#61290c4f');
  stroke(0,0,1.05,berry?'#a700197e':'#d755007f');
  stroke(-1,0,.68,berry?'#d8002188':'#ff97079d');
  stroke(-w*.24,1,.14,'#fff5c99d');
  g.translate(x,dy);g.rotate(.2);
  const r=g.createRadialGradient(-w*.42,-w*.5,0,0,0,w*1.05);
  r.addColorStop(0,'#fffaed');r.addColorStop(.24,berry?'#ff6676':'#ffcf39');
  r.addColorStop(.7,berry?'#c1011aec':'#ff8b06e0');
  r.addColorStop(1,berry?'#80030cd6':'#b44502b0');
  g.fillStyle=r;g.beginPath();g.ellipse(0,0,w*.8,w*1.18,0,0,TAU);g.fill();g.restore();
}

// Coordinates stay in paper space so filling and detached plates can
// settle beyond the original shell and take further hits there.
import {W,H,CX,layer,clamp,smooth} from './materials.js?v=8';
const stride=W/2,size=stride*H/2;
const cell=(x,y)=>(y>>1)*stride+(x>>1);
const field=()=>new Float32Array(size);

// Signed distance to the original shell. Exclude the wooden handle.
function distances(mat){
  const d=field(),inside=new Uint8Array(size);
  for(let m=0;m<size;m++){
    const x=2*(m%stride),y=2*Math.floor(m/stride);
    inside[m]=(!mat.ice||y<811)&&mat.tex[0][y*W+x]>>>24>140;
    d[m]=160;
  }
  for(const step of [1,-1]){
    for(let y=step>0?1:H/2-2;y>0&&y<H/2-1;y+=step){
      for(let x=1;x<stride-1;x++){
        const m=y*stride+(step>0?x:stride-1-x),u=m-step*stride;
        d[m]=Math.min(d[m],inside[m]!==inside[m-step]?1:2+d[m-step],
          inside[m]!==inside[u]?1:2+d[u],2.83+d[u-step],2.83+d[u+step]);
      }
    }
  }
  for(let m=0;m<size;m++)if(inside[m])d[m]=-d[m];
  return d;
}
function color(c,b,v){
  const f=Math.round(256*v),a=256-f;
  return (((((c&0xff00ff)*a+(b&0xff00ff)*f)>>>8)&0xff00ff)|
    ((((c&0xff00)*a+(b&0xff00)*f)>>>8)&0xff00));
}
function shade(c,light,alpha){
  return (alpha<<24)|Math.min(255,(c&255)*light)|
    (Math.min(255,(c>>>8&255)*light)<<8)|(Math.min(255,(c>>>16&255)*light)<<16);
}
function advance(t,start){
  const u=clamp((t-start)/124);
  return 1-(1-u)**3;
}
// Restrict the early material to the dry folds of the strawberry layer.
// Keep a little distance from the syrup, nuts and melted chocolate.
function creamWeight(c){
  const r=c&255,g=c>>>8&255,b=c>>>16&255;
  return smooth((r-139)/76)*smooth((184-r+g)/98)*smooth((b-g+16)/19);
}
// Keep the relief of broken albumen but leave the orange underneath
// until pressure at this edge has actually displaced the yolk.
function eggCurd(mat,x,y){
  const white=mat.tex[2][Math.round(CX+(x-CX)*.47)+W*Math.round(552+(y-552)*.53)];
  const k=Math.round(CX+(x-CX)*.74)+W*Math.round(551+(y-551)*.59);
  const crumb=mat.tex[4][k],r=crumb&255,g=crumb>>>8&255,b=crumb>>>16&255;
  const lift=clamp((r-222)*.46+(g-168)*.14,-48,15);
  const v=Math.round(238+lift);
  const pale=v|((v-10)<<8)|((v-28)<<16);
  const broken=color(pale,crumb,smooth((b-100)/90));
  return color(white,broken,crumb>>>24>180?.82:0);
}

export class PressRim{
  constructor(mat){
    this.mat=mat;
    this.ice=mat.ice;
    this.dist=distances(mat);
    this.force=field();this.from=field();this.height=field();this.grain=field();
    this.dent=field();this.previous=field();this.wedges=[];
    this.stamp=-Infinity;this.drawn=1;
    this.layer=layer();
    this.image=new ImageData(W,H);
    this.pixels=new Uint32Array(this.image.data.buffer);
    this.texture=new Uint32Array(W*H);
    this.cells=[];
    const end=mat.ice?466:510;
    for(let j=36;j<end;j++)for(let i=31;i<329;i++){
      const m=j*stride+i,x=2*i,y=2*j;
      if(this.dist[m]<-105||this.dist[m]>133)continue;
      this.cells.push(m);
      // Fracture relief at several scales breaks the advancing edge into
      // uneven crumbs. Pale folds use the same cream as the final pile.
      this.grain[m]=!mat.ice?mat.structure.grain[m]:5*Math.sin(i*.103+j*.086)+4.7*Math.sin(j*.15-i*.054)+
        2.4*Math.sin(j*.337+i*.248)+1.75*Math.sin(j*.71-i*.413)+.52*mat.noise[m];
      for(let v=y;v<=y+1;v++)for(let u=x;u<=x+1;u++){
        const k=v*W+u;
        if(!mat.ice){this.texture[k]=eggCurd(mat,u,v);continue}
        const frozen=mat.frozen[171+Math.round(.63*(u-60))+W*(169+Math.round(.74*(v-72)))];
        const milk=mat.tex[2][Math.round(CX+(u-CX)*.41)+W*Math.round(516+(v-500)*.56)];
        const n=Math.round(CX+(u-CX)*.8)+W*Math.round(494+(v-494)*.67),pile=mat.tex[4];
        const clean=(creamWeight(pile[n-10])+creamWeight(pile[n+10])+
          creamWeight(pile[n-10*W])+creamWeight(pile[n+10*W]))*.25;
        const f=creamWeight(pile[n])*smooth((clean-.35)/.61);
        this.texture[k]=color(color(frozen,milk,.56),pile[n],f*.95);
      }
    }
    this.cells=Uint32Array.from(this.cells);
  }
  // Keep the physical contact on the new edge even when the chocolate
  // lattice ends several centimetres before it.
  contact(x,y){
    const m=cell(x,y);
    return x>=60&&x<W-60&&y>=70&&y<(this.ice?930:1020)&&this.dist[m]>0&&this.height[m]>0;
  }
  push(hit){
    const {force,dist,from,grain,dent,previous}=this;
    const fraction=advance(hit.time,this.stamp);
    this.stamp=hit.time;this.drawn=-1;
    const {x,y}=hit.tip||hit;
    const shear=Math.sin(hit.angle)*.17;
    const rx=this.ice?259:324,ry=this.ice?182:230;
    // A larger egg transmits the same press farther across its width.
    for(const m of this.cells){
      const dx=(m%stride)*2-x,dy=Math.floor(m/stride)*2-y;
      from[m]+=(force[m]-from[m])*fraction;
      previous[m]+=(dent[m]-previous[m])*fraction;
      const r=Math.sqrt((dx/rx)**2+((dy+dx*shear)/ry)**2);
      const drive=clamp(1.18-r+clamp(dist[m]/(this.ice?260:325),0,.32));
      if(!drive)continue;
      force[m]+=drive*drive*(hit.stiff?1.55:.86);
      if(!hit.stiff){
        const q=(dx*dx+dy*dy)/12400-grain[m]*.015;
        const compact=smooth(1-q);
        dent[m]+=compact*(.72-.53*clamp(dent[m]));
      }
    }
    for(const s of this.wedges){
      const dx=s.tile.x+s.x-x,dy=s.tile.y+s.y-y;
      const push=clamp(1-Math.hypot(dx,dy)/141);
      if(!push)continue;
      s.ax=s.x;s.ay=s.y;s.a=s.turn;s.start=hit.time;
      s.x+=push*(dx*.24+5*shear);s.y+=push*(dy*.22+3);
      s.turn+=shear*push*2;s.buried+=push*.43;
    }
    for(const p of this.mat.parts){
      if(p.stage===2)continue;
      const cx=(p.l+p.r)/2,cy=(p.t+p.b)/2,m=cell(cx,cy);
      const stress=force[m];
      if(stress<.042||Math.hypot((cx-x)/rx,(cy-y+(cx-x)*shear)/ry)>=1.18)continue;
      // Rigid flakes rotate independently rather than stretching the shell
      // across the exposed shoulder. Fatigue frees them on later presses.
      const stressGain=this.ice?.43:.71-.52*p.bond;
      p.load=Math.max(p.load,Math.min(1.4,.13+stress*stressGain+p.resist*.09));
      // Patches held by membrane only crack. A free lip can lift or
      // peel farther, with neighbouring fragments moving as a group.
      const support=this.ice?82:48+46*p.lift;
      const release=this.ice?.10:.08+.54*p.bond*p.bond;
      if(dist[m]<-support||stress<release)continue;
      const dx=cx-x,dy=cy-y,length=Math.max(38,Math.hypot(dx,dy));
      const old=p.slide;
      const mobility=this.ice?.64+.23*Math.cos(p.id):.28+.66*p.lift;
      const travel=clamp((stress-.06)*1.9)*mobility*clamp(1+dist[m]/115);
      const outward=travel*(51+grain[m]);
      const u=old?advance(hit.time,old.start):0;
      p.slide={tile:old?.tile,ax:old?old.ax+(old.x-old.ax)*u:0,ay:old?old.ay+(old.y-old.ay)*u:0,
        a:old?old.a+(old.turn-old.a)*u:0,
        x:dx/length*outward,y:dy/length*outward+travel*7,
        turn:(this.ice?Math.sin(p.id*13):p.hinge)*travel*.71,start:hit.time,lift:p.lift};
    }
  }
  // A few broad flakes are carried by the displaced ice. They settle
  // edge-first and can be pushed farther or buried by a later fingertip.
  catchPlate(p,tile,hit){
    if(!tile||p.count<(this.ice?270:134)||!p.slide||this.wedges.length>=12)return false;
    const {x,y}=hit.tip||hit;
    const dx=tile.x-x,dy=tile.y-y,length=Math.max(28,Math.hypot(dx,dy));
    const reach=this.ice?41+19*Math.sin(p.id*5):17+56*p.scatter;
    const sx=clamp(tile.x+reach*dx/length,100,W-100),sy=tile.y+reach*dy/length;
    if(this.height[cell(sx,sy)]<6||
      this.wedges.some(s=>Math.hypot(s.tile.x+s.x-sx,s.tile.y+s.y-sy)<
        (this.ice?116:21+.44*(tile.w+s.tile.w)+38*p.bond)))return false;
    const {ax,ay,a}=p.slide;
    this.wedges.push({tile,ax,ay,a,start:hit.time,x:sx-tile.x,y:sy-tile.y,
      turn:a+.86*(this.ice?Math.sin(p.id):p.hinge),lift:p.lift,buried:0});
    return true;
  }
  // Blend through the thickness of the torn edge. The bar outline only
  // locates the original wall; it cannot clip the filling after fracture.
  expose(m,col){
    if(this.force[m]<.018)return col;
    const feather=smooth((this.dist[m]+63+this.grain[m]*1.6)/53)*smooth(this.force[m]*6);
    return (col&0xffffff)|(Math.round((col>>>24)*(1-feather))<<24);
  }
  build(f){
    const {dist,from,force,grain,height,pixels,texture,dent,previous}=this;
    for(const m of this.cells){
      const work=from[m]+(force[m]-from[m])*f;
      if(work<=0){height[m]=-200;continue}
      const x=2*(m%stride),y=2*Math.floor(m/stride);
      const capacity=this.ice?98-32*smooth((Math.abs(y-494)-188)/147):
        78+28*smooth((Math.abs(y-571)-72)/183);
      const amount=1-1/(1+work*1.82);
      const outward=capacity*amount+grain[m]*1.66*smooth(amount*3.8);
      const sink=previous[m]+(dent[m]-previous[m])*f;
      height[m]=Math.min(outward-dist[m]-12*clamp(sink),Math.min(x,W-x)-70+grain[m]*.7);
    }
    for(const m of this.cells){
      if(!force[m])continue;
      const x=2*(m%stride),y=2*Math.floor(m/stride),k=y*W+x;
      const h=height[m],right=height[m+1],lower=height[m+stride];
      if(h<-20&&right<-10&&lower<-10){
        pixels[k]=pixels[k+1]=pixels[k+W]=pixels[k+W+1]=0;
        continue;
      }
      // A raised, freshly torn lip catches the key light and falls away
      // into a narrow contact shadow along its lower edge.
      const face=clamp((right+lower-2*h)*.056,-.35,.21);
      const sink=previous[m]+(dent[m]-previous[m])*f;
      const slope=dent[m+2]-dent[m-2]+dent[m+2*stride]-dent[m-2*stride];
      const old=previous[m+2]-previous[m-2]+previous[m+2*stride]-previous[m-2*stride];
      const light=1+(face-.13)*clamp(1-h/17)+grain[m]*.0034
        -clamp(sink)*.105-clamp((old+(slope-old)*f)*.48,-.14,.22);
      const source=k-W*Math.round(10*clamp(sink*.59));
      const src=texture[source]&&texture[source+W]?source:k;
      const a=clamp(.5+h*.52);
      const b=clamp(.5+(h+right)*.26),c=clamp(.5+(h+lower)*.26);
      const d=clamp(.5+(h+right+lower+height[m+stride+1])*.13);
      let p=texture[src],q=texture[src+1],r=texture[src+W],s=texture[src+W+1];
      if(!this.ice){
        const work=from[m]+(force[m]-from[m])*f;
        const oil=smooth((work+grain[m]*.12-2.47)/.97);
        if(oil>0){
          const bed=this.mat.tex[4];
          const i=Math.round(CX+(x-CX)*.78)+W*Math.round(551+(y-551)*.61);
          if(bed[i]>>>24>204){
            p=color(p,bed[i],oil);q=color(q,bed[i+1],oil);
            r=color(r,bed[i+W],oil);s=color(s,bed[i+W+1],oil);
          }
        }
      }
      pixels[k]=shade(p,light,a*255);
      pixels[k+1]=shade(q,light,b*255);
      pixels[k+W]=shade(r,light,c*255);
      pixels[k+W+1]=shade(s,light,d*255);
    }
    this.layer.putImageData(this.image,0,0);
    this.drawn=f;
  }
  paint(g,t,quiet,ratio,hits){
    const f=quiet?1:advance(t,this.stamp);
    if(f!==this.drawn)this.build(f);
    g.save();
    g.globalCompositeOperation='destination-over';
    if(!this.ice)g.globalAlpha=1-smooth((ratio-.79)/.21);
    g.drawImage(this.layer.canvas,0,0);
    if(this.ice)g.drawImage(this.mat.base.canvas,0,817,W,H-817,0,817,W,H-817);
    g.restore();
    if(!quiet)for(const hit of hits){
      if(!hit.tip)continue;
      const fade=1-smooth((t-Math.max(hit.time+62,hit.up))/50);
      if(fade<=0)continue;
      const {x,y}=hit.tip,r=hit.punch;
      g.save();g.globalCompositeOperation='source-atop';g.globalAlpha=fade;
      const shade=g.createRadialGradient(x-6,y-8,5,x,y,r);
      shade.addColorStop(0,'#4e131539');shade.addColorStop(1,'#4e131500');
      g.fillStyle=shade;g.fillRect(x-r,y-r,2*r,2*r);
      g.restore();
    }
    const plate=(s,scale=1)=>{
      if(scale<=0)return;
      const {img,x,y,w,h}=s.tile,u=quiet?1:advance(t,s.start);
      g.save();
      g.translate(x+s.ax+(s.x-s.ax)*u,y+s.ay+(s.y-s.ay)*u);
      g.rotate(s.a+(s.turn-s.a)*u);
      g.scale(scale,scale);
      const rise=this.ice?1:.21+.65*s.lift;
      g.shadowColor=this.ice?'#3b0b07bc':'#44240789';
      g.shadowBlur=5*rise;g.shadowOffsetX=3*rise;g.shadowOffsetY=5*rise;
      g.drawImage(img,-w/2,-h/2);
      g.restore();
    };
    for(const p of this.mat.parts)if(p.stage===1&&p.slide?.tile)plate(p.slide);
    for(const s of this.wedges)plate(s,(1-smooth((ratio-.82)/.18))*(1-smooth(s.buried)));
  }
}

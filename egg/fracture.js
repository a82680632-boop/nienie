import {W,H,CX,CY,layer,smooth,clamp,random} from './materials.js';
const MW=W>>1,MH=H>>1,TAU=2*Math.PI;
const cellAt=(x,y)=>(y>>1)*MW+(x>>1);
const maxDim=372,half=maxDim>>1;
const scratch=layer(maxDim,maxDim);
const view=scratch.createImageData(maxDim,maxDim),warped=new Uint32Array(view.data.buffer);
function mix(a,b,f){
  const v=Math.round(256*clamp(f)),u=256-v;
  return (a&0xff000000)|((((a&0xff00ff)*u+(b&0xff00ff)*v)>>>8)&0xff00ff)|
    ((((a&0xff00)*u+(b&0xff00)*v)>>>8)&0xff00);
}
function tint(c,v){
  return (c&0xff000000)|(Math.min(255,(c&255)*v)|0)|
    (Math.min(255,(c>>>8&255)*v)<<8)|(Math.min(255,(c>>>16&255)*v)<<16);
}
// Grow rigid plates up to fissures in the photographed cracked layer.
// The path cost prevents a smooth radial cut independent of grain direction.
function partition(mat){
  const grid=new Uint16Array(MW*MH),dist=new Float32Array(grid.length).fill(Infinity);
  const cost=new Float32Array(grid.length),noise=new Float32Array(grid.length);
  const pieces=[null],src=mat.tex[1];
  const tone=k=>src[k]>>>8&255;
  const top=(mat.top>>1)-2,bot=(mat.bottom>>1)+3;
  for(let j=top;j<bot;j++)for(let i=47;i<MW-47;i++){
    const k=j*MW+i,p=2*j*W+2*i;
    const gradient=Math.abs(tone(p-2)-tone(p+2))+Math.abs(tone(p-2*W)-tone(p+2*W));
    cost[k]=1+Math.min(54,Math.max(0,gradient-(mat.ice?32:6))*.95);
    noise[k]=3.7*Math.sin(.12*i+.08*j)+3*Math.sin(j*.16-i*.22)+random(-2,2);
  }
  const step=mat.ice?23:17;
  for(let y=top+1;y<bot;y+=step)for(let x=48;x<MW-47;x+=step){
    const i=Math.min(MW-48,x+Math.floor(random(0,step-2)));
    const j=Math.min(bot-1,y+Math.floor(random(0,step-2)));
    const k=j*MW+i;
    grid[k]=pieces.length;dist[k]=0;
    pieces.push({id:grid[k],load:0,stage:0,resist:random(.77,1.13),
      x:2*i,y:2*j,l:W,r:0,t:H,b:0,count:0});
  }
  function relax(k,o,d){
    const v=dist[o]+d*(cost[k]+cost[o]);
    if(v<dist[k]){dist[k]=v;grid[k]=grid[o]}
  }
  for(let pass=0;pass<5;pass++){
    const s=pass%2?-1:1;
    for(let j=s>0?top:bot-1;j<bot&&j>=top;j+=s)
      for(let i=s>0?47:MW-48;i<MW-47&&i>=47;i+=s){
        const k=j*MW+i,v=k-s*MW;
        relax(k,k-s,1);relax(k,v,1);relax(k,v+s,1.414);relax(k,v-s,1.414);
      }
  }
  for(let j=top;j<bot;j++)for(let i=48;i<MW-48;i++){
    const k=j*MW+i,x=i*2,y=j*2;
    if(mat.tex[0][y*W+x]>>>24<80||y>mat.bottom)continue;
    const p=pieces[grid[k]];
    p.l=Math.min(p.l,x);p.r=Math.max(p.r,x+1);p.t=Math.min(p.t,y);p.b=Math.max(p.b,y+1);p.count++;
  }
  return {grid,pieces,noise};
}
// Loose matter keeps its actual contour and surface markings while airborne.
function separate(mat,p){
  const w=p.r-p.l+1,h=p.b-p.t+1;
  if(w<6||h<6||p.count<43)return;
  const g=layer(w,h),data=g.createImageData(w,h),pix=new Uint32Array(data.data.buffer);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=p.l+i,y=p.t+j,m=cellAt(x,y);
    if(mat.grid[m]!==p.id)continue;
    let col=mat.tex[1][y*W+x];
    if(mat.grid[m-1]!==p.id||mat.grid[m-MW]!==p.id)col=tint(col,1.23);
    if(mat.grid[m+1]!==p.id||mat.grid[m+MW]!==p.id)col=tint(col,.58);
    pix[j*w+i]=col;
  }
  g.putImageData(data,0,0);
  return {img:g.canvas,x:p.l+w/2,y:p.t+h/2,w,h};
}
export function resetField(mat){
  if(!mat.grid)Object.assign(mat,partition(mat));
  mat.parts=mat.pieces.filter(p=>p&&p.count);
  for(const p of mat.parts)p.stage=p.load=0;
  mat.pressure=new Float32Array(MW*MH);
  mat.front=new Float32Array(MW*MH).fill(2);
  for(let j=65;j<MH-64;j++)for(let i=1;i<MW-1;i++){
    const x=2*i-CX,y=2*j-CY;
    const azimuth=Math.atan2(y,x);
    const r=Math.hypot(x/(mat.ice?214:247),y/324);
    const paths=.078*Math.sin(azimuth*7)+.044*Math.sin(azimuth*13)+.036*Math.cos(.086*x+.035*y);
    mat.front[j*MW+i]=.70+.245*r+paths+mat.noise[j*MW+i]*.004;
  }
  mat.image=new ImageData(W,H);
  mat.pix=new Uint32Array(mat.image.data.buffer);
  mat.pix.set(mat.tex[0]);
  mat.base=layer();mat.base.putImageData(mat.image,0,0);
  mat.final=layer();mat.final.putImageData(new ImageData(new Uint8ClampedArray(mat.tex[4].buffer),W,H),0,0);
}
function spread(mat,ratio){
  if(ratio<.71)return;
  const final=mat.tex[4],dst=mat.pix;
  for(let j=65;j<MH-64;j++)for(let i=2;i<MW-2;i++){
    const f=smooth((ratio-mat.front[j*MW+i])/.086);
    if(f<=0)continue;
    const p=j*2*W+i*2;
    for(let t=0;t<4;t++){
      const k=p+(t&1)+(t>1?W:0);
      const a=dst[k]>>>24,b=final[k]>>>24;
      if(!a&&!b)continue;
      const alpha=Math.round(a*(1-f)+f*b);
      const rgb=a<15?final[k]:b<15?dst[k]:mix(dst[k],final[k],f);
      dst[k]=(rgb&0xffffff)|(alpha<<24);
    }
  }
}
export function probe(mat,x,y){
  const k=cellAt(x,y),p=mat.pieces[mat.grid[k]],load=mat.pressure[k];
  return {kind:p.stage===0?'crack':p.stage===1?'break':load<(mat.ice?2.12:2.48)?'white':'yolk',
    load,plate:p,stiff:p.stage<2};
}
function keepPrevious(mat,x,y){
  const pixels=new Uint32Array(maxDim*maxDim);
  for(let j=0;j<maxDim;j++){
    const r=(y-half+j)*W+x-half;
    if(r>=0&&r+maxDim<=mat.pix.length)pixels.set(mat.pix.subarray(r,r+maxDim),j*maxDim);
  }
  return pixels;
}
export function fracture(mat,hit,ratio){
  const {x,y,load,plate,stiff}=hit;
  const {ice,tex,grid,pressure,noise,pix}=mat;
  const fatigue=Math.sqrt(Math.min(load,17));
  // The shell channels force farther along an existing break. Plastic matter
  // continues to shear after the surface near the finger is already bare.
  const radius=(ice?137:142)+fatigue*27+ratio*37;
  const a=random(0,TAU),c=Math.cos(a),s=Math.sin(a);
  hit.angle=a;hit.radius=Math.min(175,radius);hit.before=keepPrevious(mat,x,y);
  const globalLoad=1.42*smooth((ratio-.53)/.48);
  const releases=[];
  for(const p of mat.parts){
    const dx=p.x-x,dy=p.y-y,along=(dx*c+dy*s)*.93,across=(dy*c-dx*s)*1.08;
    const d=Math.hypot(along,across)/radius;
    const work=smooth(1-d*d);
    p.load+=work*(ice?1.31:1.13);
    if(p===plate)p.load=Math.max(p.load,1.2);
    const strength=(p.load+globalLoad)/p.resist;
    const stage=strength>1.012?2:strength>.048?1:0;
    if(stage>p.stage){
      if(stage===2&&d<1.07)releases.push(p);
      p.stage=stage;
    }
  }
  releases.sort((p,q)=>Math.hypot(p.x-x,p.y-y)-Math.hypot(q.x-x,q.y-y));
  hit.tiles=[];
  for(const p of releases.slice(0,stiff?11:5)){
    const tile=separate(mat,p);
    if(tile)hit.tiles.push(tile);
  }
  const wide=ratio>.53,reach=radius+85;
  const left=wide?105:Math.max(105,Math.floor(x-reach)),right=wide?615:Math.min(615,Math.ceil(x+reach));
  const top=wide?mat.top-7:Math.max(mat.top-7,Math.floor(y-reach));
  const bot=wide?mat.bottom:Math.min(mat.bottom,Math.ceil(y+reach));
  const stepX=new Float32Array(W),stepY=new Float32Array(H);
  for(let i=left;i<right;i++)stepX[i]=Math.cos(.028*i+load)*9-12*s;
  for(let j=top;j<=bot;j++)stepY[j]=Math.sin(.021*j+load)*13-11*c;
  for(let j=top;j<=bot;j++){
    const dy=j-y;
    for(let i=left;i<right;i++){
      const k=j*W+i,base=tex[0][k];
      if((base>>>24)<32)continue;
      const m=cellAt(i,j),p=mat.pieces[grid[m]];
      if(!p||p.stage===0)continue;
      if(p.stage===1){pix[k]=tex[1][k];continue}
      const dx=i-x,rough=noise[m],u=(dx*c+dy*s)*.92,v=(dy*c-dx*s)*1.09;
      const dsq=(u*u+v*v)/(radius*radius);
      const influence=smooth(1.08-dsq+.012*rough);
      if(!(i&1)&&!(j&1))pressure[m]+=1.09*influence;
      const f=pressure[m]+globalLoad*1.18;
      const exposed=smooth((f-(ice?1.55:1.98)+rough*.042)/.78);
      const seam=mat.pieces[grid[m-1]]?.stage<2 || mat.pieces[grid[m-MW]]?.stage<2;
      let col=tex[2][k];
      if(exposed>0){
        // Irreversible lateral flow, strongest in the soft core. Sample the
        // interior on a separate coordinate field so shell edges stay put.
        const plastic=smooth((f-2)/4);
        const sx=i+Math.round(plastic*(stepY[j]-dx*.05));
        const sy=j+Math.round(plastic*(stepX[i]-dy*.04));
        const offset=sy*W+sx;
        const center=tex[3][offset]>>>24>200?tex[3][offset]:tex[3][k];
        const folded=tex[4][offset]>>>24>190?tex[4][offset]:center;
        col=mix(col,mix(center,folded,.68*smooth((f-3.3)/5.1)),exposed);
      }
      const shadow=mat.pieces[grid[m-2*MW-2]]?.stage<2||mat.pieces[grid[m-4*MW-3]]?.stage<2;
      const edge=seam?.61:shadow?.80:mat.pieces[grid[m+1]]?.stage<2||mat.pieces[grid[m+MW]]?.stage<2?1.12:1;
      if(edge!==1)col=tint(col,edge);
      pix[k]=col;
    }
  }
  if(ratio>.71){
    spread(mat,ratio);mat.base.putImageData(mat.image,0,0);
  }else mat.base.putImageData(mat.image,0,0,left,top,right-left,bot-top+1);
}
// A loaded surface has two stages: a short elastic deflection, then a local
// loss of stiffness. A press never waits for the previous finger to lift.
export function deform(mat,g,hit,t,settings){
  const {x,y,stiff,before,radius}=hit,dt=t-hit.time;
  const snap=stiff?settings.breakMs:0;
  const release=smooth((dt-snap)/settings.sinkMs);
  const recovered=smooth((dt-Math.max(83,hit.up-hit.time))/settings.returnMs);
  const depth=(stiff?.11+.89*release:.24+.76*release)*(1-.38*smooth((dt-98)/176))*(1-recovered);
  if(depth<=.001)return;
  const cut=stiff?smooth((dt-snap+6)/54):smooth(dt/46);
  const gain=(stiff?1:1.22)*depth*(settings.reduceMotion?.52:1);
  const x0=x-half,y0=y-half,rr=1/radius;
  const {pix,tex}=mat;
  for(let j=0;j<maxDim;j++){
    const v=(j-half)*rr,o=(j+y0)*W+x0;
    for(let i=0;i<maxDim;i++){
      const k=j*maxDim+i,m=o+i,u=(i-half)*rr,d=u*u+v*v;
      if(d>=1||pix[m]>>>24<110){warped[k]=pix[m];continue}
      const rim=(1-d)*(1-d),z=radius*gain*rim;
      // Contraction at contact, outward material at the shoulder, asymmetric
      // projected depth and light from the upper left.
      const slide=z*(.65-2.1*d);
      const offset=Math.round(u*slide-z*.042)+W*Math.round(v*slide-z*.147);
      let n=m+offset;
      if(pix[n]>>>24<155)n=m;
      let col=pix[n];
      if(cut<1&&before){
        const idx=k+Math.round(u*slide-z*.042)+maxDim*Math.round(v*slide-z*.147);
        if(before[idx]>>>24>155){
          const old=stiff?mix(before[idx],tex[1][n],.81):before[idx];
          col=mix(old,col,cut+.20*d);
        }
      }
      const light=1+gain*(1-d)*(.5*(u+v)-.26*rim);
      warped[k]=tint(col,light);
    }
  }
  g.putImageData(view,x0,y0);
}

import {IceRim} from './rim.js?v=8';
import {W,H,CX,CY,layer,smooth,clamp,random} from './materials.js?v=8';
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
  if(mat.ice){
    mat.rim=new IceRim(mat);
    mat.packed=new Float32Array(MW*MH);
    mat.relief=new Float32Array(MW*MH);
    mat.pockets=new Float32Array(MW*MH);
    mat.fault=new Float32Array(MW*MH);
    mat.shavings=new Float32Array(MW*MH);
    for(let j=72;j<430;j++)for(let i=75;i<285;i++){
      const m=j*MW+i;
      const shelf=Math.sin(i*.094-j*.156)+Math.sin(i*.157+j*.092)*.54;
      mat.pockets[m]=shelf+.52*Math.sin(j*.33+i*.19)+mat.noise[m]*.061;
      mat.fault[m]=Math.sin(.053*i+.039*j)+.75*Math.sin(.032*i-.064*j)+.33*shelf;
    }
  }
  mat.front=new Float32Array(MW*MH).fill(2);
  for(let j=65;j<MH-64;j++)for(let i=1;i<MW-1;i++){
    const x=2*i-CX,y=2*j-CY;
    const azimuth=Math.atan2(y,x);
    const r=Math.hypot(x/(mat.ice?214:247),y/324);
    const paths=.078*Math.sin(azimuth*7)+.044*Math.sin(azimuth*13)+.036*Math.cos(.086*x+.035*y);
    mat.front[j*MW+i]=.70+.245*r+paths*(mat.ice?smooth(r*2.9):1)+mat.noise[j*MW+i]*.004;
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
    const f=smooth((ratio-mat.front[j*MW+i])/.086)*(mat.ice?smooth((817-2*j)/48):1);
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

// Pressing cold aerated cream collapses the pores under the fingertip. The
// resulting dent is stored in the material, not animated back on pointerup.
// Intact plates still use the larger original fracture radius.
function compact(mat,hit,s,c){
  const {x,y}=hit.tip||hit,{load,stiff}=hit;
  const {pressure,packed,relief,pieces,grid,noise,pockets,fault,shavings}=mat;
  const radius=hit.punch=Math.min(144,99+13*Math.sqrt(load));
  const l=Math.max(80,(x-radius*1.24)>>1),r=Math.min(281,(x+radius*1.24)>>1);
  const t=Math.max(78,(y-radius*1.24)>>1),b=Math.min(408,(y+radius*1.24)>>1);
  for(let j=t;j<=b;j++)for(let i=l;i<=r;i++){
    const m=j*MW+i;
    if(pieces[grid[m]]?.stage!==2)continue;
    const dx=i*2-x,dy=j*2-y;
    const a=(c*dx+s*dy)*1.06,v=(c*dy-s*dx)*.97;
    const q=(a*a+v*v)/(radius*radius)+.008*noise[m]+.058*pockets[m]+.088*fault[m];
    if(q>=1.15)continue;
    const force=smooth(1.07-q);
    const p=pressure[m]+=(stiff?.63:1)*force;
    // A strike on intact chocolate spends its energy breaking the plate.
    // Leave the freshly revealed ice exactly as it came out of the mould.
    if(stiff)continue;
    // As the floor hardens, fresh pressure shears off the raised shoulder
    // and compacts the material immediately outside the last imprint.
    const crush=.83*smooth((1.04-q)/.91);
    const floor=packed[m]+=crush*(1-packed[m]);
    const ridge=smooth((q-.41)/.46)*smooth((1.15-q)/.27);
    // The outside of the thumb pushes up loose curds. A later contact
    // crumbles those ridges and packs down the flakes that were left there.
    const loose=smooth((pockets[m]+noise[m]*.08+fault[m]*.39+.26)*1.02);
    shavings[m]=clamp(shavings[m]*(1-.74*crush)+loose*ridge*.93);
    const rough=1.35*pockets[m]+.29*noise[m];
    const travel=24*floor+11*Math.min(1,p*.12);
    relief[m]=travel+rough*floor-4*ridge*(1-floor)-6*shavings[m];
  }
}
function cream(mat,k,m,p){
  const {tex,packed,relief,pockets,noise,frozen}=mat;
  const crush=packed[m];
  if(crush===0)return tex[2][k];
  const rough=pockets[m],height=relief[m];
  // Normals and small changes in sampling depth are derived from the local
  // compaction field. An already crushed piece never slides on a remote tap.
  const dx=relief[m+2]-relief[m-2],dy=relief[m+2*MW]-relief[m-2*MW];
  const u=Math.round(dx*.41+rough*crush);
  const v=Math.round(-height*.27+dy*.43-p*.45);
  const n=k+u+W*v;
  const texture=frozen[n]>>>24>190?frozen[n]:frozen[k];
  const light=clamp(1-.0017*height-.017*(dx+dy)+.003*noise[m],.68,1.15);
  let dry=mix(tex[2][k],tint(texture,light),smooth((crush-.02)/.91));
  const shavings=mat.shavings[m];
  if(shavings>.03){
    const flake=frozen[(k%W)+W*(186+((k/W|0)%164))];
    dry=mix(dry,tint(flake,1.06),shavings*.9);
  }
  // Fruit lives in a few seams. The rest stays opaque and granular even
  // when the same spot is pressed repeatedly. No puddle until the finish.
  if(p<3.05)return dry;
  const fruit=tex[3][k],red=(fruit&255)-(fruit>>>8&255);
  const amount=smooth((p-4.32+rough*.76)/2.15);
  const seam=smooth((red-60)/82)*smooth((rough+.10+Math.min(1,p*.065))/.84);
  return mix(dry,fruit,seam*amount*.90);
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
  const {x,y}=hit.tip||hit,{load,plate,stiff}=hit;
  const {ice,tex,grid,pressure,noise,pix}=mat;
  const fatigue=Math.sqrt(Math.min(load,17));
  // The shell channels force farther along an existing break. Plastic matter
  // continues to shear after the surface near the finger is already bare.
  const radius=(ice?137:142)+fatigue*27+ratio*37;
  const a=random(0,TAU),c=Math.cos(a),s=Math.sin(a);
  hit.angle=a;hit.radius=Math.min(175,radius);
  if(!hit.tip)hit.before=keepPrevious(mat,x,y);
  if(ice)mat.rim.push(hit);
  const globalLoad=1.42*smooth((ratio-.53)/.48);
  const releases=[];
  for(const p of mat.parts){
    const dx=p.x-x,dy=p.y-y,along=(dx*c+dy*s)*.93,across=(dy*c-dx*s)*1.08;
    const d=Math.hypot(along,across)/radius;
    const work=smooth(1-d*d);
    p.load+=work*(ice?1.31:1.13);
    if(p===plate&&!hit.tip)p.load=Math.max(p.load,1.2);
    const strength=(p.load+globalLoad)/p.resist;
    const stage=strength>1.012?2:strength>.048?1:0;
    if(stage>p.stage){
      if(stage===2&&(d<1.07||p.slide))releases.push(p);
      p.stage=stage;
    }
    if(p.stage===1&&p.slide&&!p.slide.tile)p.slide.tile=separate(mat,p);
  }
  releases.sort((p,q)=>Math.hypot(p.x-x,p.y-y)-Math.hypot(q.x-x,q.y-y));
  hit.tiles=[];
  const limit=stiff?11:5;
  for(let i=0;i<releases.length;i++){
    const p=releases[i],full=i>=limit;
    if(full&&!p.slide)continue;
    const tile=p.slide?.tile||separate(mat,p);
    if(p.slide&&mat.rim.catchPlate(p,tile,hit))continue;
    if(full)continue;
    if(p.slide?.tile){tile.x+=p.slide.ax;tile.y+=p.slide.ay}
    if(tile)hit.tiles.push(tile);
  }
  if(ice)compact(mat,hit,s,c);
  const wide=ratio>.53,reach=ice?358:radius+85;
  const left=wide?105:Math.max(105,Math.floor(x-reach)),right=wide?615:Math.min(615,Math.ceil(x+reach));
  const top=wide?mat.top-7:Math.max(mat.top-7,Math.floor(y-reach));
  const bot=wide?mat.bottom:Math.min(mat.bottom,Math.ceil(y+reach));
  let stepX,stepY;
  if(!ice){
    stepX=new Float32Array(W);stepY=new Float32Array(H);
    for(let i=left;i<right;i++)stepX[i]=Math.cos(.028*i+load)*9-12*s;
    for(let j=top;j<=bot;j++)stepY[j]=Math.sin(.021*j+load)*13-11*c;
  }
  for(let j=top;j<=bot;j++){
    const dy=j-y;
    for(let i=left;i<right;i++){
      const k=j*W+i,base=tex[0][k];
      if((base>>>24)<32){
        if(ice&&base&&mat.rim.force[cellAt(i,j)]>.08)pix[k]=0;
        continue;
      }
      const m=cellAt(i,j),p=mat.pieces[grid[m]];
      if(!p||p.stage===0)continue;
      if(p.stage===1&&!p.slide){pix[k]=tex[1][k];continue}
      const seam=covered(mat,m-1)||covered(mat,m-MW);
      let col;
      if(ice){
        col=cream(mat,k,m,pressure[m]);
      }else{
        const dx=i-x,rough=noise[m],u=(dx*c+dy*s)*.92,v=(dy*c-dx*s)*1.09;
        const dsq=(u*u+v*v)/(radius*radius);
        const influence=smooth(1.08-dsq+.012*rough);
        if(!(i&1)&&!(j&1))pressure[m]+=1.09*influence;
        const f=pressure[m]+globalLoad*1.18;
        const exposed=smooth((f-1.98+rough*.042)/.78);
        col=tex[2][k];
        if(exposed>0){
          // The softer egg filling can still flow laterally.
          const plastic=smooth((f-2)/4);
          const sx=i+Math.round(plastic*(stepY[j]-dx*.05));
          const sy=j+Math.round(plastic*(stepX[i]-dy*.04));
          const offset=sy*W+sx;
          const center=tex[3][offset]>>>24>200?tex[3][offset]:tex[3][k];
          const folded=tex[4][offset]>>>24>190?tex[4][offset]:center;
          col=mix(col,mix(center,folded,.68*smooth((f-3.3)/5.1)),exposed);
        }
      }
      const shadow=covered(mat,m-2*MW-2)||covered(mat,m-4*MW-3);
      const edge=seam?.61:shadow?.80:covered(mat,m+1)||covered(mat,m+MW)?1.12:1;
      if(edge!==1)col=tint(col,edge);
      pix[k]=ice?mat.rim.expose(m,col):col;
    }
  }
  if(ratio>.71){
    spread(mat,ratio);mat.base.putImageData(mat.image,0,0);
  }else mat.base.putImageData(mat.image,0,0,left,top,right-left,bot-top+1);
}
function covered(mat,m){
  const p=mat.pieces[mat.grid[m]];
  return p?.stage<2&&!p.slide;
}
// A loaded surface has two stages: a short elastic deflection, then a local
// loss of stiffness. A press never waits for the previous finger to lift.
export function deform(mat,g,hit,t,settings){
  if(hit.tip)return; // The pressure mark is already in the displaced surface.
  const {x,y,stiff,before,radius}=hit,dt=t-hit.time;
  if(mat.ice&&!stiff){
    // A brief compression front runs through the exposed cream. Only
    // contact shading lifts when the finger goes up. The dent is permanent.
    const release=smooth((t-Math.max(hit.time+62,hit.up))/settings.creamLiftMs);
    if(release>=1||settings.reduceMotion)return;
    const u=clamp(dt/settings.creamPressMs);
    const push=(1-release)*(.055+.14*Math.sin(Math.PI*u));
    const x0=x-half,y0=y-half,inv=1/(hit.punch*hit.punch);
    for(let j=0;j<maxDim;j++){
      const dy=j-half,o=(j+y0)*W+x0;
      for(let i=0;i<maxDim;i++){
        const dx=i-half,d=(dx*dx+dy*dy)*inv;
        const k=j*maxDim+i,m=o+i,col=mat.pix[m];
        if(d>=1||col>>>24<120){warped[k]=col;continue}
        const q=cellAt(i+x0,j+y0);
        const blend=u<1?smooth((u-.44*d+mat.pockets[q]*.076)*2.3):1;
        // Project loose fragments downward until each sticks to the newly
        // compressed floor. No restoring spring on the way back up.
        const drop=Math.round((1-d)*blend*(6+2.5*mat.fault[q]));
        const first=before?.[k-maxDim*drop];
        const c=blend<1&&first>>>24>125?mix(first,col,blend):col;
        warped[k]=tint(c,1-push*(1-d));
      }
    }
    g.putImageData(view,x0,y0);
    return;
  }
  const snap=stiff?settings.breakMs:0;
  const release=smooth((dt-snap)/settings.sinkMs);
  const cut=stiff?smooth((dt-snap+6)/54):smooth(dt/46);
  // Chocolate falls into the break. Only the disappearing shell moves;
  // the crushed surface is already in its permanent position in mat.pix.
  if(mat.ice&&(cut>=1||!before))return;
  let depth=stiff?.11+.89*release:.24+.76*release;
  if(!mat.ice){
    const recovered=smooth((dt-Math.max(83,hit.up-hit.time))/settings.returnMs);
    depth=depth*(1-.38*smooth((dt-98)/176))*(1-recovered);
  }
  if(depth<=.001)return;
  const gain=(stiff?1:1.22)*depth*(settings.reduceMotion?.52:1);
  const x0=x-half,y0=y-half,rr=1/radius;
  const {pix,tex}=mat;
  for(let j=0;j<maxDim;j++){
    const v=(j-half)*rr,o=(j+y0)*W+x0;
    for(let i=0;i<maxDim;i++){
      const k=j*maxDim+i,m=o+i,u=(i-half)*rr,d=u*u+v*v;
      if(d>=1||pix[m]>>>24<110||(mat.ice&&before[k]===pix[m])){warped[k]=pix[m];continue}
      const pinned=mat.ice&&covered(mat,cellAt(x0+i,y0+j));
      const rim=(1-d)*(1-d),z=pinned?0:radius*gain*rim;
      // Contraction at contact, outward material at the shoulder, asymmetric
      // projected depth and light from the upper left.
      const slide=z*(.65-2.1*d);
      const offset=Math.round(u*slide-z*.042)+W*Math.round(v*slide-z*.147);
      let n=m+offset;
      if(pix[n]>>>24<155)n=m;
      const light=1+gain*(1-d)*(.5*(u+v)-.26*rim);
      let col=mat.ice?pix[m]:pix[n];
      if(cut<1&&before){
        const idx=k+Math.round(u*slide-z*.042)+maxDim*Math.round(v*slide-z*.147);
        if(before[idx]>>>24>155){
          const old=stiff?mix(before[idx],tex[1][n],.81):before[idx];
          col=mix(mat.ice&&!pinned?tint(old,light):old,col,cut+.20*d);
        }
      }
      warped[k]=mat.ice?col:tint(col,light);
    }
  }
  g.putImageData(view,x0,y0);
}

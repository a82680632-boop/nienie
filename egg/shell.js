// Each egg has its own weak seams, thicker runs of shell and torn albumen.
// Sample them once in material space so a second tap follows the first break.
import {W,H,random,clamp,smooth} from './materials.js?v=8';
const pitch=W/2,rows=H/2;

function variation(span){
  const width=Math.ceil(pitch/span)+4,height=Math.ceil(rows/span)+4;
  const values=Float32Array.from({length:width*height},()=>random(-1,1));
  const ox=random(0,2),oy=random(0,2);
  return (x,y)=>{
    x=x/span+ox;y=y/span+oy;
    const i=Math.floor(x),j=Math.floor(y),m=j*width+i;
    const tx=smooth(x-i),ty=smooth(y-j);
    return (values[m]*(1-tx)+values[m+1]*tx)*(1-ty)+
      (values[m+width]*(1-tx)+values[m+width+1]*tx)*ty;
  };
}

export function shellStructure(){
  const field=()=>new Float32Array(pitch*rows);
  const fault=field(),pockets=field(),grain=field(),noise=field();
  const wide=variation(47),lobe=variation(23),ridge=variation(11),chip=variation(4.5),fine=variation(1.8);
  for(let y=32;y<514;y++)for(let x=28;x<332;x++){
    const k=y*pitch+x,a=wide(x,y),b=lobe(x,y);
    const u=x+6*b,v=y+7*a;
    const c=ridge(u,v),d=chip(u,v),e=fine(x,y);
    fault[k]=1.32*a+.92*b+.42*c;
    pockets[k]=1.34*c+.88*d+.25*e;
    noise[k]=3.7*d+2.5*e+random(-1.6,1.6);
    // Broad smooth stretches alternate with shallow nicks and torn clumps.
    grain[k]=7.4*b+5.8*c+(1.8+2.2*b)*d+1.12*e;
  }
  return {fault,pockets,grain,noise,mask:new Uint8Array(pitch*rows),light:field()};
}

// Grow broad plates between dispersed nuclei, with small splinters in
// clusters near the weak seams. No fixed count per row or column.
export function seedShell(mat,grid,pieces){
  const {fault,pockets}=mat.structure;
  const intact=mat.tex[0];
  function seed(i,j){
    const m=j*pitch+i;
    if(grid[m]||intact[2*j*W+2*i]>>>24<190)return false;
    const id=pieces.length;
    grid[m]=id;
    const bond=clamp(.5+.27*fault[m]+.18*pockets[m]+random(-.21,.21));
    pieces.push({id,x:i*2,y:j*2,l:W,r:0,t:H,b:0,count:0,
      resist:.60+.58*bond+random(-.075,.075),bond,
      hinge:random(-1,1),lift:random(.1,1),scatter:random(.15,1)});
    return true;
  }
  const count=Math.floor(random(85,111));
  for(let n=0;n<900&&pieces.length<=count;n++){
    const i=Math.floor(random(70,291)),j=Math.floor(random(111,434));
    const clearance=random(7,17);
    if(!pieces.some(p=>p&&(p.x*.5-i)**2+(p.y*.5-j)**2<clearance*clearance))seed(i,j);
  }
  const plates=pieces.slice(1);
  for(const p of plates){
    if(Math.random()>.26-.19*p.bond)continue;
    const angle=random(0,2*Math.PI),n=Math.floor(random(2,7));
    for(let s=0;s<n;s++){
      const d=random(-22,22),a=angle+random(-.5,.5);
      seed(Math.round(p.x*.5+d*Math.cos(a)),Math.round(p.y*.5+d*Math.sin(a)));
    }
  }
}

// Reconstruct the coverage of one full-resolution pixel from the four
// nearest fracture cells. The same edge follows a shard when it detaches.
export function shardCoverage(grid,id,m,x,y){
  const a=(x&1)?1:-1,b=(y&1)?pitch:-pitch;
  return (9*(grid[m]===id)+3*((grid[m+a]===id)+(grid[m+b]===id))+
    (grid[m+a+b]===id))/16;
}

// Cast a soft contact shadow only from shell that is still attached.
// Lifted plates have their own projected shadow, at their actual position.
export function shellContact(mat){
  const {pieces,grid,structure}=mat;
  const {mask,light}=structure;
  for(let m=0;m<grid.length;m++){
    const p=pieces[grid[m]];
    mask[m]=p&&p.stage<2&&!p.slide?1:0;
  }
  for(let m=104*pitch;m<440*pitch;m++){
    if(mask[m])continue;
    light[m]=1-.072*(mask[m-1]+mask[m-pitch])-.052*(mask[m-2*pitch-1]+mask[m-pitch-2])
      -.022*(mask[m-3*pitch-3]+mask[m-5*pitch-4])+.022*(mask[m+1]+mask[m+pitch]);
  }
}

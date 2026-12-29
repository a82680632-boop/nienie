// Material-space coordinates are independent of camera scale and screen DPR.
export const W=720,H=1152,CX=360,CY=547;
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const smooth=x=>(x=clamp(x),x*x*(3-2*x));
export const random=(a,b)=>a+(b-a)*Math.random();
export const pick=a=>a[Math.floor(Math.random()*a.length)];
export function layer(w=W,h=H,read=false){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  return c.getContext('2d',{willReadFrequently:read});
}
const photos=new Map();
export function photo(path){
  if(!photos.has(path)){
    const im=new Image();im.src=path;
    photos.set(path,im.decode().then(()=>im).catch(e=>{photos.delete(path);throw e}));
  }
  return photos.get(path);
}
export const flavors={
  egg:{name:'咸鸭蛋',ending:'流油了',line:'这一口，得配碗粥',top:225,bottom:867},
  egg2:{name:'双黄蛋',ending:'流油了',line:'这次捏到了两个黄',top:225,bottom:867},
  ice:{name:'草莓脆皮',ending:'化了',line:'脆皮掉了一桌',top:177,bottom:817}
};
export function load(kind){
  if(kind==='ice')return Promise.all([photo('ice.webp'),photo('pressed.webp')]);
  return Promise.all([0,1,2,3,4].map(i=>
    photo('../assets/'+(i<3?'egg':kind)+'_s'+i+'.webp')));
}
const plane=layer(W,H,true);
const scoop=()=>{
  const im=plane.getImageData(0,0,W,H);
  plane.clearRect(0,0,W,H);
  return new Uint32Array(im.data.buffer);
};
function iceFrame(im,index){
  // Align the handle and mould for the five stages of the ice pop.
  const [x,y,w,h]=[[280,12,202,373],[766,12,205,375],[1251,12,205,377],
                    [280,524,208,378],[766,525,213,378]][index];
  const sw=index===4?430:280;
  plane.drawImage(im,x-sw/2,y-6,sw,h+127,CX-sw/2*354/w,167,sw*354/w,(h+127)*640/h);
  const pixels=scoop();
  // Walk inward from the white surround. This retains the white highlights
  // in the cream and the almonds even though they match the background.
  const widthMask=new Uint8Array(pixels.length);
  for(let y=149;y<1050;y++){
    let l=0,r=W-1;
    const edge=x=>{
      const c=pixels[y*W+x],red=c&255,g=c>>>8&255,b=c>>>16&255;
      return !c||Math.max(red-g,red-b,index<2?237-red:0)<(index<2?39:29);
    };
    while(l<W&&edge(l))l++;
    while(r>l&&edge(r))r--;
    if(r>l)widthMask.fill(1,y*W+l,y*W+r+1);
  }
  const solid=new Uint8Array(pixels.length);
  for(let k=0;k<pixels.length;k++){
    if(!widthMask[k])continue;
    const c=pixels[k],r=c&255,g=c>>>8&255,b=c>>>16&255;
    if(index===4&&Math.max(r-g,r-b)<32&&
      (((k%W-CX)/218)**2+(((k/W|0)-490)/288)**2>1))continue;
    solid[k]=1;
  }
  if(index===4){
    // The light swirls in the filling belong to the pop. Only remove
    // near-white regions which have a path to the outside.
    const queue=new Uint32Array(pixels.length);
    let head=0,tail=0;
    function visit(k){
      if(k<0||k>=solid.length||solid[k])return;
      solid[k]=2;queue[tail++]=k;
    }
    visit(0);
    while(head<tail){
      const k=queue[head++];
      visit(k-W);visit(k+W);visit(k-1);visit(k+1);
    }
    for(let i=0;i<solid.length;i++)solid[i]=solid[i]===2?0:1;
  }
  for(let k=0;k<pixels.length;k++){
    if(!solid[k]){pixels[k]=0;continue}
    // Remove the narrow matte along the outer contour of the chocolate.
    const n=solid[k-2]+solid[k+2]+solid[k-2*W]+solid[k+2*W];
    if(n<4){
      const c=pixels[k],r=c&255,g=c>>>8&255,b=c>>>16&255;
      const density=index<2&&k<W*809?smooth((193-g)/82):smooth((r-b-35)/46);
      pixels[k]=(c&0xffffff)|(Math.round(255*density)<<24);
    }
  }
  return pixels;
}
function eggFrame(im,index){
  plane.save();
  if(index<4){
    plane.translate(CX,CY);plane.scale(.75,.75);plane.translate(-498,-739);
    // Follow the shell's silhouette. Its separate shadow will follow the
    // height of the food instead of moving with the light in the photograph.
    plane.clip(new Path2D('M498 310C360 311 209 549 209 777C209 1001 348 1161 499 1162C658 1163 785 1007 785 784C785 559 640 310 498 310Z'));
    plane.drawImage(im,0,0);
  }else{
    plane.drawImage(im,0,0,1024,1536,9,28,702,1053);
  }
  plane.restore();
  const pixels=scoop();
  if(index===4){
    // The spread, irregular scraps and board can have nearly the same
    // luminance. Keep the complete central mass, then key by chroma only
    // outside its ragged contour. Omit wood grain and projected shadows.
    const edge=layer(W,H,true);
    edge.save();edge.translate(9,28);edge.scale(702/512,1053/768);
    edge.filter='blur(5px)';edge.fillStyle='white';
    edge.fill(new Path2D(im.src.includes('egg2_')?
      'M22 367L50 269L143 218L183 197L238 211L327 215L396 270L482 321L401 406L468 462L401 547L304 605L246 571L171 581L96 546L34 452Z':
      'M24 276L117 234L161 233L208 194L266 217L284 267L388 224L401 274L453 363L482 393L410 451L452 508L351 531L309 576L279 548L184 576L126 546L51 532L89 489L22 471L18 427L84 383L53 314Z'));
    edge.restore();
    const mask=edge.getImageData(0,0,W,H).data;
    for(let k=0;k<pixels.length;k++){
      const c=pixels[k];if(!c)continue;
      const r=c&255,g=c>>>8&255,b=c>>>16&255;
      const key=Math.max(smooth((69-r+b)/23)*smooth((g-98)/44),
        smooth((106-b)/41)*smooth((r-g-73)/32)*smooth((r-115)/49));
      const a=Math.max(mask[4*k+3]/255,key);
      pixels[k]=(c&0xffffff)|(Math.round(a*255)<<24);
    }
    // Reject isolated flecks of grain. Preserve whole chips with highlights.
    const acc=new Uint32Array(W*H);
    for(let y=1;y<H;y++){
      let row=0;
      for(let x=0;x<W;x++){
        const k=y*W+x;row+=pixels[k]>>>24;acc[k]=row+acc[k-W];
      }
    }
    for(let y=8;y<H-8;y++)for(let x=8;x<W-8;x++){
      const k=y*W+x;
      if(mask[4*k+3]>240)continue;
      const sum=acc[k+6*W+6]-acc[k+6*W-6]-acc[k-6*W+6]+acc[k-6*W-6];
      const alpha=smooth((sum/36720-.17)/.32);
      pixels[k]=(pixels[k]&0xffffff)|(Math.round(alpha*(pixels[k]>>>24))<<24);
    }
  }
  return pixels;
}
function fragment(im,rect,mode){
  const [x,y,w,h]=rect,g=layer(w,h,true);
  g.drawImage(im,x,y,w,h,0,0,w,h);
  const data=g.getImageData(0,0,w,h),a=data.data;
  for(let i=0;i<a.length;i+=4){
    const r=a[i],v=a[i+1],b=a[i+2];
    a[i+3]=255*(mode==='ice'?smooth((Math.max(r-v,240-r)-3)/35):
      mode==='light'?smooth((74-r+b)/27)*smooth((v-104)/39):
      smooth((98-b)/55)*smooth((r-v-44)/39)*smooth((r-150)/46));
  }
  g.putImageData(data,0,0);
  return g.canvas;
}
export function materials(kind,images){
  const ice=kind==='ice';
  const tex=[0,1,2,3,4].map(i=>ice?iceFrame(images[0],i):eggFrame(images[i],i));
  const frags=(i,rects,mode)=>rects.map(r=>fragment(images[i],r,mode));
  const shells=ice?frags(0,[[1050,520,170,162],[1311,535,134,126],[1055,688,118,102],
    [1191,644,149,156],[1220,789,106,75],[1050,815,152,167],[1221,862,122,120]],'ice'):
    frags(2,[[115,558,68,73],[92,920,94,87],[74,651,34,40],[889,624,58,71],
    [113,442,56,45],[805,387,179,159]],'light');
  const filling=ice?frags(0,[[1359,882,81,76],[1352,811,92,53],[1235,545,64,86]],'ice'):
    frags(4,[[330,302,42,40],[399,1185,55,50],[696,1225,48,40],[456,1245,48,44]],'orange');
  const white=ice?shells:frags(4,[[396,349,52,37],[770,374,57,39],[69,1024,63,58],[838,1051,67,53]],'light');
  const edges=[];
  for(let y=flavors[kind].top;y<=flavors[kind].bottom;y++){
    let x=0,r=W-1;
    while(x<r && tex[0][y*W+x]>>>24<175)x++;
    while(r>x && tex[0][y*W+r]>>>24<175)r--;
    if(r-x>18)edges.push([x,r,y]);
  }
  // Keep the same wooden handle in every state. At a shrinking edge fall
  // back to the layer underneath, never to the source image background.
  for(let k=0;k<tex[0].length;k++){
    if(tex[0][k]>>>24<32)continue;
    for(let i=1;i<4;i++)if(tex[i][k]>>>24<195)tex[i][k]=tex[i-1][k];
    if(ice&&k>=W*817)tex[4][k]=tex[0][k];
  }
  const mat={kind,ice,...flavors[kind],tex,shells,filling,white,edges};
  if(ice){
    // Register a dry, porous cut surface under the chocolate. The soft
    // filling and the finished dessert still use their own atlas frames.
    plane.drawImage(images[1],154,154,412,678);
    mat.frozen=scoop();
    mat.crumbs=milkChips(images[1]);
  }
  return mat;
}
// Only the exposed milk layer sheds these small, opaque crumbs.
function milkChips(im){
  return Array.from({length:9},(_,index)=>{
    const g=layer(42,38);
    g.beginPath();
    for(let j=0;j<22;j++){
      const a=Math.PI*j/11,r=.78+.16*Math.sin(17*j+index)+.06*Math.sin(7*j-index);
      g.lineTo(21+21*r*Math.cos(a),19+18*r*Math.sin(a));
    }
    g.closePath();g.clip();
    g.drawImage(im,20+index%3*230,45+Math.floor(index/3)*300,58,51,0,0,42,38);
    const lit=g.createLinearGradient(8,1,26,38);
    lit.addColorStop(0,'#fff9f0bd');lit.addColorStop(.5,'#ffefed11');lit.addColorStop(.9,'#933e46a6');
    g.fillStyle=lit;g.fillRect(0,0,42,38);
    return g.canvas;
  });
}
export function closest(mat,x,y){
  let d=Infinity,px=CX,py=CY;
  for(const [l,r,j] of mat.edges){
    const i=clamp(x,l+6,r-6),dd=(x-i)**2+(y-j)**2;
    if(dd<d){d=dd;px=i;py=j}
  }
  return [Math.round(px),py];
}

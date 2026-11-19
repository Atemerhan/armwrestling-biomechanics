import {fitArm,depthSeparation} from './arm-fit.js';
// Weak-perspective reconstruction in image-width units. +x is screen right,
// +y is upward, and +z faces the source camera. No metric scale is assumed.
const TAU = Math.PI * 2;
const A_BLUE = '#49aeef', B_RED = '#ef776f';
const V = (x, y, z) => ({x, y, z});
const plus = (a, b) => V(a.x+b.x, a.y+b.y, a.z+b.z);
const minus = (a, b) => V(a.x-b.x, a.y-b.y, a.z-b.z);
const times = (v, s) => V(v.x*s, v.y*s, v.z*s);
const cross = (a, b) => V(a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x);
const length = a => Math.hypot(a.x,a.y,a.z);
const unit = a => times(a,1/(length(a)||1));
const finite = Number.isFinite;
const valid = p => p && finite(p.x) && finite(p.y) && !['missing','unknown'].includes(p.source);
const camel = s => s.replace(/_([a-z])/g, (_,c) => c.toUpperCase());
const snake = s => s.replace(/[A-Z]/g, c => '_'+c.toLowerCase());
const ASPECT = 16/9;
const ratio = n => finite(n) && n>0 ? n : ASPECT;
const fingerNames = ['Wrist','ThumbCmc','ThumbMcp','ThumbIp','ThumbTip','IndexMcp','IndexPip','IndexDip','IndexTip','MiddleMcp','MiddlePip','MiddleDip','MiddleTip','RingMcp','RingPip','RingDip','RingTip','PinkyMcp','PinkyPip','PinkyDip','PinkyTip'];

export function liftVideo(point, aspect = ASPECT, rootDepth = 0) {
  if (!valid(point)) return null;
  const hasDepth = finite(point.z);
  return {...point, x:2*point.x-1, y:(1-2*point.y)/ratio(aspect),
    z:rootDepth-(hasDepth ? 2*point.z : 0),
    depthEvidence:hasDepth ? 'model' : 'planar'};
}
export function projectVideo(point, aspect = ASPECT) {
  if (!point || !finite(point.x)||!finite(point.y)) return null;
  return {x:(point.x+1)/2, y:(1-point.y*ratio(aspect))/2};
}

const BODY_EDGES = [
  ['leftShoulder','rightShoulder'],['leftShoulder','leftHip'],['rightShoulder','rightHip'],['leftHip','rightHip'],
  ...['left','right'].flatMap(s=>[['Shoulder','Elbow'],['Elbow','Wrist'],['Hip','Knee'],['Knee','Ankle'],
    ['Ankle','Heel'],['Heel','FootIndex']].map(([a,b])=>[s+a,s+b]))
];
const HAND_EDGES = [];
for(const side of ['left','right']){
  for(const [base,n] of [[1,4],[5,4],[9,4],[13,4],[17,4]]){
    HAND_EDGES.push([side+'Wrist',side+fingerNames[base]]);
    for(let i=base;i<base+n-1;i++) HAND_EDGES.push([side+fingerNames[i],side+fingerNames[i+1]]);
  }
  for(const [a,b] of [[5,9],[9,13],[13,17]]) HAND_EDGES.push([side+fingerNames[a],side+fingerNames[b]]);
}
function worldJoints(raw, hands, aspect) {
  const joints = Object.create(null);
  for(const [name,p] of Object.entries(raw||{})){
    if(valid(p)) joints[camel(name)] = liftVideo(p,aspect);
  }
  for(const s of ['left','right']){
    const points=hands?.[s]?.landmarks??hands?.[s]?.points??hands?.[s];
    if(!Array.isArray(points)) continue;
    const root=joints[s+'Wrist'], handRoot=points[0];
    for(let i=0;i<Math.min(points.length,21);i++){
      const p=points[i]; if(!valid(p)) continue;
      // Hand landmark z is local to the hand. Anchor to the body wrist whenever available.
      const offset=root && finite(handRoot?.z) ? root.z+2*handRoot.z : 0;
      if(i===0 && root) continue;
      joints[s+fingerNames[i]]=liftVideo(p,aspect,offset);
    }
  }
  return joints;
}

export function reconstructFrame(raw = {}, options = {}) {
  const aspect=ratio(options.aspect);
  const hand=options.hand==='left'?'left':'right';
  const athletes={};
  for(const id of ['A','B']){
    const a=raw?.[id]||{};
    athletes[id]=worldJoints(a.points??a.joints??a.landmarks??a,a.hands??options.hands?.[id],aspect);
  }
  const grip = id => athletes[id][hand+'MiddleMcp']||athletes[id][hand+'IndexMcp'];
  const ga=grip('A'), gb=grip('B');
  const contact={state:'unknown',gapImageWidths:null};
  if(ga && gb) contact.gapImageWidths=Math.hypot(ga.x-gb.x,ga.y-gb.y)/2;
  if(options.contact==='release') contact.state='annotated-release';
  if(options.contact==='grip' && ga && gb){
    // One unknown depth translation per athlete. A manually annotated contact supplies
    // one scalar constraint. Image-plane disagreement remains visible for review.
    const z=(ga.z+gb.z)/2;
    for(const [id,g] of [['A',ga],['B',gb]]){
      const offset=z-g.z;
      for(const p of Object.values(athletes[id])) p.z+=offset;
    }
    contact.state='annotated-depth-alignment';
  }
  let modelDepth=0,planar=0,manual=0;
  for(const joints of Object.values(athletes)) for(const p of Object.values(joints)){
    if(p.depthEvidence==='model') modelDepth++; else planar++;
    if(p.source==='manual'||p.source==='corrected') manual++;
  }
  return {athletes,aspect,hand,contact,modelDepth,planar,manual};
}

const face=(out,a,b,c,color,opacity=1,id=null)=>out.push({points:[a,b,c],color,opacity,muscle:id});
function quad(out,a,b,c,d,color) {
  face(out,a,b,c,color); face(out,a,c,d,color);
}
function box(out,x,y,z,w,h,d,colors) {
  const p=(i,j,k)=>V(x+i*w/2,y+j*h/2,z+k*d/2);
  const t=colors[0],side=colors[1]||t,end=colors[2]||side;
  quad(out,p(-1,1,-1),p(-1,1,1),p(1,1,1),p(1,1,-1),t);
  quad(out,p(-1,-1,-1),p(1,-1,-1),p(1,-1,1),p(-1,-1,1),side);
  for(const i of [-1,1]){
    quad(out,p(i,-1,-1),p(i,-1,1),p(i,1,1),p(i,1,-1),end);
    quad(out,p(-1,-1,i),p(-1,1,i),p(1,1,i),p(1,-1,i),side);
  }
}
function rod(out,a,b,r,color,r2=r,n=8) {
  const delta=minus(b,a); if(length(delta)<1e-7) return;
  const axis=unit(delta),u=unit(cross(axis,Math.abs(axis.y)<0.85?V(0,1,0):V(1,0,0)));
  const v=cross(axis,u);
  const dir=i=>plus(times(u,Math.cos(TAU*i/n)),times(v,Math.sin(TAU*i/n)));
  for(let i=0;i<n;i++){
    const d=dir(i),e=dir(i+1),a1=plus(a,times(d,r)),a2=plus(a,times(e,r)),
      b1=plus(b,times(d,r2)),b2=plus(b,times(e,r2));
    quad(out,a1,a2,b2,b1,color); face(out,a,a2,a1,color);face(out,b,b1,b2,color);
  }
}
function joint(out,p,r,color) {
  const up=plus(p,V(0,r,0)),down=plus(p,V(0,-r,0));
  for(let i=0;i<8;i++) {
    const vertex=j=>plus(p,V(r*Math.cos(TAU*j/8),0,r*Math.sin(TAU*j/8)));
    const a=vertex(i),b=vertex(i+1);
    face(out,a,up,b,color);face(out,a,b,down,color);
  }
}

function tableGeometry() {
  const out=[],floor=-.91,top=-.10;
  // Display-only table. Geometry is dimensionless until camera/table calibration exists.
  for(let i=-12;i<=12;i++){
    const c=i%4===0?'#314a58':'#1f3542';
    box(out,i*.25,floor-.008,0,.002,.001,6,[c]);
    box(out,0,floor-.009,i*.25,6,.001,.002,[c]);
  }
  for(const i of [-1,1]) for(const j of [-1,1]){
    box(out,i*.59,-.52,j*.30,.065,.75,.065,['#657e89','#536c79','#445d6c']);
    box(out,i*.59,-.883,j*.30,.092,.042,.092,['#415864','#354a56']);
  }
  for(const j of [-1,1]) box(out,0,-.69,j*.30,1.15,.032,.035,['#536f7d','#354c5a']);
  for(const i of [-1,1]) box(out,i*.59,-.69,0,.032,.032,.62,['#536f7d','#354c5a']);
  box(out,0,top-.055,0,1.43,.10,.87,['#4c626e','#304857','#344e5c']);
  box(out,0,top,0,1.45,.044,.89,['#47606a','#758995','#627a84']);
  box(out,0,top+.023,0,.008,.002,.87,['#80969b']);
  for(const s of [-1,1]){
    const blue=s===-1,c=blue?'#5287a4':'#a97471';
    box(out,s*.22,top+.050,s*.08,.30,.057,.30,[c,blue?'#355a70':'#754e51']);
    box(out,s*.46,top+.079,-s*.05,.113,.115,.405,[blue?'#709ab0':'#bc8580',blue?'#476d81':'#8a6261']);
    const a=V(s*.59,top+.03,s*.289),b=V(s*.59,top+.224,s*.289);
    rod(out,a,b,.017,'#b9c5c5',.017,12);
    rod(out,a,plus(a,V(0,.015,0)),.032,'#78919c',.032,12);
  }
  return out;
}

const TABLE=tableGeometry();

const TABLE_CORNERS=[[-.725,.445],[.725,.445],[.725,-.445],[-.725,-.445]];
const TABLE_SURFACE=-.078;

// Least-squares affine fit of the tabletop's corners, completed to a scaled
// orthogonal camera. Four observations yield residuals (an arbitrary projective
// homography would fit all four exactly, even with bad picks).
export function fitTable(table, aspect=ASPECT) {
  if(!Array.isArray(table?.corners)||table.corners.length!==4||!table.corners.every(valid))return null;
  const image=table.corners.map(p=>liftVideo(p,aspect));
  const mean=k=>image.reduce((n,p)=>n+p[k],0)/4;
  const coef=(k,i)=>image.reduce((n,p,j)=>n+p[k]*TABLE_CORNERS[j][i],0)/
    TABLE_CORNERS.reduce((n,c)=>n+c[i]**2,0);
  const a=coef('x',0),c=coef('x',1),d=coef('y',0),f=coef('y',1);
  const polyArea=image.reduce((sum,p,i)=>{const q=image[(i+1)%4];return sum+p.x*q.y-p.y*q.x;},0);
  const turns=image.map((p,i)=>{const q=image[(i+1)%4],r=image[(i+2)%4];return (q.x-p.x)*(r.y-q.y)-(q.y-p.y)*(r.x-q.x);});
  if(Math.abs(polyArea)<.0001||!turns.every(x=>x>0)&&!turns.every(x=>x<0))return null;
  const gap=d*d+f*f-a*a-c*c,prod=-(a*d+c*f),disc=Math.hypot(gap,2*prod);
  const e=Math.sqrt(Math.max(0,(disc-gap)/2));
  const b=e>1e-8?prod/e:Math.sqrt(Math.max(0,(disc+gap)/2));
  const rowX=V(a,b,c),rowY=V(d,e,f),scale=length(rowX);
  if(scale<.001 || Math.abs(length(rowY)-scale)>.0001)return null;
  const rowZ=times(cross(rowX,rowY),1/scale), cx=mean('x'),cy=mean('y');
  const dot=(r,p)=>r.x*p.x+r.y*p.y+r.z*p.z;
  const transform=p=>{
    const local=V(p.x,p.y-TABLE_SURFACE,p.z);
    return V(cx+dot(rowX,local),cy+dot(rowY,local),dot(rowZ,local));
  };
  let residualPx=null;
  if(finite(table.width)&&finite(table.height)&&table.width>0&&table.height>0) {
    const squared=TABLE_CORNERS.map(([x,z],i)=>{
      const p=projectVideo(transform(V(x,TABLE_SURFACE,z)),aspect),q=table.corners[i];
      return ((p.x-q.x)*table.width)**2+((p.y-q.y)*table.height)**2;
    });
    residualPx=Math.sqrt(squared.reduce((a,b)=>a+b,0)/4);
  }
  return {transform,residualPx};
}
function bones(joints,id) {
  const out=[],color=id==='A'?A_BLUE:B_RED;
  for(const [a,b] of BODY_EDGES) {
    if(!joints[a]||!joints[b]) continue;
    const axial=a.endsWith('Hip')||b.endsWith('Hip')||a==='leftShoulder'&&b==='rightShoulder';
    const r=axial?.009:.013;
    rod(out,joints[a],joints[b],r,axial?color:'#d6dbcd',r*.78);
  }
  for(const [a,b] of HAND_EDGES) if(joints[a]&&joints[b]) rod(out,joints[a],joints[b],.004,'#cdcec3',.003,5);
  const nodes=new Set([...BODY_EDGES,...HAND_EDGES].flat());
  for(const [name,p] of Object.entries(joints)){
    if(nodes.has(name)) joint(out,p,name.endsWith('Wrist')?.019:/Mcp|Pip|Dip|Tip|Cmc|Ip/.test(name)?.005:.016,color);
  }
  return out;
}

const colorCache=new Map();
function rgb(hex) {
  if(colorCache.has(hex))return colorCache.get(hex);
  let h=String(hex||'#94a3ac').replace('#','');
  if(h.length===3) h=h.replace(/./g,c=>c+c);
  const c=parseInt(h,16), out=[((c>>16)&255)/255,((c>>8)&255)/255,(c&255)/255];
  colorCache.set(hex,out); return out;
}
function shade(f) {
  const [a,b,c]=f.points;
  const n=unit(cross(minus(b,a),minus(c,a)));
  const gain=.78+.22*Math.abs(n.x*.34+n.y*.83+n.z*.44);
  return rgb(f.color).map(v=>Math.min(1,v*gain));
}
function camera(view,w,h,aspect) {
  const cy=Math.cos(view.yaw),sy=Math.sin(view.yaw),cp=Math.cos(view.pitch),sp=Math.sin(view.pitch);
  const s=(view.mode==='video'?Math.min(w/2,h*aspect/2):Math.min(w/2.15,h/1.55))*view.zoom;
  const yCenter=view.mode==='video'?0:-.27;
  return {cy,sy,cp,sp,s,w,h,yCenter,panX:view.panX,panY:view.panY};
}
function screen(p,c) {
  const y=p.y-c.yCenter, horizontal=c.sy*p.x+c.cy*p.z;
  return [c.w/2+c.panX+c.s*(c.cy*p.x-c.sy*p.z),
    c.h/2+c.panY-c.s*(c.cp*y-c.sp*horizontal), c.sp*y+c.cp*horizontal];
}

const shaderVertex=`attribute vec3 pos;attribute vec4 clr;uniform mat4 transform;
varying lowp vec4 col;void main(){col=clr;gl_Position=transform*vec4(pos,1.);}`;
const shaderFragment=`precision mediump float;varying lowp vec4 col;void main(){gl_FragColor=col;}`;

function gpu(canvas) {
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true,premultipliedAlpha:false});
  if(!gl) return null;
  function compile(type,source){
    const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const prog=gl.createProgram(), shaders=[compile(gl.VERTEX_SHADER,shaderVertex),compile(gl.FRAGMENT_SHADER,shaderFragment)];
  for(const sh of shaders)gl.attachShader(prog,sh);
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(prog));
  for(const sh of shaders)gl.deleteShader(sh);
  const buffer=gl.createBuffer(),loc=gl.getUniformLocation(prog,'transform'),
    pos=gl.getAttribLocation(prog,'pos'),clr=gl.getAttribLocation(prog,'clr');
  let count=0,firstTransparent=0,translucent=[],solidData=null;
  function pack(faces){
    const data=new Float32Array(faces.length*21);let i=0;
    for(const f of faces){
      const [r,g,b]=shade(f),a=f.opacity??1;
      for(const p of f.points){
        data[i++]=p.x; data[i++]=p.y; data[i++]=p.z;
        data[i++]=r; data[i++]=g; data[i++]=b; data[i++]=a;
      }
    }
    return data;
  }
  function update(faces){
    const solid=faces.filter(f=>(f.opacity??1)>=.99);
    translucent=faces.filter(f=>(f.opacity??1)<.99);
    firstTransparent=solid.length*3;count=faces.length*3;
    solidData=pack(solid);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,count*28,gl.DYNAMIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,solidData);
  }
  function render(c){
    gl.viewport(0,0,c.w,c.h);gl.clearColor(.047,.082,.108,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(prog);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);
    const xs=2*c.s/c.w,ys=2*c.s/c.h,zs=-.10;
    const M=new Float32Array([
      c.cy*xs,-c.sp*c.sy*ys,c.cp*c.sy*zs,0,
      0,c.cp*ys,c.sp*zs,0,
      -c.sy*xs,-c.sp*c.cy*ys,c.cp*c.cy*zs,0,
      2*c.panX/c.w,-2*c.panY/c.h-c.yCenter*c.cp*ys,-c.yCenter*c.sp*zs,1
    ]);
    gl.uniformMatrix4fv(loc,false,M);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,28,0);
    gl.enableVertexAttribArray(clr);gl.vertexAttribPointer(clr,4,gl.FLOAT,false,28,12);
    gl.depthMask(true);gl.disable(gl.BLEND);gl.drawArrays(gl.TRIANGLES,0,firstTransparent);
    if(translucent.length){
      const depth=f=>f.points.reduce((s,p)=>s+screen(p,c)[2],0);
      const sorted=[...translucent].sort((a,b)=>depth(a)-depth(b));
      gl.bufferSubData(gl.ARRAY_BUFFER,firstTransparent*28,pack(sorted));
      gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES,firstTransparent,count-firstTransparent);
      gl.depthMask(true);gl.disable(gl.BLEND);
    }
  }
  return {update,render,dispose(){gl.deleteBuffer(buffer);gl.deleteProgram(prog);}};
}

function paint(ctx,faces,projection,alpha){
  ctx.save();
  const order=faces.map(face=>({face,pts:face.points.map(projection)})).sort((a,b)=>
    (a.pts[0][2]+a.pts[1][2]+a.pts[2][2])-(b.pts[0][2]+b.pts[1][2]+b.pts[2][2]));
  for(const {face:f,pts:[a,b,c]} of order) {
    if(Math.max(a[0],b[0],c[0])<0||Math.max(a[1],b[1],c[1])<0) continue;
    if(Math.min(a[0],b[0],c[0])>ctx.canvas.width||Math.min(a[1],b[1],c[1])>ctx.canvas.height) continue;
    const [r,g,bl]=shade(f).map(v=>Math.round(255*v));ctx.fillStyle='rgb('+[r,g,bl].join(',')+')';
    ctx.globalAlpha=alpha*(f.opacity??1);ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();ctx.fill();
  }
  ctx.restore();
}
// Opaque scene rendering for the software fallback and PNG export. Long tabletop
// triangles can straddle a whole arm, so sorting faces by their centroid is insufficient.
export function paintDepth(ctx,faces,projection){
  const {width:w,height:h}=ctx.canvas;
  const image=ctx.getImageData(0,0,w,h),depth=new Float32Array(w*h).fill(-Infinity);
  for(const face of faces){
    const [a,b,c]=face.points.map(projection);
    const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1];
    const area=dx*ey-dy*ex;
    if(Math.abs(area)<1e-8)continue;
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0])));
    const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    const color=shade(face).map(v=>Math.round(v*255));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const px=x+.5-a[0],py=y+.5-a[1];
      const u=(px*ey-py*ex)/area,v=(dx*py-dy*px)/area;
      if(u<0||v<0||u+v>1)continue;
      const z=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]),i=y*w+x;
      if(z<depth[i])continue;
      depth[i]=z;
      image.data[i*4]=color[0];image.data[i*4+1]=color[1];image.data[i*4+2]=color[2];image.data[i*4+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
}
function raster(canvas) {
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('3D canvas unavailable');
  let faces=[];
  return {update(f){faces=f;},render(c){ctx.fillStyle='#0c151c';ctx.fillRect(0,0,c.w,c.h);paintDepth(ctx,faces,p=>screen(p,c));},dispose(){}};
}
const views={iso:[.30,.19],video:[0,0],side:[Math.PI/2,.05],top:[0,Math.PI/2-.01]};

export class ArmScene {
  constructor(canvas){
    this.canvas=canvas;this.frame=reconstructFrame();this.layers={bones:true,muscles:false,tendons:false,skin:false,deep:false};
    this.view={mode:'iso',yaw:views.iso[0],pitch:views.iso[1],zoom:1,panX:0,panY:0};
    this.selected={id:null,athlete:'A'};this.roles={};this.anatomyStatus='loading';this.anatomy=null;
    this.renderer=gpu(canvas)||raster(canvas);this.events=new AbortController();this.dead=false;
    this.subjectFaces=[];this.tableFaces=TABLE;this.tableFit=null;this.tableKey='';this.applyFrame();this.setupControls();
    this.resizeObserver=typeof ResizeObserver==='function'?new ResizeObserver(()=>this.draw()):null;
    this.resizeObserver?.observe(canvas);
    this.ready=import('../anatomy/rig.mjs').then(async mod=>{
      await mod.loadAnatomy();
      if(this.dead)return;
      this.anatomy=mod;this.anatomyStatus='ready';this.applyFrame();
      canvas.dispatchEvent(new CustomEvent('anatomyready'));
    }).catch(e=>{this.anatomyStatus='unavailable';this.anatomyError=String(e);});
  }
  setFrame(raw={},options={}){
    this.lengths=options.lengths;this.frame=reconstructFrame(raw,options);this.roles=options.roles??{};
    const key=JSON.stringify([this.frame.aspect,options.table??null]);
    if(key!==this.tableKey){
      this.tableKey=key;this.tableFit=fitTable(options.table,this.frame.aspect);
      this.tableFaces=this.tableFit?TABLE.map(f=>({...f,points:f.points.map(this.tableFit.transform)})):TABLE;
    }
    this.applyFrame();
  }
  setLayers(patch){Object.assign(this.layers,patch);this.applyFrame();}
  selectMuscle(id,athlete='A'){this.selected={id,athlete};this.applyFrame();}
  setView(name){
    if(!views[name])return;
    const [yaw,pitch]=views[name];this.view={mode:name,yaw,pitch,zoom:1,panX:0,panY:0};this.draw();
  }
  resetView(){this.setView('iso');}
  applyFrame(){
    const byActor={A:[],B:[]}, elbows=[];
    this.fitted=[];
    for(const id of ['A','B']){
      const hand=this.frame.hand;
      const arm=fitArm(this.frame.athletes[id],hand,this.lengths?.[id],id);
      if(!arm)continue;
      this.fitted.push(id);
      elbows.push(arm[hand+'Elbow']);
      const faces=byActor[id];
      if(this.layers.bones)faces.push(...bones(arm,id));
      if(this.anatomy)faces.push(...this.anatomy.buildAnatomy(arm,{
        hand,layers:this.layers,athlete:id,roles:this.roles[id],
        selectedMuscle:this.selected.athlete===id?this.selected.id:null
      }).map(f=>({...f,athlete:id})));
    }
    this.depthOffset=depthSeparation(byActor.A,byActor.B);
    if(this.depthOffset){
      // Atlas vertices are shared by adjacent faces. Shift each vertex once.
      for(const p of new Set(byActor.B.flatMap(f=>f.points)))p.z-=this.depthOffset;
    }
    const faces=[...byActor.A,...byActor.B];
    this.tableFaces=[];
    this.tableState='肘点不足 · 桌面位置未知';
    if(this.tableFit){
      // The manually fitted table and the arms have independent depth origins.
      // Only display their composition when separated along the tabletop normal.
      const xf=this.tableFit.transform, base=xf(V(0,0,0)),normal=unit(minus(xf(V(0,1,0)),base));
      const height=p=>p.x*normal.x+p.y*normal.y+p.z*normal.z;
      const table=TABLE.map(f=>({...f,points:f.points.map(xf)}));
      const top=Math.max(...table.flatMap(f=>f.points.map(height)));
      const bottom=faces.reduce((v,f)=>Math.min(v,...f.points.map(height)),Infinity);
      if(bottom>=top){this.tableFaces=table;this.tableState='人工桌角 · 接触未验证'}
      else this.tableState='桌面与手臂位置冲突 · 请复核标定';
    }else if(elbows.length===2 && faces.length){
      const [a,b]=elbows,dx=b.x-a.x,dz=b.z-this.depthOffset-a.z;
      const scale=Math.hypot(dx,dz)/Math.hypot(.44,.16);
      if(scale>.1 && scale<4){
        const yaw=Math.atan2(dz,dx)-Math.atan2(.16,.44),c=Math.cos(yaw),s=Math.sin(yaw);
        const y0=Math.min(a.y,b.y)-scale*(-.10+.050+.057/2);
        this.tableFaces=TABLE.map(f=>({...f,points:f.points.map(p=>V(
          (a.x+b.x)/2+scale*(c*p.x-s*p.z),y0+scale*p.y,
          (a.z+b.z-this.depthOffset)/2+scale*(s*p.x+c*p.z)))}));
        const clearance=depthSeparation(faces,this.tableFaces,'y');
        for(const f of this.tableFaces)for(const p of f.points)p.y-=clearance;
        this.tableState='参考桌 · 未测肘垫接触';
      }
    }
    this.subjectFaces=faces;this.renderer.update([...this.tableFaces,...faces]);this.draw();
  }
  draw(){
    if(this.dead)return;
    const c=this.canvas,b=c.getBoundingClientRect(),dpr=Math.min(globalThis.devicePixelRatio||1,2);
    const w=Math.max(1,Math.round(b.width*dpr)),h=Math.max(1,Math.round(b.height*dpr));
    if(w!==c.width||h!==c.height){c.width=w;c.height=h;}
    this.camera=camera(this.view,w,h,this.frame.aspect);this.renderer.render(this.camera);
  }
  setupControls(){
    const c=this.canvas,signal=this.events.signal,listen=(type,fn,other={})=>c.addEventListener(type,fn,{...other,signal});
    const pointers=new Map();let moved=false;
    c.style.touchAction='none';
    listen('contextmenu',e=>e.preventDefault());
    listen('pointerdown',e=>{
      c.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);moved=false;
    });
    listen('pointermove',e=>{
      const old=pointers.get(e.pointerId);if(!old)return;
      const dx=e.clientX-old[0],dy=e.clientY-old[1];
      if(Math.abs(dx)+Math.abs(dy)>1)moved=true;
      if(pointers.size===2){
        const other=[...pointers].find(([id])=>id!==e.pointerId)?.[1];
        if(other){
          const before=Math.hypot(old[0]-other[0],old[1]-other[1]);
          const after=Math.hypot(e.clientX-other[0],e.clientY-other[1]);
          if(before>3)this.view.zoom=Math.min(8,Math.max(.2,this.view.zoom*after/before));
        }
      }else if(e.shiftKey||e.buttons===2||e.buttons===4){
        const scale=this.canvas.width/Math.max(1,c.clientWidth);
        this.view.panX+=dx*scale;this.view.panY+=dy*scale;
      }else{
        this.view.mode='orbit';this.view.yaw-=dx*.008;
        this.view.pitch=Math.max(-1.55,Math.min(1.55,this.view.pitch+dy*.008));
      }
      pointers.set(e.pointerId,[e.clientX,e.clientY]);this.draw();
    });
    listen('pointerup',e=>{
      pointers.delete(e.pointerId);
      if(!moved && !pointers.size){
        const hit=this.pickMuscle(e.clientX,e.clientY);
        if(hit)c.dispatchEvent(new CustomEvent('musclepick',{detail:hit}));
      }
    });
    listen('pointercancel',e=>pointers.delete(e.pointerId));
    listen('lostpointercapture',e=>pointers.delete(e.pointerId));
    listen('wheel',e=>{e.preventDefault();this.view.zoom=Math.max(.2,Math.min(8,this.view.zoom*Math.exp(-e.deltaY*.0013)));this.draw();},{passive:false});
    listen('dblclick',()=>this.resetView());
  }
  pickMuscle(clientX,clientY){
    const b=this.canvas.getBoundingClientRect(),x=(clientX-b.left)*this.canvas.width/b.width,y=(clientY-b.top)*this.canvas.height/b.height;
    let best=-Infinity,hit=null;
    for(const f of this.subjectFaces){
      const [a,k,l]=f.points.map(p=>screen(p,this.camera));
      const d=(k[1]-l[1])*(a[0]-l[0])+(l[0]-k[0])*(a[1]-l[1]);if(Math.abs(d)<1e-8)continue;
      const u=((k[1]-l[1])*(x-l[0])+(l[0]-k[0])*(y-l[1]))/d;
      const v=((l[1]-a[1])*(x-l[0])+(a[0]-l[0])*(y-l[1]))/d;
      if(u<0||v<0||u+v>1)continue;
      const depth=u*a[2]+v*k[2]+(1-u-v)*l[2];
      if(depth>best && (f.opacity??1)>.35){best=depth;hit=f.muscle?{id:f.muscle,athlete:f.athlete}:null;}
    }
    return hit;
  }
  quality(){
    const {modelDepth,planar,manual,contact}=this.frame;
    return {modelDepth,planar,manual,contact:{...contact,state:contact.state==='annotated-depth-alignment'?'已标注抓握 · 表面接触未求解':contact.state},fitted:this.fitted,depthOffset:this.depthOffset,table:this.tableState,tableResidualPx:this.tableFit?.residualPx??null,anatomy:this.anatomyStatus,
      reprojectionErrorPx:null,reason:'same-image weak-perspective lift; independent fit unavailable'};
  }
  async screenshot(width=1920,height=1080){
    // Re-render at the requested resolution using the same camera and real meshes.
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#0c151c';ctx.fillRect(0,0,width,height);
    const factor=width/Math.max(this.canvas.width,1),v={...this.view,panX:this.view.panX*factor,panY:this.view.panY*factor};
    const cam=camera(v,width,height,this.frame.aspect);paintDepth(ctx,[...this.tableFaces,...this.subjectFaces],p=>screen(p,cam));
    return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('截图失败')),'image/png'));
  }
  dispose(){this.dead=true;this.events.abort();this.resizeObserver?.disconnect();this.renderer.dispose();}
}

// Context coordinates refer to the displayed video content, excluding letterboxing.
// Apply a caller-supplied content rectangle or translate the canvas before invoking.
export function drawReprojection(ctx,scene,{width=ctx.canvas.width,height=ctx.canvas.height,x=0,y=0,alpha=.75}={}){
  ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();
  paint(ctx,scene.tableFit?[...scene.tableFaces.slice(50*12),...scene.subjectFaces]:scene.subjectFaces,p=>{
    const q=projectVideo(p,scene.frame.aspect);return [x+q.x*width,y+q.y*height,p.z];
  },alpha);
  ctx.restore();return scene.quality();
}

// Isolated rest-atlas inspection for the anatomy panel; it carries no match timing.
export function drawMuscleStudy(ctx,scene,group,{yaw=-.27,pitch=.14}={}){
  const faces=scene.anatomy?.studyAnatomy(group)??[];
  const {width,height}=ctx.canvas;ctx.clearRect(0,0,width,height);
  if(!faces.length)return 0;
  const c=camera({mode:'iso',yaw,pitch,zoom:1,panX:0,panY:0},width,height,1);
  c.yCenter=0;c.s=.89*Math.min(height,width*1.9);
  paint(ctx,faces,p=>screen(p,c),1);return faces.length;
}

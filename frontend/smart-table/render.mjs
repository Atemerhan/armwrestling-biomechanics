import {assembly,colors,dims,pads} from './geometry.mjs';
export function surface(canvas){
  const {width:w,height:h}=canvas.getBoundingClientRect(),ratio=Math.min(2,devicePixelRatio||1);
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  }
  const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
  return {ctx,w,h};
}
function tint(hex,k){return 'rgb('+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*k))).join(',')+')';}
function solids(p){
  const n=p.r?20:4, angle=p.angle*Math.PI/180;
  const ring=Array.from({length:n},(_,i)=>{
    const xy=p.r?[p.r*Math.cos(i*2*Math.PI/n),p.r*Math.sin(i*2*Math.PI/n)]:[[-p.w/2,-p.d/2],[p.w/2,-p.d/2],[p.w/2,p.d/2],[-p.w/2,p.d/2]][i];
    const [x,y]=xy;return [p.x+x*Math.cos(angle)-y*Math.sin(angle),p.y+x*Math.sin(angle)+y*Math.cos(angle)];
  });
  const bottom=ring.map(q=>[...q,p.z]),top=ring.map(q=>[...q,p.z+p.h]);
  const faces=ring.map((_,i)=>{const j=(i+1)%n;return {v:[bottom[i],bottom[j],top[j],top[i]],color:tint(p.color,.72+.12*Math.cos(i*2*Math.PI/n))};});
  faces.push({v:top,color:p.color});return faces;
}
export function drawScene(canvas,view,side,row,tip){
  const {ctx,w,h}=surface(canvas),layers=view==='layers',top=view==='top';
  const parts=assembly(layers?1:0).filter(p=>!layers||p.name.endsWith(' '+side));
  const cos=.91,sin=Math.sqrt(1-cos*cos),pitch=top?Math.PI/2:.53;
  function project([x,y,z]){
    if(top)return [x,-y,z];
    const near=sin*x-cos*y;
    return [cos*x+sin*y,near*Math.sin(pitch)-z*Math.cos(pitch),near*Math.cos(pitch)+z*Math.sin(pitch)];
  }
  const meshes=parts.map(p=>({p,faces:solids(p).map(f=>({...f,v:f.v.map(project)}))}));
  const pts=meshes.flatMap(m=>m.faces.flatMap(f=>f.v)), xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
  const scale=Math.min((w-(layers?112:55))/(xmax-xmin),(h-37)/(ymax-ymin));
  const ox=(w-(xmax+xmin)*scale)/2-(layers?24:0),oy=(h-(ymax+ymin)*scale)/2;
  const toPixel=([x,y])=>[ox+x*scale,oy+y*scale];
  ctx.strokeStyle='#d6e1dc';ctx.lineWidth=.65;
  for(let x=0;x<w;x+=24){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
  for(let y=0;y<h;y+=24){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
  const avg=f=>f.v.reduce((a,v)=>a+v[2],0)/f.v.length;
  // Group by elevation so the tabletop occludes the frame below it.
  const level=p=>p.name==='deck'?1:p.z>=dims.top?3:p.name==='leg'||p.name==='rail'||p.name==='foot'?0:2;
  meshes.sort((a,b)=>level(a.p)-level(b.p)||project([a.p.x,a.p.y,a.p.z+a.p.h/2])[2]-project([b.p.x,b.p.y,b.p.z+b.p.h/2])[2]);
  function path(v,color,stroke){
    ctx.beginPath();v.map(toPixel).forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
    ctx.fillStyle=color;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.55;ctx.stroke();}
  }
  for(const {p,faces} of meshes){
    // Installed cells and plates sit inside the tabletop recess underneath the foam.
    if(!layers && /fixed base|load cell|floating plate/.test(p.name))continue;
    for(const f of faces.sort((a,b)=>avg(a)-avg(b)))path(f.v,f.color,p.r?null:'#20343a42');
  }
  ctx.font='600 13px system-ui';ctx.textBaseline='middle';
  if(layers){
    const [x,y]=pads[side];
    for(const [z,name] of [[dims.top+176,'泡棉'],[dims.top+78,'浮动板'],[dims.top+26,'四角传感器'],[dims.top-24,'固定底座']]){
      const [px,py]=toPixel(project([x+89,y,z]));
      ctx.strokeStyle='#687c7c';ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+17,py);ctx.stroke();ctx.fillStyle='#233d42';ctx.fillText(name,px+20,py);
    }
  }else{
    for(const [id,[x,y]] of Object.entries(pads)){
      const s=id==='A'?1:-1,reading=row[id];
      const [u,v]=toPixel(project([x-50*s,y+50*s,dims.top+dims.foam+1]));
      ctx.fillStyle='#15343b';ctx.fillText(id,u-3,v);
      if(id===side){
        const [tx,ty]=toPixel(project([x+s*tip.tipX,y+s*tip.tipY,dims.top+dims.foam+tip.tipHeight+2]));
        ctx.beginPath();ctx.arc(tx,ty,6.5,0,2*Math.PI);ctx.strokeStyle='#70367e';ctx.lineWidth=2;ctx.stroke();
      }
      if(reading.x===null)continue;
      const [px,py]=toPixel(project([x+s*reading.x,y+s*reading.y,dims.top+dims.foam+2]));
      ctx.beginPath();ctx.arc(px,py,3.8,0,2*Math.PI);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#244046';ctx.lineWidth=1.2;ctx.stroke();
    }
  }
}
export function drawTrace(canvas,data,index){
  const {ctx,w,h}=surface(canvas),left=39,right=w-14,top=12,bottom=h-25;
  const x=i=>left+(right-left)*i/(data.samples.length-1), y=n=>bottom-(bottom-top)*n/250;
  ctx.font='11px monospace';ctx.fillStyle='#637777';
  for(const n of [0,100,200]){ctx.fillText(String(n),5,y(n)+3);ctx.strokeStyle='#d7e1dc';ctx.beginPath();ctx.moveTo(left,y(n));ctx.lineTo(right,y(n));ctx.stroke();}
  for(let i=0;i<=5;i++)ctx.fillText(i+'s',left+i*(right-left)/5-5,h-7);
  for(const id of ['A','B']){
    ctx.strokeStyle=colors[id];ctx.lineWidth=2;ctx.beginPath();
    data.samples.forEach((r,i)=>i?ctx.lineTo(x(i),y(r[id].force)):ctx.moveTo(x(i),y(r[id].force)));ctx.stroke();
  }
  ctx.strokeStyle='#263e42';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(index),top);ctx.lineTo(x(index),bottom);ctx.stroke();
}

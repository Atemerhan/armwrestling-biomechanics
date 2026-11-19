// A display-scale prior from the clip, in image-width units. Camera zoom can invalidate the fit.
export function armLengths(data, hand){
  const result={};
  if(!data?.metadata)return result;
  const aspect=data.metadata.width/data.metadata.height;
  for(const id of ['A','B']){
    const lengths=[[],[]];
    for(const f of data.frames){
      const pts=f.athletes?.[id]?.points;
      const joints=['Shoulder','Elbow','Wrist'].map(k=>pts?.[hand+k]);
      lengths.forEach((samples,i)=>{
        const a=joints[i],b=joints[i+1];
        if(a&&b)samples.push(2*Math.hypot(a.x-b.x,(a.y-b.y)/aspect))
      });
    }
    if(lengths.some(s=>s.length<3))continue;
    const q=lengths.map(s=>s.sort((a,b)=>a-b)[Math.floor(.9*(s.length-1))]);
    const upper=Math.max(q[0],q[1]/.79);
    if(upper>.001)result[id]=[upper,.79*upper];
  }
  return result;
}

export function fitArm(joints,hand,lengths,id){
  const keys=['Shoulder','Elbow','Wrist'].map(k=>hand+k);
  if(!lengths||keys.some(k=>!joints[k]))return null;
  const arm={};
  let z=0;
  for(let i=0;i<3;i++){
    const p=joints[keys[i]];
    if(i){
      const prev=joints[keys[i-1]],d=Math.hypot(p.x-prev.x,p.y-prev.y),L=lengths[i-1];
      if(d>L+1e-7)return null;
      // Keep a consistent bending branch. The single view does not observe the sign.
      z+=(id==='A'?-1:1)*Math.sqrt(Math.max(0,L*L-d*d));
    }
    arm[keys[i]]={...p,z,depthEvidence:'length-constrained'};
  }
  for(const p of Object.values(arm))p.z-=z;
  // Hand landmarks use wrist-relative z. Retain the hand when both the palm
  // anchor and the wrist observation are available and the projected scale is plausible.
  const wrist=arm[hand+'Wrist'],rawWrist=joints[hand+'Wrist'],mcp=joints[hand+'MiddleMcp'];
  if(mcp && Math.hypot(mcp.x-wrist.x,mcp.y-wrist.y)<lengths[1]*.8){
    for(const [key,p] of Object.entries(joints)){
      if(key.startsWith(hand) && /(?:Mcp|Cmc|Ip|Pip|Dip|Tip)$/.test(key)){
        arm[key]={...p,z:wrist.z+p.z-rawWrist.z};
      }
    }
  }
  return arm;
}

// Conservative XY bins of triangle bounds. Separating depth intervals in every common
// bin guarantees disjoint rendered surfaces, including triangles crossing a bin edge.
export function depthSeparation(front,back,up='z'){
  const lateral=up==='z'?'y':'z';
  const grid=new Map(),cell=.035;
  function cells(face,visit){
    const ps=face.points;
    const xs=ps.map(p=>Math.floor(p.x/cell)),ys=ps.map(p=>Math.floor(p[lateral]/cell));
    for(let x=Math.min(...xs);x<=Math.max(...xs);x++)
      for(let y=Math.min(...ys);y<=Math.max(...ys);y++)visit(x+','+y);
  }
  for(const f of front){
    const z=Math.min(...f.points.map(p=>p[up]));
    cells(f,k=>grid.set(k,Math.min(z,grid.get(k)??Infinity)));
  }
  let shift=0;
  for(const f of back){
    const z=Math.max(...f.points.map(p=>p[up]));
    cells(f,k=>{if(grid.has(k))shift=Math.max(shift,z-grid.get(k)+.002)});
  }
  return shift;
}

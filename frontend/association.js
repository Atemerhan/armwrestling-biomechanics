// Offline identity matching. An unambiguous competing-wrist pair anchors screen-left A.
const torso = ['nose', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip'];
const distance = (a,b,aspect) => Math.hypot(a.x-b.x,(a.y-b.y)/aspect);
function median(values) {
  values.sort((a,b)=>a-b);
  const m=Math.floor(values.length/2);
  return values.length%2 ? values[m] : (values[m-1]+values[m])/2;
}

export function shirtColor(image, p) {
  const l=p.leftShoulder,r=p.rightShoulder;
  if (!l || !r) return null;
  const w=image.width,h=image.height,cx=(l.x+r.x)/2,cy=(l.y+r.y)/2;
  let dx=0,dy=1.4*Math.hypot((l.x-r.x)*w,(l.y-r.y)*h)/h;
  if (p.leftHip && p.rightHip) {
    dx=(p.leftHip.x+p.rightHip.x)/2-cx;
    dy=(p.leftHip.y+p.rightHip.y)/2-cy;
  }
  const samples=[[],[],[]];
  for (const u of [-.25,-.12,0,.12,.25]) for (const v of [.1,.19,.28,.37]) {
    const x=Math.floor((cx+u*(l.x-r.x)+v*dx)*w),y=Math.floor((cy+u*(l.y-r.y)+v*dy)*h);
    if (x<0 || y<0 || x>=w || y>=h) continue;
    samples.forEach((channel,k)=>channel.push(image.data[(y*w+x)*4+k]));
  }
  return samples[0].length>=8 ? samples.map(median) : null;
}

function pairAnchor(people, wrist, aspect) {
  const pool=people.flatMap(({points:p},j)=>p.leftShoulder && p.rightShoulder && p[wrist]
    ? [{j,cx:(p.leftShoulder.x+p.rightShoulder.x)/2,w:p[wrist]}] : []).sort((a,b)=>a.cx-b.cx);
  const pairs=[];
  for (const [i,a] of pool.entries()) for (const b of pool.slice(i+1)) {
    const span=b.cx-a.cx, mid=(a.w.x+b.w.x)/2;
    if (span<.09 || mid<=a.cx || mid>=b.cx) continue;
    const gap=distance(a.w,b.w,aspect)/span;
    if (gap<.35) pairs.push({gap,A:a.j,B:b.j});
  }
  pairs.sort((a,b)=>a.gap-b.gap);
  if (!pairs.length || (pairs[1] && pairs[1].gap-pairs[0].gap<.12)) return {};
  return {A:pairs[0].A,B:pairs[0].B};
}

function walk(rows, pts, anchors, aspect, reverse) {
  const result=[],history={},reference={};
  for (let n=0;n<rows.length;n++) {
    const i=reverse ? rows.length-1-n : n, people=rows[i], match={...anchors[i]};
    if (Object.keys(match).length) {
      for (const [actor,j] of Object.entries(match)) reference[actor]=people[j].color;
    } else {
      const costs=[];
      for (const [actor,{pose,stamp}] of Object.entries(history)) {
        const dt=Math.abs(pts[i]-stamp);
        if (dt>.65 || !reference[actor]) continue;
        people.forEach(({points,color},j)=>{
          if (!color || Math.hypot(...color.map((v,k)=>v-reference[actor][k]))>75) return;
          const shared=torso.filter(k=>pose[k] && points[k]);
          if (shared.length<2) return;
          const d=median(shared.map(k=>distance(pose[k],points[k],aspect)));
          if (d<Math.min(.13,.043+.28*dt)) costs.push({actor,j,d});
        });
      }
      for (const a of costs) {
        if (!costs.some(b=>b!==a && (a.actor===b.actor || a.j===b.j) && b.d<=a.d+.018)) match[a.actor]=a.j;
      }
    }
    for (const [actor,j] of Object.entries(match)) history[actor]={pose:people[j].points,stamp:pts[i]};
    result[i]=match;
  }
  return result;
}

export function assignSequence(rows, pts, hand, aspect) {
  const anchors=rows.map(people=>pairAnchor(people,hand+'Wrist',aspect));
  const f=walk(rows,pts,anchors,aspect,false), b=walk(rows,pts,anchors,aspect,true);
  return rows.map((people,i)=>{
    const out={};
    for (const [actor,other] of [['A','B'],['B','A']]) {
      const ids=new Set([f[i][actor],b[i][actor]].filter(j=>j!==undefined));
      if (ids.size!==1) continue;
      const [j]=ids;
      if (f[i][other]!==j && b[i][other]!==j) out[actor]={points:people[j].points,hands:{}};
    }
    return out;
  });
}

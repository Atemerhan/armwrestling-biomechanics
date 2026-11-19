// BodyParts3D teaching rig. Input joints must share the same 3-D coordinate
// frame; rendering evidence remains a population-atlas fit, never a measurement.
let atlas;
let loading;

export async function loadAnatomy(url = new URL("./atlas.json", import.meta.url)) {
  if (atlas) return atlas;
  loading ??= fetch(url).then(async response => {
    if (!response.ok) throw new Error("解剖图谱载入失败 " + response.status);
    return installAnatomy(await response.json());
  }).catch(error => { loading = undefined; throw error; });
  return loading;
}

export function installAnatomy(data) {
  if (data?.version !== 1 || !data.rest?.elbow || !Array.isArray(data.structures))
    throw new TypeError("不支持的图谱格式");
  atlas = data;
  return atlas;
}

export const atlasCredit = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International";
export const muscleGroups = {
  biceps:"肱二头肌", brachialis:"肱肌", brachioradialis:"肱桡肌",
  pronatorTeres:"旋前圆肌", pronatorQuadratus:"旋前方肌",
  wristFlexors:"腕屈肌群", fingerFlexors:"手指屈肌群",
  triceps:"肱三头肌", deltoid:"三角肌", supinator:"旋后肌",
  wristExtensors:"腕伸肌群", pectoralis:"胸大肌", teresMajor:"大圆肌",
  subscapularis:"肩胛下肌", trapezius:"斜方肌", serratus:"前锯肌",
};

const add = (a,b) => a.map((n,i) => n+b[i]);
const sub = (a,b) => a.map((n,i) => n-b[i]);
const scale = (a,k) => a.map(n => n*k);
const dot = (a,b) => a.reduce((s,n,i) => s+n*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const magnitude = v => Math.hypot(...v);
const unit = v => magnitude(v)>1e-7 ? scale(v,1/magnitude(v)) : null;
const lerp = (a,b,t) => a.map((x,i) => x*(1-t)+b[i]*t);
const clip = v => Math.max(0,Math.min(1,v));
const upperFirst = key => key[0].toUpperCase()+key.slice(1);
const vec = p => {
  const a = Array.isArray(p) ? p : [p?.x,p?.y,p?.z];
  return a.length===3 && a.every(Number.isFinite) ? a : null;
};
const point = a => ({x:a[0], y:a[1], z:a[2]});

function basis(axis,hint) {
  const along = unit(axis);
  if (!along || !hint) return null;
  const out = unit(cross(along,hint));
  return out && [unit(cross(out,along)),along,out];
}

// Similarity registration around the proximal joint. A reference direction
// resolves the unobservable roll for display; it is never output as joint data.
function register(srcA,srcB,srcHint,dstA,dstB,dstHint,side) {
  if (!srcA || !srcB || !dstA || !dstB) return null;
  const srcAxis = sub(srcB,srcA), dstAxis = sub(dstB,dstA);
  const from = basis(srcAxis,srcHint);
  const to = basis(dstAxis,dstHint);
  if (!from || !to) return null;
  const ratio = magnitude(dstAxis)/magnitude(srcAxis);
  const reflection = side==="left" ? -1 : 1;
  return v => {
    const local = sub(v,srcA);
    const x = ratio*dot(local,from[0]), y = ratio*dot(local,from[1]);
    const z = reflection*ratio*dot(local,from[2]);
    return dstA.map((p,i) => p+x*to[0][i]+y*to[1][i]+z*to[2][i]);
  };
}

function getPose(joints,side) {
  const opposite = side==="left" ? "right" : "left";
  const joint = (name,laterality=side) => {
    const key = laterality+upperFirst(name);
    return vec(joints[key] ?? joints[key.replace(/[A-Z]/g,c=>"_"+c.toLowerCase())]);
  };
  const p = {};
  for (const k of Object.keys(atlas.rest)) p[k] = joint(k);
  p.thumbIp ??= joint("thumbPip");
  p.pinkyMcp ??= joint("littleMcp");
  p.oppositeShoulder = joint("shoulder",opposite);
  const hip = joint("hip"), oppositeHip = joint("hip",opposite);
  if (hip && oppositeHip) p.inferior=lerp(hip,oppositeHip,0.5);
  return p;
}

function transforms(p,side) {
  const r=atlas.rest;
  const restLateral = sub(r.shoulder,r.oppositeShoulder);
  const actualLateral = p.shoulder && p.oppositeShoulder && sub(p.shoulder,p.oppositeShoulder);
  // Without a torso baseline only the displayed axial orientation is assumed.
  // Use one common direction per segment pair; no measured roll is inferred.
  const lateral = actualLateral || (side==="right"?[-1,0,0]:[1,0,0]);
  const skinAxis = (a,b,h,j) => register(r[a],r[b],h,p[a],p[b],j,side);
  const armMap = (a,b) => {
    if (!p[a] || !p[b]) return null;
    for(const [hr,hd] of [[restLateral,lateral],[[0,-1,0],[0,0,1]],[[0,0,1],[0,1,0]]]){
      const m = skinAxis(a,b,hr,hd);
      if (m) return m;
    }
    return null;
  };
  const result={upper:armMap("shoulder","elbow"), fore:armMap("elbow","wrist")};
  if (p.inferior && p.shoulder && p.oppositeShoulder) {
    result.torso=skinAxis("shoulder","oppositeShoulder",sub(r.inferior,r.shoulder),sub(p.inferior,p.shoulder));
  }
  const palmHint = p.indexMcp && p.pinkyMcp && sub(p.indexMcp,p.pinkyMcp);
  if (!palmHint) return result;
  const restHint=sub(r.indexMcp,r.pinkyMcp);
  result.palm=skinAxis("wrist","middleMcp",restHint,palmHint);
  for(const finger of ["index","middle","ring","pinky","thumb"]){
    const pairs = finger==="thumb" ? [["Prox","Mcp","Ip"],["Dist","Ip","Tip"]] :
      [["Prox","Mcp","Pip"],["Mid","Pip","Dip"],["Dist","Dip","Tip"]];
    for(const [segment,a,b] of pairs)
      result[finger+segment]=skinAxis(finger+a,finger+b,restHint,palmHint);
  }
  return result;
}

// Limited LBS near elbow/wrist for soft tissue spanning adjacent segments.
// Atlas rest geometry defines shape; the blending is an illustrative model.
function deform(part,v,maps) {
  const bind=maps[part.segment];
  const base=bind(v);
  if(part.layer==="bones" || !["upper","fore"].includes(part.segment)) return base;
  const r=atlas.rest;
  const blend=(other,joint,axis,range) => {
    if (!maps[other]) return base;
    const t=clip(0.5+dot(sub(v,joint),unit(axis))/range);
    return lerp(base,maps[other](v),t*t*(3-2*t));
  };
  if(part.segment==="upper") return blend("fore",r.elbow,sub(r.wrist,r.elbow),64);
  if(v[2]>r.elbow[2]-32) return blend("upper",r.elbow,sub(r.shoulder,r.elbow),64);
  if(v[2]<r.wrist[2]+20) return blend("palm",r.wrist,sub(r.middleMcp,r.wrist),40);
  return base;
}

const palette={bones:"#dfd9c3",muscles:"#aa7065",deep:"#aa7e68"};
function triangles(part,vertices,color,opacity=1){
  return part.faces.map(f => ({
    points:f.map(i=>vertices[i]), color, opacity,
    muscle:part.layer==="bones" ? undefined : part.group,
    structure:part.id, name:part.name, fma:part.fma, layer:part.layer,
    evidence:"atlas_fit",
  }));
}

export function buildAnatomy(joints,options={}) {
  if (!atlas || !joints) return [];
  const {hand="right", layers={bones:true}, selectedMuscle, roles={}}=options;
  const side = hand==="left" ? "left" : "right";
  const maps=transforms(getPose(joints,side),side);
  const output=[];
  for (const part of atlas.structures) {
    // Finger flexors span the wrist; without a palm transform their distal
    // geometry would be rigidly projected beyond the observed forearm.
    if(part.group==="fingerFlexors" && !maps.palm)continue;
    const selected=selectedMuscle===part.group;
    if (!maps[part.segment] || !(layers[part.layer] || (selected && (layers.muscles || layers.deep)))) continue;
    const color=selected ? "#ffd285" : roles[part.group] || (part.layer==="muscles" && options.athlete==="A" ? "#708fa3" : palette[part.layer]);
    const vertices=part.vertices.map(v=>point(deform(part,v,maps)));
    output.push(...triangles(part,vertices,color));
  }
  return output;
}

// Static anatomy plate only. Returned positions are atlas rest coordinates,
// converted from mm/Z-up to a centered Y-up mesh with unit maximum extent.
export function studyAnatomy(group) {
  if (!atlas) return [];
  const parts = atlas.structures.filter(part=>part.group===group);
  if (!parts.length) return [];
  const vertices=parts.flatMap(part=>part.vertices);
  const low=[0,1,2].map(i=>Math.min(...vertices.map(v=>v[i])));
  const high=[0,1,2].map(i=>Math.max(...vertices.map(v=>v[i])));
  const center=lerp(low,high,0.5), size=Math.max(...sub(high,low));
  return parts.flatMap(part=>triangles(part,part.vertices.map(v=>{
    const [x,y,z]=scale(sub(v,center),1/size);return {x,y:z,z:-y};
  }),palette[part.layer]));
}

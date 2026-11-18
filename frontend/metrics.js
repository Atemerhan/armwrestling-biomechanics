// Computations use display-pixel aspect. Observed 2D angles are never relabelled as anatomical angles.
export const muscles = {
  biceps:['肱二头肌','Biceps brachii','参与屈肘与前臂旋后。'],
  brachialis:['肱肌','Brachialis','跨越肘关节，可参与屈肘。'],
  brachioradialis:['肱桡肌','Brachioradialis','参与屈肘，作用随前臂姿态改变。'],
  pronatorTeres:['旋前圆肌','Pronator teres','参与前臂旋前，可辅助屈肘。'],
  pronatorQuadratus:['旋前方肌','Pronator quadratus','参与旋前及远侧桡尺关节稳定。'],
  wristFlexors:['腕屈肌群','Wrist flexors','可参与腕屈与腕关节稳定。'],
  fingerFlexors:['手指屈肌群','Finger flexors','可参与屈指与握持。']
};
export function clock(t){if(!Number.isFinite(t))return '––:––.–––'; const ms=Math.max(0,Math.round(t*1000));return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')}
export function indexAt(ts,t){let l=0,r=ts.length;while(l<r){const m=Math.floor((l+r)/2);if(ts[m]<=t+0.000001)l=m+1;else r=m}return l-1}
export function frameAt(data,t){
  if(!data) return null;
  const {metadata:m,frames}=data, i=indexAt(m.pts,t);
  if(i<0 || t>=(m.videoEnd||m.duration)+0.0001)return null;
  const f=frames[i];
  if(f?.i===i && Math.abs(f.t-m.pts[i])<0.002) return f;
  // Sparse inference results never borrow a different frame's observations.
  const match=data._byIndex??=new Map(frames.map(x=>[x.i,x]));
  return match.get(i)??null
}
export function metrics(p={},s,aspect){
  const sh=p[s+'Shoulder'],el=p[s+'Elbow'],wr=p[s+'Wrist'];
  const good=a=>a&&Number.isFinite(a.x)&&Number.isFinite(a.y);
  let elbow=null;
  if([sh,el,wr].every(good)){
    const a=[(sh.x-el.x)*aspect,sh.y-el.y], b=[(wr.x-el.x)*aspect,wr.y-el.y],n=Math.hypot(...a)*Math.hypot(...b);
    if(n>1e-8)elbow=180/Math.PI*Math.acos(Math.min(1,Math.max(-1,(a[0]*b[0]+a[1]*b[1])/n)))
  }
  return {elbow,wristX:good(wr)?wr.x:null,shoulderY:good(sh)?sh.y:null}
}
export function stateFor(data,t,edits={}){
  const frame=frameAt(data,t);if(!frame)return {};
  const result={};for(const id of ['A','B']){const original=frame.athletes?.[id]??{};result[id]={...original,points:{...original.points,...edits[frame.i]?.[id]}}}return result
}
export function roles(tags=[],phase=''){
  const active={};if(tags.some(x=>x.includes('Hook'))){active.wristFlexors='屈腕候选';active.fingerFlexors='握持候选'}
  if(tags.some(x=>x.includes('Toproll')))active.pronatorTeres='旋前候选';
  if(tags.includes('Back Pressure')){active.biceps='屈肘候选';active.brachioradialis='协同候选'}
  if(phase==='僵持'){active.wristFlexors??='稳定候选';active.fingerFlexors??='握持候选'}
  return active
}
export const techniques=['Posting Toproll','Low-Hand Toproll','Hook','Deep Hook','Press','Defensive Toproll','Mixed Technique','Back Pressure','Side Pressure'];
export const stages=['起始位置','发令','初始进攻','技术转换','僵持','防守','手腕控制变化','终结'];
export function annotationAt(list,t){return list.filter(a=>a.start<=t&&t<a.end)}
export const escaped = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

import {clock,escaped as e,metrics,muscles,stateFor} from './metrics.js';
export const $=id=>document.getElementById(id);
export const colors={A:'#6ab5ff',B:'#ff9187'};
export function layoutVideo(v){
 const box=$('media').getBoundingClientRect(),aspect=(v.videoWidth||16)/(v.videoHeight||9);
 const w=Math.min(box.width,box.height*aspect),h=w/aspect,area=$('videoarea');
 Object.assign(area.style,{width:w+'px',height:h+'px'});
 const c=$('overlay'); c.width=v.videoWidth||960;c.height=v.videoHeight||540
}
export function overlayPoints(ctx,athletes,aspect,side){
 const w=ctx.canvas.width,h=ctx.canvas.height;ctx.save();ctx.lineWidth=Math.max(2,w/420);ctx.font='bold '+Math.max(14,w/58)+'px system-ui';
 for(const [id,ath] of Object.entries(athletes)){
  const p=ath.points||{};ctx.strokeStyle=colors[id];ctx.fillStyle=colors[id];
  const edges=[['leftShoulder','rightShoulder'],['leftHip','rightHip']];
  for(const s of ['left','right']) edges.push([s+'Shoulder',s+'Hip'],[s+'Shoulder',s+'Elbow'],[s+'Elbow',s+'Wrist']);
  for(const [a,b] of edges)if(p[a]&&p[b]){ctx.beginPath();ctx.moveTo(p[a].x*w,p[a].y*h);ctx.lineTo(p[b].x*w,p[b].y*h);ctx.stroke()}
  for(const values of Object.values(ath.hands||{})){for(const point of values){ctx.beginPath();ctx.arc(point.x*w,point.y*h,2,0,2*Math.PI);ctx.fill()}}
  for(const point of Object.values(p)){ctx.fillStyle=point.source==='manual'?'#ffcf79':colors[id];ctx.beginPath();ctx.arc(point.x*w,point.y*h,3.2,0,2*Math.PI);ctx.fill()}
  const label=p[side+'Shoulder']||p.nose||p[side+'Wrist'];if(label){ctx.fillStyle='#121923';ctx.fillRect(label.x*w+5,label.y*h-21,20,21);ctx.fillStyle=colors[id];ctx.fillText(id,label.x*w+8,label.y*h-4)}
  const value=metrics(p,side,aspect).elbow,joint=p[side+'Elbow'];if(value!==null&&joint){ctx.fillStyle='white';ctx.shadowColor='black';ctx.shadowBlur=4;ctx.fillText(value.toFixed(1)+'°',joint.x*w+5,joint.y*h-4);ctx.shadowBlur=0}
 }
 ctx.restore()
}
export function angleTable(athletes,hand,aspect){
 const m=id=>metrics(athletes[id]?.points,hand,aspect),a=m('A'),b=m('B'),f=(v,unit)=>v==null?'—':v.toFixed(1)+unit;
 const rows=[['肘夹角 · 图像平面',f(a.elbow,'°'),f(b.elbow,'°')],['腕横向 · 画幅宽',f(a.wristX==null?null:a.wristX*100,'%'),f(b.wristX==null?null:b.wristX*100,'%')],['前臂旋前 / 旋后','未知','未知'],['腕屈伸 / 桡尺偏','未知','未知']];
 return table(rows,'指标')
}
function table(rows,h){return '<table class="tbl"><thead><tr><th>'+h+'</th><th class="tA">A · 蓝</th><th class="tB">B · 红</th></tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(t=>'<td>'+e(t)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'}
export function evidenceTable(athletes,hand){
 function describe(point){
   if(!point)return '缺失';
   if(point.source==='manual')return '人工校正';
   if(point.source==='model')return '姿态模型';
   if(point.source==='tracked'){
     const origin={manual:'人工点',model:'模型点'}[point.seedSource]??'起点类型未知';
     const frame=Number.isInteger(point.seedFrame)?'第 '+(point.seedFrame+1)+' 帧':'起始帧未知';
     return '光流 · '+origin+' · '+frame;
   }
   return '来源未知';
 }
 const rows=[['肩','Shoulder'],['肘','Elbow'],['腕','Wrist']].map(([name,key])=>[
   name,...['A','B'].map(id=>describe(athletes[id]?.points?.[hand+key]))
 ]);
 return table(rows,'比赛侧关节');
}
export function roleTable(role){return table(['biceps','brachioradialis','pronatorTeres','wristFlexors','fingerFlexors'].map(k=>[muscles[k][0],role.A[k]||'未知',role.B[k]||'未知']),'肌群 · 定性')}
export function drawChart(data,t,edits,hand,metric){
 const c=$('chart'),rect=c.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);if(w<2||h<2)return;
 if(c.width!==w||c.height!==h){c.width=w;c.height=h}
 const ctx=c.getContext('2d');ctx.clearRect(0,0,w,h);ctx.save();ctx.scale(dpr,dpr);
 const x0=27,y0=11,r=rect.width-10,b=rect.height-18;
 const max=metric==='elbow'?180:1;ctx.font='9px monospace';
 for(let i=0;i<4;i++){const y=y0+(b-y0)*i/3;ctx.strokeStyle='#293746';ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(r,y);ctx.stroke();ctx.fillStyle='#91a5ba';ctx.fillText(Math.round((1-i/3)*(metric==='elbow'?180:100)),2,y+3)}
 if(data){const duration=data.metadata.duration,aspect=data.metadata.width/data.metadata.height;
 for(const id of ['A','B']){ctx.strokeStyle=colors[id];ctx.lineWidth=1.6;ctx.beginPath();let connected=false,prev=-2;
 for(const frame of data.frames){const v=metrics({...frame.athletes?.[id]?.points,...edits[frame.i]?.[id]},hand,aspect)[metric];
 if(v==null){connected=false;continue}const x=x0+frame.t/duration*(r-x0),y=b-v/max*(b-y0);
 if(connected&&frame.i===prev+1)ctx.lineTo(x,y);else ctx.moveTo(x,y);connected=true;prev=frame.i}ctx.stroke()}
 const x=x0+t/duration*(r-x0);ctx.strokeStyle='#dae4f4';ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(x,y0);ctx.lineTo(x,b);ctx.stroke();ctx.fillStyle='#93a5bb';ctx.fillText('0 s',x0,b+14);ctx.fillText(duration.toFixed(1)+' s',r-30,b+14)}
 ctx.restore()
}

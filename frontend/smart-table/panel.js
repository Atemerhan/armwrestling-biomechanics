import {RATE,COUNT,SPAN,corners,labels,scenarios,replay,stimulus} from './simulation.mjs';
import {colors,cadSource} from './geometry.mjs';
import {surface,drawScene,drawTrace} from './render.mjs';
const el=id=>document.getElementById(id);
const option=(value,name)=>new Option(name,value);
for(const [key,name] of Object.entries(scenarios))el('scenario').add(option(key,name));
el('scenario').value='lift';
let data,index=420,playing=false,view='iso',start=0,animation=0;
function download(name,body,type){
  const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
for(const id of ['A','B']){
  const panel=document.createElement('div');panel.className='pad';panel.style.setProperty('--c',colors[id]);
  panel.innerHTML='<div class="line"><span class="who">'+id+' 侧肘垫</span><span class="state"></span></div><div class="numbers"><div><div class="value"></div><div class="xy"></div></div><canvas class="mini" aria-label="受力中心位置"></canvas></div><div class="cells"></div>';
  el('pads').append(panel);
}
function drawPad(panel,read,id){
  panel.querySelector('.value').innerHTML=Math.max(0,read.force).toFixed(1)+' <span>N</span>';
  panel.querySelector('.state').textContent=labels[read.status]??'信号确认中';
  panel.querySelector('.xy').textContent=read.x===null?'受力中心不可估计':'X '+read.x.toFixed(0)+' / Y '+read.y.toFixed(0)+' mm';
  panel.querySelector('.cells').innerHTML=read.values.map((n,k)=>'<span class="cell">F'+(k+1)+' '+n.toFixed(1)+'</span>').join('');
  const {ctx,w,h}=surface(panel.querySelector('canvas')),sz=Math.min(w,h)-8;
  ctx.translate(w/2,h/2);ctx.fillStyle='#e3ebe6';ctx.fillRect(-sz/2,-sz/2,sz,sz);
  ctx.strokeStyle=colors[id];ctx.strokeRect(-sz/2,-sz/2,sz,sz);
  corners.forEach(([x,y])=>{ctx.fillStyle='#6e8581';ctx.fillRect(x*SPAN*sz/178-1.5,-y*SPAN*sz/178-1.5,3,3);});
  if(read.x!==null){
    const x=read.x*sz/178,y=-read.y*sz/178;ctx.strokeStyle='#173b38';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);ctx.stroke();
  }
}
function paint(){
  const row=data.samples[index];
  el('time').value=index;el('clock').textContent=(index/RATE).toFixed(3)+' s';
  const side=el('side').value,tip=stimulus(el('scenario').value,index/RATE,side);
  const distance=89-Math.max(Math.abs(tip.tipX),Math.abs(tip.tipY));
  el('truth').textContent=side+' 侧预设肘尖 · 离垫高度 '+tip.tipHeight.toFixed(1)+' mm · '+(distance<0?'越出垫边 ':'距垫边 ')+Math.abs(distance).toFixed(1)+' mm';
  drawScene(el('scene'),view,side,row,tip);drawTrace(el('plot'),data,index);
  ['A','B'].forEach((id,k)=>drawPad(el('pads').children[k],row[id],id));
}
function pause(){cancelAnimationFrame(animation);playing=false;el('play').textContent='播放';}
function run(t){
  if(!playing)return;
  index=Math.min(COUNT-1,Math.floor((t-start)*RATE/1000));paint();
  if(index===COUNT-1)pause();else animation=requestAnimationFrame(run);
}
el('play').onclick=()=>{
  if(playing){pause();return;}
  if(index===COUNT-1)index=0;
  playing=true;start=performance.now()-index*1000/RATE;el('play').textContent='暂停';animation=requestAnimationFrame(run);
};
el('time').oninput=e=>{pause();index=Number(e.target.value);paint();};
function reset(){
  pause();data=replay(el('scenario').value,el('side').value);
  index=data.events.length?data.events[0].confirmed:420;
  const root=el('events');root.replaceChildren();
  if(!data.events.length){const msg=document.createElement('p');msg.className='empty';msg.textContent='本段未触发离垫或边缘受力提示。';root.append(msg);}
  for(const e of data.events){
    const b=document.createElement('button');b.className='event';b.textContent=e.side+' · '+labels[e.kind]+'　'+(e.start/RATE).toFixed(3)+'–'+(e.end/RATE).toFixed(3)+' s　'+((e.end-e.start)*1000/RATE)+' ms';
    b.title='定位到确认时刻';b.onclick=()=>{pause();index=e.confirmed;paint();};root.append(b);
  }
  paint();
}
function setView(v){
  view=v;
  for(const b of el('views').children)b.setAttribute('aria-pressed',String(b.dataset.view===view));
  el('caption').textContent=view==='layers'?'动作侧肘垫分层 · 金色为四个独立测力点':view==='top'?'右手布局 · 紫圈为预设肘尖，白点为受力中心':'紫圈为预设肘尖，白点为受力中心 · 桌面 914 × 660 mm';
  paint();
}
el('views').onclick=e=>{if(e.target.dataset.view)setView(e.target.dataset.view);};
el('scenario').onchange=el('side').onchange=reset;
el('cad').onclick=()=>download('smart-arm-table.scad',cadSource(),'text/plain');
el('csv').onclick=()=>{
  const keys=['F1_N','F2_N','F3_N','F4_N','sum_N','cop_x_mm','cop_y_mm','status'];
  const rows=[['scenario','target','seconds',...['A','B'].flatMap(id=>keys.map(k=>id+'_'+k))].join(',')];
  data.samples.forEach((row,i)=>{
    const fields=[el('scenario').value,el('side').value,(i/RATE).toFixed(3)];
    for(const id of ['A','B']){
      const r=row[id];fields.push(...[...r.values,r.force,r.x,r.y].map(n=>n===null?'':n.toFixed(3)),r.status);
    }
    rows.push(fields.join(','));
  });
  download('smart-table-'+el('scenario').value+'-'+el('side').value+'.csv',rows.join('\n')+'\n','text/csv');
};
reset();setView('iso');new ResizeObserver(paint).observe(document.querySelector('main'));

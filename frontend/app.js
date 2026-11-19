import {armLengths} from './arm-fit.js';
import {ArmScene,drawMuscleStudy,drawReprojection,fitTable} from './scene.js';
import {icon} from './icons.js';
import {clock,indexAt,frameAt,stateFor,roles,muscles,techniques,stages,annotationAt,escaped as esc} from './metrics.js';
import {$,layoutVideo,overlayPoints,angleTable,roleTable,evidenceTable,drawChart} from './views.js';
import {correctionSeeds,checkTrackingBase} from './propagation.js';
import {decodeFilmstrip} from './filmstrip.js';
import {packProject,unpackProject} from './project.js';
import {readVideoPTS} from './video-clock.js';

const v=$('video'),dlg=$('dialog'),scene=new ArmScene($('scene')),atlas=$('atlas'),layers={bones:true,muscles:true,deep:false};
const fresh=()=>({version:1,name:'',hand:'right',data:null,edits:{},notes:[],bookmarks:[],tables:{},grips:{},trim:[0,null],loop:false,sample:false});
let s=fresh(),media=null,objectURL=null,sequence=0,task=null,busy='',job=null,edit=null,t=0,thumbs=[],frameIndex=-1,atlasYaw=-.3,selected='biceps',activeTab=0;
let previewTask=null;
let mode=$('overlayMode').value,visibleNames=true,thumbFocus=-1;
const api=async(path,opts)=>{const r=await fetch(path,opts);if(!r.ok)throw Error('服务返回 '+r.status);return r.json()};
const fmt=n=>Number.isFinite(n)?n.toFixed(1):'—';
const nav=['同步重建','肌肉发力','关节运动','技术识别','力学分析','对比报告'];
const navIcons=['box','activity','axis-3d','scan-line','arrow-left-right','file-chart-column'];
$('nav').innerHTML=nav.map((n,i)=>'<button data-tab="'+i+'" class="'+(i?'':'active')+'">'+icon(navIcons[i])+n+'</button>').join('');
document.querySelectorAll('[data-ico]').forEach(el=>el.innerHTML=icon(el.dataset.ico));
$('muscle').innerHTML=Object.entries(muscles).map(([k,a])=>'<option value="'+k+'">'+a[0]+'</option>').join('');
function toast(msg){$('toast').textContent=msg;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{$('toast').textContent=''},4000)}
function modal(title,body,group='ANALYSIS WORKSPACE'){v.pause();$('dt').textContent=title;$('dk').textContent=group;$('db').innerHTML=body;if(!dlg.open)dlg.showModal()}
function btn(id,label){return '<button id="'+id+'">'+label+'</button>'}
const close=()=>dlg.close();$('close').onclick=close;dlg.addEventListener('click',e=>{if(e.target===dlg)close()});
function bind(id,fn){$(id).onclick=async(...args)=>{try{await fn(...args)}catch(e){toast(e.message)}}}
function download(blob,name){const el=document.createElement('a'),url=URL.createObjectURL(blob);el.href=url;el.download=name;el.click();setTimeout(()=>URL.revokeObjectURL(url),15000)}
function notifyProgress(msg){busy=msg;quality()}
function currentNotes(){return annotationAt(s.notes,t)}
function phaseRoles(){const r={A:{},B:{}};for(const a of currentNotes())Object.assign(r[a.athlete],roles(a.tags,a.phase));return r}
function quality(){
 const q=scene.quality(),f=stateFor(s.data,t,s.edits),count=['A','B'].reduce((n,id)=>n+['Shoulder','Elbow','Wrist'].filter(k=>f[id]?.points?.[s.hand+k]).length,0);
 $('quality').innerHTML='<b>'+icon('shield-check',13)+' 重建质量</b><span><i class="dot"></i> '+(v.readyState>=2?'已解码':'等候解码')+'</span><span>'+esc(busy||('竞赛侧关键点 '+count+' / 6'))+'</span><span>模型深度 '+q.modelDepth+' 点</span><span>平面估计 '+q.planar+' 点</span><span>独立回投误差 —</span><button class="bare" id="qualityMore">查看详情 ↗</button>';
 bind('qualityMore',qualityDialog)
}
function qualityDialog(){
 const q=scene.quality(), summary=s.data?.quality;
 const armCoverage=[summary?.directDualArmFrames,summary?.completeDualArmFrames,summary?.frameCount].every(Number.isInteger) && s.hand===s.data.hand
   ? '<br>整段双臂六点齐全　'+summary.completeDualArmFrames+' / '+summary.frameCount+' 帧（其中 '+summary.directDualArmFrames+' 帧六点均来自模型）' : '';
 modal('重建质量与证据','<p>'+esc(s.name)+'</p><p>时间来源　'+esc(s.data?.metadata.timestampSource||'仅浏览器播放时钟')+'<br>模型　'+esc(s.data?.model?.name||'未运行')+armCoverage+'<br>图谱　'+esc(q.anatomy)+'<br>当前帧人工点　'+q.manual+'<br>桌角拟合 RMS　'+fmt(q.tableResidualPx)+' px<br>人体独立回投误差　未知<br>接触约束　'+esc(q.contact.state)+'</p>'+evidenceTable(stateFor(s.data,t,s.edits),s.hand)+'<p>模型二维点和深度均为估计。人工点表示操作者在影像中标定的位置，光流点来自相邻画面跟踪，起点可以是人工点或模型点。单机位深度与个体肌腱形变仍待验证。</p><p>'+esc(s.data?.warnings?.join('；')||'')+'</p>','RECONSTRUCTION QUALITY')}
function updateAtlas(){
 const r=atlas.getBoundingClientRect();atlas.width=Math.max(1,r.width*2);atlas.height=Math.max(1,r.height*2);
 drawMuscleStudy(atlas.getContext('2d'),scene,selected,{yaw:atlasYaw,pitch:.2});$('atlasTag').textContent='图谱参考姿态';$('muscleEN').textContent=muscles[selected]?.[1]||selected
}
let lengthData,lengthHand,lengths;
function redraw(time=t,force=true){
 t=Math.max(0,Math.min(Number.isFinite(time)?time:0,v.duration||Infinity));
 const m=s.data?.metadata,aspect=(m?.width||v.videoWidth||16)/(m?.height||v.videoHeight||9);
 const index=m?indexAt(m.pts,t):-1;const same=index===frameIndex;frameIndex=index;
 $('current').textContent=$('framecode').textContent=clock(t);$('scrub').value=t;$('frameNum').textContent='FRAME '+(index<0?'—':String(index+1).padStart(4,'0'));
 if(!force&&same)return;
 const a=stateFor(s.data,t,s.edits),role=phaseRoles(),roleColors={A:{},B:{}};
 for(const id of ['A','B'])for(const [k,r] of Object.entries(role[id]))roleColors[id][k]=r.includes('稳定')?'#ffd270':r.includes('协同')?'#ef9569':'#eb726a';
 if(lengthData!==s.data||lengthHand!==s.hand){lengths=armLengths(s.data,s.hand);lengthData=s.data;lengthHand=s.hand}
 scene.setFrame(a,{aspect,lengths,hand:s.hand,roles:roleColors,contact:s.grips[index],table:s.tables[index]});
 const c=$('overlay'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);
 if(mode==='projection')drawReprojection(ctx,scene,{alpha:.52});
 if(mode==='points'&&visibleNames)overlayPoints(ctx,a,aspect,s.hand);
 const q=scene.quality();
 $('sceneHint').textContent=(q.fitted.length?q.fitted.join(' / ')+' 竞赛臂 · 约束估计':'肩肘腕数据不足 · 无可用臂链')+' ｜ '+q.table;

 $('angles').innerHTML=angleTable(a,s.hand,aspect);$('roles').innerHTML=roleTable(role);
 drawChart(s.data,t,s.edits,s.hand,$('trend').value);quality();
 const nextThumb=indexAt(thumbs.map(x=>x.t),t);
 if(thumbFocus!==nextThumb){thumbFocus=nextThumb;[...$('filmstrip').children].forEach((el,i)=>el.classList.toggle('selected',i===thumbFocus))}
}
function seek(time){if(!Number.isFinite(v.duration))return;edit=null;$('videoarea').classList.remove('editing');v.currentTime=Math.max(0,Math.min(v.duration-.00001,time));if(v.paused)redraw(v.currentTime)}
function step(delta){v.pause();const pts=s.data?.metadata.pts;if(!pts?.length){toast('逐帧定位需要已解析的显示时间戳');return}const i=Math.max(0,Math.min(pts.length-1,indexAt(pts,t)+delta));seek(pts[i]+.0001)}
function tick(time){
 const [start,end]=s.trim;if(!v.paused&&end!==null&&time>=end){if(s.loop){seek(start);return}v.pause();seek(end);return}
 redraw(time,false)
}
if('requestVideoFrameCallback'in v){const onFrame=(_,m)=>{if(!v.seeking)tick(m.mediaTime);v.requestVideoFrameCallback(onFrame)};v.requestVideoFrameCallback(onFrame)}
else v.addEventListener('timeupdate',()=>tick(v.currentTime));
v.addEventListener('seeked',()=>redraw(v.currentTime));v.addEventListener('loadedmetadata',()=>{layoutVideo(v);$('scrub').max=v.duration;$('end').textContent=clock(v.duration);redraw(v.currentTime)});
v.addEventListener('error',()=>toast('此浏览器无法解码该编码，请转为 H.264 MP4 后导入'));
for(const action of ['play','pause','ended'])v.addEventListener(action,()=>{const label=v.paused?'播放':'暂停';$('play').innerHTML=icon(v.paused?'play':'pause');$('play').setAttribute('aria-label',label);if(action==='ended'&&s.loop){seek(s.trim[0]);v.play().catch(e=>toast(e.message))}});
bind('play',()=>{if(!v.paused)return v.pause();if(v.ended||t<s.trim[0]||(s.trim[1]!=null&&t>=s.trim[1]-.001))seek(s.trim[0]);return v.play()});
bind('prev',()=>step(-1));bind('next',()=>step(1));$('scrub').oninput=e=>{v.pause();seek(+e.target.value)};
$('speed').onchange=e=>v.playbackRate=parseFloat(e.target.value);
$('view').onchange=e=>scene.setView(e.target.value);bind('resetView',()=>{scene.resetView();$('view').value='iso'});
bind('full',async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await $('space').requestFullscreen()});
$('overlayMode').onchange=e=>{mode=e.target.value;redraw()};$('trend').onchange=()=>{$('chartUnit').textContent=$('trend').value==='elbow'?'投影角度 / °':'画幅位置 / %';redraw()};
$('chart').onclick=e=>{const rect=e.target.getBoundingClientRect();seek((e.clientX-rect.left-27)/(rect.width-37)*v.duration)};
function muscleChange(){selected=$('muscle').value;scene.selectMuscle(selected,$('muscleAthlete').value);updateAtlas();redraw()}
$('muscle').onchange=muscleChange;$('muscleAthlete').onchange=muscleChange;
$('scene').addEventListener('musclepick',({detail})=>{if(muscles[detail.id]){$('muscle').value=detail.id;$('muscleAthlete').value=detail.athlete;muscleChange()}toast((muscles[detail.id]?.[0]||detail.id)+' · 图谱配准')});
atlas.onpointerdown=e=>atlas.setPointerCapture(e.pointerId);atlas.onpointermove=e=>{if(atlas.hasPointerCapture(e.pointerId)){atlasYaw+=e.movementX*.02;updateAtlas()}};atlas.onpointerup=e=>atlas.releasePointerCapture(e.pointerId);
function setThumbs(list){thumbs=list;thumbFocus=-2;$('filmstrip').innerHTML=list.map((item,i)=>'<button class="thumb" data-i="'+i+'" aria-label="定位 '+clock(item.t)+'">'+(item.url?'<img alt="" src="'+esc(item.url)+'">':'')+'<small>'+clock(item.t)+'</small></button>').join('');$('filmstrip').onclick=e=>{const el=e.target.closest('[data-i]');if(el){v.pause();seek(thumbs[+el.dataset.i].t)}}}
function marks(){const el=$('marks');el.className=s.bookmarks.length?'marks':'';el.innerHTML=s.bookmarks.map((n,i)=>'<button data-b="'+i+'">◆ '+clock(n.t)+'</button>').join('');el.onclick=e=>{if(e.target.dataset.b!==undefined)seek(s.bookmarks[+e.target.dataset.b].t)}}
bind('bookmark',()=>{if(!s.bookmarks.some(x=>Math.abs(x.t-t)<.001))s.bookmarks.push({t});marks();toast('已添加书签 '+clock(t))});
function sourceInfo(){const m=s.data?.metadata;$('assetName').textContent=s.sample?'DVIDS / 2–6 B-ROLL':s.name;$('hand').textContent=s.hand==='left'?'左手比赛':'右手比赛';$('sourceMeta').textContent=(m?.width||v.videoWidth||'—')+' × '+(m?.height||v.videoHeight||'—')+'　'+(m?.fps?m.fps.toFixed(2)+' FPS':'帧率未知')+'　'+(s.sample?'DVIDS 实拍样片':'本地视频')}
async function mount(blob,session){
 const rev=++sequence;previewTask?.abort();task?.abort();task=null;busy='';job=null;edit=null;t=0;frameIndex=-1;v.pause();s=session;media=blob;
 if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(blob);v.poster=s.sample?'./datasets/poster.jpg':'';v.src=objectURL;
 await new Promise((resolve,reject)=>{v.addEventListener('loadeddata',resolve,{once:true});v.addEventListener('error',()=>reject(Error('解码失败')),{once:true})});
 if(rev!==sequence)return;layoutVideo(v);marks();sourceInfo();setThumbs([]);
 if(s.sample){const list=await api('./datasets/thumbs.json');if(rev!==sequence)return;setThumbs(list.frames.map(x=>({t:x.t,url:'./datasets/'+x.file})))}
 else{
   const times=Array.from({length:6},(_,i)=>v.duration*i/6);
   setThumbs(times.map(t=>({t})));
   previewTask=new AbortController();
   decodeFilmstrip(objectURL,times,previewTask.signal).then(list=>{
     if(rev===sequence){setThumbs(list);redraw()}
   }).catch(error=>{if(rev===sequence)toast(error.message)})
 }
 seek(session.time??(s.sample?s.data.metadata.pts[110]+.001:0));redraw(v.currentTime)
}
async function sample(){const [blob,data]=await Promise.all([fetch('./datasets/bout.mp4').then(r=>{if(!r.ok)throw Error('样片读取失败');return r.blob()}),api('./datasets/bout-analysis.json')]);await mount(blob,{...fresh(),name:'Arm Wrestling with 2/6 · B-Roll',sample:true,data})}
async function awaitJob(id,ctl,label){
 let status;
 do{
   ctl.signal.throwIfAborted();
   status=await api('./api/jobs/'+id,{signal:ctl.signal});
   if(!['queued','processing'].includes(status.status))break;
   notifyProgress(label+' '+(status.done||0)+' / '+(status.total||'…'));
   await new Promise(resolve=>setTimeout(resolve,350));
 }while(true);
 if(status.error||status.status==='failed')throw Error(status.error||'分析失败');
 return api('./api/jobs/'+id+'/analysis',{signal:ctl.signal})
}
async function createJob(file,ctl){
 const hand=s.hand;
 const form=new FormData();form.append('file',file,s.sample?'bout.mp4':s.name);
 const result=await api('./api/jobs?hand='+hand,{method:'POST',body:form,signal:ctl.signal});
 ctl.signal.throwIfAborted();
 return {id:result.id,hand}
}
function currentSeeds(){return correctionSeeds(s.data?.seeds,s.edits)}
async function applySeeds(id,seeds,ctl){
 await api('./api/jobs/'+id+'/seeds',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify(seeds),signal:ctl.signal});
 return awaitJob(id,ctl,'双向光流追踪')
}
async function propagateCorrections(seeds=currentSeeds(),removing=false){
 if(task)throw Error('请等待当前分析完成');
 if(!removing&&!seeds.length)throw Error('请先标记一个可见关节');
 const ctl=new AbortController(), rev=sequence;
 task=ctl;close();
 try{
   const h=await api('./api/health',{signal:ctl.signal}).catch(()=>null);
   if(h?.status!=='ok')throw Error('跨帧追踪需要本地服务，请运行 python run.py 打开项目');
   if(!job || job.hand!==s.hand){
     const candidate=await createJob(media,ctl);
     const base=await awaitJob(candidate.id,ctl,'准备原视频');
     checkTrackingBase(s.data,base);
     job=candidate;
   }
   const data=await applySeeds(job.id,seeds,ctl);
   if(rev!==sequence)return;
   s.data=data;s.edits={};sourceInfo();redraw();toast(removing?'已撤回该帧关节校正并重新追踪':'已更新关键帧及邻近画面的追踪结果')
 }catch(e){if(!ctl.signal.aborted)toast(e.message)}
 finally{if(task===ctl){task=null;notifyProgress('')}}
}
async function runAnalysis(file){
 const rev=sequence;task?.abort();const ctl=new AbortController();task=ctl;notifyProgress('正在读取帧索引');
 try{
   let server=false;
   try{const h=await api('./api/health',{signal:ctl.signal});server=h.status==='ok'}catch{}
   const seeds=currentSeeds();
   let result;
   if(server){
     const candidate=await createJob(file,ctl);
     result=await awaitJob(candidate.id,ctl,'后端逐帧分析');
     if(seeds.length){
       checkTrackingBase(s.data,result);
       result=await applySeeds(candidate.id,seeds,ctl);
     }
     job=candidate;
   }else{
     if(seeds.length)throw Error('保留关键帧并重新追踪需要本地分析服务，当前项目已保留');
     const {analyzeVideo}=await import('./detector.js');
     result=await analyzeVideo(file,{signal:ctl.signal,hand:s.hand,onProgress:p=>{if(rev===sequence&&p.done%3===0)notifyProgress(p.status+' '+p.done+'/'+p.total)}})
   }
   if(rev!==sequence||ctl.signal.aborted)return;s.data=result;s.edits={};notifyProgress('');sourceInfo();redraw();toast('分析完成，建议回看身份与遮挡帧')
 }catch(e){if(rev!==sequence||ctl.signal.aborted)return;notifyProgress('分析未完成');toast(e.message);s.failure=e.message;redraw()}finally{if(task===ctl)task=null}
}
bind('upload',()=>$('vidInput').click());$('vidInput').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{await mount(file,{...fresh(),hand:s.hand,name:file.name});const rev=sequence,pts=await readVideoPTS(file);if(rev!==sequence)return;if(pts?.length){s.data={metadata:{width:v.videoWidth,height:v.videoHeight,duration:v.duration,pts,fps:pts.length>1?(pts.length-1)/(pts.at(-1)-pts[0]):null,timestampSource:'MP4 presentation table'},frames:pts.map((t,i)=>({t,i,athletes:{}}))};sourceInfo()}await runAnalysis(file)}catch(err){toast(err.message)}};
$('projInput').onchange=async e=>{try{const f=e.target.files[0];if(f){const {session,media}=await unpackProject(f);await mount(media,session);toast('项目和视频校验通过')}}catch(err){toast(err.message)}finally{e.target.value=''}};
function files(){modal('视频与项目','<p>当前视频　'+esc(s.name)+'</p>'+btn('newvid','导入比赛视频')+btn('opens','打开 .armproject')+btn('reloadSample','打开实拍样片')+btn('repeatAnalysis','重新自动分析')+'<p>导入 MP4、MOV 或 WebM。可解码格式取决于浏览器。本地服务通过 FFmpeg 获取精确显示时间戳。</p>','FILE MANAGER');bind('newvid',()=>{close();$('vidInput').click()});bind('opens',()=>{close();$('projInput').click()});bind('reloadSample',()=>{close();return sample()});bind('repeatAnalysis',()=>{close();return runAnalysis(media)})}
bind('files',files);
function settings(){if(task){toast('请等待当前分析完成');return}modal('工作台设置','<label>比赛用手<select id="setHand"><option value="right">右手比赛</option><option value="left">左手比赛</option></select></label><label><input type="checkbox" id="showNames"> 绘制关键点与二维角标</label>'+btn('applySettings','应用设置'),'WORKSPACE SETTINGS');$('setHand').value=s.hand;$('showNames').checked=visibleNames;bind('applySettings',()=>{s.hand=$('setHand').value;visibleNames=$('showNames').checked;sourceInfo();redraw();close()})}
bind('settings',settings);bind('hand',settings);
bind('layers',()=>{modal('解剖图层',Object.entries({bones:'骨骼与关节点',muscles:'浅层肌肉',deep:'深层肌肉'}).map(([k,n])=>'<label><input data-layer="'+k+'" type="checkbox" '+(layers[k]?'checked':'')+'> '+n+'</label>').join('')+'<p>独立肌腱、透明皮肤以及完整躯干网格尚未实现。图谱随可用关节点配准。</p>','ANATOMICAL LAYERS');$('db').onchange=e=>{if(e.target.dataset.layer){layers[e.target.dataset.layer]=e.target.checked;scene.setLayers(layers);redraw()}}});
bind('clip',()=>{modal('片段裁剪与循环','<label>入点（秒） <input type="number" step=".001" id="in" value="'+s.trim[0]+'"></label><label>出点（秒） <input type="number" step=".001" id="out" value="'+(s.trim[1]??v.duration)+'"></label><label><input type="checkbox" id="loop" '+(s.loop?'checked':'')+'> 循环此片段</label>'+btn('applyTrim','应用片段')+btn('resetTrim','恢复全场'),'PLAYBACK RANGE');bind('applyTrim',()=>{const a=+$('in').value,b=+$('out').value;if(!(a>=0&&b>a&&b<=v.duration+.00001))throw Error('请输入有效的起止时间');s.trim=[a,b];s.loop=$('loop').checked;seek(a);close()});bind('resetTrim',()=>{s.trim=[0,null];s.loop=false;close()})});
const joints=['nose','rightShoulder','rightElbow','rightWrist','leftShoulder','leftElbow','leftWrist','rightHip','leftHip'];
function correction(){
 if(task){toast('请等待当前分析完成');return}
 if(frameIndex<0||!frameAt(s.data,t)){toast('此帧缺少时间索引，请完成视频解码');return}
 modal('人工校正 · '+clock(t),'<p>选择运动员与关节，再点击画面中的实际位置。取点后可将校正沿视频向前、向后追踪。</p><label>运动员 <select id="who"><option>A</option><option>B</option></select></label><label>关节 <select id="joint">'+joints.map((k,i)=>'<option value="'+k+'">'+['鼻尖','右肩','右肘','右腕','左肩','左肘','左腕','右髋','左髋'][i]+'</option>').join('')+'</select></label>'+btn('markP','在视频上取点')+btn('propagateP','追踪已标记的关节')+btn('tableP','标定此帧桌面四角')+btn('gripP','标记抓握接触')+btn('releaseP','标记松手')+btn('clearP','撤销本帧新增修正')+btn('removeSeed','撤回本帧已追踪的关节校正'),'KEYFRAME EDITOR');
 bind('propagateP',()=>propagateCorrections());
 const remove=$('removeSeed');
 remove.disabled=!s.data?.seeds?.some(seed=>seed.frame===frameIndex);
 bind('removeSeed',()=>propagateCorrections(currentSeeds().filter(seed=>seed.frame!==frameIndex),true));
 $('joint').value=s.hand+'Wrist';
 const armEdit=obj=>{edit={...obj,index:frameIndex};close();$('videoarea').classList.add('editing');toast(obj.type==='table'?'依次点击近左、近右、远右、远左桌角':'点击目标关节位置')};
 bind('markP',()=>armEdit({type:'point',who:$('who').value,key:$('joint').value}));bind('tableP',()=>armEdit({type:'table',corners:[]}));
 for(const [id,val] of [['gripP','grip'],['releaseP','release']])bind(id,()=>{s.grips[frameIndex]=val;close();redraw()});
 bind('clearP',()=>{delete s.edits[frameIndex];delete s.tables[frameIndex];delete s.grips[frameIndex];close();redraw()})
}
bind('calibrate',correction);
$('videoarea').onclick=e=>{if(!edit||edit.index!==frameIndex)return;const rect=$('videoarea').getBoundingClientRect(),p={x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height};
 if(edit.type==='table'){edit.corners.push(p);if(edit.corners.length<4){toast('已取 '+edit.corners.length+' / 4 个桌角');return}const table={corners:edit.corners,width:v.videoWidth,height:v.videoHeight};if(fitTable(table,v.videoWidth/v.videoHeight))s.tables[frameIndex]=table;else toast('桌角顺序或面积无效，请重标')}
 else{const row=s.edits[frameIndex]??={};(row[edit.who]??={})[edit.key]={...p,z:null,source:'manual',score:null}}
 edit=null;$('videoarea').classList.remove('editing');redraw()
};
function technique(){
 const entries=currentNotes();modal('技术特征与阶段','<p>记录此刻开始的技术推断。发力方向可与 Hook、Toproll、Press 并存。自动技术分类尚未验证。</p><label>运动员 <select id="ath"><option>A</option><option>B</option></select></label><label>阶段 <select id="phase"><option>Unknown</option>'+stages.map(x=>'<option>'+x+'</option>').join('')+'</select></label><div>'+techniques.map(x=>'<label style="display:inline-block;margin:3px 6px"><input type="checkbox" value="'+x+'" class="tech"> '+x+'</label>').join('')+'</div><label>结束时间（秒） <input id="until" type="number" step=".001" value="'+Math.min(v.duration,t+1).toFixed(3)+'"></label>'+btn('saveTech','保存此区间')+'<p>本帧已有记录　'+esc(entries.map(a=>a.athlete+' '+a.phase+' '+a.tags.join(' + ')).join(' / ')||'Unknown')+'</p>','TECHNIQUE REVIEW');
 bind('saveTech',()=>{const end=+$('until').value;if(!(end>t&&end<=v.duration+.001))throw Error('区间终点超出视频或早于起点');s.notes.push({athlete:$('ath').value,phase:$('phase').value,tags:[...document.querySelectorAll('.tech:checked')].map(el=>el.value),start:t,end,evidence:'manual_technical_inference'});close();redraw()})
}
function report(){return {project:s.name,time:t,hand:s.hand,dimensions:[v.videoWidth,v.videoHeight],frames:s.data?.metadata.pts.length??0,model:s.data?.model??null,analysisQuality:s.data?.quality??null,currentFrame:stateFor(s.data,t,s.edits),quality:scene.quality(),manualFrames:currentSeeds().map(seed=>seed.frame),annotations:s.notes,bookmarks:s.bookmarks,clip:s.trim,limits:'Single-view estimates; no measured EMG, force, torque or anatomical 3D accuracy.'}}
function reportHtml(){return '<!doctype html><meta charset="utf-8"><title>腕力比赛分析报告</title><style>body{font:16px system-ui;max-width:800px;margin:40px auto;color:#182536}td,th{padding:8px;border-bottom:1px solid #ddd}table{width:100%}p{line-height:1.65}</style><h1>腕力比赛分析报告</h1><p>'+esc(s.name)+' · '+clock(t)+' / '+clock(v.duration)+'</p>'+angleTable(stateFor(s.data,t,s.edits),s.hand,v.videoWidth/v.videoHeight)+'<h2>本帧关键点来源</h2>'+evidenceTable(stateFor(s.data,t,s.edits),s.hand)+'<p>关节夹角由二维图像坐标计算。肌肉角色来自人工技术标签和定性规则。无实测肌电、测力、三维真值。</p><h2>阶段与技术标注</h2>'+s.notes.map(n=>'<p>'+clock(n.start)+' – '+clock(n.end)+'　'+esc(n.athlete+' '+n.phase+' '+n.tags.join(' + '))+' · 技术推断</p>').join('')+'<h2>重建记录</h2><p>模型 '+esc(s.data?.model?.name||'未运行')+'；索引帧 '+(s.data?.metadata.pts.length||0)+'；含人工关节校正 '+currentSeeds().length+' 帧。独立三维回投误差未知。</p>'}
function exportMenu(){modal('导出与保存','<p>项目包含原始视频、分析帧、人工修正、桌面标定、技术标签和书签，可完整重新打开。</p>'+btn('saveProject','保存完整项目')+btn('savePic','导出 1920 × 1080 三维截图')+btn('saveReport','导出可打印分析报告')+btn('saveJSON','导出当前帧数据 JSON'),'EXPORT');bind('saveProject',async()=>{download(await packProject({...s,time:t},media),'bout.armproject');toast('已生成可重新打开的项目')});bind('savePic',async()=>download(await scene.screenshot(),'frame-'+frameIndex+'.png'));bind('saveReport',()=>download(new Blob([reportHtml()],{type:'text/html;charset=utf-8'}),'比赛分析报告.html'));bind('saveJSON',()=>download(new Blob([JSON.stringify(report(),null,2)],{type:'application/json'}),'frame-analysis.json'))}
bind('export',exportMenu);
function muscleInfo(){modal('肌群功能分析','<p>'+esc(muscles[selected][0]+' · '+muscles[selected][1])+'</p><p>'+esc(muscles[selected][2])+'</p><p>在技术识别中标记当前选手的动作区间，即可查看对应的功能候选。僵持区间也可标记稳定与握持。当前无实测 EMG。</p>'+btn('tagRole','标记技术区间'),'MUSCLE FUNCTION');bind('tagRole',technique)}
bind('muscleInfo',muscleInfo);
$('nav').onclick=e=>{const tab=e.target.closest('[data-tab]');if(!tab)return;activeTab=+tab.dataset.tab;document.querySelectorAll('[data-tab]').forEach(el=>el.classList.toggle('active',el===tab));
 [()=>{window.scrollTo({top:0,behavior:'smooth'})},muscleInfo,()=>modal('关节运动 · '+clock(t),$('angles').innerHTML+'<p>肘夹角取肩、肘、腕在原始画幅上的三点计算。</p>','JOINT KINEMATICS'),technique,()=>modal('力学分析','<p>当前握持状态　'+esc(scene.quality().contact.state)+'</p><p>当前方向标签　'+esc(currentNotes().flatMap(a=>a.tags.filter(x=>x.includes('Pressure'))).join(' / ')||'未知')+'</p><p>外力、反作用力、力矩与 EMG 缺乏同步测量，数值未知。</p>'+btn('forceTag','标注发力方向'),'MECHANICS'),exportMenu][activeTab]();if($('forceTag'))bind('forceTag',technique)};
dlg.addEventListener('close',()=>{document.querySelectorAll('[data-tab]').forEach(el=>el.classList.toggle('active',+el.dataset.tab===0))});
bind('credit',()=>modal('素材与模型来源','<p>Arm Wrestling with 2/6 B-Roll · 2024-07-25 · Camp Lejeune。U.S. Marine Corps video by Lance Cpl. Alexander Peterson, 2nd Marine Division, via DVIDS. VIRIN 240725-M-FL591-1001.</p><p><a href="https://www.dvidshub.net/video/931850/arm-wrestling-with-2-6-b-roll" target="_blank" rel="noopener">DVIDS 原片与公有领域说明 ↗</a></p><p>The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.</p><p>BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. 模型经过简化、分组与图谱配准。</p><p><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noopener">图谱许可 ↗</a></p>','ASSET PROVENANCE'));
window.addEventListener('resize',()=>{layoutVideo(v);updateAtlas();redraw()});
document.addEventListener('keydown',e=>{if(dlg.open||['INPUT','SELECT','BUTTON'].includes(document.activeElement?.tagName))return;if(e.code==='Space'){e.preventDefault();$('play').click()}if(e.code==='ArrowRight')step(1);if(e.code==='ArrowLeft')step(-1)});
scene.setLayers(layers);scene.ready.then(()=>{updateAtlas();redraw()});sample().catch(e=>toast(e.message));

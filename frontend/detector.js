// Browser-local inference on decoded images. Keep container timestamps; never fill missing observations.
import {readVideoPTS} from './video-clock.js';
const vendor=new URL('./vendor/mediapipe/',import.meta.url);
const cdn='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/';
const weights='https://storage.googleapis.com/mediapipe-models/';
const names={0:'nose',11:'leftShoulder',12:'rightShoulder',13:'leftElbow',14:'rightElbow',15:'leftWrist',16:'rightWrist',17:'leftPinky',18:'rightPinky',19:'leftIndex',20:'rightIndex',21:'leftThumb',22:'rightThumb',23:'leftHip',24:'rightHip',25:'leftKnee',26:'rightKnee',27:'leftAnkle',28:'rightAnkle'};
function describe(lm){
 const points={};
 for(const [i,k] of Object.entries(names)){const p=lm[i];if(p && p.visibility>=.55 && p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1)points[k]={x:p.x,y:p.y,z:p.z,score:p.visibility,source:'model'}}
 const torso=['leftShoulder','rightShoulder','leftHip','rightHip'].map(k=>points[k]).filter(Boolean);
 if(torso.length<2)return null;
 const xs=lm.map(p=>p.x),ys=lm.map(p=>p.y);
 return {points,hands:{},cx:torso.reduce((v,p)=>v+p.x,0)/torso.length,cy:torso.reduce((v,p)=>v+p.y,0)/torso.length,area:(Math.min(1,Math.max(...xs))-Math.max(0,Math.min(...xs)))*(Math.min(1,Math.max(...ys))-Math.max(0,Math.min(...ys)))}
}
export function associate(candidates,prev,t){
 const pool=candidates.filter(Boolean).sort((a,b)=>b.area-a.area), out={};
 if(!prev.size){
   if(pool.length<2 || (pool[2]&&pool[2].area>pool[1].area*.88))return out;
   const pair=pool.slice(0,2).sort((a,b)=>a.cx-b.cx);if(pair[1].cx-pair[0].cx<.05)return out;
   out.A=pair[0];out.B=pair[1]
 }else{
   const pairs=[];
   for(const [id,p] of prev)for(const c of pool){
     const dt=t-p.t,d=Math.hypot(c.cx-p.cx,c.cy-p.cy);
     if(dt>=0&&dt<2.0&&d<Math.min(.27,.085+.55*dt))pairs.push({id,c,d})
   }
   for(const a of pairs)if(!pairs.some(b=>b!==a&&(a.id===b.id||a.c===b.c)&&b.d<a.d+.02))out[a.id]=a.c
 }
 for(const [id,c] of Object.entries(out)){prev.set(id,{cx:c.cx,cy:c.cy,t});out[id]={points:c.points,hands:{}}}
 return out
}
function attachHands(athletes,hands,aspect){
 const pairs=[];
 for(const [id,a] of Object.entries(athletes))for(const side of ['left','right']){
   const w=a.points[side+'Wrist'];if(!w)continue;
   hands.forEach((h,i)=>{const d=Math.hypot(w.x-h[0].x,(w.y-h[0].y)/aspect);if(d<.08)pairs.push({id,side,i,d})})
 }
 for(const p of pairs){if(pairs.some(q=>q!==p&&(p.i===q.i||(p.id===q.id&&p.side===q.side))&&q.d<p.d+.015))continue;
 athletes[p.id].hands[p.side]=hands[p.i].map(({x,y,z})=>({x,y,z,source:'model_hand'}))}
}
function waitEvent(el,name,act,signal){
 return new Promise((resolve,reject)=>{
   const ctrl=new AbortController();const stop=(fn,val)=>{clearTimeout(timer);ctrl.abort();signal?.removeEventListener('abort',abort);fn(val)};
   const abort=()=>stop(reject,new DOMException('已中止','AbortError'));
   const timer=setTimeout(()=>stop(reject,new Error('视频解码超时')),20000);
   el.addEventListener(name,e=>stop(resolve,e),{once:true,signal:ctrl.signal});
   el.addEventListener('error',()=>stop(reject,new Error('浏览器无法解码此视频，请转为 H.264 MP4')),{once:true,signal:ctrl.signal});
   signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();else act()
 })
}
export async function analyzeVideo(file,{hand='right',signal,onProgress=()=>{},pts=null}={}){
 const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
 const src=URL.createObjectURL(file);let pose,handModel;
 try{
   await waitEvent(v,'loadeddata',()=>{v.src=src},signal);
   pts=pts??await readVideoPTS(file);
   if(!pts?.length)throw new Error('此容器需要本地 FFmpeg 读取逐帧时间戳；请使用本地服务导入。');
   onProgress({status:'加载姿态与手部模型',done:0,total:pts.length});
   const local=await fetch(new URL('runtime.json',vendor)).then(r=>r.headers.get('content-type')?.includes('json')&&r.ok).catch(()=>false);
   const base=local?vendor.href:cdn;
   const {FilesetResolver,PoseLandmarker,HandLandmarker}=await import(base+'vision_bundle.mjs');
   const fs=await FilesetResolver.forVisionTasks(base+'wasm');
   const model=(n)=>local?base+'models/'+n+'.task':weights+(n==='pose_landmarker_lite'?'pose_landmarker/pose_landmarker_lite':'hand_landmarker/hand_landmarker')+'/float16/1/'+n+'.task';
   pose=await PoseLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:model('pose_landmarker_lite'),delegate:'CPU'},runningMode:'VIDEO',numPoses:4});
   const warnings=[];try{handModel=await HandLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:model('hand_landmarker'),delegate:'CPU'},runningMode:'VIDEO',numHands:4})}catch(e){warnings.push('手部检测不可用 '+e.message)}
   const frames=[],prev=new Map(),w=v.videoWidth,h=v.videoHeight;
   for(let i=0;i<pts.length;i++){
     signal?.throwIfAborted();
     const t=pts[i],next=pts[i+1]??v.duration,target=Math.min(v.duration-.00001,t+Math.max(0,next-t)*.45);
     if(Math.abs(v.currentTime-target)>.000001)await waitEvent(v,'seeked',()=>{v.currentTime=target},signal);
     const people=pose.detectForVideo(v,t*1000).landmarks.map(describe);
     const athletes=associate(people,prev,t);
     if(handModel&&Object.keys(athletes).length)attachHands(athletes,handModel.detectForVideo(v,t*1000).landmarks,w/h);
     frames.push({i,t,athletes});onProgress({done:i+1,total:pts.length,status:'逐帧分析'});
     if(i%4===0)await new Promise(r=>setTimeout(r,0))
   }
   return {schema:1,hand,metadata:{pts,width:w,height:h,duration:v.duration,videoEnd:Math.min(v.duration,pts.at(-1)+(pts.at(-1)-pts.at(-2)||0)),fps:pts.length>1?(pts.length-1)/(pts.at(-1)-pts[0]):null,timestampSource:'MP4 presentation table',frameCount:pts.length},frames,model:{name:'MediaPipe Tasks Vision 0.10.14 / CPU'},warnings}
 }finally{pose?.close();handModel?.close();v.removeAttribute('src');v.load();URL.revokeObjectURL(src)}
}

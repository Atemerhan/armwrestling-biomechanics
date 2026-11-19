// Decode small previews on a separate video element so inspection cannot move the master clock.
function mediaEvent(video,event,signal,action){
  return new Promise((resolve,reject)=>{
    const listeners=new AbortController();
    const finish=(error)=>{
      clearTimeout(timer);
      listeners.abort();
      signal.removeEventListener('abort',cancel);
      if(error)reject(error);else resolve();
    };
    const cancel=()=>finish(new DOMException('已切换项目','AbortError'));
    const timer=setTimeout(()=>finish(new Error('缩略图解码超时')),10000);
    video.addEventListener(event,()=>finish(),{once:true,signal:listeners.signal});
    video.addEventListener('error',()=>finish(new Error('缩略图解码失败')),{once:true,signal:listeners.signal});
    signal.addEventListener('abort',cancel,{once:true});
    if(signal.aborted)cancel();else action();
  });
}
export async function decodeFilmstrip(source,times,signal){
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.preload='auto';
  try{
    await mediaEvent(video,'loadeddata',signal,()=>{video.src=source});
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(200*video.videoWidth/Math.max(video.videoWidth,video.videoHeight)));
    canvas.height=Math.max(1,Math.round(canvas.width*video.videoHeight/video.videoWidth));
    const ctx=canvas.getContext('2d'), previews=[];
    for(const t of times){
      signal.throwIfAborted();
      if(Math.abs(video.currentTime-t)>.000001)
        await mediaEvent(video,'seeked',signal,()=>{video.currentTime=t});
      ctx.drawImage(video,0,0,canvas.width,canvas.height);
      previews.push({t,url:canvas.toDataURL('image/jpeg',.8)});
    }
    return previews;
  }finally{video.removeAttribute('src');video.load()}
}

// One portable file contains the exact original bytes, frame data and all manual edits.
const magic='ARMLAB01';
export async function digest(blob){
 const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')
}
export async function packProject(session,media){
 const json=new TextEncoder().encode(JSON.stringify({...session,mediaHash:await digest(media),type:media.type},(k,v)=>k==='_byIndex'?undefined:v));
 const head=new Uint8Array(12);head.set(new TextEncoder().encode(magic));new DataView(head.buffer).setUint32(8,json.length);
 return new Blob([head,json,media],{type:'application/octet-stream'})
}
export async function unpackProject(file){
 const head=await file.slice(0,12).arrayBuffer();
 if(head.byteLength!==12||new TextDecoder().decode(head.slice(0,8))!==magic)throw Error('不支持的项目格式');
 const len=new DataView(head).getUint32(8);if(len<2||12+len>=file.size)throw Error('项目文件不完整');
 const session=JSON.parse(await file.slice(12,12+len).text());
 if(session.version!==1||!['left','right'].includes(session.hand))throw Error('无效项目参数');
 const media=file.slice(12+len,file.size,session.type);
 if(await digest(media)!==session.mediaHash)throw Error('原视频校验失败');
 const data=session.data;
 if(data){
   const pts=data.metadata?.pts;
   if(!Array.isArray(pts)||!Array.isArray(data.frames)||
      pts.some((t,i)=>!Number.isFinite(t)||(i>0&&t<=pts[i-1])))throw Error('分析帧索引无效');
   const seen=new Set();
   for(const frame of data.frames){
     if(!Number.isInteger(frame?.i)||frame.i<0||frame.i>=pts.length||seen.has(frame.i)||
        !Number.isFinite(frame.t)||Math.abs(pts[frame.i]-frame.t)>.002)throw Error('分析帧与原视频时间索引不一致');
     seen.add(frame.i);
   }
   if(data.metadata.sha256 && data.metadata.sha256!==session.mediaHash)throw Error('分析数据与原视频不匹配');
 }
 return {session,media}
}

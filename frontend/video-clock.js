// Read an unfragmented video sample table. Unsupported timing structures fall back
// to actual presentation callbacks or FFprobe; an average FPS never drives lookup.
const code = (view, start) => String.fromCharCode(...[0,1,2,3].map(d => view.getUint8(start+d)));
function boxes(view, from, end) {
  const out = [];
  for (let pos=from; pos+8<=end;) {
    const type = code(view,pos+4);
    let size=view.getUint32(pos), header=8;
    if (size===1) { size=Number(view.getBigUint64(pos+8)); header=16; }
    if (size===0) size=end-pos;
    if (size<header || !Number.isSafeInteger(size) || pos+size>end) throw new Error('Invalid media box');
    out.push({type,start:pos+header,end:pos+size}); pos+=size;
  }
  return out;
}
function child(view, box, type) {return boxes(view,box.start,box.end).find(elem=>elem.type===type);}
function scale(view, header) {return view.getUint32(header.start+(view.getUint8(header.start)===1?20:12));}
function entries(view, box, signed=false) {
  const count=view.getUint32(box.start+4);
  if(box.start+8+count*8>box.end) throw new Error('Incomplete timing table');
  const values=[];
  for(let i=0;i<count;i++) {
    const off=box.start+8+i*8, n=view.getUint32(off), value=signed?view.getInt32(off+4):view.getUint32(off+4);
    if(n>2000000-values.length) throw new Error('Timing index exceeds browser limit');
    for(let k=0;k<n;k++) values.push(value);
  }
  return values;
}
export function readVideoTrack(moov) {
  const v=new DataView(moov), root={start:0,end:v.byteLength};
  const movie=child(v,root,'mvhd');
  if(!movie || child(v,root,'mvex')) return null;
  for(const track of boxes(v,0,v.byteLength).filter(b=>b.type==='trak')) {
    const media=child(v,track,'mdia'), hd=child(v,media,'hdlr');
    if(code(v,hd.start+8)!=='vide')continue;
    const unit=scale(v,child(v,media,'mdhd'));
    const table=child(v,child(v,media,'minf'),'stbl'), stts=child(v,table,'stts');
    if(!stts || unit<=0)return null;
    const runs=entries(v,stts),ctts=child(v,table,'ctts');
    const offsets=ctts?entries(v,ctts,v.getUint8(ctts.start)===1):null;
    if(!runs.length || (offsets && offsets.length!==runs.length))return null;
    let mediaStart=0, emptySeconds=0, segmentEnd=Infinity;
    const ed=child(v,track,'edts'), elst=ed&&child(v,ed,'elst');
    if(elst) {
      const big=v.getUint8(elst.start)!==0, count=v.getUint32(elst.start+4);
      let consumed=false;
      for(let k=0;k<count;k++) {
        const p=elst.start+8+k*(big?20:12);
        const duration=big?Number(v.getBigUint64(p)):v.getUint32(p);
        const start=big?Number(v.getBigInt64(p+8)):v.getInt32(p+4);
        const rate=v.getInt32(p+(big?16:8));
        if (start===-1 && !consumed) emptySeconds+=duration/scale(v,movie);
        else if(start>=0 && !consumed && rate===65536) {
          mediaStart=start;segmentEnd=emptySeconds+duration/scale(v,movie);consumed=true;
        }else return null;
      }
      if(!consumed)return null;
    }
    let dts=0;
    return runs.map((duration,i)=>{
      const pts=(dts+(offsets?.[i]??0)-mediaStart)/unit+emptySeconds;
      dts+=duration;return pts;
    }).filter(t=>t>=0 && t<segmentEnd).sort((a,b)=>a-b);
  }
  return null;
}
export async function readVideoPTS(blob) {
  if(!(blob instanceof Blob))return null;
  try{
    for(let pos=0;pos+8<=blob.size;) {
      const h=new DataView(await blob.slice(pos,pos+16).arrayBuffer());
      let size=h.getUint32(0),header=8;
      if(size===1){size=Number(h.getBigUint64(8));header=16;}
      if(!size)size=blob.size-pos;
      if(size<header || pos+size>blob.size || !Number.isSafeInteger(size))return null;
      if(code(h,4)==='moov'){
        if(size>64*1024*1024)return null;
        return readVideoTrack(await blob.slice(pos+header,pos+size).arrayBuffer());
      }
      pos+=size;
    }
  }catch{return null;}
  return null;
}

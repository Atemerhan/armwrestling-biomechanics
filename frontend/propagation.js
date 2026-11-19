// Saved automatic analyses may already contain correction seeds. Local edits override a single joint.
export function correctionSeeds(existing, edits) {
  const rows=new Map();
  function add(frame,actor,points) {
    if (!rows.has(frame)) rows.set(frame,{frame,athletes:{}});
    const athletes=rows.get(frame).athletes;
    const person=athletes[actor]??={points:{}};
    Object.assign(person.points,points);
  }
  for (const {frame,athletes} of existing??[])
    for (const [actor,p] of Object.entries(athletes)) add(frame,actor,p.points);
  for (const [i,athletes] of Object.entries(edits))
    for (const [actor,points] of Object.entries(athletes)) add(Number(i),actor,points);
  return [...rows.values()].sort((a,b)=>a.frame-b.frame);
}

export function checkTrackingBase(saved, automatic) {
  if (!saved) return;
  const a=saved.metadata, b=automatic.metadata;
  if (a.width!==b.width || a.height!==b.height ||
      (a.sha256 && b.sha256 && a.sha256!==b.sha256) ||
      a.pts.length!==b.pts.length || a.pts.some((t,i)=>Math.abs(t-b.pts[i])>.002)) {
    throw Error('原视频或帧索引不同，已保留当前项目');
  }
  if (saved.model && !automatic.model) {
    throw Error('本地姿态模型未就绪，已保留已有重建。请安装模型后重试');
  }
}

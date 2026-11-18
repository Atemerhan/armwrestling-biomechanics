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

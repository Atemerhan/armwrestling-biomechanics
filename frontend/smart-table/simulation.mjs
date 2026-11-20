// Each pad has four vertical reactions at (+/-SPAN, +/-SPAN) in local millimetres.
// N and mm throughout. The synthetic contact trajectory is never passed to the detector.
export const SPAN=78, RATE=200, COUNT=1000;
export const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
export const scenarios={drag:'垫内拖肘',lift:'整臂离垫',edge:'垫内靠边',slip:'肘尖越界、前臂留垫'};
export const labels={contact:'承重',lift:'疑似离垫',edge:'边缘受力'};
export function stimulus(kind, t, side) {
  const phase=side==='A'?0:0.8;
  let force=175+33*Math.sin(t*2.8+phase)+14*Math.sin(t*5.3+phase);
  let x=27*Math.sin(t*1.6+phase), y=18*Math.cos(t*2.2+phase);
  let tipOffset=0, tipHeight=0;
  if(kind==='lift' && t>=2 && t<2.16){
    force=0;tipHeight=24*Math.sin(Math.PI*(t-2)/0.16);
  }
  if(kind==='edge'||kind==='slip'){
    const blend=Math.min(1,Math.max(0,(t-1.55)/0.45),Math.max(0,(3.5-t)/0.45));
    x=x*(1-blend)+73*blend;
    if(kind==='slip')tipOffset=26*blend;
  }
  return {force,x,y,tipX:x+tipOffset,tipY:y,tipHeight};
}
export function channels({force,x,y},i,side) {
  return corners.map(([sx,sy],k)=>force*(1+sx*x/SPAN)*(1+sy*y/SPAN)/4
    +0.22*Math.sin(0.49*i+1.9*k+(side==='A'?0:1)));
}
export function measure(values) {
  const force=values.reduce((a,b)=>a+b,0);
  const moment=axis=>SPAN*values.reduce((sum,n,k)=>sum+n*corners[k][axis],0)/force;
  return force<6?{force,x:null,y:null}:{force,x:moment(0),y:moment(1)};
}
export function replay(kind='lift',target='A'){
  const samples=[],events=[];
  const states={A:{last:'contact',start:0,active:null}, B:{last:'contact',start:0,active:null}};
  for(let i=0;i<COUNT;i++){
    const row={};
    for(const side of ['A','B']){
      const values=channels(stimulus(side===target?kind:'drag',i/RATE,side),i,side);
      const m=measure(values), state=states[side];
      const candidate=m.x===null?'lift':Math.max(Math.abs(m.x),Math.abs(m.y))>=62?'edge':'contact';
      if(candidate!==state.last){
        if(state.active)state.active.end=i;
        state.last=candidate;state.start=i;state.active=null;
      }
      // Eight consecutive low-load samples or twenty edge samples.
      if(candidate!=='contact' && !state.active && i-state.start+1>=(candidate==='lift'?8:20)){
        state.active={side,kind:candidate,start:state.start,confirmed:i,end:COUNT};
        events.push(state.active);
      }
      row[side]={...m,values,status:state.active?.kind??(candidate==='contact'?'contact':'pending')};
    }
    samples.push(row);
  }
  return {samples,events};
}

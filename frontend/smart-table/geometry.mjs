import {SPAN,corners} from './simulation.mjs';
export const dims={width:914,depth:660,top:1016,pad:178,foam:51};
export const pads={A:[44.5,-190],B:[-44.5,190]};
export const colors={A:'#22bcb1',B:'#e57e4f',steel:'#647985',deck:'#293d49',plate:'#a7bbbe',sensor:'#ecb754'};
export function assembly(explode=0){
  const parts=[];
  const box=(name,x,y,z,w,d,h,color,angle=0)=>parts.push({name,x,y,z,w,d,h,color,angle});
  const cyl=(name,x,y,z,r,h,color)=>parts.push({name,x,y,z,r,h,color,angle:0});
  const {width,depth,top,pad,foam}=dims;
  for(const x of [-397,397])for(const y of [-266,266]){
    box('leg',x,y,0,48,48,top-35,colors.steel);
    box('foot',x,y,0,70,70,12,'#344854');
  }
  for(const y of [-266,266]){box('rail',0,y,top-88,794,34,53,colors.steel);box('rail',0,y,178,794,28,32,colors.steel);}
  for(const x of [-397,397]){box('rail',x,0,top-88,34,532,53,colors.steel);box('rail',x,0,178,28,532,32,colors.steel);}
  box('deck',0,0,top-35,width,depth,35,colors.deck);
  box('centre line',0,0,top,848,3,0.6,'#b3c5c8');
  for(const sign of [-1,1]){
    cyl('grip',sign*(width/2-25.4),0,top,12.5,152,'#adb9bd');
    box('pin pad',sign*281,sign*107,top,60,254,102,'#415565',-32);
  }
  for(const [side,[x,y]] of Object.entries(pads)){
    box('fixed base '+side,x,y,top-26,182,182,4,colors.steel);
    for(const [sx,sy] of corners){
      cyl('load cell '+side,x+sx*SPAN,y+sy*SPAN,top-22+explode*38,8,18,colors.sensor);
    }
    box('floating plate '+side,x,y,top-4+explode*80,pad,pad,4,colors.plate);
    box('elbow pad '+side,x,y,top+explode*150,pad,pad,foam,colors[side]);
  }
  return parts;
}
export function cadSource(){
  const lines=['// Smart elbow-pad table | concept assembly | dimensions in mm',
    '// Set explode to 1 for the load path: foam, floating plate, 4 cells, fixed base.',
    '// Recesses leave a shelf in the tabletop. Fasteners, wiring, overload stops and strength sizing are outside this model.',
    'explode = 0;','$fn = 48;',''];
  const base=assembly(0),spread=assembly(1);
  for(let i=0;i<base.length;i++){
    const p=base[i],dz=spread[i].z-p.z;
    const rgb=[1,3,5].map(o=>(parseInt(p.color.slice(o,o+2),16)/255).toFixed(3));
    const shape=p.r?'cylinder(h='+p.h+',r='+p.r+');':'translate(['+(-p.w/2)+','+(-p.d/2)+',0]) cube(['+[p.w,p.d,p.h]+']);';
    lines.push('// '+p.name,'color(['+rgb+']) '+(p.name==='deck'?'difference() {':''),
      'translate(['+p.x+','+p.y+','+p.z+(dz?' + '+dz+'*explode':'')+']) rotate([0,0,'+p.angle+']) '+shape);
    if(p.name==='deck'){
      for(const [x,y] of Object.values(pads))lines.push('translate(['+[x-92,y-92,dims.top-26]+']) cube([184,184,27]);');
      lines.push('}');
    }
  }
  return lines.join('\n')+'\n';
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {armLengths,fitArm,depthSeparation} from '../frontend/arm-fit.js';
import {reconstructFrame,projectVideo,paintDepth} from '../frontend/scene.js';
import {installAnatomy,buildAnatomy} from '../anatomy/rig.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url)));
const data=read('datasets/bout-analysis.json');
installAnatomy(read('anatomy/atlas.json'));
const lengths=armLengths(data,'right');
test('two screenshot frames preserve observed projections and fixed arm lengths',()=>{
 for(const i of [105,110]){
   const raw=data.frames[i].athletes, frame=reconstructFrame(raw);
   for(const id of ['A','B']){
     const arm=fitArm(frame.athletes[id],'right',lengths[id],id);
     if(i===105&&id==='A'){assert.equal(arm,null);continue}
     assert.ok(arm);
     const joints=['rightShoulder','rightElbow','rightWrist'];
     joints.forEach((k,j)=>{
       const p=arm[k],q=raw[id].points[k],back=projectVideo(p);
       assert.ok(Math.hypot(back.x-q.x,back.y-q.y)<1e-6);
       if(j){const a=arm[joints[j-1]];assert.ok(Math.abs(Math.hypot(a.x-p.x,a.y-p.y,a.z-p.z)-lengths[id][j-1])<1e-6)}
     });
   }
 }
});
test('sample frame 110 atlas geometry clears the opposing arm after constrained placement',()=>{
 const raw=reconstructFrame(data.frames[110].athletes);
 const [a,b]=['A','B'].map(id=>buildAnatomy(fitArm(raw.athletes[id],'right',lengths[id],id),{layers:{bones:true,muscles:true}}));
 assert.ok(a.length>0&&b.length>0);
 const shift=depthSeparation(a,b);
 for(const p of new Set(b.flatMap(f=>f.points)))p.z-=shift;
 assert.ok(depthSeparation(a,b)<1e-6);
});
test('software export uses depth at each pixel even when two triangles cross',()=>{
 const w=8,h=8,pixels={data:new Uint8ClampedArray(w*h*4)};
 const ctx={canvas:{width:w,height:h},getImageData:()=>pixels,putImageData(){}};
 const face=(color,z)=>({color,points:[[0,0,z[0]],[8,0,z[1]],[0,8,z[2]]].map(([x,y,z])=>({x,y,z}))});
 paintDepth(ctx,[face('#ff0000',[-1,1,-1]),face('#0000ff',[0,0,0])],p=>[p.x,p.y,p.z]);
 assert.ok(pixels.data[2]>0);assert.ok(pixels.data[6*4]>0);
});
test('reference table clears the complete displayed meshes at index 110',async()=>{
 const {ArmScene}=await import('../frontend/scene.js');
 const scene=Object.assign(Object.create(ArmScene.prototype),{
   anatomy:await import('../anatomy/rig.mjs'),renderer:{update(){}},draw(){},
   layers:{bones:true,muscles:true,deep:true},selected:{},tableKey:''
 });
 scene.setFrame(data.frames[110].athletes,{lengths,hand:'right'});
 assert.deepEqual(scene.fitted,['A','B']);
 assert.ok(scene.tableFaces.length>0 && scene.subjectFaces.length>0);
 assert.ok(depthSeparation(scene.subjectFaces,scene.tableFaces,'y')<1e-6);
 scene.setFrame(data.frames[105].athletes,{lengths,hand:'right'});
 assert.deepEqual(scene.fitted,['B']);
 assert.equal(scene.tableFaces.length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {packProject,unpackProject} from '../frontend/project.js';
import {checkTrackingBase,correctionSeeds} from '../frontend/propagation.js';
import {evidenceTable} from '../frontend/views.js';

const media=new Blob(['original bytes'],{type:'video/mp4'});
const data={metadata:{width:960,height:540,pts:[0,.04,.08]},frames:[{i:2,t:.08,athletes:{}}]};
const session={version:1,hand:'right',data};
test('portable projects keep sparse frame IDs, original video, and pending corrections',async()=>{
 const edits={2:{A:{rightWrist:{source:'manual',x:.41,y:.7}}}};
 const result=await unpackProject(await packProject({...session,edits},media));
 assert.deepEqual(result.session.edits,edits);
 assert.deepEqual(result.session.data,data);
 assert.equal(await result.media.text(),await media.text());
});
test('reject an archive with changed media, duplicate frames or inconsistent timestamps',async()=>{
 const good=await packProject(session,media);
 await assert.rejects(unpackProject(new Blob([good.slice(0,-1),'X'])),/原视频校验/);
 for(const frames of [[...data.frames,...data.frames],[{i:2,t:0}]]){
   await assert.rejects(unpackProject(await packProject({...session,data:{...data,frames}},media)),/时间索引/);
 }
});
test('saved analysis can only propagate on compatible source frames and models',()=>{
 checkTrackingBase(data,data);
 assert.throws(()=>checkTrackingBase({...data,model:{}},data),/模型/);
 assert.throws(()=>checkTrackingBase(data,{metadata:{...data.metadata,pts:[0,.04,.12]}}),/帧索引/);
});
test('a pending point overrides the same joint while preserving other corrections',()=>{
 const existing=[{frame:2,athletes:{A:{points:{rightWrist:{x:0},rightElbow:{x:.2}}}}}];
 const merged=correctionSeeds(existing,{2:{A:{rightWrist:{x:.4}}}});
 assert.deepEqual(merged[0].athletes.A.points,{rightWrist:{x:.4},rightElbow:{x:.2}});
 assert.equal(existing[0].athletes.A.points.rightWrist.x,0);
});
test('legacy flow retains unknown origin and frame zero displays as frame one',()=>{
 const html=evidenceTable({A:{points:{rightWrist:{source:'tracked',seedFrame:0}}}},'right');
 assert.match(html,/起点类型未知 · 第 1 帧/);
 assert.match(html,/缺失/);
});

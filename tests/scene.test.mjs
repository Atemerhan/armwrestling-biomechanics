import test from 'node:test';
import assert from 'node:assert/strict';
import {liftVideo,projectVideo,reconstructFrame,fitTable} from '../frontend/scene.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('image coordinates round trip at multiple source aspects including offscreen',()=>{
  for(const aspect of [16/9,9/16,1,2.39]){
    for(const [x,y] of [[-.02,.3],[0,0],[.58,.79],[1,1],[.5,1.09]]){
      const p={x,y,z:-.13,source:'model_pose'};
      const w=liftVideo(p,aspect);near(w.z,.26);
      const q=projectVideo(w,aspect);near(q.x,x);near(q.y,y);
    }
  }
});
test('missing observations are never filled and absent depths are planar',()=>{
  const f=reconstructFrame({A:{points:{rightWrist:{x:.5,y:.4},rightElbow:null,rightShoulder:{x:.7,y:.4,source:'missing'}}}});
  assert.deepEqual(Object.keys(f.athletes.A),['rightWrist']);
  assert.equal(f.planar,1);assert.equal(f.modelDepth,0);
  assert.deepEqual(Object.keys(f.athletes.B),[]);
});
test('local hand z anchored to body wrist; annotated contact preserves source image',()=>{
  const person=(x,z)=>{
    const hand=Array.from({length:21},(_,i)=>({x:x+i/1000,y:.4,z:-i/100}));
    return {points:{rightWrist:{x,y:.4,z}},hands:{right:hand}};
  };
  const raw={A:person(.43,-.14),B:person(.47,.06)};
  const unknown=reconstructFrame(raw);
  assert.equal(unknown.contact.state,'unknown');
  near(unknown.athletes.A.rightMiddleMcp.z,.28+.18);
  const grip=reconstructFrame(raw,{contact:'grip'});
  near(grip.athletes.A.rightMiddleMcp.z,grip.athletes.B.rightMiddleMcp.z);
  near(grip.athletes.A.rightMiddleMcp.x,unknown.athletes.A.rightMiddleMcp.x);
  near(grip.contact.gapImageWidths,.04);
  assert.equal(grip.contact.state,'annotated-depth-alignment');
  assert.equal(reconstructFrame(raw,{contact:'release'}).contact.state,'annotated-release');
});
test('left-handed contact never joins right-handed landmarks',()=>{
  const raw={A:{right_index_mcp:{x:.4,y:.4,z:.1}},B:{right_index_mcp:{x:.4,y:.4,z:.2}}};
  assert.equal(reconstructFrame(raw,{hand:'left',contact:'grip'}).contact.state,'unknown');
});
test('four-corner table fit reproduces affine observations and exposes non-affine residual',()=>{
  const aspect=16/9;
  const expected=[[-.725,.445],[.725,.445],[.725,-.445],[-.725,-.445]];
  const corners=expected.map(([x,z])=>projectVideo({x:.5*x+.1*z+.06,y:.09*x-.3*z-.12},aspect));
  const table={corners,width:1920,height:1080};const fit=fitTable(table,aspect);
  near(fit.residualPx,0);
  for(const [i,[x,z]] of expected.entries()){
    const p=projectVideo(fit.transform({x,y:-.078,z}),aspect);near(p.x,corners[i].x);near(p.y,corners[i].y);
  }
  const perturbed=corners.map(p=>({...p}));perturbed[2].x+=.02;
  assert.ok(fitTable({...table,corners:perturbed},aspect).residualPx>1);
  assert.equal(fitTable({corners:[corners[0],corners[2],corners[1],corners[3]]}),null);
  assert.equal(fitTable({corners:Array(4).fill(corners[0])}),null);
});

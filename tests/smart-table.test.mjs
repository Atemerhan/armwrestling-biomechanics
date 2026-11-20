import test from 'node:test';
import assert from 'node:assert/strict';
import {RATE,replay,measure,stimulus} from '../frontend/smart-table/simulation.mjs';
import {assembly,cadSource} from '../frontend/smart-table/geometry.mjs';
test('balanced, corner and empty loads',()=>{
  assert.deepEqual(measure([25,25,25,25]),{force:100,x:0,y:0});
  assert.deepEqual(measure([0,0,100,0]),{force:100,x:78,y:78});
  assert.equal(measure([0,0,0,0]).x,null);
});
test('lift duration, debounce and independent opponent for both pads',()=>{
  for(const side of ['A','B']){
    const {samples,events}=replay('lift',side);
    assert.deepEqual(events,[{side,kind:'lift',start:400,confirmed:407,end:432}]);
    assert.equal((events[0].end-events[0].start)/RATE,.16);
    assert.equal(samples[400][side].status,'pending');
    assert.equal(samples[407][side].x,null);
    assert.equal(samples[432][side].status,'contact');
    assert.equal(samples.length,1000);
  }
});
test('edge loading alone cannot resolve elbow crossing',()=>{
  assert.equal(replay('drag').events.length,0);
  for(const side of ['A','B']){
    const edge=replay('edge',side),slip=replay('slip',side);
    assert.ok(stimulus('edge',2.5,side).tipX<89);
    assert.ok(stimulus('slip',2.5,side).tipX>89);
    assert.deepEqual(edge,slip);
    assert.equal(edge.events.length,1);assert.equal(edge.events[0].kind,'edge');
  }
});
test('eight cells under two independent pads and load path spacing',()=>{
  const p=assembly(),a=p.filter(x=>x.name==='load cell A');
  assert.equal(p.filter(x=>x.name.startsWith('load cell')).length,8);
  const find=n=>p.find(x=>x.name===n);
  assert.equal(a[0].z,find('fixed base A').z+find('fixed base A').h);
  assert.equal(a[0].z+a[0].h,find('floating plate A').z);
  assert.equal(find('floating plate A').z+4,find('elbow pad A').z);
  assert.match(cadSource(),/difference\(\)/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const {wheelPick,wheelDraft,wheelPresets} = require('../wheel.js');

test('every possible result centers its sector directly below the pointer',()=>{
  for(let n=2;n<=12;n++) for(let i=0;i<n;i++) {
    const {index,angle}=wheelPick(n,[],()=> (i+.5)/n);
    assert.equal(index,i);
    assert.ok(Math.abs(Math.sin((angle+i*360/n)*Math.PI/360))<1e-10);
  }
});
test('one full cycle never repeats, even with the same random draw',()=>{
  for(const {items} of wheelPresets) {
    const used=[];
    for(const _ of items) used.push(wheelPick(items.length,used,()=>.99999).index);
    assert.equal(new Set(used).size,items.length);
    assert.deepEqual(used,items.map((_,i)=>items.length-i-1));
  }
});
test('validates names and exercise limits and ignores empty lines',()=>{
  assert.deepEqual(wheelDraft(' Mix ',' A \n\n B ',[]),{name:'Mix',items:['A','B']});
  for(const text of ['A','A\na','A\n'+'X'.repeat(81),Array.from({length:13},(_,i)=>i).join('\n')])
    assert.throws(()=>wheelDraft('Mix',text,[]));
  assert.throws(()=>wheelDraft('kicklab mix','a\nb',wheelPresets));
  assert.throws(()=>wheelDraft('  ','a\nb',[]));
});

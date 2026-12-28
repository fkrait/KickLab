const test=require('node:test');
const assert=require('node:assert/strict');
const {standings}=require('../arena.js');
function simulate(mode,values,phase='play'){
  const people=values.map((value,i)=>({name:'Spelare '+i,id:String(i),value:value??123,round:value===null?1:2}));
  return standings({phase,mode,round:2,players:people.map(p=>p.id),goal:100},people);
}
test('first valid time wins, equal results share the win',()=>{
  const b=simulate('solo',[300,0,240,240]);
  assert.equal(b.ranked[0].id,'2');
  assert.equal(b.result,'🏆 Spelare 2 & Spelare 3');
  assert.equal(simulate('solo',[0,0]).result,'Inga giltiga tider');
});
test('elimination retains ties at cutoff but excludes false starts',()=>{
  assert.deepEqual(simulate('knockout',[220,400,250,250]).next,['0','2','3']);
  assert.deepEqual(simulate('knockout',[0,0,0,310]).next,['3']);
  assert.equal(simulate('knockout',[300,280]).result,'🏆 Spelare 1');
});
test('relay hands off separately and ignores previous round results',()=>{
  const b=simulate('relay',[0,null,null,null]);
  assert.equal(b.complete,false);
  assert.deepEqual(b.players.map(p=>b.turn(p.id)),[false,true,true,false]);
  assert.equal(b.players[1].value,0);
});
test('teams compare means and charge 10 seconds for a miss',()=>{
  const b=simulate('teams',[200,230,260]);
  assert.equal(b.result,'Oavgjort');
  assert.equal(simulate('teams',[200,230,0]).result,'Rött lag vinner!');
});
test('cooperative contributions are cumulative per player and reset each round',()=>{
  const b=simulate('group',[40,50,null]);
  assert.equal(b.sum,90);
  assert.equal(b.complete,false);
  assert.equal(simulate('group',[60,50,null]).complete,true);
  assert.equal(simulate('group',[40,50,20],'lobby').sum,0);
});

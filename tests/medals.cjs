const test = require('node:test');
const assert = require('node:assert/strict');
const book = require('../medals.js');
const store = (data={})=>({getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=v});
const row = (b,id)=>b.rows().find(m=>m.id===id);
test('imports prior records once without inventing totals or dates',()=>{
  const storage=store({'kicklab.arcade.boss.tap':'13400','kicklab.arcade.lightning.mic':'32',reactionBestTime:'202'});
  const b=book(storage);
  for(const id of ['boss','fast','flash']) assert.ok(row(b,id).earned);
  for(const id of ['champ','iron','days']) assert.equal(row(b,id).current,0);
  assert.deepEqual(book(storage).rows(),b.rows());
});
test('reaction limits, streak reset and persistence',()=>{
  const storage=store(),b=book(storage);
  const react=ms=>b.record('reaction',{ms});
  react(250);
  assert.equal(row(b,'flash').earned,false);
  for(const ms of [220,220,350,240,240,240,240]) react(ms);
  assert.equal(row(b,'fire').earned,false);
  assert.deepEqual(react(249).map(m=>m.id),['fire']);
  assert.ok(row(book(storage),'fire').earned);
  assert.deepEqual(react(230),[]);
});
test('tap never awards microphone totals, 15 second goal or training days',()=>{
  const b=book(store());
  b.record('arcade',{id:'lightning',mode:'tap',score:40});
  for(const id of ['days','iron','fast']) assert.equal(row(b,id).current,0);
  b.record('kick',{score:40,seconds:30});
  assert.equal(row(b,'fast').current,0);
  b.record('arcade',{id:'lightning',mode:'mic',score:30});
  assert.ok(row(b,'fast').earned);
  assert.equal(row(b,'iron').current,70);
});
test('days count once per local date and unlocks never repeat',()=>{
  const b=book(store());
  for(let i=0;i<20;i++) b.record('kick',{score:50,seconds:60},new Date(2026,1,1+Math.floor(i/3)));
  for(const id of ['hundred','iron','days']) assert.ok(row(b,id).earned);
  for(let i=0;i<3;i++) b.record('training');
  assert.ok(row(b,'training').earned);
  assert.deepEqual(b.record('training'),[]);
});
test('Arcade requires distinct games, actual wins and error-free lights',()=>{
  const b=book(store());
  const play=(id,score,won=false,lives=3)=>b.record('arcade',{id,score,won,lives,mode:'tap'});
  play('lights',10,false,2); play('lights',9);
  assert.ok(!row(b,'ninja').earned);
  play('lights',10);play('boss',15);play('survival',20);play('lightning',0);
  for(let i=0;i<9;i++) play('bomb',12,true);
  assert.equal(row(b,'champ').current,9);
  assert.equal(row(b,'explore').current,4);
  play('boss',25,true);play('lightning',1);
  for(const id of ['explore','ninja','survival','boss','bomb','champ']) assert.ok(row(b,id).earned);
});
test('blocked storage keeps session progress',()=>{
  const b=book({});
  b.record('training'); b.record('training');
  assert.equal(row(b,'training').current,2);
  assert.ok(b.temporary());
});

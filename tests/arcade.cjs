const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../arcade.js'),'utf8');
const {advance,newRound} = vm.runInNewContext(source.split('window.Arcade =')[0] + '\n({advance,newRound})',{KICK_COOLDOWN:250});
test('Lightning counts distinct impacts, excludes the countdown and deadline',()=>{
  const g=newRound('lightning');
  for(const t of [-1,0,249,250,14999,15000,16000]) advance(g,t,true);
  assert.equal(g.score,3);
  assert.equal(g.end,'Klart!');
});
for(const [id,n] of [['bomb',12],['boss',25]]) {
  test(id+' requires the full target before timeout',()=>{
    for(const win of [true,false]){
      const g=newRound(id);
      for(let i=0;i<n-1;i++) advance(g,i*300,true);
      assert.equal(g.end,null);
      advance(g,g.limit-Number(win),true);
      assert.equal(g.score,win?n:n-1);
      assert.ok(g.end);
      assert.equal(g.end==='Tiden är ute',!win);
    }
  });
}
test('Lights deducts one life per separate red impact',()=>{
  const g=newRound('lights');
  for(const t of [0,2000,2100,2300,2600]) advance(g,t,true,()=>0);
  assert.equal(g.score,1);
  assert.equal(g.lives,0);
  assert.ok(g.end);
});
test('Survival counts once per signal, accelerates and catches up on missed signals',()=>{
  const g=newRound('survival');
  for(const t of [0,600,2000]) advance(g,t,true);
  assert.equal(g.score,2);
  assert.equal(g.next,3925);
  advance(g,12000);
  assert.equal(g.lives,0);
  assert.ok(g.end);
});

test('Microphone calibration, sustained noise, separate kicks and cancellation',async()=>{
  let click, tick, volume=0, stopped=0;
  const nodes = {};
  const page = {
    style:{setProperty(){},removeProperty(){}},
    addEventListener(_,fn){click=action=>fn({target:{closest:()=>({dataset:{action}})}})},
    querySelector(sel){return nodes[sel] ??= {style:this.style,classList:{add(){},remove(){}}}}
  };
  const ctx={
    document:{getElementById:()=>page,addEventListener(){}},
    window:{scrollTo(){},addEventListener(){},AudioContext:class {
      async resume(){}
      async close(){}
      createAnalyser(){return {getByteTimeDomainData(data){data.fill(128+volume)}}}
      createMediaStreamSource(){return {connect(){}}}
    }},
    navigator:{mediaDevices:{async getUserMedia(){return {getTracks:()=>[{stop(){stopped++}}]}}}},
    requestAnimationFrame(fn){tick=fn},cancelAnimationFrame(){},
    performance:{now:()=>0},KICK_COOLDOWN:250,MIN_THRESHOLD:30,THRESHOLD_PERCENTAGE:.7
  };
  vm.runInNewContext(source,ctx);
  const sample=(ms,value)=>{volume=value;ctx.performance.now=()=>ms;tick()};
  click('lightning');
  await click('mic');
  sample(5000,0);
  assert.match(page.innerHTML,/Ingen tydlig/);
  assert.equal(stopped,1);
  await click('mic');
  sample(6000,80);
  sample(11000,0);
  sample(13000,60);
  sample(13500,60);
  assert.equal(nodes['#arcScore'].textContent,'1 träff');
  sample(13600,0);
  sample(13700,65);
  assert.equal(nodes['#arcScore'].textContent,'2 träffar');
  click('menu');
  assert.equal(stopped,2);
  assert.deepEqual(Object.keys(ctx.window.Arcade),['open','stop']);
});

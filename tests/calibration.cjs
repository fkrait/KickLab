const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(__dirname + '/../index.html','utf8');
const js = fs.readFileSync(__dirname + '/../main.js','utf8');

test('unique page ids and named functions', () => {
  for (const names of [
    [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]),
    [...js.matchAll(/^(?:async )?function (\w+)/gm)].map(m=>m[1])
  ]) assert.deepEqual(names.filter((n,i)=>names.indexOf(n)!==i), []);
});

function setup(t, amplitude=80) {
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout']});
  const nodes = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>
    [m[1], {style:{},classList:{add(){},remove(){}}}]));
  const stream = {active:true,getTracks:()=>[{stop(){stream.active=false}}]};
  class AudioContext {
    createMediaStreamSource(){return {connect(){}}}
    createAnalyser(){return {frequencyBinCount:128,getByteTimeDomainData:a=>a.fill(128+amplitude)}}
    async close(){this.state='closed'}
  }
  const mediaDevices={getUserMedia:async()=>stream};
  const context=vm.createContext({crypto: require("node:crypto"),speechSynthesis:null,window:{AudioContext,location:{search:''}},navigator:{mediaDevices},
    localStorage:{getItem(){return null}}, URLSearchParams, Date, setInterval,clearInterval,setTimeout,clearTimeout,
    requestAnimationFrame:fn=>setTimeout(fn,20),cancelAnimationFrame:clearTimeout,
    document:{addEventListener(){},getElementById:id=>nodes[id]}});
  const run=s=>vm.runInContext(s,context);
  run(js);
  run('showKickCalibrationPage()');
  const start=()=>run(html.match(/onclick="([^"]+)" id="calibrateBtn"/)[1]);
  return {run,nodes,stream,mediaDevices,start,tick:ms=>t.mock.timers.tick(ms)};
}

test('counter retries after denial, releases mic and advances with 70% threshold', async t=>{
  const {start,mediaDevices,nodes,stream,tick}=setup(t);
  mediaDevices.getUserMedia=async()=>{throw Error('denied')};
  await start();
  assert.match(nodes.kickCalibrationStatus.textContent,/mikrofon/i);
  assert.equal(nodes.calibrateBtn.disabled,false);
  mediaDevices.getUserMedia=async()=>stream;
  await start();
  tick(3020);
  await Promise.resolve();
  tick(1100);
  assert.equal(stream.active,false);
  assert.equal(nodes.kickTimeSelectionPage.style.display,'block');
  assert.equal(nodes.displayThreshold.textContent,'56.0');
  assert.equal(nodes.competitionCalibrationPage.style.display,'none');
});

test('back cancels a late microphone grant',async t=>{
  const {start,mediaDevices,run,nodes,stream,tick}=setup(t);
  let grant;
  mediaDevices.getUserMedia=()=>new Promise(resolve=>grant=resolve);
  const pending=start();
  run('showKickCounterIntroPage()');
  grant(stream);
  await pending;
  tick(5000);
  assert.equal(stream.active,false);
  assert.equal(nodes.kickCounterIntroPage.style.display,'block');
});

test('competition denial and retry stay in competition; cancellation stops countdown',async t=>{
  const {run,nodes,mediaDevices,stream,tick}=setup(t);
  mediaDevices.getUserMedia=async()=>{throw Error('denied')};
  await run('startCompetitionCalibration()');
  assert.match(nodes.competitionCalibrationStatus.textContent,/mikrofon/i);
  mediaDevices.getUserMedia=async()=>stream;
  await run('startCompetitionCalibration()');
  run('stopCompetitionInternal()');
  tick(4000);
  assert.equal(stream.active,false);
  assert.equal(nodes.manualCalibration.style.display,'none');
});

test('silence allows retry without advancing',async t=>{
  const {start,nodes,stream,tick}=setup(t,0);
  await start();
  tick(4500);
  assert.equal(stream.active,false);
  assert.equal(nodes.calibrateBtn.disabled,false);
  assert.equal(nodes.kickTimeSelectionPage.style.display,'none');
});

test('back after a hit cancels automatic navigation',async t=>{
  const {start,nodes,run,tick}=setup(t);
  await start();
  tick(3100);
  run('showKickCounterIntroPage()');
  tick(1200);
  assert.equal(nodes.kickCounterIntroPage.style.display,'block');
  assert.equal(nodes.kickTimeSelectionPage.style.display,'none');
});

for (const mode of ['random','selected']) {
  test('two participants, three rounds and mic release: '+mode,async t=>{
    const {run,stream,tick}=setup(t);
    run(`competitionType='${mode}';
      selectedCompetitionKicks=[competitionKicks[0]];
      selectedCompetitionKick=competitionKicks[0];
      competitionParticipants=['Ada','Bo'].map(name=>({name,times:[],roundTimes:[[],[],[]],total:0}));
      showParticipantRoundPage=()=>{};
      performance={now:()=>1000};`);
    await run('startCompetitionCalibration()');
    run('startCompetitionAfterCalibration()');
    for(let i=0;i<6;i++) {
      if(i===2||i===4)run('continueCompetition()');
      assert.equal(stream.active,true);
      await run('measureCompetitionReactionTime()');
      tick(510);
    }
    assert.equal(run('competitionParticipants.every(p=>p.times.length===3)'),true);
    assert.equal(stream.active,false);
  });
}

test('short pulse, silence and noisy calibration use the same scale',async t=>{
  const {run,nodes,stream}=setup(t,0);
  assert.equal(run('signalPeak(new Uint8Array(1024).fill(128))'),0);
  assert.equal(run('signalPeak(Uint8Array.of(128,128,63,128))'),65);
  await run('startReactionCalibration()');
  run('finishReactionCalibration(110)');
  assert.equal(nodes.reactionSensitivitySlider.value,80);
  assert.equal(nodes.retryReactionCalibration.hidden,false);
  assert.equal(nodes.reactionManualCalibration.style.display,'none');
  assert.equal(stream.active,false);
});

for (const [start,stop] of [
  ['startReactionCalibration','cancelReactionCalibration'],
  ['startReactionTest','showTestIntroPage'],
  ['startKickCountdown','stopKickTest']
]) test(start+' releases late permission after cancellation',async t=>{
  const {run,stream,mediaDevices}=setup(t);
  let grant;
  mediaDevices.getUserMedia=()=>new Promise(resolve=>grant=resolve);
  const pending=run(start+'()');
  run(stop+'()');
  grant(stream);
  await pending;
  assert.equal(stream.active,false);
  assert.ok(run('!reactionRun && !kickRun && !reactionCalibrationRun'));
});

for (const [start,stop,steps] of [
  ['startKickTrainingCountdown','stopKickTraining',4],
  ['startReactionTest','stopReactionTest',3],
  ['startKickCountdown','stopKickTest',4]
]) test(start+' stops at every countdown step even on immediate restart',async t=>{
  const {run,mediaDevices}=setup(t,0);
  mediaDevices.getUserMedia=async()=>({active:true,getTracks:()=>[]});
  run('playBeep=()=>{}; let waits=[]; sleep=()=>new Promise(resolve=>waits.push(resolve))');
  for(let i=0;i<steps;i++){
    const pending=run(start+'()');
    await new Promise(setImmediate);
    for(let k=0;k<i;k++){
      run('waits.shift()()');
      await new Promise(setImmediate);
    }
    run(stop+'()');
    const next=run(start+'()');
    run('waits.shift()()');
    await pending;
    await new Promise(setImmediate);
    assert.equal(run('waits.length'),1);
    run(stop+'(); waits.shift()()');
    await next;
    assert.ok(run('!trainingActive && !reactionTestActive && !kickTestActive && !kickRecentResults.length'));
  }
});

test('interval boundaries and live clock reject invalid seconds', t=>{
  const {run,nodes}=setup(t);
  for(const [id,min] of [['intervalWork',5],['intervalRest',5],['matchDurationInput',10],['restSeconds',10]]){
    for(const value of ['',-1,0,min-1,min+0.5]){
      nodes[id].value=value;
      assert.equal(run(`readSeconds('${id}',${min},20)`),null);
      assert.equal(nodes[id].value,20);
    }
    nodes[id].value=min;
    assert.equal(run(`readSeconds('${id}',${min},20)`),min);
  }
  nodes.matchDurationInput.value=2;
  run('liveTimeLeft=42; liveTimerRunning=true; setMatchDuration()');
  assert.equal(run('liveTimeLeft'),42);
});

test('competition refuses excessive noise and releases the mic',async t=>{
  const {run,nodes,stream}=setup(t,0);
  await run('startCompetitionCalibration()');
  run('finishCompetitionCalibration(110)');
  assert.equal(stream.active,false);
  assert.equal(nodes.retryCompetitionCalibration.style.display,'block');
  assert.equal(nodes.manualCalibration.style.display,'none');
});

test('work period ends on time even when tempo does not divide its duration',t=>{
  const {run,tick}=setup(t);
  run('showKickOnScreen=speakKick=showRestOnScreen=()=>{}; trainingActive=true; intervalWork=5; intervalRest=5; tempo=3000; startIntervalMode()');
  tick(3000);
  tick(1999);
  assert.equal(run('isRestPeriod'),false);
  tick(1);
  assert.equal(run('isRestPeriod'),true);
  tick(5000);
  assert.equal(run('isRestPeriod'),false);
  run('stopKickTraining()');
});

test('countdown shows the selected duration before the first tick', t => {
  const {run,nodes}=setup(t);
  run('playBeep=()=>{}');
  for(const seconds of [60,180,300,600]){
    run('selectTrainingTime('+seconds+'); startKickTrainingCountdown()');
    assert.equal(nodes.trainingTimerDisplay.textContent,seconds/60+':00');
    run('stopKickTraining()');
  }
});

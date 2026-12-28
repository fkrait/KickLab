const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(__dirname + '/../' + file, 'utf8');
const audience = read('public.html').split('<script>').pop().split('</script>')[0];

function setup(helper, source=read('main.js')) {
  const elements = {};
  const get = id => elements[id] ??= {style:{},classList:{remove(){}},textContent:''};
  const context = vm.createContext({
    crypto:require('node:crypto'), URL, URLSearchParams, navigator:{onLine:true},
    window:{FirebaseHelper:helper, location:{search:''},addEventListener(){}},
    localStorage:{getItem(){return null}}, location:{search:'',hash:''},
    document:{getElementById:get,addEventListener(){}},
    setTimeout:(fn,ms)=>setTimeout(fn,ms).unref(), clearTimeout, clearInterval, console
  });
  const run = script => vm.runInContext(script,context);
  run(source);
  return {run,get,context};
}

const helper = {
  initializeFirebase:()=>true, generateSessionCode:()=>'ABC123',
  createLiveSession:async()=>true, updateLiveSession:async()=>true,
  endLiveSession:async()=>true
};

test('denied create never exposes a code',async()=>{
  const {run,get}=setup({...helper,createLiveSession:async()=>false});
  await run('isOperatorMode=true; connectRemoteAudience()');
  assert.match(get('remoteStatus').textContent,/Endast lokal/);
  assert.equal(get('sessionCodeDisplay').style.display,'none');
  assert.equal(run('liveSessionCode'),null);
});

test('failed update removes the previously confirmed code',async()=>{
  const {run,get}=setup({...helper,updateLiveSession:async()=>false});
  await run('isOperatorMode=true; connectRemoteAudience()');
  await new Promise(setImmediate);
  assert.equal(run('liveSessionCode'),null);
  assert.equal(get('displayedSessionCode').textContent,'');
  assert.match(get('remoteStatus').textContent,/Endast lokal/);
});

test('late success after exit closes the session',async()=>{
  let finish,ended;
  const {run}=setup({...helper,createLiveSession:()=>new Promise(resolve=>finish=resolve),
    endLiveSession:async code=>{ended=code}});
  const pending=run('isOperatorMode=true; connectRemoteAudience()');
  run('leaveLiveScore()');
  finish(true);
  await pending;
  assert.equal(ended,'ABC123');
  assert.equal(run('liveSessionCode'),null);
});

test('viewer distinguishes denied access, unknown code and ended match',async()=>{
  let close,receive,unsubscribed=false;
  const api={validateSessionCode:async()=>{throw {code:'permission-denied'}},
    subscribeLiveSession(code,data,error){receive=data;close=error;return ()=>{unsubscribed=true}}};
  const {run,get}=setup(api,audience);
  get('sessionCodeInput').value='abc123';
  await run('joinSession()');
  assert.match(get('sessionMessage').textContent,/Fjärrvisning/);
  api.validateSessionCode=async()=>false;
  await run('joinSession()');
  assert.match(get('sessionMessage').textContent,/Okänd/);
  api.validateSessionCode=async code=>code==='ABC123';
  await run('joinSession()');
  assert.equal(get('sessionPrompt').style.display,'flex');
  receive({liveTimeLeft:30});
  assert.equal(get('audienceDisplay').style.display,'grid');
  close('Matchen har avslutats.');
  assert.equal(get('audienceDisplay').style.display,'none');
  assert.ok(unsubscribed);
});

test('icons match actual PNG dimensions on both pages',()=>{
  const icon=JSON.parse(read('manifest.json')).icons[0];
  const bytes=fs.readFileSync(__dirname+'/../'+icon.src);
  assert.equal(icon.sizes,bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20));
  for(const name of ['index.html','public.html'])assert.ok(read(name).includes('rel="icon" href="'+icon.src+'"'));
});

test('opening operator view alone does not publish participant data',()=>{
  let calls=0;
  const {run,get}=setup({...helper,initializeFirebase(){calls++;return true}});
  run('hideAllPages=stopAllTests=updateLiveMeta=updateLiveScoreDisplay=()=>{}; showLiveScorePage()');
  assert.equal(calls,0);
  assert.equal(get('sessionCodeDisplay').style.display,'none');
});

test('direct link uses the public view with a fragment and stops on request',async()=>{
  let ended;
  const {run}=setup({...helper,endLiveSession:async code=>{ended=code;return true}});
  await run("window.location.href='https://example.org/KickLab/index.html';isOperatorMode=true;connectRemoteAudience()");
  await run('let copied; navigator.clipboard={writeText:async text=>{copied=text}};copySessionCode(true)');
  assert.equal(run('copied'),'https://example.org/KickLab/public.html#ABC123');
  await run('stopSharing()');
  assert.equal(ended,'ABC123');
  assert.equal(run('liveSessionCode'),null);
});

test('QR represents the direct audience link, changes with the code and clears on stop',()=>{
  const {run,get,context}=setup(helper);
  const canvas=get('matchQr'),button=get('qrToggle'),pixels=[];
  button.setAttribute=()=>{};
  canvas.dataset={};
  canvas.getContext=()=>({fillRect(x,y,w,h){pixels.push([x,y,w,h])}});
  run("window.location.href='https://fkrait.github.io/KickLab/index.html?v=test'");
  assert.equal(run("renderMatchQr('ABC123')"),false);
  context.qrcode=require('../vendor/qrcode.js');
  for(const code of ['ABC123','DEF456']){
    pixels.length=0;
    assert.equal(run("renderMatchQr('"+code+"')"),true);
    const expected=context.qrcode(0,'Q');
    expected.addData('https://fkrait.github.io/KickLab/public.html#'+code,'Byte');
    expected.make();
    const n=expected.getModuleCount();
    assert.equal(canvas.width,(n+8)*16);
    const dark=new Set(pixels.slice(1).map(([x,y])=>x+','+y));
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      assert.equal(dark.has((x+4)*16+','+(y+4)*16),expected.isDark(y,x));
    }
  }
  run('renderMatchQr(null)');
  assert.equal(button.hidden,true);
  assert.equal(canvas.width,0);
  assert.equal(canvas.dataset.code,undefined);
});

test('audience shows last round during rest, reacts to a tie and clears final state',()=>{
  const {run,get}=setup({},audience);
  run("const data={currentRound:2,totalRounds:3,betweenRounds:true,restTimeLeft:14,lastRoundHits:{blue:{body:4}},roundWins:{blue:1,red:0},liveScoreNames:{blue:'Test'},corners:{blue:{country:'SE',club:'TKD'}}}; updateDisplay(data)");
  assert.equal(get('timerDisplay').textContent,'00:14');
  assert.equal(get('currentRound').textContent,'Rond 1 / 3');
  assert.equal(get('blueBodyCount').textContent,'4');
  assert.equal(get('blueFlag').textContent,'🇸🇪 Blå');
  run('updateDisplay({...data,matchEnded:true,restTimeLeft:0})');
  assert.equal(get('winnerDisplay').textContent,'🏆 Test');
  run('updateDisplay({...data,matchEnded:true,roundWins:{red:1,blue:1}})');
  assert.equal(get('winnerDisplay').textContent,'Oavgjort');
  assert.equal(get('bluePanel').className,'');
  run('updateDisplay({currentRound:1,liveTimeLeft:120,matchDurationSeconds:120})');
  assert.equal(get('winnerDisplay').textContent,'');
  assert.equal(get('blueBodyCount').textContent,'0');
});
test('a late viewer sees no phantom points and timer updates do not repeat bonuses',()=>{
  const {run,get}=setup({},audience);
  run('updateDisplay({liveScore:{red:4},liveTimerRunning:true})');
  assert.equal(get('redBonus').textContent,'');
  run('updateDisplay({liveScore:{red:7},liveTimerRunning:true})');
  assert.equal(get('redBonus').textContent,'+3');
  run('updateDisplay({liveScore:{red:7},liveTimerRunning:true,liveTimeLeft:9})');
  assert.equal(get('timerDisplay').className,'urgent');
  assert.equal(get('eventText').textContent,'Röd +3 poäng');
});

test('first second pause does not display ready',()=>{
  const {run,get}=setup({},audience);
  run('updateDisplay({roundStarted:true,liveTimerRunning:false,liveTimeLeft:120,matchDurationSeconds:120})');
  assert.equal(get('phase').textContent,'Pausad');
});

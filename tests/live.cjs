const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(__dirname + '/../main.js', 'utf8');

function setup(t) {
  t.mock.timers.enable({apis:['setInterval','setTimeout']});
  const status = {};
  const context = vm.createContext({crypto: require("node:crypto"),
    localStorage:{getItem(){return null}}, URLSearchParams, BroadcastChannel: class { postMessage() {} }, window:{BroadcastChannel:true, location:{search:''}}, document:{addEventListener(){}, getElementById(id){
      return id === 'liveScoreStatus' ? status : null;
    }}, setTimeout, clearTimeout, setInterval, clearInterval, console
  });
  vm.runInContext(source, context);
  return code => vm.runInContext(code, context);
}

test('reset stops the running clock', t => {
  const run = setup(t);
  run('startLiveTimer(); resetLiveMatch()');
  t.mock.timers.tick(2000);
  assert.ok(run('!liveTimerRunning && liveTimeLeft === matchDurationSeconds'));
});

test('one result per round, no delayed pause after next round', t => {
  const run = setup(t);
  run('addScore("red",2); endCurrentRound(); endCurrentRound(); addScore("blue",3)');
  assert.ok(run('roundWins.red === 1 && currentRound === 2 && liveScore.blue === 0'));
  run('startNextRound(); startLiveTimer()');
  t.mock.timers.tick(4000);
  assert.ok(run('liveTimerRunning && restTimeLeft === 0 && liveScore.red === 0'));
});

test('a tied final round does not award blue the match', t => {
  const run = setup(t);
  run('totalRounds = 1; endCurrentRound(); startLiveTimer()');
  t.mock.timers.tick(3100);
  assert.ok(run('matchEnded && !liveTimerRunning && currentRound === 1 && document.getElementById("liveScoreStatus").textContent.includes("Oavgjort")'));
});

test('reset cancels delayed winner and point gap pause', t => {
  const run = setup(t);
  run('endRoundByPointGap("blue"); resetLiveMatch(); totalRounds=1; endRoundByGamJeom("red"); resetLiveMatch()');
  t.mock.timers.tick(4000);
  assert.ok(run('!matchEnded && !centerMessage && restTimeLeft === 0'));
});

test('play after rest prepares the next round and preserves wins', t => {
  const run = setup(t);
  run('addScore("blue",3); endCurrentRound()');
  t.mock.timers.tick(3000);
  run('startLiveTimer()');
  assert.ok(run('!liveTimerRunning && restTimeLeft > 0'));
  t.mock.timers.tick(30000);
  run('startLiveTimer()');
  assert.ok(run('liveTimerRunning && liveScore.blue === 0 && roundWins.blue === 1'));
  run('addScore("blue",2); endCurrentRound()');
  assert.ok(run('matchEnded && currentRound === 2 && roundWins.blue === 2'));
});

test('penalty point can decide the round by point gap', t => {
  const run = setup(t);
  run('awardScore("red",5); awardScore("red",4); awardScore("red",2); awardPenalty("blue")');
  assert.ok(run('roundWins.red === 1 && betweenRounds && liveScore.red === 12'));
});

test('undo restores hits, penalties and match totals', t => {
  const run = setup(t);
  run('awardScore("red",5); undoLastAction(); awardPenalty("blue"); undoLastAction()');
  assert.ok(run('!totalHits.red.head && !currentHits.red.head && !totalScore.red && !liveScore.red && !livePenalties.blue && !totalPenalties.blue'));
});

test('leaving during the break cancels the countdown', t => {
  const run = setup(t);
  run('endCurrentRound()');
  t.mock.timers.tick(3000);
  run('leaveLiveScore()');
  t.mock.timers.tick(1000);
  assert.ok(run('restTimeLeft === 0 && restTimerId === null && betweenRounds'));
});

test('returning to the operator preserves remaining time and points', t => {
  const run = setup(t);
  run(`document.getElementById = id => id === "matchDurationInput" ? {value:"120"} : null;
    hideAllPages = () => {}; stopAllTests = () => {};
    awardScore("blue",2); liveTimeLeft=54; showLiveScorePage()`);
  assert.ok(run('liveTimeLeft === 54 && liveScore.blue === 2'));
});

test('another tab cannot overwrite the operator score through local sync', t => {
  const run = setup(t);
  run('isOperatorMode=true; awardScore("red",3); broadcastChannel.onmessage({data:{liveScore:{red:0}}})');
  assert.equal(run('liveScore.red'), 3);
});

test('exit during the result delay retains the winner', t => {
  const run = setup(t);
  run('totalRounds=1; awardScore("blue",3); endCurrentRound(); leaveLiveScore()');
  assert.ok(run('matchEnded && centerMessage.includes(liveScoreNames.blue) && roundTransition === null'));
});

test('optional intro counts down before the clock, blocks hits and cancels on pause',t=>{
  const run=setup(t);
  run("const lookup=document.getElementById; document.getElementById=id=>id==='arenaIntro'?{checked:true}:lookup(id);startWithIntro();addScore('blue',3)");
  assert.ok(run('getLiveData().introSeconds===3 && !liveScore.blue'));
  t.mock.timers.tick(1000);
  assert.equal(run('introSeconds'),2);
  run('pauseLiveTimer()');
  t.mock.timers.tick(4000);
  assert.ok(run('!introSeconds && !liveTimerRunning'));
  run('startWithIntro()');
  t.mock.timers.tick(3000);
  assert.ok(run('!introSeconds && liveTimerRunning && liveTimeLeft===120'));
  run('resetLiveMatch()');
});

test('audience receives completed round data through break',t=>{
  const run=setup(t);
  run("addScore('blue',2); endCurrentRound()");
  assert.ok(run('getLiveData().betweenRounds && getLiveData().lastRoundHits.blue.body===1'));
  run('startNextRound()');
  assert.ok(run('!getLiveData().betweenRounds && getLiveData().liveScore.blue===0'));
});

test('pause during first second resumes without a second countdown',t=>{
  const run=setup(t);
  run("startLiveTimer();pauseLiveTimer();const get=document.getElementById;document.getElementById=id=>id==='arenaIntro'?{checked:true}:get(id)");
  assert.ok(run('getLiveData().roundStarted && liveTimeLeft===120'));
  run('startWithIntro()');
  assert.ok(run('liveTimerRunning && !introSeconds'));
  run('resetLiveMatch()');
  assert.ok(run('!getLiveData().roundStarted'));
});

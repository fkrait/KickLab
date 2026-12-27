'use strict';

const arcadeGames = {
  bomb: ['💣','Bomb Defusal','#ffb453','Gör 12 träffar på 15 sekunder för att desarmera bomben. Snabbast tid vinner.'],
  lights: ['🚦','Red Light, Green Light','#69eb96','Träffa på grönt och stå still på rött i 30 sekunder. En träff på rött kostar ett av tre liv.'],
  survival: ['❤️','Survival','#ff86ac','Gör en träff per signal. Du har tre liv och allt kortare tid. Vänta på nästa signal efter varje träff.'],
  boss: ['👾','Boss Battle','#c1a0ff','Besegra tre monster med 5, 8 och 12 träffar. Du har totalt 30 sekunder. Snabbast tid vinner.'],
  lightning: ['⚡','Lightning Kick','#50e8ff','Samla så många träffar som möjligt på 15 sekunder.']
};

function newRound(id) {
  const limit = {bomb:15000, lights:30000, survival:Infinity, boss:30000, lightning:15000}[id];
  return {id, limit, lives:3, score:0, green:true, next:2000, struck:false, last:-Infinity, end:null};
}

// Elapsed milliseconds from GO. Resolve deadlines before accepting an impact.
function advance(g, ms, hit = false, random = Math.random) {
  if (g.end || ms < 0) return;
  if (ms >= g.limit) {
    g.end = ['bomb','boss'].includes(g.id) ? 'Tiden är ute' : 'Klart!';
    return;
  }
  if (g.id === 'lights') {
    while (ms >= g.next) {
      g.green = !g.green;
      g.next += (g.green ? 1800 : 1100) + random() * 1400;
    }
  }
  if (g.id === 'survival') {
    while (ms >= g.next) {
      if (!g.struck && --g.lives === 0) {
        g.end = 'Slut på liv';
        return;
      }
      g.struck = false;
      g.next += Math.max(650, 2000 - g.score * 75);
    }
  }
  if (!hit || ms - g.last < KICK_COOLDOWN || g.struck) return;
  g.last = ms;
  if (g.id === 'lights' && !g.green) {
    if (--g.lives === 0) g.end = 'Slut på liv';
    return -1;
  }
  g.score++;
  if (g.id === 'survival') g.struck = true;
  if (g.id === 'bomb' && g.score === 12) g.end = 'Desarmerad!';
  if (g.id === 'boss' && g.score === 25) g.end = 'Seger!';
  return 1;
}

window.Arcade = (() => {
  const page = document.getElementById('arcadePage');
  const el = id => page.querySelector('#arc' + id);
  function write(id, text) {
    const node = el(id);
    if (node.textContent !== String(text)) node.textContent = text;
  }
  const button = (action, label, cls = '') =>
    `<button type="button" class="${cls}" data-action="${action}">${label}</button>`;
  let id, run, sound = true, mode = 'mic';
  const timed = () => id === 'boss' || id === 'bomb';
  const key = () => 'kicklab.arcade.' + id + '.' + mode;
  const memory = {};
  function best() {
    try { return memory[key()] ?? (Number(localStorage.getItem(key())) || 0); }
    catch { return memory[key()] || 0; }
  }
  const hits = n => n === 1 ? '1 träff' : n + ' träffar';
  const format = value => timed() ? (value / 1000).toFixed(2) + ' s' : hits(value);
  function stop() {
    const r = run;
    run = null;
    if (!r) return;
    cancelAnimationFrame(r.frame);
    r.stream?.getTracks().forEach(track => track.stop());
    r.audio?.close().catch(() => {});
  }
  function show(html) {
    page.innerHTML = html;
    window.scrollTo(0,0);
  }
  function open() {
    stopAllTests();
    hideAllPages();
    page.style.display = 'block';
    menu();
  }
  function menu() {
    stop();
    page.style.removeProperty('--ink');
    show(`<div class="bar">${button('home','‹ KickLab')}${button('sound',sound ? 'Ljud på' : 'Ljud av')}</div>
      <h2>KickLab Arcade</h2><small>Välj ett spel</small>` +
      Object.entries(arcadeGames).map(([name,[icon,title,color,desc]]) =>
        `<button class="card" data-action="${name}" style="--ink:${color}">
        <span class="glyph">${icon}</span><span>${title}<small>${desc.split('.')[0]}.</small></span></button>`).join(''));
  }
  function intro(note = '') {
    stop();
    const [icon,title,color,desc] = arcadeGames[id];
    page.style.setProperty('--ink', color);
    show(`<div class="bar">${button('menu','‹ Alla spel')}</div>
      <span class="big">${icon}</span><h2>${title}</h2><p>${desc}</p>
      <p role="status">${note}</p>
      ${button('mic','🎤 Spela med mikrofon','go')}
      <small>Gör en provspark mot en mits eller säck för att kalibrera. Andra höga ljud kan räknas. Spelet är tyst i mikrofonläge.</small>
      ${button('tap','👆 Spela med tryck')}
      <small>Tryck på spelytan för varje träff. Separata rekord sparas på den här enheten.</small>`);
  }
  function beep(r, hz) {
    if (!r.audio || mode !== 'tap' || !sound) return;
    const a = r.audio, osc = a.createOscillator(), gain = a.createGain();
    osc.frequency.value = hz;
    gain.gain.value = .07;
    gain.gain.exponentialRampToValueAtTime(.001, a.currentTime + .09);
    osc.connect(gain).connect(a.destination);
    osc.start();
    osc.stop(a.currentTime + .1);
  }
  async function start(input) {
    stop();
    mode = input;
    const r = run = {g:newRound(id), armed:true, peak:0};
    const Audio = window.AudioContext || window.webkitAudioContext;
    show(`<div class="bar">${button('menu','‹ Avbryt')}<b>${arcadeGames[id][1]}</b></div>
      <div class="stats"><span id="arcScore">Gör dig redo</span><span id="arcTime"></span></div>
      <progress id="arcBar" max="1" value="1"></progress>
      <button class="pad ${mode}" id="arcPad" data-action="hit">
      <span class="big" id="arcIcon">${arcadeGames[id][0]}</span><span id="arcCue">Väntar…</span></button>
      <p id="arcInfo"></p>`);
    if (mode === 'mic') {
      try {
        r.audio = new Audio();
        await r.audio.resume();
        if (run !== r) return;
        const stream = await navigator.mediaDevices.getUserMedia({audio:true});
        if (run !== r) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        r.stream = stream;
        r.analyser = r.audio.createAnalyser();
        r.analyser.fftSize = 2048;
        r.data = new Uint8Array(2048);
        r.audio.createMediaStreamSource(stream).connect(r.analyser);
      } catch {
        if (run === r) intro('Kunde inte starta mikrofonen. Tillåt åtkomst eller välj tryckläge.');
        return;
      }
    } else if (sound && Audio) {
      try { r.audio = new Audio(); } catch {}
    }
    r.start = performance.now() + (mode === 'mic' ? 8000 : 3000);
    frame(r);
  }
  function frame(r) {
    if (r !== run) return;
    const ms = performance.now() - r.start;
    let hit = false;
    if (r.analyser) {
      r.analyser.getByteTimeDomainData(r.data);
      // Match the counter's 128-sample average while covering short impacts between frames.
      let volume = 0;
      for (let i = 0; i < r.data.length; i += 128) {
        let sum = 0;
        for (let j = i; j < i + 128; j++) sum += Math.abs(r.data[j] - 128);
        volume = Math.max(volume, sum / 128);
      }
      if (ms < -3000) {
        r.peak = Math.max(volume, r.peak);
        write('Cue', 'Provspark · ' + Math.ceil((-ms-3000)/1000));
        write('Info', r.peak > MIN_THRESHOLD ? 'Träff registrerad! Vänta.' : 'Sparka på mitsen nu');
        el('Bar').value = Math.min(1,volume/80);
        r.frame = requestAnimationFrame(() => frame(r));
        return;
      }
      if (r.peak <= MIN_THRESHOLD) return intro('Ingen tydlig träff hördes. Prova igen närmare mitsen.');
      const threshold = Math.max(MIN_THRESHOLD, r.peak * THRESHOLD_PERCENTAGE);
      hit = r.armed && volume > threshold;
      if (hit) r.armed = false;
      if (volume < threshold * .6) r.armed = true;
    }
    play(r, ms, hit);
    if (run === r) r.frame = requestAnimationFrame(() => frame(r));
  }
  function play(r, ms, hit) {
    const g = r.g;
    const cue = el('Cue');
    if (ms < 0) {
      cue.textContent = Math.ceil(-ms/1000);
      write('Info', mode === 'tap' ? 'Tryck här när spelet börjar' : 'Invänta startsignalen');
      el('Bar').value = -ms/3000;
      return;
    }
    const result = advance(g, ms, hit);
    if (g.end) return finish(g,ms);
    const survival = id === 'survival';
    const remaining = (survival ? g.next : g.limit) - ms;
    const level = g.score < 5 ? 0 : g.score < 13 ? 1 : 2;
    const target = [5,13,25][level];
    const label = id === 'lights' ? (g.green ? 'KÖR!' : 'STOPP!') :
      survival ? (g.struck ? 'VÄNTA' : 'TRÄFFA!') :
      id === 'bomb' ? (12-g.score) + ' kvar' :
      id === 'boss' ? (target-g.score) + ' HP' : 'KÖR!';
    if (id === 'lights') el('Pad').style.setProperty('--ink',g.green ? '#50ff90' : '#ff5269');
    if (id === 'boss') write('Icon', ['👾','👹','🐲'][level]);
    write('Score', hits(g.score));
    write('Time', (remaining/1000).toFixed(1) + ' s');
    el('Bar').value = survival ? remaining / Math.max(650,2000-(g.score-Number(g.struck))*75) : remaining/g.limit;
    write('Info', survival || id === 'lights' ? '❤️'.repeat(g.lives) :
      id === 'boss' ? 'Monster ' + (level+1) + ' av 3' : mode === 'tap' ? 'Tryck på spelytan' : 'Sparka på mitsen');
    if (result || label !== cue.textContent) {
      cue.textContent = label;
      beep(r,result < 0 || !g.green ? 160 : result ? 760 : 440);
      const icon = el('Icon');
      icon.classList.remove('pulse');
      void icon.offsetWidth;
      icon.classList.add('pulse');
    }
  }
  function finish(g,ms) {
    stop();
    const value = timed() ? (ms < g.limit ? Math.ceil(ms) : 0) : g.score;
    window.Medals?.record('arcade',{id,mode,score:g.score,lives:g.lives,won:timed() && value>0,sound:sound && mode==='tap'});
    const old = best();
    const record = value && (!old || (timed() ? value < old : value > old));
    if (record) {
      memory[key()] = value;
      try { localStorage.setItem(key(),String(value)); } catch {}
    }
    show(`<span class="big pulse">${record ? '🏆' : arcadeGames[id][0]}</span>
      <h2>${g.end}</h2><p>${hits(g.score)}${timed() && value ? ' på ' + format(value) : ''}</p>
      <strong>${record ? 'Nytt rekord! ' : ''}${best() ? 'Bäst · ' + format(best()) : ''}</strong>
      <p>${arcadeGames[id][1]} · ${mode === 'tap' ? 'Tryck' : 'Mikrofon'}</p>
      ${button(mode,'Spela igen','go')}${button('menu','Alla spel')}${button('medals','🏅 Medaljer')}`);
  }
  page.addEventListener('click', e => {
    const action = e.target.closest('button')?.dataset.action;
    if (!action) return;
    if (action === 'medals') return window.Medals.open();
    if (action === 'home') return showStartPage();
    if (action === 'sound') sound = !sound;
    if (action === 'menu' || action === 'sound') return menu();
    if (action === 'tap' || action === 'mic') return start(action);
    if (action === 'hit') {
      if (run && mode === 'tap') play(run,performance.now()-run.start,true);
      return;
    }
    id = action;
    intro();
  });
  const interrupt = () => { if (run) intro('Spelet avbröts när du lämnade sidan.'); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
  window.addEventListener('pagehide',interrupt);
  return {open,stop};
})();

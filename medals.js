'use strict';

function medalBook(storage) {
  const key = 'kicklab.medals.v1';
  const games = ['bomb','boss','lights','survival','lightning'];
  const goals = [
    ['first','🥉','Första träffen','Registrera en träff i ett avslutat spel eller test.',1],
    ['flash','⚡','Flash','Reagera på under 250 ms i Reaktionstest.',1],
    ['fire','🔥','On Fire','Få fem registrerade reaktioner i rad under 350 ms.',5],
    ['fast','🐆','Cheetah','Gör 30 träffar på 15 s i Sparkräknare eller Lightning Kick med mikrofon.',30],
    ['hundred','🥋','Hundra','Samla 100 mikrofonträffar i Sparkräknare eller Arcade.',100],
    ['iron','🦵','Iron Legs','Samla 1 000 mikrofonträffar i Sparkräknare eller Arcade.',1000],
    ['training','💪','Uthållig','Slutför tre pass i Spark träning.',3],
    ['bomb','💣','Desarmeraren','Klara Bomb Defusal.',1],
    ['boss','🐲','Drakjägare','Besegra alla tre monster i Boss Battle.',1],
    ['ninja','🥷','Ninja','Klara Red Light, Green Light med alla liv och minst tio träffar.',1],
    ['survival','❤️','Överlevare','Gör 20 träffar i samma Survival-omgång.',20],
    ['explore','🕹️','Upptäckare','Avsluta alla fem Arcade-spel med minst en träff i varje.',5],
    ['champ','👑','Champion','Vinn tio omgångar i Bomb Defusal eller Boss Battle.',10],
    ['days','💎','Unstoppable','Träna på sju olika dagar med mikrofon eller slutför pass i Spark träning.',7]
  ];
  let volatile = false;
  function read(k) {
    try { return storage.getItem(k); } catch { volatile = true; return null; }
  }
  function load() {
    try { return JSON.parse(read(key)); } catch { return null; }
  }
  let s = load() || {played:[], dates:[], streak:0, total:0, unlocked:{}};
  function rows() {
    return goals.map(([id,icon,name,description,target]) => {
      const current = Math.min(target, s[id] || 0);
      return {id,icon,name,description,target,current,earned:current >= target};
    });
  }
  function save() {
    const fresh = rows().filter(m => m.earned && !s.unlocked[m.id]);
    for (const m of fresh) s.unlocked[m.id] = true;
    try { storage.setItem(key,JSON.stringify(s)); } catch { volatile = true; }
    return fresh;
  }
  function max(k,v) { s[k] = Math.max(s[k] || 0,v); }
  function react(ms) {
    if (!(ms > 0)) return;
    s.first = 1;
    if (ms < 250) s.flash = 1;
    s.streak = ms < 350 ? s.streak + 1 : 0;
    max('fire',s.streak);
  }
  if (!s.seeded) {
    let recent = [];
    try { recent = JSON.parse(read('reactionResults')) || []; } catch {}
    if (Array.isArray(recent)) recent.slice(0,5).reverse().forEach(react);
    if (+read('reactionBestTime') > 0 && +read('reactionBestTime') < 250) s.flash = s.first = 1;
    if (+read('bestKickCount') > 0) s.first = 1;
    for (const id of games) {
      const score = mode => Number(read('kicklab.arcade.' + id + '.' + mode)) || 0;
      const best = Math.max(score('tap'),score('mic'));
      if (!best) continue;
      s.first = 1;
      if (id === 'boss' || id === 'bomb') s[id] = 1;
      if (id === 'survival') s.survival = best;
      if (id === 'lightning') s.fast = score('mic');
      s.played.push(id);
    }
    s.explore = s.played.length;
    s.seeded = true;
    save();
  }
  function record(type, data = {}, date = new Date()) {
    if (!volatile) s = load() || s;
    const {id,score,mode,seconds,lives,won} = data;
    const arcade = type === 'arcade' && games.includes(id);
    const count = Number.isInteger(score) && score > 0 ? score : 0;
    if (type === 'reaction') react(data.ms);
    if (type === 'training') s.training = (s.training || 0) + 1;
    if (arcade && count) {
      if (!s.played.includes(id)) s.played.push(id);
      s.explore = s.played.length;
      if (won && (id === 'bomb' || id === 'boss')) {
        s[id] = 1;
        s.champ = (s.champ || 0) + 1;
      }
      if (id === 'lights' && lives === 3 && count >= 10) s.ninja = 1;
      if (id === 'survival') max('survival',count);
    }
    if ((arcade || type === 'kick') && count) s.first = 1;
    const kicks = count && (type === 'kick' || (arcade && mode === 'mic'));
    if (kicks) {
      s.total += count;
      s.hundred = s.iron = s.total;
      if (type === 'kick' ? seconds === 15 : id === 'lightning') max('fast',count);
    }
    if (kicks || type === 'training' || (type === 'reaction' && data.ms > 0)) {
      const day = [date.getFullYear(),date.getMonth()+1,date.getDate()].join('-');
      if (s.dates.length < 7 && !s.dates.includes(day)) s.dates.push(day);
      s.days = s.dates.length;
    }
    return save();
  }
  return {record,rows,temporary:()=>volatile};
}

if (typeof module !== 'undefined') module.exports = medalBook;
else window.Medals = (() => {
  const book = medalBook({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)});
  const page = document.getElementById('medalPage');
  const toast = document.getElementById('medalToast');
  const label = document.getElementById('medalCount');
  let timer;
  function update() {
    const list = book.rows();
    label.textContent = list.filter(m=>m.earned).length + ' / ' + list.length;
  }
  function record(type,data) {
    const fresh = book.record(type,data);
    update();
    if (!fresh.length) return;
    toast.textContent = (fresh.length === 1 ? 'Ny medalj! ' : 'Nya medaljer! ') +
      fresh.map(m=>m.icon+' '+m.name).join(' · ');
    toast.hidden = false;
    if (data?.sound) {
      try {
        const audio = new (window.AudioContext || window.webkitAudioContext)();
        const chime = audio.createOscillator(), gain = audio.createGain();
        const now = audio.currentTime;
        chime.frequency.setValueAtTime(520,now);
        chime.frequency.exponentialRampToValueAtTime(1250,now+.2);
        gain.gain.setValueAtTime(.065,now);
        gain.gain.exponentialRampToValueAtTime(.001,now+.36);
        chime.connect(gain).connect(audio.destination);
        chime.start();
        chime.stop(now+.36);
        setTimeout(()=>audio.close().catch(()=>{}),600);
      } catch { /* Animation works without audio. */ }
    }
    clearTimeout(timer);
    timer = setTimeout(()=>toast.hidden=true,4200);
  }
  function open() {
    stopAllTests();
    hideAllPages();
    toast.hidden = true;
    page.style.display = 'block';
    const list = book.rows().sort((a,b)=>Number(b.earned)-Number(a.earned) || b.current/b.target-a.current/a.target);
    page.innerHTML = `<button onclick="showStartPage()">‹ KickLab</button>
      <h2>Medaljer <span>${label.textContent}</span></h2>
      <p>${book.temporary() ? 'Lagring saknas. Framstegen gäller bara tills sidan stängs.' : 'Alla som spelar i den här webbläsaren delar samlingen.'}
      Tryckläge räknas för spelmedaljer. Totalt antal träffar, vinster och träningsdagar räknas från etapp 6.</p>` +
      list.map(m=>`<article class="${m.earned?'earned':''}">
        <div aria-hidden="true">${m.icon}</div><section><b>${m.name}</b>
        <span>${m.earned?'✓ Klar':m.current+' / '+m.target}</span><p>${m.description}</p>
        <progress aria-label="${m.name}" value="${m.current}" max="${m.target}"></progress></section></article>`).join('');
    window.scrollTo(0,0);
  }
  update();
  return {record,open};
})();

'use strict';

const wheelPresets = [
  {name:'KickLab Mix',items:['20 Dollyo Chagi','10 Ap Chagi','15 s snabba sparkar','10 burpees','30 s skuggsparring','Valfri kombination','Joker – tränaren väljer']},
  {name:'Sparkteknik',items:['10 Ap Chagi','8 Yop Chagi','10 Dollyo Chagi','6 Dwit Chagi','10 höga knälyft','5 dubbelsparkar']},
  {name:'Puls & styrka',items:['20 s höga knän','10 knäböj','20 s planka','10 utfall','30 s fotarbete','5 burpees']}
];

function wheelDraft(name,text,others) {
  name = name.trim();
  const items = text.split('\n').map(s=>s.trim()).filter(Boolean);
  const fold = s=>s.toLocaleLowerCase('sv').normalize();
  if (!name || name.length>40) throw Error('Välj ett namn med 1–40 tecken.');
  if (others.some(w=>fold(w.name)===fold(name))) throw Error('Namnet används redan. Välj ett annat.');
  if (items.length<2 || items.length>12) throw Error('Skriv 2–12 övningar på var sin rad.');
  if (items.some(s=>s.length>80)) throw Error('En övning är längre än 80 tecken.');
  if (new Set(items.map(fold)).size!==items.length) throw Error('Varje övning ska bara stå på en rad.');
  return {name,items};
}

function wheelPick(size,used,random=Math.random) {
  const available = Array.from({length:size},(_,i)=>i).filter(i=>!used.includes(i));
  const index = available[Math.floor(random()*available.length)];
  // The pointer is fixed at twelve o'clock. Slice zero starts centered there.
  return {index,angle:(360-index*360/size)%360};
}

if (typeof module !== 'undefined') module.exports = {wheelPick,wheelDraft,wheelPresets};
else window.ChallengeWheel = (() => {
  const el = name=>document.getElementById('w'+name);
  const page = document.getElementById('wheelPage');
  const storageKey = 'kicklab.wheels.v1';
  const base = wheelPresets.length;
  const wheels = [...wheelPresets];
  const temporary = ()=>el('Storage').textContent='Det går inte att spara i webbläsaren. Ändringar gäller bara tills sidan stängs.';
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    for (const w of saved) wheels.push(wheelDraft(w.name,w.items.join('\n'),wheels));
  } catch { temporary(); }
  let selected = 0, editing = -1, used = [], angle = 0, animation = null;
  const current = ()=>wheels[selected];
  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify(wheels.slice(base))); }
    catch { temporary(); }
  }
  function status() {
    const items = current().items;
    el('Summary').textContent = el('Unique').checked ?
      (items.length-used.length)+' av '+items.length+' övningar kvar' : 'Visa alla övningar';
    el('Items').replaceChildren(...items.map((s,i)=>{
      const li = document.createElement('li');
      li.textContent = s;
      if (used.includes(i)) li.className='done';
      return li;
    }));
  }
  function draw() {
    const disc = el('Disc');
    const items = current().items;
    const step = 360/items.length;
    const x = 172*Math.sin(Math.PI/items.length);
    const y = -172*Math.cos(Math.PI/items.length);
    const colors = ['#52ead2','#ffad61','#88bdff','#ffe073','#c3a6ff','#ff94ad'];
    disc.replaceChildren();
    function svg(tag,attrs) {
      const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
      for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
      disc.append(node);
      return node;
    }
    items.forEach((s,i)=>{
      const transform = 'rotate('+i*step+')';
      const color = colors[i===items.length-1 && i%colors.length===0 ? 2 : i%colors.length];
      svg('path',{d:`M0 0 L${-x} ${y} A172 172 0 0 1 ${x} ${y} Z`,transform,
        fill:color,stroke:'#071528','stroke-width':3,opacity:used.includes(i) ? 0.48 : 1});
      const label = svg('text',{transform:transform+' rotate(-90)',x:45,y:5,fill:'#071528',
        'font-size':15,'font-weight':800});
      const chars = Array.from(s);
      label.textContent = chars.length>14 ? chars.slice(0,13).join('')+'…' : s;
      if (label.getComputedTextLength()>119) {
        label.setAttribute('textLength',119);
        label.setAttribute('lengthAdjust','spacingAndGlyphs');
      }
    });
    svg('circle',{r:175,stroke:'#b5edff','stroke-width':3,fill:'none'});
    disc.style.transform = 'rotate('+angle+'deg)';
    status();
  }
  function lock(value) {
    for (const name of ['New','Edit','List','Center','Spin','Unique']) el(name).disabled=value;
  }
  function stop() {
    if (animation) {
      animation.onfinish=null;
      animation.cancel();
      animation=null;
    }
    lock(false);
  }
  function reset() {
    used=[];
    angle=0;
    el('Result').textContent='Redo för nästa utmaning?';
    el('Spin').textContent='Snurra';
    draw();
  }
  function spin() {
    if (animation) return;
    const size = current().items.length;
    if (used.length===size) {
      used=[];
      draw();
    }
    const pick = wheelPick(size,used);
    function finish() {
      angle=pick.angle;
      if (el('Unique').checked) used.push(pick.index);
      el('Result').textContent=current().items[pick.index];
      el('Spin').textContent=used.length===size?'Starta nytt varv':'Snurra igen';
      draw();
      stop();
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !el('Disc').animate) return finish();
    lock(true);
    el('Result').textContent='Hjulet snurrar…';
    animation=el('Disc').animate([
      {transform:'rotate('+angle+'deg)'},
      {transform:'rotate('+(1440+pick.angle)+'deg)'}
    ],{duration:3200,easing:'cubic-bezier(.15,.65,.14,1)',fill:'forwards'});
    animation.onfinish=finish;
  }
  function view() {
    el('Form').hidden=true;
    el('Play').hidden=false;
    el('New').hidden=false;
    el('List').replaceChildren(...wheels.map((w,i)=>new Option(w.name,String(i))));
    el('List').selectedIndex=selected;
    el('Edit').textContent=selected<base?'Anpassa':'Redigera';
  }
  function edit(copy) {
    editing=copy && selected>=base ? selected : -1;
    el('Name').value=copy ? (editing<0 ? current().name+' – egen' : current().name) : '';
    el('Text').value=copy ? current().items.join('\n') : '';
    el('Delete').hidden=editing<0;
    el('Error').textContent='';
    el('Play').hidden=true;
    el('New').hidden=true;
    el('Form').hidden=false;
    el('Name').focus();
  }
  el('Form').onsubmit=e=>{
    e.preventDefault();
    let w;
    try { w=wheelDraft(el('Name').value,el('Text').value,wheels.filter((_,i)=>i!==editing)); }
    catch(error) { el('Error').textContent=error.message; return; }
    selected=editing<0?wheels.length:editing;
    wheels[selected]=w;
    save(); view(); reset();
  };
  el('Delete').onclick=()=>{
    if (editing<base || !confirm('Ta bort hjulet ”'+current().name+'”?')) return;
    wheels.splice(editing,1);
    selected=0;
    save(); view(); reset();
  };
  el('List').onchange=()=>{ selected=el('List').selectedIndex; view(); reset(); };
  el('New').onclick=()=>edit(false);
  el('Edit').onclick=()=>edit(true);
  el('Cancel').onclick=view;
  el('Home').onclick=()=>showStartPage();
  el('Unique').onchange=reset;
  el('Center').onclick=el('Spin').onclick=spin;
  function open() {
    stopAllTests();
    hideAllPages();
    page.style.display='block';
    view(); reset();
    window.scrollTo(0,0);
  }
  return {open,stop};
})();

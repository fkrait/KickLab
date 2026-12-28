'use strict';

const events = {
  solo:['Reaktionsduell','Vänta på grönt och tryck så snabbt du kan. Tjuvstart eller mer än 10 sekunder ger inget resultat.'],
  teams:['Blått mot rött','Tryck på grönt. Lägst snittid vinner. Tjuvstart och uteblivet svar räknas som 10 sekunder.'],
  knockout:['Utslagning','Tryck på grönt. Den snabbaste halvan går vidare. Lika tider vid gränsen ger delad plats.'],
  relay:['Reaktionsstafett','En i taget per lag. Vänta på din tur och tryck på grönt. Lägst snittid vinner. Miss ger 10 sekunder.'],
  group:['Gemensamt sparkmål','Arbeta i par. En sparkar mot en mits och den andra trycker en gång för varje träff. Alla bidrar till samma mål.']
};

function standings(room,list) {
  const group = room.mode === 'group';
  const team = ['teams','relay'].includes(room.mode);
  const roster = room.phase==='lobby' ? list.map(p=>p.id) : room.players;
  const players = roster.map((id,i)=>{
    const p = list.find(x=>x.id===id);
    const done = !!p && room.round>0 && p.round===room.round && room.phase!=='lobby';
    return {id,name:p?.name || '…',done,value:done?p.value:0,team:i%2};
  });
  const sum = players.reduce((n,p)=>n+p.value,0);
  const ranked = players.slice().sort((a,b)=>group ? b.value-a.value :
    (a.value||Infinity)-(b.value||Infinity));
  const valid = ranked.filter(p=>p.value>0);
  const cutoff = valid[Math.ceil(players.length/2)-1]?.value ?? Infinity;
  const next = valid.filter(p=>p.value<=cutoff).map(p=>p.id);
  const teams = [0,1].map(i=>players.filter(p=>p.team===i));
  const averages = teams.map(t=>t.length?Math.round(t.reduce((n,p)=>n+(p.value||10000),0)/t.length):0);
  const complete = players.length>0 && (group?sum>=room.goal:players.every(p=>p.done));
  const winners = valid.filter(p=>p.value===valid[0].value).map(p=>p.name);
  let result='';
  if (group) result=sum+' / '+room.goal+' sparkar'+(sum>=room.goal?' · Målet nått!':'');
  else if (room.phase==='results' || complete) {
    if (!valid.length) result='Inga giltiga tider';
    else if (team) result=averages[0]===averages[1]?'Oavgjort':(averages[0]<averages[1]?'Blått':'Rött')+' lag vinner!';
    else if (room.mode==='knockout' && next.length>1) result=next.length+' vidare';
    else result='🏆 '+winners.join(' & ');
  }
  return {players,ranked,sum,next,complete,averages,result,group,team,
    turn:id=>room.mode!=='relay'||teams.some(t=>t.find(p=>!p.done)?.id===id)};
}

if (typeof module !== 'undefined') module.exports={standings,events};
else {
  const $=id=>document.getElementById(id);
  const show=(id,yes)=>$(id).hidden=!yes;
  const say=message=>$('notice').textContent=message;
  const codeFromLink=location.hash.slice(1).toUpperCase();
  const validCode=code=>/^[A-Z2-9]{8}$/.test(code);
  const clean=s=>s.trim().replace(/\s+/g,' ');
  let app,uid,ref,room,list=[],host=false,connected=false;
  let unsub=[],expiry,roundKey='',goAt=0,signal,timeout,busy=false;
  let count=0,sent=0,flushTimer,writing=false,epoch=0;
  const stamp=()=>firebase.firestore.FieldValue.serverTimestamp();
  const member=()=>ref.collection('players').doc(uid);
  const link=()=>new URL('arena.html#'+ref.id,location.href).href;
  function cancelPlay(){
    clearTimeout(signal);clearTimeout(timeout);clearTimeout(flushTimer);
    epoch++;roundKey='';goAt=0;count=sent=0;writing=false;
    show('pad',false);
  }
  function exit(message){
    cancelPlay();
    clearTimeout(expiry);
    unsub.splice(0).forEach(f=>f());
    connected=false;room=null;list=[];ref=null;
    history.replaceState(null,'',location.pathname+location.search);
    $('result').removeAttribute('data-last');
    show('entry',true);show('room',false);show('create',true);
    $('welcome').textContent='Samla gruppen';
    $('code').value='';
    say(message);
  }
  async function action(fn){
    if (busy) return;
    busy=true;say('');
    $('create').disabled=$('enter').disabled=$('start').disabled=true;
    try { await fn(); }
    catch(e){say(e.user || (e.code==='permission-denied'?'Rummet är stängt, låst eller saknas. Kontrollera koden.':'Anslutningen misslyckades. Kontrollera internet och försök igen.'));}
    finally {busy=false;$('create').disabled=$('enter').disabled=$('start').disabled=false;}
  }
  function check(ok,user){if(!ok) throw {user};}
  async function auth(){
    check(navigator.onLine && window.firebase,'Internet behövs för Arena. Ladda om sidan när du är ansluten.');
    app ??= firebase.initializeApp(firebaseConfig,'KickLabArena');
    const auth=app.auth();
    await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
    const user = await new Promise((resolve,reject)=>{
      const off=auth.onAuthStateChanged(u=>{off();resolve(u)},reject);
    });
    uid=(user?.isAnonymous ? user : (await auth.signInAnonymously()).user).uid;
    return app.firestore().collection('arenaV1');
  }
  function invite(){
    const qr=qrcode(0,'Q');qr.addData(link(),'Byte');qr.make();
    $('qr').innerHTML=qr.createSvgTag(8,32);
    $('qr').classList.remove('large');
    $('qr').setAttribute('aria-label','Förstora QR-koden');
  }
  function watch(doc,data){
    ref=doc; room=data; host=room.host===uid;
    history.replaceState(null,'','#'+ref.id);
    $('roomCode').textContent=ref.id;
    $('mode').value=room.mode;$('goal').value=room.goal;
    if(host) invite();
    show('entry',false);show('room',false);show('hostActions',host);show('player',!host);
    say('Hämtar deltagare…');
    const failed=()=>{if(ref===doc) exit('Rummet stängdes eller åtkomsten upphörde.');};
    let gotRoom=false,gotPlayers=false;
    function refresh(){
      if (!gotRoom || !gotPlayers) return;
      if (!host && !list.some(p=>p.id===uid)) return exit('Du har lämnat rummet.');
      if (!connected) say('');
      connected=true;
      show('room',true);
      render();
    }
    unsub.push(doc.onSnapshot({includeMetadataChanges:true},snap=>{
      if(ref!==doc)return;
      if(snap.metadata.fromCache){connected=false;say('Väntar på kontakt med servern…');return;}
      if(snap.metadata.hasPendingWrites)return;
      if(!snap.exists || snap.data().phase==='closed')return failed();
      room=snap.data();gotRoom=true;
      clearTimeout(expiry);
      expiry=setTimeout(failed,Math.max(0,room.createdAt.toMillis()+7200000-Date.now()));
      refresh();
    },failed));
    unsub.push(doc.collection('players').orderBy('joined').limit(61).onSnapshot({includeMetadataChanges:true},snap=>{
      if(ref!==doc || snap.metadata.fromCache || snap.metadata.hasPendingWrites)return;
      list=snap.docs.map(d=>({...d.data(),id:d.id}));gotPlayers=true;refresh();
    },failed));
  }
  $('create').onclick=()=>action(async()=>{
    say('Skapar rum…');
    const rooms=await auth();
    const code=FirebaseHelper.generateSessionCode()+FirebaseHelper.generateSessionCode().slice(0,2);
    const doc=rooms.doc(code);
    const data={host:uid,createdAt:stamp(),phase:'lobby',mode:'solo',goal:1000,round:0,players:[]};
    await doc.set(data);watch(doc,data);
  });
  async function join(code,resume=false){
    check(validCode(code),'Skriv de åtta tecknen från tränarens skärm.');
    say('Ansluter…');
    const doc=(await auth()).doc(code);
    const data=(await doc.get({source:'server'})).data();
    check(data,'Rummet saknas.');
    if(data.host!==uid){
      const player=doc.collection('players').doc(uid);
      const old=await player.get({source:'server'});
      if(!old.exists){
        if(resume){say('');return;}
        check(data.phase==='lobby','Vänta tills tränaren öppnar lobbyn igen.');
        const name=clean($('nick').value);
        check(name && name.length<=18,'Välj ett smeknamn på 1–18 tecken.');
        const snapshot=await doc.collection('players').limit(60).get({source:'server'});
        check(snapshot.size<60,'Rummet är fullt.');
        check(!snapshot.docs.some(d=>d.data().name.toLowerCase()===name.toLowerCase()),'Smeknamnet används redan.');
        await player.set({name,joined:stamp(),round:0,value:0});
      }
    }
    watch(doc,data);
  }
  $('join').onsubmit=e=>{e.preventDefault();action(()=>join($('code').value.trim().toUpperCase()));};
  $('qr').onclick=()=>{
    const large=$('qr').classList.toggle('large');
    $('qr').setAttribute('aria-label',large?'Förminska QR-koden':'Förstora QR-koden');
  };
  $('copy').onclick=()=>action(async()=>{
    try{await navigator.clipboard.writeText(link());say('Inbjudan kopierad.');}
    catch{say(link());}
  });
  $('mode').onchange=()=>action(async()=>ref.update({mode:$('mode').value}));
  $('goal').onchange=()=>{
    if($('goal').checkValidity() && $('goal').value) ref.update({goal:Number($('goal').value)}).catch(()=>say('Kunde inte spara målet.'));
  };
  $('start').onclick=()=>action(async()=>{
    check(connected,'Vänta på anslutningen.');
    const board=standings(room,list);
    const advance=room.phase==='results' && room.mode==='knockout' && board.next.length>1;
    const ids=advance?board.next:board.players.map(p=>p.id);
    check(ids.length>=((board.team||room.mode==='knockout')?2:1),'Fler deltagare behövs.');
    check(ids.length<=60,'Högst 60 deltagare. Ta bort en deltagare.');
    const goal=board.group?Number($('goal').value):room.goal;
    check(Number.isInteger(goal)&&goal>=1&&goal<=10000,'Ange ett heltal mellan 1 och 10 000.');
    await ref.update({phase:'play',players:ids,round:room.round+1,goal});
  });
  $('finish').onclick=()=>action(()=>ref.update({phase:'results'}));
  $('lobby').onclick=()=>action(()=>ref.update({phase:'lobby',players:[]}));
  $('close').onclick=()=>action(async()=>{
    if(!confirm('Stäng rummet för alla deltagare?'))return;
    const doc=ref;
    await doc.update({phase:'closed',players:[]});
    if(ref===doc)exit('Rummet är stängt.');
  });
  $('leave').onclick=()=>action(async()=>{
    if(room.phase==='lobby')await member().delete();
    exit('Du har lämnat rummet.');
  });

  function sendReaction(value){
    const key=roundKey;
    clearTimeout(signal);clearTimeout(timeout);
    show('pad',false);
    $('info').textContent=value ? value+' ms · sparar…':'Miss · sparar…';
    member().update({round:room.round,value}).catch(()=>{
      if(key===roundKey)say('Resultatet kunde inte sparas. Kontrollera anslutningen.');
    });
  }
  async function flush(){
    if(writing || count<=sent || !connected || !room || room.phase!=='play')return;
    const ticket=epoch, value=count;
    writing=true;
    try{
      await member().update({round:room.round,value});
      if(ticket===epoch)sent=value;
    } catch { if(ticket===epoch){say('Kontrollera anslutningen. Senast bekräftade antal visas.'); count=sent;} }
    finally{
      if(ticket===epoch){writing=false;if(count>sent)flushTimer=setTimeout(flush,450);}
    }
  }
  function play(board){
    const me=board.players.find(p=>p.id===uid);
    if(!me || room.phase!=='play' || board.complete){
      cancelPlay();
      $('info').textContent=room.phase==='lobby'?'Vänta på tränarens startsignal.':!me?'Du följer tävlingen som publik.':'Omgången är klar.';
      return;
    }
    if(!board.group && me.done){
      show('pad',false);
      $('info').textContent=me.value?me.value+' ms':'Miss eller tjuvstart';
      return;
    }
    if(!board.turn(uid)){$('info').textContent='Vänta på din tur i stafetten.';return;}
    const key=ref.id+'-'+room.round;
    if(key===roundKey)return;
    cancelPlay();roundKey=key;
    const pad=$('pad');
    show('pad',true);
    pad.scrollIntoView({block:'nearest'});
    if(board.group){
      count=sent=me.value;
      $('info').textContent='Registrera en träff i taget.';
      pad.textContent='+1 spark · '+count;
      pad.className='go';
    }else{
      $('info').textContent=board.team?(me.team?'Rött lag':'Blått lag'):'Din tur';
      pad.textContent='VÄNTA';pad.className='';
      signal=setTimeout(()=>{
        pad.className='go';pad.textContent='TRYCK!';
        goAt=performance.now();
        timeout=setTimeout(()=>sendReaction(0),10000);
      },1700+Math.random()*2400);
    }
  }
  $('pad').onclick=()=>{
    if(!room || !roundKey || !connected || $('pad').hidden)return;
    if(room.mode==='group'){
      count=Math.min(room.goal,count+1);
      $('pad').textContent='+1 spark · '+count;
      if(count===sent+1)flushTimer=setTimeout(flush,350);
    }else{
      const ms=Math.round(performance.now()-goAt);
      sendReaction(goAt && ms>=80 && ms<=10000?ms:0);
    }
  };
  function render(){
    const board=standings(room,list);
    const lobby=room.phase==='lobby',playing=room.phase==='play';
    const knockout=room.mode==='knockout';
    const final=knockout && board.players.length===2 && !lobby;
    show('hostLobby',host&&lobby);
    show('goalLabel',board.group);
    show('finish',playing);
    show('lobby',!lobby && !playing);
    show('start',!playing);
    $('mode').value=room.mode;
    $('start').textContent=lobby?'Starta tävling':knockout && board.next.length>1?
      (board.next.length===2?'Starta finalen':'Nästa omgång'):'Spela igen';
    $('finish').textContent=board.complete?'Visa slutresultat':'Avsluta omgång';
    $('leave').textContent=lobby?'Lämna rummet':'Lämna visningen';
    $('title').textContent=(final?'Final · ':'')+events[room.mode][0];
    $('description').textContent=events[room.mode][1];
    $('result').textContent=lobby?'':board.result;
    $('boardTitle').textContent=lobby?'Lobby · '+list.length:playing&&!board.complete?'Live · omgång '+room.round:'Resultat · '+room.round;
    $('hint').textContent=lobby?'Använd smeknamn. Tränaren startar när alla är med.':
      board.group?'Bekräftade träffar från hela gruppen.':'Tider i millisekunder. Lägst tid vinner.';
    const totals=$('totals');totals.replaceChildren();
    if(board.team){
      const pair=document.createElement('div');pair.className='pair';
      ['Blått','Rött'].forEach((label,i)=>{
        const tag=document.createElement('div');tag.className=i?'red':'blue';
        tag.textContent=label+((board.complete||room.phase==='results')?' · '+board.averages[i]+' ms':' lag');
        pair.append(tag);
      });
      totals.append(pair);
    }
    if(board.group){
      const progress=document.createElement('progress');progress.max=room.goal;progress.value=board.sum;
      totals.append(progress);
    }
    $('board').replaceChildren(...board.ranked.map((p,i)=>{
      const row=document.createElement('div');row.className='row'+(p.id===uid?' mine':'');
      const name=document.createElement('span'),score=document.createElement('b');
      name.textContent=(board.team?(p.team?'🔴 ':'🔵 '):'')+p.name+(p.id===uid?' (du)':'');
      score.textContent=lobby?'':p.done?(board.group?p.value:p.value?p.value+' ms':'Miss'):
        room.phase==='results'?'–':room.mode==='relay' && board.turn(p.id)?'På tur':'…';
      row.append(name,score);
      if(lobby && host){
        const remove=document.createElement('button');remove.textContent='×';remove.setAttribute('aria-label','Ta bort '+p.name);
        remove.onclick=()=>action(()=>ref.collection('players').doc(p.id).delete());
        row.append(remove);
      }
      return row;
    }));
    if(!host)play(board);
    if(board.complete && !lobby && $('result').dataset.last!==String(room.round)){
      $('result').dataset.last=String(room.round);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        $('result').animate?.([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],450);
    }
  }
  if(validCode(codeFromLink)){
    $('code').value=codeFromLink;
    $('welcome').textContent='Gå med i Arena';
    show('create',false);
    action(()=>join(codeFromLink,true));
  }
}

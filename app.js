'use strict';
// A single word list supplies Learn and the solver. Uploaded layouts never supply answers.
const TrainerWords = (() => {
  let promise, sorted;
  async function readList(){
    const response=await fetch('./words.txt');
    if(!response.ok)throw new Error('Word list unavailable');
    return (await response.text()).trim().split(/\r?\n/);
  }
  function words(){
    if(!promise)promise=readList().catch(e=>{promise=null;throw e});
    return promise;
  }
  function generate(n){
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ',vowels='AEIOU';
    const weights=[8167,1492,2782,4253,12702,2228,2015,6094,6966,153,772,4025,2406,6749,7507,1929,95,5987,6327,9056,2758,978,2360,150,1974,74];
    function draw(pool){
      const sum=pool.reduce((a,b)=>a+b,0);
      let r=Math.random()*sum;
      for(let i=0;i<pool.length;i++)if((r-=pool[i])<0)return i;
      return pool.length-1;
    }
    const vowelWeights=[...vowels].map(c=>weights[alphabet.indexOf(c)]);
    const board=[],count=new Uint8Array(26),consonants=[];
    for(let i=0;i<n*n;i++){
      const pos=(n-1-Math.floor(i/n))*n+i%n, x=draw(weights);
      board[pos]=alphabet[x];
      if(++count[x]===2)weights[x]=0;
      if(!vowels.includes(board[pos]))consonants.push(pos);
    }
    let v=n*n-consonants.length;
    if(v<4)for(;v<5;v++){
      const at=Math.floor(Math.random()*consonants.length);
      board[consonants.splice(at,1)[0]]=vowels[draw(vowelWeights)];
    }
    return board.join('');
  }
  function solve(grid,words){
    sorted??=words.slice().sort();
    const n=Math.sqrt(grid.length),answers=new Set();
    const near=[...grid].map((c,i)=>{
      let bits=0;
      for(let j=0;j<grid.length;j++)if(Math.max(Math.abs(i%n-j%n),Math.abs(Math.floor(i/n)-Math.floor(j/n)))===1)bits|=1<<j;
      return bits;
    });
    function bound(str,low,high){
      while(low<high){
        const mid=(low+high)>>>1;
        if(sorted[mid]<str)low=mid+1;else high=mid;
      }
      return low;
    }
    function visit(i,used,prefix,left,right){
      const p=prefix+grid[i];
      let start=bound(p,left,right);
      if(start===right||!sorted[start].startsWith(p))return;
      if(sorted[start]===p){answers.add(p);start++}
      const stop=bound(p+'[',start,right);
      if(stop===start)return;
      used|=1<<i;
      let rest=near[i]&~used;
      while(rest){
        const j=31-Math.clz32(rest&-rest);
        rest&=rest-1;
        visit(j,used,p,start,stop);
      }
    }
    for(let i=0;i<grid.length;i++)visit(i,0,'',0,sorted.length);
    return answers;
  }
  return {words,generate,solve};
})();

(() => {
  const $ = id => document.getElementById(id);
  const board = $('board'), stage = $('game'), line = $('route').firstElementChild;
  const namespace = 'word-trainer:' + new URL('./', location.href).pathname + ':';
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(namespace + key)) ?? fallback; }
    catch { return fallback; }
  }
  function store(key, value) {
    try { localStorage.setItem(namespace + key, JSON.stringify(value)); return true; }
    catch { return false; }
  }
  const starter = window.starterBoards.boards;
  // Older board packs included suggested answers. Only trust their layouts.
  const storedBoards=read('personal',[]);
  let personal=Array.isArray(storedBoards)?storedBoards.filter(b=>/^([A-Z]{16}|[A-Z]{25})$/.test(b?.grid)).map(({grid})=>({grid})):[];
  const savedPack=read('pack','starter');
  let pack=savedPack==='simulated'?'simulated':(savedPack==='personal'&&personal.length?'personal':'starter');
  let dictionaryWords,loadToken=0;
  let size = read('size',4) === 5 ? 5 : 4, duration = read('duration',80) === 0 ? 0 : 80;
  let sound = read('sound',true), audio, pendingNote;
  let mediaMode = false;
  let mode, layout, pool, answers, tiles, trail, total, submitted, deadline, tick, notice;
  let drag = null, activeFilter, shown, queue = [];
  const format = number => number.toLocaleString('en-US');
  const points = word => word.length >= 6 ? word.length * 400 - 1000 : [0,0,0,100,400,800][word.length];
  const adjacent = (a,b,n=size) => Math.max(Math.abs(a%n-b%n),Math.abs(Math.floor(a/n)-Math.floor(b/n)))===1;
  const recordKey = () => ['record',size,duration,pack].join('-');

  function routeFor(word, grid=layout.grid) {
    const n = Math.sqrt(grid.length), path = [];
    function visit(i) {
      path.push(i);
      if (path.length === word.length) return true;
      for (let j=0;j<grid.length;j++) {
        if (word[path.length]===grid[j] && adjacent(i,j,n) && !path.includes(j) && visit(j)) return true;
      }
      path.pop();
      return false;
    }
    for (let i=0;i<grid.length;i++) if(grid[i]===word[0] && visit(i)) return path;
    return [];
  }
  function setMode(value) {
    mode = value;
    stage.dataset.mode = mode;
    for(const id of ['ready','playing']) $(id).hidden = mode !== id;
    $('summary').hidden = mode !== 'review';
    for (const tile of tiles) tile.disabled = mode === 'review';
  }
  function soundSwitch(){
    const button=$('sound');
    button.setAttribute('aria-pressed', String(sound));
    button.title=sound?'Mute sounds':'Turn on sounds';
    button.querySelector('use').setAttribute('href',sound?'#volume':'#muted');
  }
  // The first touch may not unlock Web Audio until pointerup or touchend.
  // Keep only the most recent cue, so a blocked swipe cannot queue a burst of notes.
  function unlockAudio(){
    if(!sound || document.hidden)return;
    try {
      if(!audio || audio.state==='closed'){
        const Context=window.AudioContext || window.webkitAudioContext;
        if(!Context)return;
        const ctx=audio=new Context();
        ctx.onstatechange=()=>{
          if(audio===ctx && ctx.state==='running')playPending();
        };
      }
      if(audio.state==='suspended' || audio.state==='interrupted'){
        audio.resume().then(playPending).catch(()=>{});
      }
    } catch { /* A later gesture can retry on restricted browsers. */ }
  }
  function playPending(){
    if(!sound || !pendingNote || audio?.state!=='running')return;
    const {notes,at}=pendingNote;
    pendingNote=null;
    if(document.hidden || performance.now()-at>350)return;
    const base=audio.currentTime;
    // A quick wooden attack and a quieter, shorter overtone keep rapid swipes legible.
    for(const [hz,duration,gain,delay=0,bend=1] of notes){
      const start=base+delay;
      for(const [ratio,level,decay] of [[1,gain,duration],[2.64,gain*.155,duration*.31]]){
        const o=audio.createOscillator(),g=audio.createGain();
        o.frequency.setValueAtTime(hz*ratio,start);
        o.frequency.exponentialRampToValueAtTime(hz*ratio*bend,start+decay*.44);
        g.gain.setValueAtTime(0,start);
        g.gain.linearRampToValueAtTime(level,start+.003);
        g.gain.exponentialRampToValueAtTime(.0001,start+decay);
        o.connect(g).connect(audio.destination);
        o.start(start);o.stop(start+decay+.002);
      }
    }
  }
  function playNotes(notes){
    if(!sound || document.hidden)return;
    pendingNote={notes,at:performance.now()};
    unlockAudio();playPending();
  }
  function tone(hz,seconds=.12){playNotes([[hz,seconds,.16]])}
  function stepSound(length,back=false){
    const scale=[440,493.88,554.37,659.25,739.99,880,987.77,1108.73,1318.51,1479.98,1661.22];
    const pitch=scale[Math.min(scale.length-1,Math.max(0,length-1))];
    playNotes([[pitch,.112,back ? .09 : .135,0,back ? .90 : 1.028]]);
  }
  function feedback(kind,length){
    if(kind==='again')playNotes([[440,.09,.12],[392,.10,.09,.063]]);
    else if(kind==='bad')playNotes([[250,.16,.135,0,.64]]);
    else {
      const notes=[[659.25,.17,.145],[987.77,.235,.145,.059]];
      if(length>=5)notes.push([1318.51,.26,.115,.114]);
      playNotes(notes);
    }
  }
  function toggleSound(){
    sound=!sound;
    store('sound',sound);
    soundSwitch();
    if(!sound){
      pendingNote=null;
      const previous=audio;
      audio=null;
      if(previous)previous.close().catch(()=>{});
      if(mediaMode){
        try{ navigator.audioSession.type='auto'; }catch{}
        mediaMode=false;
      }
      return;
    }
    // Request the media channel only on an explicit unmute, never on page load.
    try{
      if(navigator.audioSession && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints>0){
        navigator.audioSession.type='playback';
        mediaMode=true;
      }
    }catch{}
    tone(740,.28);
  }
  function message(text,effect='plain') {
    clearTimeout(notice);
    const label=$('message');
    label.textContent=text;
    label.dataset.effect=effect;
    label.classList.toggle('compact',text.length>13);
    label.classList.remove('pop');
    board.parentElement.dataset.trace=effect;
  }
  function verdict(word,effect){
    message(word,effect);
    const pill=$('message'),detail=document.createElement('span');
    detail.className='gain';
    detail.textContent=effect==='good'?'+'+format(points(word)):effect==='again'?'Already found':word.length<3?'Too short':'Try again';
    pill.append(detail);
    pill.classList.toggle('compact',pill.textContent.length>14);
    pill.classList.add('pop');
    feedback(effect,word.length);
    notice=setTimeout(()=>{if(mode==='playing')message('Find a word')},830);
  }
  function counters() {
    $('count').textContent = submitted.size;
    $('score').textContent = format(total);
  }
  function clock(ms) {
    let remaining = Math.max(0,Math.ceil(ms/1000));
    $('time').textContent = duration ? Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0') : '∞';
    $('timer').classList.toggle('low',!!duration && remaining<=10);
    $('arc').style.strokeDashoffset = duration ? String(100-Math.min(1,Math.max(0,ms/(duration*1000)))*100) : '0';
  }
  function expired(){
    if(mode!=='playing'||!duration)return false;
    const remaining=deadline-Date.now();
    clock(remaining);
    if(remaining>0)return false;
    endRound();
    return true;
  }
  function begin() {
    if(mode!=='ready')return;
    setMode('playing');store('visited-'+size,true);
    deadline = Date.now() + duration*1000;
    if(duration)tick = setInterval(expired,100);
  }
  function draw(path,numbered=false) {
    tiles.forEach((tile,i)=>{
      const step=path.indexOf(i);
      tile.classList.toggle('chosen',step!==-1);
      if(numbered && step!==-1)tile.dataset.index=String(step+1);
      else delete tile.dataset.index;
    });
    line.setAttribute('points',path.map(i=>[(i%size+.5)*100/size,(Math.floor(i/size)+.5)*100/size].join(',')).join(' '));
  }
  function tapControls(visible) { $('clear').hidden = $('submit').hidden = !visible; }
  function choose() {
    if(pack==='simulated')return {grid:TrainerWords.generate(size)};
    if(!queue.length) {
      queue=[...pool];
      for(let i=queue.length-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1));
        [queue[i],queue[j]]=[queue[j],queue[i]];
      }
      if(queue[0]===layout && queue.length>1)queue.reverse();
    }
    return queue.shift();
  }
  function load(retry=false,fresh=false) {
    clearInterval(tick);drag=null;
    const token=++loadToken;
    if(pack!=='starter' && !dictionaryWords){
      board.inert=true;
      message('Loading words…');
      TrainerWords.words().then(list=>{
        if(token!==loadToken)return;
        dictionaryWords=list;load(false,true);
      }).catch(()=>{
        if(token!==loadToken)return;
        pack='starter';load(false,true);settings();
        message('Starter board · offline');
      });
      return;
    }
    board.inert=false;
    if(fresh || !pool) {
      pool=(pack==='personal'?personal:starter).filter(b=>b.grid.length===size*size);
      queue=[];
      if(!retry) {
        layout=pool[0];
        if(pack==='starter' && !read('visited-'+size,false)) queue=[layout];
      }
    }
    if(!retry)layout=choose();
    submitted=new Set(); total=0; trail=[]; tiles=[]; answers=pack==='starter'?new Set(layout.answers.split(' ')):TrainerWords.solve(layout.grid,dictionaryWords);
    board.replaceChildren($('route'));
    board.parentElement.style.setProperty('--n',size);
    $('route').setAttribute('viewBox','0 0 100 100');
    $('route').setAttribute('preserveAspectRatio','none');
    [...layout.grid].forEach((letter,i)=>{
      const tile=document.createElement('button');
      tile.className='tile';
      tile.textContent=letter;
      tile.setAttribute('aria-label',letter+' row '+(Math.floor(i/size)+1)+' column '+(i%size+1));
      tile.style.setProperty('--x',(37*i%100)+'%');
      tile.style.setProperty('--y',(67*i%100)+'%');
      tile.addEventListener('click',e=>{if(!e.detail && mode!=='review' && !expired()){begin();tap(i)}});
      board.append(tile); tiles.push(tile);
    });
    for(const b of document.querySelectorAll('[data-size]'))b.setAttribute('aria-pressed',String(Number(b.dataset.size)===size));
    setMode('ready'); counters(); clock(duration*1000); draw([]);tapControls(false);
    message('Swipe to start');
    window.scrollTo(0,0);
  }
  const spelled = () => trail.map(i=>layout.grid[i]).join('');
  function showTrail(tapping){
    draw(trail);
    const word = spelled();
    message(word || 'Find a word',submitted.has(word)?'again':answers.has(word)?'good':'forming');
    tapControls(tapping && !!word);
  }
  function clearTrail(){
    trail=[];drag=null;draw([]);tapControls(false);
    message('Find a word');
  }
  function submit() {
    if(mode!=='playing' || expired() || !trail.length)return;
    const word=spelled();
    trail=[];draw([]);tapControls(false);
    if(submitted.has(word))verdict(word,'again');
    else if(!answers.has(word))verdict(word,'bad');
    else{
      submitted.add(word);total+=points(word);counters();
      verdict(word,'good');
    }
  }
  function extend(index,quiet=false){
    if(index<0||index===trail.at(-1))return;
    const back=trail.length>=2 && trail.at(-2)===index;
    if(back)trail.pop();
    else if(!trail.includes(index) && (!trail.length || adjacent(trail.at(-1),index)))trail.push(index);
    else return;
    if(!quiet)stepSound(trail.length,back);
  }
  function tap(i,heardFirst=false){
    if(trail.at(-1)===i){submit();return}
    if(trail.length && !adjacent(trail.at(-1),i))trail=[];
    extend(i,heardFirst);showTrail(true);
  }
  function indexAt(rect,x,y,strict) {
    const a=(x-rect.left)*size/rect.width,b=(y-rect.top)*size/rect.height;
    if(a<0 || b<0 || a>=size || b>=size)return -1;
    if(strict && Math.hypot(a%1-.5,b%1-.5)>.42)return -1;
    return Math.floor(b)*size+Math.floor(a);
  }
  board.addEventListener('pointerdown',e=>{
    if(drag || mode==='review' || e.button!==0 || expired())return;
    const rect=board.getBoundingClientRect();
    const first=indexAt(rect,e.clientX,e.clientY,false);
    if(first<0)return;
    e.preventDefault(); board.setPointerCapture(e.pointerId);
    begin();
    drag={id:e.pointerId,rect,first,x:e.clientX,y:e.clientY,moved:false};
    if(!trail.length){draw([first]);message(layout.grid[first],'forming');stepSound(1)}
  });
  function move(e) {
    if(!drag || e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y,distance=Math.hypot(dx,dy);
    if(!drag.moved){
      if(distance<10)return;
      drag.moved=true;trail=[drag.first];
    }
    const steps=Math.max(1,Math.ceil(distance/5));
    const old=spelled();
    for(let k=1;k<=steps;k++)extend(indexAt(drag.rect,drag.x+dx*k/steps,drag.y+dy*k/steps,true));
    drag.x=e.clientX;drag.y=e.clientY;
    if(spelled()!==old || trail.length===1)showTrail(false);
  }
  board.addEventListener('pointermove',move);
  board.addEventListener('touchend',unlockAudio,{passive:true});
  board.addEventListener('pointerup',e=>{
    if(!drag || drag.id!==e.pointerId || expired())return;
    unlockAudio();
    move(e);
    const {moved,first}=drag;
    drag=null;
    if(moved && trail.length>1)submit();
    else {const heardFirst=moved || !trail.length;if(moved)trail=[];tap(first,heardFirst)}
  });
  for(const type of ['pointercancel','lostpointercapture'])board.addEventListener(type,e=>{
    if(drag && drag.id===e.pointerId)clearTrail();
  });
  board.addEventListener('contextmenu',e=>e.preventDefault());
  $('submit').onclick=submit; $('clear').onclick=clearTrail;
  document.addEventListener('keydown',e=>{
    if(stage.classList.contains('learning')||mode!=='playing'||document.querySelector('dialog[open]'))return;
    if(e.key==='Escape')clearTrail();
    if(e.key==='Backspace'){e.preventDefault();trail.pop();showTrail(true)}
    if(e.key==='Enter' && board.contains(e.target) && trail.length){e.preventDefault();submit()}
  });
  function highlight(button,word) {
    if(shown)shown.removeAttribute('aria-current');
    shown=button;button.setAttribute('aria-current','true');
    draw(routeFor(word),true); message(word+'  +'+format(points(word)),'good');
  }
  function review(filter) {
    activeFilter=filter;
    const list=$('words');
    list.replaceChildren();list.scrollTop=0;
    for(const id of ['found','missed'])$(id).setAttribute('aria-pressed',String(filter===id));
    const items=[...answers].filter(w=>submitted.has(w)===(activeFilter==='found'));
    // Give immediate extensions of words the player already noticed priority.
    const extension=w=>submitted.has(w.slice(1))||submitted.has(w.slice(0,-1));
    items.sort((a,b)=>Number(extension(b))-Number(extension(a))||b.length-a.length||a.localeCompare(b));
    const group=document.createDocumentFragment();
    for(const w of items){
      const b=document.createElement('button'),amount=document.createElement('span');
      b.textContent=w;amount.textContent=format(points(w));b.append(amount);
      b.onclick=()=>highlight(b,w);group.append(b);
    }
    list.append(group);
    if(items.length)highlight(list.firstElementChild,items[0]);
    else {message(filter==='found'?'No words found':'All words found');draw([])}
  }
  function endRound(){
    if(mode!=='playing')return;
    clearInterval(tick); clearTimeout(notice);drag=null;trail=[];tapControls(false);
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
    setMode('review');tone(418,.4);
    if(total>read(recordKey(),0))store(recordKey(),total);
    $('found').textContent='Found · '+submitted.size;
    $('missed').textContent='Missed · '+(answers.size-submitted.size);
    review(submitted.size===answers.size?'found':'missed');
  }
  $('found').onclick=()=>review('found');$('missed').onclick=()=>review('missed');
  $('retry').onclick=()=>load(true);
  $('shuffle').onclick=$('next').onclick=()=>load();
  $('finish').onclick=()=>$('confirm').showModal();
  $('end').onclick=endRound;
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
  for(const b of document.querySelectorAll('[data-size]'))b.onclick=()=>{
    if(size===Number(b.dataset.size))return;
    size=Number(b.dataset.size);store('size',size);load(false,true);
  };
  function record(){
    $('record').textContent=size+'×'+size+(duration?' timed':' untimed')+' best';
    $('best').textContent=format(read(recordKey(),0))+' pts';
  }
  function settings(){
    $('setup').hidden=mode==='playing';
    $('locked').hidden=mode!=='playing';
    $('length').value=duration;
    $('pack').replaceChildren(new Option('Starter · '+starter.length,'starter'));
    $('pack').add(new Option('Simulated','simulated'));
    if(personal.length)$('pack').add(new Option('Mine · '+personal.length,'personal'));
    $('pack').value=pack;
    record();
  }
  $('settings').onclick=()=>{if(stage.classList.contains('learning')){$('dictionary').showModal();return}settings();$('prefs').showModal()};
  $('length').onchange=()=>{
    duration=Number($('length').value);store('duration',duration);
    load(true);record();
  };
  function changePack(){
    pack=$('pack').value;store('pack',pack);
    load(false,true);record();
  }
  $('pack').onchange=changePack;
  $('import').onclick=()=>$('file').click();
  $('file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try {
      if(file.size>2500000)throw Error();
      const data=JSON.parse(await file.text());
      if(data.format!=='word-trainer-1'||!Array.isArray(data.boards)||data.boards.length>1500)throw Error();
      const clean=data.boards.map(({grid})=>{
        if(typeof grid!=='string'||!/^([A-Z]{16}|[A-Z]{25})$/.test(grid))throw Error();
        return {grid};
      });
      if(![16,25].every(len=>clean.some(b=>b.grid.length===len)))throw Error();
      personal=clean;
      const persisted=store('personal',personal);
      settings();$('pack').value='personal';changePack();
      $('packnote').textContent=clean.length+' layouts · Starter words. '+(persisted?'Saved on this device.':'Storage unavailable. This session only.');
    } catch {$('packnote').textContent='Choose a Word Trainer JSON pack with both board sizes.'}
  };
  $('sound').onclick=toggleSound;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)pendingNote=null;
    else {if(audio)unlockAudio();expired()}
  });
  soundSwitch();load(false,true);
  // Keep the Learn controls and script on the same version. Older workers ignore
  // query strings and serve their cached script until the new worker takes over.
  async function startLearn(){
    const tab=$('learnTab');
    tab.disabled=true;
    const retry=()=>{
      tab.disabled=false;tab.textContent='Retry Learn';
      tab.onclick=startLearn;
    };
    tab.textContent='Learn';
    if('serviceWorker' in navigator && location.protocol!=='file:'){
      const sw=navigator.serviceWorker, previous=sw.controller;
      sw.register('./sw.js',{updateViaCache:'none'}).catch(()=>null);
      const prefix='word-trainer-'+new URL('./',location.href).href+'-';
      if(previous && 'caches' in window){
        const keys=await caches.keys().catch(()=>[]);
        if(keys.some(key=>[prefix+'v2',prefix+'v3'].includes(key))){
          if(sw.controller===previous && previous.state==='activated'){
            const updated=await new Promise(resolve=>{
              const done=()=>{
                clearTimeout(timer);
                sw.removeEventListener('controllerchange',done);
                resolve(sw.controller!==previous);
              };
              const timer=setTimeout(done,15000);
              sw.addEventListener('controllerchange',done);
            });
            if(!updated)return retry();
          }
          $('learnStyle').href='./learn.css?v=4-current';
        }
      }
    }
    const script=document.createElement('script');
    script.src='./learn.js?v=4';
    script.onload=()=>{if(window.ratesReady)tab.disabled=false;else retry()};
    script.onerror=retry;
    document.head.append(script);
  }
  startLearn();
})();

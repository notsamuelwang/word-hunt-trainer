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
  async function getRates(){
    const r=await fetch('./frequencies.json');
    if(!r.ok)throw Error();
    return r.json();
  }
  let ratePromise;
  function rates(){
    if(!ratePromise){
      ratePromise=Promise.all([words(),getRates()]).then(([list,stats])=>{
        if(!stats.boardsPerSize||stats[4].length!==list.length||stats[5].length!==list.length)throw Error();
        return {list,stats};
      }).catch(e=>{ratePromise=null;throw e});
    }
    return ratePromise;
  }
  function percent(n,total){
    if(!n)return '—';
    const p=n*100/total;
    return p.toFixed(p>=1?2:p>=.1?3:p>=.01?4:5)+'%';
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
  return {words,generate,solve,rates,percent};
})();

// Use the same controls for Learn and review, with separate saved settings.
function makeSortMenu(id,restore,defaultColumn,changed){
  const $=id=>document.getElementById(id);
  const box=$(id), longer=id==='longerSort';
  const review=id==='missedSort'||id==='foundSort';
  const primary=makeRow('Sort by','By','column','desc',defaultColumn);
  // Keep each tie-breaker independent when switching between length and frequency.
  const rateTie=review?makeRow('Then by','Tie','rateThen','rateDesc','word'):null;
  const secondary=makeRow('Then by','Then','thenBy','thenDesc',longer?'position':'word');
  function makeRow(label,suffix,field,direction,fallback){
    const row=$('sortRow').content.firstElementChild.cloneNode(true);
    const select=row.querySelector('select'), button=row.querySelector('button');
    select.id=id+suffix;
    row.querySelector('label').htmlFor=select.id;
    row.querySelector('label').textContent=label;
    if(suffix==='Tie'){
      select.querySelectorAll('[value="4"],[value="5"]').forEach(option=>option.remove());
    }else if(suffix==='Then'){
      select.querySelector('[value="length"]').remove();
      if(longer)select.add(new Option('Match position','position'),0);
    }else if(id==='foundSort'){
      select.add(new Option('Found order','sequence'),0);
    }
    const valid=[...select.options].some(opt=>opt.value===restore[field]);
    const column=valid?restore[field]:fallback;
    const desc=valid&&typeof restore[direction]==='boolean'?restore[direction]:byFrequency(column);
    const state={row,select,button,column,desc};
    select.onchange=()=>choose(state,select.value);
    button.onclick=()=>choose(state,state.column);
    box.append(row);
    return state;
  }
  function byFrequency(column){return column==='4'||column==='5'}
  function choose(state,column){
    state.desc=state.column===column?!state.desc:byFrequency(column);
    state.column=column;
    render();
    const order={column:primary.column,desc:primary.desc,thenBy:secondary.column,thenDesc:secondary.desc};
    if(rateTie){order.rateThen=rateTie.column;order.rateDesc=rateTie.desc}
    changed(order);
  }
  function render(){
    for(const {select,button,column,desc} of [primary,secondary,rateTie].filter(Boolean)){
      select.value=column;
      const labels={word:['A–Z','Z–A'],length:['Short','Long'],position:['Early','Late'],sequence:['First','Last']};
      const [low,high]=labels[column]||['Low','High'];
      button.textContent=desc?high+' ↓':low+' ↑';
      const name=select.selectedOptions[0].textContent;
      button.setAttribute('aria-label','Reverse '+name+' order, currently '+(desc?'descending':'ascending'));
    }
    secondary.row.hidden=primary.column!=='length';
    if(rateTie)rateTie.row.hidden=!byFrequency(primary.column);
  }
  render();
  return {primary,secondary,rateTie,select:column=>choose(primary,column)};
}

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
  // Old installs defaulted to the finite pack. Start everyone on fresh boards
  // unless they explicitly choose a fixed source after this upgrade.
  const savedPack=read('source-v8','simulated');
  let pack=savedPack==='starter'?'starter':savedPack==='personal'&&personal.length?'personal':'simulated';
  let dictionaryWords,loadToken=0;
  let size = read('size',4) === 5 ? 5 : 4, duration = read('duration',80) === 0 ? 0 : 80;
  let preferredDuration=duration;
  let sound = read('sound',true), audio, pendingNote;
  let mediaMode = false;
  let mode, layout, startedAt, answers, tiles, trail, total, submitted, deadline, tick, notice;
  let drag = null, activeFilter, shown;
  const format = number => number.toLocaleString('en-US');
  const points = word => word.length >= 6 ? word.length * 400 - 1000 : [0,0,0,100,400,800][word.length];
  const adjacent = (a,b,n=size) => Math.max(Math.abs(a%n-b%n),Math.abs(Math.floor(a/n)-Math.floor(b/n)))===1;
  const recordKey = (source=pack) => ['record',size,duration,source].join('-');

  // The complete grid identifies a board. Keep attempts separate, including ties
  // and zero scores. Derive missed words from Starter, never from stored answers.
  const rounds=new Map();
  function savedList(key){
    const list=read(key,[]);
    return Array.isArray(list)?list:[];
  }
  const recent=savedList('recent-boards');
  const seen=new Set([...starter.map(b=>b.grid),...recent]);
  let historyDb,historyVolatile=false;
  function indexRound(round){
    const grid=round.grid;
    if(!/^([A-Z]{16}|[A-Z]{25})$/.test(grid)||!Array.isArray(round.found)||!Number.isFinite(round.at))return;
    if(!rounds.has(grid))rounds.set(grid,[]);
    rounds.get(grid).push(round);
    seen.add(grid);
  }
  function openHistory(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open(namespace+'history',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('rounds',{autoIncrement:true});
      req.onerror=req.onblocked=()=>reject();
      req.onsuccess=()=>{
        const db=req.result;
        db.onversionchange=()=>{db.close();historyDb=null};
        try{
          const rows=db.transaction('rounds').objectStore('rounds').getAll();
          rows.onsuccess=()=>{historyDb=db;resolve(rows.result)};
          rows.onerror=()=>reject();
        }catch{reject()}
      };
    });
  }
  async function readHistory(){
    let persisted=[];
    try{persisted=await openHistory()}catch{}
    const fallback=savedList('round-backup');
    for(const r of persisted.concat(fallback).filter(Boolean).sort((a,b)=>a.at-b.at))indexRound(r);
    $('historyTab').disabled=false;
  }
  function saveRound(round){
    indexRound(round);
    function fallback(){
      const previous=savedList('round-backup');
      if(!store('round-backup',[...previous,round])){
        historyVolatile=true;
        $('historyWarning').hidden=false;
        $('historyWarning').textContent='Storage unavailable. New scores may only last until you close this page.';
        if(mode==='review')updateBoardScores();
      }
    }
    if(!historyDb){fallback();return}
    try{
      const tx=historyDb.transaction('rounds','readwrite');
      tx.objectStore('rounds').add(round);
      tx.onabort=fallback;
      // Start committing before the page can be closed or put in the background.
      tx.commit?.();
    }catch{fallback()}
  }
  const attemptsFor=grid=>rounds.get(grid)||[];
  const bestScore=attempts=>attempts.reduce((best,r)=>Math.max(best,r.score),0);
  const playCount=n=>format(n)+(n===1?' play':' plays');
  const modeLabel=r=>r.duration?'Timed':'Untimed';
  const formatDate=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  function element(tag,text,cls){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function miniBoard(grid){
    const preview=element('div',undefined,'mini-board');
    preview.style.setProperty('--cells',Math.sqrt(grid.length));
    preview.setAttribute('aria-hidden','true');
    for(const letter of grid)preview.append(element('span',letter));
    return preview;
  }
  let historyGroups=[],historyOffset=0,lastHistoryScroll=0,shownRound;
  function historyPage(){
    const stop=Math.min(historyGroups.length,historyOffset+25);
    const fragment=document.createDocumentFragment();
    for(;historyOffset<stop;historyOffset++){
      const list=historyGroups[historyOffset],r=list.at(-1),n=Math.sqrt(r.grid.length);
      const button=element('button',undefined,'history-entry');
      const meta=element('span',undefined,'history-meta');
      meta.append(element('small',n+'×'+n+' · '+playCount(list.length)),
        element('strong',format(r.score)+' pts'),element('span','Best '+format(bestScore(list))+' · '+r.found.length+' found'),
        element('time',formatDate.format(r.at)));
      const arrow=element('span','›','chevron');arrow.setAttribute('aria-hidden','true');
      button.append(miniBoard(r.grid),meta,arrow);
      button.onclick=()=>{lastHistoryScroll=$('historyScroll').scrollTop;showAttempts(r.grid)};
      fragment.append(button);
    }
    $('historyList').append(fragment);
    $('moreBoards').hidden=historyOffset>=historyGroups.length;
  }
  function showHistory(back=false){
    $('historyTitle').textContent='History';
    $('historyBack').hidden=$('boardHistory').hidden=true;
    $('historyOverview').hidden=false;
    if(!$('historyDialog').open)$('historyDialog').showModal();
    const restore=back?historyOffset:0;
    const n=Number($('historySize').value);
    historyGroups=[...rounds.values()].filter(list=>!n||list[0].grid.length===n*n)
      .sort((a,b)=>b.at(-1).at-a.at(-1).at);
    const count=historyGroups.length;
    $('historyCount').textContent=format(count)+(count===1?' board':' boards')+' · '+playCount(historyGroups.reduce((sum,list)=>sum+list.length,0));
    $('emptyHistory').hidden=count!==0;
    $('emptyHistory').textContent=n?'No '+n+'×'+n+' rounds yet.':'Finish a round to see your score, review words and replay that board here.';
    $('historyList').replaceChildren();historyOffset=0;historyPage();
    while(historyOffset<Math.min(restore,count))historyPage();
    $('historyScroll').scrollTop=back?lastHistoryScroll:0;
    if(back)$('historySize').focus({preventScroll:true});
  }
  function showAttempts(grid){
    const attempts=attemptsFor(grid),latest=attempts.at(-1),n=Math.sqrt(grid.length);
    if(!latest)return;
    $('historyTitle').textContent='Board history';
    $('historyOverview').hidden=true;
    $('historyBack').hidden=$('boardHistory').hidden=false;
    if(!$('historyDialog').open)$('historyDialog').showModal();
    const stats=element('div',undefined,'history-meta');
    stats.append(element('small',n+'×'+n+' · '+playCount(attempts.length)),
      element('strong','Best '+format(bestScore(attempts))+' pts'),element('span','Last score '+format(latest.score)),
      element('span',format(latest.possible)+' possible words'));
    $('boardOverview').replaceChildren(miniBoard(grid),stats);
    $('replayBoard').textContent='Replay board · '+(latest.duration?'1:20':'Untimed');
    $('replayBoard').onclick=()=>openRound(latest,false);
    $('attemptCount').textContent='Past scores';
    const entries=document.createDocumentFragment();
    for(let i=attempts.length-1;i>=0;i--){
      const r=attempts[i],button=element('button',undefined,'attempt');
      const info=element('span',undefined,'history-meta');
      info.append(element('small','#'+(i+1)+' · '+formatDate.format(r.at)+(r.match?' · Challenge':'')),element('strong',format(r.score)+' pts'),
        element('span',format(r.found.length)+' found · '+modeLabel(r)+' · '+Math.floor(r.seconds/60)+':'+String(r.seconds%60).padStart(2,'0')));
      button.append(info,element('span','Review ›','see-round'));
      button.onclick=()=>openRound(r,true);
      entries.append(button);
    }
    $('attemptList').replaceChildren(entries);$('attemptList').scrollTop=0;
    $('historyBack').focus({preventScroll:true});
  }
  function openRound(round,reviewOnly){
    $('historyDialog').close();
    if(stage.classList.contains('learning'))$('playTab').click();
    load(false,{round,reviewOnly});
  }
  $('historyTab').onclick=()=>{
    if(mode==='playing')return;
    lastHistoryScroll=0;$('historySize').value='0';showHistory();
  };
  $('historyBack').onclick=()=>showHistory(true);
  $('historySize').onchange=()=>showHistory();
  $('moreBoards').onclick=historyPage;
  $('boardScores').onclick=()=>{
    lastHistoryScroll=historyOffset=0;
    $('historySize').value='0';
    showAttempts(layout.grid);
  };
  function updateBoardScores(archive=false){
    const button=$('boardScores'),attempts=attemptsFor(layout.grid);
    button.hidden=!archive&&attempts.length<=1&&!historyVolatile;
    if(!button.hidden){
      const play=attempts.indexOf(shownRound)+1;
      const prefix=historyVolatile?'Session only · ':archive?'History · ':'';
      button.textContent=prefix+'Play '+play+' of '+attempts.length+' · Best '+format(bestScore(attempts))+' · Scores ›';
    }
  }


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
    if(value!=='review')reviewVersion++;
    mode = value;
    stage.dataset.mode = mode;
    $('maxScore').hidden=$('maxWords').hidden=mode!=='review';
    for(const id of ['ready','playing']) $(id).hidden = mode !== id;
    $('summary').hidden = $('sortReview').hidden = mode !== 'review';
    $('startBoard').hidden=mode!=='ready';
    board.inert=mode==='ready';
    // Keep the letters out of the preview, including its accessibility labels.
    tiles.forEach((tile,i)=>{
      tile.disabled=mode!=='playing';
      if(mode==='ready')return;
      const letter=layout.grid[i];
      tile.textContent=letter;
      tile.setAttribute('aria-label',letter+' row '+(Math.floor(i/size)+1)+' column '+(i%size+1));
    });
  }
  const volumeSlider=$('volumeSlider');
  let volume=Math.min(100,Math.max(1,Number(read('volume',35))||35));
  let output, stalledSince, previewTimer, clockCheck, releaseTimer;
  const supportsMedia=!!navigator.audioSession&&/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>0;
  $('mediaOption').hidden=!supportsMedia;
  $('playback').checked=read('playback',true);
  function soundSwitch(){
    const button=$('sound');
    button.setAttribute('aria-pressed',String(sound));
    button.title=sound?'Mute sounds':'Turn on sounds';
    button.querySelector('use').setAttribute('href',sound?'#volume':'#muted');
    volumeSlider.value=sound?volume:0;
    $('volumeValue').textContent=volumeSlider.value+'%';
    $('testSound').textContent=sound?'Test sound':'Unmute';
  }
  function mediaPlayback(active){
    if(!supportsMedia)return;
    // Only request exclusive audio for effects when the user chose that mode.
    try{
      if(active)navigator.audioSession.type=$('playback').checked?'playback':'ambient';
      else if(mediaMode)navigator.audioSession.type='auto';
      mediaMode=active;
    }catch{}
  }
  function closeAudio(){
    clearTimeout(clockCheck);clockCheck=null;clearTimeout(previewTimer);clearTimeout(releaseTimer);
    const ctx=audio;
    audio=null;output=null;pendingNote=null;stalledSince=null;
    if(ctx){
      ctx.onstatechange=null;
      if(ctx.state!=='closed')ctx.close().catch(()=>{});
    }
    mediaPlayback(false);
  }
  // A smooth limiter gives the slider headroom for overlapping notes on fast swipes.
  const curve=Float32Array.from({length:4097},(_,i)=>.98*Math.tanh(6*(i/2048-1)));
  function unlockAudio(gesture=false){
    if(!sound||document.hidden)return;
    try{
      const now=performance.now();
      if(gesture===true&&audio&&stalledSince!=null&&now-stalledSince>550){
        const next=pendingNote;
        closeAudio();pendingNote=next;
      }
      if(!audio||audio.state==='closed'){
        const Context=window.AudioContext||window.webkitAudioContext;
        if(!Context)return;
        mediaPlayback(true);
        const ctx=audio=new Context();
        output=ctx.createGain();
        output.gain.value=volume/100;
        const limit=ctx.createWaveShaper();
        limit.curve=curve;
        output.connect(limit).connect(ctx.destination);
        ctx.onstatechange=()=>{
          if(audio!==ctx)return;
          if(ctx.state==='running'){stalledSince=null;playPending()}
          else if(ctx.state==='interrupted')stalledSince??=performance.now();
        };
      }
      if(audio.state==='suspended'||audio.state==='interrupted'){
        stalledSince??=now;
        const ctx=audio;
        ctx.resume().then(()=>{if(audio===ctx)playPending()}).catch(()=>{});
      }else if(audio.state==='running')playPending();
    }catch{closeAudio()}
  }
  function checkClock(ctx,at){
    if(clockCheck)return;
    clockCheck=setTimeout(()=>{
      clockCheck=null;
      if(audio===ctx&&ctx.currentTime===at&&!document.hidden){
        stalledSince=performance.now()-600;
      }
    },380);
  }
  function playPending(){
    if(!sound||!pendingNote||audio?.state!=='running')return;
    const {notes,at}=pendingNote;
    pendingNote=null;
    if(document.hidden||performance.now()-at>1500)return;
    const base=audio.currentTime;
    checkClock(audio,base);
    clearTimeout(releaseTimer);
    if(mediaMode&&mode!=='playing'){
      releaseTimer=setTimeout(()=>{if(mode!=='playing')closeAudio()},1000);
    }
    // A quick wooden attack and a quieter overtone keep rapid swipes distinct.
    for(const [hz,duration,gain,delay=0,bend=1] of notes){
      const start=base+delay;
      for(const [ratio,level,decay] of [[1,gain,duration],[2.64,gain*.155,duration*.31]]){
        const o=audio.createOscillator(),g=audio.createGain();
        o.frequency.setValueAtTime(hz*ratio,start);
        o.frequency.exponentialRampToValueAtTime(hz*ratio*bend,start+decay*.44);
        g.gain.setValueAtTime(0,start);
        g.gain.linearRampToValueAtTime(level,start+.003);
        g.gain.exponentialRampToValueAtTime(.0001,start+decay);
        o.connect(g).connect(output);
        o.start(start);o.stop(start+decay+.002);
      }
    }
  }
  function playNotes(notes){
    if(!sound||document.hidden)return;
    pendingNote={notes,at:performance.now()};
    unlockAudio();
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
  function setSound(on){
    sound=on;store('sound',sound);
    $('audioStatus').hidden=true;
    if(!sound)closeAudio();
    soundSwitch();
  }
  function toggleSound(){
    setSound(!sound);
    if(sound)tone(740,.28);
  }
  volumeSlider.oninput=()=>{
    const next=Number(volumeSlider.value);
    if(next>0){volume=next;store('volume',volume)}
    setSound(next>0);
    if(sound&&output)output.gain.setTargetAtTime(volume/100,audio.currentTime,.008);
  };
  volumeSlider.onchange=()=>{
    if(!sound)return;
    if(output){
      output.gain.cancelScheduledValues(audio.currentTime);
      output.gain.setValueAtTime(volume/100,audio.currentTime);
    }
    tone(740,.22);
  };
  $('playback').onchange=()=>{
    store('playback',$('playback').checked);
    if(sound){closeAudio();tone(740,.24)}
  };
  $('testSound').onclick=()=>{
    // This is also a manual restart if the browser lost its output device.
    closeAudio();setSound(true);tone(740,.28);
    const ctx=audio,start=ctx?.currentTime;
    previewTimer=setTimeout(()=>{
      if(!sound||document.hidden||ctx!==audio)return;
      const failed=!ctx||ctx.state!=='running'||ctx.currentTime===start;
      $('audioStatus').hidden=!failed;
      if(failed)$('audioStatus').textContent='Audio did not start. Try Test sound again or reopen this page.';
    },650);
  };
  function resumeOnGesture(){
    // Opening settings or muting after a switch should never start audio.
    if(pendingNote)unlockAudio(true);
  }
  // Some mobile browsers only grant audio access when the finger lifts.
  for(const type of ['touchend','pointerup','keydown']){
    document.addEventListener(type,resumeOnGesture,{capture:true,passive:true});
  }
  function leavePage(){
    // An interrupted swipe may never send pointerup or pointercancel.
    if(drag)clearTrail();
    closeAudio();
  }
  window.addEventListener('pagehide',leavePage);
  window.addEventListener('pageshow',()=>{if(!document.hidden)expired()});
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
    setMode('playing');
    message('Find a word');
    startedAt=Date.now();
    deadline = startedAt + duration*1000;
    if(duration)tick = setInterval(expired,100);
  }
  $('startBoard').onclick=begin;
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
  function choose(source,n=size){
    let choice;
    if(source==='simulated'){
      let grid;
      do {grid=TrainerWords.generate(n)} while(seen.has(grid));
      choice={grid};
    }else{
      // Rotate through fixed layouts, including across page reloads.
      const pool=(source==='personal'?personal:starter).filter(b=>b.grid.length===n*n);
      const key='next-'+source+'-'+n;
      let index=Number(read(key,0))%pool.length;
      if(pool[index].grid===layout?.grid&&pool.length>1)index=(index+1)%pool.length;
      choice=pool[index];
      store(key,(index+1)%pool.length);
    }
    seen.add(choice.grid);
    recent.push(choice.grid);
    if(recent.length>200)recent.shift();
    store('recent-boards',recent);
    return {...choice,source};
  }
  function syncSize(){
    for(const b of document.querySelectorAll('[data-size]'))b.setAttribute('aria-pressed',String(Number(b.dataset.size)===size));
  }
  async function load(retry=false,{round,reviewOnly=false,challenge=false}={}) {
    clearInterval(tick);drag=null;
    const token=++loadToken;
    const target=round||(retry?layout:null);
    const source=target?.source||pack;
    const fixed=source==='starter'&&target?starter.find(b=>b.grid===target.grid):null;
    $('startBoard').disabled=true;
    let offline=false;
    if((source!=='starter'||(target&&!fixed))&&!dictionaryWords){
      message('Loading words…');
      try{dictionaryWords=await TrainerWords.words()}
      catch{offline=true}
    }
    await historyReady;
    if(token!==loadToken)return;
    $('startBoard').disabled=false;
    if(!offline&&!historyVolatile)$('historyWarning').hidden=true;
    if(offline&&round){
      $('historyWarning').hidden=false;
      $('historyWarning').textContent='Reconnect to load the Starter dictionary, then try this board again.';
      showAttempts(round.grid);
      if(layout)return;
    }
    if(offline){
      layout=choose('starter');
      reviewOnly=false;
    }else if(round){
      size=Math.sqrt(round.grid.length);
      duration=round.duration;
      layout={grid:round.grid,source,answers:fixed?.answers};
    }else if(!target){
      duration=preferredDuration;
      layout=choose(source);
    }
    answers=layout.answers?new Set(layout.answers.split(' ')):TrainerWords.solve(layout.grid,dictionaryWords);
    submitted=new Set(reviewOnly?round.found.filter(w=>answers.has(w)):[]);
    total=reviewOnly?round.score:0; trail=[]; tiles=[];
    board.replaceChildren($('route'));
    board.parentElement.style.setProperty('--n',size);
    $('route').setAttribute('viewBox','0 0 100 100');
    $('route').setAttribute('preserveAspectRatio','none');
    [...layout.grid].forEach((_,i)=>{
      const tile=document.createElement('button');
      tile.className='tile';
      tile.textContent='?';
      tile.style.setProperty('--x',(37*i%100)+'%');
      tile.style.setProperty('--y',(67*i%100)+'%');
      tile.addEventListener('click',e=>{if(!e.detail&&mode==='playing'&&!expired())tap(i)});
      board.append(tile); tiles.push(tile);
    });
    syncSize();
    setMode('ready'); counters(); clock(duration*1000); draw([]);tapControls(false);
    const prior=attemptsFor(layout.grid);
    stage.querySelector('h1').textContent=challenge?'Challenge':'Word Trainer';
    if(challenge){
      seen.add(layout.grid);
      begin();
    }else if(reviewOnly){
      showReview(round,true);
    }else if(offline){
      message('Offline · fixed board');
    }else if(prior.length){
      message('Replay this board');
      $('message').append(element('span',playCount(prior.length)+' · Best '+format(bestScore(prior)),'prior-best'));
    }else message('Swipe to connect letters');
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
    if(drag || mode!=='playing' || e.button!==0 || expired())return;
    const rect=board.getBoundingClientRect();
    const first=indexAt(rect,e.clientX,e.clientY,false);
    if(first<0)return;
    e.preventDefault(); board.setPointerCapture(e.pointerId);
    unlockAudio(true);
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
  // Previous versions combined extension priority and longest-first in one option.
  const savedMissed=read('review-missed',{});
  const legacy=!savedMissed.column||savedMissed.column==='extension';
  const prior=legacy?(savedMissed.desc?'last':'first'):'off';
  let extensionOrder=['first','off','last'].includes(savedMissed.extensions)?savedMissed.extensions:prior;
  const reviewMenus={};
  for(const [filter,first] of [['missed','length'],['found','sequence']]){
    const key='review-'+filter;
    const saved=filter==='missed'&&legacy?{column:'length',desc:true,thenBy:'word',thenDesc:false}:read(key,{});
    reviewMenus[filter]=makeSortMenu(filter+'Sort',saved,first,order=>{
      if(filter==='missed')order.extensions=extensionOrder;
      store(key,order);
      if(mode==='review'&&activeFilter===filter)review(filter);
    });
  }
  for(const option of $('extensionOptions').querySelectorAll('input')){
    option.checked=option.value===extensionOrder;
    option.onchange=()=>{
      extensionOrder=option.value;
      store('review-missed',{...read('review-missed',{}),extensions:extensionOrder});
      review('missed');
    };
  }
  $('sortReview').onclick=()=>$('reviewSettings').showModal();
  function showOrder(filter,primary,tie,metric){
    const isMissed=filter==='missed';
    const label=({column,desc})=>{
      if(column==='word')return desc?'Z–A':'A–Z';
      if(column==='sequence')return desc?'Last found':'First found';
      return (column==='length'?'Length':column+'×'+column)+(desc?' ↓':' ↑');
    };
    const order=label(primary)+(tie?' · '+label(tie):'');
    const priority=isMissed&&extensionOrder!=='off'?', extensions '+extensionOrder:'';
    $('reviewOrder').textContent=order;
    $('reviewTitle').textContent='Sort '+filter+' words';
    $('sortReview').setAttribute('aria-label','Sort '+filter+' words'+priority+', '+order);
    $('extensionOptions').hidden=!isMissed;
    $('foundSort').hidden=isMissed;
    $('missedSort').hidden=!isMissed;
    let help='Tap the arrow to reverse the order.';
    if(primary.column==='length')help='Group by length, then sort inside each length.';
    else if(metric)help='Words with the same board count use the second sort.';
    else if(primary.column==='sequence')help='Tap the arrow to switch between your first and last finds.';
    if(metric)help+=' Rates use 10 million simulated '+metric+'×'+metric+' boards. A dash means no sightings.';
    $('reviewHelp').textContent=help;
  }
  // The Starter list is ordered by length, then by spelling. Look up only this
  // board's words instead of allocating another 275,000-entry map on the phone.
  function wordIndex(list,word){
    let low=0,high=list.length;
    while(low<high){
      const mid=(low+high)>>>1,w=list[mid];
      if(w.length<word.length||(w.length===word.length&&w<word))low=mid+1;
      else high=mid;
    }
    return low;
  }
  function highlight(button,word) {
    if(shown)shown.removeAttribute('aria-current');
    shown=button;button.setAttribute('aria-current','true');
    draw(routeFor(word),true);
    message(word,'good');
    const value=document.createElement('span');
    value.textContent='+'+format(points(word))+' pts';
    $('message').append(value);
    $('message').classList.toggle('compact',word.length>10);
  }
  let reviewVersion=0;
  async function review(filter) {
    const version=++reviewVersion;
    activeFilter=filter;
    const list=$('words'),status=$('reviewStatus');
    status.hidden=true;
    list.replaceChildren();list.scrollTop=0;
    for(const id of ['found','missed'])$(id).setAttribute('aria-pressed',String(filter===id));
    const items=filter==='found'?[...submitted]:[...answers].filter(w=>!submitted.has(w));
    const {primary,secondary,rateTie}=reviewMenus[filter];
    const byLength=primary.column==='length';
    const byRate=primary.column==='4'||primary.column==='5';
    const tie=byLength?secondary:byRate?rateTie:null;
    const metric=byRate?primary.column:byLength&&secondary.column!=='word'?secondary.column:null;
    showOrder(filter,primary,tie,metric);
    const extensions=new Map();
    if(filter==='missed'&&extensionOrder!=='off'){
      // The longest matching base gives the smallest number of added letters.
      const bases=[...submitted].sort((a,b)=>b.length-a.length);
      for(const w of items){
        const base=bases.find(f=>f.length<w.length&&(w.startsWith(f)||w.endsWith(f)));
        if(base)extensions.set(w,w.length-base.length);
      }
    }
    if(!items.length){
      message(filter==='found'?'No words found':'All words found');draw([]);return;
    }
    const alpha=(a,b)=>a<b?-1:a>b?1:0;
    let rates,frequency;
    if(metric){
      draw([]);message('Loading rates…');
      try{
        const {stats,list:dictionary}=await TrainerWords.rates();
        if(version!==reviewVersion||mode!=='review')return;
        rates=new Map(items.map(w=>[w,stats[metric][wordIndex(dictionary,w)]]));
        frequency=w=>TrainerWords.percent(rates.get(w),stats.boardsPerSize);
      }catch{
        if(version!==reviewVersion||mode!=='review')return;
        status.textContent='Frequencies unavailable. Showing A–Z until you reconnect and retry.';
        status.hidden=false;
      }
    }
    const compare=({column,desc})=>{
      const sign=desc?-1:1;
      if(column==='word')return (a,b)=>sign*alpha(a,b);
      if(column==='length')return (a,b)=>sign*(a.length-b.length);
      return rates?(a,b)=>sign*(rates.get(a)-rates.get(b)):alpha;
    };
    if(primary.column==='sequence'){
      if(primary.desc)items.reverse();
    }else{
      const first=compare(primary),second=tie?compare(tie):alpha;
      const priority=extensionOrder==='last'?-1:1;
      items.sort((a,b)=>{
        const addedA=extensions.get(a),addedB=extensions.get(b);
        if(addedA!==addedB){
          if(!addedA||!addedB)return addedA?-priority:priority;
          return addedA-addedB;
        }
        return first(a,b)||second(a,b)||alpha(a,b);
      });
    }
    const group=document.createDocumentFragment();
    let previous;
    for(const w of items){
      const added=extensions.get(w);
      const newSection=extensions.size>0&&(!previous||extensions.has(w)!==extensions.has(previous));
      const newDistance=added!==extensions.get(previous);
      const newLength=byLength&&w.length!==previous?.length;
      if(newSection||newDistance||newLength){
        const heading=document.createElement('h3');
        const section=newSection?(added?'Extensions':'Other words'):'';
        const length=byLength?w.length+' letters':'';
        const extra=added?'+'+added+(byLength?'':added===1?' letter':' letters'):'';
        heading.textContent=[section,length,extra].filter(Boolean).join(' · ');
        if(newSection)heading.className='section-start';
        group.append(heading);
      }
      previous=w;
      const b=document.createElement('button'),text=document.createElement('b'),amount=document.createElement('span');
      b.dataset.word=w;text.textContent=w;
      amount.textContent=frequency?frequency(w):format(points(w));
      b.setAttribute('aria-label',w+', '+(frequency?(amount.textContent==='—'?'not seen':amount.textContent):amount.textContent+' points'));
      if(w.length>8)b.className='long';
      b.append(text,amount);
      b.onclick=()=>highlight(b,w);group.append(b);
    }
    list.append(group);
    highlight(list.querySelector('button'),items[0]);
  }
  function endRound(){
    if(mode!=='playing')return;
    clearInterval(tick); clearTimeout(notice);drag=null;trail=[];tapControls(false);
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
    const elapsed=Math.max(0,Math.round((Date.now()-startedAt)/1000));
    const round={
      grid:layout.grid,at:Date.now(),duration,seconds:duration?Math.min(duration,elapsed):elapsed,
      found:[...submitted],score:total,possible:answers.size,source:layout.source
    };
    challenges.finish(round);
    saveRound(round);
    const key=recordKey(layout.source);
    if(total>read(key,0))store(key,total);
    showReview(round);
    // A timer that expired away from the page should not take over other audio.
    if(audio)tone(418,.4);
    challenges.afterRound();
  }
  function showReview(round,archive=false){
    shownRound=round;
    setMode('review');
    $('maxScore').textContent='Max '+format(challenges.sum(answers));
    $('maxWords').textContent='of '+format(answers.size);
    updateBoardScores(archive);
    $('found').textContent='Found · '+submitted.size;
    $('missed').textContent='Missed · '+(answers.size-submitted.size);
    review(submitted.size===answers.size?'found':'missed');
    challenges.reviewRound(round,archive);
  }
  $('found').onclick=()=>review('found');$('missed').onclick=()=>review('missed');
  $('retry').onclick=()=>load(true);
  $('shuffle').onclick=$('next').onclick=()=>load();
  $('finish').onclick=()=>$('confirm').showModal();
  $('end').onclick=endRound;
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
  for(const b of document.querySelectorAll('[data-size]'))b.onclick=()=>{
    if(size===Number(b.dataset.size))return;
    size=Number(b.dataset.size);store('size',size);load();
  };
  function record(){
    $('record').textContent=size+'×'+size+(duration?' timed':' untimed')+' best';
    $('best').textContent=format(read(recordKey(),0))+' pts';
  }
  function settings(){
    $('setup').hidden=mode==='playing';
    $('locked').hidden=mode!=='playing';
    $('length').value=duration;
    $('pack').replaceChildren(new Option('Fresh boards','simulated'),new Option('Fixed · '+starter.length,'starter'));
    if(personal.length)$('pack').add(new Option('Mine · '+personal.length,'personal'));
    $('pack').value=pack;packNote();
    record();
  }
  $('settings').onclick=()=>{if(stage.classList.contains('learning')){$('dictionary').showModal();return}settings();$('prefs').showModal()};
  $('length').onchange=()=>{
    duration=preferredDuration=Number($('length').value);store('duration',duration);
    load(true);record();
  };
  function packNote(){
    $('packnote').textContent=(pack==='simulated'?'Fresh boards are generated on your device.':'This pack has a fixed set of boards that will repeat.')+' Every board uses the Starter dictionary.';
  }
  function changePack(){
    pack=$('pack').value;store('source-v8',pack);packNote();
    load();record();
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
      for(const n of [4,5])store('next-personal-'+n,0);
      const persisted=store('personal',personal);
      settings();$('pack').value='personal';changePack();
      $('packnote').textContent=clean.length+' layouts · Starter words. '+(persisted?'Saved on this device.':'Storage unavailable. This session only.');
    } catch {$('packnote').textContent='Choose a Word Trainer JSON pack with both board sizes.'}
  };
  $('sound').onclick=toggleSound;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)leavePage();
    else expired();
  });
  // A friendly challenge travels in the link fragment, without an account or a
  // server. Version 1 uses the Starter dictionary and the 80-second timer.
  const challenges=(()=>{
    const dialog=$('challengeDialog');
    const sizes=[...document.querySelectorAll('[data-duel-size]')];
    const replies=new Map();
    let chosen=4,active,link,linkText,waiting,received,viewToken=0;
    const titleFor=n=>n+'×'+n;
    const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>n.toString(16).padStart(2,'0')).join('');
    const sum=words=>Array.from(words).reduce((n,w)=>n+points(w),0);
    const encode=s=>btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    const decode=s=>atob(s.replaceAll('-','+').replaceAll('_','/'));
    // A bit per legal answer keeps even a long list of found words compact.
    // Scores are always recomputed from words legal on the shared grid.
    function packWords(list,found){
      const mask=new Uint8Array(Math.ceil(list.length/8));
      list.forEach((w,i)=>{if(found.has(w))mask[i>>3]|=1<<(i&7)});
      return encode(String.fromCharCode(...mask));
    }
    function unpack(list,bits){
      const bytes=decode(bits);
      if(bytes.length!==Math.ceil(list.length/8))throw Error();
      const found=new Set(list.filter((w,i)=>bytes.charCodeAt(i>>3)&(1<<(i&7))));
      if(packWords(list,found)!==bits)throw Error();
      return found;
    }
    function readGrid(data){
      const grid=decode(data);
      if(!/^(?:[A-Z]{16}|[A-Z]{25})$/.test(grid)||encode(grid)!==data)throw Error();
      const vowels=[...grid].filter(c=>'AEIOU'.includes(c)).length;
      if(vowels<4)throw Error();
      for(const c of new Set(grid)){
        const count=grid.split(c).length-1;
        if(count>2&&(vowels!==5||!'AEIOU'.includes(c)))throw Error();
      }
      return grid;
    }
    function show(section,title){
      viewToken++;
      $('duelTitle').textContent=title;
      for(const id of ['duelSetup','duelInvite','duelSend','duelCompare'])$(id).hidden=id!==section;
      for(const id of ['duelLinks','duelFooter','duelNote','duelURL'])$(id).hidden=true;
      if(!dialog.open)dialog.showModal();
      dialog.scrollTop=0;
    }
    function note(text){
      $('duelNote').hidden=false;$('duelNote').textContent=text;
    }
    function shareLink(payload,isResult){
      const base=location.protocol==='file:'?'https://notsamuelwang.github.io/word-hunt-trainer/':new URL('./',location.href).href;
      link=base+'#challenge='+payload;
      linkText=isResult?'Our Word Trainer results':'Can you beat my '+titleFor(size)+' board in 80 seconds?';
      $('duelURL').value=link;
      $('duelLinks').hidden=false;
      $('duelShare').hidden=typeof navigator.share!=='function';
      $('duelShare').querySelector('span').textContent=isResult?'Send results':'Share link';
      $('duelCopy').textContent=isResult&&$('duelShare').hidden?'Copy results link':'Copy link';
      $('linkHint').textContent=isResult?'Send this link back to share both scores and word lists.':'Anyone with this link can play and compare words.';
    }
    $('duelCopy').onclick=async()=>{
      const v=viewToken,url=link;
      try{
        await navigator.clipboard.writeText(url);
        if(v===viewToken)$('linkHint').textContent='Copied! Paste the link into a message.';
      }catch{
        if(v!==viewToken)return;
        const field=$('duelURL');field.hidden=false;field.focus();field.select();
        field.setSelectionRange(0,url.length);
        $('linkHint').textContent='Copy the selected link and send it to your friend.';
      }
    };
    $('duelShare').onclick=async()=>{
      const v=viewToken;
      try{await navigator.share({title:'Word Trainer',text:linkText,url:link})}
      catch(e){if(v===viewToken&&e.name!=='AbortError')$('linkHint').textContent='Use Copy link to share in a message.'}
    };
    function selectSize(n){
      chosen=n;
      for(const b of sizes)b.setAttribute('aria-pressed',String(Number(b.dataset.duelSize)===n));
      $('startDuel').textContent='Start '+titleFor(n)+' · 1:20';
      $('sendCurrent').hidden=mode!=='review'||!shownRound.shareId||n!==size||!!shownRound.match;
    }
    sizes.forEach(b=>b.onclick=()=>selectSize(Number(b.dataset.duelSize)));
    function setup(n=size){
      show('duelSetup','Challenge a friend');
      selectSize(n);
      $('sendCurrent').textContent='Use my last score · '+format(total||0)+' pts';
    }
    function send(round){
      show('duelSend','Challenge ready');
      $('sendInfo').replaceChildren(element('strong',titleFor(size)+' · '+format(round.score)+' pts'),
        element('small','Max '+format(sum(answers))+' · '+format(round.found.length)+' of '+format(answers.size)+' words'));
      const host=packWords([...answers].sort(),new Set(round.found));
      shareLink(['1',round.shareId,encode(round.grid),host].join('.'),false);
      $('duelFooter').hidden=false;
      $('duelReview').textContent='Review board';
      $('duelRematch').textContent='New challenge';
      $('duelRematch').onclick=()=>setup();
    }
    function compare(match,role,local){
      const {grid,list,first,second}=match,n=Math.sqrt(grid.length);
      const a=role===2?second:first,b=role===2?first:second;
      const names=role?['You','Friend']:['Player 1','Player 2'];
      const x=sum(a),y=sum(b);
      show('duelCompare',x===y?'It’s a tie':role?(x>y?'You won!':'Friend won'):names[x>y?0:1]+' won');
      const cards=$('duelCards');
      cards.replaceChildren();
      [a,b].forEach((set,i)=>{
        const card=element('div',undefined,'duel-card');
        card.classList.toggle('winner',i?y>x:x>y);
        card.append(element('span',names[i]),element('strong',format(i?y:x)),element('small',format(set.size)+' found'));
        cards.append(card);
      });
      $('duelVerdict').textContent=titleFor(n)+' · Max '+format(sum(list))+' · '+(x===y?'Even scores':format(Math.abs(x-y))+' pts apart');
      const groups=[[],[],[],[]];
      for(const w of list)groups[a.has(w)?(b.has(w)?2:0):(b.has(w)?1:3)].push(w);
      const tabs=$('duelTabs'),words=$('duelWords');
      tabs.replaceChildren();
      const labels=role?['You only','Friend only','Both','Missed']:['P1 only','P2 only','Both','Missed'];
      function display(i){
        [...tabs.children].forEach((t,j)=>t.setAttribute('aria-pressed',String(i===j)));
        const fragment=document.createDocumentFragment();
        for(const w of groups[i].sort((a,b)=>b.length-a.length)){
          const row=element(local?'button':'div',undefined,'duel-word');
          row.append(element('b',w),element('span',format(points(w))));
          if(local)row.onclick=async()=>{
            dialog.close();
            const filter=submitted.has(w)?'found':'missed';
            await review(filter);
            if(mode!=='review'||shownRound!==local||activeFilter!==filter)return;
            const word=$('words').querySelector('[data-word="'+w+'"]');
            if(word){word.click();word.scrollIntoView({block:'nearest'})}
          };
          fragment.append(row);
        }
        if(!groups[i].length)fragment.append(element('p','No words in this group.'));
        words.replaceChildren(fragment);words.scrollTop=0;
      }
      labels.forEach((label,i)=>{
        const tab=element('button',label);
        tab.append(element('b',format(groups[i].length)));
        tab.onclick=()=>display(i);
        tabs.append(tab);
      });
      display(groups[1].length?1:groups[0].length?0:groups[2].length?2:3);
      if(role===2)shareLink(match.payload,true);
      $('duelFooter').hidden=false;
      $('duelReview').textContent=local?'Review board':'Done';
      $('duelRematch').textContent='Rematch';
      $('duelRematch').onclick=()=>setup(n);
    }
    function start(match){
      if(mode==='playing'||!dialog.open)return;
      const grid=match?match.grid:choose('simulated',chosen).grid;
      active=match?{id:match.id,opponent:match.host}:{id:code()};
      if(stage.classList.contains('learning'))$('playTab').click();
      dialog.close();
      load(false,{round:{grid,duration:80,source:'simulated'},challenge:true});
    }
    $('startDuel').onclick=async()=>{
      const v=viewToken;
      $('startDuel').disabled=true;
      $('duelNote').hidden=true;
      try{
        await historyReady;
        dictionaryWords=await TrainerWords.words();
        if(v===viewToken)start(null);
      }catch{note('Reconnect to load the Starter dictionary, then try again.')}
      finally{$('startDuel').disabled=false}
    };
    $('sendCurrent').onclick=()=>send(shownRound);
    $('challenge').onclick=()=>setup();
    $('acceptDuel').onclick=()=>start(received);
    function finish(round){
      if(active){
        round.shareId=active.id;round.match=active;
        active=null;
      }else if(round.duration===80&&round.source==='simulated')round.shareId=code();
    }
    function reviewRound(round,archive){
      const button=$('challengeAgain'),reply=round.shareId&&(replies.get(round.shareId)||read('reply-'+round.shareId,null));
      const guest=round.match?.opponent!==undefined;
      const action=()=>{
        const list=[...answers].sort(),own=new Set(round.found);
        const key=guest?round.match.opponent:reply;
        if(key!=null){
          try{
            const other=unpack(list,key),first=guest?other:own,second=guest?own:other;
            const payload=['1',round.shareId,encode(round.grid),packWords(list,first),packWords(list,second)].join('.');
            compare({grid:round.grid,list,first,second,payload},guest?2:1,round);
          }catch{invalid()}
        }else if(round.match)send(round);
        else setup();
      };
      button.textContent=guest||reply!=null?'Compare':round.match?'Send link':'Challenge';
      button.onclick=action;
      if(!archive&&round.match)action();
    }
    function invalid(){
      show(null,'Challenge unavailable');
      note('This link is incomplete or incompatible. Ask your friend to copy the full link again.');
    }
    async function receive(){
      if(!location.hash.startsWith('#challenge='))return;
      if(mode==='playing'){waiting=true;return}
      const payload=location.hash.slice('#challenge='.length);
      try{history.replaceState(null,'',location.pathname+location.search)}catch{}
      for(const d of document.querySelectorAll('dialog[open]'))d.close();
      show(null,'Opening challenge…');
      const v=viewToken;
      try{
        if(payload.length>6000||!/^1\.[0-9a-f]{12}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*(\.[A-Za-z0-9_-]*)?$/.test(payload))throw Error();
        const [,id,data,host,reply]=payload.split('.'),grid=readGrid(data);
        await historyReady;
        try{dictionaryWords=await TrainerWords.words()}
        catch{if(v===viewToken){show(null,'Dictionary unavailable');note('Reconnect and open the challenge link again.')}return}
        if(!dialog.open||v!==viewToken)return;
        const list=[...TrainerWords.solve(grid,dictionaryWords)].sort();
        const first=unpack(list,host);
        const local=attemptsFor(grid).find(r=>r.shareId===id);
        const guest=local?.match?.opponent!==undefined;
        if(local&&(guest?local.match.opponent:packWords(list,new Set(local.found)))!==host)throw Error();
        if(reply!==undefined){
          const second=unpack(list,reply);
          if(!local){compare({grid,list,first,second,payload},0,null);return}
          if(guest&&packWords(list,new Set(local.found))!==reply)throw Error();
          if(!guest){replies.set(id,reply);store('reply-'+id,reply)}
        }
        if(local){
          dialog.close();
          if(stage.classList.contains('learning'))$('playTab').click();
          await load(false,{round:local,reviewOnly:true});
          if(shownRound===local)$('challengeAgain').click();
          return;
        }
        received={grid,id,host};
        show('duelInvite','Friend challenge');
        $('inviteInfo').textContent=titleFor(Math.sqrt(grid.length))+' · 1:20 · Starter dictionary';
      }catch{if(v===viewToken)invalid()}
    }
    dialog.addEventListener('close',()=>{if(!dialog.open)viewToken++});
    window.addEventListener('hashchange',receive);
    function afterRound(){
      if(waiting){waiting=false;receive()}
    }
    return {receive,finish,reviewRound,afterRound,sum};
  })();
  const historyReady=readHistory();
  soundSwitch();syncSize();load().then(challenges.receive);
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
          $('learnStyle').href='./learn.css?v=12-current';
        }
      }
    }
    const script=document.createElement('script');
    script.src='./learn.js?v=12';
    script.onload=()=>{if(window.ratesReady)tab.disabled=false;else retry()};
    script.onerror=retry;
    document.head.append(script);
  }
  startLearn();
})();

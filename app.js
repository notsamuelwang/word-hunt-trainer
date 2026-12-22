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
  let sound = read('sound',true), audio;
  const pendingNotes=[];
  let resuming, nextCueTime=0;
  let mediaMode = false;
  let mode, layout, startedAt, answers, tiles, trail, total, submitted, deadline, tick, notice;
  let drag = null, activeFilter, shown;
  const format = number => number.toLocaleString('en-US');
  const points = word => word.length >= 6 ? word.length * 400 - 1000 : [0,0,0,100,400,800][word.length];
  const adjacent = (a,b,n=size) => Math.max(Math.abs(a%n-b%n),Math.abs(Math.floor(a/n)-Math.floor(b/n)))===1;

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
  // Keep locally played rounds in IndexedDB. A guest session joins exactly
  // one Google account when the player signs in on this device.
  const cloud=location.protocol==='file:'?null:window.TrainerCloud;
  const nativeTouch=window.webkit?.messageHandlers?.trainerFeedback;
  // The optional iPhone build runs as a separate guest. Google sign-in stays
  // in Safari, outside the embedded browser.
  const guestOnly=!!nativeTouch;
  const deviceRounds=[],remoteRounds=new Map(),claims=new Map();
  const roundKey=r=>r.grid+'_'+r.at;
  let resolveRestore;
  const restored=new Promise(resolve=>{resolveRestore=resolve});
  if(!cloud)resolveRestore();
  const guestKey=r=>r.session||'legacy';
  const ownerOf=r=>r.owner||claims.get(guestKey(r))||read('owner-'+guestKey(r),null);
  let reviewingArchive=false,user=null,stopSync,syncState='',syncRun=0,uploading=false,loaded=false;
  let guestSession=read('guest-session','legacy');
  let historyMulti=read('history-multi',false)===true;
  // Display names belong to a device guest or a single Google account.
  // Take a snapshot at Start so renaming never rewrites an old match.
  const validName=name=>typeof name==='string'&&/^[A-Za-z0-9_]{3,20}$/.test(name);
  const guestName=()=> 'Guest'+(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
  const localNameKey=()=>user?'name-user-'+user.uid:'name-guest-'+guestSession;
  function initialName(fallback){
    const key=localNameKey(),value=read(key,null);
    if(validName(value))return value;
    const name=validName(fallback)?fallback:guestName();
    store(key,name);
    return name;
  }
  let username=initialName(),stopProfile,profilePending=false,writingName=false;
  function drawProfile(reset=false){
    const field=$('username');
    if(reset||!$('prefs').open||field.value===field.defaultValue){
      field.defaultValue=username;field.value=username;
    }
    $('saveName').disabled=field.value.trim()===username;
    $('duelUsername').textContent=username;
    if($('statsDialog').open)statsUI.identity();
    $('profileSignIn').hidden=$('duelSignIn').hidden=!!user||!cloud||guestOnly;
    $('profileAccount').hidden=!user;
    $('profileStatus').textContent=user?
      (profilePending?'Saved here · Waiting to sync':'Signed in with Google · Shared in new matches'):
      guestOnly?'Friends see this name. Games are saved on this iPhone.':'Friends see this name. Sign in to sync your history.';
  }
  async function sendName(){
    if(!user||!cloud?.saveProfile||writingName)return;
    const uid=user.uid,name=username,run=syncRun;
    writingName=true;profilePending=true;drawProfile();
    try{
      await cloud.saveProfile(uid,name);
      if(run!==syncRun)return;
      if(name===username){profilePending=false;store('name-pending-'+uid,false)}
    }catch{
      if(run===syncRun)store('name-pending-'+uid,true);
    }finally{
      if(run===syncRun){
        writingName=false;drawProfile();
        if(username!==name)sendName();
      }
    }
  }
  function loadProfile(previous){
    stopProfile?.();stopProfile=null;writingName=false;
    username=initialName(user&&!previous?username:null);
    profilePending=!!user&&read('name-pending-'+user.uid,false);
    drawProfile(previous!==user?.uid);
    if(!user||!cloud?.profile)return;
    const run=syncRun;
    stopProfile=cloud.profile(user.uid,remote=>{
      if(run!==syncRun||writingName)return;
      if(profilePending||!validName(remote)){sendName();return}
      username=remote;store(localNameKey(),username);drawProfile();
    },()=>{if(run===syncRun){profilePending=true;drawProfile()}});
  }
  function saveUsername(){
    const value=$('username').value.trim();
    if(!validName(value)){
      $('profileStatus').textContent='Use 3–20 letters, numbers or underscores.';
      return false;
    }
    if(value!==username){
      username=value;store(localNameKey(),value);
      if(user){store('name-pending-'+user.uid,true);sendName()}
    }
    drawProfile(true);
    if(!profilePending)$('profileStatus').textContent='Saved · Friends will see '+username+' in new matches.';
    return true;
  }
  $('username').oninput=()=>{
    const value=$('username').value.trim();
    $('saveName').disabled=value===username;
    $('profileStatus').textContent=validName(value)?'Friends see this name in new matches.':'Use 3–20 letters, numbers or underscores.';
  };
  $('username').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(saveUsername())e.target.blur()}};
  $('saveName').onclick=saveUsername;
  $('prefs').addEventListener('close',()=>{
    if(validName($('username').value.trim())&&$('username').value.trim()!==username)saveUsername();
    drawProfile(true);
  });
  async function profileLogin(){
    if(user||!cloud)return;
    if($('prefs').open&&!saveUsername())return;
    const button=$('prefs').open?$('profileSignIn'):$('duelSignIn');
    button.disabled=true;
    try{await cloud.login()}
    catch(e){
      if(e.code!=='auth/popup-closed-by-user'&&e.code!=='auth/cancelled-popup-request'){
        if($('prefs').open)$('profileStatus').textContent='Sign-in failed. Allow pop-ups and try again.';
        else if($('challengeDialog').open){
          $('duelNote').hidden=false;$('duelNote').textContent='Sign-in failed. Allow pop-ups or play as a guest.';
        }
      }
    }finally{button.disabled=false}
  }
  $('profileSignIn').onclick=$('duelSignIn').onclick=profileLogin;
  $('profileAccount').onclick=()=>{$('prefs').close();$('historyTab').click()};
  drawProfile(true);
  function accountUI(state=syncState){
    syncState=state;
    $('accountAction').hidden=!cloud||guestOnly;
    $('accountAction').textContent=user?'Sign out':'Sign in with Google';
    $('accountName').textContent=user?user.email:guestOnly?'Saved on this iPhone':'Save your history';
    $('syncState').textContent=guestOnly?'Open the website in Safari for Google sign-in.':!cloud?'On this device only. Open the website to sync.':
      user&&!navigator.onLine?'Offline · Will sync when online':state||
      (user?'Syncing…':'Sign in to sync these rounds across devices.');
    $('retrySync').hidden=!user||state!=='Sync paused';
    if($('statsDialog').open)statsUI.identity();
  }
  function rebuildHistory(){
    const visible=new Map(remoteRounds);
    for(const r of deviceRounds){
      if(ownerOf(r)!==(user?.uid||null))continue;
      const key=roundKey(r),remote=visible.get(key);
      if(remote?.standings)r.standings=remote.standings;
      if(remote?.peer!=null){r.peer=remote.peer;r.friendScore=remote.friendScore;r.friendName=remote.friendName}
      visible.set(key,r);
    }
    rounds.clear();
    for(const r of [...visible.values()].sort((a,b)=>a.at-b.at))indexRound(r);
    if($('historyDialog').open&&!$('historyOverview').hidden){
      const top=$('historyScroll').scrollTop,limit=historyOffset;
      showHistory();
      while(historyOffset<Math.min(limit,historyGroups.length))historyPage();
      $('historyScroll').scrollTop=top;
    }
    if(mode==='review'&&attemptsFor(layout.grid).length)updateBoardScores(reviewingArchive);
    if($('prefs').open)record();
    if($('statsDialog').open)statsUI.refresh();
    challenges.queueChecks();
  }
  function parseRound(key,data){
    try{
      const r=JSON.parse(data);
      if(!r||typeof r.grid!=='string'||!/^([A-Z]{16}|[A-Z]{25})$/.test(r.grid)||
         !Number.isSafeInteger(r.at)||r.at<0||r.at>8640000000000000||roundKey(r)!==key||
         ![0,80].includes(r.duration)||![r.seconds,r.score,r.possible].every(v=>Number.isSafeInteger(v)&&v>=0)||
         !['simulated','personal','starter'].includes(r.source)||!Array.isArray(r.found)||
         !r.found.every(w=>typeof w==='string'&&/^[A-Z]{3,25}$/.test(w)))return;
      if(r.match&&(!/^(?:[a-f0-9]{12}|[a-f0-9]{32})$/.test(r.shareId)||r.shareId!==r.match.id||
         (r.match.seat!==undefined&&!['a','b'].includes(r.match.seat))))return;
      if(r.match?.player&&(!/^[a-f0-9]{32}$/.test(r.match.player)||!validName(r.match.name)))return;
      delete r.session;
      r.owner=user.uid;
      return r;
    }catch{}
  }
  async function flushRounds(){
    if(!user||!loaded||uploading)return;
    const run=syncRun,missing=new Map();
    for(const r of deviceRounds.concat([...remoteRounds.values()])){
      if(ownerOf(r)!==user.uid)continue;
      const key=roundKey(r),existing=remoteRounds.get(key);
      const peer=r.match?challenges.peerFor(r):null;
      const name=peer!=null?challenges.opponent(r):'';
      const score=peer!=null?challenges.scoreFor(r):null;
      const group=r.match?.player&&r.match.guest?challenges.standings(r):null;
      const more=group?.rows?.length>(existing?.standings?.rows?.length||0);
      if(existing&&!more&&(peer==null||(existing.peer!=null&&(!name||existing.friendName)&&
        (!Number.isSafeInteger(score)||Number.isSafeInteger(existing.friendScore)))))continue;
      const {owner,session,...data}=r;
      if(peer!=null){
        data.peer=peer;
        if(name)data.friendName=name;
        if(Number.isSafeInteger(score))data.friendScore=score;
      }
      if(more)data.standings=group;
      const record=JSON.stringify(data);
      if(record.length<80000&&parseRound(key,record))missing.set(key,record);
    }
    if(!missing.size){accountUI('Synced');return}
    uploading=true;accountUI('Saving…');
    try{
      await cloud.upload(user.uid,[...missing]);
      if(run!==syncRun)return;
      for(const [key,data] of missing){
        const saved=parseRound(key,data);
        if(saved&&(saved.peer!=null||remoteRounds.get(key)?.peer==null))remoteRounds.set(key,saved);
      }
      uploading=false;flushRounds();
    }catch{
      if(run===syncRun){uploading=false;accountUI('Sync paused')}
    }
  }
  function connectAccount(next){
    const run=++syncRun;
    stopSync?.();stopSync=null;loaded=uploading=false;
    const previous=user?.uid;
    user=next;
    if(user){
      const session=guestSession;
      if(!read('owner-'+session,null)&&deviceRounds.some(r=>!ownerOf(r)&&guestKey(r)===session)){
        claims.set(session,user.uid);store('owner-'+session,user.uid);
        guestSession=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
        store('guest-session',guestSession);
      }
    }
    loadProfile(previous);
    if(previous!==user?.uid){
      challenges.stopAll();
      if($('statsDialog').open)$('renameProfile').hidden=true;
      remoteRounds.clear();
      if(!$('boardHistory').hidden&&$('historyDialog').open)showHistory();
      if(previous&&mode==='review')load();
    }
    accountUI('');rebuildHistory();
    if(!user){resolveRestore();return}
    stopSync=cloud.subscribe(user.uid,entries=>{
      if(run!==syncRun)return;
      remoteRounds.clear();
      for(const [key,data] of entries){
        const r=parseRound(key,data);
        if(r)remoteRounds.set(key,r);
      }
      loaded=true;rebuildHistory();resolveRestore();flushRounds();
    },()=>{if(run===syncRun){resolveRestore();accountUI('Sync paused')}});
  }
  $('accountAction').onclick=async()=>{
    const button=$('accountAction');
    button.disabled=true;
    try{
      if(user)await cloud.logout();
      else await cloud.login();
    }catch(e){
      accountUI(e.code==='auth/popup-closed-by-user'||e.code==='auth/cancelled-popup-request'?'':e.code==='auth/popup-blocked'?
        'Allow pop-ups and try again.':'Couldn’t connect. Try again in Safari or Chrome.');
    }finally{button.disabled=false}
  };
  $('retrySync').onclick=()=>connectAccount(user);
  window.addEventListener('offline',()=>accountUI());
  window.addEventListener('online',()=>{if(user)connectAccount(user);else accountUI()});
  function matchLine(r){
    const line=element('span',challenges.summary(r),'match-line');
    line.dataset.matchStatus=r.shareId;
    return line;
  }
  const inMode=r=>Boolean(r.match)===historyMulti;
  function setHistoryMode(multi){
    historyMulti=multi;store('history-multi',multi);
    $('soloHistory').setAttribute('aria-pressed',String(!multi));
    $('multiHistory').setAttribute('aria-pressed',String(multi));
  }
  $('soloHistory').onclick=()=>{setHistoryMode(false);showHistory()};
  $('multiHistory').onclick=()=>{setHistoryMode(true);showHistory()};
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
    for(const r of persisted.concat(fallback).filter(Boolean))deviceRounds.push(r);
    rebuildHistory();setHistoryMode(historyMulti);accountUI();
    cloud?.observe(next=>connectAccount(next));
    $('profileTab').disabled=$('historyTab').disabled=false;
  }
  function saveRound(round){
    if(user)round.owner=user.uid;
    else round.session=guestSession;
    deviceRounds.push(round);indexRound(round);
    if(!round.match?.shared)setHistoryMode(!!round.match);
    flushRounds();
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
  function withShare(button,r){
    const row=element('div',undefined,'score-row');
    const share=element('button','Share','score-share');
    share.prepend($('sharePlayed').querySelector('svg').cloneNode(true));
    share.setAttribute('aria-label','Share board · '+format(r.score)+' points · '+formatDate.format(r.at));
    share.onclick=()=>challenges.sharePlayed(r);
    row.append(button,share);
    return row;
  }
  function matchCount(attempts){
    if(!attempts.some(r=>r.match?.shared))return playCount(attempts.length);
    return format(attempts.length)+(attempts.length===1?' match':' matches');
  }
  function historyPage(){
    const stop=Math.min(historyGroups.length,historyOffset+25);
    const fragment=document.createDocumentFragment();
    for(;historyOffset<stop;historyOffset++){
      const list=historyGroups[historyOffset],r=list.at(-1),n=Math.sqrt(r.grid.length);
      const button=element('button',undefined,'history-entry');
      const meta=element('span',undefined,'history-meta');
      meta.append(element('small',n+'×'+n+' · '+matchCount(list)),
        element('strong',r.match?.seat?'You · '+format(r.score):format(r.score)+' pts'),
        r.match?.seat?matchLine(r):element('span','Best '+format(bestScore(list))+' · '+r.found.length+' found'),
        element('time',formatDate.format(r.at)));
      button.append(miniBoard(r.grid),meta);
      button.onclick=()=>{
        lastHistoryScroll=$('historyScroll').scrollTop;
        if(r.match?.seat&&list.length===1)openRound(r,true);
        else showAttempts(r.grid);
      };
      fragment.append(withShare(button,r));
    }
    $('historyList').append(fragment);
    challenges.queueChecks();
    $('moreBoards').hidden=historyOffset>=historyGroups.length;
  }
  function showHistory(back=false){
    $('historyTitle').textContent='History';
    $('historyBack').hidden=$('boardHistory').hidden=true;
    $('historyOverview').hidden=false;
    if(!$('historyDialog').open)$('historyDialog').showModal();
    const restore=back?historyOffset:0;
    const n=Number($('historySize').value);
    historyGroups=[...rounds.values()].map(list=>list.filter(inMode)).filter(list=>list.length&&(!n||list[0].grid.length===n*n))
      .sort((a,b)=>b.at(-1).at-a.at(-1).at);
    const count=historyGroups.length;
    $('refreshMatches').hidden=!historyMulti||!count||!cloud;
    $('historyCount').textContent=format(count)+(count===1?' board':' boards')+' · '+matchCount(historyGroups.flat());
    $('emptyHistory').hidden=count!==0;
    $('emptyHistory').textContent=n?'No '+n+'×'+n+' rounds yet.':historyMulti?'Send a board from Challenge. Finished matches and results will appear here.':'Finish a solo round to review your words and replay the board here.';
    $('historyList').replaceChildren();historyOffset=0;historyPage();
    while(historyOffset<Math.min(restore,count))historyPage();
    $('historyScroll').scrollTop=back?lastHistoryScroll:0;
    if(back)$('historySize').focus({preventScroll:true});
  }
  function showAttempts(grid){
    const attempts=attemptsFor(grid).filter(inMode),latest=attempts.at(-1),n=Math.sqrt(grid.length);
    if(!latest)return;
    $('historyTitle').textContent='Board history';
    $('historyOverview').hidden=true;
    $('historyBack').hidden=$('boardHistory').hidden=false;
    if(!$('historyDialog').open)$('historyDialog').showModal();
    const stats=element('div',undefined,'history-meta');
    stats.append(element('small',n+'×'+n+' · '+matchCount(attempts)),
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
      info.append(element('small','#'+(i+1)+' · '+formatDate.format(r.at)+(r.match?.shared?' · Sent':r.match?' · Challenge':'')),element('strong',format(r.score)+' pts'),
        element('span',format(r.found.length)+' found · '+modeLabel(r)+' · '+Math.floor(r.seconds/60)+':'+String(r.seconds%60).padStart(2,'0')));
      if(r.match?.seat)info.append(matchLine(r));
      button.append(info,element('span',r.match?.seat?'Results ›':'Review ›','see-round'));
      button.onclick=()=>openRound(r,true);
      entries.append(withShare(button,r));
    }
    $('attemptList').replaceChildren(entries);$('attemptList').scrollTop=0;
    $('historyBack').focus({preventScroll:true});challenges.queueChecks();
  }
  function openRound(round,reviewOnly){
    $('historyDialog').close();
    if(stage.classList.contains('learning'))$('playTab').click();
    load(false,{round,reviewOnly}).then(()=>{
      if(reviewOnly&&round.match?.seat&&mode==='review'&&shownRound===round)$('challengeAgain').click();
    });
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
    setHistoryMode(!!shownRound?.match);showAttempts(layout.grid);
  };
  function updateBoardScores(archive=false){
    const button=$('boardScores'),attempts=attemptsFor(layout.grid).filter(r=>!!r.match===!!shownRound?.match);
    button.hidden=!archive&&attempts.length<=1&&!historyVolatile;
    if(!button.hidden&&attempts.length){
      const play=attempts.findIndex(r=>roundKey(r)===roundKey(shownRound))+1;
      const prefix=historyVolatile?'Session only · ':archive?'History · ':'';
      button.textContent=prefix+(shownRound.match?.seat?'Match ':'Play ')+play+' of '+attempts.length+' · Best '+format(bestScore(attempts))+' · Scores ›';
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
  let clockReading,clockMovedAt;
  const supportsMedia=!!navigator.audioSession&&/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>0;
  $('mediaOption').hidden=!supportsMedia;
  $('playback').checked=read('playback',true);
  // Sound and touch feedback have independent preferences. Some WebKit versions
  // only produce tactile feedback for a native switch during a touch gesture.
  const directVibration=!!nativeTouch||typeof navigator.vibrate==='function';
  const touchSwitch=!directVibration&&navigator.maxTouchPoints>0&&'switch' in document.createElement('input')
    && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const vibration=$('vibration');
  vibration.checked=read('vibration',true)!==false;
  $('touchFeedback').hidden=!directVibration&&!touchSwitch&&!navigator.maxTouchPoints;
  $('vibrationNote').hidden=directVibration;
  $('vibrationNote').textContent=touchSwitch?'iPhone Safari may give a light click on touch. Full vibration patterns need a native app.':'This browser does not support vibration.';
  vibration.disabled=$('testVibration').disabled=!directVibration&&!touchSwitch;
  if(vibration.disabled)vibration.checked=false;
  let lastTouch=-100;
  function buzz(kind){
    if(document.hidden||!vibration.checked)return;
    const now=performance.now();
    if(kind==='tile'&&now-lastTouch<32)return;
    lastTouch=now;
    try{
      if(nativeTouch){nativeTouch.postMessage(kind);return}
      if(directVibration){
        const pattern={tile:8,good:24,bad:13,again:[10,36,10],finish:[24,65,32],result:[35,65,35],test:[24,55,26]};
        navigator.vibrate(pattern[kind]||12);
      }else if(touchSwitch&&kind!=='result'&&navigator.userActivation?.isActive!==false){
        const label=document.createElement('label'),control=document.createElement('input');
        control.type='checkbox';control.setAttribute('switch','');control.tabIndex=-1;
        label.setAttribute('aria-hidden','true');label.className='touch-pulse';label.append(control);
        (document.querySelector('dialog[open]')||document.body).append(label);
        try{label.click()}finally{label.remove()}
      }
    }catch{}
  }
  vibration.onchange=()=>{
    store('vibration',vibration.checked);
    if(vibration.checked)buzz('test');
    else if(nativeTouch)nativeTouch.postMessage('stop');
    else if(directVibration){try{navigator.vibrate(0)}catch{}}
  };
  $('testVibration').onclick=()=>{
    if(!vibration.checked){vibration.checked=true;store('vibration',true)}
    buzz('test');
  };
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
    audio=null;output=null;resuming=null;stalledSince=null;
    pendingNotes.length=0;nextCueTime=0;clockReading=undefined;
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
      // Some interrupted outputs still report "running" on a frozen clock.
      const frozen=audio?.state==='running'&&audio.currentTime<=clockReading&&now-clockMovedAt>240;
      if(audio&&(gesture||pendingNotes.length)&&
          (frozen||audio.state==='interrupted'||(stalledSince!=null&&now-stalledSince>550))){
        const queued=pendingNotes.splice(0);
        closeAudio();pendingNotes.push(...queued);
      }
      if(!audio||audio.state==='closed'){
        const Context=window.AudioContext||window.webkitAudioContext;
        if(!Context)return;
        mediaPlayback(true);
        const ctx=audio=new Context();
        nextCueTime=0;clockReading=undefined;
        output=ctx.createGain();
        output.gain.value=volume/100;
        const limit=ctx.createWaveShaper();
        limit.curve=curve;
        output.connect(limit).connect(ctx.destination);
        ctx.onstatechange=()=>{
          if(audio!==ctx)return;
          if(ctx.state==='running'){stalledSince=null;playPending()}
          else if(ctx.state==='interrupted')closeAudio();
        };
      }
      if(audio.state==='suspended'||audio.state==='interrupted'){
        stalledSince??=now;
        // Retry on a real gesture, not once per tile while a resume is pending.
        if(resuming===audio&&!gesture)return;
        const ctx=resuming=audio;
        ctx.resume().then(()=>{if(audio===ctx)playPending()}).catch(()=>{}).finally(()=>{
          if(resuming===ctx)resuming=null;
        });
      }else if(audio.state==='running')playPending();
    }catch{closeAudio()}
  }
  function checkClock(ctx,at){
    if(at!==clockReading){clockReading=at;clockMovedAt=performance.now()}
    // Take one more sample before idle. Never start audio from a timer.
    clearTimeout(clockCheck);
    clockCheck=setTimeout(()=>{
      if(audio===ctx&&ctx.state==='running'&&ctx.currentTime>clockReading){
        clockReading=ctx.currentTime;clockMovedAt=performance.now();
      }
    },240);
  }
  function playPending(){
    if(!sound||!pendingNotes.length||audio?.state!=='running')return;
    const now=performance.now(),clock=audio.currentTime;
    if(document.hidden){pendingNotes.length=0;return}
    checkClock(audio,clock);
    clearTimeout(releaseTimer);
    if(mediaMode&&mode!=='playing'){
      releaseTimer=setTimeout(()=>{if(mode!=='playing')closeAudio()},1000);
    }
    // One pointer event can cross an entire row. Give each cue a distinct
    // onset on the audio clock, with at most 80 ms of delay on a burst.
    for(const {notes,at} of pendingNotes.splice(0)){
      if(now-at>350)continue;
      const base=Math.max(clock,Math.min(nextCueTime,clock+.080));
      nextCueTime=base+.016;
      renderNotes(notes,base);
    }
  }
  // One short mallet contact, a pitched body and a quicker upper resonance.
  // All voices share the existing volume control and soft limiter.
  let strikeBuffer;
  function strike(t,level){
    if(strikeBuffer?.sampleRate!==audio.sampleRate){
      const rate=audio.sampleRate;
      strikeBuffer=audio.createBuffer(1,Math.ceil(rate*.014),rate);
      // A short, filtered noise impulse models a light tap on the wood.
      const data=strikeBuffer.getChannelData(0);
      let seed=93,low=0,high=0;
      for(let i=0;i<data.length;i++){
        seed=seed*16807%2147483647;
        const x=seed/1073741824-1;
        low+=.09*(x-low);
        high+=.32*(x-high);
        data[i]=(high-low)*Math.min(1,i/(rate*.0004))*Math.exp(-i/(rate*.00215));
      }
    }
    const hit=audio.createBufferSource(),env=audio.createGain();
    hit.buffer=strikeBuffer;
    env.gain.value=level;
    hit.connect(env).connect(output);
    hit.start(t);
  }
  function renderNotes(notes,base){
    function partial(start,hz,level,attack,life,bend=1){
      const osc=audio.createOscillator(),env=audio.createGain();
      osc.frequency.setValueAtTime(hz,start);
      if(bend!==1)osc.frequency.exponentialRampToValueAtTime(hz*bend,start+life*.4);
      env.gain.setValueAtTime(0,start);
      env.gain.linearRampToValueAtTime(level,start+attack);
      env.gain.exponentialRampToValueAtTime(.00001,start+life);
      osc.connect(env).connect(output);
      osc.start(start);osc.stop(start+life+.001);
    }
    for(const [hz,life,level,delay=0,bend=1,voice='bell'] of notes){
      const t=base+delay;
      if(voice==='bell'){
        partial(t,hz,level,.0028,life,bend);
        partial(t,hz*2.005,level*.26,.0014,life*.62);
        partial(t,hz*3.01,level*.13,.001,life*.29);
      }else{
        // Keep the higher strike short and capped on long swipes.
        const hard=voice==='tile';
        partial(t,hz,level,.0018,life,bend);
        partial(t,hz*2.15,level*(hard ? .46 : .34),.00065,.045,.86);
        partial(t,Math.min(4500,hz*4.07),level*(hard ? .21 : .14),.00065,.037,.965);
        strike(t,level*(hard ? 1.77 : .85));
      }
    }
  }
  function playNotes(notes){
    if(!sound||document.hidden)return;
    // At most one row plus the word result can wait for an audio unlock.
    if(pendingNotes.length===6)pendingNotes.shift();
    pendingNotes.push({notes,at:performance.now()});
    unlockAudio();
  }
  function tone(hz,seconds=.12){playNotes([[hz,seconds,.16]])}
  const tilePitches=[440,493.88,554.37,587.33,659.25,739.99,830.61,880,987.77,1108.73,1174.66,1318.51];
  function stepSound(length,back=false){
    buzz('tile');
    const i=Math.min(tilePitches.length-1,Math.max(0,length-1));
    const pitch=tilePitches[i];
    playNotes(back?[[pitch,.067,.108,0,.82,'back']]:[[pitch,.092,.143-i*.0018,0,.92,'tile']]);
  }
  function feedback(kind,length){
    if(kind==='again')playNotes([[523.25,.086,.115,0,.98,'soft'],[440,.095,.11,.065,.96,'soft']]);
    else if(kind==='bad')playNotes([[370,.145,.125,0,.65,'soft']]);
    else{
      const notes=[[659.25,.155,.135],[987.77,.24,.145,.052]];
      if(length>=5)notes.push([1318.51,.25,.11,.108]);
      playNotes(notes);
    }
  }
  function endChime(){
    playNotes([[880,.16,.135],[659.25,.19,.13,.085],[440,.38,.155,.17]]);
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
  function resumeOnGesture(e){
    // A pending swipe must not start audio on a Settings or Mute tap.
    if(pendingNotes.length&&board.contains(e.target))unlockAudio(true);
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
  function returnToPage(){
    if(document.hidden)return;
    // Focus may return without a matching pagehide. Discard stale output,
    // but wait for the next real effect before asking for audio again.
    leavePage();
    expired();
  }
  window.addEventListener('pagehide',leavePage);
  window.addEventListener('pageshow',e=>{if(e.persisted)returnToPage()});
  window.addEventListener('blur',e=>{if(e.target===window)leavePage()});
  window.addEventListener('focus',e=>{if(e.target===window)returnToPage()});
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
    buzz(effect);feedback(effect,word.length);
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
    const prior=attemptsFor(layout.grid).filter(r=>!r.match);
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
    showReview(round);
    // A timer that expired away from the page should not take over other audio.
    if(audio)endChime();
    buzz('finish');
    challenges.afterRound();
  }
  function showReview(round,archive=false){
    shownRound=round;reviewingArchive=archive;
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
    $('record').textContent=size+'×'+size+(duration?' timed':' untimed')+' best · first plays';
    const stats=TrainerStats.history([...rounds.values()].flat());
    const best=bestScore(TrainerStats.select(stats,{size,duration,mode:'all'}).rounds);
    $('best').textContent=format(best)+' pts';
  }
  function settings(){
    $('setup').hidden=mode==='playing';
    $('profileSettings').hidden=mode==='playing';drawProfile(true);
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
    else returnToPage();
  });
  // New groups have a v4 link. Legacy challenges keep their original two-player access.
  const challenges=(()=>{
    const dialog=$('challengeDialog');
    const sizes=[...document.querySelectorAll('[data-duel-size]')];
    const replies=new Map();
    let chosen=4,active,link,linkText,waiting,received,viewToken=0;
    const titleFor=n=>n+'×'+n;
    const code=(bytes=6)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),n=>n.toString(16).padStart(2,'0')).join('');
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
    function readGrid(data,custom=false){
      const grid=decode(data);
      if(!/^(?:[A-Z]{16}|[A-Z]{25})$/.test(grid)||encode(grid)!==data)throw Error();
      if(custom)return grid;
      const vowels=[...grid].filter(c=>'AEIOU'.includes(c)).length;
      if(vowels<4)throw Error();
      for(const c of new Set(grid)){
        const count=grid.split(c).length-1;
        if(count>2&&(vowels!==5||!'AEIOU'.includes(c)))throw Error();
      }
      return grid;
    }
    function show(section,title){
      viewToken++;pendingShare=null;
      $('standings').hidden=true;
      for(const id of ['duelCards','duelVerdict','duelTabs','duelWords'])$(id).hidden=false;
      $('inviteText').textContent='You have 80 seconds on the same board. Your friend’s words and score stay hidden until you finish.';
      $('inviteClock').hidden=false;
      dialog.insertBefore($('duelLinks'),$('duelNote'));
      $('duelTitle').textContent=title;
      $('duelIdentity').hidden=section!=='duelSetup'&&section!=='duelInvite';
      $('shareCompared').hidden=$('checkResults').hidden=$('editFriend').hidden=$('labelFriend').hidden=true;
      for(const id of ['duelSetup','duelInvite','duelSend','duelPlayed','duelCompare'])$(id).hidden=id!==section;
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
    let draft,pendingShare;
    // A completed-board invite has a target score and no answers. For
    // comparisons we recalculate both scores from the shared word lists.
    // Re-sharing the same attempt invites more friends into the same group.
    const playedLink=(r,name)=>['3',r.shareId,encode(r.grid),r.duration,name,r.score].join('.');
    function sharePlayed(r){
      if(!r||mode==='playing')return;
      const {grid,duration,source,score,seconds,possible}=r;
      const prior=r.match?.player?r:attemptsFor(grid).find(a=>a.match?.player&&a.match.originalAt===r.at);
      const n=Math.sqrt(grid.length),id=prior?.shareId||code(16),name=prior?.match.name||username;
      show('duelPlayed','Share this board');
      const match={id,seat:'a',guest:!user,name,shared:true,player:code(16),originalAt:r.at};
      const copy={grid,duration,source,score,seconds,possible,found:[...r.found],shareId:id,match};
      pendingShare={round:prior||copy,account:user?.uid,session:guestSession};
      shareLink(['4',id,encode(grid),duration,name,score].join('.'),false);
      linkText='I played this '+titleFor(n)+' board and scored '+format(score)+' points. '+
        (duration?'Can you beat me in 80 seconds?':'It’s untimed. Can you beat my score?');
      $('playedMessage').textContent=linkText;
      $('playedBy').textContent='Playing as '+name;
      $('duelShare').querySelector('span').textContent='Share board';
      $('duelCopy').textContent='Copy message';
      $('linkHint').textContent='Send this link to your group. Everyone who finishes can see the leaderboard and compare words.';
    }
    $('sharePlayed').onclick=()=>sharePlayed(shownRound);
    function recordShare(){
      const {round,account,session}=pendingShare;
      if(round.at!==undefined)return;
      if(user?.uid!==account||session!==guestSession){
        note('Account changed. Share again from your history to track results.');
        return;
      }
      round.at=Date.now();
      store('outgoing-'+round.shareId,true);
      saveRound(round);
      startCheck(round);
      queueChecks();
      if($('historyDialog').open&&historyMulti){
        if($('boardHistory').hidden)showHistory();
        else showAttempts(round.grid);
      }
      if(mode==='review'&&shownRound?.grid===round.grid)updateBoardScores(reviewingArchive);
    }
    function markShared(v){
      if(v!==viewToken)return;
      if(pendingShare){recordShare();return}
      if($('duelSetup').hidden)return;
      draft.sent=true;
      store('outgoing-'+draft.id,true);
      store('sent-board',draft);
      $('startDuel').disabled=false;
      $('newInvite').hidden=false;
      $('startDuel').textContent='Start '+titleFor(chosen)+' · 1:20';
    }
    $('duelCopy').onclick=async()=>{
      const v=viewToken,url=pendingShare?linkText+'\n'+link:link;
      try{
        await navigator.clipboard.writeText(url);
        if(v!==viewToken)return;
        markShared(v);
        $('linkHint').textContent=pendingShare?'Copied! Send the same message to as many friends as you like.':'Copied! Send the link in a message'+($('duelSetup').hidden?'.':', then tap Start.');
      }catch{
        if(v!==viewToken)return;
        const field=$('duelURL');field.value=url;field.hidden=false;field.focus();field.select();
        field.setSelectionRange(0,url.length);
        $('linkHint').textContent='Copy the selected message and send it to your friends.';
      }
    };
    $('duelURL').oncopy=()=>markShared(viewToken);
    $('duelShare').onclick=async()=>{
      const v=viewToken;
      try{
        await navigator.share({title:'Word Trainer',text:linkText,url:link});
        if(v!==viewToken)return;
        markShared(v);
        if(pendingShare)$('linkHint').textContent='Share again to invite more friends to this leaderboard.';
        if(!$('duelSetup').hidden)$('linkHint').textContent='Ready when you are. Each player gets their own timer.';
      }catch(e){if(v===viewToken&&e.name!=='AbortError')$('linkHint').textContent='Use Copy link to share in a message.'}
    };
    const invite=d=>d.group?['4',d.id,encode(d.grid),80].join('.'):['2',d.id,encode(d.grid)].join('.');
    function selectSize(n,resume){
      viewToken++;chosen=n;
      draft=resume||{grid:choose('simulated',n).grid,id:code(16),seat:'a',group:true};
      for(const b of sizes)b.setAttribute('aria-pressed',String(Number(b.dataset.duelSize)===n));
      $('startDuel').disabled=!draft.sent;
      $('newInvite').hidden=!draft.sent;
      $('startDuel').textContent='Start '+titleFor(n)+' · 1:20';
      $('duelSetup').insertBefore($('duelLinks'),$('startDuel'));
      shareLink(invite(draft),false);
      linkText='Play this '+titleFor(n)+' board with me. We each get 80 seconds!'+(draft.group?' Finish to see everyone’s scores.':'');
      $('duelShare').querySelector('span').textContent='Send board';
      $('linkHint').textContent=draft.group?
        (draft.sent?'Invite more friends or start when you’re ready.':'Send one link to your group to unlock Start.'):
        'This older link is for two players. Make a new board to invite a group.';
    }
    sizes.forEach(b=>b.onclick=()=>{
      const n=Number(b.dataset.duelSize);
      if(n!==chosen)selectSize(n);
    });
    $('newInvite').onclick=()=>{store('sent-board',null);selectSize(chosen)};
    function setup(n=size,resume=false){
      show('duelSetup','Challenge friends');
      const last=resume&&read('sent-board',null);
      if(last?.sent&&last.seat==='a'&&/^[a-f0-9]{32}$/.test(last.id)&&/^(?:[A-Z]{16}|[A-Z]{25})$/.test(last.grid)&&
         !attemptsFor(last.grid).some(r=>r.shareId===last.id))selectSize(Math.sqrt(last.grid.length),last);
      else selectSize(n);
    }
    function send(round){
      show('duelSend','Challenge ready');
      $('sendText').textContent='Send the link so your friend can play and share both scores.';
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
      const names=role?['You',local?friend(local):'Friend']:['Player 1','Player 2'];
      const x=sum(a),y=sum(b);
      show('duelCompare',x===y?'It’s a tie':role?(x>y?'You won!':'Friend won'):names[x>y?0:1]+' won');
      if(local?.match?.seat&&!opponent(local)){
        $('labelFriend').hidden=false;
        $('labelFriend').textContent=friend(local)==='Friend'?'Name this friend':'Edit friend label';
        $('labelFriend').onclick=()=>{
          $('editFriend').hidden=false;$('labelFriend').hidden=true;
          $('friendLabel').value=read('match-label-'+local.shareId,'');
          $('friendLabel').focus();
        };
        $('saveFriend').onclick=()=>{
          const name=$('friendLabel').value.trim();
          if(name&&!validName(name)){note('Use 3–20 letters, numbers or underscores.');return}
          store('match-label-'+local.shareId,name);compare(match,role,local);
        };
      }
      const cards=$('duelCards');
      cards.replaceChildren();
      [a,b].forEach((set,i)=>{
        const card=element('div',undefined,'duel-card');
        card.classList.toggle('winner',i?y>x:x>y);
        card.append(element('span',names[i]),element('strong',format(i?y:x)),element('small',format(set.size)+' found'));
        cards.append(card);
      });
      $('duelVerdict').textContent=titleFor(n)+' · Max '+format(sum(list))+' · '+(x===y?'Even scores':format(Math.abs(x-y))+' pts apart');
      comparisonWords(list,a,b,role,local);
      if(role===2)shareLink(match.payload,true);
      $('duelFooter').hidden=false;
      $('duelReview').textContent=local?'Review':'Done';
      $('shareCompared').hidden=!local;
      $('shareCompared').onclick=()=>sharePlayed(local);
      $('duelRematch').textContent='Rematch';
      $('duelRematch').onclick=()=>setup(n);
    }
    function comparisonWords(list,a,b,role,local){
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
    }
    // Group results stay live after the first opponent. Keep the compact word
    // masks so each player can compare their own words with any other player.
    const boards=new Map();
    const groupKey=r=>'standings-'+r.shareId+'-'+r.match.player;
    function standings(r){
      const key=groupKey(r);
      let data=boards.get(key)??read(key,null);
      if(r.standings?.rows?.length>(data?.rows?.length||0))data=r.standings;
      if(data)boards.set(key,data);
      return data;
    }
    function ranked(list,entries,me){
      const rows=[];
      for(const {id,name,words} of entries){
        if(!validName(name)||!(/^[a-f0-9]{32}$/).test(id))continue;
        try{
          const found=unpack(list,words);
          rows.push({id,name,words,score:sum(found),count:found.size});
        }catch{} // Ignore a malformed result without hiding other players.
      }
      rows.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
      rows.forEach((p,i)=>{p.rank=i&&p.score===rows[i-1].score?rows[i-1].rank:i+1});
      if(!rows.some(p=>p.id===me))throw Error('Missing result');
      return {rows,me};
    }
    function groupSummary(round){
      const data=standings(round);
      if(!data?.rows?.length)return;
      const {rows,me}=data;
      const mine=rows.find(p=>p.id===me),other=rows.find(p=>p.id!==me);
      if(!mine||!other)return;
      if(rows.length===2)return other.name+' · '+format(other.score)+' pts · '+
        (other.score===mine.score?'Tie':other.score>mine.score?'Loss':'Win');
      return '#'+mine.rank+' of '+rows.length+' · '+other.name+' · '+format(other.score)+' pts';
    }
    function groupRound(round,archive){
      const {id,player,name}=round.match,list=[...answers].sort(),grid=round.grid;
      const n=Math.sqrt(grid.length),max=format(sum(list)),button=$('challengeAgain');
      const panel=$('standings'),table=$('playersList');
      const provisional=ranked(list,[{id:player,name,words:round.match.bits||packWords(list,new Set(round.found))}],player);
      let selection,comparison,previous;
      function update(){
        if(shownRound!==round||mode!=='review'||!dialog.open||panel.hidden||$('duelCompare').hidden)return;
        const data=standings(round)||provisional;
        const {rows,me}=data,mine=rows.find(p=>p.id===me);
        const phase=status(round);
        const message={
          checking:'Checking scores…',offline:'Offline · Scores refresh when you reconnect',
          failed:'Couldn’t check scores',denied:'Open on the device you used to play',
          waiting:rows.length===1?'You’re first! Scores will appear here as friends finish.':'Tap a player to compare words.'
        }[phase];
        $('groupStatus').textContent=phase==='waiting'&&rows.length>3?'Scroll for all '+rows.length+' players. Tap a name to compare.':message;
        $('retryGroup').hidden=!['failed','denied'].includes(phase)||!cloud;
        $('rankInfo').textContent=titleFor(n)+' · '+(round.duration?'1:20':'Untimed')+' · '+(rows.length===1?'1 player':'Rank '+mine.rank+' of '+rows.length);
        if(previous===data)return;
        previous=data;
        const other=rows.find(p=>p.id===selection&&p.id!==me)||rows.find(p=>p.id!==me);
        selection=other?.id;
        const fragment=document.createDocumentFragment();
        for(const entry of rows){
          const self=entry.id===me;
          const row=element(self?'div':'button',undefined,'player-score');
          row.classList.toggle('my-score',self);
          row.classList.toggle('top-score',entry.rank===1);
          const label=element('span',self?'You':entry.name,'player-name');
          if(self)label.append(element('small',entry.name));
          row.append(element('b','#'+entry.rank),label,element('span',entry.count+' found','player-count'),element('strong',format(entry.score)));
          if(!self){
            row.setAttribute('aria-pressed',String(selection===entry.id));
            row.onclick=()=>{
              selection=entry.id;
              for(const item of table.querySelectorAll('button'))item.setAttribute('aria-pressed',String(item===row));
              showWords(entry);
            };
          }
          fragment.append(row);
        }
        const top=table.scrollTop;
        table.replaceChildren(fragment);table.scrollTop=top;
        $('duelVerdict').hidden=$('duelTabs').hidden=$('duelWords').hidden=!other;
        if(other)showWords(other);
        function showWords(entry){
          if(comparison===entry.id)return;
          comparison=entry.id;
          $('duelVerdict').textContent='You vs. '+entry.name+' · Max '+max;
          comparisonWords(list,unpack(list,mine.words),unpack(list,entry.words),1,round);
        }
      }
      function action(){
        show('duelCompare','Leaderboard');
        panel.hidden=false;$('duelCards').hidden=true;
        $('retryGroup').onclick=()=>startCheck(round,true,list);
        $('duelFooter').hidden=$('shareCompared').hidden=false;
        $('shareCompared').onclick=()=>sharePlayed(round);
        $('duelReview').textContent='Review';
        $('duelRematch').textContent='Rematch';
        $('duelRematch').onclick=()=>setup(n);
        previous=comparison=null;
        table.scrollTop=0;
        update();
        if(!checks.has(id))startCheck(round,false,list);
      }
      currentReview={id,update};
      button.textContent='Results';button.onclick=action;
      startCheck(round,['denied','failed'].includes(checks.get(id)?.state),list);
      if(!archive)action();
    }
    // Scores travel as one bit per playable word. The fallback link also
    // works if either player loses their network connection during a game.
    // Each pending match owns its subscription. A solo round cannot cancel
    // another board's upload. Keep only recent and visible opponents live.
    const checks=new Map(),scores=new Map(),names=new Map();
    let currentReview,refreshTimer;
    function peerFor(r){return r.peer??replies.get(r.shareId)??read('reply-'+r.shareId,null)}
    function scoreFor(r){return r.friendScore??scores.get(r.shareId)??read('friend-score-'+r.shareId,null)}
    function opponent(r){
      const name=r.friendName||names.get(r.shareId)||read('friend-name-'+r.shareId,null);
      return validName(name)?name:'';
    }
    function friend(r){
      const label=read('match-label-'+r.shareId,'');
      return (validName(label)&&label)||opponent(r)||'Friend';
    }
    function status(r){
      if(!navigator.onLine)return 'offline';
      if(!cloud)return 'failed';
      return checks.get(r.shareId)?.state||'checking';
    }
    function summary(r){
      if(r.match?.player){
        const summary=groupSummary(r);
        if(summary)return summary;
        if(status(r)==='waiting')return 'Waiting for friends';
      }
      const theirs=scoreFor(r);
      if(Number.isSafeInteger(theirs)){
        const outcome=theirs===r.score?'Tie':theirs>r.score?'Loss':'Win';
        return friend(r)+' · '+format(theirs)+' pts · '+outcome;
      }
      return {checking:'Checking results…',waiting:'Waiting for friend',offline:'Offline · Will retry',
        failed:'Couldn’t check · Retry',denied:'Open on original device'}[status(r)];
    }
    function renderStatus(r){
      const id=r.shareId;
      for(const el of $('historyDialog').querySelectorAll('[data-match-status]')){
        if(el.dataset.matchStatus===id)el.textContent=summary(r);
      }
      if(currentReview?.id===id&&mode==='review')currentReview.update(r);
      if($('statsDialog').open)statsUI.scheduleResults();
    }
    function remember(round,bits,score,name){
      const id=round.shareId;
      if(Number.isSafeInteger(score)){
        scores.set(id,score);store('friend-score-'+id,score);
      }
      if(validName(name)){names.set(id,name);store('friend-name-'+id,name)}
      replies.set(id,bits);store('reply-'+id,bits);flushRounds();
    }
    function stopCheck(id){
      const job=checks.get(id);
      if(job){
        checks.delete(id);clearTimeout(job.timer);job.off?.();
      }
    }
    function stopAll(){
      clearTimeout(refreshTimer);
      for(const id of checks.keys())stopCheck(id);
    }
    function startCheck(round,force=false,initialList){
      const {id,seat}=round.match;
      if(!force&&checks.has(id))return;
      stopCheck(id);
      const job={state:'checking'};
      checks.set(id,job);
      const current=()=>checks.get(id)===job;
      const state=value=>{
        if(!current())return;
        clearTimeout(job.timer);job.state=value;renderStatus(round);
      };
      const fail=e=>state(e?.code==='permission-denied'?'denied':'failed');
      const postedKey='posted-'+id+'-'+(round.match.player||seat);
      const posted=read(postedKey,false);
      let list=initialList;
      async function getList(){
        if(!list){
          dictionaryWords??=await TrainerWords.words();
          list=[...TrainerWords.solve(round.grid,dictionaryWords)].sort();
        }
        return list;
      }
      async function receive(bits,name){
        try{
          const other=unpack(await getList(),bits);
          if(!current())return;
          const fresh=peerFor(round)==null;
          stopCheck(id);
          remember(round,bits,sum(other),name);
          renderStatus(round);
          if(fresh&&mode!=='playing'&&!document.hidden&&
             (currentReview?.id===id||($('historyDialog').open&&historyMulti)))buzz('result');
        }catch{fail()}
      }
      async function receiveGroup(entries,me){
        try{
          const answers=await getList();
          if(!current())return;
          const data=ranked(answers,entries,me);
          const prior=standings(round);
          const fresh=prior?data.rows.length>prior.rows.length:data.rows.length>1;
          const key=groupKey(round);
          boards.set(key,data);store(key,data);
          state('waiting');
          if(round.match.guest&&user)flushRounds();
          if(fresh&&mode!=='playing'&&!document.hidden&&
             (currentReview?.id===id||($('historyDialog').open&&historyMulti)))buzz('result');
        }catch{fail()}
      }
      async function run(){
        const peer=peerFor(round);
        // Guest entries synced to another device cannot create a second
        // submission under that browser's anonymous account.
        if(round.match.player&&round.match.guest&&!round.session&&!posted){state('denied');return}
        if(peer!=null&&posted){await receive(peer,opponent(round));return}
        if(!cloud||!navigator.onLine||document.hidden){state(navigator.onLine?'failed':'offline');return}
        renderStatus(round);
        job.timer=setTimeout(()=>state('failed'),12000);
        const words=posted?null:(round.match.bits??packWords(await getList(),new Set(round.found)));
        if(!current())return;
        const player=round.match.player;
        job.off=cloud.exchange(id,seat,words,player?receiveGroup:receive,fail,round.match.guest,{
          player,
          owner:round.owner,posted,name:validName(round.match.name)?round.match.name:undefined,
          postedNow:()=>store(postedKey,true),
          waiting:()=>state('waiting')
        });
      }
      run().catch(fail);
    }
    function reconcile(force=false){
      if(document.hidden||!navigator.onLine){stopAll();return}
      const targets=new Map(),lookup=new Map(),recent=[];
      const watchingHistory=$('historyDialog').open&&historyMulti;
      for(const list of rounds.values())for(const r of list){
        if(!r.match?.seat)continue;
        const id=r.shareId;
        const needsPost=r.match.direct&&!read('posted-'+id+'-'+r.match.seat,false);
        if(!r.match.player&&!needsPost&&peerFor(r)!=null&&Number.isSafeInteger(scoreFor(r))){
          if(checks.has(id)){stopCheck(id);renderStatus(r)}
          else if(id===currentReview?.id)renderStatus(r);
          continue;
        }
        lookup.set(id,r);
        if(id===currentReview?.id&&mode==='review')targets.set(id,r);
        if(Date.now()-r.at<7*86400000)recent.push(r);
      }
      for(const r of recent.sort((a,b)=>b.at-a.at).slice(0,3))targets.set(r.shareId,r);
      if(watchingHistory){
        const box=$('historyDialog').getBoundingClientRect();
        for(const el of $('historyDialog').querySelectorAll('[data-match-status]')){
          const pos=el.getBoundingClientRect(),id=el.dataset.matchStatus;
          if(pos.height&&pos.bottom>=box.top-120&&pos.top<=box.bottom+120&&lookup.has(id))targets.set(id,lookup.get(id));
        }
      }
      for(const [id,job] of checks){
        if(!targets.has(id)&&job.state!=='checking')stopCheck(id);
      }
      for(const [id,r] of targets)startCheck(r,force);
    }
    function queueChecks(){
      clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>reconcile(),60);
    }
    function wake(){
      if(document.hidden)return;
      for(const [id,j] of checks)if(['denied','failed','offline'].includes(j.state))stopCheck(id);
      queueChecks();
    }
    function pause(){
      stopAll();
      for(const list of rounds.values())for(const r of list){
        if(r.match?.seat&&peerFor(r)==null)renderStatus(r);
      }
    }
    window.addEventListener('offline',pause);
    window.addEventListener('online',wake);
    window.addEventListener('pageshow',wake);
    window.addEventListener('focus',wake);
    document.addEventListener('visibilitychange',()=>document.hidden?stopAll():wake());
    $('historyDialog').addEventListener('close',queueChecks);
    for(const id of ['historyScroll','attemptList'])$(id).addEventListener('scroll',queueChecks,{passive:true});
    $('refreshMatches').onclick=()=>{
      reconcile(true);
      $('refreshMatches').disabled=true;$('refreshMatches').textContent=navigator.onLine?'Checking…':'Offline';
      setTimeout(()=>{$('refreshMatches').disabled=false;$('refreshMatches').textContent='Refresh'},1100);
    };
    function sharedRound(round,archive){
      const {id,seat}=round.match,grid=round.grid;
      const button=$('challengeAgain'),list=[...answers].sort(),own=new Set(round.found);
      const bits=packWords(list,own);
      const base=round.match.shared||round.match.played?playedLink(round,round.match.name):invite({id,grid});
      const fallback=base+'.'+seat+'.'+bits;
      let other;
      const waitingNow=()=>shownRound===round&&mode==='review'&&dialog.open&&!$('duelSend').hidden;
      function waitingText(){
        const phase=status(round);
        $('duelTitle').textContent={waiting:'Waiting for friend',checking:'Checking results…',offline:'You’re offline',failed:'Couldn’t check results',denied:'Score saved here'}[phase];
        $('sendText').textContent={
          waiting:'Your score is in. This updates automatically when your friend finishes.',
          checking:'Checking for your friend’s score. You can leave and return through History → Multiplayer.',
          offline:'Your score is saved here. We’ll check again when you reconnect.',
          failed:'Try checking again, or exchange score links to compare directly.',
          denied:'Open this match in the browser you played in, or ask your friend for their score link.'
        }[phase];
        $('checkResults').hidden=!cloud;
        $('checkResults').disabled=phase==='checking'||phase==='offline';
        $('checkResults').textContent=phase==='checking'?'Checking…':'Check results';
      }
      function action(){
        if(other){compare({grid,list,first:own,second:other},1,round);return}
        show('duelSend','Checking results…');
        $('sendInfo').replaceChildren(element('strong','You · '+format(round.score)+' pts'),
          element('small',titleFor(Math.sqrt(grid.length))+' · '+own.size+' of '+list.length+' words'));
        $('checkResults').onclick=()=>startCheck(round,true,list);
        waitingText();
        shareLink(fallback,true);
        $('linkHint').textContent='You can also share your score directly.';
        $('duelShare').querySelector('span').textContent='Send score';
        $('duelCopy').textContent='Copy score link';
        $('duelFooter').hidden=false;
        $('duelReview').textContent='Review board';
        $('duelRematch').textContent='New challenge';
        $('duelRematch').onclick=()=>setup();
      }
      function update(source){
        if(shownRound!==round||mode!=='review')return;
        const peer=peerFor(source);
        if(peer!=null){
          try{
            other=unpack(list,peer);
            if(!Number.isSafeInteger(scoreFor(source)))remember(round,peer,sum(other),opponent(source));
            if(validName(source.friendName))round.friendName=source.friendName;
          }catch{}
        }
        button.textContent=other?'Compare':'Results';
        if(waitingNow()){if(other)action();else waitingText()}
      }
      currentReview={id,update};
      button.onclick=action;update(round);
      if(!other||!archive)startCheck(round,['denied','failed'].includes(checks.get(id)?.state),list);
      if(!archive)action();
    }
    async function openShared(payload,v){
      const group=payload.startsWith('4.'),played=payload.startsWith('3.')||(group&&payload.split('.').length===6);
      const pattern=group?
        /^4\.[0-9a-f]{32}\.[A-Za-z0-9_-]{22,34}\.(?:80|0)(?:\.[A-Za-z0-9_]{3,20}\.\d{1,9})?$/:played?
        /^3\.[0-9a-f]{32}\.[A-Za-z0-9_-]{22,34}\.(0|80)\.[A-Za-z0-9_]{3,20}\.\d{1,9}(?:\.[ab]\.[A-Za-z0-9_-]{0,2999})?$/:
        /^2\.[0-9a-f]{32}\.[A-Za-z0-9_-]{22,34}(?:\.[ab]\.[A-Za-z0-9_-]{0,3000})?$/;
      if(!pattern.test(payload))throw Error();
      const [,id,data,...fields]=payload.split('.'),grid=readGrid(data,played);
      const [time,name,target]=played||group?fields:[80],duration=Number(time);
      const [sender,bits]=group?[]:played?fields.slice(3):fields;
      await historyReady;
      if(navigator.onLine)await Promise.race([restored,new Promise(done=>setTimeout(done,2800))]);
      try{dictionaryWords=await TrainerWords.words()}
      catch{if(v===viewToken){show(null,'Dictionary unavailable');note('Reconnect and open the challenge link again.')}return}
      if(!dialog.open||v!==viewToken)return;
      const local=attemptsFor(grid).find(r=>r.shareId===id);
      if(local&&(!!local.match?.player!==group||local.duration!==duration))throw Error();
      const friend=bits!=null?unpack([...TrainerWords.solve(grid,dictionaryWords)].sort(),bits):null;
      if(local){
        if(sender&&sender!==local.match.seat&&peerFor(local)==null)remember(local,bits,sum(friend),name);
        dialog.close();
        if(stage.classList.contains('learning'))$('playTab').click();
        await load(false,{round:local,reviewOnly:true});
        if(shownRound===local)$('challengeAgain').click();
        return;
      }
      const seat=read('outgoing-'+id,false)?'a':sender==='b'?'a':'b';
      received={grid,id,seat,duration,played,group};
      if(sender&&sender!==seat){received.peer=bits;received.peerName=name}
      show('duelInvite','Friend challenge');
      $('inviteInfo').textContent=titleFor(Math.sqrt(grid.length))+' · '+(duration?'1:20':'Untimed')+' · Starter dictionary';
      if(group){
        $('duelTitle').textContent='Group challenge';
        $('inviteText').textContent=(played?name+' already played this board and scored '+format(Number(target))+' points. ':'')+
          'Finish to see everyone’s scores and compare words.';
        $('inviteClock').hidden=!duration;
      }else if(played){
        $('inviteText').textContent=name+' already played this board and scored '+format(Number(target))+' points. Can you beat it?';
        $('inviteClock').hidden=!duration;
      }
    }
    function start(match){
      if(mode==='playing'||!dialog.open)return;
      const {grid,id,seat}=match;
      active=seat?{id,seat,guest:!user,name:username}:{id,opponent:match.host};
      if(match.group)active.player=code(16);
      if(match.played)active.played=true;
      if(match.peer!=null){active.peer=match.peer;active.peerName=match.peerName}
      if(read('sent-board',null)?.id===id)store('sent-board',null);
      if(stage.classList.contains('learning'))$('playTab').click();
      dialog.close();
      load(false,{round:{grid,duration:match.duration??80,source:'simulated'},challenge:true});
    }
    $('startDuel').onclick=async()=>{
      if(!draft?.sent)return;
      const v=viewToken;
      $('startDuel').disabled=true;
      $('duelNote').hidden=true;
      try{
        await historyReady;
        dictionaryWords=await TrainerWords.words();
        if(v===viewToken)start(draft);
      }catch{note('Reconnect to load the Starter dictionary, then try again.')}
      finally{if(v===viewToken)$('startDuel').disabled=false}
    };
    $('challenge').onclick=()=>setup(size,true);
    $('acceptDuel').onclick=()=>start(received);
    if(guestOnly){
      $('nativeJoin').hidden=false;
      $('nativeOpen').onclick=()=>{
        const part=$('nativeLink').value.match(/#challenge=([1-4]\.[A-Za-z0-9_.-]{1,6000})/);
        if(!part){note('Paste a Word Trainer challenge link first.');return}
        $('nativeLink').value='';
        location.hash='challenge='+part[1];
      };
    }
    function finish(round){
      if(active){
        round.shareId=active.id;round.match=active;
        if(active.seat)active.bits=packWords([...answers].sort(),new Set(round.found));
        if(active.peer!=null){
          round.peer=active.peer;active.direct=true;
          if(validName(active.peerName))round.friendName=active.peerName;
          delete active.peer;delete active.peerName;
        }
        active=null;
      }else if(round.duration===80&&round.source==='simulated')round.shareId=code();
    }
    function reviewRound(round,archive){
      currentReview=null;queueChecks();
      if(round.match?.player)return groupRound(round,archive);
      if(round.match?.seat)return sharedRound(round,archive);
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
        if(/^[234]\./.test(payload)){await openShared(payload,v);return}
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
    return {receive,finish,reviewRound,afterRound,sharePlayed,sum,summary,standings,queueChecks,stopAll,peerFor,scoreFor,opponent};
  })();
  // The profile shares the replay history. No public stats collection or
  // second copy of each attempt is needed.
  const statsUI=(()=>{
    const panel=$('statsDialog'),scope=$('statsScroll'),api=TrainerStats;
    const views=[...panel.querySelectorAll('[data-view]')];
    const cursor=$('graphCursor'),graph=$('scoreGraph'),area=$('plotArea');
    const shortDate=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'});
    const decimals=new Intl.NumberFormat('en-US',{maximumFractionDigits:1});
    const put=(id,value)=>$(id).textContent=value;
    const labels={score:'score',words:'words',coverage:'coverage'};
    const pretty=(n,key)=>n==null?'—':(key==='score'?format(Math.round(n)):decimals.format(n))+(key==='coverage'?'%':'');
    function minutes(value){
      const m=Math.floor(value/60);
      return m>=60?Math.floor(m/60)+'h '+m%60+'m':m?m+'m '+value%60+'s':value+'s';
    }
    let data,selected,report,filters,updateTimer,view='game',countLimit=0,windowSize=10;
    function identity(){
      if(!panel.open)return;
      put('playerHandle',username);
      put('profileTile',username[0].toUpperCase());
      put('profileStorage',user?(profilePending?'Name sync pending':syncState||'Google account'):
        (historyVolatile?'Session only':guestOnly?'Saved on this iPhone':'Saved on this device'));
      $('statsAccount').hidden=!cloud||guestOnly;
      put('statsAccount',user?'Account':'Sign in');
    }
    $('statsAccount').onclick=async()=>{
      if(user){panel.close();$('historyTab').click();return}
      $('statsAccount').disabled=true;
      try{
        await $('accountAction').onclick();
        if(!user&&syncState)put('profileStorage',syncState);
      }finally{$('statsAccount').disabled=false}
    };
    function edit(open){
      $('renameProfile').hidden=!open;
      $('editProfile').setAttribute('aria-expanded',String(open));
      if(open){
        $('profileInput').value=username;
        put('renameNote','Use 3–20 letters, numbers or underscores.');
        $('profileInput').focus();$('profileInput').select();
      }
    }
    $('editProfile').onclick=()=>edit($('renameProfile').hidden);
    $('renameProfile').onsubmit=e=>{
      e.preventDefault();
      const name=$('profileInput').value.trim();
      if(!validName(name)){put('renameNote','Choose 3–20 letters, numbers or underscores.');return}
      $('username').value=name;saveUsername();identity();edit(false);
    };
    function reviewScore(r){
      if(!r||!attemptsFor(r.grid).includes(r))return;
      panel.close();
      setHistoryMode(!!r.match);
      openRound(r,true);
    }
    $('viewMatches').onclick=()=>{
      panel.close();setHistoryMode(true);
      $('historySize').value=$('statsSize').value;
      lastHistoryScroll=0;showHistory();
    };
    $('inspectRound').onclick=()=>reviewScore(selected);
    $('bestRound').onclick=()=>reviewScore(report?.best);
    function svg(tag,attrs,parent=graph,content){
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
      if(content!=null)el.textContent=content;
      parent.append(el);
      return el;
    }
    function plot(rounds){
      const key=$('statsMetric').value;
      const byDay=view==='day',smooth=view==='rolling';
      const n=smooth?windowSize:byDay?0:countLimit;
      const all=api.series(filters.rounds,key);
      const recent=n?api.rolling(all.samples,n):null;
      const displayed=api.series(rounds,key);
      const samples=byDay?api.daily(displayed.samples):smooth?recent.points:displayed.samples;
      const count=samples.length,delta=n?recent.delta:displayed.delta;
      $('plotArea').hidden=$('inspectRound').hidden=!count;
      put('metricLabel',smooth?n+'-board avg.':'Average '+labels[key]);
      put('metricValue',pretty(smooth?recent.current:displayed.average,key));
      const caption=$('trendCaption'),span=n||5;
      const need=(smooth&&!count?n:2*span)-all.samples.length;
      caption.dataset.change=delta==null||!delta?'':delta>0?'up':'down';
      caption.textContent=delta==null?
        (!all.samples.length?'No possible words on these boards':
          (smooth&&!count?'First average':'Comparison')+' after '+need+' more '+(need===1?'board':'boards')):
        (delta>0?'↑ +':delta<0?'↓ −':'')+pretty(Math.abs(delta),key==='coverage'?'words':key)+
        (key==='coverage'?' pp':'')+' · Last '+span+' vs. previous '+span;
      graph.replaceChildren();
      selected=null;
      if(!count)return;
      graph.setAttribute('aria-label',labels[key]+(byDay?' by day':smooth?' rolling average':' by board')+', oldest first');
      const defs=svg('defs',{}),fill=svg('linearGradient',{id:'scoreFill',x1:0,y1:0,x2:0,y2:1},defs);
      svg('stop',{offset:'0%','stop-color':'#d4ff80','stop-opacity':'.4'},fill);
      svg('stop',{offset:'100%','stop-color':'#b8f76d','stop-opacity':'.025'},fill);
      const largest=samples.reduce((v,p)=>Math.max(v,p.value),0);
      const exp=Math.pow(10,Math.floor(Math.log10(largest||1)));
      const base=key==='score'?100:key==='words'?1:.1;
      const step=Math.max(base,exp/4),max=Math.max(base*2,Math.ceil(largest/step)*step);
      const left=50,right=312,bottom=99,top=10;
      const startDay=samples[0].date,endDay=samples.at(-1).date;
      const X=i=>count===1?(left+right)/2:left+(right-left)*(byDay?
        (samples[i].date-startDay)/(endDay-startDay):i/(count-1));
      const Y=v=>bottom-(bottom-top)*v/max;
      for(const val of [max,max/2,0]){
        const y=Y(val);
        svg('line',{x1:left,x2:right,y1:y,y2:y,stroke:'#ceefb638','stroke-dasharray':val?'3 3':'none'});
        svg('text',{x:left-6,y:y+3,'text-anchor':'end'},graph,pretty(val,key));
      }
      const axis=i=>byDay?shortDate.format(samples[i].round.at):
        'Board '+format(samples[i].number??(all.samples.length-count+i+1));
      if(count===1)svg('text',{x:X(0),y:117,'text-anchor':'middle'},graph,axis(0));
      else{
        svg('text',{x:left,y:117},graph,axis(0));
        svg('text',{x:right,y:117,'text-anchor':'end'},graph,axis(count-1));
      }
      const line=samples.map((s,i)=>(i?'L':'M')+X(i).toFixed(2)+' '+Y(s.value).toFixed(2)).join('');
      if(count>1){
        svg('path',{d:line+'L'+right+' '+bottom+'H'+left+'Z',fill:'url(#scoreFill)'});
        svg('path',{d:line,stroke:'#cef68b','stroke-width':2.2,'stroke-linejoin':'round',fill:'none'});
      }
      if(count<=28)samples.forEach((s,i)=>svg('circle',{cx:X(i),cy:Y(s.value),r:2.6,fill:'#dcff9c',stroke:'#174534'}));
      const guide=svg('line',{y2:bottom,stroke:'#ffd981','stroke-dasharray':'3 3'});
      const dot=svg('circle',{r:5,fill:'#ffdc8b',stroke:'#143428','stroke-width':2});
      function inspect(i){
        const {round,value}=samples[i];
        selected=round;
        const x=X(i),y=Y(value),text=pretty(value,key)+(key==='score'?' pts':key==='words'?' words':'');
        guide.setAttribute('x1',x);guide.setAttribute('x2',x);guide.setAttribute('y1',y);
        dot.setAttribute('cx',x);dot.setAttribute('cy',y);
        const when=smooth?'Boards '+(samples[i].number-n+1)+'–'+samples[i].number:byDay?shortDate.format(round.at)+' · '+playCount(samples[i].count):formatDate.format(round.at);
        put('sampleDate',when);put('sampleValue',text);
        cursor.setAttribute('aria-valuetext',when+' · '+text);
        $('inspectRound').setAttribute('aria-label',(byDay?'Review best game on ':'Review ')+when+' · '+text);
      }
      cursor.max=count-1;cursor.disabled=count===1;cursor.value=count-1;
      cursor.oninput=()=>inspect(Number(cursor.value));
      // The daily plot leaves space for days without a game. Snap touches
      // to the nearest played date while preserving arrow-key navigation.
      area.onpointerdown=e=>{
        if(!e.isPrimary||count<2)return;
        e.preventDefault();area.setPointerCapture(e.pointerId);
        move(e);
      };
      function move(e){
        const box=graph.getBoundingClientRect(),target=(e.clientX-box.left)*320/box.width;
        let lo=0,hi=count-1;
        while(lo<hi){
          const mid=(lo+hi)>>1;
          if(X(mid)<target)lo=mid+1;else hi=mid;
        }
        const i=lo>0&&target-X(lo-1)<X(lo)-target?lo-1:lo;
        cursor.value=i;inspect(i);
      }
      area.onpointermove=e=>{if(area.hasPointerCapture(e.pointerId))move(e)};
      inspect(count-1);
    }
    function wordBars(){
      const key=$('lengthMetric').value,box=$('lengthBars');
      const max=Math.max(1,...report.lengths.map(v=>v[key]));
      box.replaceChildren();
      report.lengths.forEach((bin,i)=>{
        const row=element('div',undefined,'length-row'),track=element('div'),bar=element('i');
        bar.style.width=(bin[key]*100/max)+'%';track.append(bar);
        row.append(element('span',(i===4?'7+':i+3)+' letters'),track,element('strong',format(bin[key])));
        box.append(row);
      });
      put('statLongest',report.longest||'—');
    }
    function results(){
      if(!panel.open||!filters)return;
      const limit=view==='day'?0:view==='rolling'?windowSize:countLimit;
      const matches=limit?filters.matches.slice(-limit):filters.matches;
      $('statsVersus').hidden=!matches.length||$('statsMode').value==='solo';
      if($('statsVersus').hidden)return;
      const {wins,losses,ties,waiting}=api.record(matches,r=>{
        if(!r.match.player)return [challenges.scoreFor(r)];
        const scores=challenges.standings(r);
        return scores?scores.rows.filter(p=>p.id!==scores.me).map(p=>p.score):[];
      });
      const box=$('versusRecord');box.replaceChildren();
      for(const [label,value] of [['Wins',wins],['Ties',ties],['Losses',losses]]){
        const cell=element('div');cell.append(element('strong',format(value)),element('span',label));box.append(cell);
      }
      put('matchFootnote','First attempts only. '+(waiting?format(waiting)+' awaiting results.':'Each match counts once.'));
    }
    function scheduleResults(){
      if(panel.open){
        clearTimeout(updateTimer);updateTimer=setTimeout(results,120);
      }
    }
    function draw(){
      const time=view==='day',limit=view==='rolling'?windowSize:time?0:countLimit;
      filters=api.select(data,{size:Number($('statsSize').value),duration:Number($('statsClock').value),
        mode:$('statsMode').value,days:time?Number($('statsDays').value):0});
      for(const b of views)b.setAttribute('aria-pressed',String(b.dataset.view===view));
      $('statsDays').hidden=!time;
      $('boardWindow').hidden=time;
      $('boardWindow').options[0].disabled=view==='rolling';
      $('boardWindow').value=limit;
      const rounds=limit?filters.rounds.slice(-limit):filters.rounds;
      const total=data.attempts.length;
      put('statSample',format(rounds.length)+(rounds.length===1?' first play':' first plays'));
      $('statsEmpty').hidden=!!rounds.length;
      $('scoreReport').hidden=!rounds.length;
      if(!rounds.length){
        put('emptyTitle',total?'No games in this view':'Your first score goes here');
        put('emptyDetail',total?'Try a different size, timer or date range.':'Finish a round to start tracking your progress.');
        put('resetStats',total?'Show latest games':'Go to Play');
      }else{
        report=api.measure(rounds,points);
        plot(rounds);wordBars();
        put('statBest',format(report.best.score));
        put('statAvgWords',decimals.format(report.wordsPerRound));
        put('statMost',format(report.bestWords));
        put('statUnique',format(report.unique));
        put('statMinutes',minutes(report.seconds));
        put('statCoverage',pretty(api.series(rounds,'coverage').average,'coverage'));
      }
      results();
    }
    function preset(latest){
      $('statsSize').value=latest?.grid?Math.sqrt(latest.grid.length):size;
      $('statsClock').value=latest?.duration??duration;
      $('statsMode').value='all';$('statsDays').value=0;view='game';countLimit=0;windowSize=10;
    }
    function refresh(reset=false){
      if(!panel.open)return;
      data=api.history([...rounds.values()].flat());
      identity();
      put('totalPlays',format(data.attempts.length));
      put('dayStreak',format(data.streak));
      put('bestStreak',format(data.longest));
      if(reset){
        edit(false);
        const current=data.attempts.some(r=>r.duration===duration&&r.grid.length===size*size);
        preset(current?null:data.attempts.at(-1));
        $('statsMetric').value='score';$('lengthMetric').value='count';
        $('statsHelp').open=false;
        scope.scrollTop=0;
      }
      draw();
    }
    $('resetStats').onclick=()=>{
      if(!data.attempts.length){panel.close();$('playTab').click();if(mode==='review')load();return}
      preset(data.attempts.at(-1));draw();
    };
    $('profileTab').onclick=()=>{
      if(mode==='playing')return;
      panel.showModal();refresh(true);challenges.queueChecks();
    };
    views.forEach(b=>b.onclick=()=>{view=b.dataset.view;draw()});
    $('boardWindow').onchange=()=>{
      const n=Number($('boardWindow').value);
      if(view==='rolling')windowSize=n;else countLimit=n;
      draw();
    };
    for(const id of ['statsSize','statsClock','statsMode','statsDays'])$(id).onchange=draw;
    $('statsMetric').onchange=draw;
    $('lengthMetric').onchange=wordBars;
    panel.addEventListener('close',()=>{
      clearTimeout(updateTimer);edit(false);
      data=filters=report=selected=null;
      cursor.oninput=area.onpointerdown=area.onpointermove=null;
    });
    return {refresh,identity,scheduleResults};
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
          $('learnStyle').href='./learn.css?v=20-current';
        }
      }
    }
    const script=document.createElement('script');
    script.src='./learn.js?v=20';
    script.onload=()=>{if(window.ratesReady)tab.disabled=false;else retry()};
    script.onerror=retry;
    document.head.append(script);
  }
  startLearn();
})();

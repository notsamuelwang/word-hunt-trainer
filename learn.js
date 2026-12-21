'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const input=$('pattern'), min=$('minimum'), max=$('maximum');
  const base='word-trainer:'+new URL('./',location.href).pathname+':learn:';
  const fmt=n=>n.toLocaleString('en-US');
  let loading, words, data, hits=[], starredOnly=false, offset=0, highlights=[];
  let debounce, quizWords, guesses, goal, detailIndex;
  function get(name,fallback){
    try{return JSON.parse(localStorage.getItem(base+name))??fallback}catch{return fallback}
  }
  function save(name,value){
    try{localStorage.setItem(base+name,JSON.stringify(value))}catch{}
  }
  const stars=new Set(get('stars',[]));
  let last=get('filter',{pattern:'',min:3,max:25});
  // Replace the original demo query with the complete ranking on the first upgrade.
  if(!get('order',null)&&last.pattern==='*GG*'&&+last.min===4&&+last.max===6)last={pattern:'',min:3,max:25};
  const initialSize=document.querySelector('[data-size][aria-pressed="true"]')?.dataset.size||'4';
  let {column,desc}=get('order',{column:initialSize,desc:true});
  let odds=get('odds',false);
  for(const select of [min,max])for(let i=3;i<=25;i++)select.add(new Option(i,i));
  min.value=last.min;max.value=last.max;input.value=last.pattern;
  async function getRates(){
    const r=await fetch('./frequencies.json');
    if(!r.ok)throw Error();
    return r.json();
  }
  async function loadList(){
    $('results').textContent='Loading…';
    const [list,stats]=await Promise.all([TrainerWords.words(),getRates()]);
    if(!stats.boardsPerSize||stats[4].length!==list.length||stats[5].length!==list.length)throw Error();
    data=stats;words=list;search();
  }
  function changeView(learn){
    if($('game').dataset.mode==='playing')return;
    $('game').classList.toggle('learning',learn);
    $('learn').hidden=!learn;
    $('learnTab').setAttribute('aria-pressed',String(learn));
    $('playTab').setAttribute('aria-pressed',String(!learn));
    $('settings').setAttribute('aria-label',learn?'Frequency and search help':'Settings and board packs');
    window.scrollTo(0,0);
    if(learn&&!loading)loading=loadList().catch(()=>{
      loading=null;
      $('results').textContent='Unavailable';
      empty('Reconnect and reopen Learn to load the word list and frequencies.');
    });
  }
  $('playTab').onclick=()=>changeView(false);
  $('learnTab').onclick=()=>changeView(true);
  $('method').onclick=()=>$('dictionary').showModal();
  function empty(text){
    $('nothing').textContent=text;$('nothing').hidden=false;
    $('rows').replaceChildren();
    $('more').hidden=true;$('startQuiz').disabled=true;
  }
  function starStatus(){
    $('stars').setAttribute('aria-pressed',String(starredOnly));
    $('stars').textContent=starredOnly?'★ Saved':'☆ Saved';
    $('stars').setAttribute('aria-label','Show saved matches');
  }
  function toggle(word,button){
    if(stars.has(word))stars.delete(word);else stars.add(word);
    if(button)button.setAttribute('aria-pressed',String(stars.has(word)));
    save('stars',[...stars]);
    if(starredOnly)search();
  }
  function displayed(n){
    if(!n)return '—';
    if(odds)return '1 in '+fmt(Math.round(data.boardsPerSize/n));
    const p=n*100/data.boardsPerSize;
    return p.toFixed(p>=1?2:p>=.1?3:p>=.01?4:5)+'%';
  }
  function details(i){
    detailIndex=i;
    $('detailWord').textContent=words[i];
    $('breakdown').replaceChildren();
    for(const size of [4,5]){
      const n=data[size][i], total=data.boardsPerSize;
      const box=document.createElement('section');
      const title=document.createElement('strong'), count=document.createElement('div');
      title.textContent=size+'×'+size+'   ·   '+(n?(100*n/total).toFixed(5).replace(/0+$/,'').replace(/\.$/,'')+'%':'Not seen');
      count.textContent=fmt(n)+' of '+fmt(total)+' boards'+(n?' · about 1 in '+fmt(Math.round(total/n)):'');
      box.append(title,count);
      $('breakdown').append(box);
    }
    $('saveDetail').textContent=stars.has(words[i])?'Remove from saved':'Save word';
    $('seeLonger').hidden=$('longer').open;
    $('details').showModal();
  }
  $('saveDetail').onclick=()=>{
    const word=words[detailIndex];
    $('details').close();
    toggle(word,$('rows').querySelector('[data-id="'+detailIndex+'"]'));
  };
  $('seeLonger').onclick=()=>{
    $('details').close();
    showLonger(words[detailIndex]);
  };

  // This view always uses the whole dictionary. Leave the original search and scroll untouched.
  const lengthPicker=$('longerLength'), longerList=$('longerList');
  let extensions=[], lengthCounts, selected=[], nextMatch=0;
  function showLonger(root){
    extensions=[];lengthCounts=new Map();
    for(let i=0;i<words.length;i++){
      const w=words[i];
      if(w.length<=root.length)continue;
      const position=w.indexOf(root);
      if(position===-1)continue;
      extensions.push({i,word:w,position});
      lengthCounts.set(w.length,(lengthCounts.get(w.length)||0)+1);
    }
    extensions.sort((a,b)=>a.word.length-b.word.length||a.position-b.position||
      (a.word<b.word?-1:a.word>b.word?1:0));
    $('rootWord').textContent=root;
    lengthPicker.replaceChildren(new Option('All lengths',''));
    for(const n of [...lengthCounts.keys()].sort((a,b)=>a-b)){
      lengthPicker.add(new Option(n+' letters',n));
    }
    lengthPicker.hidden=lengthCounts.size<2;
    filterLonger();
    $('longer').showModal();
    $('longerScroll').scrollTop=0;
  }
  function filterLonger(){
    const length=+lengthPicker.value;
    selected=length?extensions.filter(item=>item.word.length===length):extensions;
    $('longerCount').textContent=selected.length?fmt(selected.length)+(selected.length===1?' word':' words'):'No longer words in Starter.';
    longerList.replaceChildren();nextMatch=0;
    moreLonger();
    $('longerScroll').scrollTop=0;
  }
  function moreLonger(){
    const root=$('rootWord').textContent;
    const stop=Math.min(nextMatch+120,selected.length);
    let group=longerList.lastElementChild;
    for(;nextMatch<stop;nextMatch++){
      const {i,word}=selected[nextMatch],n=word.length;
      if(!group||selected[nextMatch-1].word.length!==n){
        const heading=document.createElement('h3'),amount=document.createElement('span');
        heading.textContent=n+' letters';amount.textContent=fmt(lengthCounts.get(n));
        heading.append(amount);
        group=document.createElement('div');
        longerList.append(heading,group);
      }
      const button=document.createElement('button');
      button.setAttribute('aria-label',word+' · frequency details');
      const parts=word.split(root);
      button.append(parts[0]);
      for(const suffix of parts.slice(1)){
        const mark=document.createElement('mark');mark.textContent=root;
        button.append(mark,suffix);
      }
      button.onclick=()=>details(i);
      group.append(button);
    }
    $('moreLonger').hidden=nextMatch>=selected.length;
  }
  lengthPicker.onchange=filterLonger;
  $('moreLonger').onclick=moreLonger;
  $('longer').onclose=()=>{
    longerList.replaceChildren();extensions=[];selected=[];
  };

  // A short tap saves the word. Moving the finger to scroll cancels the hold.
  let press, ignoreClick=false;
  function cancelHold(){
    if(press)clearTimeout(press.timer);
    press=null;
  }
  document.addEventListener('pointerdown',e=>{
    cancelHold();ignoreClick=false;
    const entry=e.target.closest('#rows .entry');
    if(!entry||!e.isPrimary||e.button!==0)return;
    entry.setPointerCapture(e.pointerId);
    press={id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
      cancelHold();
      if(!entry.isConnected||$('learn').hidden||document.querySelector('dialog[open]'))return;
      ignoreClick=true;
      showLonger(words[entry.dataset.id]);
    },430)};
  });
  document.addEventListener('pointermove',e=>{
    if(press&&press.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10){
      cancelHold();ignoreClick=true;
    }
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture','scroll','visibilitychange']){
    document.addEventListener(name,cancelHold);
  }
  window.addEventListener('blur',cancelHold);
  $('rows').oncontextmenu=e=>{if(e.target.closest('.entry'))e.preventDefault()};
  document.addEventListener('click',e=>{
    if(ignoreClick&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
    ignoreClick=false;
  },true);
  function rowFor(i){
    const word=words[i], row=document.createElement('tr'),cell=row.insertCell();
    const b=document.createElement('button');b.className='entry';
    b.setAttribute('aria-pressed',String(stars.has(word)));b.setAttribute('aria-label',word);
    b.dataset.id=i;
    const text=document.createElement('span');
    let end=0;
    for(const part of highlights){
      const pos=word.indexOf(part,end);
      if(pos<0)continue;
      const mark=document.createElement('mark');mark.textContent=part;
      text.append(word.slice(end,pos),mark);end=pos+part.length;
    }
    text.append(word.slice(end));b.append(text);
    b.onclick=()=>toggle(word,b);cell.append(b);
    for(const size of ['4','5']){
      const n=data[size][i];
      const open=document.createElement('button');
      open.textContent=displayed(n);
      open.setAttribute('aria-label',word+' on '+size+'×'+size+' · '+(n?open.textContent:'not seen')+' · details');
      open.onclick=()=>details(i);
      row.insertCell().append(open);
    }
    return row;
  }
  function page(){
    const stop=Math.min(hits.length,offset+100), block=document.createDocumentFragment();
    for(;offset<stop;offset++)block.append(rowFor(hits[offset]));
    $('rows').append(block);
    $('more').hidden=offset>=hits.length;
    $('more').textContent='Show '+Math.min(100,hits.length-offset)+' more';
  }
  function redraw(limit=100){
    const cap=Math.min(Math.max(100,limit),hits.length);
    offset=0;$('rows').replaceChildren();
    while(offset<cap)page();
  }
  function unit(){
    $('unit').textContent=odds?'1 in N ⇄':'Percent ⇄';
    $('unit').setAttribute('aria-label',odds?'Switch to percent':'Switch to one in N boards');
    $('rates').classList.toggle('odds',odds);
  }
  $('unit').onclick=()=>{odds=!odds;save('odds',odds);unit();redraw(offset)};
  unit();
  function updateSort(){
    $('rates').dataset.ranked=column;
    for(const b of document.querySelectorAll('button[data-sort]')){
      const active=b.dataset.sort===column;
      b.parentElement.setAttribute('aria-sort',active?(desc?'descending':'ascending'):'none');
      b.querySelector('span').textContent=active?(desc?'↓':'↑'):'↕';
      b.setAttribute('aria-label',b.dataset.sort==='word'?'Sort by word':'Sort by '+b.dataset.sort+'×'+b.dataset.sort+' frequency');
    }
  }
  for(const b of document.querySelectorAll('button[data-sort]')){
    b.onclick=()=>{
      const next=b.dataset.sort;
      desc=column===next?!desc:next!=='word';
      column=next;save('order',{column,desc});updateSort();search();
      const y=$('matches').getBoundingClientRect().top;
      if(y<0)window.scrollBy(0,y);
    };
  }
  updateSort();window.ratesReady=true;
  function search(){
    clearTimeout(debounce);
    if(!words)return;
    $('nothing').hidden=true;hits=[];
    try{
      const match=WordSearch.compile(input.value,+min.value,+max.value);
      highlights=WordSearch.normalize(input.value).split(/[*?]+/).filter(Boolean);
      for(let i=0;i<words.length;i++)if(match(words[i])&&(!starredOnly||stars.has(words[i])))hits.push(i);
      const alpha=(a,b)=>words[a]<words[b]?-1:words[a]>words[b]?1:0;
      const sign=desc?-1:1;
      if(column==='word')hits.sort((a,b)=>sign*alpha(a,b));
      else {
        const values=data[column];
        hits.sort((a,b)=>sign*(values[a]-values[b])||alpha(a,b));
      }
      save('filter',{pattern:input.value,min:+min.value,max:+max.value});
      save('order',{column,desc});
      $('results').textContent=fmt(hits.length)+(hits.length===1?' word':' words');
      $('startQuiz').disabled=!hits.length;
      if(!hits.length){empty(starredOnly?'No saved matches. Turn off Saved and tap any word to save it.':'No matches. Try a wider length range or add a wildcard.');return}
      redraw();
    }catch(error){$('results').textContent='Check pattern';empty(error.message)}
  }
  $('more').onclick=page;
  $('lookup').onsubmit=e=>{e.preventDefault();search();input.blur()};
  input.oninput=()=>{clearTimeout(debounce);$('startQuiz').disabled=true;debounce=setTimeout(search,90)};
  $('erase').onclick=()=>{input.value='';input.focus();search()};
  for(const b of document.querySelectorAll('[data-wild]'))b.onclick=()=>{
    input.setRangeText(b.dataset.wild,input.selectionStart,input.selectionEnd,'end');input.focus();search();
  };
  min.onchange=()=>{if(+min.value>+max.value)max.value=min.value;search()};
  max.onchange=()=>{if(+max.value<+min.value)min.value=max.value;search()};
  $('stars').onclick=()=>{starredOnly=!starredOnly;starStatus();search()};
  starStatus();
  $('startQuiz').onclick=()=>{
    if(!hits.length)return;
    quizWords=new Set(hits.map(i=>words[i]));goal=Math.min(5,hits.length);guesses=new Set();
    $('prompt').textContent=WordSearch.normalize(input.value)||'Any word';
    const range=min.value===max.value?min.value:min.value+'–'+max.value;
    $('challenge').textContent='Name '+goal+(starredOnly?' saved':'')+(goal===1?' word':' words')+' with '+range+' letters matching';
    $('guesses').replaceChildren();$('guess').value='';$('answer').textContent='0 of '+goal;
    $('recall').hidden=false;$('quiz').showModal();$('guess').focus();
  };
  $('recall').onsubmit=e=>{
    e.preventDefault();
    const word=$('guess').value.trim().toUpperCase();
    if(!word)return;
    if(guesses.has(word))$('answer').textContent='You found that one already.';
    else if(!quizWords.has(word))$('answer').textContent='That word isn’t in these results. Try another.';
    else {
      guesses.add(word);
      const chip=document.createElement('span');chip.textContent=word;$('guesses').append(chip);
      $('answer').textContent=guesses.size+' of '+goal;
    }
    $('guess').value='';
    if(guesses.size===goal){
      $('answer').textContent=goal+' of '+goal+' · Challenge complete!';
      $('recall').hidden=true;
    }else $('guess').focus();
  };
})();

'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const input = $('pattern'), min = $('minimum'), max = $('maximum');
  const base = 'word-trainer:' + new URL('./',location.href).pathname + ':learn:';
  const fmt = n => n.toLocaleString('en-US');
  const dictionary = {public:null,personal:null};
  let source='public', loading, hits=[], starredOnly=false, offset=0, highlights=[], groups={}, counts={};
  let debounce, quizWords, guesses, goal;
  function get(name, fallback) {
    try{return JSON.parse(localStorage.getItem(base+name))??fallback}catch{return fallback}
  }
  function save(name,value) {
    try{localStorage.setItem(base+name,JSON.stringify(value))}catch{}
  }
  const stars=new Set(get('stars',[]));
  const last=get('filter',{pattern:'*GG*',min:4,max:6});
  for(const select of [min,max]){
    for(let i=3;i<=25;i++)select.add(new Option(i,i));
  }
  min.value=last.min;max.value=last.max;input.value=last.pattern;
  const sort=(a,b)=>a.length-b.length||(a<b?-1:a>b?1:0);
  function localDictionary(text){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open(base+'words',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('lists');
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error('Storage blocked'));
      request.onsuccess=()=>{
        const db=request.result, write=text!==undefined;
        const tx=db.transaction('lists',write?'readwrite':'readonly'), table=tx.objectStore('lists');
        const action=write?table.put(text,'my-list'):table.get('my-list');
        tx.oncomplete=()=>{db.close();resolve(action.result)};
        tx.onabort=()=>{db.close();reject(tx.error)};
      };
    });
  }
  async function loadLists(){
    $('results').textContent='Loading…';
    const personal=localDictionary().catch(()=>null);
    const response=await fetch('./words.txt').catch(()=>null);
    if(response?.ok)dictionary.public=(await response.text()).trim().split(/\r?\n/);
    const text=await personal;
    if(text && !dictionary.personal)dictionary.personal=text.split('\n');
    source=(get('source','public')==='personal'||!dictionary.public)&&dictionary.personal?'personal':'public';
    if(!dictionary.public&&!dictionary.personal)throw Error('Load failed');
    updateSources();search();
  }
  function updateSources(){
    const chooser=$('whichList');
    chooser.replaceChildren();
    if(dictionary.public)chooser.add(new Option('Starter','public'));
    if(dictionary.personal)chooser.add(new Option('My dictionary','personal'));
    chooser.value=source;
    $('sourceButton').textContent=(source==='public'?'Starter':'My list')+' ▾';
    $('sourceInfo').textContent=fmt(dictionary[source].length)+' words · '+(source==='public'?'Included with the trainer.':'Imported on this device.');
    save('source',source);
  }
  function changeView(learn){
    if($('game').dataset.mode==='playing')return;
    $('game').classList.toggle('learning',learn);
    $('learn').hidden=!learn;
    $('learnTab').setAttribute('aria-pressed',String(learn));
    $('playTab').setAttribute('aria-pressed',String(!learn));
    $('settings').setAttribute('aria-label',learn?'Dictionary settings':'Settings and board packs');
    window.scrollTo(0,0);
    if(learn&&!loading)loading=loadLists().catch(()=>{
      loading=null;
      $('results').textContent='List unavailable';
      empty('Reconnect and reopen Learn, or import your own text file.');
    });
  }
  $('playTab').onclick=()=>changeView(false);
  $('learnTab').onclick=()=>changeView(true);
  $('sourceButton').onclick=()=>$('dictionary').showModal();
  $('whichList').onchange=()=>{source=$('whichList').value;updateSources();search()};
  $('importText').onclick=()=>$('wordFile').click();
  $('wordFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    const status=$('importStatus');
    status.textContent='Checking word list…';
    try{
      if(file.size>4*1024*1024)throw Error('Use a file smaller than 4 MB.');
      let words=(await file.text()).trim().toUpperCase().split(/\r?\n/).map(w=>w.trim()).filter(Boolean);
      if(!words.length||words.some(w=>!/^[A-Z]{3,25}$/.test(w)))throw Error('Use one word per line with 3–25 letters, A to Z.');
      words=[...new Set(words)].sort(sort);
      dictionary.personal=words;source='personal';
      updateSources();search();
      const saved=await localDictionary(words.join('\n')).then(()=>true,()=>false);
      status.textContent=fmt(words.length)+' words loaded. '+(saved?'Saved on this device.':'Available for this session only.');
    }catch(err){status.textContent=err.message}
  };
  function empty(text){
    const p=document.createElement('p');p.textContent=text;
    $('matches').replaceChildren(p);
    $('more').hidden=true;$('startQuiz').disabled=true;
  }
  function starStatus(){
    $('stars').setAttribute('aria-pressed',String(starredOnly));
    $('stars').textContent=starredOnly?'★ Saved':'☆ Saved';
    $('stars').setAttribute('aria-label','Show saved matches');
  }
  function addWord(word){
    const len=word.length;
    if(!groups[len]){
      const heading=document.createElement('h3'),amount=document.createElement('span');
      heading.textContent=len+' letters';
      amount.textContent=fmt(counts[len])+' '+(counts[len]===1?'word':'words');
      heading.append(amount);
      const div=document.createElement('div');
      div.className='terms'+(len>11?' longer':len>7?' long':'');
      groups[len]=div;
      $('matches').append(heading,div);
    }
    const b=document.createElement('button');
    b.setAttribute('aria-pressed',String(stars.has(word)));b.setAttribute('aria-label',word);
    const text=document.createElement('span');
    let i=0;
    for(const part of highlights){
      const pos=word.indexOf(part,i);
      if(pos===-1)continue;
      const mark=document.createElement('mark');mark.textContent=part;
      text.append(word.slice(i,pos),mark);i=pos+part.length;
    }
    text.append(word.slice(i));b.append(text);
    b.onclick=()=>{
      if(stars.has(word))stars.delete(word);else stars.add(word);
      b.setAttribute('aria-pressed',String(stars.has(word)));
      save('stars',[...stars]);starStatus();if(starredOnly)search();
    };
    groups[len].append(b);
  }
  function page(){
    const stop=Math.min(hits.length,offset+120);
    for(;offset<stop;offset++)addWord(hits[offset]);
    $('more').hidden=offset>=hits.length;
    $('more').textContent='Show '+Math.min(120,hits.length-offset)+' more';
  }
  function search(){
    clearTimeout(debounce);
    if(!dictionary[source])return;
    $('matches').replaceChildren();offset=0;groups={};counts={};hits=[];
    try{
      highlights=WordSearch.normalize(input.value).split(/[*?]+/).filter(Boolean);
      hits=WordSearch.filter(dictionary[source],input.value,+min.value,+max.value);
      if(starredOnly)hits=hits.filter(w=>stars.has(w));
      save('filter',{pattern:input.value,min:+min.value,max:+max.value});
      $('results').textContent=fmt(hits.length)+(hits.length===1?' word':' words');
      $('startQuiz').disabled=!hits.length;
      if(!hits.length){empty(starredOnly?'No saved matches. Turn off Saved and tap any word to save it.':'No matches. Try a wider length range or add a wildcard.');return}
      for(const w of hits)counts[w.length]=(counts[w.length]||0)+1;
      page();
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
    quizWords=new Set(hits);goal=Math.min(5,hits.length);guesses=new Set();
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

// Compute a private profile from the same account-scoped history used for replays.
'use strict';
const TrainerStats=(()=>{
  // Map local calendar dates to whole days, including daylight saving changes.
  function day(at){
    const d=new Date(at);
    return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
  }
  function history(records,now=Date.now()){
    const first=new Map(),dates=new Set(),attempts=[],matches=[];
    const sorted=records.slice().sort((a,b)=>a.at-b.at);
    for(const r of sorted){
      // Resolve layouts before any filters. Changing clocks or replaying
      // an old board in a new month never turns it into a first attempt.
      const original=first.get(r.grid);
      if(r.match?.shared){
        // A sent copy may contribute a result if it points to the first
        // attempt. Never guess at a replay's provenance on legacy shares.
        if(original&&original.at===r.match.originalAt&&r.match.seat)matches.push(r);
        continue;
      }
      if(original)continue;
      first.set(r.grid,r);
      if(r.match?.seat)matches.push(r);
      dates.add(day(r.at));
      attempts.push(r);
    }
    const today=day(now);
    let count=0,longest=0,previous=-Infinity;
    for(const d of dates){
      count=d===previous+1?count+1:1;
      longest=Math.max(longest,count);
      previous=d;
    }
    return {attempts,matches,today,streak:previous>=today-1?count:0,longest,days:dates.size};
  }
  function select(data,{size,duration,days,mode}){
    const fits=r=>r.grid.length===size*size&&r.duration===duration&&
      (!days||day(r.at)>=data.today-days+1);
    const rounds=data.attempts.filter(r=>fits(r)&&(mode==='all'||!!r.match===(mode==='multi')));
    // Shared solos count as matches in the separate head-to-head record only.
    const matches=data.matches.filter(fits);
    return {rounds,matches};
  }
  function metric(round,key){
    if(key==='words')return round.found.length;
    if(key==='coverage')return round.possible?100*round.found.length/round.possible:null;
    return round.score;
  }
  const average=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
  function series(rounds,key){
    const samples=rounds.map(round=>({round,value:metric(round,key)})).filter(p=>p.value!=null);
    const values=samples.map(s=>s.value);
    const delta=values.length<10?null:average(values.slice(-5))-average(values.slice(-10,-5));
    return {samples,average:average(values),delta};
  }
  // One point per completed window. Days without play have no weight.
  function rolling(samples,n){
    if(!Number.isInteger(n)||n<1)throw RangeError('Invalid board count');
    let sum=0;
    const points=[];
    for(let i=0;i<samples.length;i++){
      sum+=samples[i].value;
      if(i>=n)sum-=samples[i-n].value;
      if(i+1>=n)points.push({round:samples[i].round,value:sum/n,number:i+1});
    }
    const current=points.at(-1)?.value??null,previous=points.at(-1-n)?.value??null;
    return {points,current,previous,delta:previous==null?null:current-previous};
  }
  function daily(samples){
    const days=new Map();
    for(const {round,value} of samples){
      const date=day(round.at);
      const item=days.get(date)||{date,round,total:0,count:0};
      if(round.score>=item.round.score)item.round=round;
      item.total+=value;
      item.count++;
      days.set(date,item);
    }
    return [...days.values()].map(item=>({...item,value:item.total/item.count}));
  }
  function measure(rounds,points){
    const unique=new Set(),lengths=Array.from({length:5},()=>({count:0,score:0}));
    let best=null,longest='',bestWords=0,seconds=0,total=0,score=0;
    for(const r of rounds){
      if(!best||r.score>=best.score)best=r;
      bestWords=Math.max(bestWords,r.found.length);
      seconds+=r.seconds;
      score+=r.score;
      total+=r.found.length;
      for(const w of r.found){
        if(w.length>longest.length)longest=w;
        unique.add(w);
        const bin=lengths[Math.min(w.length,7)-3];
        bin.count++;bin.score+=points(w);
      }
    }
    return {best,longest,bestWords,seconds,total,score,unique:unique.size,lengths,
      wordsPerRound:rounds.length?total/rounds.length:0};
  }
  function record(matches,opponents){
    let wins=0,losses=0,ties=0,waiting=0;
    for(const match of matches){
      const scores=opponents(match).filter(Number.isSafeInteger);
      if(!scores.length){waiting++;continue}
      const high=scores.reduce((a,b)=>Math.max(a,b),0);
      if(match.score>high)wins++;
      else if(match.score===high)ties++;
      else losses++;
    }
    return {wins,losses,ties,waiting};
  }
  return {day,history,select,metric,series,rolling,daily,measure,record};
})();
if(typeof module!=='undefined')module.exports=TrainerStats;

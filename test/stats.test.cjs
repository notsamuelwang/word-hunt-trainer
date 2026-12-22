const test=require('node:test');
const assert=require('node:assert/strict');
const stats=require('../stats.js');

const at=(day,hour=12)=>new Date(2026,2,day,hour).getTime();
const round=(day,score,options={})=>({at:at(day),grid:'ABCDEFGHIJKLMNOP',seconds:40,
  duration:80,score,found:[],possible:50,...options});
const filters={size:4,duration:80,mode:'all',days:0};
test('Local dates, streak through yesterday, a break and a daylight saving change',()=>{
  const rows=[1,2,3,4,7,8,8,9].map((i,k)=>round(i,100,{grid:String.fromCharCode(65+k).repeat(16)}));
  const data=stats.history(rows.reverse(),at(10,1));
  assert.deepEqual([data.streak,data.longest,data.days],[3,4,7]);
  assert.equal(stats.history(rows,at(11)).streak,0);
  assert.equal(stats.select(data,{...filters,days:7}).rounds.length,5);
});
test('First attempt per layout across modes and timers, no double count on share',()=>{
  const a=round(2,0),b=round(9,400),c=round(10,0,{duration:0}),d=round(10,400,{grid:'A'.repeat(25)});
  const sent=round(11,400,{match:{seat:'a',shared:true,originalAt:a.at}});
  const multi=round(12,100,{match:{seat:'b'},grid:'B'.repeat(16)});
  const data=stats.history([b,a,c,sent,multi,d],at(12));
  assert.equal(data.attempts.length,3);
  const select=options=>stats.select(data,{...filters,...options}).rounds;
  assert.deepEqual(select({}),[a,multi]);
  assert.deepEqual(select({days:7}),[multi]);
  assert.deepEqual(select({duration:0}),[]);
  assert.deepEqual(select({size:5}),[d]);
  assert.deepEqual(select({mode:'multi'}),[multi]);
  assert.deepEqual(select({mode:'solo'}),[a]);
  assert.deepEqual(data.matches,[sent,multi]);
});
test('Daily averages retain the best round and keep zero scores',()=>{
  const a=round(3,0),b=round(3,400,{at:at(3,20)}),c=round(8,100);
  const {samples,average,delta}=stats.series([a,b,c],'score');
  assert.equal(average,500/3);assert.equal(delta,null);
  const groups=stats.daily(samples);
  assert.equal(groups.length,2);
  assert.deepEqual(groups.map(g=>[g.count,g.value,g.round]),[[2,200,b],[1,100,c]]);
  const games=Array.from({length:11},(_,i)=>round(i+1,i*100));
  assert.equal(stats.series(games,'score').delta,500);
  assert.equal(stats.series(games.reverse(),'score').delta,-500);
});
test('Coverage skips impossible boards and words include repeats across rounds',()=>{
  const a=round(7,200,{found:['CAT','DOG'],possible:20}),b=round(8,100,{found:['CAT'],possible:4});
  const c=round(9,1400,{found:['TRAINER'],possible:10});
  const report=stats.measure([a,b,c],w=>w.length===3?100:1400);
  assert.equal(stats.series([a,b,round(10,0,{possible:0})],'coverage').average,17.5);
  assert.equal(report.total,4);assert.equal(report.unique,3);assert.equal(report.longest,'TRAINER');
  assert.equal(report.seconds,120);assert.equal(report.best,c);
  assert.equal(report.lengths[0].count,3);assert.equal(report.lengths[4].score,1400);
});
test('A group counts once, including ties, scores of zero and missing results',()=>{
  const games=[{score:300,others:[100,200]},{score:0,others:[0]},
    {score:200,others:[300,100]},{score:0,others:[null]}];
  assert.deepEqual(stats.record(games,g=>g.others),{wins:1,losses:1,ties:1,waiting:1});
});

test('Replays and shared copies of replays never advance streaks or change metrics',()=>{
  const first=round(1,100),replay=round(2,15000,{match:{seat:'b'}});
  const share=round(3,15000,{match:{seat:'a',shared:true,originalAt:replay.at}});
  const data=stats.history([share,replay,first],at(3));
  assert.deepEqual(data.attempts,[first]);
  assert.deepEqual(data.matches,[]);
  assert.equal(data.streak,0);assert.equal(data.longest,1);
  assert.equal(stats.select(data,{...filters,days:2}).rounds.length,0);
});
test('Rolling points use complete windows and compare disjoint sets even across gaps',()=>{
  for(const n of [10,25,50,100]){
    const samples=Array.from({length:n*2+1},(_,i)=>({round:round(i*2,100*i),value:100*i}));
    const trend=stats.rolling(samples,n);
    assert.equal(trend.current,100*(3*n+1)/2);
    assert.equal(trend.previous,100*(n+1)/2);
    assert.equal(trend.delta,100*n);
    assert.equal(trend.points.length,n+2);
    assert.equal(trend.points[0].number,n);
    assert.equal(stats.rolling(samples.slice(0,n-1),n).current,null);
    assert.equal(stats.rolling(samples.slice(0,n),n).delta,null);
  }
});

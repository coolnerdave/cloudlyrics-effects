const test=require('node:test'),assert=require('node:assert/strict'),fx=require('../word-effects.js')
const p=(text,ms,endMs)=>({text,ms,endMs}),cue=(at,words=1,effect='drop')=>({at,words,effect})
const lines=[{words:[p('Pa',1000,1200),p('per ',1200,1500),p('moon ',1600,2000),p('rising',2100,2600)]},{words:[p('Slow ',9000,9400),p('tide',9500,10000)]}]
const words=fx.wordsFrom(lines)
test('loads without a page and makes whole words',()=>{
 assert.deepEqual(words.map(w=>[w.line,w.k,w.start,w.end]),[[0,0,1000,1500],[0,1,1600,2000],[0,2,2100,2600],[1,0,9000,9400],[1,1,9500,10000]])
})
test('malformed cues and unknown fields are dropped',()=>{
 assert.deepEqual(fx.cleanCues([null,cue(-1),cue(1.5),cue(10,7),cue(10,1,'strobe'),{...cue(20),text:'no'}],100),[cue(20)])
 assert.deepEqual(fx.cleanCues('x',100),[])
})
test('a cue takes the nearest word within 250 ms and stays in its line',()=>{
 const at=(ms,n)=>fx.resolve([cue(ms,n)],words).map(r=>[r.from,r.to])
 assert.deepEqual([at(1850),at(749),at(1600,6)],[[[1,1]],[],[[1,2]]])
})
test('setRange places and removes',()=>{
 const one=fx.setRange([],words,1,2,'echo')
 assert.deepEqual(one,[cue(1600,2,'echo')])
 assert.deepEqual(fx.setRange(one,words,1,1,null),[cue(2100,1,'echo')])
})
test('unspaced scripts split at word boundaries',()=>{
 const cut=(...t)=>fx.wordStarts(t.map(text=>({text})))
 assert.deepEqual(cut('我','爱','北','京'),[true,true,true,false])
 assert.deepEqual(cut('海','、','月'),[true,false,false])
})
test('a seek plays nothing it skipped',()=>{
 const log=[],s=fx.createSchedule({play:e=>log.push(e.start),stop(){},pause(){}})
 s.set(fx.timeline(fx.resolve([cue(1000),cue(9000)],words),words))
 s.tick(0,false);s.tick(8900,false);s.tick(9010,false)
 assert.deepEqual(log,[9000])
})

import {classify} from '../web/src/pelican-model.mjs';
import assert from 'node:assert/strict';
const actual=[[8,[3,2,1,2],['frame_wrong','posture_wrong']],[9,[3,3,1,2],['posture_wrong']],[10,[3,3,2,2],['posture_natural']]].map(([score,parts,codes])=>classify({mode:'drawing',result:'ungraded',visual:{score,parts,findings:['subject_clear','wheels_correct',...codes,'complete']}},6));
assert.deepEqual(actual,['异常','异常','待复核']);
import {criteria} from '../web/src/pelican-verdict.mjs';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
const good=criteria.map(([yes])=>yes);
const complete={score:10,protocol:2,parts:[3,3,2,2],findings:good,animated:true,samples:3};
const state=(patch={})=>classify({animation:true,mode:'drawing',visual:{...complete,...patch}},6);
assert.equal(state(),'正常');
for(const [,bad] of criteria)assert.equal(state({findings:[...good,bad]}),'异常');
for(const code of good)assert.equal(state({findings:good.filter(f=>f!==code)}),'待复核');
assert.equal(state({animated:false}),'异常');
assert.equal(state({samples:1}),'待复核');
assert.equal(state({parts:[3,3,1,2],score:9}),'待复核');
assert.equal(state({findings:[...good,'uncertain']}),'待复核');
assert.equal(state({score:4}),'低分');
assert.equal(state({score:undefined,reason:'vision_error'}),'失败');
assert.equal(state({score:undefined,reason:'vision_off'}),'未评分');
assert.equal(classify({mode:'objective',result:'passed'},6),'正常');
assert.equal(classify({mode:'both',result:'failed',visual:complete},6),'低分');
console.log('Historical examples:',actual.join(', '),'and every critical defect, uncertain evidence, thresholds and errors passed');
if(process.argv[2]){
 const {visionProvider}=await import(pathToFileURL(join(process.argv[2],'visual.mjs')));
 for(const chat of [true,false]){
   let calls=0;
   const reply=JSON.stringify({round:'sample',subject:3,bicycle:3,posture:2,integrity:2,findings:good});
   const provider=visionProvider({url:'https://fixture.invalid/v1/'+(chat?'chat/completions':'responses'),model:'sample'},async(url,init)=>{
     calls++;
     const body=JSON.parse(init.body);
     const content=(body.messages||body.input)[0].content;
     assert.equal(content.length,4);
     for(const [a,b] of criteria)assert(content[0].text.includes(a+' / '+b));
     assert.deepEqual(content.slice(1).map(c=>c.image_url.url||c.image_url),['first','middle','last'].map(s=>'data:image/png;base64,'+s));
     return Response.json(chat?{choices:[{finish_reason:'stop',message:{content:reply}}]}:{status:'completed',output:[{content:[{type:'output_text',text:reply}]}]});
   });
   assert.equal((await provider.score({round:'sample',frames:['first','middle','last']})).round,'sample');
   assert.equal(calls,1);
 }
 console.log('Both vision APIs send 3 ordered frames in one request');
}

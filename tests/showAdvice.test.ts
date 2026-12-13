import test from 'node:test';
import assert from 'node:assert/strict';
import {advice} from '../server/showAdvice.ts';

test('recovery guidance rejects unbounded inputs and never assigns unavailable people',async()=>{
  const signals={late:4,missing:1,freeHours:[0,-1,0.48]};
  const none=await advice(signals,{});
  assert.equal(none.staffIndex,null);
  assert.match(none.tip,/capacity gap/);
  assert.equal((await advice({...signals,freeHours:[2,6,4]},{})).staffIndex,1);
  await assert.rejects(advice({...signals,late:-1},{}));
  await assert.rejects(advice({...signals,missing:0.7},{}));
  await assert.rejects(advice({...signals,freeHours:[Infinity]},{}));
  await assert.rejects(advice({...signals,freeHours:Array(65).fill(4)},{}));
});

test('only fixed choices and bounded anonymized signals reach Gemini',async t=>{
  const signals={late:2,missing:1,freeHours:[0,4.32],notes:'private-test-name'};
  const env={AI_PROVIDER:'gemini',GEMINI_API_KEY:'local-fixture-advice'};
  let request='';
  let response={choice:1,staffIndex:1};
  t.mock.method(globalThis,'fetch',async (_url:string,init:RequestInit)=>{
    request=String(init.body);
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(response)}]}}]});
  });
  const live=await advice(signals,env);
  assert.match(live.method,/Gemini/);
  assert.equal(live.staffIndex,1);
  assert.match(live.tip,/evidence/);
  assert.match(request,/halfHourSlots/);
  assert.doesNotMatch(request,/private-test-name|4\.32/);
  response={choice:0,staffIndex:0};
  assert.match((await advice(signals,env)).method,/fallback/);
  response={choice:999,staffIndex:1};
  assert.match((await advice(signals,env)).method,/fallback/);
});

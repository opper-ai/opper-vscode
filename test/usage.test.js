const test=require('node:test');
const assert=require('node:assert/strict');
const {ZERO,accumulate,formatCost,usageLines}=require('../out/usage.js');

test('accumulate adds cost across requests and keeps the last request apart', ()=>{
 let t=accumulate(ZERO,{prompt_tokens:1000,completion_tokens:50,cost:0.002});
 t=accumulate(t,{prompt_tokens:1200,completion_tokens:80,cost:0.001,prompt_tokens_details:{cached_tokens:1000}});
 assert.equal(t.requests,2);assert.ok(Math.abs(t.costUsd-0.003)<1e-12);
 assert.deepEqual(t.last,{cachedTokens:1000,costUsd:0.001});
});

test('a missing, empty or malformed usage block is not a request', ()=>{
 for(const u of [undefined,{},{prompt_tokens:0,completion_tokens:0},{prompt_tokens:-5,cost:-1},{cost:NaN}]) assert.equal(accumulate(ZERO,u),ZERO);
});

test('a block with only a cost still counts', ()=>{
 const t=accumulate(ZERO,{cost:0.5});assert.equal(t.requests,1);assert.equal(t.costUsd,0.5);
});

test('formatCost never shows a real cost as free', ()=>{
 assert.equal(formatCost(0),'$0');assert.equal(formatCost(0.000038),'$0.000038');assert.equal(formatCost(0.0042),'$0.0042');
 assert.equal(formatCost(1.234),'$1.23');assert.equal(formatCost(1e-9),'<$0.000001');
});

test('usage lines: none before a request, cache and cost after', ()=>{
 assert.deepEqual(usageLines(ZERO),[]);
 const t=accumulate(accumulate(ZERO,{prompt_tokens:10,cost:0.25}),{prompt_tokens:18914,cost:0.0012,prompt_tokens_details:{cached_tokens:18910}});
 assert.deepEqual(usageLines(t),['18,910 tokens from cache · Cost: $0.0012','This window: 2 requests, $0.25']);
 assert.deepEqual(usageLines(accumulate(ZERO,{prompt_tokens:10})),['This window: 1 request, $0']);
});

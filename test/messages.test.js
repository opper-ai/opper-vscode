const test=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const original=Module._load;
class Text {constructor(value){this.value=value;}}
class ToolCall {constructor(callId,name,input){Object.assign(this,{callId,name,input});}}
class ToolResult {constructor(callId,content){Object.assign(this,{callId,content});}}
class Data {constructor(data,mimeType){Object.assign(this,{data,mimeType});}}
const vs={LanguageModelTextPart:Text,LanguageModelToolCallPart:ToolCall,LanguageModelToolResultPart:ToolResult,LanguageModelDataPart:Data,LanguageModelChatMessageRole:{User:1,Assistant:2}};
Module._load=function(n,...args){return n==='vscode'?vs:original.call(this,n,...args)};
const {toOpenAIMessages}=require('../out/messages.js');
Module._load=original;

test('Copilot system prompt (role 3) is sent as a system message, not a user turn', ()=>{
 const out=toOpenAIMessages([
  {role:3,content:[new Text('You are an agent. '),new Text('Follow the rules.')]},
  {role:1,content:[new Text('Hi')]},
 ]);
 assert.deepEqual(out,[{role:'system',content:'You are an agent. Follow the rules.'},{role:'user',content:'Hi'}]);
});

test('a system message without text is dropped rather than sent empty', ()=>{
 assert.deepEqual(toOpenAIMessages([{role:3,content:[new Data(new Uint8Array([1]),'image/png')]}]),[]);
});

test('tool round trip keeps tool results adjacent to the assistant call', ()=>{
 const out=toOpenAIMessages([
  {role:3,content:[new Text('sys')]},
  {role:1,content:[new Text('weather?')]},
  {role:2,content:[new ToolCall('c1','get_weather',{city:'Paris'})]},
  {role:1,content:[new ToolResult('c1',[new Text('12C')])]},
 ]);
 assert.deepEqual(out.map(m=>m.role),['system','user','assistant','tool']);
 assert.equal(out[2].tool_calls[0].function.arguments,'{"city":"Paris"}');
 assert.equal(out[3].tool_call_id,'c1');
});

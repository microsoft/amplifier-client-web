import test from 'node:test';
import assert from 'node:assert/strict';
import {elicitationFields,initialElicitationValues,collectElicitation,elicitationLink,elicitationIdentity,urlConsentMatches} from '../src/mcp-input.js';
const fields=(properties,required=[])=>elicitationFields({type:'object',properties,required});

test('primitive input validates types, bounds and preserves false/zero without inventing optional values',()=>{
  const f=fields({name:{type:'string',minLength:2,maxLength:4},age:{type:'integer',minimum:0,maximum:99},yes:{type:'boolean'},optional:{type:'string'}},['name','age','yes']);
  assert.deepEqual(collectElicitation(f,{name:'Ada',age:'0',yes:'false'}),{valid:true,errors:{},content:{name:'Ada',age:0,yes:false}});
  assert.equal(collectElicitation(f,{name:'A',age:'1.5',yes:''}).valid,false);
  for(const age of ['Infinity','0x10','   ',true,[],NaN])assert.equal(collectElicitation(f,{name:'Ada',age,yes:true}).valid,false);
  assert.equal(collectElicitation(f,{name:'Ada',age:'100',yes:true}).valid,false);
});
test('flat forms accept boolean additionalProperties without sending undeclared answers or mutating the schema',()=>{
  const base={type:'object',properties:{value:{type:'string',minLength:1},optional:{type:'boolean'}},required:['value']};
  for(const extra of [{},{additionalProperties:false},{additionalProperties:true}]){
    const schema={...base,...extra},before=JSON.stringify(schema),f=elicitationFields(schema);
    assert.equal(collectElicitation(f,initialElicitationValues(f)).valid,false);
    assert.deepEqual(collectElicitation(f,{value:'answer',extra:'not sent'}),{content:{value:'answer'},errors:{},valid:true});
    assert.equal(JSON.stringify(schema),before);
  }
  assert.deepEqual(collectElicitation(elicitationFields({type:'object',properties:{},additionalProperties:false}),{extra:'not sent'}),{content:{},errors:{},valid:true});
});
test('schema-valued or malformed additionalProperties and unsupported closed forms still fail closed',()=>{
  for(const additionalProperties of [{},{type:'string'},null,[],0,1,'false',undefined]){
    assert.throws(()=>elicitationFields({type:'object',properties:{value:{type:'string'}},additionalProperties}),/unsupported form/);
  }
  for(const extra of [
    {properties:{nested:{type:'object',properties:{value:{type:'string'}},additionalProperties:false}}},
    {properties:{secret:{type:'string',format:'password'}}},
    {properties:{choice:{type:'string',enum:['a'],oneOf:[{const:'a',title:'A'}]}}},
    {patternProperties:{'.*':{type:'string'}}},{allOf:[]},{$ref:'https://provider.example/schema'},
  ])assert.throws(()=>elicitationFields({type:'object',properties:{},additionalProperties:false,...extra}));
});
test('official single and multiple choices preserve values independently of display labels',()=>{
  const f=fields({one:{type:'string',oneOf:[{const:'r',title:'Red'},{const:'b',title:'Blue'}]},many:{type:'array',items:{anyOf:[{const:'r',title:'Red'},{const:'b',title:'Blue'}]},minItems:1,maxItems:2},old:{type:'string',enum:['v'],enumNames:['Visible']}});
  assert.equal(f[0].options[0].label,'Red');
  assert.equal(f[2].options[0].label,'Visible');
  assert.equal(collectElicitation(f,{one:'r',many:['r','b']}).valid,true);
  for(const many of [[],['r','r'],['other'],'r'])assert.equal(collectElicitation(f,{many}).valid,false);
});
test('valid defaults are staged, not auto-submitted; invalid defaults still fail ordinary validation',()=>{
  const f=fields({name:{type:'string',default:'A',minLength:2},yes:{type:'boolean',default:false},many:{type:'array',items:{type:'string',enum:['a','b']},default:['a']}});
  const value=initialElicitationValues(f);
  assert.deepEqual(value,{name:'A',yes:false,many:['a']});
  assert.equal(collectElicitation(f,value).valid,false);
});
test('untouched optional arrays are absent; an explicit empty selection still obeys minItems',()=>{
 const f=fields({name:{type:'string'},tags:{type:'array',minItems:1,items:{type:'string',enum:['one']}}},['name']);
 const draft={...initialElicitationValues(f),name:'Ada'};
 assert.deepEqual(collectElicitation(f,draft),{content:{name:'Ada'},errors:{},valid:true});
 assert.equal(collectElicitation(f,{...draft,tags:[]}).valid,false);
});
test('explicit empty text and an empty enum value are distinct from an untouched required field',()=>{
 const f=fields({text:{type:'string'},choice:{type:'string',enum:['','one']}},['text','choice']);
 assert.equal(collectElicitation(f,initialElicitationValues(f)).valid,false);
 assert.deepEqual(collectElicitation(f,{text:'',choice:''}),{content:{text:'',choice:''},errors:{},valid:true});
});
test('supported formats check calendar validity and time zone without fetching or turning text into links',()=>{
  const f=fields({email:{type:'string',format:'email'},date:{type:'string',format:'date'},time:{type:'string',format:'date-time'},uri:{type:'string',format:'uri'}});
  assert.equal(collectElicitation(f,{email:'ada@example.com',date:'2024-02-29',time:'2024-02-29T13:00:00Z',uri:'skill://name/file'}).valid,true);
  for(const date of ['2023-02-29','2024-13-01','2024-01-32'])assert.equal(collectElicitation(f,{date}).valid,false);
  assert.equal(collectElicitation(f,{email:'bad',time:'2024-01-01T13:00',uri:'relative'}).valid,false);
});
test('nested/ambiguous/credential form schemas fail visibly instead of silently dropping constraints',()=>{
  for(const schema of [{type:'object',properties:{password:{type:'string',format:'password'}}},{type:'object',properties:{private:{type:'string',writeOnly:true}}},{type:'object',properties:{nested:{type:'object'}}},{type:'object',properties:{files:{type:'array',items:{type:'object'}}}},{type:'object',properties:{choice:{type:'string',enum:['a'],oneOf:[{const:'a',title:'A'}]}}},{type:'object',properties:{},required:['missing']}])assert.throws(()=>elicitationFields(schema));
});
test('untrusted field names cannot mutate object prototypes; unknown user keys are not sent',()=>{
  const f=elicitationFields(JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string"},"constructor":{"type":"string"}}}'));
  const value=JSON.parse('{"__proto__":"data","constructor":"also data","extra":"not sent"}');
  const result=collectElicitation(f,value);
  assert.equal(Object.getPrototypeOf(result.content),Object.prototype);
  assert.equal(result.content.__proto__,'data');
  assert.equal(result.content.constructor,'also data');
  assert.equal(Object.hasOwn(result.content,'extra'),false);
});
test('URL consent displays the full address and unambiguous origin without navigation or metadata reads',()=>{
  assert.deepEqual(elicitationLink('https://example.com:9443/path?q=one#part'),{href:'https://example.com:9443/path?q=one#part',fullUrl:'https://example.com:9443/path?q=one#part',origin:'https://example.com:9443',hostname:'example.com',warning:''});
  assert.match(elicitationLink('https://xn--bcher-kva.example/path').warning,/internationalized/);
});
test('unsafe URL schemes, credentials, controls and deceptive loopback origins are refused',()=>{
  for(const url of ['javascript:alert(1)','data:text/html,x','file:///etc/passwd','//example.com','https://name:secret@example.com','https://example.com\\@evil.test','https://example.com/\nfoo','https://example.com/\u202Eevil','http://example.com','http://localhost.evil.test'])assert.throws(()=>elicitationLink(url,{allowLoopbackHttp:true}));
  assert.throws(()=>elicitationLink('http://127.0.0.1:8181/request'));
  assert.match(elicitationLink('http://127.0.0.1:8181/request',{allowLoopbackHttp:true}).warning,/not encrypted/);
});

const urlInput={id:'input',revision:3,status:'pending',mode:'url',serverOrigin:'https://provider.example',requestOrigin:'ui'};
const urlOperation={id:'operation',serverId:'server',sessionId:'chat'};
const urlAttempt={action:'open',identity:elicitationIdentity(urlOperation,urlInput),input:urlInput,link:elicitationLink('https://provider.example/path?consent=one')};
const urlReceipt={accepted:true,input:{...urlInput,status:'opened',revision:4},url:urlAttempt.link.href};
test('URL consent accepts only the original pending state or its exact published acknowledgement',()=>{
 assert.equal(urlConsentMatches(urlAttempt,urlOperation,urlInput,urlReceipt),true);
 assert.equal(urlConsentMatches(urlAttempt,{...urlOperation,revision:99,progress:{progress:9}},urlReceipt.input,urlReceipt),true);
 for(const patch of [{revision:2},{revision:4},{status:'opened',revision:5},{status:'cancelled',revision:4},{status:'expired',revision:4},{status:'completed',revision:4}]){
  assert.equal(urlConsentMatches(urlAttempt,urlOperation,{...urlInput,...patch},urlReceipt),false);
 }
});
test('URL consent rejects foreign identity, changed exact URL, missing or mismatched private acknowledgement',()=>{
 for(const key of ['id','serverId','sessionId'])assert.equal(urlConsentMatches(urlAttempt,{...urlOperation,[key]:'different'},urlInput,urlReceipt),false);
 for(const key of ['id','mode','serverOrigin','requestOrigin']){
  assert.equal(urlConsentMatches(urlAttempt,urlOperation,{...urlInput,[key]:'different'},urlReceipt),false);
  assert.equal(urlConsentMatches(urlAttempt,urlOperation,urlInput,{...urlReceipt,input:{...urlReceipt.input,[key]:'different'}}),false);
 }
 for(const patch of [{accepted:false},{input:undefined},{input:{...urlReceipt.input,revision:5}},{input:{...urlReceipt.input,status:'pending'}},{url:'https://provider.example/path?consent=two'},{url:'https://elsewhere.example/path'}]){
  assert.equal(!!urlConsentMatches(urlAttempt,urlOperation,urlInput,{...urlReceipt,...patch}),false);
 }
});
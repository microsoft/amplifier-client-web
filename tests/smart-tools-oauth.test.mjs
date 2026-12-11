import test from 'node:test';
import assert from 'node:assert/strict';
import {collectOauth,oauthEditor} from '../src/smart-tools-oauth.js';

const connection = (oauthMode, oauth, extra={}) => ({transport:'streamable-http',auth:'oauth',oauthMode,oauth,...extra});

test('unchanged modern and legacy setup omit oauth instead of clearing credentials',()=>{
  for(const oauth of [undefined,{}, {clientMetadataUrl:'https://client.example/setup.json'}, {issuer:'https://login.example',clientId:'client',clientSecretEnv:'CLIENT_SECRET'}]){
    const editor=oauthEditor({auth:'oauth',oauth});
    assert.equal(collectOauth(connection(editor.oauthMode,editor.oauth,editor)),undefined);
  }
  assert.equal(collectOauth(connection('url',{} ,{auth:'environment'})),undefined);
  assert.equal(collectOauth(connection('registered',{}, {transport:'stdio'})),undefined);
  assert.equal(collectOauth(connection(undefined,undefined,{id:'old-editor'})),undefined);
  assert.throws(()=>collectOauth(connection('',{})),/Choose a sign-in setup/);
});

test('setup modes serialize only their relevant fields; clearing is deliberate',()=>{
  const oauth={clientMetadataUrl:'https://client.example/setup.json',issuer:'https://login.example',clientId:'client',clientSecretEnv:'CLIENT_SECRET'};
  assert.deepEqual(collectOauth(connection('url',oauth)),{clientMetadataUrl:oauth.clientMetadataUrl});
  assert.deepEqual(collectOauth(connection('registered',oauth)),{issuer:oauth.issuer,clientId:'client',clientSecretEnv:'CLIENT_SECRET'});
  assert.deepEqual(collectOauth(connection('clear',oauth)),{});
  assert.deepEqual(collectOauth(connection('registered',{issuer:'http://127.0.0.1:8000',clientId:'local'})),{issuer:'http://127.0.0.1:8000',clientId:'local'});
});

test('setup validation rejects credentials, mixed URLs, missing identity and secret values',()=>{
  for(const clientMetadataUrl of ['', 'not a url','http://client.example/setup','https://user:secret@client.example/setup','https://client.example/setup?token=secret','https://client.example/setup#fragment','https://client.example/a b']){
    assert.throws(()=>collectOauth(connection('url',{clientMetadataUrl})));
  }
  for(const oauth of [{issuer:'https://login.example'}, {clientId:'client'}, {issuer:'http://login.example',clientId:'client'}, {issuer:'https://login.example',clientId:'two words'}, {issuer:'https://login.example',clientId:'client',clientSecretEnv:'secret-value!'}]){
    assert.throws(()=>collectOauth(connection('registered',oauth)));
  }
});
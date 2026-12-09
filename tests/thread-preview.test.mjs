import test from 'node:test';
import assert from 'node:assert/strict';
import {validateThreadPage,threadSnapshot} from '../src/thread-preview.js';
const query={sessionId:'root',parentId:'parent',query:'needle',offset:50,directoryRevision:'current'};
const page=()=>({sessionId:'root',parentId:'parent',directoryRevision:'current',scope:{sessionId:'root',parentId:'parent',query:'needle',status:'all',focusOnMyChats:true},offset:50,total:70,nextOffset:null,items:[{id:'child',sessionKind:'worker'}]});
test('hierarchy pagination is bound to exact parent, query, preference and directory revision',()=>{
 const current=page();assert.equal(validateThreadPage(current,query),current);
 for(const value of [
  {...current,directoryRevision:'changed'},
  {...current,scope:{...current.scope,query:'old'}},
  {...current,scope:{...current.scope,status:'attention'}},
  {...current,scope:{...current.scope,focusOnMyChats:false}},
  {...current,parentId:'elsewhere'},
  {...current,offset:0},
  {...current,items:[{id:'internal',sessionKind:'internal'}]},
  {...current,items:[{id:'duplicate'},{id:'duplicate'}]},
  {...current,items:Array.from({length:51},(_,i)=>({id:String(i)}))},
 ])assert.throws(()=>validateThreadPage(value,query));
});
const preview=(revision='first',items=[{id:'tail',role:'assistant',text:'Public text'}])=>({source:{id:'child'},page:{items,revision,hasEarlier:true,before:'older'}});
test('preview only accepts exact saved public child messages and compatible nonoverlapping earlier pages',()=>{
 const first=threadSnapshot(preview(),'child');
 const earlier={...preview('first',[{id:'head',role:'user',text:'Question'}]),page:{...preview().page,items:[{id:'head',role:'user',text:'Question'}],hasEarlier:false,before:null}};
 assert.deepEqual(threadSnapshot(earlier,'child',first).messages.map(row=>row.id),['head','tail']);
 assert.throws(()=>threadSnapshot(preview(),'other'));
 assert.throws(()=>threadSnapshot(preview('first',[{id:'private',role:'tool'}]),'child'));
 assert.throws(()=>threadSnapshot(preview('changed'),'child',first),/changed/);
 assert.throws(()=>threadSnapshot(preview(),'child',first),/overlaps/);
 assert.throws(()=>threadSnapshot(preview('first',[{id:'head',role:'user',text:'Earlier'}]),'child',first),/advance/);
 assert.throws(()=>threadSnapshot(preview('first',Array.from({length:21},(_,i)=>({id:String(i),role:'user'}))),'child'));
});
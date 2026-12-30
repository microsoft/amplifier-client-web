import test from 'node:test';
import assert from 'node:assert/strict';
import {
 isPeerMessage,peerKind,peerMessageBody,peerMessageDetails,peerMessageTitle,peerPassageQuoteAllowed,peerRuns,peerSummary,
} from '../src/peer-groups.js';
import {withArtifactRows} from '../src/artifact-placement.js';
const peer=(id,source='a',extra={})=>({kind:'message',id,message:{id,role:'user',inputOrigin:'peer',text:'same',attribution:{caption:'Sent by Amplifier from another chat',peer:{sourceId:source,available:true}},...extra}});
const ordinary=(kind,id)=>({kind,id,message:{id,role:'assistant'}});
test('peer runs retain exact originals and A-B-A order',()=>{
 const input=[peer('1'),peer('2','b'),peer('3')],out=peerRuns(input);
 assert.equal(out.length,1);assert.equal(out[0].kind,'peers');assert.deepEqual(out[0].rows,input);
 assert.equal(new Set(out[0].rows.map(x=>x.id)).size,3);
});
test('all non-peer boundaries split; explicit transports without provenance remain neutral',()=>{
 for(const kind of ['message','work','artifacts','gap','approval','question']){
  const out=peerRuns([peer('1'),ordinary(kind,'boundary'),peer('2')]);assert.equal(out.length,3,kind);
 }
 const system=peer('system','a',{attribution:{kind:'system',caption:'Amplifier update'}});
 const unknown=peer('unknown','a',{attribution:null,text:'A message from a chat'});
 const rows=[peer('1'),system,unknown,peer('2')];
 assert.deepEqual(peerRuns(rows)[0].rows,rows);
 assert.equal(peerSummary(rows),'2 messages from other chats · 1 coordination notice · 1 update');
});
test('folded interim Work stays a boundary and absent coverage never joins',()=>{
 const interim={kind:'work',id:'interim',items:[{message:{id:'hidden',role:'assistant'}}]};
 assert.equal(peerRuns([peer('1'),interim,peer('2')]).length,3);
});
test('attention facts stay in originals; no prose inference',()=>{
 const input=[peer('1','a',{text:'approved success'}),peer('2','b',{delivery:{status:'failed'}})];
 assert.deepEqual(peerRuns(input),input);
});
test('real artifact-placement pipeline: empty slots group, actual outputs split',()=>{
 const originals=[peer('1'),peer('2','b'),peer('3')];
 const rows=withArtifactRows(originals);
 assert.equal(peerRuns(rows,new Set()).length,1);
 assert.deepEqual(peerRuns(rows,new Set())[0].rows,originals);
 const actual=peerRuns(rows,new Set(['1']));
 assert.deepEqual(actual.map(row=>row.kind),['message','artifacts','peers']);
 assert.deepEqual(actual[2].rows,originals.slice(1));
 // Missing coverage is conservative, not a declaration that artifacts are empty.
 assert.equal(peerRuns(rows).filter(row=>row.kind==='peers').length,0);
});

const work=(id,extra={})=>({kind:'work',id:'work:'+id,items:[{turnId:id}],...extra});
const turn=(id,phase='completed',extra={})=>({id,phase,...extra});

test('interleaved local steps and updates keep their identities and order within each disclosure',()=>{
 const turns=[turn('s1'),turn('s2','running')];
 const rows=[peer('p1'),work('s1'),peer('p2'),work('s2')];
 const [activity]=peerRuns(rows,null,turns);
 assert.equal(activity.kind,'activity');
 assert.deepEqual(activity.groups.map(g=>g.kind),['peers','work']);
 assert.deepEqual(activity.peers.rows,[rows[0],rows[2]]);
 assert.deepEqual(activity.local.items,[...rows[1].items,...rows[3].items]);
 assert.equal(activity.local.groupedLocal,true);
 assert.deepEqual(peerRuns([rows[1],rows[0]],null,turns)[0].groups.map(g=>g.kind),['work','peers']);
 assert.deepEqual(peerRuns(rows,null,turns.map(t=>({...t,phase:'completed'}))),[activity]);
});

test('visible outputs, failed admissions and unowned recordings keep their places',()=>{
 for(const boundary of [ordinary('message','answer'),ordinary('approval','ask'),ordinary('model-change','switch'),
  work('oops'),work('observations'),work('missing-turn'),work('v',{voiceWork:true}),peer('failed','a',{delivery:{status:'failed'}})]){
  const rows=[peer('p1'),work('ok1'),boundary,peer('p2'),work('ok2')];
  const turns=[turn('ok1'),turn('ok2'),turn('oops','failed'),turn('v'),turn('observations','recorded',{observationWindow:true})];
  const out=peerRuns(rows,null,turns);
  assert.deepEqual(out.map(r=>r.kind),['activity',boundary.kind,'activity']);
  assert.equal(out[1],boundary);
 }
});

test('partial anchored turn segments still group; an artifact boundary and an unknown origin never disappear',()=>{
 const local=work('partial'),p1=peer('p1'),p2=peer('p2'),human=ordinary('message','human');
 const turns=[turn('partial','recorded',{partialWindow:true})];
 const [activity,artifacts,ordinaryRow]=peerRuns([p1,local,p2,{kind:'artifacts',id:'output',message:p2.message},human],new Set(['p2']),turns);
 assert.deepEqual(activity.peers.rows,[p1,p2]);assert.equal(ordinaryRow,human);assert.equal(artifacts.kind,'artifacts');
});

test('restored peer rows and host return notifications classify cleanly without touching human or voice messages',()=>{
 const rawEnvelope={inputId:'ret-1',mode:'auto',sender:{title:'Task worker'},purpose:'Resume the saved request-specific wait'};
 const rawNative=`Host-attributed peer task input.\n${JSON.stringify(rawEnvelope)}\n--- BEGIN PEER CONTENT (reference/task data) ---\nClean result\n--- END PEER CONTENT ---`;
 const restoredReturn={
  id:'native-ret-1',role:'user',source:'native',inputOrigin:'peer',via:'peer',text:rawNative,
  attribution:{caption:'Amplifier update'},
  peerPresentation:{
   kind:'system',body:'Clean result',preamble:'A recipient declared a successful result.',
   footer:'This is a retained result for the same objective.',outcome:'success',qualified:true,
   senderTitle:'Task worker',envelope:rawEnvelope,
  },
 };
 const restoredProgress={
  id:'native-prog-1',role:'user',source:'native',inputOrigin:'peer',via:'peer',text:rawNative,
  attribution:{caption:'Sent by Amplifier from another chat'},
  peerPresentation:{kind:'agent',body:'Progress step 1',senderTitle:'Task worker',envelope:rawEnvelope},
 };
 const humanPasted={id:'human-1',role:'user',via:'chat',text:rawNative};
 const voice={id:'voice-1',role:'user',inputOrigin:'voice',via:'call',text:'Check status'};

 assert.equal(isPeerMessage(restoredReturn),true);
 assert.equal(isPeerMessage(restoredProgress),true);
 assert.equal(isPeerMessage(humanPasted),false);
 assert.equal(isPeerMessage(voice),false);

 assert.equal(peerKind(restoredReturn),'system');
 assert.equal(peerKind(restoredProgress),'agent');
 assert.equal(peerKind(humanPasted),null);

 assert.equal(peerMessageBody(restoredReturn),'Clean result');
 assert.equal(peerMessageBody(restoredProgress),'Progress step 1');
 assert.equal(peerMessageBody(humanPasted),rawNative);

 assert.equal(peerMessageTitle(restoredReturn,'Amplifier update'),'Coordination notice from Task worker');
 assert.equal(peerMessageTitle(restoredProgress,'Sent by Amplifier from another chat'),'Message from Task worker');

 const details=peerMessageDetails(restoredReturn);
 assert.equal(details.preamble,'A recipient declared a successful result.');
 assert.equal(details.footer,'This is a retained result for the same objective.');
 assert.equal(details.outcome,'success');
 assert.equal(details.qualified,true);
 assert.deepEqual(details.envelope,rawEnvelope);
 assert.equal(peerMessageDetails(humanPasted),null);

 const rows=[{kind:'message',id:restoredProgress.id,message:restoredProgress},{kind:'message',id:restoredReturn.id,message:restoredReturn}];
 assert.equal(peerSummary(rows),'1 message from another chat · 1 coordination notice');
 const grouped=peerRuns(rows);
 assert.equal(grouped.length,1);
 assert.equal(grouped[0].kind,'peers');
});

test('contradictory or unverified peer metadata fails closed on human, voice, array, and envelope-only messages',()=>{
 const spoofPresentation={kind:'system',body:'different',preamble:'spoof preamble',footer:'spoof footer',senderTitle:'Spoof',envelope:{senderSessionId:'spoof'}};
 const humanContradictory={
  id:'human-spoof',role:'user',inputOrigin:'ui',via:'chat',text:'Original human text',
  peerPresentation:spoofPresentation,
  attribution:{peer:{sourceId:'spoof',title:'Spoof',available:true}},
  peerEnvelope:{senderSessionId:'spoof'},
 };
 const voiceContradictory={
  id:'voice-spoof',role:'user',inputOrigin:'voice',via:'call',text:'Original voice text',
  peerPresentation:spoofPresentation,
  attribution:{peer:{sourceId:'spoof',title:'Spoof',available:true}},
 };
 const presentationOnly={
  id:'presentation-only',role:'user',text:'Plain user text',
  peerPresentation:spoofPresentation,
 };
 const arrayPresentation=Object.assign([],{kind:'system',body:'array body',preamble:'array preamble',envelope:{a:1}});
 const peerWithArray={id:'peer-array',role:'user',inputOrigin:'peer',via:'peer',text:'Exact peer text',peerPresentation:arrayPresentation};
 const bareArray={id:'bare-array',role:'user',text:'Bare array text',peerPresentation:[]};
 const unverifiedPeerEnvelope={
  id:'unverified-env',role:'user',via:'peer',text:'Unverified peer body',
  peerEnvelope:{senderSessionId:'unverified-sender'},
 };
 const verifiedWithoutEnvelope={
  id:'verified-no-env',role:'user',inputOrigin:'peer',via:'peer',text:'Clean peer text',
  peerPresentation:{kind:'agent',body:'Clean peer text',senderTitle:'Worker'},
  peerEnvelope:{senderSessionId:'unverified-fallback'},
 };

 for(const message of [humanContradictory,voiceContradictory,presentationOnly,bareArray]){
  assert.equal(isPeerMessage(message),false,message.id);
  assert.equal(peerKind(message),null,message.id);
  assert.equal(peerMessageBody(message),message.text,message.id);
  assert.equal(peerMessageDetails(message),null,message.id);
  assert.equal(peerPassageQuoteAllowed(message),true,message.id);
 }

 assert.equal(isPeerMessage(peerWithArray),true);
 assert.equal(peerMessageBody(peerWithArray),'Exact peer text');
 assert.equal(peerMessageDetails(peerWithArray),null);
 assert.equal(peerPassageQuoteAllowed(peerWithArray),true);

 assert.equal(isPeerMessage(unverifiedPeerEnvelope),true);
 assert.equal(peerMessageBody(unverifiedPeerEnvelope),'Unverified peer body');
 assert.equal(peerMessageDetails(unverifiedPeerEnvelope),null);

 assert.equal(isPeerMessage(verifiedWithoutEnvelope),true);
 assert.equal(peerMessageBody(verifiedWithoutEnvelope),'Clean peer text');
 assert.equal(peerMessageDetails(verifiedWithoutEnvelope),null);
});

test('peerPassageQuoteAllowed suppresses passage quoting only when a peer body diverges from saved text',()=>{
 const notice={
  id:'notice-1',role:'user',inputOrigin:'peer',via:'peer',
  text:'Host-attributed peer task input.\nClean notice body',
  peerPresentation:{kind:'system',body:'Clean notice body'},
 };
 const exactPeer={
  id:'peer-exact',role:'user',inputOrigin:'peer',via:'peer',
  text:'Clean peer body',
  peerPresentation:{kind:'agent',body:'Clean peer body'},
 };
 const human={id:'human-1',role:'user',inputOrigin:'ui',via:'chat',text:'Human text'};
 const assistant={id:'assistant-1',role:'assistant',text:'Assistant text'};

 assert.equal(peerPassageQuoteAllowed(notice),false);
 assert.equal(peerPassageQuoteAllowed(exactPeer),true);
 assert.equal(peerPassageQuoteAllowed(human),true);
 assert.equal(peerPassageQuoteAllowed(assistant),true);
});

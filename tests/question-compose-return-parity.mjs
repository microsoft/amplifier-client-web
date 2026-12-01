// Affected-only native sentinel for the unchanged shared Return policy.
// Ordinary onSend is a local recorder, never a conversation.send request.
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';

const snapshot=page=>page.evaluate(()=>window.questionFixture.snapshot());
const intents=value=>({ordinary:value.normalSendIntent,question:value.calls.filter(row=>row.action==='question.answer').length});
const shape=field=>field.evaluate(node=>{
 const tree=element=>element.nodeType===Node.TEXT_NODE?element.textContent:
  [element.nodeName,...[...element.childNodes].map(tree)];
 return JSON.stringify([...node.childNodes].map(tree));
});
async function compose(field,text){
 await field.click();await field.press('ControlOrMeta+A');await field.press('Backspace');
 await field.evaluate((node,text)=>{
  const transfer=new DataTransfer();transfer.setData('text/plain',text);
  node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
 },text);
 await field.press('ControlOrMeta+End');
}

export async function runQuestionReturnParity(page,evidence={}){
 const checks=[],ordinary=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 evidence.checks=checks;evidence.observations=[];
 const structure=field=>field.evaluate(node=>{
  const tree=n=>n.nodeType===Node.TEXT_NODE?{textLength:n.textContent.length}:
    {tag:n.nodeName,children:[...n.childNodes].map(tree)};
  return{tree:[...node.childNodes].map(tree),focused:node===document.activeElement,connected:node.isConnected};
 });
 const endCaret=field=>field.evaluate(node=>{
  const s=getSelection();if(!s?.isCollapsed||!node.contains(s.anchorNode))return{owned:false,end:false};
  const range=document.createRange();range.selectNodeContents(node);range.setStart(s.anchorNode,s.anchorOffset);
  return{owned:node===document.activeElement,end:range.toString().length===0};
 });
 const contexts=[['list','- synthetic item'],['quote','> synthetic quote'],['code','```js\nconst synthetic = 1;\n```']];
 let serial=0;
 for(const [preference,key] of [['automatic','Shift+Enter'],['newline','Enter'],['automatic','Enter']]){
  await page.getByLabel('Return key',{exact:true}).selectOption(preference);
  for(const [context,text] of contexts){
   await page.evaluate(session=>window.questionFixture.source({session}),`return-parity-${++serial}`);
   const card=page.locator('[data-question-id="one"]');
   const question=card.getByRole('textbox',{name:/Your answer:.*\(one\)/});
   await expect(question).toBeVisible();
   await compose(ordinary,text);await compose(question,text);
   await expect(card.getByRole('button',{name:'Submit answer',exact:true})).toBeEnabled();
   const originalOrdinary=await shape(ordinary),originalQuestion=await shape(question);
   assert.equal(originalOrdinary,originalQuestion,'Both real editors start with identical structure and content');
   const before=intents(await snapshot(page));
   const ordinaryNode=await ordinary.elementHandle(),questionNode=await question.elementHandle();
   // Refocusing the other real editor can restore a different native caret.
   // Establish the same end precondition immediately before EACH tested key.
   await ordinary.press('ControlOrMeta+End');const ordinaryCaret=await endCaret(ordinary);
   assert.deepEqual(ordinaryCaret,{owned:true,end:true});await ordinary.press(key);
   await question.press('ControlOrMeta+End');const questionCaret=await endCaret(question);
   assert.deepEqual(questionCaret,{owned:true,end:true});await question.press(key);
   const sends=preference==='automatic'&&key==='Enter'&&context!=='code'?1:0;
   // Both local callbacks record synchronously before a transport await.
   const after=intents(await snapshot(page));
   const observed={name:`normal/question ${context}: ${preference} ${key}`,before,after,expectedIntentDeltaEach:sends,
    ordinaryCaret,questionCaret,ordinary:await structure(ordinaryNode),question:await structure(questionNode)};
   evidence.observations.push(observed);
   assert.equal(after.ordinary-before.ordinary,sends);
   assert.equal(after.question-before.question,sends);
   if(!sends){
    const ordinaryShape=await shape(ordinary),questionShape=await shape(question);
    assert.equal(ordinaryShape,questionShape,'Native continuation has identical rich structure');
    assert.notEqual(questionShape,originalQuestion,'Both editors actually edit, rather than both doing nothing');
    assert.equal(await ordinaryNode.evaluate(node=>node.isConnected),true);
    assert.equal(await questionNode.evaluate(node=>node.isConnected),true);
   }else{
    // Accepted answers move into intentionally collapsed history. Assert the
    // saved result exists and pending identity leaves, not disclosure visibility.
    await expect(card.locator('.a-question-result')).toHaveCount(1);
    await expect.poll(async()=>(await snapshot(page)).pending.includes('one')).toBe(false);
   }
   await ordinaryNode.dispose();await questionNode.dispose();
   checks.push({name:`normal/question ${context}: ${preference} ${key}`,pass:true,localIntentDeltaEach:sends,editingCompared:!sends});
  }
 }
 return {tier:'two real shared MarkdownComposer mounts with native keys and local intent recorders',checks,
  policy:'Current shared desktop policy: list/quote Enter sends; Shift+Enter and Always-newline edit; code Enter edits.',
  preservesOriginalMismatches:true,limits:['Not actual provider or ordinary conversation.send','No physical IME/AT/mobile keyboard requalification']};
}
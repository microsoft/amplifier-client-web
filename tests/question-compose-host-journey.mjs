// Injectable journey for the owning Unified actual-host fixture. This module
// launches no server/browser, invents no handler, and reads no human data.
// readProof is supplied by that fixture's private read-only collector endpoint.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {expect} from '@playwright/test';

export const questionJourneyPNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==','base64');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const snapshotAnswer=(proof,id)=>proof.answers.find(row=>row.questionId===id);

export async function runQuestionHostJourney({page,descriptor,readProof}){
 assert.ok(descriptor?.sessionId&&descriptor.questionIds?.length===2,'Explicit synthetic session and two question IDs required');
 assert.equal(typeof readProof,'function');
 const [textId,mediaId]=descriptor.questionIds;
 const card=id=>page.locator(`[data-question-id="${id}"]`);
 const editor=id=>card(id).getByRole('textbox',{name:new RegExp(`Your answer:.*\\(${id}\\)`)}),submit=id=>card(id).getByRole('button',{name:'Submit answer',exact:true});
 const sent=[];
 const responses=[];
 const responseListener=response=>{
  if(!response.url().endsWith('/api/actions'))return;
  const body=response.request().postDataJSON();
  if(body?.action==='question.answer')sent.push({questionId:body.args.id,commandId:body.id,attachmentCount:body.args.attachmentIds?.length||0});
  if(body?.action?.startsWith('question.'))responses.push(response.finished());
 };
 page.on('response',responseListener);
 const checks=[];
 try{
  await expect(editor(textId)).toBeVisible();
  await expect(submit(textId)).toBeDisabled();
  await editor(textId).evaluate(node=>{
   const transfer=new DataTransfer();transfer.setData('text/plain','Synthetic **bold** answer');
   node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
  });
  await expect(editor(textId).locator('strong')).toHaveCount(1);
  const chooser=page.waitForEvent('filechooser');
  await card(textId).getByRole('button',{name:'Attach files',exact:true}).click();
  await (await chooser).setFiles([{name:'Synthetic question original.png',mimeType:'image/png',buffer:questionJourneyPNG}]);
  await expect(card(textId).locator('.a-attachment')).toHaveCount(1);
  await expect(submit(textId)).toBeEnabled();
  await editor(textId).evaluate((node,base64)=>{
   const transfer=new DataTransfer();
   for(let i=0;i<2;i++)transfer.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],`Synthetic question paste ${i}.png`,{type:'image/png'}));
   node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
  },questionJourneyPNG.toString('base64'));
  await expect(card(textId).locator('.a-attachment')).toHaveCount(3);
  await expect(submit(textId)).toBeEnabled();
  assert.equal((await readProof()).ordinarySendCount,0);
  checks.push({name:'native chooser plus multiple pasted images admitted by real question handler',pass:true});

  // Reload proves actual attach acknowledgement and private staging, not a
  // locally fabricated list. Do not inspect the ordinary user's main draft.
  const attach=page.waitForResponse(response=>response.url().endsWith('/api/clients/attach')&&response.request().method()==='POST');
  await page.reload();const resumed=await (await attach).json();
  assert.ok(typeof resumed.resumedClientId==='string'&&resumed.resumedClientId);
  await expect(editor(textId).locator('strong')).toHaveCount(1);
  await expect(card(textId).locator('.a-attachment')).toHaveCount(3);
  await expect(submit(textId)).toBeEnabled();
  const original=card(textId).locator('.a-attachment').filter({has:page.getByRole('button',{name:'Preview Synthetic question original.png',exact:true})});
  await expect(original).toHaveCount(1);
  await original.locator('.a-attachment-preview-name').click();
  await expect(page.getByRole('dialog',{name:'Image preview',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'100%',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Close image preview',exact:true}).click();
  checks.push({name:'actual resumed client retains private Markdown and original image previews',pass:true});

  await submit(textId).click();
  await expect.poll(async()=>snapshotAnswer(await readProof(),textId)?.deliveryCount).toBe(1);
  const first=await readProof(),textAnswer=snapshotAnswer(first,textId);
  assert.equal(textAnswer.status,'answered');
  assert.equal(textAnswer.attachmentCount,3);
  assert.equal(textAnswer.markdownPreserved,true);
  assert.equal(textAnswer.nativeMessageMatches,true);
  assert.equal(textAnswer.attachmentIds.length,3);
  assert.equal(new Set(textAnswer.attachmentIds).size,3);
  assert.equal(textAnswer.attachmentSha256.length,3);
  assert.ok(textAnswer.attachmentIds.every(id=>/^[a-f0-9]{32}$/.test(id)));
  assert.ok(textAnswer.attachmentSha256.every(hash=>hash===digest(questionJourneyPNG)));
  assert.equal(first.draftUnchanged,true);
  assert.equal(first.ordinarySendCount,0);
  checks.push({name:'real answer/message/collector share three exact originals and Markdown once',pass:true});

  const alternative=card(mediaId).getByText('Write a different answer',{exact:true});
  if(await alternative.count())await alternative.click();
  await expect(editor(mediaId)).toBeVisible();
  const imageChooser=page.waitForEvent('filechooser');
  await card(mediaId).getByRole('button',{name:'Attach files',exact:true}).click();
  await (await imageChooser).setFiles([{name:'Synthetic image-only answer.png',mimeType:'image/png',buffer:questionJourneyPNG}]);
  await expect(card(mediaId).locator('.a-attachment')).toHaveCount(1);
  await expect(submit(mediaId)).toBeEnabled();
  await submit(mediaId).click();
  await expect.poll(async()=>snapshotAnswer(await readProof(),mediaId)?.deliveryCount).toBe(1);
  await Promise.all(responses);
  const final=await readProof(),mediaAnswer=snapshotAnswer(final,mediaId);
  assert.equal(mediaAnswer.attachmentCount,1);
  assert.equal(mediaAnswer.textLength,0);
  assert.equal(mediaAnswer.nativeMessageMatches,true);
  assert.deepEqual(mediaAnswer.attachmentSha256,[digest(questionJourneyPNG)]);
  assert.equal(final.draftUnchanged,true);
  assert.equal(final.ordinarySendCount,0);
  assert.deepEqual(sent.map(row=>[row.questionId,row.attachmentCount]),[[textId,3],[mediaId,1]]);
  assert.ok(sent.every(row=>typeof row.commandId==='string'&&row.commandId));
  checks.push({name:'attachment-only real answer and unrelated draft preserved; two exact submissions',pass:true});
  return {tier:'production App browser to real AppService HTTP; inert synthetic Runtime collector',checks,submitted:sent.map(({questionId,attachmentCount})=>({questionId,attachmentCount})),originalSha256:digest(questionJourneyPNG),
   limits:['No real provider/worker/model request','No physical OS clipboard/IME/AT proof','No installed release or live-user acceptance']};
 }finally{page.off('response',responseListener);}
}
// Real MarkdownComposer, synthetic chat switches. The page focuses a chosen
// chat's editor once through the composer's own `focusChosen`; this checks where
// the caret is then. Not an installed-host or full-page check.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
let vite,browser;
try{
 vite=await createServer({configFile:false,root,server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
  plugins:[{name:'composer-chosen-focus',configureServer(server){server.middlewares.use((req,res,next)=>{
   if(req.url!=='/composer-chosen-focus')return next();
   res.setHeader('Content-Type','text/html');
   res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main id="amp-one"><div id="fixture"></div></main><script type="module" src="/tests/fixtures/composer-chosen-focus.jsx"></script>');
  })}}]});
 await vite.listen();
 browser=await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  ...(process.env.CHROMIUM_SINGLE_PROCESS==='1'?{args:['--single-process','--no-zygote','--no-sandbox']}:{})});
 const page=await browser.newPage({viewport:{width:900,height:700}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(vite.resolvedUrls.local[0]+'composer-chosen-focus');
 await page.waitForFunction(()=>window.chosenFixture);
 const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 const fixture=(name,...args)=>page.evaluate(([name,args])=>window.chosenFixture[name](...args),[name,args]);
 const snapshot=()=>fixture('snapshot'),draft=async()=>(await snapshot()).draft;
 const typed=async(key,expected,label)=>{await page.keyboard.type(key);await expect.poll(draft,label).toBe(expected)};
 let chats=0;
 // A newly chosen chat with a saved draft: new editor, the draft a render later.
 const choose=async(text,document)=>{await fixture('open','chat-'+(++chats),text,document);await expect(editor).toHaveText(text.replace(/[*`]/g,''));return text};

 // The reason for the change: typing after choosing a chat continues its draft.
 let text=await choose('Saved draft');
 await fixture('focusChosen');await expect(editor).toBeFocused();
 await typed('X',text+'X','Typing after the navigation focus continues the saved draft');

 // The editor before was empty, and before that it held another chat's draft.
 await fixture('open','chat-'+(++chats),'');text=await choose('After an empty editor');
 await fixture('focusChosen');await typed('X',text+'X','A draft loaded into a new, empty editor continues at its end');
 text=await choose('After another draft');
 await fixture('focusChosen');await typed('X',text+'X','A draft that replaces the one before continues at its end');

 // A key right after the focus, and one a moment later, is the person's.
 for(const pause of [0,100]){
  text=await choose('Early keys '+pause);
  await fixture('focusChosen');
  if(pause)await page.waitForTimeout(pause); // The tested condition, not a wait for the page.
  await page.keyboard.press('ArrowLeft');await typed('X',text.slice(0,-1)+'X'+text.slice(-1),'ArrowLeft '+pause+' ms after the focus is kept');
  await page.keyboard.press('End');await typed('Y',text.slice(0,-1)+'X'+text.slice(-1)+'Y','End after it is kept');
  await page.keyboard.press('ControlOrMeta+Home');await typed('Z','Z'+text.slice(0,-1)+'X'+text.slice(-1)+'Y','The start of the draft is reachable with the modifier');
 }
 // Not covered, on purpose: a plain Home on a one-line draft within 200 ms of
 // a focus. prosemirror-view takes a collapse to the document's start that
 // soon after a focus for the browser's reset and restores its own selection
 // once (DOMObserver.flush). It does that for every focus made by code when
 // the caret is not at the start, with or without `focusChosen`. After that
 // window Home is the person's like any other key.
 text=await choose('Home after the window');
 await fixture('focusChosen');
 await page.waitForTimeout(250); // Past the library's 200 ms; the tested condition.
 await page.keyboard.press('Home');await typed('X','X'+text,'Home is kept once the library no longer takes it for a reset');
 await page.keyboard.press('End');await typed('Y','X'+text+'Y','End after it is kept');

 // A click places the caret, as the editor's first focus and afterwards.
 text=await choose('Click places the caret here');
 const box=await editor.boundingBox();await page.mouse.click(box.x+60,box.y+box.height/2);
 const at=await page.evaluate(()=>getSelection().anchorOffset);
 assert.ok(at>0&&at<text.length,'The click is inside the text');
 await typed('X',text.slice(0,at)+'X'+text.slice(at),'The click decides where typing goes');
 await fixture('focusChosen');
 await typed('Y',text.slice(0,at)+'XY'+text.slice(at),'An editor that has had a caret keeps it');

 // A range the person selected is kept and replaced by what they type.
 text=await choose('Range stays selected');
 await fixture('focusPlain');for(let i=0;i<5;i++)await page.keyboard.press('Shift+ArrowRight');
 await expect.poll(async()=>(await snapshot()).selected).toBe('Range');
 await fixture('focusChosen');assert.equal((await snapshot()).selected,'Range');
 await typed('Z','Z stays selected','The range is what typing replaces');

 // The editor's own save coming back changes nothing. A later value from
 // outside is a new state, and nothing here moves its caret.
 text=await choose('Echo');
 await fixture('focusChosen');await typed('X','EchoX','');
 await fixture('load','EchoX');await typed('Y','EchoXY','The echo of its own save keeps the caret');
 await fixture('load','From outside');await expect(editor).toHaveText('From outside');
 await fixture('focusChosen');await typed('Q','QFrom outside','A later outside value is not continued at its end');

 // Choosing the chat that is already open keeps the caret the person left.
 text=await choose('Same chat again');
 await fixture('focusChosen');for(let i=0;i<4;i++)await page.keyboard.press('ArrowLeft');
 // The editor's state has the caret the person moved, four characters before the end.
 await expect.poll(async()=>(await snapshot()).caret).toBe(text.length-3);
 await fixture('blur');await expect(editor).not.toBeFocused();
 await fixture('focusChosen');await expect(editor).toBeFocused();
 await typed('X',text.slice(0,-4)+'X'+text.slice(-4),'The caret is where the person left it');

 // A focus that is not the navigation's leaves a new editor's caret at the start.
 text=await choose('Plain focus');
 await fixture('focusPlain');await typed('X','X'+text,'Only the navigation continues a draft at its end');

 // Empty, formatted and quoted drafts stay what they are: text, document,
 // undo, and nothing is sent.
 await fixture('open','chat-'+(++chats),'');
 await fixture('focusChosen');await expect(editor).toBeFocused();await typed('Hello','Hello','An empty draft takes typing');
 text=await choose('**Bold** and plain');
 let before=await snapshot();
 await fixture('focusChosen');let after=await snapshot();
 assert.equal(after.draft,before.draft);assert.deepEqual(after.document,before.document);assert.equal(after.changes,before.changes,'Placing the caret is not an edit');
 await typed('X',text+'X','A formatted draft continues at its end');
 await page.keyboard.press('ControlOrMeta+z');await expect.poll(draft,'Undo removes what was typed and nothing else').toBe(text);
 text=await choose('Commentary');
 await fixture('focusPlain');
 await fixture('quote',{id:'q',sessionId:'synthetic',messageId:'q',speaker:'Amplifier',origin:'assistant',role:'assistant',kind:'passage',sourceDigest:'a'.repeat(64),spans:[{start:1,end:6}],excerpt:'Quoted',truncated:false});
 before=await snapshot();assert.equal(before.document.segments.filter(part=>part.type==='quote').length,1);
 await fixture('focusChosen');after=await snapshot();
 assert.deepEqual(after.document,before.document,'A quote and the caret after it are left alone');
 assert.equal((await snapshot()).sends,0,'Nothing is sent');
 assert.deepEqual(errors,[]);
 console.log('Chosen chat composer focus passed: a saved draft continues at its end after the navigation focus; early arrow keys and End, Home after the library window, a click, a range, an own-save echo, a later outside value, the same chat and a plain focus keep their caret; empty, formatted and quoted drafts are unchanged.');
}finally{await browser?.close();await vite?.close()}

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/browser-entry.js',import.meta.url),'utf8');
function fixture({hash='',hostname='localhost',protocol='https:',throws=false}={}){
 const calls=[],status={textContent:'Open Amplifier from this installation’s Start menu entry.'};
 const form={action:'https://localhost/api/browser-entry/redeem',elements:{ticket:{value:''}},submit(){calls.push('submit');if(throws)throw Error('navigation failed')}};
 const context={window:{location:{hash,hostname,protocol,pathname:'/login',search:'',href:'https://localhost/login',origin:'https://localhost'},history:{replaceState(...args){calls.push(['replace',...args])}}},document:{getElementById:id=>id==='browser-entry'?form:status},URL,URLSearchParams};
 vm.runInNewContext(source,context);
 return {calls,status,form};
}
for(const hash of ['', '#ticket=bad','#ticket='+'a'.repeat(43)+'&other=value'])test('invalid/absent ticket preserves the server-selected next step '+hash.slice(0,18),()=>{
 const f=fixture({hash});assert.equal(f.calls[0][0],'replace');assert.equal(f.calls.length,1);assert.equal(f.form.elements.ticket.value,'');
 assert.equal(f.status.textContent,'Open Amplifier from this installation’s Start menu entry.');
});
test('valid local HTTPS ticket submits once only after fragment removal',()=>{
 const f=fixture({hash:'#ticket='+'a'.repeat(43)});assert.equal(f.calls[0][0],'replace');assert.equal(f.calls.filter(c=>c==='submit').length,1);assert.equal(f.form.elements.ticket.value,'a'.repeat(43));
});
test('failed navigation clears transient ticket and keeps host-specific guidance',()=>{
 const f=fixture({hash:'#ticket='+'a'.repeat(43),throws:true});assert.equal(f.form.elements.ticket.value,'');assert.equal(f.status.textContent,'Open Amplifier from this installation’s Start menu entry.');assert.equal(f.calls.filter(c=>c==='submit').length,1);
});
for(const options of [{hostname:'remote.invalid'},{protocol:'http:'}])test('unsupported origin never submits '+JSON.stringify(options),()=>{
 const f=fixture({hash:'#ticket='+'a'.repeat(43),...options});assert.equal(f.calls.length,1);assert.equal(f.form.elements.ticket.value,'');
});
test('Windows page preserves local entry guidance and describes current remote password sign-in',()=>{
 const page=readFileSync(new URL('../public/windows-login.html',import.meta.url),'utf8');
 assert.ok(page.includes('<p id="entry-status" role="status">__REOPEN__</p>'));
 assert.ok(page.includes('Amplifier username and password'));assert.ok(page.includes('not your Windows password or Hello PIN'));
 assert.ok(page.includes('Do not continue past a certificate warning'));
 assert.ok(!page.includes('browsers code'));assert.ok(!page.includes('one-use sign-in code'));
 assert.ok(!page.includes('Remote browser pairing is not available'));
});
test('PAM login has persistent help and associated error without changing submission',()=>{
 const page=readFileSync(new URL('../public/login.html',import.meta.url),'utf8');
 assert.ok(page.includes('id="sign-in-error"'));assert.ok(page.includes('id="sign-in-help"'));
 assert.equal((page.match(/aria-describedby="sign-in-help sign-in-error"/g)||[]).length,2);
 assert.ok(page.includes('method="post" action="/login?next=__NEXT__"'));
 assert.ok(page.includes('autocomplete="current-password"'));assert.ok(page.includes('name="csrf" value="__CSRF__"'));
});

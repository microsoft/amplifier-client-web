import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {Script} from 'node:vm';
const root=fileURLToPath(new URL('../../dist/',import.meta.url));
test('native Settings is a classic bundle with relative local resources',()=>{
 const html=readFileSync(join(root,'native-settings.html'),'utf8');
 const resources=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match=>match[1]);
 assert.ok(resources.some(path=>path.endsWith('.js')));assert.ok(resources.some(path=>path.endsWith('.css')));
 for(const path of resources){assert.match(path,/^\.\/assets\//);assert.ok(existsSync(join(root,path)),path);if(path.endsWith('.js'))assert.doesNotThrow(()=>new Script(readFileSync(join(root,path),'utf8')))}
 assert.doesNotMatch(html,/type="module"|modulepreload/);
 assert.doesNotMatch(html,/https?:|\/api\//);
});
test('packaged page loads its real stylesheet without JavaScript boot',()=>{
 const html=readFileSync(join(root,'index.html'),'utf8');
 const link=html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/);
 assert.ok(link,'stylesheet link is present in HTML');assert.ok(!link[0].includes('media="not all"'));
 const css=readFileSync(join(root,link[1]),'utf8');assert.ok(css.includes('#amp-one'));assert.ok(css.includes('.a-layout'));assert.ok(css.includes('--a-background-art'));assert.ok(!css.includes('@scope'));
 for(const [,path] of html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g))assert.ok(existsSync(join(root,path)),`bundled ${path} exists`);
});
test('packaged Reference CSS matches the shared appearance foundation',()=>{
 const css=readFileSync(join(root,'reference.amplifier.css'),'utf8');
 assert.equal(css,readFileSync(new URL('../../src/reference.css',import.meta.url),'utf8'));
 assert.ok(css.includes('--a-font-heading'));assert.ok(css.includes('--a-background-art'));
 assert.ok(css.includes('.a-dialog'));assert.ok(css.includes('.a-layout'));
 for(const selector of ['.a-message-delivery','.a-delivery-confirm','.a-delivery-content'])assert.ok(css.includes(selector),`packaged delivery recovery retains ${selector}`);
 assert.ok(!/@import\b/.test(css));
});
test('packaged application CSS includes bounded navigation title motion and reduced-motion override',()=>{
 const html=readFileSync(join(root,'index.html'),'utf8');
 const paths=[...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)].map(match=>match[1]);
 const css=paths.map(path=>readFileSync(join(root,path),'utf8')).join('\n');
 assert.match(css,/@keyframes\s+a-chat-title-pan\b/);
 assert.match(css,/\[data-overflow=(?:"true"|true)\]/);
 assert.match(css,/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^{}]*\[data-scroll-title\][^{}]*\{[^{}]*animation\s*:\s*none\b/);
 assert.ok(css.includes('--title-overflow')&&css.includes('--title-duration'));
});
test('isolated MCP proxy is shipped as its original self-contained static entry and relay',()=>{
 for(const path of ['sandbox.html','assets/sandbox-proxy.js']){
  assert.equal(readFileSync(join(root,path),'utf8'),readFileSync(new URL('../../public/'+path,import.meta.url),'utf8'));
 }
 const html=readFileSync(join(root,'sandbox.html'),'utf8'),js=readFileSync(join(root,'assets/sandbox-proxy.js'),'utf8');
 assert.match(html,/src="\/assets\/sandbox-proxy\.js"/);
 assert.doesNotMatch(js,/\bimport\s*(?:\(|\{)|\bfetch\s*\(|document\.cookie|localStorage|sessionStorage/);
 assert.match(js,/ui\/notifications\/sandbox-proxy-ready/);
 assert.match(js,/ui\/notifications\/sandbox-resource-ready/);
});

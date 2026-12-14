// Source-contract guard only; mounted behavior belongs to the browser fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/markdown-composer.jsx',import.meta.url),'utf8');
test('generic composer label defaults to Message Amplifier and updates both public names without remounting',()=>{
 assert.match(source,/ariaLabel='Message Amplifier'/);
 const mount=source.slice(source.indexOf('const view=new EditorView'),source.indexOf('dispatchTransaction'));
 assert.match(mount,/'aria-label':ariaLabel/);assert.match(mount,/'data-view-label':ariaLabel/);
 const update=source.slice(source.indexOf('view.setProps({editable:()=>!disabled'),source.indexOf('const dismiss='));
 assert.match(update,/'aria-label':ariaLabel/);assert.match(update,/'data-view-label':ariaLabel/);
 assert.match(update,/\[disabled,readOnly,returnHelpId,ariaLabel\]/);
 assert.match(mount,/writingsuggestions:'false'/);
 assert.match(mount,/'data-private':'true'/);assert.match(mount,/'data-action':'view.update'/);
 assert.doesNotMatch(update,/new EditorView/);
});
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {plannedCells,headerRepairCells,HEADER_NAMES} from './menu-history-appearance-v27-plan.mjs';
const ids=['reference','builtin:default','builtin:aurora','builtin:atelier','builtin:graphite','builtin:digital-rain','builtin:lightline','builtin:ready'];
const looks=ids.map(id=>({id}));
test('MH31 plan preserves the exact64 v27 identities without relabeling prior result',()=>{
 const rows=plannedCells(looks);assert.equal(rows.length,64);assert.equal(new Set(rows.map(r=>r.id)).size,64);
 assert.equal(rows.filter(r=>r.surface==='DestinationHistory').length,32);assert.ok(rows.every(r=>r.status==='NOT_RUN'&&r.subchecks.length===2));
});
test('MH31 repair plan covers16affected narrowHeader+2desktop+6existingboundary cells',()=>{
 const rows=headerRepairCells(looks);assert.equal(rows.length,24);assert.equal(new Set(rows.map(r=>r.id)).size,24);
 assert.ok(rows.every(r=>r.surface==='HeaderChat'&&r.subchecks.length===2&&r.status==='NOT_RUN'));
 assert.equal(rows.filter(r=>r.width===320).length,16);assert.equal(rows.filter(r=>r.width===1440&&r.appearanceId==='builtin:digital-rain').length,2);
 for(const width of [759,760,761])assert.equal(rows.filter(r=>r.width===width&&r.scheme==='light').length,2);
 for(const scheme of ['light','dark'])assert.ok(rows.some(r=>r.id===`MH27::builtin:digital-rain::${scheme}::320::HeaderChat`));
 assert.equal(HEADER_NAMES.length,9);assert.equal(HEADER_NAMES.at(-1),'Delete');
});
test('MH31 Header uses measured existing headerbottom, confines only mobile popup and preserves desktop/footer/history rules',async()=>{
 const css=await readFile(new URL('../src/work-shell.css',import.meta.url),'utf8');
 const block=css.split('@media(max-width:760px){')[1]?.split('}')[0];assert.ok(block,'Existing mobile layer is present');
 const rule='#amp-one.a-approachable-shell .a-work-header .a-work-menu-items{position:fixed;left:8px;right:8px;top:calc(var(--a-navigation-top,104px) + 8px);min-width:0;max-width:none}';
 assert.equal(css.split(rule).length-1,1);assert.ok(css.indexOf(rule)>css.indexOf('@media(max-width:760px){'));
 assert.ok(css.includes('.a-work-menu-items{position:absolute;right:0;top:calc(100% + 8px)'));
 assert.ok(css.includes('.a-work-footer .a-work-menu-items{top:auto;bottom:calc(100% + 8px)}'));
 assert.ok(css.includes('.a-destination-menu{position:fixed;left:8px;right:8px;top:var(--a-navigation-top,104px);width:auto;max-width:none;box-sizing:border-box}'));
 assert.ok(!rule.includes('font')&&!rule.includes('display:none')&&!rule.includes('a-work-footer')&&!rule.includes('a-destination-menu'));
});

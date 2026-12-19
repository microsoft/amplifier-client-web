// Fixed benign sources, shared verbatim by baseline and candidate browser runs.
// Never import conversation data or reproduce a user's private table contents.
const prose='Check that the two independent instances complete their bounded synthetic task and retain readable evidence. Ordinary explanatory prose should wrap at word boundaries while the step label remains easy to scan. ';
const columns=count=>[
 '|'+Array.from({length:count},(_,i)=>`Column ${i+1}`).join('|')+'|',
 '|'+Array(count).fill('---').join('|')+'|',
 '|'+Array.from({length:count},(_,i)=>`value${i+1}`).join('|')+'|',
].join('\n');
export const tableSources={
 prose:`| Step | Evidence |\n|---|---|\n| 1. Two-instance proof | ${prose.repeat(6)} |\n| 2. Review result | ${prose.repeat(2)} |\n`,
 short:'| Key | State |\n|---|---|\n| A | Ready |\n',
 token:`| Key | Value |\n|---|---|\n| Label | ${'a'.repeat(300)} |\n`,
 code:`| Key | Value |\n|---|---|\n| Label | \`${'b'.repeat(300)}\` |\n`,
 url:`| Key | Value |\n|---|---|\n| Label | https://example.test/${'c'.repeat(300)} |\n`,
 word:'| Key | Value |\n|---|---|\n| Label | Uninterrupted |\n',
 cjk:'| 段階 | 説明 |\n|---|---|\n| 確認 | 日本語の文章を自然な位置で折り返し、内容を省略せずに読みやすく表示します。 |\n',
 rtl:`| مرحلة | شرح |\n|---|---|\n| التحقق | ${'هذه جملة توضيحية لاختبار التفاف الكلمات داخل الجدول. '.repeat(8)} |\n`,
 ten:columns(10),
 twenty:columns(20),
 aligned:'| Left | Center | Right |\r\n| :--- | :---: | ---: |\r\n| a\\|b | **α😀** | `code` |\r\n',
 empty:'| | |\n|---|---|\n| Value | Content |\n',
 bullets:'| Aspect | Live path | Idle path |\n|---|---|---|\n| Triggers | • **Initial:** After Turn 1<br>• **Refresh:** Every 5 turns<br>• **Manual:** Regenerate | <ul><li>**Scan:** Every 15s</li><li>**Batch:** Up to 2 chats</li></ul> |\n| Scope | Uses `model_role` (~50ms to ~200ms) with `Map<K, V>` | Calls `default_provider()` for `Vec<T>` |\n',
 tallWide:[
  '| Item |'+Array.from({length:16},(_,i)=>` Metric ${i+1} `).join('|')+'|',
  '|---|'+Array(16).fill('---').join('|')+'|',
  ...Array.from({length:24},(_,r)=>`| Row ${r+1} |`+Array.from({length:16},(_,c)=>` value_${r+1}_${c+1} `).join('|')+'|'),
 ].join('\n'),
 wideFirstCol:[
  '| Long First Column Description That Exceeds Two Hundred Forty Pixels | Col 2 | Col 3 | Col 4 | Col 5 | Col 6 | Col 7 | Col 8 |',
  '|---|---|---|---|---|---|---|---|',
  '| This_is_an_unbroken_identifier_string_forcing_a_wide_first_column_over_300px | alpha | beta | gamma | delta | epsilon | zeta | eta |',
  '| Another_unbroken_identifier_string_forcing_a_wide_first_column_over_300px | one | two | three | four | five | six | seven |',
 ].join('\n'),
 tallFit:[
  '| Component | Current State | Verification | Action |',
  '|---|---|---|---|',
  ...Array.from({length:18},(_,r)=>`| Item ${r+1} | Ready for check ${r+1} | Verified on row ${r+1} | [Inspect ${r+1}](#item-${r+1}) |`),
 ].join('\n'),
 singleCol:[
  '| Only Column |',
  '|---|',
  ...Array.from({length:12},(_,r)=>`| Single column item ${r+1} |`),
 ].join('\n'),
 wideWithLinks:[
  '| Tool | [Col 2 Ref](#h2) |'+Array.from({length:11},(_,i)=>` Col ${i+3} `).join('|')+'|',
  '|---|---|'+Array(11).fill('---').join('|')+'|',
  ...Array.from({length:6},(_,r)=>`| Row ${r+1} |`+Array.from({length:12},(_,c)=>c===0?` [Link_${r+1}](#r${r+1}) `:` val_${r+1}_${c+2} `).join('|')+'|'),
 ].join('\n'),
};
export const readingSource='# Heading one\n\n## Heading two\n\n### Heading three\n\n#### Heading four\n\n##### Heading five\n\n###### Heading six\n\nA [safe link](https://example.test), **strong**, *emphasis* and `inline code`.\n\n- First\n  - Nested\n- [x] Finished\n- [ ] Not yet\n\n> A short quoted paragraph.\n\n---\n\n```text\n'+ 'unbroken_code_'.repeat(40)+'\n```\n';
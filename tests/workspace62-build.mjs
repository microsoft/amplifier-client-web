import {build} from 'vite';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),outDir=process.env.WORKSPACE62_STATIC;
assert.ok(outDir?.startsWith('/tmp/workspace62-'),'Use an owned local build destination');
await build({configFile:false,root,build:{outDir,emptyOutDir:false,rollupOptions:{input:root+'tests/fixtures/workspace62.html'}}});
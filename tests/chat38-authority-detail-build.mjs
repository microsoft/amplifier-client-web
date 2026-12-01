// Package F's private finite fixture build, not a distributable client artifact.
// Run to terminal completion BEFORE browser startup: no live compiler overlap.
import {build} from 'vite';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
await build({configFile:false,root,cacheDir:'.f-private-build-cache',publicDir:false,
 define:{__AMPLIFIER_BUILD__:JSON.stringify({revision:'synthetic-F-check',dirty:false})},
 build:{outDir:process.env.F_STATIC_DIR||'.f-finite-dist',emptyOutDir:false,minify:false,reportCompressedSize:false,
  rollupOptions:{input:{app:root+'index.html',authority:root+'tests/fixtures/chat38-authority-detail.html'}}}});
console.log('F finite build complete; compiler process exits before browser runner.');

import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=resolve(root,'node_modules','three','build','three.module.js');
const destination=resolve(root,'public','vendor','three.module.js');
mkdirSync(dirname(destination),{recursive:true});
copyFileSync(source,destination);
console.log('Bundled Three.js 0.180.0 locally under public/vendor.');

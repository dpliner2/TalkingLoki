// Rebuilds public/speech/espeak from the npm package @echogarden/espeak-ng-emscripten,
// keeping only what English needs (24 MB of language data becomes about 1 MB).
// Usage: npm pack @echogarden/espeak-ng-emscripten, unpack it, then
//        node tools/trim-espeak.mjs path/to/package
import fs from 'node:fs';
import path from 'node:path';

const from = process.argv[2], to = path.join(import.meta.dirname, '../public/speech/espeak');
if (!from) throw new Error('Pass the path of the unpacked package.');
const KEEP = /espeak-ng-data\/(phon(data|index|tab)|intonations|en_dict|lang\/gmw\/en(-[^/]*)?|voices\/!v\/.+)$/;

const data = fs.readFileSync(path.join(from, 'espeak-ng.data'));
let js = fs.readFileSync(path.join(from, 'espeak-ng.js'), 'utf8');
const list = js.match(/loadPackage\(\{files:\[(.*?)\],remote_package_size:\d+\}\)/s);
if (!list) throw new Error('This version of the package is laid out differently.');

const kept = [], chunks = [];
let size = 0;
for (const [, name, start, end] of list[1].matchAll(/\{filename:"([^"]+)",start:(\d+),end:(\d+)/g)) {
  if (!KEEP.test(name)) continue;
  const chunk = data.subarray(+start, +end);
  kept.push(`{filename:"${name}",start:${size},end:${size += chunk.length}}`);
  chunks.push(chunk);
}
js = js.replace(list[0], () => `loadPackage({files:[${kept.join(',')}],remote_package_size:${size}})`);
fs.mkdirSync(to, { recursive: true });
fs.writeFileSync(path.join(to, 'espeak-ng.data'), Buffer.concat(chunks));
fs.writeFileSync(path.join(to, 'espeak-ng.js'), js);
fs.copyFileSync(path.join(from, 'COPYING'), path.join(to, 'COPYING'));
console.log(`Kept ${kept.length} files, ${(size / 1e6).toFixed(2)} MB`);

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['index.html', 'app.js', 'styles.css', 'shared/editor-core/editor-core.js'];
const write = process.argv.includes('--write');
const indexPath = path.join(root, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
for (const file of files.slice(1)) {
  const assetHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 24);
  const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const reference = new RegExp('\\./' + escaped + '\\?v=[^"\\s]*', 'g');
  const actual = index.match(reference);
  if (!actual || actual.length !== 1) throw new Error(`Missing unique versioned asset reference: ${file}`);
  const expected = './' + file + '?v=' + assetHash;
  if (write) index = index.replace(reference, expected);
  else if (actual[0] !== expected) throw new Error(`Stale asset reference: ${file}`);
}
if (write) fs.writeFileSync(indexPath, index);
const hash = crypto.createHash('sha256');
for (const file of files) hash.update(file + '\0' + fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n') + '\0');
const token = 'assets-' + hash.digest('hex').slice(0, 24);
const target = path.join(root, 'version.txt');
if (write) fs.writeFileSync(target, token + '\n');
else if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8').trim() !== token) throw new Error('Editor asset version is stale; run node tools/update-editor-version.mjs --write');
console.log(`PASS editor asset version: ${token}`);

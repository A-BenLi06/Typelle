import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'shared/editor-core');
const targetFlag = process.argv.indexOf('--target');
const target = targetFlag >= 0 ? path.resolve(process.argv[targetFlag + 1] || '') : null;
const write = process.argv.includes('--write');
const moduleFiles = fs.readdirSync(directory).filter(name => name.endsWith('.js')).sort();
if (!moduleFiles.length) throw new Error('No shared editor modules');
const packageFiles = fs.readdirSync(directory).filter(name => fs.statSync(path.join(directory, name)).isFile() && name !== 'manifest.json').sort();
const manifest = {
  schemaVersion: 1,
  files: Object.fromEntries(packageFiles.map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(directory, name))).digest('hex')]))
};
const manifestPath = path.join(directory, 'manifest.json');
if (write) fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
else if (!fs.existsSync(manifestPath) || JSON.stringify(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))) !== JSON.stringify(manifest)) throw new Error('Shared editor manifest is stale; regenerate with --write');
if (target) {
  if (!fs.existsSync(path.join(target, 'app.js'))) throw new Error('Target must be an existing editor worktree');
  const destination = path.join(target, 'shared/editor-core');
  if (write) {
    fs.mkdirSync(destination, { recursive: true });
    for (const name of [...packageFiles, 'manifest.json']) fs.copyFileSync(path.join(directory, name), path.join(destination, name));
  }
  for (const name of [...packageFiles, 'manifest.json']) {
    if (!fs.existsSync(path.join(destination, name)) || !fs.readFileSync(path.join(directory, name)).equals(fs.readFileSync(path.join(destination, name)))) throw new Error(`Shared editor mismatch: ${name}`);
  }
}
console.log('PASS shared editor hashes' + (target ? `: ${target}` : ''));

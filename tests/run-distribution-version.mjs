import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import childProcess from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { toPackageVersion } from '../tools/release-metadata.mjs';
import { getPackageFolder, getDistributionZipName, renderInstallScript, renderReleaseNotes } from './run-validation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const product = JSON.parse(fs.readFileSync(path.join(root, 'product.json'), 'utf8'));
const packageVersion = toPackageVersion(product.version);
const patchEleven = { ...product, version: '0.2.11' };
assert.equal(getPackageFolder('Debug', patchEleven), product.packageIdentity + '_0.2.11.0_Debug_Test');
assert.equal(getPackageFolder('Release', patchEleven), product.packageIdentity + '_0.2.11.0_Test');
assert.equal(getDistributionZipName('Release', patchEleven), product.distributionName + '-0.2.11-' + product.channel + '-uwp-release');
assert.equal(getDistributionZipName('Debug', patchEleven).includes('0.2.11.0'), false, 'Public distribution name retains three components');
const notes = renderReleaseNotes('Release', [], ['x64']);
assert.ok(notes.split('\n').includes('Version: ' + product.version));
assert.ok(notes.split('\n').includes('UWP package version: ' + packageVersion));

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zenmd-distribution-version-'));
try {
  fs.mkdirSync(path.join(fixtureRoot, 'Dependencies/x64'), { recursive: true });
  const fixtures = [product.packageIdentity + '_' + packageVersion + '_x64.appxbundle', product.packageIdentity + '_' + packageVersion + '_x64.cer', 'Dependencies/x64/Fixture.appx'];
  for (const name of fixtures) fs.writeFileSync(path.join(fixtureRoot, name), 'Synthetic fixture for VerifyOnly; never installed.');
  const files = fixtures.map((name) => {
    const bytes = fs.readFileSync(path.join(fixtureRoot, name));
    return { path: name, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase() };
  });
  const manifest = { product: product.name, version: product.version, packageVersion, files };
  const writeManifest = (value) => fs.writeFileSync(path.join(fixtureRoot, 'manifest.json'), JSON.stringify(value));
  writeManifest(manifest);
  fs.writeFileSync(path.join(fixtureRoot, 'Install.ps1'), renderInstallScript('Release', ['x64']));
  const run = () => childProcess.spawnSync('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(fixtureRoot, 'Install.ps1'), '-Platform', 'x64', '-VerifyOnly'], { encoding: 'utf8', windowsHide: true });
  const verified = run();
  assert.equal(verified.status, 0, (verified.stdout || '') + (verified.stderr || ''));
  assert.ok(verified.stdout.includes(product.name + ' ' + product.version + ' (x64, UWP package ' + packageVersion + ') without installing'), 'Installer displays public version and explicitly labeled package version');
  for (const invalid of [{ ...manifest, version: packageVersion }, { ...manifest, packageVersion: product.version }]) {
    writeManifest(invalid);
    const rejected = run();
    assert.notEqual(rejected.status, 0, 'Installer rejects product/package version confusion');
    assert.match((rejected.stdout || '') + (rejected.stderr || ''), /version mismatch/);
  }
  writeManifest(manifest);
  fs.renameSync(path.join(fixtureRoot, fixtures[0]), path.join(fixtureRoot, product.packageIdentity + '_' + product.version + '_x64.appxbundle'));
  const wrongFilename = run();
  assert.notEqual(wrongFilename.status, 0, 'Native package lookup requires four-component filenames');
  assert.match((wrongFilename.stdout || '') + (wrongFilename.stderr || ''), /Missing app bundle/);
} finally {
  const resolvedFixture = path.resolve(fixtureRoot);
  assert.equal(path.dirname(resolvedFixture), path.resolve(os.tmpdir()));
  assert.ok(path.basename(resolvedFixture).startsWith('zenmd-distribution-version-'));
  fs.rmSync(resolvedFixture, { recursive: true, force: true });
}
console.log('PASS distribution versions: public patch eleven, four-component package paths, installer display, hash verification, and version mismatch rejection.');

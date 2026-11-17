import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import childProcess from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const generatedFiles = new Set(['release-metadata.js', 'release-metadata.json', 'version.txt']);
const nativeManifest = 'uwp/MarkdownStudio.Uwp/Package.appxmanifest';
const assemblyInfo = 'uwp/MarkdownStudio.Uwp/Properties/AssemblyInfo.cs';
const text = (file, base = root) => fs.readFileSync(path.join(base, file), 'utf8').replace(/\r\n/g, '\n');
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const normalizeIndex = (value) => value.replace(/(\.(?:js|css)\?v=)[^"\s]*/g, '$1GENERATED');

export function readProduct(base = root) {
  const product = JSON.parse(text('product.json', base));
  if (!product.name || !product.packageIdentity || !product.packagePublisher || !product.distributionName) throw new Error('Product identity fields are required.');
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(product.version) || product.version.split('.').some((part) => Number(part) > 65535)) throw new Error('Product version must have four unsigned 16-bit components.');
  if (!['experimental', 'preview', 'stable'].includes(product.channel)) throw new Error('Unknown product release channel.');
  if (product.supportUrl && !/^https:\/\//.test(product.supportUrl)) throw new Error('Support URL must use HTTPS.');
  return product;
}

function walk(directory, base = root) {
  return fs.readdirSync(path.join(base, directory), { withFileTypes: true }).flatMap((entry) => {
    const relative = directory + '/' + entry.name;
    return entry.isDirectory() ? walk(relative, base) : entry.isFile() ? [relative] : [];
  });
}

export function collectResourceHashes(base = root) {
  const files = ['product.json', 'index.html', 'app.js', 'styles.css', nativeManifest, assemblyInfo,
    'uwp/MarkdownStudio.Uwp/MainPage.xaml', 'uwp/MarkdownStudio.Uwp/MainPage.xaml.cs',
    'uwp/MarkdownStudio.Uwp/App.xaml.cs', ...walk('shared/editor-core', base), ...walk('vendor', base),
    ...walk('uwp/MarkdownStudio.Uwp/Assets', base)];
  if (fs.existsSync(path.join(base, 'THIRD_PARTY_NOTICES.md'))) files.push('THIRD_PARTY_NOTICES.md');
  // Include product-owned scripts without coupling the reusable editor package to them.
  for (const reference of text('index.html', base).matchAll(/(?:src|href)="\.\/([^"?]+\.(?:js|css))(?:\?[^\"]*)?"/g)) {
    if (!generatedFiles.has(reference[1]) && !files.includes(reference[1])) files.push(reference[1]);
  }
  if (fs.existsSync(path.join(base, 'document-core'))) files.push(...walk('document-core', base));
  const resources = {};
  for (const file of files.sort()) {
    // Source identities normalize UTF-8 text line endings across git autocrlf
    // checkouts. Package verification separately compares the actual file bytes.
    const value = file === 'index.html' ? normalizeIndex(text(file, base))
      : /\.(?:png|jpe?g|gif|webp|ico|woff2?|ttf|otf)$/i.test(file) ? fs.readFileSync(path.join(base, file)) : text(file, base);
    resources[file] = hash(value);
  }
  return resources;
}

function git(args, base = root) {
  const result = childProcess.spawnSync('git', args, { cwd: base, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error('Cannot determine release source identity.');
  return result.stdout.trimEnd();
}

export function sourceIdentity(base = root) {
  const revision = git(['rev-parse', 'HEAD'], base);
  const changed = git(['status', '--porcelain', '--untracked-files=normal'], base).split(/\r?\n/).filter(Boolean);
  const sourceDirty = changed.some((line) => {
    const file = line.slice(3).replace(/\\/g, '/');
    if (generatedFiles.has(file)) return false;
    if (file === 'index.html') {
      const before = childProcess.spawnSync('git', ['show', 'HEAD:index.html'], { cwd: base, encoding: 'utf8', windowsHide: true });
      return before.status !== 0 || normalizeIndex(before.stdout.replace(/\r\n/g, '\n')) !== normalizeIndex(text(file, base));
    }
    return true;
  });
  return { sourceRevision: revision, sourceDirty };
}

export function buildMetadata(product, resources, source, builtAt) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(builtAt) || !Number.isFinite(Date.parse(builtAt))) throw new Error('Build time must be an ISO UTC timestamp.');
  return { schemaVersion: 1, productName: product.name, version: product.version, packageVersion: product.version,
    channel: product.channel, packageIdentity: product.packageIdentity, packagePublisher: product.packagePublisher,
    supportedWindows: product.supportedWindows, supportUrl: product.supportUrl || '',
    ...source, builtAt, resourceDigest: hash(JSON.stringify(resources)), resources };
}

export function verifyMetadata(metadata, product, resources) {
  const expected = buildMetadata(product, resources, { sourceRevision: metadata.sourceRevision, sourceDirty: metadata.sourceDirty }, metadata.builtAt);
  if (!/^[0-9a-f]{40,64}$/.test(metadata.sourceRevision) || typeof metadata.sourceDirty !== 'boolean') throw new Error('Invalid release source identity.');
  if (JSON.stringify(metadata) !== JSON.stringify(expected)) throw new Error('Release metadata is stale; run node tools/release-metadata.mjs --write then node tools/update-editor-version.mjs --write.');
  return metadata;
}

export function verifyReleaseSource(metadata, currentSource) {
  if (metadata.sourceDirty || metadata.sourceRevision !== currentSource.sourceRevision || currentSource.sourceDirty) throw new Error('Release packages require metadata generated from the current clean source commit. Commit source changes, then regenerate metadata.');
}

function updateNativeIdentity(product) {
  const escapeXml = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  let manifest = text(nativeManifest);
  manifest = manifest.replace(/(<Identity\s+[\s\S]*?Name=")[^"]*("[\s\S]*?Publisher=")[^"]*("[\s\S]*?Version=")[^"]*"/, '$1' + escapeXml(product.packageIdentity) + '$2' + escapeXml(product.packagePublisher) + '$3' + product.version + '"');
  manifest = manifest.replace(/<DisplayName>[^<]*<\/DisplayName>/, '<DisplayName>' + escapeXml(product.name) + '</DisplayName>')
    .replace(/<PublisherDisplayName>[^<]*<\/PublisherDisplayName>/, '<PublisherDisplayName>' + escapeXml(product.publisherDisplayName) + '</PublisherDisplayName>')
    .replace(/(<uap:VisualElements\s+DisplayName=")[^"]*/, '$1' + escapeXml(product.name))
    .replace(/(<uap:VisualElements[\s\S]*?Description=")[^"]*/, '$1' + escapeXml(product.description))
    .replace(/<uap:InfoTip>[^<]*<\/uap:InfoTip>/, '<uap:InfoTip>Open with ' + escapeXml(product.name) + '</uap:InfoTip>')
    .replace(/(<uap:ShareTarget Description=")[^"]*/, '$1Open shared Markdown, text, or images in ' + escapeXml(product.name));
  fs.writeFileSync(path.join(root, nativeManifest), manifest);
  let assembly = text(assemblyInfo).replace(/AssemblyVersion\("[^"]*"\)/, 'AssemblyVersion("' + product.version + '")')
    .replace(/AssemblyFileVersion\("[^"]*"\)/, 'AssemblyFileVersion("' + product.version + '")')
    .replace(/AssemblyTitle\("[^"]*"\)/, 'AssemblyTitle("' + product.name + '")')
    .replace(/AssemblyProduct\("[^"]*"\)/, 'AssemblyProduct("' + product.name + '")')
    .replace(/AssemblyDescription\("[^"]*"\)/, 'AssemblyDescription("' + product.description + '")');
  fs.writeFileSync(path.join(root, assemblyInfo), assembly);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const write = process.argv.includes('--write');
    const product = readProduct();
    if (write) updateNativeIdentity(product);
    const resources = collectResourceHashes();
    let metadata;
    if (write) {
      const timestamp = process.env.SOURCE_DATE_EPOCH === undefined ? new Date() : new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000);
      metadata = buildMetadata(product, resources, sourceIdentity(), timestamp.toISOString());
      fs.writeFileSync(path.join(root, 'release-metadata.json'), JSON.stringify(metadata, null, 2) + '\n');
      fs.writeFileSync(path.join(root, 'release-metadata.js'), '// Generated by tools/release-metadata.mjs.\nwindow.ZenMDRelease = ' + JSON.stringify(metadata, null, 2) + ';\n');
    } else {
      metadata = verifyMetadata(JSON.parse(text('release-metadata.json')), product, resources);
      if (text('release-metadata.js') !== '// Generated by tools/release-metadata.mjs.\nwindow.ZenMDRelease = ' + JSON.stringify(metadata, null, 2) + ';\n') throw new Error('JavaScript release metadata differs from the JSON release record.');
    }
    if (process.argv.includes('--release')) verifyReleaseSource(metadata, sourceIdentity());
    console.log('PASS release metadata: ' + metadata.productName + ' ' + metadata.version + ' (' + metadata.channel + '), ' + metadata.sourceRevision.slice(0, 12) + (metadata.sourceDirty ? ' + working changes' : '') + ', resources ' + metadata.resourceDigest.slice(0, 24));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

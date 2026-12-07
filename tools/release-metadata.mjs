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
const normalizeIndex = (value) => value.replace(/(\.(?:js|css|png)\?v=)[^"\s]*/g, '$1GENERATED');

export function toPackageVersion(version) {
  if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version) || version.split('.').some((part) => Number(part) > 65535)) {
    throw new Error('Product version must have three unsigned 16-bit components without leading zeros.');
  }
  return version + '.0';
}

export function nextProductVersion(version) {
  toPackageVersion(version);
  const parts = version.split('.').map(Number);
  if (parts[2] === 65535) throw new Error('Product patch version is exhausted; automatic iteration cannot change the major or minor version.');
  parts[2] += 1;
  return parts.join('.');
}

const resourceDigest = (resources) => hash(JSON.stringify(Object.fromEntries(Object.keys(resources).sort().map((file) => [file, resources[file]]))));

export function selectIterationVersion(product, previous, resources) {
  toPackageVersion(product.version);
  if (!previous) return product.version;
  if (!previous.resources || typeof previous.resources !== 'object' || Array.isArray(previous.resources) || previous.resourceDigest !== resourceDigest(previous.resources)) {
    throw new Error('Previous release metadata has an invalid resource record; restore it before generating an iteration.');
  }
  if (previous.packageIdentity !== product.packageIdentity) throw new Error('Previous release metadata belongs to another package identity.');
  // The initial four-to-three component conversion establishes the requested
  // baseline. It is not a new product iteration or a package downgrade.
  if (previous.version === toPackageVersion(product.version)) return product.version;
  toPackageVersion(previous.version);
  if (previous.version !== product.version) {
    const current = product.version.split('.').map(Number), prior = previous.version.split('.').map(Number);
    for (let index = 0; index < current.length; index++) {
      if (current[index] < prior[index]) throw new Error('Product version cannot move backwards.');
      if (current[index] > prior[index]) return product.version;
    }
  }
  return previous.resourceDigest === resourceDigest(resources) ? product.version : nextProductVersion(product.version);
}

export function readProduct(base = root) {
  const product = JSON.parse(text('product.json', base));
  if (!product.name || !product.packageIdentity || !product.packagePublisher || !product.distributionName) throw new Error('Product identity fields are required.');
  toPackageVersion(product.version);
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

export function collectResourceHashes(base = root, overrides = {}) {
  const files = ['product.json', 'index.html', 'app.js', 'styles.css', nativeManifest, assemblyInfo,
    'uwp/MarkdownStudio.Uwp/MainPage.xaml', 'uwp/MarkdownStudio.Uwp/MainPage.xaml.cs',
    'uwp/MarkdownStudio.Uwp/CachedFileWrite.cs', 'uwp/MarkdownStudio.Uwp/MainPage.DocumentImages.cs', 'uwp/MarkdownStudio.Uwp/App.xaml.cs', ...walk('shared/editor-core', base), ...walk('vendor', base),
    ...walk('uwp/MarkdownStudio.Uwp/Assets', base)];
  for (const file of ['uwp/MarkdownStudio.Uwp/App.xaml', 'uwp/MarkdownStudio.Uwp/MarkdownStudio.Uwp.csproj',
    'uwp/MarkdownStudio.Uwp/PreferencesPane.xaml', 'uwp/MarkdownStudio.Uwp/PreferencesPane.xaml.cs',
    'uwp/MarkdownStudio.Uwp/ShortcutsPane.xaml', 'uwp/MarkdownStudio.Uwp/ShortcutsPane.xaml.cs',
    'uwp/MarkdownStudio.Uwp/InspectorSummaryPane.xaml', 'uwp/MarkdownStudio.Uwp/InspectorSummaryPane.xaml.cs',
    'uwp/MarkdownStudio.Uwp/ProductInfoPane.xaml', 'uwp/MarkdownStudio.Uwp/ProductInfoPane.xaml.cs',
    'uwp/MarkdownStudio.Uwp/project.json', 'uwp/MarkdownStudio.Uwp/project.lock.json',
    'uwp/MarkdownStudio.Uwp/Properties/Default.rd.xml', 'tests/native-debug/NativeDebugHarness.cs',
    'tools/release-metadata.mjs', 'tools/update-editor-version.mjs', 'tools/build-third-party-notices.mjs', 'tools/uwp-build-plan.mjs',
    'tools/check-uwp-arm64-toolchain.ps1', 'tools/generate-uwp-assets.ps1', 'tests/run-validation.mjs']) {
    if (fs.existsSync(path.join(base, file))) files.push(file);
  }
  if (fs.existsSync(path.join(base, 'THIRD_PARTY_NOTICES.md'))) files.push('THIRD_PARTY_NOTICES.md');
  // Include assets linked from the product shell.
  for (const reference of text('index.html', base).matchAll(/(?:src|href)="\.\/([^"?]+\.(?:js|css|png))(?:\?[^"]*)?"/g)) {
    if (!generatedFiles.has(reference[1]) && !files.includes(reference[1])) files.push(reference[1]);
  }
  if (fs.existsSync(path.join(base, 'document-core'))) files.push(...walk('document-core', base));
  const nativeStrings = 'uwp/MarkdownStudio.Uwp/Strings';
  if (fs.existsSync(path.join(base, nativeStrings))) files.push(...walk(nativeStrings, base));
  const resources = {};
  for (const file of files.sort()) {
    // Source identities normalize UTF-8 text line endings across git autocrlf
    // checkouts. Package verification separately compares the actual file bytes.
    const contents = Object.hasOwn(overrides, file) ? overrides[file] : null;
    const value = file === 'index.html' ? normalizeIndex(contents === null ? text(file, base) : contents)
      : contents !== null ? contents : /\.(?:png|jpe?g|gif|webp|ico|woff2?|ttf|otf)$/i.test(file) ? fs.readFileSync(path.join(base, file)) : text(file, base);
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
  return { schemaVersion: 1, productName: product.name, version: product.version, packageVersion: toPackageVersion(product.version),
    channel: product.channel, packageIdentity: product.packageIdentity, packagePublisher: product.packagePublisher,
    supportedWindows: product.supportedWindows, publisherDisplayName: product.publisherDisplayName, supportUrl: product.supportUrl || '',
    ...source, builtAt, resourceDigest: resourceDigest(resources), resources };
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

function nativeIdentityContents(product, base = root) {
  const packageVersion = toPackageVersion(product.version);
  const escapeXml = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  let manifest = text(nativeManifest, base);
  manifest = manifest.replace(/(<Identity\s+[\s\S]*?Name=")[^"]*("[\s\S]*?Publisher=")[^"]*("[\s\S]*?Version=")[^"]*"/, '$1' + escapeXml(product.packageIdentity) + '$2' + escapeXml(product.packagePublisher) + '$3' + packageVersion + '"');
  manifest = manifest.replace(/<DisplayName>[^<]*<\/DisplayName>/, '<DisplayName>' + escapeXml(product.name) + '</DisplayName>')
    .replace(/<PublisherDisplayName>[^<]*<\/PublisherDisplayName>/, '<PublisherDisplayName>' + escapeXml(product.publisherDisplayName) + '</PublisherDisplayName>')
    .replace(/(<uap:VisualElements\s+DisplayName=")[^"]*/, '$1' + escapeXml(product.name))
    .replace(/(<uap:VisualElements[\s\S]*?Description=")[^"]*/, '$1' + escapeXml(product.description))
    .replace(/<uap:InfoTip>[^<]*<\/uap:InfoTip>/, '<uap:InfoTip>Open with ' + escapeXml(product.name) + '</uap:InfoTip>')
    .replace(/(<uap:ShareTarget Description=")[^"]*/, '$1Open shared Markdown, text, or images in ' + escapeXml(product.name));
  let assembly = text(assemblyInfo, base).replace(/AssemblyVersion\("[^"]*"\)/, 'AssemblyVersion("' + packageVersion + '")')
    .replace(/AssemblyFileVersion\("[^"]*"\)/, 'AssemblyFileVersion("' + packageVersion + '")')
    .replace(/AssemblyTitle\("[^"]*"\)/, 'AssemblyTitle("' + product.name + '")')
    .replace(/AssemblyProduct\("[^"]*"\)/, 'AssemblyProduct("' + product.name + '")')
    .replace(/AssemblyDescription\("[^"]*"\)/, 'AssemblyDescription("' + product.description + '")');
  return { [nativeManifest]: manifest, [assemblyInfo]: assembly };
}

export function writeReleaseMetadata(base = root, options = {}) {
  let product = readProduct(base), previous = null;
  const previousPath = path.join(base, 'release-metadata.json');
  if (fs.existsSync(previousPath)) {
    try { previous = JSON.parse(text('release-metadata.json', base)); }
    catch { throw new Error('Previous release metadata cannot be read; restore it before generating an iteration.'); }
    if (!previous || typeof previous !== 'object' || Array.isArray(previous)) throw new Error('Previous release metadata has an invalid resource record; restore it before generating an iteration.');
  }
  let nativeFiles = nativeIdentityContents(product, base);
  const version = selectIterationVersion(product, previous, collectResourceHashes(base, nativeFiles));
  let overrides = nativeFiles;
  if (version !== product.version) {
    product = { ...product, version };
    nativeFiles = nativeIdentityContents(product, base);
    overrides = { ...nativeFiles, 'product.json': JSON.stringify(product, null, 2) + '\n' };
  }
  const resources = collectResourceHashes(base, overrides);
  const builtAt = options.builtAt || new Date().toISOString();
  // Validate before modifying product/native files, including patch overflow
  // and invalid build time. Rebuilds and provenance-only stamps never bump.
  buildMetadata(product, resources, options.source || { sourceRevision: '', sourceDirty: false }, builtAt);
  for (const [file, contents] of Object.entries(overrides)) {
    const target = path.join(base, file);
    const current = fs.readFileSync(target, 'utf8');
    if (current.replace(/\r\n/g, '\n') === contents) continue;
    fs.writeFileSync(target, current.includes('\r\n') ? contents.replace(/\n/g, '\r\n') : contents);
  }
  const metadata = buildMetadata(product, resources, options.source || sourceIdentity(base), builtAt);
  fs.writeFileSync(previousPath, JSON.stringify(metadata, null, 2) + '\n');
  fs.writeFileSync(path.join(base, 'release-metadata.js'), '// Generated by tools/release-metadata.mjs.\nwindow.ZenMDRelease = ' + JSON.stringify(metadata, null, 2) + ';\n');
  return metadata;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const write = process.argv.includes('--write');
    const product = readProduct();
    let metadata;
    if (write) {
      const timestamp = process.env.SOURCE_DATE_EPOCH === undefined ? new Date() : new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000);
      metadata = writeReleaseMetadata(root, { builtAt: timestamp.toISOString() });
    } else {
      metadata = verifyMetadata(JSON.parse(text('release-metadata.json')), product, collectResourceHashes());
      if (text('release-metadata.js') !== '// Generated by tools/release-metadata.mjs.\nwindow.ZenMDRelease = ' + JSON.stringify(metadata, null, 2) + ';\n') throw new Error('JavaScript release metadata differs from the JSON release record.');
    }
    if (process.argv.includes('--release')) verifyReleaseSource(metadata, sourceIdentity());
    console.log('PASS release metadata: ' + metadata.productName + ' ' + metadata.version + ' (' + metadata.channel + '), ' + metadata.sourceRevision.slice(0, 12) + (metadata.sourceDirty ? ' + working changes' : '') + ', resources ' + metadata.resourceDigest.slice(0, 24));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

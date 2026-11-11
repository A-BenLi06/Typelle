import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { digest, loadCorpus } from './lib/upstream-markdown.mjs';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { manifest, cases: upstreamCases } = loadCorpus(root);
const allCases = process.env.UPSTREAM_REPRO === '1'
  ? JSON.parse(fs.readFileSync(path.join(root,'tests/upstream-markdown-repros.json'),'utf8')).cases.map(test => {
    const source=upstreamCases.find(source=>source.id===test.source);
    assert.ok(source,'Unknown reproducer source');
    return {...source,...test,suite:'reproducer',profile:'Manually minimized reproduction; upstream source linked'};
  }) : upstreamCases;
function requested(value, available, label) {
  if (value === undefined) return [];
  const ids = value.split(',').map(value => value.trim());
  assert.ok(ids.length && ids.every(id => id && available.includes(id)), `Empty or unknown ${label}`);
  return ids;
}
const suites = requested(process.env.UPSTREAM_SUITE, [...new Set(allCases.map(test => test.suite))], 'suite');
const ids = requested(process.env.UPSTREAM_CASE, allCases.map(test => test.id), 'case');
const cases = allCases.filter(test => (!suites.length || suites.includes(test.suite)) && (!ids.length || ids.includes(test.id)));
assert.ok(cases.length, 'Zero selected upstream cases');
const run = process.env.UPSTREAM_RUN;
assert.ok(run === undefined || /^[a-z0-9_-]+$/.test(run),'Invalid run name');
const results = [], output = path.join(root, 'artifacts/upstream-markdown', ...(run ? ['runs',run] : []));
fs.mkdirSync(output,{recursive:true});
const configuration = {assetVersion:fs.readFileSync(path.join(root,'version.txt'),'utf8').trim(),
  manifest:digest(fs.readFileSync(path.join(root,'tests/upstream-markdown-sources.json'))),
  normalizer:digest(fs.readFileSync(path.join(root,'tests/lib/upstream-dom.js'))),
  importer:digest(fs.readFileSync(path.join(root,'tests/lib/upstream-markdown.mjs'))),cases:cases.map(test=>test.id)};
let cursor = 0;
if (process.env.UPSTREAM_RESUME === '1') {
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(output,'configuration.json'),'utf8')),configuration,'Resume configuration mismatch');
  const lines = fs.readFileSync(path.join(output,'progress.jsonl'),'utf8').trim().split('\n');
  for (const line of lines) {
    const result = JSON.parse(line), test = cases[results.length];
    assert.ok(test && result.id === test.id && result.markdown === test.markdown && result.url === test.url,'Resume corpus/order mismatch');
    results.push(result);
  }
  cursor = results.length;
} else {
  fs.writeFileSync(path.join(output,'progress.jsonl'),'');
  fs.writeFileSync(path.join(output,'configuration.json'),JSON.stringify(configuration,null,2));
}
const report = { utc: new Date().toISOString(), revision: execFileSync('git', ['rev-parse', 'HEAD'], {cwd:root,encoding:'utf8'}).trim(),
  assetVersion: fs.readFileSync(path.join(root,'version.txt'),'utf8').trim(), sourceFiles: manifest.files.length, selectedCases: cases.length,
  environment: null, controls: null, results, summary: {} };
try {
  while (cursor < cases.length) {
  await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
    report.environment = await send('Browser.getVersion');
    await send('Page.navigate', {url:baseUrl+'/index.html?upstream-test='+Date.now()});
    let ready = false;
    for (let i=0;i<100;i++) { if (await evaluate('!!window.__MarkdownStudioTest')) {ready=true;break;} await sleep(50); }
    assert.ok(ready,'Editor did not initialize');
    await evaluate(fs.readFileSync(path.join(root,'tests/lib/upstream-dom.js'),'utf8'));
    await send('Network.enable');
    // The application is already loaded. Corpus images/embeds must not make
    // external requests or depend on the user's vault or network state.
    await send('Network.setBlockedURLs',{urls:['http://*','https://*','file://*']});
    report.controls = await evaluate(`(() => {
      const c=UpstreamTest.canonical;
      const checks={text:c('<p>a</p>')!==c('<p>b</p>'), nesting:c('<ul><li>x</li></ul>')!==c('<p>x</p>'),
        link:c('<a href="/a">x</a>')!==c('<a href="/b">x</a>'), codeSpaces:c('<pre><code> a\\n</code></pre>')!==c('<pre><code>a\\n</code></pre>'),
        task:c('<input type="checkbox" checked>')!==c('<input type="checkbox">'),
        alignment:c('<table><tr><td style="text-align:right">x</td></tr></table>')!==c('<table><tr><td>x</td></tr></table>'),
        tableLayout:c('<table><tr><td style="text-align:left">a</td><td>b</td></tr></table>')===c('<table>\\n<tr>\\n<td>a</td>\\n<td>b</td>\\n</tr>\\n</table>',true),
        wrapper:c('<div class="md-list-block"><ul><li>x</li></ul></div>')===c('<ul><li>x</li></ul>',true),
        gutter:c('<pre data-lang="js"><code><span class="code-row"><span class="code-line-no">1</span><span class="code-line">a</span></span></code></pre>')===c('<pre><code class="language-js">a\\n</code></pre>',true)};
      if(!Object.values(checks).every(Boolean))throw new Error('Normalizer controls failed: '+JSON.stringify(checks));return checks;
    })()`);
    const end = Math.min(cursor + 50, cases.length);
    while (cursor < end) {
      const test = cases[cursor++];
      fs.writeFileSync(path.join(output,'current-case.json'),JSON.stringify({id:test.id,markdown:test.markdown}));
      const result = {id:test.id,suite:test.suite,section:test.section,profile:test.profile,url:test.url,line:test.line,markdown:test.markdown};
      const logStart=logs.length;
      try {
        Object.assign(result, await evaluate(`(async () => {
          const t=UpstreamTest, markdown=${JSON.stringify(test.markdown)};
          console.log('upstream-stage','load');t.load(markdown); await new Promise(resolve=>setTimeout(resolve,20));
          const loaded=t.source(), rendered=t.html(), normalized=t.canonical(rendered,false);
          const oracle=${JSON.stringify(test.html)}, expected=oracle===null?null:t.canonical(oracle,true);
          console.log('upstream-stage','no-op');t.mode('write'); window.__MarkdownStudioTest.syncPreview(); t.mode('read');
          const untouched=t.source();
          console.log('upstream-stage','serialize');t.mode('write'); window.__MarkdownStudioTest.syncPreview({serialize:true}); const serialized=t.source();
          console.log('upstream-stage','reparse');t.load(serialized); await new Promise(resolve=>setTimeout(resolve,20));
          const reparsed=t.canonical(t.html(),false);
          console.log('upstream-stage','serialize-again');t.mode('write'); window.__MarkdownStudioTest.syncPreview({serialize:true}); const serializedAgain=t.source();
          return {loadedExact:loaded===markdown,noOpExact:untouched===markdown,htmlEqual:expected===null?null:normalized===expected,
            roundTripRender:normalized===reparsed,serializationStable:serialized===serializedAgain,
            rendered,normalized,expected,untouched,serialized,serializedAgain,reparsed};
        })()`));
      } catch(error) { result.error=error.stack; }
      result.runtimeErrors=logs.slice(logStart).filter(log=>log.type==='exception'||log.type==='console'&&log.level==='error');
      result.lastStage=logs.slice(logStart).filter(log=>log.type==='console'&&log.text.startsWith('upstream-stage ')).at(-1)?.text;
      results.push(result);
      fs.appendFileSync(path.join(output,'progress.jsonl'),JSON.stringify(result)+'\n');
      if(results.length%50===0||results.length===cases.length) console.log(`AUDIT ${results.length}/${cases.length}: ${test.id}`);
      if(result.error) {console.log(`ERROR ${test.id}: ${result.error.split('\n')[0]}; restarting isolated browser`);return;}
    }
  });
  }
} catch(error) { report.fatal=error.stack; }
for(const suite of [...new Set(cases.map(test=>test.suite))]) {
  const rows=results.filter(result=>result.suite===suite);
  report.summary[suite]={cases:rows.length,htmlCompared:rows.filter(r=>typeof r.htmlEqual==='boolean').length,htmlMatched:rows.filter(r=>r.htmlEqual===true).length,
    loadedExact:rows.filter(r=>r.loadedExact).length,noOpExact:rows.filter(r=>r.noOpExact).length,roundTripRender:rows.filter(r=>r.roundTripRender).length,
    serializationStable:rows.filter(r=>r.serializationStable).length,errors:rows.filter(r=>r.error||r.runtimeErrors?.length).length};
}
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({summary:report.summary,fatal:report.fatal},null,2));
const failures=results.filter(r=>r.error||r.runtimeErrors.length||!r.loadedExact||!r.noOpExact||r.htmlEqual===false||!r.roundTripRender||!r.serializationStable);
if(report.fatal||results.length!==cases.length||failures.length) {
  console.error(`FAIL upstream audit: ${failures.length}/${results.length} cases have differences/errors; see artifacts/upstream-markdown/results.json`);
  process.exitCode=1;
} else console.log(`PASS ${results.length} upstream cases`);

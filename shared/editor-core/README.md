# Editor Core

This directory is a standalone, dependency-free editing library. ZenMD UWP and the experimental Obsidian UWP each ship a complete local copy. Neither app loads the other app or needs the other installation. Their adapters, parsers, native bridges, settings, history storage and document/vault persistence belong to their own products.

The package is private: local reuse is supported; public registry publication and a redistribution license have not been established. Its version is the exported `EditorCore.version`; `manifest.json` identifies the exact files independently of a product release.

## Use without an application

```js
const core = require('./shared/editor-core');
const language = core.code.language('js'); // javascript
const edit = core.code.edit({
  language, text: 'const n = ', anchor: 10, focus: 10
}, { key: '(' }, { autoPair: true, indentSize: 2 });
// edit: { changed: true, text: 'const n = ()', anchor: 11, focus: 11 }
```

Run `node shared/editor-core/example.cjs` for a complete example. Language lookup and `code.edit(context, event, options)` are pure operations and require no DOM. The module can be loaded before any DOM exists. DOM editing and selection functions require the caller's editor element and its owning document; the whole library is not a headless Markdown parser.

For a browser or EdgeHTML host, include `code-language-catalog.js` followed by `editor-core.js`. This exposes `window.EditorCodeLanguages` and `window.EditorCore` only. No product globals, network requests or storage initialization are required. Both scripts use syntax compatible with the existing EdgeHTML host.

Load `editor-content.css` for shared Markdown presentation. Its rules apply inside `.markdown-body`. Load the host stylesheet afterward to provide the editor layout, font preferences and theme palette.

Use a `.md-table-scroll` wrapper around each rendered table and a `.math-render` wrapper around display math. These containers let wide content scroll locally inside the document.

## Adapter contract

```js
var editor = EditorCore.create({
  root: editableElement,
  documentId: documentIdentity,
  sourceAdapter: {
    read: function () { return markdown; },
    beforeEdit: function (reason) { checkpointHistory(reason); },
    flush: function (reason) { readPendingDomIntoMarkdown(reason); },
    cancelPending: function () { cancelProductInputTimer(); },
    didInput: function () { readPendingDomIntoMarkdown('input'); }
  },
  onCommit: function (snapshot, reason) { scheduleProductPersistence(snapshot, reason); }
});
```

`root` and `sourceAdapter.read` are required. The root owns event listeners and exposes `ownerDocument.defaultView.getSelection()`. Other adapter hooks and `onCommit` are optional. `read()` returns the current Markdown string; the core does not parse or persist that string. Host callbacks must be synchronous and must not replace another document during a transaction.

- `dispatch(reason, operation)` groups a synchronous mutation and commits only changed Markdown. It returns `false` when disposed or composition blocks the operation.
- `flush(reason)` resolves pending adapter work and returns whether Markdown changed. Ordinary flushes defer during composition; a document boundary finalizes it.
- `snapshot()` returns `{ documentId, version, markdown, selection, composition }`. Version numbers are local to an instance, not storage revisions or proof of a completed disk write.
- `adopt(documentId)` finalizes the previous document and adopts the adapter's current Markdown under the new identity. Finalize pending product input **before** replacing the adapter's underlying Markdown, then call `adopt` for the new document. A product must distinguish vault identities as well as note paths.
- `isComposing(event)` includes an active IME session, its deferred final input and composition keyboard events.
- `autoPair(event, enabled)` handles paired characters using this editor's selection.
- `dispose()` finalizes pending input, removes this instance's listeners and disposes its source projection. Call it before destroying the view.

Selection bookmarks, source intervals, typing boundaries and highlights belong to the supplied DOM tree. Do not share a live DOM root between independent editor instances. `source.createProjection` returns `null` for incompatible source/DOM mappings and `patch` returns `null` when a structural edit needs product serialization; the adapter must handle that fallback. Rendering suspension for full EdgeHTML preview replacement remains a host responsibility.

The `selection`, `structures`, `code`, `convertInline`, `textRun`, `splitLeaf` and `ensureTrailingParagraph` APIs operate on explicit roots/context. They do not decide file names, save targets, vault ownership, themes, UI language or backup scope. Product adapters must own and test those decisions.

## Versioning and copies

From either repository, run `node tools/sync-editor-core.mjs --target <other-repository>` to verify complete copies. Use `--write` only after reviewing the core change; it updates the manifest and copies the standalone package. The sync tool never copies an application's adapters, settings or native host. Run `node tests/run-core-independence.mjs` and `node tests/run-editor-core-unit.mjs` in both products after changing the contract. Consumer products may reuse this folder without either app, and release each product independently after its own acceptance checks.

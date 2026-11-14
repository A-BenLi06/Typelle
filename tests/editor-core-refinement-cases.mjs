// Expectations describe source and observable operations independently of the core.
export function fixture() {
  const disposers = [];
  function root(html = '') {
    const node = document.createElement('div');
    node.contentEditable = 'true'; node.innerHTML = html;
    document.body.appendChild(node); disposers.push(() => node.remove());
    return node;
  }
  function fenceSource(source, marker, info, before, after) {
    const container = root('<pre></pre>'), pre = container.firstChild;
    pre.textContent = before;
    const serialize = value => typeof value === 'string' ? value : marker + info + '\n' + value.textContent + '\n' + marker;
    const projection = EditorCore.source.createProjection(container, source,
      [{sourceStart:0, sourceEnd:source.length, rendered:serialize(pre)}], serialize);
    disposers.push(() => projection?.dispose());
    pre.textContent = after;
    return projection.patch(source);
  }
  function task() {
    const node = root('<ul><li><input type="checkbox"> task</li></ul>');
    const source = '- [ ] task'; let calls = 0, queries = 0;
    const block = node.firstChild, original = block.querySelectorAll;
    block.querySelectorAll = function (selector) {
      if (selector === 'input[type="checkbox"]') queries++;
      return original.call(this, selector);
    };
    const projection = EditorCore.source.createProjection(node, source,
      [{ sourceStart: 0, sourceEnd: 10, rendered: source }], value => {
        if (typeof value === 'string') return value;
        calls++;
        return '- [' + (value.querySelector('input').checked ? 'x' : ' ') + '] task';
      });
    disposers.push(() => projection?.dispose());
    return { root: node, source, projection,
      reset() { calls = 0; queries = 0; }, counts() { return { calls, queries }; } };
  }
  return { root, task, fence:fenceSource, own(value) { disposers.push(() => value?.dispose()); return value; },
    cleanup() { disposers.reverse().forEach(dispose => dispose()); getSelection().removeAllRanges(); } };
}

export const cases = [
  {
    id: 'hill-r45-fence-body-indent',
    expected: '  ```python\n  if ready:\n      \n  ```',
    run(h) {
      return h.fence('  ```python\n  if ready:\n  ```', '```', 'python', 'if ready:', 'if ready:\n    ');
    }
  },
  {
    id: 'hill-r45-fence-unchanged-body-spelling',
    expected: '   ~~~js  meta\n fn(\n       \n  tail)\n   ~~~ ',
    run(h) {
      return h.fence('   ~~~js  meta\n fn(\n  tail)\n   ~~~ ', '~~~', 'js meta', 'fn(\ntail)', 'fn(\n    \ntail)');
    }
  },
  {
    id: 'hill-r45-fence-delimiter-safety',
    expected: '  ````js  meta\n const ticks = "```";\n  ```\n  ````  ',
    run(h) {
      return h.fence('  ```js  meta\n const ticks = "```";\n  ```  ', '````', 'js meta',
        'const ticks = "```";', 'const ticks = "```";\n```');
    }
  },
  {
    id: 'hill-r45-unclosed-short-marker-body',
    expected: '  ````js\n code\n  X\n  ```',
    run(h) {
      return h.fence('  ````js\n code\n  ```', '````', 'js', 'code\n```', 'code\nX\n```');
    }
  },
  {
    id: 'hill-r39-code-planner-composition',
    expected: { composing: null, keyCode: null, which: null, normal: 'value = ()', original: 'value = ' },
    run(h) {
      const root = h.root('<pre data-lang="js"></pre>'), pre = root.firstChild;
      EditorCore.code.reconcile(pre, 'value = '); EditorCore.selection.place(root, pre, 8);
      const context = EditorCore.code.context(root), options = { autoPair: true };
      function plan(flags) { return EditorCore.code.edit(context, { key: '(', ...flags }, options)?.text ?? null; }
      return { composing: plan({ isComposing: true }), keyCode: plan({ keyCode: 229 }),
        which: plan({ which: 229 }), normal: plan({}), original: EditorCore.code.text(pre) };
    }
  },
  {
    id: 'hill-r39-code-navigation-composition',
    expected: {
      composing: { handled: false, structure: 'PRE', text: 'value' },
      keyCode: { handled: false, structure: 'PRE', text: 'value' },
      which: { handled: false, structure: 'PRE', text: 'value' },
      normal: { handled: true, structure: 'PRE,P', text: 'value' }
    },
    run(h) {
      function navigate(flags) {
        const root = h.root('<pre data-lang="js"></pre>'), pre = root.firstChild;
        EditorCore.code.reconcile(pre, 'value'); EditorCore.selection.place(root, pre, 5);
        const result = EditorCore.code.key(root, { key: 'Enter', ctrlKey: true, ...flags }, { autoPair: true });
        return { handled: !!result, structure: Array.from(root.children).map(node => node.tagName).join(','), text: EditorCore.code.text(pre) };
      }
      return { composing: navigate({ isComposing: true }), keyCode: navigate({ keyCode: 229 }),
        which: navigate({ which: 229 }), normal: navigate({}) };
    }
  },
  {
    id: 'hill-r20-highlight-dom-cache',
    expected: { first: true, stable: true, repaired: true, keyword: 'a', source: 'a\nb', calls: 2, stableCalls: 1, caret: 1 },
    run(h) {
      const root = h.root('<pre data-lang="js"></pre>'), pre = root.firstChild;
      EditorCore.code.reconcile(pre, 'a\nb'); let calls = 0;
      const render = () => { calls++; return '<span class="hljs-keyword">a</span>\nb'; };
      const first = EditorCore.code.highlight(root, pre, 'javascript', render);
      const stable = EditorCore.code.highlight(root, pre, 'javascript', render), stableCalls = calls;
      pre.querySelector('.code-line').textContent = 'a'; EditorCore.selection.place(root, pre, 1);
      const repaired = EditorCore.code.highlight(root, pre, 'javascript', render);
      return { first, stable, repaired, keyword: pre.querySelector('.hljs-keyword')?.textContent || null,
        source: EditorCore.code.text(pre), calls, stableCalls, caret: EditorCore.selection.capture(root).anchor.offset };
    }
  },
  {
    id: 'hill-r19-unmapped-root-text',
    expected: { initiallyUnmapped: false, newlyUnmapped: null, whitespace: 'body' },
    run(h) {
      function bind(html) {
        const root = h.root(html);
        const projection = h.own(EditorCore.source.createProjection(root, 'body',
          [{ sourceStart: 0, sourceEnd: 4, rendered: 'body' }],
          value => typeof value === 'string' ? value : value.textContent));
        return { root, projection };
      }
      const initial = bind('unmapped<p>body</p>'), changed = bind('<p>body</p>');
      changed.root.appendChild(document.createTextNode('new text'));
      const whitespace = bind('\n<p>body</p>\n');
      return { initiallyUnmapped: !!initial.projection, newlyUnmapped: changed.projection.patch('body'), whitespace: whitespace.projection.patch('body') };
    }
  },
  {
    id: 'hill-r18-typing-boundary-disposal-isolation',
    expected: { text: 'bold', prevented: false, inputs: 0 },
    run(h) {
      const root = h.root('<p><strong>bold</strong></p>');
      const first = h.own(EditorCore.create({ root, sourceAdapter: { read: () => root.textContent } }));
      EditorCore.selection.afterInline(root, root.querySelector('strong')); first.dispose();
      let inputs = 0;
      h.own(EditorCore.create({ root, sourceAdapter: { read: () => root.textContent, didInput() { inputs++; } } }));
      const event = new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', cancelable: true, bubbles: true });
      root.dispatchEvent(event);
      return { text: root.textContent, prevented: event.defaultPrevented, inputs };
    }
  },
  {
    id: 'hill-r17-canceled-input-ownership',
    expected: {
      canceledBefore: { text: 'bold', inputs: 0 }, canceledKey: { text: 'bold', inputs: 0 },
      normalBefore: { text: 'boldx', inputs: 1 }, normalKey: { text: 'boldx', inputs: 1 }
    },
    run(h) {
      function input(type, cancel) {
        const root = h.root('<p><strong>bold</strong></p>'); let inputs = 0;
        if (cancel) root.addEventListener(type, event => event.preventDefault(), true);
        h.own(EditorCore.create({ root, sourceAdapter: { read: () => root.textContent, didInput() { inputs++; } } }));
        EditorCore.selection.afterInline(root, root.querySelector('strong'));
        const event = type === 'beforeinput'
          ? new InputEvent(type, { inputType: 'insertText', data: 'x', cancelable: true, bubbles: true })
          : new KeyboardEvent(type, { key: 'x', cancelable: true, bubbles: true });
        root.dispatchEvent(event);
        return { text: root.textContent, inputs };
      }
      return { canceledBefore: input('beforeinput', true), canceledKey: input('keydown', true),
        normalBefore: input('beforeinput', false), normalKey: input('keydown', false) };
    }
  },
  {
    id: 'hill-r16-callback-disposal-boundaries',
    expected: { beforeEdit: [false, 0], beforeCommit: [false, 0], during: [false, 0, false, 'old'] },
    run(h) {
      function dispatch(stage) {
        const root = h.root('<p>body</p>'); let editor, value = 'old', operations = 0;
        editor = h.own(EditorCore.create({ root, sourceAdapter: {
          read: () => value, beforeEdit() { if (stage === 'beforeEdit') editor.dispose(); }
        }, onCommit() { if (stage === 'beforeCommit') editor.dispose(); } }));
        if (stage === 'beforeCommit') value = 'new';
        return [editor.dispatch('edit', () => { operations++; return true; }), operations];
      }
      const beforeEdit = dispatch('beforeEdit'), beforeCommit = dispatch('beforeCommit');
      const root = h.root('<p>xy</p>'); let editor, result, operations = 0, pair;
      editor = h.own(EditorCore.create({ root, documentId: 'old', sourceAdapter: {
        read: () => root.textContent, flush() {
          result = editor.dispatch('during-disposal', () => { operations++; return true; });
          pair = editor.autoPair({ key: '(' }, true); editor.adopt('new');
        }
      } }));
      EditorCore.selection.place(root, root.firstChild, 1); editor.dispose();
      return { beforeEdit, beforeCommit, during: [result, operations, pair, editor.snapshot().documentId] };
    }
  },
  {
    id: 'hill-r15-editor-disposal-reentrancy',
    expected: { reentrant: { removedOnce: true, flushes: 1, commits: 1 }, throwing: { caught: 'adapter failure', removedOnce: true, dispatch: false } },
    run(h) {
      function tracked() {
        const root = h.root('<p>body</p>'); let added = 0, removed = 0;
        const add = root.addEventListener.bind(root), remove = root.removeEventListener.bind(root);
        root.addEventListener = function(...args) { added++; add(...args); };
        root.removeEventListener = function(...args) { removed++; remove(...args); };
        return { root, removedOnce: () => removed === added && added > 0 };
      }
      const first = tracked(); let value = 'old', flushes = 0, commits = 0, editor;
      editor = h.own(EditorCore.create({ root: first.root, sourceAdapter: { read: () => value, flush() { flushes++; } },
        onCommit() { commits++; editor.dispose(); } }));
      value = 'new'; editor.dispose();
      const reentrant = { removedOnce: first.removedOnce(), flushes, commits };
      const second = tracked(); let fail = true, caught = '';
      const throwing = h.own(EditorCore.create({ root: second.root, sourceAdapter: { read: () => 'body', flush() { if (fail) throw new Error('adapter failure'); } } }));
      try { throwing.dispose(); } catch (error) { caught = error.message; }
      fail = false;
      return { reentrant, throwing: { caught, removedOnce: second.removedOnce(), dispatch: throwing.dispatch('after-disposal', () => true) } };
    }
  },
  {
    id: 'hill-r14-typing-boundary-document-isolation',
    expected: { adopted: { text: 'bold', prevented: false, inputs: 0 }, retained: { text: 'boldx', prevented: true, inputs: 1 } },
    run(h) {
      function input(adopt) {
        const root = h.root('<p><strong>bold</strong></p>'); let inputs = 0;
        const editor = h.own(EditorCore.create({ root, documentId: 'first', sourceAdapter: { read: () => root.textContent, didInput() { inputs++; } } }));
        EditorCore.selection.afterInline(root, root.querySelector('strong'));
        if (adopt) editor.adopt('second');
        const event = new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', cancelable: true, bubbles: true });
        root.dispatchEvent(event);
        return { text: root.textContent, prevented: event.defaultPrevented, inputs };
      }
      return { adopted: input(true), retained: input(false) };
    }
  },
  {
    id: 'hill-r13-pair-document-isolation',
    expected: { handled: false, sameAnchor: true, offset: 1, text: 'x()y', documentId: 'second' },
    run(h) {
      const root = h.root('<p>xy</p>');
      const editor = h.own(EditorCore.create({ root, documentId: 'first', sourceAdapter: { read: () => root.textContent } }));
      EditorCore.selection.place(root, root.firstChild, 1); editor.autoPair({ key: '(' }, true);
      const original = getSelection().anchorNode;
      editor.adopt('second');
      const handled = editor.autoPair({ key: ')' }, true);
      return { handled, sameAnchor: getSelection().anchorNode === original,
        offset: getSelection().anchorOffset, text: root.textContent, documentId: editor.snapshot().documentId };
    }
  },
  {
    id: 'hill-r12-autopair-lifecycle',
    expected: {
      composing: [false, 'xy', 'xy', 1], disposed: [false, 'xy', 'xy', 1],
      legacy: [false, 'xy', 'xy', 1], normal: [true, 'x()y', '(', 1]
    },
    run(h) {
      function pair(stage) {
        const root = h.root('<p>xy</p>');
        const editor = h.own(EditorCore.create({ root, sourceAdapter: { read: () => root.textContent } }));
        EditorCore.selection.place(root, root.firstChild, 1);
        if (stage === 'composing') root.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        if (stage === 'disposed') editor.dispose();
        const handled = editor.autoPair({ key: '(', keyCode: stage === 'legacy' ? 229 : 0 }, true);
        const selection = getSelection();
        return [handled, root.textContent, selection.anchorNode.data, selection.anchorOffset];
      }
      return { composing: pair('composing'), disposed: pair('disposed'), legacy: pair('legacy'), normal: pair('normal') };
    }
  },
  {
    id: 'hill-r11-adopt-after-dispose',
    expected: { documentId: 'original', version: 0, markdown: 'original', reads: 0 },
    run(h) {
      const root = h.root('<p>original</p>'); let value = 'original', reads = 0;
      const editor = h.own(EditorCore.create({ root, documentId: 'original', sourceAdapter: { read() { reads++; return value; } } }));
      editor.dispose(); reads = 0; value = 'other'; editor.adopt('other');
      const snapshot = editor.snapshot();
      return { documentId: snapshot.documentId, version: snapshot.version, markdown: snapshot.markdown, reads };
    }
  },
  {
    id: 'hill-r10-dom-offset-normalization',
    expected: {
      text: [0, 0, 0, 1, 2], elements: [0, 0, 0, 2, 5],
      points: [{ text: 'ab', offset: 0 }, { text: 'ab', offset: 0 }, { text: 'ab', offset: 0 }, { text: 'ab', offset: 1 }, { text: 'cde', offset: 3 }]
    },
    run(h) {
      const node = h.root('<p>ab<strong>cde</strong></p>').firstChild;
      const offsets = [-4, undefined, NaN, 1.9, Infinity];
      return {
        text: offsets.map(offset => EditorCore.selection.offsetAt(node, node.firstChild, offset)),
        elements: offsets.map(offset => EditorCore.selection.offsetAt(node, node, offset)),
        points: offsets.map(offset => {
          const point = EditorCore.selection.pointAt(node, offset);
          return { text: point.node.data, offset: point.offset };
        })
      };
    }
  },
  {
    id: 'hill-r09-integer-source-intervals',
    expected: { fractionalStart: false, fractionalEnd: false, valid: true },
    run(h) {
      function bind(start, end) {
        const node = h.root('<p>abc</p>');
        return !!h.own(EditorCore.source.createProjection(node, 'abcde',
          [{ sourceStart: start, sourceEnd: end, rendered: 'abc' }],
          value => typeof value === 'string' ? value : value.textContent));
      }
      return { fractionalStart: bind(0.5, 3), fractionalEnd: bind(0, 3.5), valid: bind(0, 3) };
    }
  },
  {
    id: 'hill-r08-projection-disposal',
    expected: { disconnects: 1, disposed: true, source: null },
    run(h) {
      const Original = window.MutationObserver; let disconnects = 0;
      window.MutationObserver = function(callback) {
        const observer = new Original(callback), disconnect = observer.disconnect.bind(observer);
        observer.disconnect = function() { disconnects++; disconnect(); };
        return observer;
      };
      let task;
      try { task = h.task(); } finally { window.MutationObserver = Original; }
      task.projection.dispose(); task.projection.dispose();
      return { disconnects, disposed: task.projection.isDisposed(), source: task.projection.patch(task.source) };
    }
  },
  {
    id: 'hill-r07-auxiliary-checkbox-replacement',
    expected: { unchanged: 'body\n\n[^task]: original', stable: 'body\n\n[^task]: original', calls: 0, queries: 0, changed: null },
    run(h) {
      const source = 'body\n\n[^task]: original';
      const node = h.root('<p>body</p><section data-generated="true"><input type="checkbox"> note</section>');
      const auxiliary = node.lastChild; let calls = 0, queries = 0;
      const query = auxiliary.querySelectorAll;
      auxiliary.querySelectorAll = function(selector) {
        if (selector === 'input[type="checkbox"]') queries++;
        return query.call(this, selector);
      };
      const projection = h.own(EditorCore.source.createProjection(node, source,
        [{ sourceStart: 0, sourceEnd: 4, rendered: 'body' }], value => {
          if (typeof value === 'string') return value;
          calls++;
          const input = value.querySelector('input');
          return input ? '- [' + (input.checked ? 'x' : ' ') + '] note' : value.textContent;
        }, { isAuxiliary: value => value.hasAttribute('data-generated') }));
      const original = auxiliary.querySelector('input'), replacement = original.cloneNode(true);
      original.replaceWith(replacement);
      const unchanged = projection.patch(source); calls = 0; queries = 0;
      const stable = projection.patch(source), work = { calls, queries };
      replacement.checked = true;
      return { unchanged, stable, ...work, changed: projection.patch(source) };
    }
  },
  {
    id: 'hill-r06-checkbox-replacement',
    expected: { unchanged: '- [ ] task', checked: '- [x] task', restored: '- [ ] task', calls: [1, 1] },
    run(h) {
      const t = h.task(), input = t.root.querySelector('input');
      const replacement = input.cloneNode(true); input.replaceWith(replacement);
      const unchanged = t.projection.patch(t.source);
      t.reset(); replacement.checked = true;
      const checked = t.projection.patch(unchanged), first = t.counts().calls;
      t.reset(); replacement.checked = false;
      const restored = t.projection.patch(checked);
      return { unchanged, checked, restored, calls: [first, t.counts().calls] };
    }
  },
  {
    id: 'hill-r06-checkbox-noop-work',
    expected: { source: '- [ ] task', calls: 0, queries: 0 },
    run(h) {
      const t = h.task(); t.reset();
      let source = t.source;
      for (let i = 0; i < 3; i++) source = t.projection.patch(source);
      return { source, ...t.counts() };
    }
  }
];

// Expectations describe source and observable operations independently of the core.
export function fixture() {
  const disposers = [];
  function root(html = '') {
    const node = document.createElement('div');
    node.contentEditable = 'true'; node.innerHTML = html;
    document.body.appendChild(node); disposers.push(() => node.remove());
    return node;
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
  return { root, task, own(value) { disposers.push(() => value?.dispose()); return value; },
    cleanup() { disposers.reverse().forEach(dispose => dispose()); getSelection().removeAllRanges(); } };
}

export const cases = [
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

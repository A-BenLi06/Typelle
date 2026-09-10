# Typora paradigm study notes (2026-09-11)

Reference: Typora 1.14.9 (installed at `C:\Program Files\Typora`), observed live
and from its shipped stylesheets (`resources/style/base.css`,
`resources/style/themes/github.css`, `resources/style/themes/night.css`).

## What makes Typora feel right

1. **The document is the app.** One quiet menu row and a minimal status bar.
   No icon toolbar, no ribbon, no permanent side panels. Everything else is
   one keypress or click away.
2. **Nothing opens on hover.** Menus open on click; popovers open on click;
   the only mouse-position-driven UI is the native context menu.
3. **github.css is the document contract**: white page, `#333` text, Open Sans,
   1.6 line height, centered 860px column (`padding: 30px`, `padding-top: 36px`,
   `padding-bottom: 100px`), `#4183c4` links, H1 `2.25em` / H2 `1.75em` with
   `1px solid #eee` underlines, `#dfe2e5` quote/table rules, `#f3f4f4` inline
   code, `#f8f8f8` fences with `#e7eaed` border, `#fafafa` sidebar,
   `#B5D6FC` selection.
4. **Frontmatter is a quiet gray monospace block** (85% size, `#f7f7f7`,
   `#777`), never a table.
5. **Chrome tokens** (from `base.css`): `--bg-color #fff`, `--text-color #333`,
   `--control-text-color #777`, `--side-bar-bg-color #fafafa`,
   `--item-hover-bg-color #f5f5f5`, title bar 20px, monospace
   `"Lucida Console", Consolas`.
6. **Night theme**: `#363B40` page, `#2E3033` sidebar, `#b8bfc6` text,
   `#4a89dc` selection, `#6dc1e7` primary.
7. **GitHub alerts** (callouts) are colored left bars only
   (note `#0969da`, important `#8250df`, warning `#9a6700`, tip `#1f883d`,
   caution `#cf222e`) with `.25em` border width — no filled boxes.

## What we changed to follow it

- Ribbon + top bar + format bar replaced by a single 40px menu row built from
  the command registry (62 commands across File/Edit/Paragraph/Format/View/
  Themes/Help), a centered title field, and three ghost quick actions.
- Status bar (28px) holds panel shortcuts, the Write/Split/Read switch, and
  document statistics.
- All hover-triggered toolbars were removed; a context-aware right-click menu
  now carries block transforms, table tools, code tools, and block operations
  for both editors.
- Side panels default to hidden (`showPanels: false`); outline/search/settings
  stay reachable from the status bar, menus, and shortcuts.
- Full theme rewrite follows github.css (light), night.css (dark), and the
  Obsidian reference (purple accent skin).

## EdgeHTML (UWP WebView) layout rules learned the hard way

- **Grid `1fr` tracks mis-size on the real WebView**: the workspace stage
  collapsed to content width (~220px) and `grid-template-rows: 40px 1fr 28px`
  pushed the status bar off-window (1fr row computed 728px for a 768px
  viewport). The shell/workspace/stage skeleton must use flexbox; grid is fine
  for small component layouts (search grid, popover rows) which were already
  proven in production.
- `minmax()`, `color-mix()`, `inset`, and `min()/max()` outside `@supports`
  are unsupported or unreliable; the stylesheet avoids them (margins instead
  of flex gap, explicit left/right/top/bottom, plain pixel caps plus inline
  styles mirrored from `app.js`).
- The document column uses `width: auto`, `box-sizing: content-box`, padding
  `34px 28px 90px`, and a pixel `max-width` set inline by
  `applyInlineContentMetrics()`; auto margins center it.
- `handleHostResize()` must run once at startup, not only on resize events —
  EdgeHTML keeps a stale layout viewport otherwise.
- `main.html?v=Date.now()` (generated redirector) is what keeps the WebView
  from serving a stale HTML shell; asset URLs use `?v=` build tokens.

## Verification

- `node tests/run-smoke-cdp.mjs` — 87 checks, including new menu bar, context
  menu, and focus layout assertions.
- `node tests/run-parser-regression.mjs` — full round-trip matrix.
- `node tests/run-validation.mjs` — syntax, smoke, parser, ARM64 audit, MSBuild
  Debug/Release x86/x64/ARM rebuilds, package + ZIP verification.
- Live UWP check: dev-deployed `Debug|x64` package launched on the machine,
  write/split/dark/obsidian/menu/palette/status verified via window capture.

## Known gaps vs Typora (future work)

- Mermaid diagrams render as a styled source panel, not an SVG diagram.
  Vendoring mermaid 8.x (UMD, ES5) plus an async render hook in
  `renderMathInPreview` is the follow-up; it needs careful handling because
  mermaid renders asynchronously and EdgeHTML collapses contenteditable
  layouts on large innerHTML swaps (use `withPreviewEditingSuspended`).
- Math rendering in the self-contained HTML export still ships the raw
  source; inlining the rendered KaTeX markup (and its CSS) into
  `buildStandaloneHtmlExport` would carry formulas into exports.

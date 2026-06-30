# Reference Study

This workspace includes shallow clones of:

- `.codex_references/marktext`
- `.codex_references/milkdown`

## MarkText / Muya Signals

MarkText keeps Markdown as the portable source while editing a rendered document. Its Muya package is organized around a content state, block renderers, selection/cursor control, import/export utilities, quick insert menus, table/image/link tools, word count, TOC, and crash detection around fragile DOM mutations.

The first local implementation follows those ideas by keeping an explicit block model, deriving Markdown from blocks, deriving outline/statistics from Markdown, and providing a slash insertion menu for common blocks.

## Milkdown / Crepe Signals

Milkdown describes itself as a plugin-driven WYSIWYG Markdown editor inspired by Typora, built on ProseMirror and remark. Crepe wraps the modern Milkdown stack with GFM, history, clipboard, trailing paragraph, upload handling, toolbar, block editing, image block, table, math, CodeMirror code blocks, link tooltip, placeholders, cursor behavior, optional top bar, and optional AI streaming/diff.

The desired production endpoint should use Milkdown/Crepe or an equivalent ProseMirror schema as the editor core if the project moves to a packaged web-app toolchain. The repository currently keeps a static fallback workbench so it can run directly in the UWP WebView and in a plain browser without a build step. The UI and document model are intentionally shaped so they can be replaced by Crepe without changing the product surface.

## UWP Product Target

The requested finished product is a Windows 10 Universal Windows Platform app, not only a web prototype. The repository now includes a UWP host scaffold under `uwp/MarkdownStudio.Uwp.sln` that links the editor assets into the package and loads them with `ms-appx-web:///www/index.html`.

The platform matrix must remain `x86`, `x64`, `ARM` (ARM32), and `ARM64`. In UWP/MSBuild project files, ARM32 is represented by the platform name `ARM`.

The host now exposes native Windows file pickers through WebView `ScriptNotify` so the packaged app can open Markdown, save back to a current Markdown file, export Markdown through Save As, and export HTML without relying on browser-only download behavior.

## Current Editor Slice

Implemented now:

- Single-window visual Markdown editing.
- Source and split modes.
- Markdown import, export, copy, local autosave.
- Outline from headings.
- Word, character, block, and reading-time stats.
- Slash insert for headings, text, quote, divider, lists, task list, table, code, math, and image.
- Toolbar for inline marks and block transforms.
- Lightweight Markdown round-trip for the supported blocks.

## Next Production Steps

1. Install a normal Node.js/npm toolchain or expose the system Node binary to the shell.
2. Convert the static workbench into a Vite app.
3. Replace the current root `app.js` block editing with `@milkdown/crepe`, enabling `TopBar`, `BlockEdit`, `Toolbar`, `CodeMirror`, `Table`, `Latex`, `ImageBlock`, `LinkTooltip`, `ListItem`, `Cursor`, and `Placeholder`.
4. Keep the current outline, stats, file actions, source mode, persistence shell, and UWP `WebView` packaging target around the Crepe instance.
5. Add robust Markdown conformance tests using MarkText fixtures and Milkdown transformer round-trip cases.
6. Add browser tests for typing shortcuts, slash commands, source/visual sync, tables, code blocks, math, images, and export.
7. Build and sign Appx/MSIX bundles for `x86`, `x64`, `ARM`, and `ARM64` with the UWP workload installed.

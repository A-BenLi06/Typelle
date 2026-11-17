# Third-party notices

ZenMD UWP is an independent project. Typora, Obsidian, Windows, and Microsoft are names of their respective owners. Design references and Markdown syntax compatibility do not imply endorsement, official port status, or plugin compatibility.

The application bundles the following offline rendering libraries. License texts remain with the bundled files and are included in the installed package.

| Component | Bundled version | License and source |
| --- | --- | --- |
| highlight.js | 9.18.5, selected bundle generated from the packaged language catalog | BSD 3-Clause; `vendor/highlight/LICENSE`; package URL and integrity in `vendor/highlight/manifest.json` |
| KaTeX | 0.15.3 | MIT; `vendor/katex/LICENSE`; exact JavaScript bundle verified against the npm package named in `vendor/katex/manifest.json` |
| Mermaid | 8.14.0 | MIT; `vendor/mermaid/LICENSE`; exact JavaScript bundle verified against the npm package named in `vendor/mermaid/manifest.json` |

Mermaid includes third-party components. Preserve `vendor/mermaid/mermaid.min.js.LICENSE.txt`, restored from the identical Mermaid distribution, including the graph-layout copyright notices and DOMPurify 2.3.5 attribution. DOMPurify's full dual-license text is included in `vendor/mermaid/DOMPurify-LICENSE` from its tagged upstream source: https://github.com/cure53/DOMPurify/blob/2.3.5/LICENSE.

KaTeX's bundled font files are distributed with its matching package. Keep the KaTeX license and original font metadata when copying or exporting font assets. The editor's `katex.full.css` expands the bundled KaTeX stylesheet for EdgeHTML parsing; native development deployment adapts its relative font URLs when inlining it.

System fonts, including Segoe UI and icon fonts, are referenced when present on Windows and are not redistributed by this repository. Open Sans, Clear Sans, and other fallback family names do not add remote font downloads.

The .NET UWP framework dependency is declared in `uwp/MarkdownStudio.Uwp/project.json`; installed framework dependency packages carry their own publisher and licensing terms. Source study clones under `.codex_references` are excluded from distribution.

The library versions above are compatibility-pinned for the legacy EdgeHTML host. This notice records provenance; it is not an assertion that these historical versions have received a current security audit. Before broad redistribution, review the dependency inventory, all bundled transitive license obligations, and the risks of processing untrusted Markdown/HTML in the supported host.
